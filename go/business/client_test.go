package business

import (
	"context"
	"errors"
	"io"
	"net/http"
	"net/url"
	"strings"
	"testing"
)

type roundTrip func(*http.Request) (*http.Response, error)

func (fn roundTrip) RoundTrip(r *http.Request) (*http.Response, error) { return fn(r) }

func TestCatalog(t *testing.T) {
	if len(endpoints) != 67 {
		t.Fatalf("review changed catalog size %d", len(endpoints))
	}
	for op, endpoint := range endpoints {
		t.Run(string(op), func(t *testing.T) {
			p := Params{Query: url.Values{"cursor": {"next+/="}}}
			if strings.Contains(endpoint.path, "{id}") {
				p.ID = "test-1"
			}
			if endpoint.body {
				p.Body = map[string]string{"data": "test"}
			}
			client := Client{Token: "test", Transport: roundTrip(func(r *http.Request) (*http.Response, error) {
				if r.Method != endpoint.method || r.URL.Scheme != "https" || r.URL.Host != "api-business.apple.com" || r.URL.Path != strings.Replace(endpoint.path, "{id}", p.ID, 1) || r.URL.Query().Get("cursor") != "next+/=" {
					t.Fatalf("invalid request %s %s", r.Method, r.URL)
				}
				if r.Header.Get("Authorization") != "Bearer test" || endpoint.body != (r.Body != nil) {
					t.Fatal("incorrect request headers or body")
				}
				return &http.Response{StatusCode: 200, Header: http.Header{"Content-Type": {"application/json; charset=utf-8"}}, Body: io.NopCloser(strings.NewReader("{\"data\":[]}"))}, nil
			})}
			var response map[string]any
			if err := client.Request(context.Background(), op, p, &response); err != nil || response["data"] == nil {
				t.Fatalf("unexpected response %v, %v", response, err)
			}
		})
	}
}

func TestRejectUntrustedRoutes(t *testing.T) {
	calls := 0
	client := Client{Token: "test", Transport: roundTrip(func(r *http.Request) (*http.Response, error) {
		calls++
		if r.URL.Host != "api-business.apple.com" {
			t.Fatal("followed redirect")
		}
		return &http.Response{StatusCode: 307, Header: http.Header{"Location": {"https://example.invalid/"}}, Body: http.NoBody}, nil
	})}
	for _, test := range []struct {
		op     Operation
		params Params
	}{
		{GetDevice, Params{ID: "../users"}}, {GetDevice, Params{}}, {ListDevices, Params{ID: "test"}}, {CreateActivity, Params{}}, {"https://example.invalid", Params{}},
	} {
		if client.Request(context.Background(), test.op, test.params, nil) == nil {
			t.Fatal("accepted invalid request")
		}
	}
	if err := client.Request(context.Background(), ListDevices, Params{}, nil); !errors.Is(err, StatusError(307)) || calls != 1 {
		t.Fatalf("unexpected redirect handling %v, %d requests", err, calls)
	}
}
