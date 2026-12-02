// Added in this edition: lets the game run inside another website's page, without an iframe.
//
// embed/hover-embed.js puts the game in a <hover-game> element on the other page. It gives the
// game a shadow root (the page's styles and element ids stay apart from the game's), and in it
// one element, the "game root", that takes the place of <html> and <body>. Before it runs the
// game's scripts, it writes window.HOVER_EMBED:
//
//     { root: <the game root>, base: "https://game-host/", route: "retro/expert",
//       htmlClass: <the page's <html> class before the game's scripts ran> }
//
// This file reads HOVER_EMBED and makes window.HoverEmbed, which the game uses where it would
// otherwise use the page itself. Without HOVER_EMBED (the game on its own page) every HoverEmbed
// function gives the page's own value, so the game works as it always did.
//
// When embedded, this file also changes the game's own copy of jQuery (the page keeps its own
// copy, if it has one; see embed/hover-embed.js), so that the game's existing code finds its
// elements in the shadow root:
//   - $("#id"), $(".class") and other selectors without a context look in the game root;
//     $("html") and $("body") give the game root.
//   - Keyboard, touch and mouse-down handlers that the game attaches to the document or the
//     window go on the game root, so the game only reacts while it has the focus (the page's
//     own text boxes and keys stay the page's).
//   - $(window).width() and .height() give the game root's size, and a "resize" event goes to
//     the window handlers when the game root changes size.
//   - jQuery.contains() follows shadow roots up to their host element (jQuery 1.10 thinks that
//     an element in a shadow root is not on the page, and so hides it or measures it as 0).
// It must load after the libraries (jQuery, Modernizr, Detectizr) and before the game.
(function (window, document) {
    "use strict";

    var config = window.HOVER_EMBED;
    var active = !!(config && config.root);
    var root = active ? config.root : null;
    var base = active ? String(config.base || "") : window.location.protocol + "//" + window.location.host + "/";
    if (base && base.charAt(base.length - 1) !== "/") {
        base += "/";
    }

    /**
     * Gives the address of a file of the game. A relative address or an address that starts
     * with "/" is read from the game's host. Other addresses are given back as they are.
     */
    function url(address) {
        if (!active || typeof address !== "string" || /^[a-z][a-z0-9+.\-]*:/i.test(address) || address.indexOf("//") === 0) {
            return address;
        }
        return base + address.replace(/^\/+/, "");
    }

    /** Finds an element of the game by its id (in the game root when embedded). */
    function byId(id) {
        if (!active) {
            return document.getElementById(id);
        }
        return root.querySelector("#" + cssEscape(id));
    }

    /** Escapes an id for use in a CSS selector. */
    function cssEscape(id) {
        if (window.CSS && window.CSS.escape) {
            return window.CSS.escape(id);
        }
        return String(id).replace(/[^a-zA-Z0-9_\-]/g, "\\$&");
    }

    /** Gives the size of the area that the game can use: the game root, or the browser window. */
    function viewport() {
        if (!active) {
            return { width: window.innerWidth, height: window.innerHeight };
        }
        return { width: root.clientWidth, height: root.clientHeight };
    }

    /**
     * Puts a value on the page's window for a short time (for a script that must find the game's
     * jQuery on the window, such as the multiplayer hub script). Gives a function that puts the
     * page's own value back. Does nothing when the game is not embedded.
     */
    function lendGlobal(name, value) {
        if (!active) {
            return function () {
            };
        }
        var had = Object.prototype.hasOwnProperty.call(window, name);
        var old = window[name];
        window[name] = value;
        return function () {
            if (window[name] !== value) {
                return;
            }
            if (had) {
                window[name] = old;
            } else {
                try {
                    delete window[name];
                } catch (e) {
                    window[name] = undefined;
                }
            }
        };
    }

    /**
     * Gives an object that Backbone.history can use in place of window.location. It keeps the
     * game's route ("#retro/expert") to itself, so the game does not change the page's address.
     */
    function makeLocation(route) {
        var place = {
            protocol: "embed:",
            host: "",
            pathname: "/",
            search: "",
            hash: route ? "#" + String(route).replace(/^#/, "") : "",
            /** Keeps the route part ("#...") of an address. */
            replace: function (href) {
                var at = String(href).indexOf("#");
                place.hash = at < 0 ? "" : String(href).substring(at);
            },
            /** Keeps the route part of an address (the page does not go anywhere). */
            assign: function (href) {
                place.replace(href);
            }
        };
        Object.defineProperty(place, "href", {
            /** Gives a full address made from the route. */
            get: function () {
                return "embed:/" + place.hash;
            },
            /** Keeps the route part of an address. */
            set: function (href) {
                place.replace(href);
            }
        });
        return place;
    }

    var HoverEmbed = window.HoverEmbed = {
        /** True when the game is in another website's page. */
        active: active,
        /** The game root (embedded) or the page's <body>. */
        body: function () {
            return active ? root : document.body;
        },
        /** The element to show full screen: the game root (embedded) or the page. */
        fullScreenElement: function () {
            return active ? root : document.documentElement;
        },
        /** The game host's address, with "/" at the end. */
        base: base,
        url: url,
        byId: byId,
        viewport: viewport,
        lendGlobal: lendGlobal,
        /** An object for Backbone.history.location when embedded, else null. */
        location: active ? makeLocation(config.route) : null,
        moveLibraryClasses: moveLibraryClasses
    };

    if (!active) {
        return;
    }

    root.classList.add("hover-embedded");
    moveLibraryClasses();
    changeJQuery(window.jQuery);

    /**
     * Modernizr and Detectizr put their result classes ("webgl", "no-touch", ...) on the page's
     * <html>. Moves the classes they added from there to the game root, where the game's style
     * sheet looks for them.
     */
    function moveLibraryClasses() {
        if (!active) {
            return;
        }
        var before = " " + (config.htmlClass || "") + " ";
        var html = document.documentElement;
        var now = html.className.split(/\s+/);
        var kept = [];
        for (var i = 0; i < now.length; i++) {
            var name = now[i];
            if (!name) {
                continue;
            }
            if (before.indexOf(" " + name + " ") >= 0) {
                kept.push(name);
            } else {
                root.classList.add(name);
            }
        }
        html.className = kept.join(" ");
    }

    /** Applies the changes listed at the top of this file to the game's copy of jQuery. */
    function changeJQuery(jQuery) {
        if (!jQuery) {
            return;
        }
        var htmlString = /^\s*</;

        // Selectors without a context look in the game root.
        var init = jQuery.fn.init;
        /** Makes a jQuery object; a selector without a context looks in the game root. */
        var EmbedInit = function (selector, context, rootjQuery) {
            if (typeof selector === "string" && (context === undefined || context === null || context === document) && !htmlString.test(selector)) {
                var name = selector.replace(/^\s+|\s+$/g, "").toLowerCase();
                if (name === "html" || name === "body" || name === ":root") {
                    return new init(root, undefined, rootjQuery);
                }
                return new init(selector, root, rootjQuery);
            }
            return new init(selector, context, rootjQuery);
        };
        EmbedInit.prototype = jQuery.fn;
        jQuery.fn.init = EmbedInit;

        // Elements in the shadow root count as "on the page".
        var contains = jQuery.contains;
        /** Tells if outer contains inner, also through shadow roots. */
        jQuery.contains = function (outer, inner) {
            if (contains(outer, inner)) {
                return true;
            }
            var node = inner;
            while (node && node.getRootNode) {
                var top = node.getRootNode();
                if (!top || !top.host) {
                    return false;
                }
                node = top.host;
                if (outer === node || contains(outer, node)) {
                    return true;
                }
            }
            return false;
        };

        // Keyboard, touch and mouse-down handlers on the document or window go on the game root.
        var MOVED = /^(keydown|keyup|keypress|mousedown|touchstart|touchmove|touchend|contextmenu)$/;

        /** Gives the element that should get handlers of these event types. */
        function target(elem, types) {
            if (elem !== document && elem !== window) {
                return elem;
            }
            if (typeof types !== "string") {
                return elem;
            }
            var list = types.split(/\s+/);
            for (var i = 0; i < list.length; i++) {
                if (list[i] && !MOVED.test(list[i].split(".")[0])) {
                    return elem;
                }
            }
            return root;
        }

        var add = jQuery.event.add;
        /** Adds a handler; see target() for where it goes. */
        jQuery.event.add = function (elem, types) {
            var args = Array.prototype.slice.call(arguments);
            args[0] = target(elem, types);
            return add.apply(this, args);
        };
        var remove = jQuery.event.remove;
        /** Removes a handler from where jQuery.event.add put it. */
        jQuery.event.remove = function (elem, types) {
            var args = Array.prototype.slice.call(arguments);
            args[0] = target(elem, types);
            // A call without types removes every handler: do both places.
            if (!types && args[0] === elem && (elem === document || elem === window)) {
                remove.apply(this, [root].concat(args.slice(1)));
            }
            return remove.apply(this, args);
        };

        // $(window).width() and .height() give the game root's size.
        jQuery.each(["width", "height", "innerWidth", "innerHeight", "outerWidth", "outerHeight"], function (i, name) {
            var original = jQuery.fn[name];
            var useWidth = /width/i.test(name);
            /** Gives the game root's size for the window; else does what jQuery does. */
            jQuery.fn[name] = function () {
                if (this[0] === window && arguments.length === 0) {
                    return useWidth ? root.clientWidth : root.clientHeight;
                }
                return original.apply(this, arguments);
            };
        });

        // The window "resize" handlers also run when the game root changes size.
        if (window.ResizeObserver) {
            var lastWidth = -1;
            var lastHeight = -1;
            new window.ResizeObserver(/** Sends "resize" to the window handlers when the size changes. */ function () {
                if (root.clientWidth === lastWidth && root.clientHeight === lastHeight) {
                    return;
                }
                lastWidth = root.clientWidth;
                lastHeight = root.clientHeight;
                jQuery(window).triggerHandler("resize");
            }).observe(root);
        }

        // The root takes the keyboard when it is clicked or touched.
        if (!root.hasAttribute("tabindex")) {
            root.setAttribute("tabindex", "0");
        }
        root.addEventListener("pointerdown", /** Gives the game root the focus. */ function (event) {
            var shadowFocus = root.getRootNode().activeElement;
            if (!shadowFocus || !root.contains(shadowFocus) || shadowFocus === root) {
                if (!(event.target && /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(event.target.tagName))) {
                    root.focus({ preventScroll: true });
                }
            }
        });
    }
})(window, document);
