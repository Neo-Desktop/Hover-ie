// Original: game.js lines 719-720 (namespace part only)
// Creates the global Hover namespace that every other game file hangs its objects on.

// "|| Hover": embedded in another page (embed/hover-embed.js), the game's scripts share a private
// scope, so scripts/mazes.js made Hover there and not on the window.
var Hover = window.Hover || Hover || {};
window.Hover = Hover;
Hover.Editor = {};
Hover.views = {};
