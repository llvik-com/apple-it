// Package platform provides platform-aware preflight and builders for Apple device management.
// The caller supplies authenticated device state. This package does not enroll or authorize devices.
package platform

import (
	_ "embed"
	"encoding/json"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"sync"
)

type OS string
type Enrollment string

const (
	Automated     Enrollment = "automated"
	Profile       Enrollment = "profile"
	AccountDevice Enrollment = "accountDevice"
	AccountUser   Enrollment = "accountUser"
)

type Channel string

const (
	Device Channel = "device"
	User   Channel = "user"
)

type Kind string

const (
	KindCommand     Kind = "command"
	KindCheckIn     Kind = "checkIn"
	KindPayload     Kind = "payload"
	KindDeclaration Kind = "declaration"
	KindStatus      Kind = "status"
	KindQuery       Kind = "query"
	KindSetting     Kind = "setting"
)

// Code is shared with the TypeScript checks. Builders return a non-OK Code as an error.
type Code string

func (c Code) Error() string { return string(c) }

const (
	OK                Code = "ok"
	InvalidPlatform   Code = "platform"
	InvalidVersion    Code = "version"
	InvalidEnrollment Code = "enrollment"
	Supervision       Code = "supervision"
	Pairing           Code = "pairing"
	SharedIPad        Code = "sharedIPad"
	InvalidChannel    Code = "channel"
	Unsupported       Code = "unsupported"
	Removed           Code = "removed"
	UserApproval      Code = "userApproval"
	AccessRights      Code = "accessRights"
	UnknownField      Code = "unknownField"
	InvalidField      Code = "invalidField"
	RequiredField     Code = "requiredField"
)

type Companion struct {
	Version    string `json:"version"`
	Supervised bool   `json:"supervised"`
	Managed    bool   `json:"managed"`
}
type Target struct {
	Platform     OS         `json:"platform"`
	Version      string     `json:"version"`
	Enrollment   Enrollment `json:"enrollment"`
	Supervised   bool       `json:"supervised,omitempty"`
	UserApproved bool       `json:"userApproved,omitempty"`
	SharedIPad   bool       `json:"sharedIPad,omitempty"`
	Channel      Channel    `json:"channel,omitempty"`
	AccessRights int        `json:"accessRights,omitempty"`
	PairedIPhone *Companion `json:"pairedIPhone,omitempty"`
}
type Rule struct {
	Minimum        string    `json:"minimum"`
	Deprecated     string    `json:"deprecated,omitempty"`
	Removed        string    `json:"removed,omitempty"`
	Supervised     bool      `json:"supervised,omitempty"`
	Automated      bool      `json:"automated,omitempty"`
	UserApproved   bool      `json:"userApproved,omitempty"`
	UserEnrollment string    `json:"userEnrollment,omitempty"`
	SharedOnly     bool      `json:"sharedOnly,omitempty"`
	SharedChannels []Channel `json:"sharedChannels,omitempty"`
	Channels       []Channel `json:"channels"`
	Enrollments    []string  `json:"enrollments,omitempty"`
	AccessRights   int       `json:"accessRights,omitempty"`
	Multiple       *bool     `json:"multiple,omitempty"`
	ManualInstall  *bool     `json:"manualInstall,omitempty"`
}
type Field struct {
	Type     string   `json:"type"`
	Required bool     `json:"required,omitempty"`
	Values   []any    `json:"values,omitempty"`
	Min      *float64 `json:"min,omitempty"`
	Max      *float64 `json:"max,omitempty"`
	Rule     Rule     `json:"rule"`
}
type key struct {
	Field
	Platforms map[OS]int `json:"platforms"`
}
type spec struct {
	Platforms map[OS]int     `json:"platforms"`
	Fields    map[string]key `json:"fields"`
}
type snapshot struct {
	Products   map[OS]string                `json:"products"`
	Rules      []*Rule                      `json:"rules"`
	Enrollment map[OS]map[Enrollment]string `json:"enrollment"`
	Catalog    map[Kind]map[string]spec     `json:"catalog"`
}

//go:embed catalog.json
var raw []byte

var data = sync.OnceValue(func() *snapshot {
	var s snapshot
	if err := json.Unmarshal(raw, &s); err != nil {
		panic(err)
	}
	return &s
})

func (s spec) resolve(os OS, field *key) *Rule {
	idx := s.Platforms[os]
	if field != nil {
		if v, ok := field.Platforms[os]; ok {
			idx = v
		}
	}
	return data().Rules[idx]
}
func copyPtr[T any](v *T) *T {
	if v == nil {
		return nil
	}
	x := *v
	return &x
}
func (r Rule) clone() Rule {
	r.Channels = slices.Clone(r.Channels)
	r.SharedChannels = slices.Clone(r.SharedChannels)
	r.Enrollments = slices.Clone(r.Enrollments)
	r.ManualInstall = copyPtr(r.ManualInstall)
	r.Multiple = copyPtr(r.Multiple)
	return r
}

// Lookup returns a copy of the metadata for the platform and identifier.
// Deprecated operations remain available up to their removal version.
func Lookup(os OS, kind Kind, id string) (Rule, bool) {
	r := data().Catalog[kind][id].resolve(os, nil)
	if r == nil {
		return Rule{}, false
	}
	return r.clone(), true
}

