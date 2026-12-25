// Package ade provides the Apple Automated Device Enrollment HTTP client.
package ade

import (
	"context"
	"errors"
	"github.com/llvik-com/apple-it/go/internal/service"
	"net/http"
	"strings"
)

const origin = "https://mdmenrollment.apple.com"

type Client struct {
	SessionToken string
	Transport    http.RoundTripper
}
type Params = service.Params
type StatusError = service.StatusError

func headers() http.Header {
	h := make(http.Header)
	h.Set("X-Server-Protocol-Version", "10")
	h.Set("User-Agent", "apple-it-go/1")
	return h
}

// Session exchanges a caller-signed OAuth 1.0a header for an ADE session.
func Session(ctx context.Context, authorization string, t http.RoundTripper) (string, error) {
	if !service.Credential(authorization) || !strings.HasPrefix(authorization, "OAuth ") || strings.TrimSpace(authorization[6:]) == "" {
		return "", errors.New("expected OAuth 1.0a header")
	}
	h := headers()
	h.Set("Authorization", authorization)
	var out struct {
		Token string `json:"auth_session_token"`
	}
	err := service.Request(ctx, t, origin, service.Endpoint{Method: "GET", Path: "/session"}, h, Params{}, &out)
	if err != nil {
		return "", err
	}
	if !service.Credential(out.Token) {
		return "", StatusError(502)
	}
	return out.Token, nil
}

// Request runs one operation with no redirects or automatic retries.
// Pass a pointer to decode the response or nil to discard it.
func (c Client) Request(ctx context.Context, op Operation, p Params, into any) error {
	if !service.Credential(c.SessionToken) {
		return errors.New("invalid service credential")
	}
	h := headers()
	h.Set("X-ADM-Auth-Session", c.SessionToken)
	return service.Request(ctx, c.Transport, origin, endpoints[op], h, p, into)
}
