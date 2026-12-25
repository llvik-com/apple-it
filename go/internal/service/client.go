// Package service handles single-page JSON exchanges with Apple services.
package service

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"mime"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"
)

type Endpoint struct {
	Method, Path string
	Body         bool
}
type Params struct {
	Query url.Values
	Body  any
}
type StatusError int

func (e StatusError) Error() string {
	return "Apple service request failed (HTTP " + strconv.Itoa(int(e)) + ")"
}
func Credential(token string) bool {
	return strings.TrimSpace(token) != "" && !strings.ContainsAny(token, "\r\n")
}
func Request(ctx context.Context, t http.RoundTripper, origin string, e Endpoint, headers http.Header, p Params, out any) error {
	if e.Method == "" || e.Body != (p.Body != nil) {
		return errors.New("invalid operation or body")
	}
	var body io.Reader
	if e.Body {
		data, err := json.Marshal(p.Body)
		if err != nil {
			return err
		}
		if len(data) < 2 || data[0] != '{' {
			return errors.New("expected JSON object")
		}
		body = bytes.NewReader(data)
		headers.Set("Content-Type", "application/json")
	}
	req, err := http.NewRequestWithContext(ctx, e.Method, origin+e.Path, body)
	if err != nil {
		return err
	}
	req.URL.RawQuery = p.Query.Encode()
	req.Header = headers
	req.Header.Set("Accept", "application/json")
	client := http.Client{Timeout: 10 * time.Second, Transport: t, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	resp, err := client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return StatusError(resp.StatusCode)
	}
	if resp.StatusCode == 204 {
		return nil
	}
	const limit = 8 << 20
	data, err := io.ReadAll(io.LimitReader(resp.Body, limit+1))
	if err != nil || len(data) > limit {
		return StatusError(502)
	}
	if len(data) == 0 {
		return nil
	}
	media, _, _ := mime.ParseMediaType(resp.Header.Get("Content-Type"))
	data = bytes.TrimSpace(data)
	if media != "application/json" || len(data) == 0 || data[0] != '{' || !json.Valid(data) {
		return StatusError(502)
	}
	if out == nil {
		return nil
	}
	return json.Unmarshal(data, out)
}
