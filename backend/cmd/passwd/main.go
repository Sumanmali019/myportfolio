// Command passwd prints a bcrypt hash for the admin password (ADMIN_PASSWORD_HASH):
//
//	go run ./cmd/passwd                      (asks for the password)
//	printf '%s' "$PASSWORD" | go run ./cmd/passwd
package main

import (
	"bufio"
	"fmt"
	"os"
	"strings"

	"golang.org/x/crypto/bcrypt"
)

func main() {
	fmt.Fprint(os.Stderr, "Password (12+ characters): ")
	line, _ := bufio.NewReader(os.Stdin).ReadString('\n')
	pw := strings.TrimRight(line, "\r\n")
	switch n := len([]rune(pw)); {
	case n == 0:
		fmt.Fprintln(os.Stderr, "\nNo password received. Run with `docker run -it …` and type it, or pipe it in: 'your-password' | docker run -i …")
		os.Exit(1)
	case n < 12:
		fmt.Fprintf(os.Stderr, "\nThat password has %d characters; use at least 12 (it protects a public admin).\n", n)
		os.Exit(1)
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(pw), 12)
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	fmt.Fprintln(os.Stderr)
	fmt.Println(string(hash))
}
