package platform

import (
	"encoding/json"
	"errors"
	"os"
	"testing"

	"github.com/llvik-com/apple-it/go/ddm"
	"github.com/llvik-com/apple-it/go/mdm"
	"github.com/llvik-com/apple-it/go/profiles"
)

type examples struct {
	Identify [][]json.RawMessage
	Targets  map[string]map[string]any
	Checks   [][]json.RawMessage
}

func decode(t *testing.T, input []byte, to any) {
	t.Helper()
	if err := json.Unmarshal(input, to); err != nil {
		t.Fatal(err)
	}
}
func fixture(t *testing.T) examples {
	b, err := os.ReadFile("../testdata/platform-cases.json")
	if err != nil {
		t.Fatal(err)
	}
	var out examples
	decode(t, b, &out)
	return out
}
func target(t *testing.T, v map[string]any) Target {
	b, err := json.Marshal(v)
	if err != nil {
		t.Fatal(err)
	}
	var out Target
	decode(t, b, &out)
	return out
}
func TestSharedCases(t *testing.T) {
	f := fixture(t)
	for _, row := range f.Identify {
		var hints []string
		var expected OS
		decode(t, row[0], &hints)
		decode(t, row[1], &expected)
		if got := Identify(hints...); got != expected {
			t.Errorf("Identify(%v): %q want %q", hints, got, expected)
		}
	}
	for _, row := range f.Checks {
		var name, id string
		var patch, fields map[string]any
		var kind Kind
		var expected Code
		for i, to := range []any{&name, &patch, &kind, &id, &fields, &expected} {
			decode(t, row[i], to)
		}
		for k, v := range f.Targets[name] {
			if _, ok := patch[k]; !ok {
				patch[k] = v
			}
		}
		if got := Validate(target(t, patch), kind, id, fields); got != expected {
			t.Errorf("%s %s %v: %s want %s", name, id, fields, got, expected)
		}
	}
}
func TestBuilders(t *testing.T) {
	f := fixture(t)
	for _, name := range []string{"phone", "pad", "mac", "tv", "watch", "vision"} {
		t.Run(name, func(t *testing.T) {
			dev := target(t, f.Targets[name])
			cmd, err := Command(dev, "inventory", mdm.CommandDeviceInformation, mdm.Dictionary{"Queries": []string{"OSVersion", "SerialNumber"}})
			if err != nil || cmd["CommandUUID"] != "inventory" {
				t.Fatal(cmd, err)
			}
			if code := Check(dev, KindCheckIn, "Authenticate"); code != OK {
				t.Fatal(code)
			}
			id := profiles.Identity{Identifier: "org.example.profile", UUID: "79f00115-c20d-421a-ba68-20fe457bdce1"}
			if _, err = Payload(dev, profiles.PayloadSecurityRoot, id, profiles.Dictionary{"PayloadContent": []byte{1}}); err != nil {
				t.Fatal(err)
			}
			sub := ddm.DeclarationConfigurationManagementStatusSubscriptions
			if _, err = Declaration(dev, sub, "os", "s1", ddm.Dictionary{"StatusItems": []ddm.Dictionary{{"Name": "device.operating-system.version"}}}); err != nil {
				t.Fatal(err)
			}
			if _, err = Command(dev, "inventory", mdm.CommandDeviceInformation, mdm.Dictionary{"Queries": []string{"unknown"}}); !errors.Is(err, Unsupported) {
				t.Fatal(err)
			}
			if _, err = Payload(dev, profiles.PayloadSecurityRoot, id, profiles.Dictionary{"PayloadContent": "wrong"}); !errors.Is(err, InvalidField) {
				t.Fatal(err)
			}
			if _, err = Declaration(dev, sub, "os", "s1", ddm.Dictionary{"StatusItems": []ddm.Dictionary{{"Name": "unknown"}}}); !errors.Is(err, Unsupported) {
				t.Fatal(err)
			}
			if _, err = IOSPayloadSecurityRoot.Build(dev, id, profiles.Dictionary{"PayloadContent": []byte{1}}); (err == nil) != (dev.Platform == IOS) {
				t.Fatal("typed payload", err)
			}
		})
	}
}
func TestCatalog(t *testing.T) {
	for _, m := range []int{0, 2, 128, 8192, -1} {
		if ValidAccessRights(m) {
			t.Error(m)
		}
	}
	for _, m := range []int{1, 3, 192, 8191} {
		if !ValidAccessRights(m) {
			t.Error(m)
		}
	}
	r, ok := Lookup(MacOS, KindCommand, "ScheduleOSUpdate")
	if !ok || r.Deprecated != "26.0" || r.Removed != "27.0" {
		t.Fatal(r)
	}
	r.Channels[0] = User
	r, _ = Lookup(MacOS, KindCommand, "ScheduleOSUpdate")
	if r.Channels[0] != Device {
		t.Fatal("shared rule mutated")
	}
	for os := range data().Enrollment {
		for kind, entries := range data().Catalog {
			for id, s := range entries {
				if _, ok := Lookup(os, kind, id); ok != (s.Platforms[os] != 0) {
					t.Fatal(os, id)
				}
			}
		}
	}
}
