package main

import (
	"net/http"
	"net/http/httptest"
	"net/url"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/gorilla/websocket"
)

// newTestHub starts a hub and its SignalR endpoint on a test server.
func newTestHub(t *testing.T) (*hoverHub, *signalR, *httptest.Server) {
	t.Helper()
	mazes, err := loadMazes(filepath.Join("..", "scripts", "mazes.js"))
	if err != nil {
		t.Fatal(err)
	}
	hub := newHoverHub(mazes, 0)
	sr := newSignalR(hub)
	hub.sr = sr
	srv := httptest.NewServer(sr)
	t.Cleanup(srv.Close)
	return hub, sr, srv
}

// TestWebSocketMessageLimit checks that the server closes a WebSocket that sends a message larger
// than maxRequestBytes.
func TestWebSocketMessageLimit(t *testing.T) {
	_, _, srv := newTestHub(t)
	c := connectClient(t, srv.URL)
	big := `{"H":"hoverhub","M":"SetCraftState","A":["` + strings.Repeat("x", maxRequestBytes+1) + `"],"I":1}`
	_ = c.ws.WriteMessage(websocket.TextMessage, []byte(big))
	select {
	case r := <-c.replies:
		t.Fatalf("the server answered a message over the limit: %v", r)
	case <-time.After(500 * time.Millisecond):
	}
	_ = c.ws.SetWriteDeadline(time.Now().Add(time.Second))
	var err error
	for i := 0; i < 20 && err == nil; i++ {
		err = c.ws.WriteMessage(websocket.TextMessage, []byte(`{}`))
		time.Sleep(20 * time.Millisecond)
	}
	if err == nil {
		t.Fatal("the WebSocket stayed open")
	}
}

// TestSlowClientDoesNotBlock checks that messages to a client that does not read go into its queue
// without a wait, and that a full queue closes that client's WebSocket.
func TestSlowClientDoesNotBlock(t *testing.T) {
	_, sr, srv := newTestHub(t)
	var neg struct{ ConnectionToken, ConnectionId string }
	if code, err := httpGetJSON(srv.URL+"/signalr/negotiate", &neg); err != nil || code != 200 {
		t.Fatalf("negotiate: %v %d", err, code)
	}
	u := strings.Replace(srv.URL, "http", "ws", 1) + "/signalr/connect?transport=webSockets&connectionToken=" + url.QueryEscape(neg.ConnectionToken)
	ws, _, err := websocket.DefaultDialer.Dial(u, nil)
	if err != nil {
		t.Fatal(err)
	}
	defer ws.Close()
	// The client never reads. Each message is 16 KB, so the network buffers fill quickly.
	payload := strings.Repeat("y", 16<<10)
	start := time.Now()
	for i := 0; i < maxQueuedFrames*4; i++ {
		sr.clientCall(neg.ConnectionId, "showMessage", payload)
	}
	if took := time.Since(start); took > 2*time.Second {
		t.Fatalf("clientCall waited for the network: %v", took)
	}
	c := sr.byID[neg.ConnectionId]
	deadline := time.Now().Add(3 * time.Second)
	for {
		c.mu.Lock()
		gone := c.ws == nil
		c.mu.Unlock()
		if gone {
			break
		}
		if time.Now().After(deadline) {
			t.Fatal("the WebSocket of a client that does not read stayed open")
		}
		time.Sleep(20 * time.Millisecond)
	}
}

// TestConnectionLimitPerAddress checks that one address cannot get more than maxConnsPerIP
// connections.
func TestConnectionLimitPerAddress(t *testing.T) {
	_, sr, srv := newTestHub(t)
	sr.maxConnsPerIP = 3
	for i := 0; i < 3; i++ {
		var neg map[string]any
		if code, err := httpGetJSON(srv.URL+"/signalr/negotiate", &neg); err != nil || code != 200 {
			t.Fatalf("negotiate %d: %v %d", i, err, code)
		}
	}
	resp, err := http.Get(srv.URL + "/signalr/negotiate")
	if err != nil {
		t.Fatal(err)
	}
	resp.Body.Close()
	if resp.StatusCode != http.StatusServiceUnavailable {
		t.Fatalf("fourth connection: status %d", resp.StatusCode)
	}
}

