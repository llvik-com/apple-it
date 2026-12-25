// Package business is the HTTP client for Apple Business API v1.
package business

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"mime"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"time"
)

type endpoint struct {
	method, path string
	body         bool
}

// Client sends requests using a caller-provided OAuth access token.
// Set Transport to override the default HTTP transport.
type Client struct {
	Transport http.RoundTripper
	Token     string
}

// Params supplies the path ID, query parameters and complete JSON body.
type Params struct {
	ID    string
	Query url.Values
	Body  any
}

// StatusError is an unexpected HTTP status or an invalid response (502).
type StatusError int

func (e StatusError) Error() string {
	return "Apple Business request failed (HTTP " + strconv.Itoa(int(e)) + ")"
}

var validID = regexp.MustCompile("^[a-zA-Z0-9_-]{1,256}$")

const maxBytes = 2 << 20

// URL formats a catalog endpoint for consumers with a stricter response decoder.
func URL(op Operation, id string) (string, error) {
	e, ok := endpoints[op]
	if !ok || strings.Contains(e.path, "{id}") != (id != "") || id != "" && !validID.MatchString(id) {
		return "", errors.New("invalid apple operation")
	}
	return "https://api-business.apple.com" + strings.Replace(e.path, "{id}", id, 1), nil
}

// Request sends a single operation and unmarshals its response into a pointer.
// HTTP 204 leaves into unchanged. The client never follows redirects.
func (c Client) Request(ctx context.Context, op Operation, p Params, into any) error {
	target, err := URL(op, p.ID)
	if err != nil {
		return err
	}
	e := endpoints[op]
	if e.body != (p.Body != nil) {
		return errors.New("invalid apple request body")
	}
	var body io.Reader
	if e.body {
		data, err := json.Marshal(p.Body)
		if err != nil {
			return err
		}
		body = bytes.NewReader(data)
	}
	req, err := http.NewRequestWithContext(ctx, e.method, target, body)
	if err != nil {
		return err
	}
	req.URL.RawQuery = p.Query.Encode()
	req.Header.Set("Accept", "application/json")
	req.Header.Set("Authorization", "Bearer "+c.Token)
	if e.body {
		req.Header.Set("Content-Type", "application/json")
	}
	httpClient := http.Client{
		Transport:     c.Transport,
		Timeout:       10 * time.Second,
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
	}
	resp, err := httpClient.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode == 204 {
		return nil
	}
	media, _, _ := mime.ParseMediaType(resp.Header.Get("Content-Type"))
	if resp.StatusCode < 200 || resp.StatusCode >= 300 || media != "application/json" {
		return StatusError(resp.StatusCode)
	}
	data, err := io.ReadAll(io.LimitReader(resp.Body, maxBytes+1))
	if err != nil || len(data) > maxBytes {
		return StatusError(502)
	}
	return json.Unmarshal(data, into)
}
