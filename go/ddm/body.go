package ddm

// Body is an ordered declaration body suitable for generating a server token.
type Body struct {
	Type, Identifier string
	Payload          any
}

func (b Body) WithToken(token string) Document {
	return Document{Type: b.Type, Identifier: b.Identifier, Payload: b.Payload, ServerToken: token}
}
func ActivationBody(id string, configurations []string) Body {
	return Body{string(DeclarationActivationSimple), id, struct{ StandardConfigurations []string }{configurations}}
}
func SubscriptionsBody(id string, names []string) Body {
	type subscription struct{ Name string }
	items := make([]subscription, len(names))
	for i, name := range names {
		items[i] = subscription{name}
	}
	return Body{string(DeclarationConfigurationManagementStatusSubscriptions), id, struct{ StatusItems []subscription }{items}}
}
func PackageBody(id, manifestURL, install string) Body {
	type behavior struct{ Install string }
	return Body{"com.apple.configuration.package", id, struct {
		ManifestURL     string
		InstallBehavior behavior
	}{manifestURL, behavior{install}}}
}
func SoftwareUpdateBody(id, osVersion, buildVersion, targetLocalTime string) Body {
	return Body{"com.apple.configuration.softwareupdate.enforcement.specific", id, struct{ TargetOSVersion, TargetBuildVersion, TargetLocalDateTime string }{osVersion, buildVersion, targetLocalTime}}
}
