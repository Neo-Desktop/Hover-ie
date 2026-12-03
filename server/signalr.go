package main

// A small server for the ASP.NET SignalR 2.0 wire protocol (protocol version 1.3), which is what
// the game's bundled jquery.signalR-2.0.3 client speaks. It supports the WebSocket and long-polling
// transports and one hub ("hoverHub"); the original server ran ASP.NET SignalR on Azure.
//
// Endpoints (all under /signalr):
//   hubs        the JavaScript hub proxy the client loads with $.getScript
//   negotiate   hands out a connection id and token
//   connect     opens a transport (WebSocket upgrade, or a long-poll request)
//   reconnect   re-opens a transport after a network drop
//   poll        long-polling: waits for messages
//   send        long-polling: client -> server hub calls
//   abort       the client is leaving
//   ping, start keep-alive and start acknowledgement used by newer clients
//
// Messages to the client are "persistent responses": {"C": cursor, "M": [hub messages]}.
// Hub messages are {"H": "HoverHub", "M": "methodName", "A": [args]}. Hub calls from the
// client are {"H": "hoverhub", "M": "Method", "A": [args], "I": callId} and are answered with
// {"I": callId, "R": result} or {"I": callId, "E": "error"}.
//
// Protection against one client that uses too many resources (docs/SERVER.md, "Limits"):
//   - a limit on connections, in total and for each client address;
//   - a limit on the size of each request and each WebSocket message;
//   - a limit on hub calls each second, for each connection;
//   - a queue of limited size for the messages to each connection. A connection that does not read
//     its messages is closed. The hub never waits for the network.

import (
	"crypto/rand"
	_ "embed"
	"encoding/hex"
	"encoding/json"
	"log"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/gorilla/websocket"
)

//go:embed hubs.js
var hubsProxyJS []byte

const (
	keepAliveEvery   = 10 * time.Second // the client expects something at least every 20 s
	disconnectAfter  = 30 * time.Second // drop a connection that has no transport for this long
	longPollHoldTime = 50 * time.Second // how long a poll request waits for messages
	wsReadTimeout    = 45 * time.Second // close a WebSocket that sends nothing (not even a pong) for this long
	wsWriteTimeout   = 10 * time.Second // close a WebSocket that does not take a message in this time

	maxRequestBytes   = 64 << 10 // the largest request body, and the largest WebSocket message
	maxQueuedFrames   = 512      // the most messages that wait for one connection
	hubCallsPerSec    = 60       // hub calls each connection can make each second, on average
	hubCallBurst      = 120      // hub calls a connection can make at once
	defaultMaxConns   = 2000     // connections the server keeps at one time
	defaultConnsPerIP = 32       // connections one client address can have at one time
)

// hubHandler is implemented by the game hub.
type hubHandler interface {
	invoke(connID, method string, args []json.RawMessage) (any, error)
	disconnected(connID string)
}

// signalR is the SignalR endpoint: it keeps the connections and passes hub calls to the hub.
type signalR struct {
	hub      hubHandler
	upgrader websocket.Upgrader

	// origins are the other websites whose pages can open a WebSocket (the -embed-origins option).
	// A page of the server's own website can always open one.
	origins embedOrigins
	// maxConns and maxConnsPerIP limit the connections (0 = no limit).
	maxConns, maxConnsPerIP int

	mu    sync.Mutex
	conns map[string]*srConn // by connection token
	byID  map[string]*srConn // by connection id
	perIP map[string]int     // connections for each client address
}

// srConn is one SignalR connection, with its current transport (a WebSocket, or long polls).
type srConn struct {
	id, token, ip string

	mu        sync.Mutex
	cursor    int64
	pending   [][]byte      // messages waiting for a long poll
	wake      chan struct{} // signalled when pending grows
	ws        *wsTransport
	lastAlive time.Time
	closed    bool

	// The token bucket that limits hub calls.
	tokens     float64
	tokensTime time.Time
}

// wsTransport is an open WebSocket and the queue of messages that its writer sends.
type wsTransport struct {
	conn *websocket.Conn
	out  chan []byte
	done chan struct{}
	once sync.Once
}

// newSignalR makes the SignalR endpoint for a hub, with the default limits. It allows WebSockets
// from every origin until the caller sets origins.
func newSignalR(hub hubHandler) *signalR {
	s := &signalR{
		hub:           hub,
		origins:       parseEmbedOrigins("*"),
		maxConns:      defaultMaxConns,
		maxConnsPerIP: defaultConnsPerIP,
		conns:         make(map[string]*srConn),
		byID:          make(map[string]*srConn),
		perIP:         make(map[string]int),
	}
	s.upgrader = websocket.Upgrader{
		ReadBufferSize:  4096,
		WriteBufferSize: 4096,
		CheckOrigin:     s.checkOrigin,
	}
	go s.reapIdle()
	return s
}

