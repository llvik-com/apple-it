// Package ddm builds declarative management responses and decodes status check-ins.
package ddm

import (
	"bytes"
	"encoding/json"
	"errors"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"
)

type Dictionary = map[string]any
type Declaration struct {
	Type                    DeclarationType
	Identifier, ServerToken string
	Payload                 Dictionary
}

func (d Declaration) valid() bool {
	return d.Type.Valid() && strings.TrimSpace(d.Identifier) != "" && !strings.Contains(d.Identifier, "/") && strings.TrimSpace(d.ServerToken) != "" && d.Payload != nil
}
func New(t DeclarationType, id, serverToken string, payload Dictionary) (Declaration, error) {
	d := Declaration{t, id, serverToken, payload}
	if !d.valid() {
		return Declaration{}, errors.New("invalid declaration")
	}
	return d, nil
}
func StatusSubscription(id, serverToken string, names []StatusItem) (Declaration, error) {
	if len(names) == 0 {
		return Declaration{}, errors.New("empty status items")
	}
	items := make([]Dictionary, len(names))
	for i, n := range names {
		if !n.Valid() {
			return Declaration{}, errors.New("invalid status item")
		}
		items[i] = Dictionary{"Name": n}
	}
	return New(DeclarationConfigurationManagementStatusSubscriptions, id, serverToken, Dictionary{"StatusItems": items})
}
func Activation(id, serverToken string, configurations []string) (Declaration, error) {
	if len(configurations) == 0 {
		return Declaration{}, errors.New("missing configuration references")
	}
	for _, v := range configurations {
		if strings.TrimSpace(v) == "" {
			return Declaration{}, errors.New("empty configuration reference")
		}
	}
	return New(DeclarationActivationSimple, id, serverToken, Dictionary{"StandardConfigurations": configurations})
}

type SyncTokens struct{ DeclarationsToken, Timestamp string }
type TokenResponse struct{ SyncTokens SyncTokens }

// NewTokenResponse uses ordered fields so repeated responses serialize identically.
func NewTokenResponse(token string, timestamp time.Time) (TokenResponse, error) {
	if strings.TrimSpace(token) == "" || timestamp.IsZero() {
		return TokenResponse{}, errors.New("invalid sync tokens")
	}
	return TokenResponse{SyncTokens{token, timestamp.UTC().Format(time.RFC3339)}}, nil
}

// Tokens returns the dictionary representation for callers using the original API.
func Tokens(token string, timestamp time.Time) (Dictionary, error) {
	response, err := NewTokenResponse(token, timestamp)
	if err != nil {
		return nil, err
	}
	return Dictionary{"SyncTokens": Dictionary{"DeclarationsToken": response.SyncTokens.DeclarationsToken, "Timestamp": response.SyncTokens.Timestamp}}, nil
}

type Item struct{ Identifier, ServerToken string }
type Items struct{ Activations, Assets, Configurations, Management []Item }
type DeclarationItems struct {
	DeclarationsToken string
	Declarations      Items
}

func Manifest(token string, items []Declaration) (DeclarationItems, error) {
	if strings.TrimSpace(token) == "" {
		return DeclarationItems{}, errors.New("missing declarations token")
	}
	documents := make([]Document, len(items))
	for i, d := range items {
		if !d.valid() {
			return DeclarationItems{}, errors.New("invalid declaration")
		}
		documents[i] = Document{string(d.Type), d.Identifier, d.Payload, d.ServerToken}
	}
	out, err := Descriptors(documents)
	return DeclarationItems{token, out}, err
}

// Document preserves typed payloads and field order for deterministic serialization.
type Document struct {
	Type, Identifier string
	Payload          any
	ServerToken      string
}

func (d Document) valid() bool {
	return DeclarationType(d.Type).Valid() && strings.TrimSpace(d.Identifier) != "" && !strings.Contains(d.Identifier, "/") && strings.TrimSpace(d.ServerToken) != "" && d.Payload != nil
}

var endpointPattern = regexp.MustCompile(`^declaration/(activation|asset|configuration|management)/[a-zA-Z0-9][a-zA-Z0-9._-]{0,254}$`)

func IsDeclarationEndpoint(endpoint string) bool { return endpointPattern.MatchString(endpoint) }
func Find(endpoint string, items []Document) (Document, bool) {
	for _, d := range items {
		if d.valid() && endpoint == "declaration/"+strings.Split(d.Type, ".")[2]+"/"+d.Identifier {
			return d, true
		}
	}
	return Document{}, false
}
func Descriptors(items []Document) (Items, error) {
	out := Items{[]Item{}, []Item{}, []Item{}, []Item{}}
	seen := make(map[string]bool)
	for _, d := range items {
		if !d.valid() || seen[d.Identifier] {
			return Items{}, errors.New("invalid or duplicate declaration")
		}
		seen[d.Identifier] = true
		item := Item{d.Identifier, d.ServerToken}
		switch strings.Split(string(d.Type), ".")[2] {
		case "activation":
			out.Activations = append(out.Activations, item)
		case "configuration":
			out.Configurations = append(out.Configurations, item)
		case "asset":
			out.Assets = append(out.Assets, item)
		case "management":
			out.Management = append(out.Management, item)
		default:
			return Items{}, errors.New("unknown declaration category")
		}
	}
	return out, nil
}

// Lookup uses the full endpoint and only the declarations authorized for this device.
func Lookup(endpoint string, items []Declaration) (Declaration, bool) {
	for _, d := range items {
		if d.valid() && endpoint == "declaration/"+strings.Split(string(d.Type), ".")[2]+"/"+d.Identifier {
			return d, true
		}
	}
	return Declaration{}, false
}

type StatusReport struct {
	StatusItems Dictionary
	Errors      []Dictionary
}

// DecodeStatus accepts the decoded bytes of the status check-in's Data field.
func DecodeStatus(data []byte) (StatusReport, error) {
	r, _, err := ParseStatus(data)
	return r, err
}

// ParseStatus also returns the FullReport flag. The caller applies replacement policy.
func ParseStatus(data []byte) (StatusReport, bool, error) {
	var raw map[string]json.RawMessage
	var r StatusReport
	var full bool
	if len(data) > 8<<20 || !utf8.Valid(data) || json.Unmarshal(bytes.TrimPrefix(data, []byte{0xef, 0xbb, 0xbf}), &raw) != nil ||
		json.Unmarshal(raw["StatusItems"], &r.StatusItems) != nil || json.Unmarshal(raw["Errors"], &r.Errors) != nil || r.StatusItems == nil || r.Errors == nil {
		return StatusReport{}, false, errors.New("invalid status report")
	}
	for _, entry := range r.Errors {
		if entry == nil {
			return StatusReport{}, false, errors.New("invalid status error")
		}
	}
	if flag, ok := raw["FullReport"]; ok && (string(flag) == "null" || json.Unmarshal(flag, &full) != nil) {
		return StatusReport{}, false, errors.New("invalid FullReport")
	}
	return r, full, nil
}
