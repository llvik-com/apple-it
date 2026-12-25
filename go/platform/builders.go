package platform

import (
	"encoding/json"
	"math"
	"net/url"
	"reflect"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/llvik-com/apple-it/go/ddm"
	"github.com/llvik-com/apple-it/go/mdm"
	"github.com/llvik-com/apple-it/go/profiles"
)

func numeric(v any) (float64, bool) {
	if n, ok := v.(json.Number); ok {
		f, err := n.Float64()
		return f, err == nil
	}
	x := reflect.ValueOf(v)
	switch x.Kind() {
	case reflect.Int, reflect.Int8, reflect.Int16, reflect.Int32, reflect.Int64:
		return float64(x.Int()), true
	case reflect.Uint, reflect.Uint8, reflect.Uint16, reflect.Uint32, reflect.Uint64:
		return float64(x.Uint()), true
	case reflect.Float32, reflect.Float64:
		return x.Float(), true
	}
	return 0, false
}
func array(v any) bool {
	x := reflect.ValueOf(v)
	return (x.Kind() == reflect.Array || x.Kind() == reflect.Slice && !x.IsNil()) && x.Type().Elem().Kind() != reflect.Uint8
}
func matches(v any, f Field) bool {
	switch f.Type {
	case "integer", "real":
		n, ok := numeric(v)
		if !ok || math.IsNaN(n) || math.IsInf(n, 0) || f.Min != nil && n < *f.Min || f.Max != nil && n > *f.Max {
			return false
		}
		if f.Type == "integer" && (math.Trunc(n) != n || math.Abs(n) > 9007199254740991) {
			return false
		}
		return len(f.Values) == 0 || slices.Contains(f.Values, any(n))
	case "string":
		s, ok := v.(string)
		return ok && (len(f.Values) == 0 || slices.Contains(f.Values, any(s)))
	case "boolean":
		_, ok := v.(bool)
		return ok
	case "data":
		b, ok := v.([]byte)
		return ok && b != nil
	case "date":
		_, ok := v.(time.Time)
		return ok
	case "array":
		return array(v)
	case "dictionary":
		x := reflect.ValueOf(v)
		return x.Kind() == reflect.Map && x.Type().Key().Kind() == reflect.String && !x.IsNil()
	case "any":
		return v != nil
	}
	return false
}
func children(t Target, values any, kind Kind) Code {
	x := reflect.ValueOf(values)
	if !array(values) || x.Len() == 0 {
		return InvalidField
	}
	for i := 0; i < x.Len(); i++ {
		value := x.Index(i).Interface()
		var code Code
		if kind == KindQuery {
			name, ok := value.(string)
			if !ok {
				return InvalidField
			}
			code = Check(t, kind, name)
		} else {
			item, ok := value.(map[string]any)
			if !ok {
				return InvalidField
			}
			if kind == KindSetting {
				id, ok := item["Item"].(string)
				if !ok {
					return InvalidField
				}
				code = Validate(t, kind, id, item)
			} else {
				var name string
				switch n := item["Name"].(type) {
				case string:
					name = n
				case ddm.StatusItem:
					name = string(n)
				default:
					return InvalidField
				}
				code = Check(t, kind, name)
			}
		}
		if code != OK {
			return code
		}
	}
	return OK
}

var identityPattern = regexp.MustCompile(`(?i)^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$`)
var topicPattern = regexp.MustCompile(`^com\.apple\.mgmt\.[^\s]+$`)