// checkOrigin tells if the page that opens a WebSocket can use the hub: a request with no Origin
// (not from a browser), a page of this server's own website, or a page of an allowed origin.
func (s *signalR) checkOrigin(r *http.Request) bool {
	origin := r.Header.Get("Origin")
	if origin == "" {
		return true
	}
	if u, err := url.Parse(origin); err == nil && strings.EqualFold(u.Host, r.Host) {
		return true
	}
	return s.origins.allows(origin)
}

// ServeHTTP sends each /signalr/ request to the function for its action.
func (s *signalR) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, maxRequestBytes)
	action := strings.TrimPrefix(r.URL.Path, "/signalr/")
	switch strings.ToLower(strings.Trim(action, "/")) {
	case "hubs", "js":
		w.Header().Set("Content-Type", "application/javascript; charset=utf-8")
		w.Header().Set("Cache-Control", "no-cache")
		w.Write(hubsProxyJS)
	case "negotiate":
		s.negotiate(w, r)
	case "connect":
		s.connect(w, r, true)
	case "reconnect":
		s.connect(w, r, false)
	case "poll":
		s.poll(w, r)
	case "send":
		s.send(w, r)
	case "abort":
		if c := s.lookup(r); c != nil {
			s.drop(c)
		}
		w.WriteHeader(http.StatusOK)
	case "ping":
		writeJSON(w, map[string]string{"Response": "pong"})
	case "start":
		writeJSON(w, map[string]string{"Response": "started"})
	default:
		http.NotFound(w, r)
	}
}

// negotiate makes a new connection and sends its id and token. It refuses the request when the
// server or the client address has the maximum number of connections.
func (s *signalR) negotiate(w http.ResponseWriter, r *http.Request) {
	ip := clientAddress(r)
	c := &srConn{id: randomID(16), token: randomID(24), ip: ip, wake: make(chan struct{}, 1), lastAlive: time.Now()}
	s.mu.Lock()
	if (s.maxConns > 0 && len(s.conns) >= s.maxConns) || (s.maxConnsPerIP > 0 && s.perIP[ip] >= s.maxConnsPerIP) {
		s.mu.Unlock()
		http.Error(w, "too many connections", http.StatusServiceUnavailable)
		return
	}
	s.conns[c.token] = c
	s.byID[c.id] = c
	s.perIP[ip]++
	s.mu.Unlock()
	writeJSON(w, map[string]any{
		"Url":                     "/signalr",
		"ConnectionToken":         c.token,
		"ConnectionId":            c.id,
		"KeepAliveTimeout":        20.0,
		"DisconnectTimeout":       disconnectAfter.Seconds(),
		"TryWebSockets":           true,
		"ProtocolVersion":         "1.3",
		"TransportConnectTimeout": 5.0,
		"LongPollDelay":           0.0,
	})
}

