// Original: game.js lines 3878-3930
// HomeView: the title screen (single player / multiplayer / local game, GitHub repository link).
// Typing the secret word "bambi" switches to retro mode.

(function ($, Hover) {
    Hover.views.HomeView = Backbone.View.extend({
        id: "homeView",
        retroPassword: "bambi",
        events: {
            "click #singlePlayer": "singlePlayer",
            "click #multiplayer": "multiplayer",
            "click #localGame": "localGame",
            "click #homeModern": "chooseModern",
            "click #homeClassic": "chooseClassic",
            "click #homeLookBack": "chooseBack",
            "click #homeGithub": "clickGithub"
        },

        /** The GitHub repository that the title screen links to and shows the counts of. */
        githubRepo: "Neo-Desktop/Hover-ie",

        /** How long (ms) a fetched star and fork count stays fresh in localStorage. */
        githubCacheMs: 60 * 60 * 1000,

        /** Start listening for the retro password, then draw the title screen. */
        initialize: function () {
            this.retroKeyHistory = "";
            $(document).on("keyup.homeview", _.bind(this.onKeyUp, this));
            this.render();
        },

        /** Track typed letters; a wrong letter resets, the full password enters retro mode. */
        onKeyUp: function (event) {
            var key = String.fromCharCode(event.which).toLowerCase();
            if (key) {
                var expected = this.retroPassword[this.retroKeyHistory.length];
                if (key !== expected) {
                    this.retroKeyHistory = "";
                } else {
                    this.retroKeyHistory += key;
                    if (this.retroKeyHistory === this.retroPassword) {
                        Hover.router.retro();
                        return;
                    }
                }
            }
        },

        /** Draw the title screen from its template, then fill in the GitHub counts. */
        render: function () {
            this.$el.html(Hover.templates.home({
                showLocalGame: !!Hover.settings.getLocalGameId(),
                singlePlayerOnly: Hover.settings.singlePlayerOnly
            }));
            this.loadGithubStats();
            return this;
        },

        /**
         * Show the repository's star and fork counts. The counts come from the public GitHub API in
         * the browser, because the GitHub Pages build has no server. A count stays in localStorage
         * for githubCacheMs, so the page does not use the API's limit (60 requests an hour for each
         * address). If the request fails (offline, limit reached), the page shows the last counts
         * it kept. If it has no counts, it hides the counts and keeps the link.
         */
        loadGithubStats: function () {
            var view = this;
            var cacheKey = "hover.githubStats." + this.githubRepo;
            var cached = null;
            try {
                cached = JSON.parse(window.localStorage.getItem(cacheKey));
            } catch (e) {
                cached = null; // no localStorage (private mode, blocked storage) or bad data
            }
            if (cached && Date.now() - cached.time < this.githubCacheMs) {
                this.showGithubStats(cached);
                return;
            }
            $.ajax({
                url: "https://api.github.com/repos/" + this.githubRepo,
                dataType: "json",
                timeout: 8000
            }).done(function (repo) {
                var stats = { stars: repo.stargazers_count, forks: repo.forks_count, time: Date.now() };
                try {
                    window.localStorage.setItem(cacheKey, JSON.stringify(stats));
                } catch (e) {
                    // The counts still show; only the cache is lost.
                }
                view.showGithubStats(stats);
            }).fail(function () {
                view.showGithubStats(cached);
            });
        },

        /** Write the star and fork counts into the link, or hide the counts when there are none. */
        showGithubStats: function (stats) {
            var ok = stats && typeof stats.stars === "number" && typeof stats.forks === "number";
            this.$(".homeGithubStats").toggle(!!ok);
            if (ok) {
                this.$("#homeGithubStars").text(this.formatCount(stats.stars));
                this.$("#homeGithubForks").text(this.formatCount(stats.forks));
            }
        },

        /** Make a count short, as GitHub does: 950 stays 950, 1234 becomes 1.2k, 15300 becomes 15k. */
        formatCount: function (count) {
            if (count < 1000) {
                return String(count);
            }
            var thousands = count / 1000;
            return (thousands < 10 ? Math.floor(thousands * 10) / 10 : Math.floor(thousands)) + "k";
        },

        /**
         * This edition: Single Player and Multiplayer first ask which Hover! to play, the modern 3D
         * look (the 2013 remake) or the classic Windows 95 look, then go to that flow.
         */
        singlePlayer: function () {
            this.chooseLook("single");
        },

        /** Ask which look to play in, for a multiplayer game. */
        multiplayer: function () {
            this.chooseLook("multi");
        },

        /** Show the Modern / Classic choice for the given mode ("single" or "multi"). */
        chooseLook: function (mode) {
            Hover.analytics.atlasAction("SMG_MRTINX_Hover_Play");
            this.lookFor = mode;
            this.swapButtons(
                '<li class="homeLookPrompt">' + (mode === "single" ? "Single Player" : "Multiplayer") + ": choose your Hover!</li>" +
                '<li id="homeModern" class="homeButton">Modern</li>' +
                '<li id="homeClassic" class="win32Button"><u>C</u>lassic (Windows 95)</li>' +
                '<li id="homeLookBack" class="homeLookBack">Back</li>', true);
        },

        /** Go back from the look choice to the first buttons. */
        chooseBack: function () {
            this.swapButtons(this.homeButtonsHtml, false);
        },

        /**
         * Swaps the buttons under the logo with a short fade and slide. Only the buttons change: the
         * list also holds the GitHub link (an unclosed <ul> in the 2013 template nests it in it),
         * which stays.
         */
        swapButtons: function (html, choosing) {
            var $list = this.$("#homeButtons");
            if (!this.homeButtonsHtml) {
                this.homeButtonsHtml = _.map($list.children("li").get(), function (item) {
                    return item.outerHTML;
                }).join("");
            }
            clearTimeout(this.swapTimer);
            $list.removeClass("homeButtonsIn").addClass("homeButtonsOut");
            this.swapTimer = setTimeout(function () {
                $list.children("li").remove();
                $list.prepend(html).toggleClass("homeLookChoice", choosing).removeClass("homeButtonsOut");
                $list.get(0).offsetWidth; // restart the animation
                $list.addClass("homeButtonsIn");
            }, 180);
        },

        /** Open the modern (3D) flow for the chosen mode. */
        chooseModern: function () {
            Hover.router.navigate(this.lookFor === "single" ? "single-player" : "multiplayer", {
                trigger: true
            });
        },

        /** Open the classic (Windows 95) flow for the chosen mode. */
        chooseClassic: function () {
            // Classic single player opens on its start-up room; classic multiplayer on the create
            // screen, making a classic-look game.
            Hover.router.navigate(this.lookFor === "single" ? "retro" : "classic-multiplayer", {
                trigger: true
            });
        },

        /** Open the local game that the settings remember. */
        localGame: function () {
            Hover.analytics.atlasAction("SMG_MRTINX_Hover_Play");
            Hover.router.navigate("local-game", {
                trigger: true
            });
        },

        /** Stop listening for keys, then remove the view. */
        remove: function () {
            $(document).off("keyup.homeview");
            Backbone.View.prototype.remove.call(this);
        },

        /** Count a click on the GitHub link. The link itself opens the repository in a new tab. */
        clickGithub: function () {
            Hover.analytics.buttonClick("github");
        }
    });
})(jQuery, Hover);
