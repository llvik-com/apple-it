// Package profiles builds unsigned configuration profile dictionaries for a plist encoder.
package profiles

import (
	"errors"
	"maps"
	"regexp"
	"strings"
)

type Dictionary = map[string]any
type Identity struct{ Identifier, UUID string }

var uuidPattern = regexp.MustCompile("(?i)^[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}$")

func (id Identity) valid() bool {
	return strings.TrimSpace(id.Identifier) != "" && uuidPattern.MatchString(id.UUID)
}
func build(t string, id Identity, settings Dictionary) Dictionary {
	p := make(Dictionary)
	maps.Copy(p, settings)
	p["PayloadIdentifier"] = id.Identifier
	p["PayloadUUID"] = id.UUID
	p["PayloadVersion"] = 1
	p["PayloadType"] = t
	return p
}
func Payload(t PayloadType, id Identity, settings Dictionary) (Dictionary, error) {
	if !t.Valid() || !id.valid() {
		return nil, errors.New("invalid payload")
	}
	return build(string(t), id, settings), nil
}
func Profile(id Identity, content []Dictionary, settings Dictionary) (Dictionary, error) {
	if _, encrypted := settings["EncryptedPayloadContent"]; encrypted || !id.valid() || len(content) == 0 {
		return nil, errors.New("invalid profile")
	}
	ids := map[string]bool{id.Identifier: true}
	uuids := map[string]bool{strings.ToLower(id.UUID): true}
	for _, p := range content {
		t, _ := p["PayloadType"].(string)
		identifier, _ := p["PayloadIdentifier"].(string)
		uuid, _ := p["PayloadUUID"].(string)
		uuid = strings.ToLower(uuid)
		if !PayloadType(t).Valid() || !(Identity{identifier, uuid}).valid() || ids[identifier] || uuids[uuid] {
			return nil, errors.New("invalid or duplicate payload")
		}
		ids[identifier] = true
		uuids[uuid] = true
	}
	profile := build("Configuration", id, settings)
	profile["PayloadContent"] = content
	return profile, nil
}
