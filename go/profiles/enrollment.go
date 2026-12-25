package profiles

import (
	"errors"
	"howett.net/plist"
	"net/url"
)

func https(s string) bool {
	u, err := url.Parse(s)
	return err == nil && u.Scheme == "https" && u.Host != "" && u.User == nil
}

type MDMOptions struct {
	Name, IdentityUUID, CheckInURL, ServerURL, Topic string
	AccessRights                                     int
	Capabilities                                     []string
}

// MDM builds a signed-message, production device-channel payload.
func MDM(id Identity, opt MDMOptions) (Dictionary, error) {
	if !uuidPattern.MatchString(opt.IdentityUUID) || !https(opt.ServerURL) || !https(opt.CheckInURL) || opt.Topic == "" || opt.AccessRights < 0 {
		return nil, errors.New("invalid MDM options")
	}
	if opt.Capabilities == nil {
		opt.Capabilities = []string{"com.apple.mdm.per-user-connections", "com.apple.mdm.bootstraptoken"}
	}
	return Payload(PayloadMdm, id, Dictionary{
		"PayloadDisplayName": opt.Name, "IdentityCertificateUUID": opt.IdentityUUID, "CheckInURL": opt.CheckInURL, "ServerURL": opt.ServerURL,
		"Topic": opt.Topic, "AccessRights": opt.AccessRights, "SignMessage": true, "CheckOutWhenRemoved": true, "UseDevelopmentAPNS": false, "ServerCapabilities": opt.Capabilities})
}

type ACMEOptions struct{ Name, DirectoryURL, ClientIdentifier, CommonName string }

// ACME requests a hardware-bound, attested P-384 device identity.
func ACME(id Identity, opt ACMEOptions) (Dictionary, error) {
	if !https(opt.DirectoryURL) || opt.ClientIdentifier == "" {
		return nil, errors.New("invalid ACME options")
	}
	return Payload("com.apple.security.acme", id, Dictionary{
		"PayloadDisplayName": opt.Name, "DirectoryURL": opt.DirectoryURL, "ClientIdentifier": opt.ClientIdentifier, "KeyType": "ECSECPrimeRandom", "KeySize": 384,
		"HardwareBound": true, "Attest": true, "KeyIsExtractable": false, "AllowAllAppsAccess": false, "Subject": [][][]string{{{"CN", opt.CommonName}}}, "UsageFlags": 1, "ExtendedKeyUsage": []string{"1.3.6.1.5.5.7.3.2"}})
}

type SCEPOptions struct{ Name, URL, Challenge, CommonName string }

func SCEP(id Identity, opt SCEPOptions) (Dictionary, error) {
	if !https(opt.URL) || opt.Challenge == "" {
		return nil, errors.New("invalid SCEP options")
	}
	return Payload("com.apple.security.scep", id, Dictionary{"PayloadDisplayName": opt.Name, "PayloadContent": Dictionary{"URL": opt.URL, "Challenge": opt.Challenge, "Subject": [][][]string{{{"CN", opt.CommonName}}}, "Key Type": "RSA", "Keysize": 2048, "Key Usage": 5, "KeyIsExtractable": false, "AllowAllAppsAccess": false}})
}
func EncryptedProfile(id Identity, content []byte, settings Dictionary) (Dictionary, error) {
	if _, plain := settings["PayloadContent"]; plain || len(content) == 0 || !id.valid() {
		return nil, errors.New("invalid encrypted profile")
	}
	d := build("Configuration", id, settings)
	d["EncryptedPayloadContent"] = content
	return d, nil
}
func Encode(profile Dictionary) ([]byte, error) { return plist.Marshal(profile, plist.XMLFormat) }
