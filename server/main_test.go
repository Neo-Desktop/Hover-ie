package main

import (
	"flag"
	"net"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gorilla/websocket"
)

// TestWebSocketThroughLogRequests checks that a WebSocket upgrade works through logRequests.
func TestWebSocketThroughLogRequests(t *testing.T) {
	upgrader := websocket.Upgrader{CheckOrigin: func(r *http.Request) bool { return true }}
	h := logRequests(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		c, err := upgrader.Upgrade(w, r, nil)
		if err != nil {
			return
		}
		_ = c.WriteMessage(websocket.TextMessage, []byte("hi"))
		_ = c.Close()
	}))
	srv := httptest.NewServer(h)
	defer srv.Close()
	c, _, err := websocket.DefaultDialer.Dial("ws"+strings.TrimPrefix(srv.URL, "http"), nil)
	if err != nil {
		t.Fatalf("dial: %v", err)
	}
	defer c.Close()
	if _, msg, err := c.ReadMessage(); err != nil || string(msg) != "hi" {
		t.Fatalf("read: %q %v", msg, err)
	}
}

// TestApplyEnvironment checks that an environment variable sets an option, and that the command
// line overrides the variable.
func TestApplyEnvironment(t *testing.T) {
	fs := flag.NewFlagSet("test", flag.ContinueOnError)
	addr := fs.String("addr", ":8080", "")
	embed := fs.String("embed-origins", "*", "")
	minutes := fs.Int("match-minutes", 0, "")
	t.Setenv("HOVER_ADDR", ":9999")
	t.Setenv("HOVER_EMBED_ORIGINS", "https://example.com")
	t.Setenv("HOVER_MATCH_MINUTES", "7")
	if err := fs.Parse([]string{"-addr", ":7000"}); err != nil {
		t.Fatal(err)
	}
	if err := applyEnvironment(fs); err != nil {
		t.Fatal(err)
	}
	if *addr != ":7000" || *embed != "https://example.com" || *minutes != 7 {
		t.Fatalf("got addr %q, embed %q, minutes %d", *addr, *embed, *minutes)
	}
	bad := flag.NewFlagSet("bad", flag.ContinueOnError)
	bad.Int("match-minutes", 0, "")
	t.Setenv("HOVER_MATCH_MINUTES", "seven")
	if err := applyEnvironment(bad); err == nil {
		t.Fatal("a bad value was accepted")
	}
}

// TestCheckHealth checks the health check against a server that answers and one that does not.
func TestCheckHealth(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(serveHealth))
	defer srv.Close()
	_, port, _ := net.SplitHostPort(strings.TrimPrefix(srv.URL, "http://"))
	if got := checkHealth(":" + port); got != 0 {
		t.Fatalf("running server: status %d", got)
	}
	srv.Close()
	if got := checkHealth(":" + port); got != 1 {
		t.Fatalf("stopped server: status %d", got)
	}
}
