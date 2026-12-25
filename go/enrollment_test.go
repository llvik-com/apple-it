package appleit_test

import (
	"context"
	"encoding/json"
	"github.com/llvik-com/apple-it/go/ade"
	"github.com/llvik-com/apple-it/go/apns"
	"github.com/llvik-com/apple-it/go/ddm"
	"github.com/llvik-com/apple-it/go/mdm"
	"github.com/llvik-com/apple-it/go/profiles"
	"io"
	"net/http"
	"reflect"
	"strings"
	"testing"
	"time"
)

func TestADERefresh(t *testing.T) {
	token, _, err := ade.ParseToken([]byte(`{"access_token":"access","consumer_key":"key","access_secret":"secret&","consumer_secret":"secret!*"}`), time.Now())
	if err != nil {
		t.Fatal(err)
	}
	sessions, guards := 0, 0
	var used []string
	conn := ade.NewConnection(token, transport(func(r *http.Request) (*http.Response, error) {
		if r.URL.Path == "/session" {
			sessions++
			if !strings.HasPrefix(r.Header.Get("Authorization"), "OAuth ") || r.Header.Get("X-ADM-Auth-Session") != "" {
				t.Fatal("missing signature")
			}
			if sessions == 1 {
				return response(`{"auth_session_token":"s1"}`), nil
			}
			return response(`{"auth_session_token":"s2"}`), nil
		}
		if r.URL.Path != "/server/devices" || r.Header.Get("Authorization") != "" {
			t.Fatal("unexpected request")
		}
		used = append(used, r.Header.Get("X-ADM-Auth-Session"))
		if len(used) == 1 {
			return &http.Response{StatusCode: 401, Body: http.NoBody}, nil
		}
		res := response(`{"devices":[]}`)
		res.Header.Set("X-ADM-Auth-Session", "rotated")
		return res, nil
	}), "")
	for range 2 {
		if _, err := conn.Do(context.Background(), ade.FetchDevices, map[string]int{"limit": 1}, func() error { guards++; return nil }); err != nil {
			t.Fatal(err)
		}
	}
	if !reflect.DeepEqual(used, []string{"s1", "s2", "rotated"}) || guards != 5 {
		t.Fatal(used, guards)
	}
	if _, err := conn.Do(context.Background(), ade.DisownDevices, map[string]any{}, nil); err == nil {
		t.Fatal("unexpected operation")
	}
}
func TestProviderResponse(t *testing.T) {
	const id = "0B265591-9A5D-42A5-88E1-0C96C48FC1CB"
	msg := apns.Message{DeviceToken: "aa", Topic: "com.apple.mgmt.External.example", PushMagic: "wake"}
	r, err := apns.NewRequest(context.Background(), msg, id)
	if err != nil || r.Header.Get("apns-id") != id {
		t.Fatal(err)
	}
	msg.Topic = "test-topic"
	if _, err := apns.NewRequest(context.Background(), msg, id); err == nil {
		t.Fatal("invalid topic")
	}
	resp := &http.Response{StatusCode: 410, Body: io.NopCloser(strings.NewReader(`{"timestamp":123}`))}
	got := apns.Classify(resp, 1, time.Now())
	if !got.Invalidate || got.InvalidatedAtMs == nil || *got.InvalidatedAtMs != 123 {
		t.Fatal(got)
	}
}
func TestPlistAndStatus(t *testing.T) {
	cmd, err := mdm.EncodeCommand("device", mdm.Dictionary{"RequestType": "InstallProfile", "Payload": []byte{1, 2, 3}})
	if err != nil {
		t.Fatal(err)
	}
	if data, err := mdm.ParsePlist(cmd); err != nil || data["CommandUUID"] != "device" {
		t.Fatal(err)
	}
	if _, err := mdm.ParsePlist([]byte("<plist><dict><key>a</key><true/><key>a</key><false/></dict></plist>")); err == nil {
		t.Fatal("duplicate keys")
	}
	id := profiles.Identity{Identifier: "org.example.profile", UUID: "3713E48A-DB4F-4AC9-A68C-C74F27424570"}
	child := profiles.Identity{Identifier: "org.example.wifi", UUID: "0B265591-9A5D-42A5-88E1-0C96C48FC1CB"}
	wifi, err := profiles.Payload(profiles.PayloadWifiManaged, child, profiles.Dictionary{"SSID_STR": "test"})
	if err != nil {
		t.Fatal(err)
	}
	profile, err := profiles.Profile(id, []profiles.Dictionary{wifi}, nil)
	if err != nil {
		t.Fatal(err)
	}
	data, err := profiles.Encode(profile)
	if err != nil {
		t.Fatal(err)
	}
	if identity, valid := profiles.ParseConfigurationProfile(data); !valid || identity.Identifier != id.Identifier {
		t.Fatal("invalid identity")
	}
	if _, _, err := ddm.ParseStatus([]byte(`{"StatusItems":{},"Errors":[],"FullReport":"bad"}`)); err == nil {
		t.Fatal("invalid status")
	}
	doc := ddm.SoftwareUpdateBody("os", "15", "build", "2027-01-01T00:00:00").WithToken("token")
	if found, ok := ddm.Find("declaration/configuration/os", []ddm.Document{doc}); !ok || found.ServerToken != "token" {
		t.Fatal("lookup")
	}
}

func TestOrderedSyncTokens(t *testing.T) {
	r, err := ddm.NewTokenResponse("current", time.Unix(0, 0))
	if err != nil {
		t.Fatal(err)
	}
	b, err := json.Marshal(r)
	if err != nil || string(b) != `{"SyncTokens":{"DeclarationsToken":"current","Timestamp":"1970-01-01T00:00:00Z"}}` {
		t.Fatalf("unexpected sync tokens %s", b)
	}
}
