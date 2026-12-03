# Classic mode

This document describes classic mode. Classic mode gives Hover! the look, the controls and the
rules of the 1995 Windows game. The data and the rules come from the original `HOVER.EXE`.

To open classic mode, refer to [RUNNING.md](RUNNING.md), paragraph 4.

## 1. Handling

Classic mode uses the handling of the 1995 game. The Beginner settings come from `HOVER.EXE`:

- The grip pulls a sliding craft back in line with its nose.
- The craft turns more slowly than in the modern look.
- The speed pods have the original strengths.

The other 1995 levels are faster:

- Intermediate: 3 times the acceleration of Beginner, top speed 65.
- Expert: 5 times the acceleration of Beginner, top speed 75, very little grip.

Classic mode also plays the 1995 music.

## 2. The window, the menus and the dialogs

The classic window has the menu bar and the dialogs of the 1995 game
(`src/game/22-classic-menu.js`, `css/classic-menu.css`):

| Menu | Commands |
|---|---|
| Game | Start Game (F2), Start At... (select a level), Pause (F3), Exit |
| Options | Sound Options (separate Music, Game Sounds and Engine switches), Player Controls (F8), Customize Game (F9), Full Screen (F4) |
| Help | Quick Help, About |

**Customize Game** has these settings:

- Vehicle Controls: Easy, Intermediate or Difficult.
- Maze Type: Sequential or Random.
- Show Rear View. This setting is on by default. It shows the 1995 rear-view mirror in place of
  the "HOVER 950" plate.

Some 1995 settings do not apply to this edition. These settings are grey: Speed & Detail, map
rotation and the Start At points.

The Start At and Customize Game dialogs have the layout of the 1995 dialog resources, control by
control. They use Windows 95 option buttons, check boxes and a slider.

You can move dialogs and message boxes with their title bars. The browser keeps the settings.

All text uses the Windows 95 menu font (`fonts/ms-sans-serif/`). This font is a pixel copy of MS
Sans Serif from 98.css (MIT licence).

**Options > Sounds > Music Played On** selects the music recording. Refer to
[ASSETS.md](ASSETS.md), paragraph 3.

## 3. Start of a visit

1. Classic mode shows the 1995 Quick Help box one time for each visit. The **Skip Quick Help at
   Startup** check box stops the box. The browser keeps this setting. **Help > Quick Help** shows
   the box again.
2. Below the box, the "Press F2 to start a game of Hover!" box shows. This box goes away when a
   game starts.
3. Behind the menus, classic mode shows the 1995 start-up room (the "main menu level"). This is a
   small room with neon walls, a checkered floor and the photos of the team. It comes from the
   original `MAZES\SMALL.MAZ` and `SMALL.TEX` (`scripts/small-maze.js`,
   `Images/Schemes/SMALL/Retro/`). The room does not move.
4. **Game > Start Game** (F2) starts level 1.

The hidden 1995 code `ibmab` lets you drive in the start-up room, with its song
(`src/game/23-main-menu-level.js`). Type Ctrl+I Ctrl+B Ctrl+M Ctrl+A Ctrl+B, as in 1995, or type
only the letters.

## 4. Levels

Classic mode continues as the 1995 game did:

- When you win a level, the 1995 box "Good Job! Starting level N!" shows. The game then goes to
  the next maze, with more robots. After Maze 3, the game goes back to Maze 1. With Maze Type
  Random, the game selects a random maze.
- When you lose a level, a box asks "Would you like to play again?".
- While a level loads, the classic window stays on the screen with "Loading Level N...".
- Each maze plays its 1995 song: Maze 1 plays MUSIC1, Maze 2 plays MUSIC2 and Maze 3 plays MUSIC3.

Each level uses the level table and the rules of `HOVER.EXE`
(`SinglePlayerGame.spawnClassicLevel` in `src/game/11-game.js`):

- Level 1 has one attacker robot and one flag-hunter robot. By level 16, there are 6 attackers
  and 4 flag hunters.
- Each team has 3 to 6 flags.
- Each robot, pod and flag goes to a random free position. This position is a minimum of 80
  units from all other items.
- There are 28 pods: 4 of each type. One quarter of the pods show as "?".

In classic single player, no item moves until the level-start sound stops. This is the two-second
countdown of the 1995 game.

Springs, walls and cloaks that you do not use go with you to the next level.

## 5. Pads, flags and pods

Classic mode uses the 1995 rules for the hold pads and the flag pads:

- A hold pad stops your engine for 4.5 seconds. Your craft slides to a stop. You can turn during
  this time. The hold pad cannot catch you again until you go off it.
- A flag pad gives back one flag each time you drive onto it.
- Both pads apply only when the full craft is on the pad.
- The shield stops the effect of both pads.

You can drive through flags that you cannot take.

A slow-down pod or a map-eraser pod has no effect while the shield is on. The game then plays no
sound for it.

## 6. Robots

Classic-mode robots work as in 1995 (`src/game/24-classic-robots.js`, from the robot code of
`HOVER.EXE`). Each robot has its own craft. The 2013 remake gave one shared craft to all robots
of one type.

Robots use the 1995 robot handling. Their top speed is 40, 50 or 60 for each tick, by difficulty.
This is a little slower than your craft. Robots think 20 times each second.

- **Attackers:** An attacker sees you on the same floor at a distance of 5,000, 7,000 or 10,000
  units, by difficulty. An attacker does not see you when you have a cloak. An attacker chases
  you at full speed.
