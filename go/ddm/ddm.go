// Package ddm builds declarative management responses and decodes status check-ins.
package ddm

import (
	"encoding/json"
	"errors"
	"strings"
	"time"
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
func Tokens(token string, timestamp time.Time) (Dictionary, error) {
	if strings.TrimSpace(token) == "" || timestamp.IsZero() {
		return nil, errors.New("invalid sync tokens")
	}
	return Dictionary{"SyncTokens": Dictionary{"DeclarationsToken": token, "Timestamp": timestamp.UTC().Format(time.RFC3339)}}, nil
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
	out := Items{[]Item{}, []Item{}, []Item{}, []Item{}}
	seen := make(map[string]bool)
	for _, d := range items {
		if !d.valid() || seen[d.Identifier] {
			return DeclarationItems{}, errors.New("invalid or duplicate declaration")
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
			return DeclarationItems{}, errors.New("unknown declaration category")
		}
	}
	return DeclarationItems{token, out}, nil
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
	var r StatusReport
	if len(data) > 8<<20 || json.Unmarshal(data, &r) != nil || r.StatusItems == nil || r.Errors == nil {
		return StatusReport{}, errors.New("invalid status report")
	}
	for _, entry := range r.Errors {
		if entry == nil {
			return StatusReport{}, errors.New("invalid status error")
		}
	}
	return r, nil
}
