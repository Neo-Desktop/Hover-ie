# Embedding Hover! in another website

This document tells you how to put the game in a page of another website. The game does not use
an iframe. The game shows in a `<hover-game>` element on that page.

The text follows ASD-STE100 Simplified Technical English.

## 1. Summary

- One script tag and one element put the game on a page.
- The game shows in the shadow root of the element. The styles and the element ids of the page
  and of the game stay apart.
- The libraries of the game (jQuery 1.10, underscore, Backbone, three.js and others) run in a
  private scope. The page keeps its own `$`, `jQuery`, `_` and `Backbone`.
- The game uses the keyboard only when it has the focus. The text boxes and keys of the page
  stay with the page.
- The game does not change the address of the page.
- Only one game can run on a page.

## 2. Requirements

- A game host. The game host is a server that sends the files of the game. Use the Go server in
  `server/`, with the readable files or with the release build (`-dist`).
- The game host must send CORS headers. The Go server sends them for all origins by default.
  Refer to paragraph 5.
- If the page has a Content Security Policy, the policy must let the page:
  - load scripts from the game host (`script-src https://your-hover-host`),
  - run a script from a `blob:` address (`script-src blob:`), or an inline script
    (`'unsafe-inline'`),
  - connect to the game host (`connect-src https://your-hover-host`, and `wss://your-hover-host`
    for multiplayer),
  - load images, fonts and sounds from the game host and from `blob:` and `data:` addresses
    (`img-src`, `font-src`, `media-src`).
- A browser that supports custom elements, shadow DOM, CSS container queries and WebGL.

## 3. Procedure: put the game on a page

1. Add the loader script to the page. Use the address of your game host:

   ```html
   <script src="https://your-hover-host/embed/hover-embed.js" async></script>
   ```

2. Add a `<hover-game>` element where the game must show:

   ```html
   <hover-game mode="classic" difficulty="expert"></hover-game>
   ```

3. Open the page. The game loads in the element.
4. Click the game to give it the keyboard.

You can also use one of these two methods in place of step 2:

- An element with the `data-hover-game` attribute. The loader puts a `<hover-game>` element in
  it:

  ```html
  <div data-hover-game data-mode="classic" data-difficulty="expert"></div>
  ```

- A call from your script. The call gives the new `<hover-game>` element:

  ```js
  HoverGame.embed(document.getElementById("game"), { mode: "classic", difficulty: "expert" });
  ```

## 4. Options

Give the options as attributes of `<hover-game>`, as `data-` attributes, or in the options
object of `HoverGame.embed`.

| Option | Values | Default |
|---|---|---|
| `mode` | `classic` (the Windows 95 look), `modern` (the 2013 3D look), `multiplayer`, `classic-multiplayer` | `modern` |
| `difficulty` | `beginner`, `intermediate`, `expert`. Use it only with `classic`. | The difficulty that the player selected last time |
| `width` | A CSS width, for example `808px` or `100%`. The height follows the shape of the game. | `100%` |
| `host` | The address of the game host. | The folder above the loader script |

The element sends the event `hover-game-ready` when the scripts of the game have run.

You can set the size of the element with your own CSS. The element has an `aspect-ratio` that
agrees with the shape of the game. If you set a different shape, the game shows in the center.

## 5. Server settings

The Go server adds CORS headers to all its answers. Thus pages of other websites can read the
files of the game, the scoreboard API and the multiplayer hub. The server does not let the
browser send cookies.

Use the `-embed-origins` option to select the websites that can embed the game:

| Value | Result |
|---|---|
| `*` | All websites can embed the game. This is the default. |
| `https://example.com,https://www.example.com` | Only these websites can embed the game. |
| `""` (empty) | No other website can embed the game. |

Example:

```sh
./server/bin/hover-server -dist -embed-origins https://example.com
```

The same option also controls the multiplayer WebSockets. The server accepts a WebSocket from a
page of its own website, and from a page of an origin that `-embed-origins` allows.

If you use a different web server for the files, set these headers on its answers:

- `Access-Control-Allow-Origin: *` (or the origin of the page)
- `Cross-Origin-Resource-Policy: cross-origin`

The release build (`tools/build`) writes the loader as `dist/hover-embed.js`. The Go server
sends it at `/embed/hover-embed.js` and at `/hover-embed.js`.

## 6. How the embed works

### 6.1 Loading

1. The loader reads `index.html` from the game host.
2. The loader gets each script and each style sheet that `index.html` lists.
3. The loader changes the style sheets for the shadow root. Refer to paragraph 6.3.
4. The loader puts the markup of the `<body>` of `index.html` in the game root. The game root is
   the element that takes the place of `<html>` and `<body>` in the shadow root.