// Fields describes the supported top-level fields, including per-key restrictions.
func Fields(os OS, kind Kind, id string) map[string]Field {
	out := map[string]Field{}
	s := data().Catalog[kind][id]
	for name, f := range s.Fields {
		if r := s.resolve(os, &f); r != nil {
			f.Rule = r.clone()
			f.Min = copyPtr(f.Min)
			f.Max = copyPtr(f.Max)
			f.Values = slices.Clone(f.Values)
			out[name] = f.Field
		}
	}
	return out
}
func EnrollmentOptions(os OS) map[Enrollment]string {
	out := map[Enrollment]string{}
	for method, v := range data().Enrollment[os] {
		out[method] = v
	}
	return out
}

var hintPattern = regexp.MustCompile("^[A-Za-z0-9, ._-]+$")
var nameCleanup = strings.NewReplacer(" ", "", "_", "", "-", "")
var products = sync.OnceValue(func() map[OS]*regexp.Regexp {
	out := map[OS]*regexp.Regexp{}
	for os, pattern := range data().Products {
		out[os] = regexp.MustCompile(pattern)
	}
	return out
})

// Identify matches OS names, ADE families or product identifiers.
// An empty result means missing, unknown or conflicting evidence.
func Identify(hints ...string) OS {
	var found OS
	reportedIOS := false
	for _, hint := range hints {
		if !hintPattern.MatchString(hint) {
			return ""
		}
		h := nameCleanup.Replace(strings.ToLower(hint))
		if h == "ios" {
			reportedIOS = true
			continue
		}
		var os OS
		for candidate, p := range products() {
			if p.MatchString(h) {
				os = candidate
				break
			}
		}
		if os == "" || (found != "" && os != found) {
			return ""
		}
		found = os
	}
	if reportedIOS && found == "" {
		return IOS
	}
	if reportedIOS && found != IOS && found != IPadOS {
		return ""
	}
	return found
}

var versionPattern = regexp.MustCompile(`^[0-9]{1,5}(\.[0-9]{1,5}){0,2}$`)

func versionParts(v string) (out [3]int) {
	for i, part := range strings.Split(v, ".") {
		out[i], _ = strconv.Atoi(part)
	}
	return out
}
func before(a, b string) bool {
	x, y := versionParts(a), versionParts(b)
	return slices.Compare(x[:], y[:]) < 0
}

// ValidAccessRights checks an explicit MDM mask including both inspection prerequisites.
func ValidAccessRights(mask int) bool {
	return mask > 0 && mask <= 8191 && (mask&2 == 0 || mask&1 != 0) && (mask&128 == 0 || mask&64 != 0)
}

// CheckEnrollment verifies the reported enrollment state, including companion and channel.
func CheckEnrollment(t Target) Code {
	methods, ok := data().Enrollment[t.Platform]
	if !ok {
		return InvalidPlatform
	}
	min, ok := methods[t.Enrollment]
	if !ok {
		return InvalidEnrollment
	}
	if !versionPattern.MatchString(t.Version) || before(t.Version, min) {
		return InvalidVersion
	}
	if t.SharedIPad && (t.Platform != IPadOS || t.Enrollment != Automated) {
		return SharedIPad
	}
	if t.Platform == WatchOS {
		p := t.PairedIPhone
		if p == nil || !p.Managed || !p.Supervised || !versionPattern.MatchString(p.Version) || before(p.Version, "17") {
			return Pairing
		}
	}
	if t.Supervised && t.Enrollment == AccountUser {
		return Supervision
	}
	if (t.Enrollment == Automated || (t.Platform == MacOS && t.Enrollment != AccountUser && !before(t.Version, "11"))) && !t.Supervised {
		return Supervision
	}
	if t.Channel != "" && t.Channel != Device && (t.Channel != User || (t.Platform != MacOS && !t.SharedIPad)) {
		return InvalidChannel
	}
	if t.AccessRights != 0 && !ValidAccessRights(t.AccessRights) {
		return AccessRights
	}
	return OK
}
func applies(t Target, r *Rule) Code {
	if r == nil {
		return Unsupported
	}
	if before(t.Version, r.Minimum) {
		return InvalidVersion
	}
	if r.Removed != "" && !before(t.Version, r.Removed) {
		return Removed
	}
	if r.SharedOnly && !t.SharedIPad {
		return SharedIPad
	}
	ch := t.Channel
	if ch == "" {
		ch = Device
	}
	channels := r.Channels
	if t.SharedIPad {
		if len(r.SharedChannels) == 0 {
			return SharedIPad
		}
		channels = r.SharedChannels
	}
	if !slices.Contains(channels, ch) {
		return InvalidChannel
	}
	if r.Automated && t.Enrollment != Automated {
		return InvalidEnrollment
	}
	user := t.Enrollment == AccountUser
	if user && (r.UserEnrollment == "forbidden" || r.UserEnrollment == "ignored") || !user && r.UserEnrollment == "required" {
		return InvalidEnrollment
	}
	if r.Supervised && !t.Supervised {
		return Supervision
	}
	mode := "device"
	if user {
		mode = "user"
	} else if t.Supervised {
		mode = "supervised"
	}
	if r.Enrollments != nil && !slices.Contains(r.Enrollments, mode) {
		return InvalidEnrollment
	}
	if r.UserApproved && !t.UserApproved && t.Enrollment != Automated {
		return UserApproval
	}
	if !user && t.AccessRights&r.AccessRights != r.AccessRights {
		return AccessRights
	}
	return OK
}

// Check is a capability preflight. Use Validate or a builder to check actual fields.
func Check(t Target, kind Kind, id string) Code {
	if c := CheckEnrollment(t); c != OK {
		return c
	}
	return applies(t, data().Catalog[kind][id].resolve(t.Platform, nil))
}
