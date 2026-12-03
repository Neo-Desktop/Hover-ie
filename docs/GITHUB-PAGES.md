# Single-player build on GitHub Pages

This document tells you how to publish the single-player build of Hover! on GitHub Pages.

## 1. Summary

- GitHub Pages is a static host. It sends files only. It cannot run the Go server in `server/`.
- Thus the GitHub Pages build is a single-player build. It does not have multiplayer.
- The workflow `.github/workflows/pages.yml` makes the build and publishes it. It runs on each
  push to `main`. You can also start it from the Actions tab.
- The build works at the root of a domain and in a subfolder (for example
  `https://<owner>.github.io/hover-ie/`).

## 2. Differences from the full game

| Item | Full game (with the Go server) | Single-player build |
|---|---|---|
| Single player, modern look | Yes | Yes |
| Single player, classic (Windows 95) look | Yes | Yes |
| Multiplayer and Local Game | Yes | No. The title screen does not show the buttons. The multiplayer addresses (`#multiplayer`, `#mp/...`, `#classic-multiplayer`, `#local-game...`) open the title screen. |
| Classic and modern high scores | Kept on the server, checked by the server | Kept in the browser only |

## 3. Enable GitHub Pages (one time)

1. On GitHub, open the repository.
2. Open **Settings > Pages**.
3. In **Build and deployment > Source**, select **GitHub Actions**.
4. Open the **Actions** tab. Select the **Pages** workflow. Click **Run workflow**, or push to
   `main`.
5. When the workflow is complete, the **deploy** job shows the address of the site.

If the **Source** is not **GitHub Actions**, the **deploy** job fails.

## 4. Make the build on your computer

```sh
cd tools/build
go run . -single-player -out ../../out/pages
```

The build tool writes these files to `out/pages/`:

| File | Description |
|---|---|
| `index.html` | The page. It sets `window.HOVER_SINGLE_PLAYER = true`. |
| `script.<fingerprint>.js` | All the scripts, combined and made smaller. |
| `style.<fingerprint>.css` | All the style sheets, combined and made smaller. |
| `assets.<fingerprint>.pack` | The pictures, 3D models and sounds (approximately 85 MB). |
| `hover-embed.js` | The embed loader (refer to [EMBEDDING.md](EMBEDDING.md)). |

The single-player build does not write `.gz` copies. A static host does not use them.

To test the build, serve `out/pages/` with a static web server. For example:

```sh
cd out/pages && python3 -m http.server 8000
```

Then open `http://localhost:8000/`.

## 5. How the single-player mode works

- The build tool option `-single-player` adds `window.HOVER_SINGLE_PLAYER=true` to `index.html`.
- `src/game/17-settings.js` reads this value into `Hover.settings.singlePlayerOnly`.
- When `Hover.settings.singlePlayerOnly` is true:
  - The title screen does not show **Multiplayer** or **Local Game**
    (`src/game/16-templates.js`, `src/game/19-views-home.js`).
  - The router sends the routes that need the server to the title screen
    (`serverRoutes` in `src/game/20-app.js`).
  - Classic mode does not ask the server for high scores. It keeps them in the browser
    (`src/game/22-classic-menu.js`).
  - Modern mode does not ask the server for high scores. It keeps them in the browser
    (`src/game/25-modern-score.js`).
- The readable files and the usual release build do not set the value. They keep multiplayer.

## 6. Limits of GitHub Pages

- A published site must be 1 GB or smaller. The build is approximately 90 MB.
- GitHub Pages has a soft limit of 100 GB of transfer each month. Each new player downloads
  approximately 90 MB.
- Refer to the GitHub documentation, "GitHub Pages limits", for the current values.
