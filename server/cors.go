// CORS for games embedded in other websites' pages (embed/hover-embed.js; docs/EMBEDDING.md).
//
// An embedded game runs in another website's page, so the browser sends the game's requests
// from that website's origin: the game's files, the asset pack, the scoreboard API and the
// multiplayer hub. The browser lets the game read the answers only when the server allows that
// origin with CORS headers. The game sends no cookies, so the server never allows credentials.

package main

import (
	"net/http"
	"strings"
)

// embedOrigins holds the origins that can embed the game.
type embedOrigins struct {
	any  bool            // every origin ("*")
	list map[string]bool // origins such as "https://example.com"
}

// parseEmbedOrigins reads the -embed-origins flag: "*" (every origin), "" (no origin) or a
// comma-separated list of origins.
func parseEmbedOrigins(value string) embedOrigins {
	o := embedOrigins{list: map[string]bool{}}
	for _, part := range strings.Split(value, ",") {
		part = strings.TrimRight(strings.TrimSpace(part), "/")
		switch part {
		case "":
		case "*":
			o.any = true
		default:
			o.list[strings.ToLower(part)] = true
		}
	}
	return o
}

// allows tells if a page from origin can embed the game.
func (o embedOrigins) allows(origin string) bool {
	return origin != "" && (o.any || o.list[strings.ToLower(origin)])
}

// allowEmbedding adds the CORS headers for the allowed origins, and answers their preflight
// (OPTIONS) requests itself.
func allowEmbedding(next http.Handler, origins embedOrigins) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		origin := r.Header.Get("Origin")
		h := w.Header()
		h.Add("Vary", "Origin")
		if !origins.allows(origin) {
			next.ServeHTTP(w, r)
			return
		}
		if origins.any {
			h.Set("Access-Control-Allow-Origin", "*")
		} else {
			h.Set("Access-Control-Allow-Origin", origin)
		}
		// Lets a page that isolates itself (Cross-Origin-Embedder-Policy) use the game's files.
		h.Set("Cross-Origin-Resource-Policy", "cross-origin")
		if r.Method == http.MethodOptions && r.Header.Get("Access-Control-Request-Method") != "" {
			h.Set("Access-Control-Allow-Methods", "GET, HEAD, POST, OPTIONS")
			if asked := r.Header.Get("Access-Control-Request-Headers"); asked != "" {
				h.Set("Access-Control-Allow-Headers", asked)
			}
			h.Set("Access-Control-Max-Age", "86400")
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}
