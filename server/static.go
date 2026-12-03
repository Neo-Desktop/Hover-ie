package main

import (
	"mime"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"time"
)

// servedFolders are the only top-level folders (and files) the game may load. Everything else in
// the project folder (backups, editor settings, build records) is not served.
var servedFolders = map[string]bool{
	"index.html": true,
	"src":        true,
	"css":        true,
	"fonts":      true,
	"images":     true,
	"3d":         true,
	"sounds":     true,
	"scripts":    true,
	"ieflyout":   true,
	"embed":      true, // embed/hover-embed.js and its demo page (added for embedding)
}

// init adds the file types that Go's table may not know.
func init() {
	// Types Go's table may not know on every platform.
	for ext, typ := range map[string]string{
		".m4a":  "audio/mp4",
		".ogg":  "audio/ogg",
		".woff": "font/woff",
		".ttf":  "font/ttf",
		".eot":  "application/vnd.ms-fontobject",
		".svg":  "image/svg+xml",
		".json": "application/json",
		".js":   "application/javascript",
		".ico":  "image/x-icon",
	} {
		_ = mime.AddExtensionType(ext, typ)
	}
}

// static serves the game's files. Paths are matched case-insensitively, because the game asks for
// "images/flags.png" and "3d/Textures/HOVER_B_RED.jpg" while the files on disk are "Images/flags.png"
// and "3d/Textures/Hover_B_RED.jpg" (the original Windows/Azure hosting ignored case).
type static struct {
	root string

	mu          sync.Mutex
	index       map[string]string // lower-case relative path -> real relative path
	lastRebuild time.Time         // when the index was last made
}

// rebuildEvery is the shortest time between two scans of the folder for new files. Without it,
// each request for a file that does not exist would scan the whole folder.
const rebuildEvery = 10 * time.Second

// newStatic makes the file handler for the project folder and makes its index.
func newStatic(root string) *static {
	s := &static{root: root}
	s.rebuildIndex()
	return s
}

// rebuildIndex scans the served folders and makes the index of their files.
func (s *static) rebuildIndex() {
	idx := make(map[string]string)
	_ = filepath.WalkDir(s.root, func(p string, d os.DirEntry, err error) error {
		if err != nil {
			return nil
		}
		rel, _ := filepath.Rel(s.root, p)
		rel = filepath.ToSlash(rel)
		if rel == "." {
			return nil
		}
		top := strings.ToLower(strings.SplitN(rel, "/", 2)[0])
		if !servedFolders[top] {
			if d.IsDir() {
				return filepath.SkipDir
			}
			return nil
		}
		if !d.IsDir() {
			idx[strings.ToLower(rel)] = rel
		}
		return nil
	})
	s.mu.Lock()
	s.index = idx
	s.lastRebuild = time.Now()
	s.mu.Unlock()
}

// rebuildIfDue scans the folder again if the last scan is older than rebuildEvery. It returns
// false when it did not scan.
func (s *static) rebuildIfDue() bool {
	s.mu.Lock()
	due := time.Since(s.lastRebuild) >= rebuildEvery
	if due {
		s.lastRebuild = time.Now() // other requests do not start a second scan
	}
	s.mu.Unlock()
	if due {
		s.rebuildIndex()
	}
	return due
}

// resolve returns the real relative path of a file, found without regard to case.
func (s *static) resolve(rel string) (string, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	real, ok := s.index[strings.ToLower(rel)]
	return real, ok
}

// ServeHTTP sends a file of the served folders.
func (s *static) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	rel := strings.TrimPrefix(path.Clean("/"+r.URL.Path), "/")
	if rel == "" {
		rel = "index.html"
	}
	top := strings.ToLower(strings.SplitN(rel, "/", 2)[0])
	if !servedFolders[top] {
		http.NotFound(w, r)
		return
	}
	real, ok := s.resolve(rel)
	if !ok {
		// A file may have been added since start-up (e.g. a newly downloaded asset).
		if !s.rebuildIfDue() {
			http.NotFound(w, r)
			return
		}
		if real, ok = s.resolve(rel); !ok {
			http.NotFound(w, r)
			return
		}
	}
	if strings.HasSuffix(real, ".html") || strings.HasPrefix(real, "src/") || strings.HasPrefix(real, "css/") || strings.HasPrefix(real, "embed/") {
		// Readable sources and styles change while someone edits them; make the browser check for
		// a newer copy every time (unchanged files still come from its cache).
		w.Header().Set("Cache-Control", "no-cache")
	}
	http.ServeFile(w, r, filepath.Join(s.root, filepath.FromSlash(real)))
}

// releaseFiles serves the release build (dist/, made by tools/build): index.html and three
// fingerprinted files whose names change whenever their content does. Those may be kept by
// browsers (and any cache on the way) for a year without asking again; index.html, which names
// them, is checked on every visit. The script and style sheet are sent gzip-compressed (from
// their .gz copies) to browsers that accept it.
type releaseFiles struct {
	dir string
}

// embedLoader is the release build's copy of embed/hover-embed.js. Its name has no fingerprint,
// because other websites' pages name it; the server makes browsers check it on every visit.
const embedLoader = "hover-embed.js"

var fingerprintedFile = regexp.MustCompile(`^[a-z]+\.[0-9a-f]{12}\.(js|css|pack)$`)

// releaseName gives the name in the release build of the file that a request path names. It
// gives false when the release build does not serve that path. The name is "index.html",
// embedLoader or a name that fingerprintedFile matches; it never has a "/" or "..", so it is
// always a file directly in the release build's folder.
func releaseName(urlPath string) (string, bool) {
	name := strings.TrimPrefix(path.Clean("/"+urlPath), "/")
	switch name {
	case "", "index.html":
		return "index.html", true
	case embedLoader, "embed/hover-embed.js":
		// The embed loader keeps the address it has with the readable files
		// (embed/hover-embed.js); the release build has it as hover-embed.js.
		return embedLoader, true
	}
	if fingerprintedFile.MatchString(name) {
		return name, true
	}
	return "", false
}

// ServeHTTP sends a file of the release build, with its caching headers.
func (d releaseFiles) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	name, ok := releaseName(r.URL.Path)
	if !ok {
		http.NotFound(w, r)
		return
	}
	file := filepath.Join(d.dir, name)
	h := w.Header()
	if name == "index.html" || name == embedLoader {
		h.Set("Cache-Control", "no-cache")
	} else {
		h.Set("Cache-Control", "public, max-age=31536000, immutable")
	}
	if ext := path.Ext(name); ext == ".js" || ext == ".css" {
		h.Set("Vary", "Accept-Encoding")
		if strings.Contains(r.Header.Get("Accept-Encoding"), "gzip") {
			if _, err := os.Stat(file + ".gz"); err == nil {
				h.Set("Content-Encoding", "gzip")
				h.Set("Content-Type", mime.TypeByExtension(ext))
				file += ".gz"
			}
		}
	} else if ext == ".pack" {
		h.Set("Content-Type", "application/octet-stream")
	}
	f, err := os.Open(file)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	defer f.Close()
	info, err := f.Stat()
	if err != nil || info.IsDir() {
		http.NotFound(w, r)
		return
	}
	http.ServeContent(w, r, name, info.ModTime(), f)
}