// TestWebSocketOrigin checks that the WebSocket origin check follows -embed-origins.
func TestWebSocketOrigin(t *testing.T) {
	sr := &signalR{origins: parseEmbedOrigins("https://friend.example")}
	for origin, want := range map[string]bool{
		"":                       true, // not from a browser
		"http://hover.test":      true, // the server's own website
		"https://friend.example": true,
		"https://evil.example":   false,
	} {
		r := httptest.NewRequest(http.MethodGet, "http://hover.test/signalr/connect", nil)
		if origin != "" {
			r.Header.Set("Origin", origin)
		}
		if got := sr.checkOrigin(r); got != want {
			t.Errorf("origin %q: got %v, want %v", origin, got, want)
		}
	}
	sr.origins = parseEmbedOrigins("")
	r := httptest.NewRequest(http.MethodGet, "http://hover.test/signalr/connect", nil)
	r.Header.Set("Origin", "https://friend.example")
	if sr.checkOrigin(r) {
		t.Error("with no embed origins, another website must be refused")
	}
}

// TestHubCallRateLimit checks the token bucket of hub calls.
func TestHubCallRateLimit(t *testing.T) {
	c := &srConn{}
	now := time.Now()
	allowed := 0
	for i := 0; i < hubCallBurst*2; i++ {
		if c.allowCall(now) {
			allowed++
		}
	}
	if allowed != hubCallBurst {
		t.Fatalf("burst: %d calls allowed", allowed)
	}
	if !c.allowCall(now.Add(time.Second)) {
		t.Fatal("no call allowed after one second")
	}
}

// TestGameCreationLimit checks that one connection can create only gamesPerConnection games in
// createWindow, and that a game nobody joined is removed.
func TestGameCreationLimit(t *testing.T) {
	hub, _, srv := newTestHub(t)
	c := connectClient(t, srv.URL)
	for i := 0; i < gamesPerConnection; i++ {
		c.call("CreateGame", 44, 4, 1)
	}
	c.nextID++
	_ = c.ws.WriteJSON(map[string]any{"H": "hoverhub", "M": "CreateGame", "A": []any{44, 4, 1}, "I": c.nextID})
	if r := <-c.replies; r["E"] == nil {
		t.Fatalf("a game over the limit was created: %v", r)
	}
	hub.mu.Lock()
	for _, g := range hub.games {
		g.created = g.created.Add(-emptyGameLifetime - time.Second)
	}
	hub.removeStaleGames()
	left := len(hub.games)
	hub.mu.Unlock()
	if left != 0 {
		t.Fatalf("%d empty games kept", left)
	}
}

// TestHubRefusesLargeCalls checks the limits on craft states and relayed calls, and that names are
// cut to maxPlayerNameLength characters.
func TestHubRefusesLargeCalls(t *testing.T) {
	hub, _, srv := newTestHub(t)
	host := connectClient(t, srv.URL)
	gameID := int(host.call("CreateGame", 44, 4, 1)["R"].(float64))
	host.call("Join", gameID, 0, strings.Repeat("N", 200))
	hub.mu.Lock()
	name := hub.games[gameID].players[0].name
	hub.mu.Unlock()
	if len(name) != maxPlayerNameLength {
		t.Fatalf("name kept with %d characters", len(name))
	}
	host.nextID++
	_ = host.ws.WriteJSON(map[string]any{"H": "hoverhub", "M": "FireBullet", "A": []any{strings.Repeat("b", maxRelayBytes)}, "I": host.nextID})
	if r := <-host.replies; r["E"] == nil {
		t.Fatalf("a relayed call over the limit was accepted: %v", r)
	}
	state := map[string]any{}
	for i := 0; i <= maxStateKeys; i++ {
		state[strings.Repeat("k", i+1)] = i
	}
	host.nextID++
	_ = host.ws.WriteJSON(map[string]any{"H": "hoverhub", "M": "SetCraftState", "A": []any{state}, "I": host.nextID})
	if r := <-host.replies; r["E"] == nil {
		t.Fatalf("a craft state with too many fields was accepted: %v", r)
	}
}

