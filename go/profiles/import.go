package profiles

import (
	"github.com/llvik-com/apple-it/go/mdm"
	"regexp"
	"strings"
)

var profileIdentifier = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9_-]*(\.[A-Za-z0-9][A-Za-z0-9_-]*)+$`)

func readConfigurationPayloadIdentity(payload map[string]any) (Identity, bool) {
	identifier, _ := payload["PayloadIdentifier"].(string)
	uuid, _ := payload["PayloadUUID"].(string)
	version := payload["PayloadVersion"]
	if len(identifier) > 512 || !profileIdentifier.MatchString(identifier) || !uuidPattern.MatchString(uuid) ||
		(version != uint64(1) && version != int64(1) && version != float64(1)) {
		return Identity{}, false
	}
	return Identity{Identifier: identifier, UUID: strings.ToLower(uuid)}, true
}

func ParseConfigurationProfile(bytes []byte) (Identity, bool) {
	profile, err := mdm.ParsePlist(bytes)
	if err != nil {
		return Identity{}, false
	}
	identity, valid := readConfigurationPayloadIdentity(profile)
	scope, scoped := profile["PayloadScope"]
	_, encrypted := profile["EncryptedPayloadContent"]
	payloads, ok := profile["PayloadContent"].([]any)
	if !valid || profile["PayloadType"] != "Configuration" || encrypted || (scoped && scope != "System") || !ok || len(payloads) == 0 {
		return Identity{}, false
	}
	identifiers := map[string]bool{identity.Identifier: true}
	uuids := map[string]bool{identity.UUID: true}
	for _, value := range payloads {
		payload, _ := value.(map[string]any)
		nested, valid := readConfigurationPayloadIdentity(payload)
		payloadType, _ := payload["PayloadType"].(string)
		if !valid || identifiers[nested.Identifier] || uuids[nested.UUID] || len(payloadType) > 512 || !profileIdentifier.MatchString(payloadType) {
			return Identity{}, false
		}
		switch strings.ToLower(payloadType) {
		case "com.apple.mdm", "com.apple.declarations":
			return Identity{}, false
		}
		identifiers[nested.Identifier], uuids[nested.UUID] = true, true
	}
	return identity, true
}
