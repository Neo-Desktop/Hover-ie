# Hover.ie - source recovery

<p align="center">
  <img src="docs/images/modern-home.jpg" alt="The Hover! title screen" width="32%">
  <img src="docs/images/modern-game.jpg" alt="Modern mode, with the score bar on the dashboard" width="32%">
  <img src="docs/images/classic-mode.jpg" alt="Classic mode, with the Windows 95 window and dashboard" width="32%">
</p>

Hover! (hover.ie, 2013) was the WebGL remake of the Windows 95 capture-the-flag game, made by
Microsoft and Dan Church. This repository brings it back to life:

- **A readable rebuild** of the last version of the site (July 2017), with every asset that the
  Wayback Machine kept.
- **Classic mode**, which plays like the 1995 game: its window and menus, handling, levels,
  scoring and music, all read from the original `HOVER.EXE`.
- **Program-accurate enemy AI**: the robots think, chase, plan routes and collide by the rules of
  the robot code in `HOVER.EXE`, in classic mode and in modern mode.
- **Classic music rendered from the original MIDI files**, recorded with the Windows GS
  wavetable and with emulated Sound Blaster, ESS, Roland MT-32 and Roland SC-88 synthesizers.
- **Modern mode that plays on**: the levels loop through the three mazes with the 1995 difficulty
  progression, a score bar on the dashboard, and checked high scores.
- **A small Go server** that replaces the original Azure backend: multiplayer, high scores and
  the maze API.
- **A release build** that packs the game into four files, and an **embed loader** that puts the
  game on any website without an iframe.

## Quick start

With Go 1.25 or later (no internet needed):

```sh
cd server && go run . -root ..
```

Then open <http://localhost:8080/>. For classic mode, open <http://localhost:8080/classic>.
Ready-built server programs for Windows, macOS and Linux come from the GitHub build. To run the
server on your own machine with Docker, see [docs/DOCKER.md](docs/DOCKER.md).

## How it fits together

```mermaid
flowchart LR
    B["Browser<br/>(game: src/, index.html)"] -- "files" --> S["Go server<br/>(server/)"]
    B -- "SignalR: multiplayer" --> S
    B -- "/api/: high scores, mazes" --> S
    T["tools/build"] -- "release build (dist/)" --> S
    E["Other websites"] -- "embed/hover-embed.js" --> B
```

## Documentation

The technical documentation is in [docs/](docs/README.md):

- [Running the game](docs/RUNNING.md): server options, game addresses and multiplayer.
- [Modern mode](docs/MODERN-MODE.md): levels, scores, high scores and the dashboard.
- [Classic mode](docs/CLASSIC-MODE.md): menus, rules, levels, robots and scores.
- [The Go server](docs/SERVER.md): high scores, score checks and the multiplayer hub.
- [Release build and CI](docs/BUILD.md).
- [Deploying with Docker](docs/DOCKER.md).
- [Single-player deployment to GitHub Pages](docs/GITHUB-PAGES.md).
- [Embedding the game in other websites](docs/EMBEDDING.md).
- [Source layout](docs/SOURCE-LAYOUT.md).
- [Assets and music recordings](docs/ASSETS.md).
