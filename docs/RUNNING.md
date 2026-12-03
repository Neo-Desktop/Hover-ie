# Running Hover!

This document tells you how to start the Go server and play the game on your computer.

The text follows ASD-STE100 Simplified Technical English.

## 1. Requirements

- Go 1.25 or later.
- No internet connection. The dependencies of the server are in `server/vendor/`.

You can also use a ready-built server program. The GitHub build makes server programs for
Windows, macOS and Linux. Refer to [BUILD.md](BUILD.md).

## 2. Procedure: start the server

1. Go to the `server` folder.
2. Start the server with the repository root as its file root:

   ```sh
   cd server && go run . -root ..
   ```

3. Alternatively, build the server program one time. Then start it from the repository root:

   ```sh
   cd server && go build -o bin/hover-server . && cd .. && ./server/bin/hover-server
   ```

4. Open <http://localhost:8080/> in a browser.

## 3. Server options

| Option | Function |
|---|---|
| `-root <folder>` | Sets the repository root, which holds `index.html`. By default, the server finds it automatically. |
| `-addr :9000` | Uses a different port. The default port is 8080. |
| `-match-minutes 10` | Gives multiplayer games a time limit. By default, a game continues until a team takes all the flags. |
| `-scores <file>` | Keeps the high scores in a different file. Refer to [SERVER.md](SERVER.md). |
| `-dist` | Sends the release build from `dist/`. Refer to [BUILD.md](BUILD.md). |
| `-embed-origins` | Limits the websites that can embed the game, and the websites that can open a multiplayer WebSocket. Refer to [EMBEDDING.md](EMBEDDING.md). |
| `-trusted-proxies <list>` | Names the reverse proxies (addresses or ranges, for example `172.16.0.0/12`). For a request from one of them, the server gets the client address from `X-Forwarded-For`. Refer to [DOCKER.md](DOCKER.md). |
| `-max-connections 2000` | Sets the maximum number of multiplayer connections. 0 gives no limit. |
| `-max-connections-per-ip 32` | Sets the maximum number of multiplayer connections for each client address. 0 gives no limit. |
| `-healthcheck` | Asks the server that runs at `-addr` for `/healthz`, then stops. The exit status is 0 if the server answers. The container image uses this option. |

You can also set each option with an environment variable. The name is `HOVER_` and the option
name in capital letters, with `_` for `-`. For example, `HOVER_EMBED_ORIGINS` sets
`-embed-origins`. An option on the command line overrides its environment variable.

## 4. Game addresses

| Address | Result |
|---|---|
| <http://localhost:8080/> | The home screen. |
| <http://localhost:8080/classic> or <http://localhost:8080/#retro> | Classic mode (the Windows 95 look), Beginner level. |
| <http://localhost:8080/#retro/intermediate> | Classic mode, Intermediate level: 3 times the acceleration, top speed 65. |
| <http://localhost:8080/#retro/expert> | Classic mode, Expert level: 5 times the acceleration, top speed 75, very little grip. |
| <http://localhost:8080/#retro/beginner> | Classic mode. Sets the level back to Beginner. |
| <http://localhost:8080/classic-multiplayer> | Classic multiplayer. |
| `/?retro=1&mazeId=44&level=10#debug` | The debug view. Remove `retro=1` for the modern look. |

You can also type `bambi` on the title screen to open classic mode. The original game asked for
this.

## 5. The home screen

**Single Player** and **Multiplayer** first ask which Hover! to play:

- The orange **Modern** button opens the screens of the 2013 remake. You choose a craft, or you
  make a multiplayer game.
- The **Classic (Windows 95)** button opens classic mode. Single player opens on the 1995
  start-up room. Multiplayer opens on the create screen and makes a classic-look game.
- **Back** goes back to the two buttons.

The home screen links to the source at <https://github.com/Neo-Desktop/Hover-ie>. The link is
in the top-right corner of the "HOVER!" logo, in the location of the 2013 Tweet and Share links.
The link shows:

- The GitHub mark and the name of the repository.
- The number of stars and the number of forks of the repository.

The browser gets the two numbers from the public GitHub API (`api.github.com`). Thus the numbers
also show in the single-player build on GitHub Pages. The browser keeps the numbers in
`localStorage` for one hour. This keeps the page below the API limit of 60 requests each hour.
If the request fails (for example, the computer is offline or the limit is reached), the page
shows the last numbers that it kept. If the page has no numbers, it shows only the name.

The icons are the GitHub Octicons "mark-github", "star" and "repo-forked" (MIT licence). This
edition removes the Tweet and Share links. It also removes the "a collaboration with Internet
Explorer" badge and the Microsoft copyright, privacy and terms links of the 2013 site.

The header of the modern game screen has these items, from left to right:

- The "HOVER" logo. It opens the home screen. This edition does not show the Internet Explorer
  part of the 2013 logo.
- **SYD.YT**. It opens <https://syd.yt/> in a new tab.
- **GITHUB**. It opens <https://github.com/Neo-Desktop/Hover-ie> in a new tab.
- **SOUND ON** / **SOUND OFF**.
- The gear menu. A click outside the open menu closes it.

The SYD.YT and GITHUB links replace the 2013 Tweet and Share links. Their picture is
`Images/ui/modern-header-links.png`. To make it again, run
`node tools/modern-header-links/build.js` from the repository root (Playwright is necessary).

## 6. Procedure: play a multiplayer game

1. On the home screen, select **Multiplayer**.
2. Make a game.
3. Open the link that the game shows in other browser windows or on other computers.
4. On other computers, replace `localhost` with the network address of the server computer.

For classic multiplayer, select **Multiplayer > Classic (Windows 95)**. Alternatively, open
<http://localhost:8080/classic-multiplayer>. All players who join through the link of the game
play in the classic look with the 1995 Beginner handling. The other players show as the 1995
drones.

## 7. Settings that the browser keeps

The game keeps your last choices in the local storage of the browser:

- Classic mode opens with the level that you selected last. You select the level in **Customize
  Game** or with an address such as `#retro/expert`.
- The craft chooser of the modern look starts on the craft that you selected last.

## 8. Window size

The game window changes its size to fill the browser window (`src/game/21-fit-to-screen.js`).
This edition adds this function. The original game kept a fixed size on large screens.
