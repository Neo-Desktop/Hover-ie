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
| `proxy.go` | The client address behind a reverse proxy, and the security headers. |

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

### 3.1 Limits

The server limits the resources that one client can use. Thus one client cannot stop the games of
the other players.

| Limit | Value |
|---|---|
| Multiplayer connections, in total | 2000 (option `-max-connections`) |
| Multiplayer connections for each client address | 32 (option `-max-connections-per-ip`) |
| Size of a request body or a WebSocket message | 64 KB |
| Hub calls for each connection | 60 each second, 120 at one time |
| Messages that wait for one connection | 512. If the client does not read them, the server closes its WebSocket. |
| Games open at one time | 500 |
| New games for each connection | 3 each minute |
| Game that nobody joined | Removed after 2 minutes |
| Player name | 26 characters |
| Craft state, or a call that the hub sends to other players | 8 KB, 64 fields |
| Classic game: level restarts with new handling | 3 for each game |

The hub never waits for the network. Each connection has a queue and a writer of its own. A
WebSocket that sends nothing for 45 seconds closes. The server sends a ping every 10 seconds, and
the browser answers it.

The server accepts WebSockets only from its own website and from the origins of
`-embed-origins`.

The multiplayer best times come from the reports of the browsers. The server accepts one time for
each game, and only after the game starts. The server keeps these times in memory only.

### 3.2 Client addresses behind a reverse proxy

The limits for each address need the real address of the client. Behind a reverse proxy, all
requests come from the address of the proxy. Use `-trusted-proxies` to name the proxy. Refer to
[DOCKER.md](DOCKER.md).

The server reads `X-Forwarded-For` only from a trusted proxy. It reads the header from right to
left, and uses the first address that is not a trusted proxy.

## 4. Data that the server keeps

The server keeps these files in `server/data/` by default. Git does not track this folder.

| File | Contents |
|---|---|
| `highscores.json` | The high scores. |
| `results.json` | All finished, checked games. |
| `player-key` | The key that signs the player ids. Keep this file secret. |

The server writes the count of player ids at most 30 seconds after it changes, and when it stops.
