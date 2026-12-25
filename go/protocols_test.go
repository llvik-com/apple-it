package appleit_test

import (
	"context"
	"encoding/json"
	"errors"
	"github.com/llvik-com/apple-it/go/ade"
	"github.com/llvik-com/apple-it/go/apns"
	"github.com/llvik-com/apple-it/go/ddm"
	"github.com/llvik-com/apple-it/go/mdm"
	"github.com/llvik-com/apple-it/go/profiles"
	"github.com/llvik-com/apple-it/go/vpp"
	"io"
	"net/http"
	"os"
	"reflect"
	"strings"
	"testing"
)

type transport func(*http.Request) (*http.Response, error)

func (t transport) RoundTrip(r *http.Request) (*http.Response, error) { return t(r) }
func response(data string) *http.Response {
	return &http.Response{StatusCode: 200, Header: http.Header{"Content-Type": {"application/json"}}, Body: io.NopCloser(strings.NewReader(data))}
}
func match(t *testing.T, key string, value any) {
	t.Helper()
	b, err := os.ReadFile("testdata/examples.json")
	if err != nil {
		t.Fatal(err)
	}
	var examples map[string]any
	if err = json.Unmarshal(b, &examples); err != nil {
		t.Fatal(err)
	}
	got, err := json.Marshal(value)
	if err != nil {
		t.Fatal(err)
	}
	var decoded any
	if err = json.Unmarshal(got, &decoded); err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(decoded, examples[key]) {
		t.Fatalf("unexpected %s %s", key, got)
	}
}
func TestSession(t *testing.T) {
	ctx := context.Background()
	token, err := ade.Session(ctx, "OAuth signed", transport(func(r *http.Request) (*http.Response, error) {
		if r.URL.String() != "https://mdmenrollment.apple.com/session" || r.Header.Get("Authorization") != "OAuth signed" {
			t.Fatal("session request")
		}
		return response(`{"auth_session_token":"session"}`), nil
	}))
	if err != nil || token != "session" {
		t.Fatal("session exchange failed", err)
	}
	calls := 0
	client := ade.Client{SessionToken: token, Transport: transport(func(r *http.Request) (*http.Response, error) {
		calls++
		if r.Header.Get("X-ADM-Auth-Session") != token || r.Header.Get("Authorization") != "" || r.URL.Path != "/account" {
			t.Fatal("session credential")
		}
		return &http.Response{StatusCode: 307, Header: http.Header{"Location": {"https://example.invalid/"}}, Body: http.NoBody}, nil
	})}
	if err = client.Request(ctx, ade.GetAccount, ade.Params{}, nil); !errors.Is(err, ade.StatusError(307)) || calls != 1 {
		t.Fatal("unexpected redirect", err)
	}
	if client.Request(ctx, ade.AssignProfile, ade.Params{}, nil) == nil {
		t.Fatal("accepted missing body")
	}
	if client.Request(ctx, "bad", ade.Params{}, nil) == nil {
		t.Fatal("accepted unknown operation")
	}
	v := vpp.Client{SToken: "content", Transport: transport(func(r *http.Request) (*http.Response, error) {
		if r.Header.Get("Authorization") != "Bearer content" || r.Header.Get("X-ADM-Auth-Session") != "" || r.URL.String() != "https://vpp.itunes.apple.com/mdm/v2/assets" {
			t.Fatal("content credential")
		}
		return response(`{"assets":[]}`), nil
	})}
	var dst map[string]any
	if err = v.Request(ctx, vpp.GetAssets, vpp.Params{}, &dst); err != nil || dst["assets"] == nil {
		t.Fatal(err)
	}
}
func TestWake(t *testing.T) {
	m := apns.Message{DeviceToken: "aabb", PushMagic: "wake", Topic: "com.apple.mgmt.External.example"}
	tr := transport(func(r *http.Request) (*http.Response, error) {
		if r.URL.String() != "https://api.push.apple.com/3/device/aabb" || r.Header.Get("apns-push-type") != "mdm" || r.Header.Get("apns-topic") != m.Topic {
			t.Fatal("wrong wake headers")
		}
		b, err := io.ReadAll(r.Body)
		if err != nil {
			t.Fatal(err)
		}
		match(t, "wake", json.RawMessage(b))
		resp := response("")
		resp.Header.Set("apns-id", "ok")
		return resp, nil
	})
	if id, err := apns.Wake(context.Background(), m, tr); err != nil || id != "ok" {
		t.Fatal(err)
	}
	m.DeviceToken = "../bad"
	if _, err := apns.Wake(context.Background(), m, tr); err == nil {
		t.Fatal("accepted invalid token")
	}
}
func TestDeviceChannel(t *testing.T) {
	msg, err := mdm.Command("inventory-1", mdm.CommandDeviceInformation, mdm.Dictionary{"Queries": []string{"SerialNumber", "OSVersion"}})
	if err != nil {
		t.Fatal(err)
	}
	match(t, "command", msg)
	if _, err := mdm.Command("other", mdm.CommandDeviceInformation, mdm.Dictionary{"RequestType": "EraseDevice"}); err == nil {
		t.Fatal("overrode request type")
	}
	if typ, err := mdm.CheckIn(mdm.Dictionary{"MessageType": "TokenUpdate"}); err != nil || typ != mdm.CheckInTokenUpdate {
		t.Fatal("unexpected check-in")
	}
	if _, err := mdm.Result(mdm.Dictionary{"CommandUUID": "wrong", "Status": "Acknowledged"}, "expected"); err == nil {
		t.Fatal("receipt mismatch")
	}
	id := profiles.Identity{Identifier: "example.profile", UUID: "3713E48A-DB4F-4AC9-A68C-C74F27424570"}
	wifi, err := profiles.Payload(profiles.PayloadWifiManaged, profiles.Identity{Identifier: "example.profile.wifi", UUID: "0B265591-9A5D-42A5-88E1-0C96C48FC1CB"}, profiles.Dictionary{"SSID_STR": "Lab"})
	if err != nil {
		t.Fatal(err)
	}
	if _, err = profiles.Profile(id, []profiles.Dictionary{wifi}, nil); err != nil {
		t.Fatal(err)
	}
	if _, err = profiles.Profile(id, []profiles.Dictionary{wifi, wifi}, nil); err == nil {
		t.Fatal("duplicate profile payload")
	}
}
func TestDeclarations(t *testing.T) {
	sub, err := ddm.StatusSubscription("os", "s1", []ddm.StatusItem{ddm.StatusItemDeviceOperatingSystemVersion})
	if err != nil {
		t.Fatal(err)
	}
	act, err := ddm.Activation("activate", "a1", []string{"os"})
	if err != nil {
		t.Fatal(err)
	}
	items := []ddm.Declaration{sub, act}
	manifest, err := ddm.Manifest("revision", items)
	if err != nil {
		t.Fatal(err)
	}
	match(t, "manifest", manifest)
	if _, err := ddm.Manifest("revision", append(items, sub)); err == nil {
		t.Fatal("duplicate declaration")
	}
	if _, ok := ddm.Lookup("declaration/configuration/os", items); !ok {
		t.Fatal("missing declaration")
	}
	if _, ok := ddm.Lookup("declaration/asset/os", items); ok {
		t.Fatal("wrong declaration type")
	}
	if _, err := ddm.DecodeStatus([]byte(`{"StatusItems":{},"Errors":[]}`)); err != nil {
		t.Fatal(err)
	}
	if _, err := ddm.DecodeStatus([]byte(`{}`)); err == nil {
		t.Fatal("missing status items")
	}
}
