// Package vpp provides the Apple Apps and Books v2 HTTP client.
package vpp

import (
	"context"
	"errors"
	"github.com/llvik-com/apple-it/go/internal/service"
	"net/http"
)

const origin = "https://vpp.itunes.apple.com"

type Client struct {
	SToken    string
	Transport http.RoundTripper
}
type Params = service.Params
type StatusError = service.StatusError

// Request runs one operation with no redirects or automatic retries.
// Pass a pointer to decode the response or nil to discard it.
func (c Client) Request(ctx context.Context, op Operation, p Params, into any) error {
	if !service.Credential(c.SToken) {
		return errors.New("invalid service credential")
	}
	h := make(http.Header)
	h.Set("Authorization", "Bearer "+c.SToken)
	return service.Request(ctx, c.Transport, origin, endpoints[op], h, p, into)
}
