/*
 * Hover! embed loader (added in this edition).
 *
 * Puts the game in another website's page, without an iframe. Include this script from the
 * game's host, then put a <hover-game> element where the game must show:
 *
 *   <script src="https://your-hover-host/embed/hover-embed.js" async></script>
 *   <hover-game mode="classic" difficulty="expert"></hover-game>
 *
 * An element with data-hover-game also gets the game (data-mode, data-difficulty, data-width
 * and data-host give the options), and so does a call from your own code:
 *
 *   HoverGame.embed(document.getElementById("game"), { mode: "classic", difficulty: "expert" });
 *
 * Options (attributes of <hover-game>, data-* attributes, or the options object):
 *   mode        "classic" (Windows 95 look), "modern" (the 2013 3D look, starts at its title
 *               screen), "multiplayer", or "classic-multiplayer". Default "modern".
 *   difficulty  classic only: "beginner", "intermediate" or "expert". Without it, the game
 *               uses the difficulty that the player chose last time.
 *   width       a CSS width for the game (default "100%"); the height follows the game's shape.
 *   host        where the game is served (default: the folder above this script).
 *
 * How it works (see docs/EMBEDDING.md for the full description):
 *   - The game goes in the element's shadow root. The page's style sheets and element ids do not
 *     touch the game, and the game's style sheets do not touch the page.
 *   - The loader reads the game host's index.html, gets the scripts and style sheets that it
 *     lists, and runs the scripts as one script in a private scope. The libraries of the game
 *     (jQuery 1.10, underscore, Backbone, three.js, ...) stay in that scope: the page keeps its
 *     own jQuery, $, _ and Backbone, if it has them.
 *   - The game host must send CORS headers (the Go server in server/ does this).
 *   - Only one game can run on a page.
 *
 * HoverGame.embed returns the <hover-game> element.
 */
