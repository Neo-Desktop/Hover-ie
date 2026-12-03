# Release build and continuous integration

This document describes the release build and the GitHub build.

The text follows ASD-STE100 Simplified Technical English.

## 1. Release build

The release build is for a game on the internet. `tools/build` changes the readable files into
four files in `dist/`. It also writes `hover-embed.js`, the shrunk embed loader. Refer to
[EMBEDDING.md](EMBEDDING.md).

| File | Contents |
|---|---|
| `index.html` | The page. |
| `script.<fingerprint>.js` | All the scripts that `index.html` lists, in their sequence, combined and shrunk. Size: 1.2 MB, or 280 KB when compressed. |
| `style.<fingerprint>.css` | The two style sheets, combined and shrunk. The fonts and the pictures of the title screen are in this file, thus the title screen shows immediately. |
| `assets.<fingerprint>.pack` | All the other pictures, 3D models and sounds of the game (approximately 67 MB). The pack downloads while the title screen shows. If you open a different screen before the pack is available, the loading screen shows the progress. |

### 1.1 Procedure: make and send the release build

1. Make the build:

   ```sh
   cd tools/build && go run .
   ```

   The first time, Go downloads esbuild (the library that shrinks the files).

2. Start the server with the build:

   ```sh
   cd server && go run . -root .. -dist
   ```

   Alternatively, use `./server/bin/hover-server -dist`.

### 1.2 Fingerprints and caching

The fingerprint is the start of the SHA-256 of each file. Thus a changed file gets a new name.

With `-dist`, the server sends these instructions to browsers:

- Keep the fingerprinted files for one year. Do not ask again
  (`Cache-Control: public, max-age=31536000, immutable`).
- Check `index.html` on each visit (`no-cache`). This file gives the names of the other files.

The server sends the script and the style sheet with gzip compression.

The files of the previous build stay in `dist/` for pages that are open before an update. The
build removes older files.

A different web server can send `dist/` in the same way. But multiplayer and the high scores
need the `/signalr/` and `/api/` addresses of the Go server.

### 1.3 The asset pack

`src/pack.js` is the first script in `index.html`. Without the release build, it does nothing.
With the release build, it downloads the pack. It then gives in-memory copies to the usual file
addresses of the game (`Images/...`, `/3d/...`, `sounds/...`). Thus the game code does not change.

The pack has only the `.m4a` files of the sounds. The game plays `.m4a` in all browsers that
support it. The `.ogg` files were for the other browsers. The pack does not have the original
`.WAV` files and `.mid` files.

The release page does not have the share-picture tags and the tile tags of the page head. These
tags need a full web address.

## 2. Continuous integration

`.github/workflows/build.yml` runs on GitHub for each push and each pull request. You can also
start it from the Actions tab. The workflow does these steps:

1. It checks and tests the server (`go vet`, `go test`).
2. It builds the server program for Windows, macOS (Intel and Apple silicon) and Linux (x64 and
   ARM).
3. It makes the release build (`tools/build`). It then checks the result:
   - the four files and their fingerprinted names,
   - that the server starts with the files and sends them with the caching of paragraph 1.2,
   - that the server sends the embed loader with its CORS headers.
4. It uploads `hover-release`. This folder is ready to run on all systems. It contains:
   - the release build in `dist/`,
   - the server programs,
   - `index.html`,
   - `scripts/mazes.js` (the server reads the mazes from this file).

To use `hover-release`, start the server program for your system from the folder, with `-dist`.

When you push a tag such as `v1.0.0`, the workflow also attaches the folder, as a zip file, to a
GitHub release.

### 2.1 Container image

The `container` job builds the container image (`Dockerfile`). It starts the image and waits for
its health check. For a push to `main` or a version tag, it then publishes the image for
`linux/amd64` and `linux/arm64` to `ghcr.io/neo-desktop/hover-ie`. Pull requests do not publish.
Refer to [DOCKER.md](DOCKER.md).