5. The loader writes `window.HOVER_EMBED`. This object gives the game root, the address of the
   game host and the start route.
6. The loader joins all the scripts into one script and runs it.

The readable files and the release build use the same steps. With the release build, the loader
gets one script, one style sheet and the asset pack.

### 6.2 The private scope

The joined script is one function. Each global name of the game's scripts (for example `Game`,
`World`, `Path`) becomes a local name of this function. Thus these names do not go on the
`window` of the page.

Some libraries write their names on `window` (for example `window.jQuery`). The loader keeps a
list of these names (`LIBRARY_GLOBALS` in `embed/hover-embed.js`). For each name:

1. Before the scripts run, the loader keeps the value that the page has.
2. After each script, the function `__hoverEmbedSync` copies the new value into the local name.
   The release build puts the call after each script. The loader puts the call after each
   readable script.
3. After the last script, the loader puts the value of the page back on `window`. If the page did
   not have the name, the loader removes it.

The names `define`, `module`, `exports` and `require` are local names that have no value. Thus
the libraries do not register with a module loader of the page.

The multiplayer hub script (`/signalr/hubs`) must find jQuery on `window`. The game puts its
jQuery on `window` while this script loads, and then puts the value of the page back.

### 6.3 Styles

The loader changes each style sheet before it puts it in the shadow root:

| In the style sheet | In the shadow root |
|---|---|
| `html`, `body`, `:root` | `.hover-root` (the game root) |
| `@media` with a width or height condition | `@container hover` (the size of the game root) |
| `vw`, `vh`, `vmin`, `vmax` | `cqw`, `cqh`, `cqmin`, `cqmax` |
| A relative `url(...)` | The full address on the game host |
| `@font-face` | Goes in a `<style data-hover-game-fonts>` in the `<head>` of the page. Fonts in a shadow root do not work. |

The game root has `container-type: size`. Thus elements with `position: fixed` stay in the game
root.

### 6.4 The game in embed mode

`src/embed.js` reads `window.HOVER_EMBED` and makes `window.HoverEmbed`. Without
`HOVER_EMBED`, each `HoverEmbed` function gives the value of the game's own page. Thus the game
works as before on its own page.

In embed mode, `src/embed.js` changes the game's copy of jQuery:

| Function | Change |
|---|---|
| `$("selector")` | Finds elements in the game root. `$("html")` and `$("body")` give the game root. |
| Event handlers on `document` and `window` | Handlers for `keydown`, `keyup`, `keypress`, `mousedown`, `touchstart`, `touchmove`, `touchend` and `contextmenu` go on the game root. |
| `$(window).width()`, `.height()` | Give the size of the game root. |
| The `resize` event of `window` | Also occurs when the game root changes size. |
| `jQuery.contains` | Follows a shadow root to its host element. Without this change, jQuery 1.10 thinks that the elements of the game are not on the page. |

Other changes in embed mode:

- `src/pack.js` sends the files of the game (the folders `Images`, `3d`, `sounds`, `fonts`,
  `css`, `scripts` and `src`) to the game host. It gives pictures from the game host
  `crossOrigin="anonymous"`, so that WebGL can use them.
- Backbone keeps the route of the game (for example `#retro`) in an object. The address of the
  page does not change.
- The multiplayer hub, the scoreboard API and the share links of multiplayer games use the
  address of the game host.
- Full screen (F4 in classic mode) shows the game root, not the full page.

## 7. Limits

- Only one game can run on a page. A second `<hover-game>` element shows a message.
- The game cannot be removed from the page and started again without a page reload.
- In embed mode, `src/pack.js` changes how the page loads images, sounds and XMLHttpRequest
  addresses. It changes only addresses that are in the asset pack, or that start with a folder
  of the game (for example `Images/` or `sounds/`). If the page has its own files in folders with
  these names, use the release build: then the loader changes only the addresses in the pack.
- The `@font-face` rules of the game go on the page. If the page uses the font names of the
  game (for example "Segoe UI"), the page can get the fonts of the game.
- The query flags of the game (`?full`, `?stats`, `?nopreload`) come from the address of the
  page.

## 8. Troubleshooting

| Problem | Possible cause | Action |
|---|---|---|
| The element shows "Hover! did not load from ..." | The game host does not send CORS headers, or it is not available. | Make sure that the game host is on. Make sure that `-embed-origins` lets your website embed the game. |
| The element shows a message about the Content Security Policy. | The policy of the page blocks the script of the game. | Add `blob:` to `script-src`. Refer to paragraph 2. |
| The game does not move when you push the keys. | The game does not have the focus. | Click the game. |
| The element shows "Only one Hover! game can run on a page." | The page has more than one game element. | Remove the other game elements. |