(function (window, document) {
    "use strict";

    if (window.HoverGame && window.HoverGame.inline) {
        return;
    }

    // The game's shape in each look (its window size), so the element fits it without bars. The
    // modern look gets a little more height (774 px), because its top bar is above its window.
    var SHAPE = {
        classic: { width: 808, height: 652, background: "#117f80" },
        modern: { width: 1220, height: 800, background: "#0e0617" }
    };

    // Globals that the game's libraries put on the window. The game gets its own copies (in the
    // private scope); the page's values are put back when the game's scripts have run. define,
    // module, exports and require are hidden from the libraries, so that they do not register
    // with the page's module loader.
    var LIBRARY_GLOBALS = [
        "jQuery", "$", "_", "Backbone", "Modernizr", "yepnope", "html5", "Detectizr",
        "PxLoader", "PxLoaderImage", "PxLoaderSound", "PxLoaderVideo", "PxTouch", "THREE",
        "_typeface_js", "define", "module", "exports", "require"
    ];

    // The release build (tools/build) puts this call after each script; the loader puts it after
    // each readable script. It copies the libraries' new globals into the private scope.
    var SYNC_CALL = ';typeof __hoverEmbedSync=="function"&&__hoverEmbedSync();\n';

    var scriptUrl = (document.currentScript && document.currentScript.src) || "";
    var defaultHost = scriptUrl ? new URL("..", scriptUrl).href : "";
    var started = null; // the <hover-game> element that runs the game

    /** Gives the game's route (the part after "#" on the game's own page) for a mode. */
    function routeFor(mode, difficulty) {
        switch (mode) {
            case "classic":
                // A named difficulty (beginner too) is used as given; without one, the game uses
                // the difficulty the player chose last time.
                return difficulty ? "retro/" + difficulty : "retro";
            case "classic-multiplayer":
                return "classic-multiplayer";
            case "multiplayer":
                return "multiplayer";
            default:
                return "";
        }
    }

    /** Gives the host address with "/" at the end, made absolute against this page. */
    function normalHost(host) {
        var value = new URL(host || defaultHost || "/", document.baseURI).href;
        return value.charAt(value.length - 1) === "/" ? value : value + "/";
    }

    /** Gets a file as text; fails if the server does not answer with 200. */
    function getText(address) {
        return fetch(address, { credentials: "omit" }).then(function (reply) {
            if (!reply.ok) {
                throw new Error(address + ": status " + reply.status);
            }
            return reply.text();
        });
    }

    // --- Reading the game's page ----------------------------------------------------------------

    /**
     * Reads the game host's index.html. Gives its scripts in order (each { url } or { code }),
     * its style sheets (addresses), and the markup of its <body> without scripts and footer.
     */
    function readPage(html, pageUrl) {
        var page = new DOMParser().parseFromString(html, "text/html");
        var scripts = [];
        var sheets = [];
        var nodes = page.querySelectorAll("script, link[rel~=stylesheet]");
        for (var i = 0; i < nodes.length; i++) {
            var node = nodes[i];
            if (node.tagName === "LINK") {
                sheets.push(new URL(node.getAttribute("href"), pageUrl).href);
            } else if (node.hasAttribute("src")) {
                scripts.push({ url: new URL(node.getAttribute("src"), pageUrl).href });
            } else if (!node.type || /javascript/i.test(node.type)) {
                scripts.push({ code: node.textContent });
            }
        }
        var body = page.body.cloneNode(true);
        var drop = body.querySelectorAll("script, #footer");
        for (var j = 0; j < drop.length; j++) {
            drop[j].parentNode.removeChild(drop[j]);
        }
        return { scripts: scripts, sheets: sheets, markup: body.innerHTML };
    }

    // --- Style sheets ---------------------------------------------------------------------------

    /**
     * Finds the end of a CSS block or prelude. Starts at index i; stops at the first character
     * in "stops" that is not inside a string, a comment or brackets. Gives that index (or the
     * length of the text).
     */
    function scanTo(css, i, stops) {
        var depth = 0;
        while (i < css.length) {
            var c = css.charAt(i);
            if (c === "/" && css.charAt(i + 1) === "*") {
                var end = css.indexOf("*/", i + 2);
                i = end < 0 ? css.length : end + 2;
                continue;
            }
            if (c === '"' || c === "'") {
                i++;
                while (i < css.length && css.charAt(i) !== c) {
                    i += css.charAt(i) === "\\" ? 2 : 1;
                }
                i++;
                continue;
            }
            if (depth === 0 && stops.indexOf(c) >= 0) {
                return i;
            }
            if (c === "(" || c === "[") {
                depth++;
            } else if (c === ")" || c === "]") {
                depth--;
            }
            i++;
        }
        return i;
    }

    /** Finds the "}" that closes the block that starts after index i. */
    function blockEnd(css, i) {
        var depth = 1;
        while (i < css.length) {
            i = scanTo(css, i, "{}");
            if (i >= css.length) {
                return i;
            }
            depth += css.charAt(i) === "{" ? 1 : -1;
            if (depth === 0) {
                return i;
            }
            i++;
        }
        return i;
    }

    /** Gives the rules of a CSS text as a list of { prelude, body } (body null for "@x ...;"). */
    function splitRules(css) {
        var rules = [];
        var i = 0;
        while (i < css.length) {
            var stop = scanTo(css, i, "{};");
            var prelude = css.substring(i, stop).replace(/\/\*[\s\S]*?\*\//g, "").trim();
            if (stop >= css.length || css.charAt(stop) !== "{") {
                if (prelude) {
                    rules.push({ prelude: prelude, body: null });
                }
                i = stop + 1;
                continue;
            }
            var end = blockEnd(css, stop + 1);
            rules.push({ prelude: prelude, body: css.substring(stop + 1, end) });
            i = end + 1;
        }
        return rules;
    }

    /** Splits a selector list at its top-level commas. */
    function splitSelectors(text) {
        var parts = [];
        var i = 0;
        while (i <= text.length) {
            var stop = scanTo(text, i, ",");
            parts.push(text.substring(i, stop).trim());
            i = stop + 1;
        }
        return parts;
    }

    /**
     * Changes one selector for the shadow root: html, :root and body become the game root
     * (".hover-root"), which takes their place there. Other selectors stay as they are.
     */
    function scopeSelector(selector) {
        var s = selector.replace(/^(html|:root)(?![\w-])/i, ".hover-root");
        s = s.replace(/^(\.hover-root[^\s>+~]*)\s*>?\s*body(?![\w-])([^\s>+~]*)/i, "$1$2");
        s = s.replace(/^body(?![\w-])/i, ".hover-root");
        return s;
    }

    /**
     * Calls change() on the parts of a CSS text that are not in url(...), and makes the
     * addresses in url(...) absolute (against sheetUrl).
     */
    function mapText(text, sheetUrl, change) {
        var out = "";
        var pattern = /url\(\s*(["']?)([^"')]*)\1\s*\)/gi;
        var last = 0;
        var match;
        while ((match = pattern.exec(text))) {
            out += change(text.substring(last, match.index));
            var address = match[2];
            if (address && !/^(data:|blob:|[a-z][a-z0-9+.\-]*:|\/\/|#)/i.test(address)) {
                address = new URL(address, sheetUrl).href;
            }
            out += 'url("' + cssString(address) + '")';
            last = pattern.lastIndex;
        }
        return out + change(text.substring(last));
    }

    /**
     * Escapes a text for use in a double-quoted CSS string: puts a backslash before each
     * backslash and each double quote, and writes line breaks as CSS escapes.
     */
    function cssString(text) {
        return text.replace(/[\\"]/g, "\\$&").replace(/\n/g, "\\a ").replace(/\r/g, "\\d ");
    }

    /** Uses container units in place of viewport units: the game's area is the game root. */
    function containerUnits(text) {
        return text.replace(/(\d)(vw|vh|vmin|vmax)\b/g, function (all, digit, unit) {
            return digit + "cq" + unit.substring(1);
        });
    }

    /** Gives the text as it is. */
    function same(text) {
        return text;
    }

    /**
     * Changes an @media prelude: a query on the window's size becomes a query on the game root's
     * size (@container hover). Other queries stay as they are.
     */
    function scopeMedia(prelude) {
        if (!/\((min-|max-)?(width|height|aspect-ratio|orientation)\s*:/i.test(prelude)) {
            return prelude;
        }
        var query = prelude.replace(/^@media\s+/i, "");
        if (/,/.test(query)) {
            return prelude; // lists of queries are not changed (none in the game's style sheets)
        }
        query = query.replace(/^\s*(only\s+)?(all|screen)\s+and\s+/i, "");
        return "@container hover " + query;
    }

    /**
     * Changes a style sheet for the shadow root. Gives { shadow, fonts }: the rules for the
     * shadow root, and the @font-face rules (fonts work only from the page's own style sheets).
     */
    function scopeCss(css, sheetUrl) {
        var shadow = [];
        var fonts = [];
        walk(css, shadow);
        return { shadow: shadow.join("\n"), fonts: fonts.join("\n") };

        /** Adds the changed rules of a CSS text (or block) to out. */
        function walk(text, out) {
            var rules = splitRules(text);
            for (var i = 0; i < rules.length; i++) {
                var rule = rules[i];
                var prelude = rule.prelude;
                var name = (/^@([\w-]+)/.exec(prelude) || [])[1];
                name = name ? name.toLowerCase() : null;
                if (rule.body === null) {
                    if (name !== "charset" && name !== "import") {
                        out.push(prelude + ";");
                    }
                } else if (name === "media" || name === "supports" || name === "container" || name === "layer") {
                    var inner = [];
                    walk(rule.body, inner);
                    out.push((name === "media" ? scopeMedia(prelude) : prelude) + "{" + inner.join("\n") + "}");
                } else if (name === "font-face") {
                    fonts.push("@font-face{" + mapText(rule.body, sheetUrl, same) + "}");
                } else if (name) {
                    out.push(prelude + "{" + mapText(rule.body, sheetUrl, same) + "}");
                } else {
                    var selectors = splitSelectors(prelude).map(scopeSelector).join(",");
                    out.push(selectors + "{" + mapText(rule.body, sheetUrl, containerUnits) + "}");
                }
            }
        }
    }

    // --- Scripts --------------------------------------------------------------------------------

    /** Makes the text of the one script that runs the game's scripts in a private scope. */
    function makeBundle(codes) {
        var names = JSON.stringify(LIBRARY_GLOBALS);
        var lines = [
            "(function () {",
            "var __hoverHost = {};",
            "(function (names) {",
            "  for (var i = 0; i < names.length; i++) {",
            "    __hoverHost[names[i]] = { own: Object.prototype.hasOwnProperty.call(window, names[i]), value: window[names[i]] };",
            "  }",
            "})(" + names + ");",
            "var " + LIBRARY_GLOBALS.join(", ") + ";",
            "/** Copies the globals that the game's libraries changed into the private scope. */",
            "function __hoverEmbedSync() {"
        ];
        for (var i = 0; i < LIBRARY_GLOBALS.length; i++) {
            var name = LIBRARY_GLOBALS[i];
            lines.push("  if (window[" + JSON.stringify(name) + "] !== __hoverHost[" + JSON.stringify(name) + "].value) { " + name + " = window[" + JSON.stringify(name) + "]; }");
        }
        lines.push("}");
        lines.push("try {");
        var text = lines.join("\n") + "\n";
        for (var j = 0; j < codes.length; j++) {
            text += codes[j] + "\n" + SYNC_CALL;
        }
        text += [
            "} finally {",
            "  /* Gives the page its own globals back. */",
            "  (function (names) {",
            "    for (var i = 0; i < names.length; i++) {",
            "      var name = names[i], host = __hoverHost[name];",
            "      if (window[name] === host.value) { continue; }",
            "      if (host.own) { window[name] = host.value; }",
            "      else { try { delete window[name]; } catch (e) { window[name] = undefined; } }",
            "    }",
            "  })(" + names + ");",
            "  if (window.HOVER_EMBED && window.HOVER_EMBED.ran) { window.HOVER_EMBED.ran(); }",
            "}",
            "}).call(window);"
        ].join("\n");
        return text;
    }

    /**
     * Runs a script text. Tries a blob: address first (allowed by most Content Security
     * Policies that allow blob:), then an inline script. Calls done(error) when it has run.
     */
    function runScript(text, done) {
        var blobUrl = URL.createObjectURL(new Blob([text], { type: "text/javascript" }));
        var script = document.createElement("script");
        script.onload = function () {
            URL.revokeObjectURL(blobUrl);
            done(null);
        };
        script.onerror = function () {
            URL.revokeObjectURL(blobUrl);
            var ran = false;
            var config = window.HOVER_EMBED;
            var previous = config.ran;
            config.ran = function () {
                ran = true;
                if (previous) {
                    previous();
                }
            };
            var inline = document.createElement("script");
            inline.textContent = text;
            document.head.appendChild(inline);
            done(ran ? null : new Error("the page's Content Security Policy blocks the game's script (allow blob: or 'unsafe-inline' in script-src)"));
        };
        script.src = blobUrl;
        document.head.appendChild(script);
    }

    // --- The <hover-game> element ---------------------------------------------------------------

    /** Gives the text of the shadow root's own style sheet for a game shape. */
    function hostStyle(shape) {
        return [
            ":host{all:initial;display:block;position:relative;width:100%;",
            "aspect-ratio:" + shape.width + "/" + shape.height + ";",
            "background:" + shape.background + ";overflow:hidden;contain:content}",
            ":host([hidden]){display:none}",
            ".hover-root.hover-root{position:absolute!important;top:0!important;left:0!important;",
            "width:100%!important;height:100%!important;margin:0!important;overflow:hidden;",
            "container:hover/size;isolation:isolate;outline:none;line-height:1}",
            ".hover-embed-status{position:absolute;left:0;right:0;top:45%;text-align:center;",
            "font:14px/1.4 system-ui,sans-serif;color:#fff;opacity:.8;padding:0 16px}"
        ].join("");
    }

    /** Shows a line of text (loading, or what went wrong) in the game's area. */
    function showStatus(element, text) {
        var status = element.shadowRoot && element.shadowRoot.querySelector(".hover-embed-status");
        if (status) {
            status.textContent = text;
        }
    }

    /** Loads and starts the game in a <hover-game> element. */
    function start(element) {
        var mode = (element.getAttribute("mode") || "modern").toLowerCase();
        var difficulty = (element.getAttribute("difficulty") || "").toLowerCase();
        var shape = mode.indexOf("classic") === 0 ? SHAPE.classic : SHAPE.modern;
        var shadow = element.shadowRoot || element.attachShadow({ mode: "open" });
        shadow.innerHTML = "<style>" + hostStyle(shape) + "</style>" +
            '<div class="hover-root" part="game"><div class="hover-embed-status">Loading Hover!…</div></div>';
        if (element.getAttribute("width")) {
            element.style.width = element.getAttribute("width");
        }

        if (started && started !== element) {
            showStatus(element, "Only one Hover! game can run on a page.");
            return;
        }
        started = element;

        var host;
        try {
            host = normalHost(element.getAttribute("host"));
        } catch (e) {
            showStatus(element, "Hover!: the host address is not valid.");
            return;
        }
        var root = shadow.querySelector(".hover-root");

        getText(host).then(function (html) {
            var page = readPage(html, host);
            var codes = page.scripts.map(function (s) {
                return s.url ? getText(s.url) : Promise.resolve(s.code);
            });
            var sheets = page.sheets.map(function (address) {
                return getText(address).then(function (css) {
                    return scopeCss(css, address);
                });
            });
            return Promise.all([Promise.all(codes), Promise.all(sheets)]).then(function (all) {
                return { page: page, codes: all[0], sheets: all[1] };
            });
        }).then(function (loaded) {
            var fonts = loaded.sheets.map(function (s) {
                return s.fonts;
            }).join("\n");
            if (fonts && !document.querySelector("style[data-hover-game-fonts]")) {
                var fontStyle = document.createElement("style");
                fontStyle.setAttribute("data-hover-game-fonts", "");
                fontStyle.textContent = fonts;
                document.head.appendChild(fontStyle);
            }
            var gameStyle = document.createElement("style");
            gameStyle.textContent = loaded.sheets.map(function (s) {
                return s.shadow;
            }).join("\n");
            shadow.insertBefore(gameStyle, root);
            root.innerHTML = loaded.page.markup;

            window.HOVER_EMBED = {
                root: root,
                element: element,
                base: host,
                route: routeFor(mode, difficulty),
                htmlClass: document.documentElement.className
            };
            runScript(makeBundle(loaded.codes), function (error) {
                if (error) {
                    fail(error);
                    return;
                }
                element.dispatchEvent(new CustomEvent("hover-game-ready", { bubbles: true }));
            });
        }).catch(fail);

        /** Shows what went wrong in the game's area and in the console. */
        function fail(error) {
            if (window.console) {
                console.error("Hover!: the game did not load from " + host, error);
            }
            if (!root.querySelector(".hover-embed-status")) {
                root.innerHTML = '<div class="hover-embed-status"></div>';
            }
            showStatus(element, "Hover! did not load from " + host + " (" + (error && error.message || error) + ").");
        }
    }

    /** The <hover-game> element: starts the game when it is first put on the page. */
    class HoverGameElement extends HTMLElement {
        /** Starts the game the first time the element is connected to the page. */
        connectedCallback() {
            if (!this.hoverStarted) {
                this.hoverStarted = true;
                start(this);
            }
        }
    }

    if (!window.customElements.get("hover-game")) {
        window.customElements.define("hover-game", HoverGameElement);
    }

    // --- Page API -------------------------------------------------------------------------------

    /**
     * Puts the game in an element (or the element that a selector finds). Gives the
     * <hover-game> element.
     */
    function embed(target, options) {
        if (typeof target === "string") {
            target = document.querySelector(target);
        }
        if (!target) {
            throw new Error("HoverGame.embed: no element to put the game in");
        }
        options = options || {};
        var game = document.createElement("hover-game");
        var names = ["mode", "difficulty", "width", "host"];
        for (var i = 0; i < names.length; i++) {
            if (options[names[i]]) {
                game.setAttribute(names[i], options[names[i]]);
            }
        }
        target.innerHTML = "";
        target.appendChild(game);
        return game;
    }

    /** Puts the game in every element with data-hover-game that does not have it yet. */
    function embedAll() {
        var places = document.querySelectorAll("[data-hover-game]");
        for (var i = 0; i < places.length; i++) {
            var place = places[i];
            if (place.getAttribute("data-hover-embedded")) {
                continue;
            }
            place.setAttribute("data-hover-embedded", "1");
            embed(place, {
                mode: place.getAttribute("data-mode"),
                difficulty: place.getAttribute("data-difficulty"),
                width: place.getAttribute("data-width"),
                host: place.getAttribute("data-host") || defaultHost
            });
        }
    }

    window.HoverGame = {
        inline: true,
        embed: embed,
        embedAll: embedAll
    };

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", embedAll);
    } else {
        embedAll();
    }
})(window, document);
