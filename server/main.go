// Command server runs Hover! locally: it serves the game's files from this folder and
// stands in for the original Azure backend (hovermp.azurewebsites.net), which hosted
// the SignalR multiplayer hub and the scoreboard / maze APIs.
//
//	go run ./server              (from the project folder)
//	go run ./server -addr :9000  (another port)
//	go run ./server -dist        (the release build in dist/, made by tools/build)
//	go run ./server -embed-origins https://example.com   (only that site can embed the game)
//
// Each option can also come from an environment variable: HOVER_ and the option name in capital
// letters, with "_" for "-" (for example HOVER_EMBED_ORIGINS). An option on the command line
// overrides its environment variable. The container image uses the variables (docs/DOCKER.md).
//
// Then open http://localhost:8080/ in a WebGL-capable browser.
package main

import (
	"bufio"
	"context"
	"errors"
	"flag"
	"fmt"
	"log"
	"net"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"strings"
	"syscall"
	"time"
)

// main reads the options, loads the mazes and the high scores, and starts the HTTP server.
func main() {
	addr := flag.String("addr", ":8080", "address to listen on")
	root := flag.String("root", "", "project folder holding index.html (default: found automatically)")
	matchMinutes := flag.Int("match-minutes", 0, "multiplayer time limit in minutes (0 = play until a team takes every flag)")
	release := flag.Bool("dist", false, "serve the release build in dist/ (made by tools/build) instead of the readable files")
	embed := flag.String("embed-origins", "*", "origins whose pages can embed the game without an iframe (embed/hover-embed.js): \"*\" (all), \"\" (none) or a comma-separated list such as https://example.com")
	scoresFile := flag.String("scores", "", "file for the classic-mode high scores (default: server/data/highscores.json in the project folder); the modern-mode files go in the same folder")
	proxies := flag.String("trusted-proxies", "", "comma-separated addresses or ranges (such as 172.16.0.0/12) of reverse proxies whose X-Forwarded-For header gives the client address; empty: use the address of the connection")
	maxConns := flag.Int("max-connections", defaultMaxConns, "multiplayer connections the server keeps at one time (0 = no limit)")
	maxConnsPerIP := flag.Int("max-connections-per-ip", defaultConnsPerIP, "multiplayer connections one client address can have at one time (0 = no limit)")
	healthCheck := flag.Bool("healthcheck", false, "ask the running server at -addr for "+healthPath+", then stop: status 0 if it answers, 1 if not (for container health checks)")
	flag.Parse()
	if err := applyEnvironment(flag.CommandLine); err != nil {
		log.Fatal(err)
	}
	if *healthCheck {
		os.Exit(checkHealth(*addr))
	}

	dir, err := findRoot(*root)
	if err != nil {
		log.Fatal(err)
	}

	mazes, err := loadMazes(filepath.Join(dir, "scripts", "mazes.js"))
	if err != nil {
		log.Fatalf("reading maze data: %v", err)
	}

	trusted, err := parseTrustedProxies(*proxies)
	if err != nil {
		log.Fatal(err)
	}
	origins := parseEmbedOrigins(*embed)

	hub := newHoverHub(mazes, time.Duration(*matchMinutes)*time.Minute)
	sr := newSignalR(hub)
	sr.origins = origins
	sr.maxConns, sr.maxConnsPerIP = *maxConns, *maxConnsPerIP
	hub.sr = sr

	mux := http.NewServeMux()
	mux.HandleFunc(healthPath, serveHealth)
	mux.Handle("/signalr/", sr)
	if *scoresFile == "" {
		*scoresFile = filepath.Join(dir, "server", "data", "highscores.json")
	}
	scores := newHighScores(*scoresFile, mazes)
	modern := newModernHighScores(scores)
	mux.Handle("/api/", newAPI(hub, mazes, scores, modern))
	files := "files from " + dir
	if *release {
		distDir := filepath.Join(dir, "dist")
		if _, err := os.Stat(filepath.Join(distDir, "index.html")); err != nil {
			log.Fatalf("no release build in %s: make one with  cd tools/build && go run .", distDir)
		}
		mux.Handle("/", releaseFiles{dir: distDir})
		files = "release build from " + distDir
	} else {
		mux.Handle("/", newStatic(dir))
	}
	// Shortcut to classic (Windows 95 look) mode: the game opens it from the "#retro" address.
	mux.HandleFunc("/classic", func(w http.ResponseWriter, r *http.Request) {
		http.Redirect(w, r, "/#retro", http.StatusFound)
	})
	// Shortcut to creating a classic-mode multiplayer game.
	mux.HandleFunc("/classic-multiplayer", func(w http.ResponseWriter, r *http.Request) {
		http.Redirect(w, r, "/#classic-multiplayer", http.StatusFound)
	})

	shown := *addr
	if strings.HasPrefix(shown, ":") {
		shown = "localhost" + shown
	}
	log.Printf("Hover! is running at http://%s/  (%s)", shown, files)
	handler := useClientAddress(logRequests(securityHeaders(allowEmbedding(mux, origins))), trusted)
	srv := &http.Server{
		Addr:              *addr,
		Handler:           handler,
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       30 * time.Second,
		WriteTimeout:      longPollHoldTime + 30*time.Second, // a long poll waits up to longPollHoldTime
		IdleTimeout:       120 * time.Second,
		MaxHeaderBytes:    64 << 10,
	}
	serveUntilStopped(srv, scores, modern)
}

