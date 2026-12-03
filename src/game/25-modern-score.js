// Added in this edition: scores and high scores for modern single player.
//
// Modern single player now plays on like classic mode: each won level goes to the next maze (back
// to the first after the third) and the level number rises, with more drones and flags from the
// 1995 level table (SinglePlayerGame.spawnDrones and spawnFlags in 11-game.js). The game ends when
// the drones take all of your flags.
//
// The points are the 1995 points of classic mode (Hover.classicScoreRow, 22-classic-menu.js): a
// drone flag that you take, and each of your flags that stands when you win a level. The Easy,
// Normal and Hard crafts count as the 1995 Easy, Intermediate and Difficult settings.
//
// When the game runs on its own server, the server checks each game and keeps the modern table
// (api/modern/, server/highscores.go), as it does for classic mode. Both modes use one player id
// and one name. Without the server (for example on GitHub Pages) the browser keeps the scores.
//
// The score shows in a bar on top of the dashboard (#dash-score, css/game.css). Points that you
// get show for a short time in the middle of the screen (#score-popup).

(function ($, Hover) {
    var TABLE_SIZE = 10; // the rows that the game-over screen shows
    var BOARD_SIZE = 100; // the rows that the browser keeps without the server
    var HISTORY_SIZE = 100;
    var NAME_LENGTH = 26;
    var DEFAULT_NAMES = ["Greg", "John", "Josh", "Steve", "Larry", "Jo", "Jon", "Patrick", "Julie", "Tony", "Charles",
        "Joy", "Jennifer", "Harley", "Kevin"];

    /**
     * The game in progress ("run"): from level 1 until the drones take all of your flags.
     * view: the GameView that plays it now; handoff: true while the next level's GameView is made;
     * session, seq, queue, plan: the server's game id, the number of the last report, the reports
     * in order, and the flag positions for the next level ({ mazeId, red, blue }).
     */
    var run = null;

    /**
     * The browser's own record of modern games: { lastScore, bestScore, history }. The history has
     * the finished games, newest first: { score, level, difficulty, at }.
     */
    var record = (function () {
        var stored = {};
        try {
            stored = JSON.parse(window.localStorage.getItem("hoverModernScores") || "{}") || {};
        } catch (error) {
            stored = {};
        }
        return {
            lastScore: stored.lastScore > 0 ? stored.lastScore : 0,
            bestScore: stored.bestScore > 0 ? stored.bestScore : 0,
            history: _.isArray(stored.history) ? stored.history : [],
            save: function () {
                try {
                    window.localStorage.setItem("hoverModernScores", JSON.stringify({
                        lastScore: this.lastScore,
                        bestScore: this.bestScore,
                        history: this.history
                    }));
                } catch (error) {
                    // Private browsing: kept for this visit only.
                }
            }
        };
    })();

    /** Sends one request to the modern high-score API; `body` null makes a GET. */
    function modernApi(action, body, done, fail) {
        $.ajax({
            type: body ? "POST" : "GET",
            url: HoverEmbed.url("/api/modern/" + action),
            data: body ? JSON.stringify(body) : undefined,
            contentType: "application/json",
            dataType: "json",
            cache: false,
            timeout: 8000,
            success: function (reply) {
                if (done) {
                    done(reply);
                }
            },
            error: function (xhr) {
                if (fail) {
                    fail(xhr);
                }
            }
        });
    }

    /** Whether the server can keep modern scores (false on GitHub Pages and other plain hosts). */
    function serverMayKeepScores() {
        return !!Hover.highScorePlayer && Hover.highScorePlayer.serverAvailable() !== false;
    }

    /** 1995 difficulty index (0, 1 or 2) of a modern craft: Easy, Normal or Hard. */
    function difficultyIndex(profile) {
        var id = profile ? profile.id : 0;
        return id === 1 || id === 2 ? id : 0;
    }

    /** Name of a modern craft for the score history. */
    function difficultyName(profile) {
        return ["Easy", "Normal", "Hard"][difficultyIndex(profile)];
    }

    /** The 1995 points of `level` at the difficulty of `profile`. */
    function pointsFor(level, profile) {
        return Hover.classicScoreRow(level || 1, difficultyIndex(profile));
    }

    /** 24570 -> "24,570" */
    function formatNumber(number) {
        return String(number).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    }

    /** The score as the dashboard shows it: at least six digits, with commas ("012,500"). */
    function formatScore(number) {
        var digits = String(Math.max(0, number));
        while (digits.length < 6) {
            digits = "0" + digits;
        }
        return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    }

    /** Makes text safe to put in HTML. */
    function escapeHtml(text) {
        return String(text).replace(/[&<>"']/g, function (c) {
            return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c];
        });
    }

    /** Whether `view` plays modern single player (not multiplayer, not classic). */
    function isModernSinglePlayer(view) {
        return !!view && !Hover.retro && !view.options.gameId && !view.options.mainMenu;
    }

    // --- Server reports ---------------------------------------------------------------------------

    /** Starts a new game on the server; its flag positions for the first level arrive later. */
    function startSession(level, profile, mazeId) {
        var thisRun = run;
        if (!serverMayKeepScores()) {
            return;
        }
        Hover.highScorePlayer.ensure(function () {
            var playerId = Hover.highScorePlayer.id();
            if (run !== thisRun || !playerId || Hover.highScorePlayer.serverAvailable() === false) {
                return; // another game started meanwhile, or there is no server
            }
            modernApi("session", { player: playerId, level: level, difficulty: difficultyIndex(profile), startAt: false, mazeId: mazeId },
                function (reply) {
                    if (run === thisRun && reply && reply.session) {
                        run.session = reply.session;
                        receivePlan(mazeId)(reply);
                    }
                });
        });
    }

    /** Returns a function that keeps the flag positions of a server reply for the level in `mazeId`. */
    function receivePlan(mazeId) {
        var thisRun = run;
        return function (reply) {
            if (run === thisRun && reply && reply.red && reply.blue) {
                run.plan = { mazeId: mazeId, red: reply.red, blue: reply.blue };
            }
        };
    }

    /** Reports one event of this game to the server, in order; a refusal stops the reports. */
    function report(action, details, done) {
        if (!run || !run.session) {
            return;
        }
        var thisRun = run,
            session = run.session;
        run.seq++;
        var body = _.extend({ session: session, seq: run.seq }, details);
        run.queue = run.queue.then(function () {
            var finished = $.Deferred();
            if (thisRun.session !== session) {
                return finished.resolve().promise();
            }
            modernApi(action, body, function (reply) {
                if (done) {
                    done(reply);
                }
                finished.resolve();
            }, function () {
                if (thisRun.session === session) {
                    thisRun.session = null;
                }
                finished.resolve();
            });
            return finished.promise();
        });
    }

    /**
     * The server's flag positions for the level about to be set up in `mazeId`, or null to place
     * them at random (SinglePlayerGame.spawnFlags). A level without them cannot be checked, thus
     * the game stops being reported.
     */
    Hover.modernFlagPlan = function (mazeId) {
        if (!run) {
            return null;
        }
        var plan = run.plan;
        run.plan = null;
        if (plan && plan.mazeId === mazeId && run.session) {
            return plan;
        }
        run.session = null;
        return null;
    };

    // --- The dashboard bar and the pop-up -------------------------------------------------------

    /** Shows the score and the level in the dashboard bar of `view`. */
    function showScore(view) {
        if (!view || !run) {
            return;
        }
        view.$("#hud").addClass("has-score");
        view.$("#dash-score-number").text(formatScore(run.score));
        view.$("#dash-score-level").text("Lvl " + (view.options.level || 1));
    }

    /** Shows "+points" and a short line in the middle of the screen for a short time. */
    function popUp(view, points, text) {
        var $hud = view.$("#hud");
        $hud.find("#score-popup").remove();
        var $popup = $('<div id="score-popup"></div>')
            .append($('<span class="score-popup-points"></span>').text("+" + formatNumber(points)))
            .append($('<span class="score-popup-text"></span>').text(text));
        $hud.append($popup);
        // The CSS animation fades it in, up and out (css/game.css, @keyframes score-popup).
        setTimeout(function () {
            $popup.remove();
        }, 2200);
    }

    // --- Events from the game (03-craft.js, 19-views-game.js) -----------------------------------

    /**
     * A modern GameView starts a level (GameView.initGame). A view that continues the game in
     * progress (options.continuing) keeps its score; any other single-player view starts a new game
     * at score 0.
     */
    Hover.modernGameStarting = function (view) {
        if (!isModernSinglePlayer(view)) {
            return;
        }
        if (view.options.continuing && run && !run.over) {
            run.view = view;
            run.handoff = false;
        } else {
            endRun(); // a game left without its game-over screen still goes to the record
            run = {
                view: view,
                handoff: false,
                over: false,
                score: 0,
                profile: view.options.craftProfile,
                session: null,
                seq: 0,
                queue: $.Deferred().resolve().promise(),
                plan: null
            };
            startSession(view.options.level || 1, view.options.craftProfile, view.options.mazeId);
        }
        showScore(view);
    };

    /** You took one of the drones' flags (Flag.capture). */
    Hover.modernFlagCaptured = function (flag) {
        var view = run && run.view;
        if (!view || run.over || !isModernSinglePlayer(view) || Hover.router.currentView !== view) {
            return;
        }
        var points = pointsFor(view.options.level, run.profile).perCapturedFlag;
        run.score += points;
        showScore(view);
        popUp(view, points, "Flag captured");
        var index = flag ? _.indexOf(view.game.world.getFlagLocations(), flag.initialArgs.location) : -1;
        report("capture", { flag: index });
    };

    /**
     * A level is won (GameView.onGameWon): add the points for your flags that still stand, show
     * them, then `startNextLevel` when you click Next Level.
     */
    Hover.modernLevelWon = function (view, nextLevel, startNextLevel) {
        if (!run || run.view !== view) {
            view.gameMessageView.showMessage(view.gameMessageView.messageTypes.LEVEL_WON, startNextLevel);
            return;
        }
        var world = view.game.world;
        var left = _.filter(world.flags, function (flag) {
            return flag.team == world.team && !flag.captured;
        }).length;
        var each = pointsFor(view.options.level, run.profile).perRemainingFlag;
        run.score += left * each;
        showScore(view);
        report("win", { flagsLeft: left });
        Hover.audio.getSound("WINLEVEL").play();
        var messages = view.gameMessageView;
        messages.$el.removeClass("msg-" + messages.currMessageType).addClass("msg-level-won");
        messages.currMessageType = messages.messageTypes.LEVEL_WON;
        messages.showLargeMessage("Level " + (view.options.level || 1) + " Complete!",
            (left === 1 ? "1 flag left" : left + " flags left") + " &times; " + formatNumber(each) + " = " +
            formatNumber(left * each) + "<br>Score " + formatNumber(run.score) + ". Next up: level " + nextLevel + ".",
            "Next Level", startNextLevel);
    };

    /** The next level is about to start in `mazeId` (GameView.onGameWon). */
    Hover.modernLevelStarting = function (mazeId) {
        if (!run) {
            return;
        }
        run.handoff = true;
        report("level", { mazeId: mazeId }, receivePlan(mazeId));
    };

    /**
     * A GameView goes off the screen (GameView.remove). If it played the game in progress and no
     * next level takes the game over, the game ends (for example, you went back to the title screen).
     */
    Hover.modernViewRemoved = function (view) {
        if (run && run.view === view && !run.handoff && !run.over) {
            endRun();
        }
    };

    /**
     * Ends the game in progress without the game-over screen: the server and the browser record its
     * score, but it does not go into the table.
     */
    function endRun() {
        if (!run || run.over) {
            return;
        }
        finishRun();
    }

    /**
     * Ends the game in progress: keeps its score in the browser's record, tells the server, and
     * returns a promise of { score, rank, total, session } (rank and total from the server, or null).
     */
    function finishRun() {
        var thisRun = run,
            result = $.Deferred();
        thisRun.over = true;
        var level = thisRun.view ? thisRun.view.options.level || 1 : 1;
        if (thisRun.score > 0) {
            record.lastScore = thisRun.score;
            record.bestScore = Math.max(record.bestScore, thisRun.score);
            record.history.unshift({ score: thisRun.score, level: level, difficulty: difficultyName(thisRun.profile), at: Date.now() });
            record.history = record.history.slice(0, HISTORY_SIZE);
            record.save();
        }
        var session = thisRun.session;
        report("end", {});
        thisRun.queue.then(function () {
            if (!session || thisRun.session !== session) {
                result.resolve({ score: thisRun.score, rank: null, total: null, session: null });
                return;
            }
            modernApi("finish", { session: session }, function (reply) {
                result.resolve({ score: thisRun.score, rank: reply.rank, total: reply.total, session: session });
            }, function () {
                result.resolve({ score: thisRun.score, rank: null, total: null, session: null });
            });
        });
        return result.promise();
    }

    // --- The table ----------------------------------------------------------------------------------

    /** The browser's table: the 1995 default names and scores, then the games of this browser. */
    function localTable() {
        var table = null;
        try {
            table = JSON.parse(window.localStorage.getItem("hoverModernHighScores"));
        } catch (error) {
            table = null;
        }
        if (!_.isArray(table) || table.length < TABLE_SIZE) {
            var scores = _.shuffle(_.map(_.range(TABLE_SIZE), function (i) {
                return 24570 - 1638 * i;
            }));
            table = _.sortBy(_.map(DEFAULT_NAMES, function (name, i) {
                return { name: name, score: scores[i] };
            }), function (entry) {
                return -entry.score;
            });
            saveLocalTable(table);
        }
        return table;
    }

    /** Keeps the browser's table. */
    function saveLocalTable(table) {
        try {
            window.localStorage.setItem("hoverModernHighScores", JSON.stringify(table));
        } catch (error) {
            // Private browsing: kept for this visit only.
        }
    }

    /** Puts `score` into the browser's table under `name`; returns the table and the new row's index. */
    function addToLocalTable(name, score) {
        var table = localTable();
        var at = 0;
        while (at < table.length && table[at].score >= score) {
            at++; // a score equal to one already there goes below it
        }
        table.splice(at, 0, { name: name, score: score, mine: true });
        table = table.slice(0, BOARD_SIZE);
        saveLocalTable(table);
        return { scores: table, placed: at };
    }

    /**
     * Gets the table as { scores, qualify, fromServer }: the server's when it keeps this game,
     * otherwise the browser's. qualify is the score to beat for a row.
     */
    function loadTable(fromServer, done) {
        /** Uses the browser's table. */
        function local() {
            var table = localTable();
            done({ scores: table, qualify: table.length >= BOARD_SIZE ? table[table.length - 1].score : 0, fromServer: false });
        }
        if (!fromServer) {
            local();
            return;
        }
        modernApi("highscores?player=" + encodeURIComponent(Hover.highScorePlayer.id()), null, function (reply) {
            if (reply && _.isArray(reply.scores)) {
                done({ scores: reply.scores.concat(reply.more || []), qualify: reply.qualify || 0, fromServer: true });
            } else {
                local();
            }
        }, local);
    }

    /** HTML of the first rows of `scores` for the game-over screen; the row `highlight` is lit. */
    function tableHtml(scores, highlight) {
        var rows = _.map(scores.slice(0, TABLE_SIZE), function (entry, i) {
            var mine = entry.mine || i === highlight;
            return '<li class="' + (mine ? "mine" : "") + '"><span class="hs-rank">' + (i + 1) + '</span><span class="hs-name">' +
                escapeHtml(entry.name) + '</span><span class="hs-score">' + formatNumber(entry.score) + "</span></li>";
        });
        return '<ol id="modernHighScores">' + rows.join("") + "</ol>";
    }

    // --- Game over --------------------------------------------------------------------------------

    /**
     * The drones took all of your flags (GameView.onGameLost): the game ends. Shows the score, its
     * worldwide position, the high scores and, for a score good enough, a box for your name. Play
     * Again starts a new game at level 1; Home goes to the title screen. Returns false when this
     * view does not play a modern game with a score (the caller then uses its own message).
     */
    Hover.modernDefeat = function (view) {
        if (!run || run.view !== view || run.over) {
            return false;
        }
        var thisRun = run;
        Hover.audio.getSound("GAMEOVR").play();
        finishRun().then(function (result) {
            loadTable(!!result.session, function (board) {
                showGameOver(view, thisRun, result, board);
            });
        });
        return true;
    };

    /** Shows the game-over screen of `thisRun` with its `result` and the `board`. */
    function showGameOver(view, thisRun, result, board) {
        if (Hover.router.currentView !== view) {
            return; // you left the game meanwhile
        }
        var level = view.options.level || 1;
        var qualifies = result.score > 0 && result.score > board.qualify && (!board.fromServer || !!result.session);
        var line = "Score " + formatNumber(result.score) + " on level " + level;
        if (result.rank) {
            line += " / #" + formatNumber(result.rank) + " of " + formatNumber(result.total);
        }
        var html = '<span class="go-line">' + line + "</span>";
        if (qualifies) {
            html += '<span class="go-line">Type your name for the high scores:</span>' +
                '<input id="modernHighScoreName" maxlength="' + NAME_LENGTH + '" value="' +
                escapeHtml(Hover.highScorePlayer.name() || "Player") + '">';
        }
        html += tableHtml(board.scores, -1) + '<a id="modernGameOverHome" href="#">Home</a>';
        var submitted = false;

        /** Puts the score into the table with the typed name (one time), then calls next. */
        function submit(next) {
            if (!qualifies || submitted) {
                next();
                return;
            }
            submitted = true;
            var name = $.trim(view.$("#modernHighScoreName").val() || "").slice(0, NAME_LENGTH) || "Player";
            Hover.highScorePlayer.setName(name);
            if (board.fromServer) {
                modernApi("submit", { session: result.session, name: name }, function () {
                    next();
                }, next);
                return;
            }
            addToLocalTable(name, result.score);
            next();
        }

        var messages = view.gameMessageView;
        messages.$el.removeClass("msg-" + messages.currMessageType).addClass("msg-level-lost msg-game-over");
        messages.currMessageType = messages.messageTypes.LEVEL_LOST;
        messages.showLargeMessage("Game Over", html, "Play Again", function () {
            submit(function () {
                Hover.router.setCurrentView(new Hover.views.GameView({ craftProfile: thisRun.profile }));
            });
        });
        var $input = view.$("#modernHighScoreName");
        // The game's keys (A, S, D, the arrows) must not act while you type.
        $input.on("keydown keyup keypress", function (event) {
            event.stopPropagation();
            if (event.type === "keydown" && event.which === 13) {
                messages.hideMessage();
            }
        });
        setTimeout(function () {
            $input.focus().select();
        }, 0);
        view.$("#modernGameOverHome").one("click", function (event) {
            event.preventDefault();
            messages.callback = null;
            messages.hideMessage();
            submit(function () {
                Hover.router.navigate("", {
                    trigger: true
                });
            });
        });
    }

    /** For tests: the game in progress and the browser's record. */
    Hover.modernScoreState = function () {
        return { run: run, record: record };
    };
})(jQuery, Hover);
