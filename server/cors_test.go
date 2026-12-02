package main

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

// TestAllowEmbedding checks the CORS headers for allowed and other origins, and the preflight.
func TestAllowEmbedding(t *testing.T) {
	ok := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
	})

	send := func(origins, method, origin string) *httptest.ResponseRecorder {
		req := httptest.NewRequest(method, "/api/classic/start", nil)
		if origin != "" {
			req.Header.Set("Origin", origin)
		}
		if method == http.MethodOptions {
			req.Header.Set("Access-Control-Request-Method", "POST")
			req.Header.Set("Access-Control-Request-Headers", "content-type, x-requested-with")
		}
		rec := httptest.NewRecorder()
		allowEmbedding(ok, parseEmbedOrigins(origins)).ServeHTTP(rec, req)
		return rec
	}

	if rec := send("*", http.MethodGet, "https://example.com"); rec.Header().Get("Access-Control-Allow-Origin") != "*" {
		t.Errorf("any origin: %q", rec.Header().Get("Access-Control-Allow-Origin"))
	}
	if rec := send("https://a.example, https://B.example/", http.MethodGet, "https://b.example"); rec.Header().Get("Access-Control-Allow-Origin") != "https://b.example" {
		t.Errorf("listed origin: %q", rec.Header().Get("Access-Control-Allow-Origin"))
	}
	if rec := send("https://a.example", http.MethodGet, "https://c.example"); rec.Header().Get("Access-Control-Allow-Origin") != "" || rec.Code != 200 {
		t.Errorf("other origin: %d %q", rec.Code, rec.Header().Get("Access-Control-Allow-Origin"))
	}
	if rec := send("", http.MethodGet, "https://example.com"); rec.Header().Get("Access-Control-Allow-Origin") != "" {
		t.Errorf("embedding off: %q", rec.Header().Get("Access-Control-Allow-Origin"))
	}
	if rec := send("*", http.MethodGet, ""); rec.Header().Get("Access-Control-Allow-Origin") != "" {
		t.Errorf("same-origin request: %q", rec.Header().Get("Access-Control-Allow-Origin"))
	}
	rec := send("*", http.MethodOptions, "https://example.com")
	if rec.Code != http.StatusNoContent || rec.Header().Get("Access-Control-Allow-Headers") != "content-type, x-requested-with" {
		t.Errorf("preflight: %d %q", rec.Code, rec.Header().Get("Access-Control-Allow-Headers"))
	}
	if rec.Header().Get("Access-Control-Allow-Credentials") != "" {
		t.Errorf("credentials must not be allowed")
	}
}