// lookup finds the connection of the request's connection token, or returns nil.
func (s *signalR) lookup(r *http.Request) *srConn {
	token := r.URL.Query().Get("connectionToken")
	if token == "" {
		_ = r.ParseForm()
		token = r.Form.Get("connectionToken")
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.conns[token]
}

// connect opens a transport for a connection: a WebSocket, or the first long poll.
func (s *signalR) connect(w http.ResponseWriter, r *http.Request, initial bool) {
	c := s.lookup(r)
	if c == nil {
		http.Error(w, "unknown connection token", http.StatusForbidden)
		return
	}
	switch r.URL.Query().Get("transport") {
	case "webSockets":
		ws, err := s.upgrader.Upgrade(w, r, nil)
		if err != nil {
			return
		}
		s.serveWebSocket(c, ws, initial)
	case "longPolling":
		c.touch()
		if initial {
			// The first response initialises the connection (the "S" field).
			writeJSON(w, map[string]any{"C": c.cursorString(), "S": 1, "M": []any{}})
			return
		}
		s.poll(w, r)
	default:
		// Server-sent events and forever-frame aren't offered; failing fast makes the client
		// move on to the next transport.
		http.Error(w, "transport not supported", http.StatusBadRequest)
	}
}

// serveWebSocket runs a WebSocket transport: it starts the writer, sends the waiting messages,
// then reads hub calls until the WebSocket closes.
func (s *signalR) serveWebSocket(c *srConn, conn *websocket.Conn, initial bool) {
	conn.SetReadLimit(maxRequestBytes)
	_ = conn.SetReadDeadline(time.Now().Add(wsReadTimeout))
	conn.SetPongHandler(func(string) error {
		c.touch()
		return conn.SetReadDeadline(time.Now().Add(wsReadTimeout))
	})
	ws := &wsTransport{conn: conn, out: make(chan []byte, maxQueuedFrames), done: make(chan struct{})}
	go ws.writeLoop()

	c.mu.Lock()
	if c.ws != nil {
		c.ws.close()
	}
	c.ws = ws
	msgs := make([]json.RawMessage, 0, len(c.pending))
	for _, m := range c.pending {
		msgs = append(msgs, m)
	}
	c.pending = nil
	c.lastAlive = time.Now()
	first := map[string]any{"C": strconv.FormatInt(c.cursor, 10), "M": msgs}
	if initial {
		first["S"] = 1
	}
	c.enqueueLocked(first)
	c.mu.Unlock()

	for {
		_, data, err := conn.ReadMessage()
		if err != nil {
			break
		}
		_ = conn.SetReadDeadline(time.Now().Add(wsReadTimeout))
		c.touch()
		if reply := s.handleInvocation(c, data); reply != nil {
			c.mu.Lock()
			c.enqueueLocked(reply)
			c.mu.Unlock()
		}
	}
	ws.close()
	c.mu.Lock()
	if c.ws == ws {
		c.ws = nil
		c.lastAlive = time.Now() // start the disconnect countdown now
	}
	c.mu.Unlock()
}

// writeLoop sends the queued messages, a keep-alive message and a ping every keepAliveEvery. It
// closes the WebSocket when a write fails or takes longer than wsWriteTimeout.
func (t *wsTransport) writeLoop() {
	ticker := time.NewTicker(keepAliveEvery)
	defer ticker.Stop()
	defer t.close()
	for {
		select {
		case <-t.done:
			return
		case data := <-t.out:
			_ = t.conn.SetWriteDeadline(time.Now().Add(wsWriteTimeout))
			if err := t.conn.WriteMessage(websocket.TextMessage, data); err != nil {
				return
			}
		case <-ticker.C:
			_ = t.conn.SetWriteDeadline(time.Now().Add(wsWriteTimeout))
			if err := t.conn.WriteMessage(websocket.TextMessage, []byte("{}")); err != nil {
				return
			}
			if err := t.conn.WriteControl(websocket.PingMessage, nil, time.Now().Add(wsWriteTimeout)); err != nil {
				return
			}
		}
	}
}

// close stops the writer and closes the WebSocket. More calls do nothing.
func (t *wsTransport) close() {
	t.once.Do(func() {
		close(t.done)
		t.conn.Close()
	})
}

// poll answers a long poll: it sends the waiting messages, or waits for messages up to
// longPollHoldTime.
func (s *signalR) poll(w http.ResponseWriter, r *http.Request) {
	c := s.lookup(r)
	if c == nil {
		http.Error(w, "unknown connection token", http.StatusForbidden)
		return
	}
	c.touch()
	deadline := time.NewTimer(longPollHoldTime)
	defer deadline.Stop()
	for {
		c.mu.Lock()
		if len(c.pending) > 0 || c.closed {
			msgs := make([]json.RawMessage, 0, len(c.pending))
			for _, m := range c.pending {
				msgs = append(msgs, m)
			}
			c.pending = nil
			closed := c.closed
			resp := map[string]any{"C": strconv.FormatInt(c.cursor, 10), "M": msgs}
			c.mu.Unlock()
			if closed {
				resp["D"] = 1
			}
			writeJSON(w, resp)
			c.touch()
			return
		}
		c.mu.Unlock()
		select {
		case <-c.wake:
		case <-deadline.C:
			writeJSON(w, map[string]any{"C": c.cursorString(), "M": []any{}})
			c.touch()
			return
		case <-r.Context().Done():
			return
		}
	}
}

// send runs a hub call that a long-polling client sends, and answers with its result.
func (s *signalR) send(w http.ResponseWriter, r *http.Request) {
	c := s.lookup(r)
	if c == nil {
		http.Error(w, "unknown connection token", http.StatusForbidden)
		return
	}
	c.touch()
	if err := r.ParseForm(); err != nil {
		http.Error(w, "bad form", http.StatusBadRequest)
		return
	}
	reply := s.handleInvocation(c, []byte(r.PostForm.Get("data")))
	if reply == nil {
		w.WriteHeader(http.StatusOK)
		return
	}
	writeJSON(w, reply)
}

// hubInvocation is a hub call from a client.
type hubInvocation struct {
	Hub    string            `json:"H"`
	Method string            `json:"M"`
	Args   []json.RawMessage `json:"A"`
	ID     json.RawMessage   `json:"I"`
}

// handleInvocation decodes a hub call, checks the call limit, runs the call and returns the reply
// (nil when the message is not a hub call).
func (s *signalR) handleInvocation(c *srConn, data []byte) map[string]any {
	var inv hubInvocation
	if err := json.Unmarshal(data, &inv); err != nil || inv.Method == "" {
		return nil
	}
	id := strings.Trim(string(inv.ID), `"`)
	if len(id) > 32 {
		id = id[:32]
	}
	if !c.allowCall(time.Now()) {
		return map[string]any{"I": id, "E": "Too many calls."}
	}
	if !strings.EqualFold(inv.Hub, "hoverHub") {
		return map[string]any{"I": id, "E": "Hub could not be resolved."}
	}
	result, err := s.hub.invoke(c.id, inv.Method, inv.Args)
	if err != nil {
		return map[string]any{"I": id, "E": err.Error()}
	}
	return map[string]any{"I": id, "R": result}
}

// allowCall takes one token from the connection's token bucket. It returns false when the bucket
// is empty: the connection made more than hubCallsPerSec calls each second.
func (c *srConn) allowCall(now time.Time) bool {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.tokensTime.IsZero() {
		c.tokens = hubCallBurst
	} else {
		c.tokens = min(hubCallBurst, c.tokens+now.Sub(c.tokensTime).Seconds()*hubCallsPerSec)
	}
	c.tokensTime = now
	if c.tokens < 1 {
		return false
	}
	c.tokens--
	return true
}

// clientCall sends a hub message ("call this client-side function") to one connection. It never
// waits for the network: the message goes into the connection's queue.
func (s *signalR) clientCall(connID, method string, args ...any) {
	s.mu.Lock()
	c := s.byID[connID]
	s.mu.Unlock()
	if c == nil {
		return
	}
	if args == nil {
		args = []any{}
	}
	msg, err := json.Marshal(map[string]any{"H": "HoverHub", "M": method, "A": args})
	if err != nil {
		log.Printf("signalr: encoding %s: %v", method, err)
		return
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.closed {
		return
	}
	c.cursor++
	if c.ws != nil {
		c.enqueueLocked(map[string]any{"C": strconv.FormatInt(c.cursor, 10), "M": []json.RawMessage{msg}})
		return
	}
	if len(c.pending) >= maxQueuedFrames {
		// The client does not poll: forget the oldest message (the reaper drops the connection).
		c.pending = c.pending[1:]
	}
	c.pending = append(c.pending, msg)
	select {
	case c.wake <- struct{}{}:
	default:
	}
}

// enqueueLocked puts a message into the WebSocket's queue. When the queue is full, the client does
// not read its messages: the WebSocket closes. The caller holds c.mu.
func (c *srConn) enqueueLocked(v any) {
	if c.ws == nil {
		return
	}
	data, err := json.Marshal(v)
	if err != nil {
		return
	}
	select {
	case c.ws.out <- data:
	default:
		log.Printf("signalr: connection %s does not read its messages; closing it", c.id)
		c.ws.close()
	}
}

// drop removes a connection, closes its transport and tells the hub.
func (s *signalR) drop(c *srConn) {
	s.mu.Lock()
	if s.conns[c.token] == c {
		delete(s.conns, c.token)
		delete(s.byID, c.id)
		if s.perIP[c.ip]--; s.perIP[c.ip] <= 0 {
			delete(s.perIP, c.ip)
		}
	}
	s.mu.Unlock()
	c.mu.Lock()
	if c.closed {
		c.mu.Unlock()
		return
	}
	c.closed = true
	if c.ws != nil {
		c.ws.close()
	}
	select {
	case c.wake <- struct{}{}:
	default:
	}
	c.mu.Unlock()
	s.hub.disconnected(c.id)
}

// reapIdle drops connections whose transport has been gone longer than the disconnect timeout.
func (s *signalR) reapIdle() {
	for range time.Tick(5 * time.Second) {
		var dead []*srConn
		s.mu.Lock()
		for _, c := range s.conns {
			c.mu.Lock()
			if c.ws == nil && time.Since(c.lastAlive) > disconnectAfter+longPollHoldTime {
				dead = append(dead, c)
			}
			c.mu.Unlock()
		}
		s.mu.Unlock()
		for _, c := range dead {
			s.drop(c)
		}
	}
}

// touch records that the connection's client is still there.
func (c *srConn) touch() {
	c.mu.Lock()
	c.lastAlive = time.Now()
	c.mu.Unlock()
}

// cursorString returns the connection's message cursor as text.
func (c *srConn) cursorString() string {
	c.mu.Lock()
	defer c.mu.Unlock()
	return strconv.FormatInt(c.cursor, 10)
}

// writeJSON sends v as JSON that browsers do not keep.
func writeJSON(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-cache")
	_ = json.NewEncoder(w).Encode(v)
}

// randomID returns n random bytes as hexadecimal text.
func randomID(n int) string {
	b := make([]byte, n)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}
