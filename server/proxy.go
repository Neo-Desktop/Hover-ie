// Client addresses behind a reverse proxy, and the security headers of each answer.
//
// The server limits new classic games and connections for each client address. Behind a reverse
// proxy (for example in a container, docs/DOCKER.md), each request comes from the proxy's address.
// The -trusted-proxies option names the proxies. For a request from one of them, the server takes
// the client address from the X-Forwarded-For header. The server ignores the header for requests
// from all other addresses, because a client can write any value in it.

package main

import (
	"fmt"
	"net"
	"net/http"
	"net/netip"
	"strings"
)

// trustedProxies holds the addresses of the reverse proxies whose X-Forwarded-For header the
// server uses.
type trustedProxies []netip.Prefix

// parseTrustedProxies reads the -trusted-proxies option: a comma-separated list of addresses
// (10.0.0.1) and address ranges (172.16.0.0/12). An empty value gives no proxies.
func parseTrustedProxies(value string) (trustedProxies, error) {
	var list trustedProxies
	for _, part := range strings.Split(value, ",") {
		part = strings.TrimSpace(part)
		if part == "" {
			continue
		}
		if strings.Contains(part, "/") {
			p, err := netip.ParsePrefix(part)
			if err != nil {
				return nil, fmt.Errorf("trusted proxy %q: %v", part, err)
			}
			list = append(list, p.Masked())
			continue
		}
		a, err := netip.ParseAddr(part)
		if err != nil {
			return nil, fmt.Errorf("trusted proxy %q: %v", part, err)
		}
		a = a.Unmap()
		list = append(list, netip.PrefixFrom(a, a.BitLen()))
	}
	return list, nil
}

// contains tells if an address is one of the trusted proxies.
func (t trustedProxies) contains(a netip.Addr) bool {
	a = a.Unmap()
	for _, p := range t {
		if p.Contains(a) {
			return true
		}
	}
	return false
}

// clientIP returns the address of the client that sent a request. For a request from a trusted
// proxy, it reads X-Forwarded-For from right to left and returns the first address that is not a
// trusted proxy.
func (t trustedProxies) clientIP(r *http.Request) string {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		host = r.RemoteAddr
	}
	peer, err := netip.ParseAddr(host)
	if err != nil || len(t) == 0 || !t.contains(peer) {
		return host
	}
	var hops []string
	for _, header := range r.Header.Values("X-Forwarded-For") {
		hops = append(hops, strings.Split(header, ",")...)
	}
	client := peer.Unmap().String()
	for i := len(hops) - 1; i >= 0; i-- {
		a, err := netip.ParseAddr(strings.TrimSpace(hops[i]))
		if err != nil {
			break // a value that is not an address: keep the last good one
		}
		client = a.Unmap().String()
		if !t.contains(a) {
			break
		}
	}
	return client
}

// useClientAddress puts the real client address in each request's RemoteAddr, for the limits
// that clientAddress reads.
func useClientAddress(next http.Handler, proxies trustedProxies) http.Handler {
	if len(proxies) == 0 {
		return next
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		r.RemoteAddr = net.JoinHostPort(proxies.clientIP(r), "0")
		next.ServeHTTP(w, r)
	})
}

// clientAddress returns the client address of a request (without the port).
func clientAddress(r *http.Request) string {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return host
}

// securityHeaders adds headers that make browsers safer with each answer: no guesses of the file
// type (nosniff), and only the origin in the Referer header for other websites.
func securityHeaders(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("Referrer-Policy", "strict-origin-when-cross-origin")
		next.ServeHTTP(w, r)
	})
}
