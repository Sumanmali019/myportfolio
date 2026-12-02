// Package web embeds the admin UI into the binary. Its source is ../admin-frontend (React +
// shadcn/ui); `make ui` (or the Dockerfile) builds it into web/admin, which is committed so
// `go run` works without Node.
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
