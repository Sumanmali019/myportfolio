// Package web embeds the admin UI (plain HTML, CSS and JavaScript: no build step) into the
// binary.
package web

import (
	"embed"
	"io/fs"
)

//go:embed admin
var files embed.FS

// Admin returns the admin UI's files, rooted at its index.html.
func Admin() fs.FS {
	sub, err := fs.Sub(files, "admin")
	if err != nil {
		panic(err)
	}
	return sub
}