// serveUntilStopped runs the HTTP server until the process gets SIGINT or SIGTERM (for example
// from "docker stop"). It then stops the server, waits up to 10 seconds for open requests and
// writes the high-score records of each board.
func serveUntilStopped(srv *http.Server, boards ...*highScores) {
	flush := func() {
		for _, b := range boards {
			b.flush()
		}
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	errs := make(chan error, 1)
	go func() { errs <- srv.ListenAndServe() }()
	select {
	case err := <-errs:
		flush()
		log.Fatal(err)
	case <-ctx.Done():
	}
	log.Print("stopping")
	shutdown, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	_ = srv.Shutdown(shutdown)
	flush()
}

// healthPath is the address that tells a health check that the server runs.
const healthPath = "/healthz"

// envPrefix starts the name of each environment variable that sets an option.
const envPrefix = "HOVER_"

// applyEnvironment sets each option that is not on the command line from its environment variable
// (envPrefix and the option name in capital letters, with "_" for "-"), if that variable is set.
func applyEnvironment(fs *flag.FlagSet) error {
	onCommandLine := map[string]bool{}
	fs.Visit(func(f *flag.Flag) { onCommandLine[f.Name] = true })
	var firstErr error
	fs.VisitAll(func(f *flag.Flag) {
		if onCommandLine[f.Name] || firstErr != nil {
			return
		}
		name := envPrefix + strings.ToUpper(strings.ReplaceAll(f.Name, "-", "_"))
		if value, ok := os.LookupEnv(name); ok {
			if err := fs.Set(f.Name, value); err != nil {
				firstErr = fmt.Errorf("environment variable %s: %v", name, err)
			}
		}
	})
	return firstErr
}

// serveHealth answers the health check address with "ok".
func serveHealth(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "text/plain; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	_, _ = w.Write([]byte("ok\n"))
}

// checkHealth asks the server that listens on addr for the health check address. It returns the
// exit status: 0 when the server answers 200, 1 for all other results.
func checkHealth(addr string) int {
	_, port, err := net.SplitHostPort(addr)
	if err != nil || port == "" {
		port = "8080"
	}
	client := &http.Client{Timeout: 3 * time.Second}
	resp, err := client.Get("http://" + net.JoinHostPort("127.0.0.1", port) + healthPath)
	if err != nil {
		fmt.Fprintln(os.Stderr, "health check:", err)
		return 1
	}
	resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		fmt.Fprintln(os.Stderr, "health check: status", resp.StatusCode)
		return 1
	}
	return 0
}

// findRoot returns the folder holding index.html: the -root flag, the working directory,
// or the folder above this program.
func findRoot(flagValue string) (string, error) {
	candidates := []string{flagValue}
	if wd, err := os.Getwd(); err == nil {
		candidates = append(candidates, wd, filepath.Dir(wd))
	}
	if exe, err := os.Executable(); err == nil {
		d := filepath.Dir(exe)
		candidates = append(candidates, d, filepath.Dir(d), filepath.Dir(filepath.Dir(d)))
	}
	for _, c := range candidates {
		if c == "" {
			continue
		}
		if _, err := os.Stat(filepath.Join(c, "index.html")); err == nil {
			return filepath.Abs(c)
		}
	}
	return "", os.ErrNotExist
}

// logRequests writes a log line for each request that gets an error status (400 or more).
func logRequests(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		rec := &statusRecorder{ResponseWriter: w, status: 200}
		next.ServeHTTP(rec, r)
		if rec.status >= 400 {
			log.Printf("%d %s %s", rec.status, r.Method, r.URL.Path)
		}
	})
}

// statusRecorder keeps the status code that a handler sends, for logRequests.
type statusRecorder struct {
	http.ResponseWriter
	status int
}

// WriteHeader keeps the status code and sends it.
func (s *statusRecorder) WriteHeader(code int) {
	s.status = code
	s.ResponseWriter.WriteHeader(code)
}

// Unwrap lets http.ResponseController and websocket hijacking reach the real writer.
func (s *statusRecorder) Unwrap() http.ResponseWriter { return s.ResponseWriter }

// Hijack lets the WebSocket upgrader (gorilla/websocket) take over the connection. Without it,
// every multiplayer WebSocket answered 500 and SignalR fell back to long polling.
func (s *statusRecorder) Hijack() (net.Conn, *bufio.ReadWriter, error) {
	h, ok := s.ResponseWriter.(http.Hijacker)
	if !ok {
		return nil, nil, errors.New("hijacking is not supported")
	}
	s.status = http.StatusSwitchingProtocols
	return h.Hijack()
}

// Flush sends buffered data to the client, if the real writer can do that.
func (s *statusRecorder) Flush() {
	if f, ok := s.ResponseWriter.(http.Flusher); ok {
		f.Flush()
	}
}