- **Flag hunters:** A flag hunter goes to one of your flags that it can see within 5,000 units.
- **Other cases:** The robot goes to the nearest free beacon that it can see. It then plans 3 or
  4 beacons ahead, to a position from which it can see its goal. If it has no goal, it moves
  randomly. Only one robot at a time can claim a beacon, thus the robots spread out.
- **Collisions:** After a robot hits a wall or a craft, it goes backward for 3 seconds. It then
  stops and thinks again. Thus a robot cannot hold you against a wall.
- **Craft collisions:** Crafts collide by the 1995 rule. The approach speed goes from one craft
  to the other. The game pushes crafts apart only when they are deep in each other. The game
  never pushes a craft into a wall.
- **Walls and edges:** A wall pushes a craft away from the wall. A craft that touches a wall can
  move only away from the wall. No craft can go off the edge of the maze.
- **Flags and pods:** Both robot types take your flags. Robots never take pods.

The drones of the modern look use the same rules and collide in the same way. Each drone has its
own craft. The drones keep the modern models and the modern handling. The number of drones and
flags on each level follows the 1995 level table, as in classic mode. Refer to
[MODERN-MODE.md](MODERN-MODE.md), paragraph 1.1. The craft that you select (Easy, Normal or Hard) sets how far an attacker sees and how far
ahead drones plan.

In the debug view, the stats line shows the task of each robot. Refer to
[RUNNING.md](RUNNING.md), paragraph 4.

## 7. Scores

Classic mode calculates the score with the 1995 rules from `HOVER.EXE`:

- The top-right box of the dashboard shows the score in the green LED digits of the original.
- These items give points:
  - each robot flag that you take,
  - each of your flags that stands when you win a level ("Bonus Score"),
  - a level bonus for a game that you start with Start At.
- Each of these items gives more points on higher levels and on harder settings.
- Start At shows the value of the level that you select.
- A new game, Start At, a defeat or Exit ends the score.
- A score in the top 15 asks for your name for High Scores.

### 7.1 The High Scores box

| Tab | Contents |
|---|---|
| **Top 15** | The 1995 page. |
| **More Scores** | A list of the board after the first 15 rows. |
| **Your Scores** | The finished games of this browser, newest first: the date, the level, the vehicle controls and the score. Your best score shows in bold. The browser keeps the last 100 games. |

Below the Top 15 and More Scores tabs, the box shows your last score and your best score. Each
score shows its worldwide position among all recorded games, for example "12,345 (#37 of 512)".

Your own rows show in bold. The name box shows the name that you typed last. A new player has the
name "Player #<number>" until the player types a name. For example, the twelfth player that the
server sees is "Player #12".

The browser also keeps your last score and your best score. Thus they show without the server.
Without the server (for example, when another web server sends the files), the browser keeps all
the scores.

The table of the server and the table of the browser start with the default high scores of the
1995 game: Greg, John, Josh, Steve, Larry, Jo, Jon, Patrick, Julie, Tony, Charles, Joy, Jennifer,
Harley and Kevin. The scores go from 24,570 down to 1,638, mixed as the original does. Each table
is saved when it is made, thus the order does not change. The worldwide positions on the server
include these 15 scores.

For the score checks of the server, refer to [SERVER.md](SERVER.md).

## 8. Maze 3 ceiling

The large central hall of Maze 3 has its 1995 stone ceiling again. The ceiling comes from
`MAZES\MAZE3.MAZ`: a CBASE_00 roof at height 768 above all of the cross-shaped hall. The 2013
data put this ceiling on top of one pillar. Thus the rock "sky" showed above the hall.

The 1995 game shows the 256-pixel rock background 15 times around the horizon. This edition does
the same. But all rooms have a roof, thus you almost never see it.

## 9. Desktop icons

The desktop to the left of the classic window has these icons, from top to bottom:

| Icon | Label | Action |
|---|---|---|
| Computer | Home | Opens the title screen. |
| Internet shortcut | syd.yt | Opens <https://syd.yt/> in a new tab. |
| GitHub mark | GitHub | Opens <https://github.com/Neo-Desktop/Hover-ie> in a new tab. |

This edition does not have the 2013 icons tweet.exe, share_fb.exe and FUNSTUFF (D:), or the
share wizard of tweet.exe and share_fb.exe.

The syd.yt and GitHub icons are in `Images/ui/retro-desktop-links.png`. To change this picture:

1. Change the source icons in `tools/desktop-icons/icons/` (32 x 32 pixels), or change the
   labels in `tools/desktop-icons/build.py`.
2. From the repository root, run `python3 tools/desktop-icons/build.py` (Pillow is necessary).
3. If you add or move an icon, change the `#retroSydyt` and `#retroGithub` rules in
   `css/game.css`, and the links in `src/game/16-templates.js` and
   `src/templates/retroHud.html`.

## 10. Team colour of the dashboard

The 1995 dashboard is red. In classic-mode multiplayer, the player on the blue team gets a blue
dashboard. The blue dashboard has these changes:

- The red trim and the craft in the right panel are blue.
- The gold bezels are silver.
- The small rectangle that joins the trim in the middle is gold.

The cork, the pickup icons, the shield icon and the engine lights do not
change.

When the server sets the team of the player, `RetroHud.onTeamUpdate` (`src/game/05-hud.js`) puts
the class `team-red` or `team-blue` on `#hud`. The `.retro.team-blue` rules in `css/game.css` then
show the blue images.

The blue images are `Images/ui/dash_top_blue.png` and `Images/ui/dash_bottom_blue.png`. To make
them again from the red images:

1. From the repository root, run `python3 tools/classic-dash-blue/build.py` (Pillow is
   necessary).
2. If an item does not change, or a different item changes, change the limits or the boxes at
   the top of the script.