func secureProfile(value any) bool {
	raw, _ := value.(string)
	if strings.ContainsAny(raw, " \t\r\n\\#") {
		return false
	}
	u, err := url.Parse(raw)
	if err != nil || u.Scheme != "https" || u.Hostname() == "" || u.User != nil {
		return false
	}
	if port := u.Port(); port != "" {
		if _, err := strconv.ParseUint(port, 10, 16); err != nil {
			return false
		}
	}
	return true
}
func validateMDM(t Target, v map[string]any) Code {
	if mask, ok := v["AccessRights"]; ok {
		n, _ := numeric(mask)
		if !ValidAccessRights(int(n)) {
			return AccessRights
		}
	}
	if _, ok := v["CheckInURL"]; !secureProfile(v["ServerURL"]) || ok && !secureProfile(v["CheckInURL"]) {
		return InvalidField
	}
	topic, _ := v["Topic"].(string)
	uuid, _ := v["IdentityCertificateUUID"].(string)
	if !identityPattern.MatchString(uuid) || !topicPattern.MatchString(topic) {
		return InvalidField
	}
	account, _ := v["AssignedManagedAppleID"].(string)
	if (t.Enrollment == AccountUser || t.Enrollment == AccountDevice) && strings.TrimSpace(account) == "" {
		return RequiredField
	}
	caps := map[string]bool{}
	if raw, ok := v["ServerCapabilities"]; ok {
		items := reflect.ValueOf(raw)
		for i := 0; i < items.Len(); i++ {
			name, _ := items.Index(i).Interface().(string)
			if caps[name] || name != "com.apple.mdm.per-user-connections" && name != "com.apple.mdm.token" && name != "com.apple.mdm.bootstraptoken" {
				return InvalidField
			}
			caps[name] = true
		}
	}
	if (t.Platform == MacOS || t.SharedIPad) && !caps["com.apple.mdm.per-user-connections"] {
		return RequiredField
	}
	if caps["com.apple.mdm.bootstraptoken"] {
		min := map[OS]string{MacOS: "11", IOS: "26", IPadOS: "26", VisionOS: "26"}[t.Platform]
		if min == "" {
			return Unsupported
		}
		if before(t.Version, min) {
			return InvalidVersion
		}
	}
	return OK
}

// Validate checks a dictionary inside its envelope. It also checks each Settings
// item, DeviceInformation query, and DDM status subscription.
func Validate(t Target, kind Kind, id string, values map[string]any) Code {
	if code := Check(t, kind, id); code != OK {
		return code
	}
	spec := data().Catalog[kind][id]
	names := make([]string, 0, len(values))
	for k := range values {
		names = append(names, k)
	}
	slices.Sort(names)
	for _, name := range names {
		field, ok := spec.Fields[name]
		if !ok {
			field, ok = spec.Fields["ANY"]
		}
		if !ok || name == "PayloadType" || name == "PayloadIdentifier" || name == "PayloadVersion" || name == "PayloadUUID" {
			return UnknownField
		}
		if code := applies(t, spec.resolve(t.Platform, &field)); code != OK {
			return code
		}
		if !matches(values[name], field.Field) {
			return InvalidField
		}
	}
	for name, field := range spec.Fields {
		if _, ok := values[name]; field.Required && name != "ANY" && !ok && applies(t, spec.resolve(t.Platform, &field)) == OK {
			return RequiredField
		}
	}
	switch kind {
	case KindCommand:
		switch id {
		case "DeviceInformation":
			return children(t, values["Queries"], KindQuery)
		case "Settings":
			return children(t, values["Settings"], KindSetting)
		case "EnableLostMode":
			message, _ := values["Message"].(string)
			phone, _ := values["PhoneNumber"].(string)
			if strings.TrimSpace(message) == "" && strings.TrimSpace(phone) == "" {
				return RequiredField
			}
		}
	case KindDeclaration:
		switch id {
		case "com.apple.configuration.management.status-subscriptions":
			return children(t, values["StatusItems"], KindStatus)
		case "com.apple.configuration.watch.enrollment":
			if !secureProfile(values["EnrollmentProfileURL"]) {
				return InvalidField
			}
		}
	case KindPayload:
		if id == "com.apple.mdm" {
			return validateMDM(t, values)
		}

	}
	return OK
}

// Command validates the target and command fields before creating an MDM command.
func Command(t Target, uuid string, typ mdm.CommandType, values mdm.Dictionary) (mdm.Dictionary, error) {
	if c := Validate(t, KindCommand, string(typ), values); c != OK {
		return nil, c
	}
	return mdm.Command(uuid, typ, values)
}

// Payload validates profile settings before adding the standard metadata.
func Payload(t Target, typ profiles.PayloadType, id profiles.Identity, settings profiles.Dictionary) (profiles.Dictionary, error) {
	if c := Validate(t, KindPayload, string(typ), settings); c != OK {
		return nil, c
	}
	return profiles.Payload(typ, id, settings)
}

// Declaration validates a declaration body and target before creating the declaration.
func Declaration(t Target, typ ddm.DeclarationType, id, token string, values ddm.Dictionary) (ddm.Declaration, error) {
	if c := Validate(t, KindDeclaration, string(typ), values); c != OK {
		return ddm.Declaration{}, c
	}
	return ddm.New(typ, id, token, values)
}
