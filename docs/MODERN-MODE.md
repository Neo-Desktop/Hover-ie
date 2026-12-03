# Modern mode

This document describes the single-player rules of modern mode: levels, scores, high scores and
the dashboard. Modern mode is the 2013 look of Hover!. For the Windows 95 look, refer to
[CLASSIC-MODE.md](CLASSIC-MODE.md).

The code is in `src/game/25-modern-score.js`, `src/game/19-views-game.js` and
`src/game/11-game.js`.

## 1. Levels

The 2013 remake stopped the game after three mazes, and each maze was level 1. This edition
continues as classic mode does:

1. A game starts at level 1 in Maze 1.
2. When you take all the drone flags, you win the level. The game then goes to the next maze. After
   Maze 3, the game goes back to Maze 1.
3. Each won level adds 1 to the level number. The loading text shows the level, for example
   "Loading Level 4...".
4. Springs, walls and cloaks that you do not use go with you to the next level.
5. When the drones take all your flags, the game ends. The game-over screen shows (paragraph 4).

### 1.1 Difficulty progression

Each level uses the 1995 level table of classic mode (`CLASSIC_LEVELS` in `src/game/11-game.js`):

| Level | Attacker drones | Flag-hunter drones | Flags for each team |
|---|---|---|---|
| 1 to 3 | 1 | 1 | 3 |
| 4 | 2 | 1 | 4 |
| 5 | 2 | 2 | 4 |
| 6 | 2 | 2 | 5 |
| 7 | 3 | 2 | 5 |
| 8 | 3 | 2 | 6 |
| 9 | 3 | 3 | 6 |
| 10 to 12 | 4 | 3 | 6 |
| 13 to 15 | 5 | 4 | 6 |
| 16 and higher | 6 | 4 | 6 |

The drones keep the modern models and the modern handling. The craft that you select sets how far
an attacker sees you and how far ahead the drones plan. Refer to [CLASSIC-MODE.md](CLASSIC-MODE.md),
paragraph 6.

## 2. Scores

Modern mode uses the 1995 points of classic mode (`Hover.classicScoreRow`,
`src/game/22-classic-menu.js`). The craft that you select sets the difficulty:

| Craft | 1995 difficulty |
|---|---|
| Easy | Easy |
| Normal | Intermediate |
| Hard | Difficult |

These items give points:

- Each drone flag that you take. On level 1, this is 900, 1,000 or 1,100 points.
- Each of your flags that stands when you win a level. On level 1, this is 2,250, 2,500 or 2,750
  points.

The points increase on each level up to level 16. Modern mode has no level bonus, because a modern
game always starts at level 1.

The score continues from level to level. A new game starts at 0.

## 3. The dashboard

The dashboard is 70 px lower than in the 2013 remake. Thus you see more of the maze in front of
your craft.

- The view of the maze is 645 px high (575 px in the remake). The picture above the 70 new rows is
  the same as before (`Game.extendViewDown`, `src/game/11-game.js`).
- The frame pictures are `Images/ui/dash-overlay-blue-lowered.png` and
  `Images/ui/dash-overlay-red-lowered.png`. To make them again, refer to paragraph 3.1.

The score bar is on top of the dashboard, between the Momentum and Speed gauges:

- It shows "SCORE", the score (six digits or more) and the level ("LVL 4").
- Its back is behind the frame picture. Thus the red trim of the dashboard shows in front of it.
- It shows only in single player. Multiplayer does not show it.

When you get points for a flag, the points show for 2 seconds in the middle of the screen, for
example "+1,500 FLAG CAPTURED".

When you win a level, the message "Level N Complete!" shows the points for your flags that stand,
and the score.

### 3.1 Procedure: make the lowered frame pictures again

1. Make sure that Pillow is installed (`pip install Pillow`).
2. From the repository root, run `python3 tools/modern-dash/build.py`.
3. If you change `SHIFT` in the script, change these values to the same number:
   - `EXTRA_BOTTOM` in `Hover.dimensions.modern` (`src/game/04-ai-and-input.js`),
   - the `bottom` of `.modern #dash-bottom` and `.modern #dash-score-back` (`css/game.css`).
4. If you change the dashboard position, also change the `height` of `.modern #cloakOverlay` and
   `.modern #gameMessageBackground`.

## 4. Game over and high scores

When the drones take all your flags, the game-over screen shows:

- Your score, your level and, from the server, the worldwide position of the score (for example,
  "#13 of 512").
- A box for your name, if the score goes into the high scores. The box shows the name that you
  typed last.
- The 10 best scores.
- **Play Again**, which starts a new game at level 1 with the same craft. **Home** goes to the
  title screen. Both put your score into the high scores with the name in the box. The Enter key
  does the same as Play Again.

If you leave a game before the end (for example, with the HOVER logo), the score goes into your
record and into the record of all games, but not into the high scores.

### 4.1 Where the scores are kept

| Server | Where the scores are |
|---|---|
| The Go server of this repository | The server checks each game and keeps the modern table. Refer to [SERVER.md](SERVER.md), paragraph 2. |
| No server, for example GitHub Pages | The browser keeps the table (`hoverModernHighScores` in local storage). |

The browser also keeps your last score, your best score and your last 100 games
(`hoverModernScores` in local storage).

Modern mode and classic mode use the same player id and the same name. Each mode has its own
table.

The table of the server and the table of the browser start with the 15 default names and scores of
the 1995 game. Refer to [CLASSIC-MODE.md](CLASSIC-MODE.md), paragraph 7.1.
