# The Go server

This document describes the Go server in `server/`. The server replaces the original Azure
backend. It sends the game files, keeps the high scores and runs the multiplayer games.

The text follows ASD-STE100 Simplified Technical English.

To start the server and for its options, refer to [RUNNING.md](RUNNING.md).

## 1. Parts of the server

| File | Function |
|---|---|
| `main.go` | Start-up and options. |
| `static.go` | Sends the files. |
| `signalr.go` | The SignalR 2 protocol. |
| `hub.go` | The multiplayer games. |
| `api.go` | The scoreboard API and the maze API. |
| `mazes.go` | Reads the mazes from `scripts/mazes.js`. |
| `highscores.go` | The classic-mode high scores. |
| `cors.go` | The CORS headers for the embed loader. Refer to [EMBEDDING.md](EMBEDDING.md). |

The server finds file names without regard to case. The game does not always use the same case as
the disk (for example, `images/` and `Images/`). The original Windows hosting also found names
without regard to case.

## 2. High scores

The server keeps the classic-mode high scores in `server/data/highscores.json`. The `-scores
<file>` option puts them in a different file.

The server also keeps:

- a longer named board of the best 100 games. A score that is sufficient for this board asks
  for a name;
- a record of each finished, checked game (`server/data/results.json`).

For the High Scores box in the game, refer to [CLASSIC-MODE.md](CLASSIC-MODE.md), paragraph 7.

### 2.1 Score checks

The browser never sends a score. The server calculates each score:

1. The server decides the positions of the flags for each level.
2. The browser tells the server about each flag that you take and each level that you win.
3. The server checks each report:
   - Only robot flags of the server count, in the correct sequence.
   - The time between two flags must be sufficient for a craft at full speed to drive between
     them.
   - A win counts only when you took all the flags.
   - Each address can start only a small number of new games each hour.
   - Each game gives only one entry.
4. The server calculates the score.

The server refuses changed or repeated requests. To make a false score, a player must play a
believable game in real time.

### 2.2 Player ids

1. On the first visit, the server gives each browser a player id. The id is a random UUID that
   the server signs with its key (`server/data/player-key`). Thus nobody can make up an id.
2. The browser keeps the id in local storage (`hoverClassicPlayer`). It also keeps the name that
   you typed last for the high scores.
3. A new game needs a valid id. The server limits new games for each id and for each address.
4. The server records high-score rows with the id. Other players never see the id.

The server counts the player ids that it gives. It uses this count for the default names, for
example "Player #12".

## 3. The multiplayer hub

Only the browser side of the original multiplayer is available, with the list of the twelve hub
methods. `server/hub.go` makes the server again from the messages that the browser sends and
expects.

Some behaviour of the original is not known. `server/hub.go` marks these locations "estimate":

- team assignment,
- flag selection,
- no pod respawn,
- no default time limit,
- high scores.

## 4. Data that the server keeps

The server keeps these files in `server/data/` by default. Git does not track this folder.

| File | Contents |
|---|---|
| `highscores.json` | The high scores. |
| `results.json` | All finished, checked games. |
| `player-key` | The key that signs the player ids. Keep this file secret. |
