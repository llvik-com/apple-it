// Code generated from Apple Device Management. DO NOT EDIT.
package ade

import "github.com/llvik-com/apple-it/go/internal/service"

type Operation string

const (
	ActivationLockDevices                Operation = "activationLockDevices"
	DeviceDetails                        Operation = "deviceDetails"
	FetchDevices                         Operation = "fetchDevices"
	SyncDevices                          Operation = "syncDevices"
	DisownDevices                        Operation = "disownDevices"
	GetReplacementDetails                Operation = "getReplacementDetails"
	GetBetaEnrollmentTokens              Operation = "getBetaEnrollmentTokens"
	DefineProfile                        Operation = "defineProfile"
	FetchProfile                         Operation = "fetchProfile"
	AssignProfile                        Operation = "assignProfile"
	ClearDeviceProfile                   Operation = "clearDeviceProfile"
	AssignAccountDrivenEnrollmentProfile Operation = "assignAccountDrivenEnrollmentProfile"
	FetchAccountDrivenEnrollmentProfile  Operation = "fetchAccountDrivenEnrollmentProfile"
	RemoveAccountDrivenEnrollmentProfile Operation = "removeAccountDrivenEnrollmentProfile"
	GetAccount                           Operation = "getAccount"
)

var endpoints = map[Operation]service.Endpoint{
	ActivationLockDevices:                {Method: "POST", Path: "/device/activationlock", Body: true},
	DeviceDetails:                        {Method: "POST", Path: "/devices", Body: true},
	FetchDevices:                         {Method: "POST", Path: "/server/devices", Body: true},
	SyncDevices:                          {Method: "POST", Path: "/devices/sync", Body: true},
	DisownDevices:                        {Method: "POST", Path: "/devices/disown", Body: true},
	GetReplacementDetails:                {Method: "GET", Path: "/device/replacementDetails", Body: false},
	GetBetaEnrollmentTokens:              {Method: "GET", Path: "/os-beta-enrollment/tokens", Body: false},
	DefineProfile:                        {Method: "POST", Path: "/profile", Body: true},
	FetchProfile:                         {Method: "GET", Path: "/profile", Body: false},
	AssignProfile:                        {Method: "POST", Path: "/profile/devices", Body: true},
	ClearDeviceProfile:                   {Method: "DELETE", Path: "/profile/devices", Body: true},
	AssignAccountDrivenEnrollmentProfile: {Method: "POST", Path: "/account-driven-enrollment/profile", Body: true},
	FetchAccountDrivenEnrollmentProfile:  {Method: "GET", Path: "/account-driven-enrollment/profile", Body: false},
	RemoveAccountDrivenEnrollmentProfile: {Method: "DELETE", Path: "/account-driven-enrollment/profile", Body: false},
	GetAccount:                           {Method: "GET", Path: "/account", Body: false},
}
