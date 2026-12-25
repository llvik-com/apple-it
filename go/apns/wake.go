// Package apns sends MDM wake notifications over caller-provided HTTP/2 mTLS.
package apns

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"github.com/llvik-com/apple-it/go/internal/service"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"time"
)

type StatusError = service.StatusError
type Message struct {
	DeviceToken string // Hex-encoded APNs token.
	Topic       string
	PushMagic   string
	Expiration  int64 // Unix seconds, zero to discard undeliverable pushes.
}

var deviceToken = regexp.MustCompile("^([a-fA-F0-9]{2})+$")
var topic = regexp.MustCompile("^com[.]apple[.]mgmt[.][A-Za-z0-9][A-Za-z0-9._-]{0,238}$")

// Wake returns the apns-id on success. Use an HTTP/2 transport scoped to the
// organization's push certificate. Never share the transport across tenants.
func Wake(ctx context.Context, m Message, transport http.RoundTripper) (string, error) {

	if transport == nil {
		return "", errors.New("missing APNs transport")
	}
	req, err := NewRequest(ctx, m, "")
	if err != nil {
		return "", err
	}
	client := http.Client{Transport: transport, Timeout: 10 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	resp, err := client.Do(req)
	if err != nil {
		if ctx.Err() != nil {
			return "", ctx.Err()
		}
		return "", errors.New("APNs transport failed")
	}
	defer resp.Body.Close()
	if resp.StatusCode != 200 {
		return "", StatusError(resp.StatusCode)
	}
	return resp.Header.Get("apns-id"), nil
}

const ProviderURL = "https://api.push.apple.com/3/device/"

var uuid = regexp.MustCompile(`(?i)^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$`)

// NewRequest constructs an MDM wake for an organization-specific mTLS HTTP/2 client.
// Set an empty id to let APNs assign one. Disable HTTP redirects.
func NewRequest(ctx context.Context, m Message, id string) (*http.Request, error) {
	if (id != "" && !uuid.MatchString(id)) || !deviceToken.MatchString(m.DeviceToken) || !topic.MatchString(m.Topic) || strings.TrimSpace(m.PushMagic) == "" || m.Expiration < 0 {
		return nil, errors.New("invalid MDM wake or transport")
	}
	data, err := json.Marshal(map[string]string{"mdm": m.PushMagic})
	if err != nil {
		return nil, err
	}
	req, err := http.NewRequestWithContext(ctx, "POST", ProviderURL+m.DeviceToken, bytes.NewReader(data))
	if err != nil {
		return nil, errors.New("invalid push request")
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("apns-push-type", "mdm")
	req.Header.Set("apns-topic", m.Topic)
	req.Header.Set("apns-priority", "10")
	req.Header.Set("apns-expiration", strconv.FormatInt(m.Expiration, 10))

	if id != "" {
		req.Header.Set("apns-id", id)
	}
	return req, nil
}