// TestCleanPlayerName checks the name clean-up.
func TestCleanPlayerName(t *testing.T) {
	for in, want := range map[string]string{
		"  Ann  ":   "Ann",
		"a\x00b\nc": "abc",
		"":          "",
		"ÄÖÜ äöü 😀": "ÄÖÜ äöü 😀",
	} {
		if got := cleanPlayerName(in); got != want {
			t.Errorf("cleanPlayerName(%q) = %q, want %q", in, got, want)
		}
	}
}

// TestTrustedProxies checks that the server reads X-Forwarded-For only from a trusted proxy.
func TestTrustedProxies(t *testing.T) {
	proxies, err := parseTrustedProxies("10.0.0.0/8, 192.0.2.7")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := parseTrustedProxies("not-an-address"); err == nil {
		t.Fatal("a bad address was accepted")
	}
	cases := []struct {
		remote, forwarded, want string
	}{
		{"198.51.100.1:5000", "203.0.113.9", "198.51.100.1"},                // not a proxy: header ignored
		{"10.1.2.3:5000", "203.0.113.9", "203.0.113.9"},                     // from the proxy
		{"192.0.2.7:5000", "1.1.1.1, 203.0.113.9, 10.0.0.5", "203.0.113.9"}, // the client wrote 1.1.1.1
		{"10.1.2.3:5000", "", "10.1.2.3"},                                   // no header
		{"10.1.2.3:5000", "garbage, 203.0.113.9", "203.0.113.9"},            // bad value on the left
		{"[::ffff:10.1.2.3]:5000", "2001:db8::1", "2001:db8::1"},            // IPv4 in IPv6
	}
	for _, c := range cases {
		r := httptest.NewRequest(http.MethodGet, "/", nil)
		r.RemoteAddr = c.remote
		if c.forwarded != "" {
			r.Header.Set("X-Forwarded-For", c.forwarded)
		}
		if got := proxies.clientIP(r); got != c.want {
			t.Errorf("remote %s, forwarded %q: got %s, want %s", c.remote, c.forwarded, got, c.want)
		}
	}
}

// TestSecurityHeaders checks the headers that securityHeaders adds.
func TestSecurityHeaders(t *testing.T) {
	h := securityHeaders(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {}))
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/", nil))
	if rec.Header().Get("X-Content-Type-Options") != "nosniff" || rec.Header().Get("Referrer-Policy") == "" {
		t.Fatalf("headers: %v", rec.Header())
	}
}

// TestStaticRebuildThrottle checks that a request for a missing file scans the folder at most once
// in rebuildEvery.
func TestStaticRebuildThrottle(t *testing.T) {
	s := newStatic(t.TempDir())
	if s.rebuildIfDue() {
		t.Fatal("scanned again straight after the first scan")
	}
	s.mu.Lock()
	s.lastRebuild = time.Now().Add(-rebuildEvery)
	s.mu.Unlock()
	if !s.rebuildIfDue() {
		t.Fatal("did not scan after rebuildEvery")
	}
}

// TestClassicRestartLimit checks that a game can restart its level only classicMaxRestarts times.
func TestClassicRestartLimit(t *testing.T) {
	s := newScoreServer(t)
	_, start := s.post("session", map[string]any{"level": 1, "difficulty": 0, "mazeId": 44})
	id := start["session"].(string)
	for i := 1; i <= classicMaxRestarts; i++ {
		if code, _ := s.post("restart", map[string]any{"session": id, "seq": i, "difficulty": 1, "mazeId": 44}); code != 200 {
			t.Fatalf("restart %d: status %d", i, code)
		}
	}
	if code, _ := s.post("restart", map[string]any{"session": id, "seq": classicMaxRestarts + 1, "difficulty": 1, "mazeId": 44}); code != http.StatusForbidden {
		t.Fatalf("restart over the limit: status %d", code)
	}
}
