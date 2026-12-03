# Source layout

This document describes the files and folders of the repository.

| Path | Contents |
|---|---|
| `index.html` | The page. It loads the readable libraries, the maze data, the asset list and the game. |
| `src/game/` | The game, de-minified into named files (`00-namespace.js` to `25-modern-score.js`). The page loads them in this sequence. Each file tells which lines of the original it came from. |
| `src/templates/` | The HTML templates of the game, as HTML that you can edit. The game uses the copies in `src/game/16-templates.js`. |
| `src/vendor/` | Readable copies of the third-party libraries (jQuery, underscore, Backbone, SignalR client, Modernizr, three.js r61 and others). Refer to `src/vendor/README.md`. |
| `src/assets.js` | The readable list of the sounds and images that the game loads. It replaces `scripts/cdn-files.js` of the original. |
| `src/pack.js` | Loads the asset pack of the release build. Without the release build, it does nothing. Refer to [BUILD.md](BUILD.md). |
| `src/embed.js`, `embed/hover-embed.js` | The game side and the loader for embedding the game in pages of other websites. `embed/demo.html` is a demo page. Refer to [EMBEDDING.md](EMBEDDING.md). |
| `scripts/mazes.js` | The three mazes and their texture schemes (readable data). |
| `scripts/small-maze.js` | The 1995 start-up room. Refer to [CLASSIC-MODE.md](CLASSIC-MODE.md). |
| `server/` | The Go server, with its own Go module (`go.mod`, `go.sum`, `vendor/`). Refer to [SERVER.md](SERVER.md). |
| `tools/build/` | Makes the release build in `dist/`, with its own Go module. Refer to [BUILD.md](BUILD.md). |
| `tools/render-music.sh`, `tools/music/` | Record the classic music sets. Refer to [ASSETS.md](ASSETS.md). |
| `tools/modern-dash/` | Makes the lowered frame pictures of the modern dashboard. Refer to [MODERN-MODE.md](MODERN-MODE.md), paragraph 3.1. |
| `tools/desktop-icons/` | Makes the picture of the classic desktop link icons. Refer to [CLASSIC-MODE.md](CLASSIC-MODE.md), paragraph 9. |
| `tools/modern-header-links/` | Makes the picture of the syd.yt and GitHub links in the modern game header. Refer to [RUNNING.md](RUNNING.md), paragraph 5. |
| `css/`, `fonts/`, `Images/`, `3d/`, `sounds/` | Assets. |
| `docs/` | The technical documentation. |
| `.github/workflows/build.yml` | The GitHub build. Refer to [BUILD.md](BUILD.md). |
| `Dockerfile`, `.dockerignore` | The container image of the server. Refer to [DOCKER.md](DOCKER.md). |

The game does not always use the same case as the disk for file names (for example, `images/` and
`Images/`). The server finds names without regard to case.
