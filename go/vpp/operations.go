// Code generated from Apple Device Management. DO NOT EDIT.
package vpp

import "github.com/llvik-com/apple-it/go/internal/service"

type Operation string

const (
	SetClientConfig                  Operation = "setClientConfig"
	ServiceConfig                    Operation = "serviceConfig"
	GetAssets                        Operation = "getAssets"
	AssociateAssets                  Operation = "associateAssets"
	DisassociateAssets               Operation = "disassociateAssets"
	RevokeAssets                     Operation = "revokeAssets"
	GetAssignments                   Operation = "getAssignments"
	EnableSubscriptions              Operation = "enableSubscriptions"
	DisableSubscriptions             Operation = "disableSubscriptions"
	GetSubscriptions                 Operation = "getSubscriptions"
	GetSubscriptionAssignments       Operation = "getSubscriptionAssignments"
	AssociateSubscriptions           Operation = "associateSubscriptions"
	DisassociateSubscriptions        Operation = "disassociateSubscriptions"
	GetSubscriptionAdministrators    Operation = "getSubscriptionAdministrators"
	AddSubscriptionAdministrators    Operation = "addSubscriptionAdministrators"
	RemoveSubscriptionAdministrators Operation = "removeSubscriptionAdministrators"
	GetUsers                         Operation = "getUsers"
	CreateUsers                      Operation = "createUsers"
	UpdateUsers                      Operation = "updateUsers"
	RetireUsers                      Operation = "retireUsers"
	EventStatus                      Operation = "eventStatus"
	GetClientConfig                  Operation = "getClientConfig"
)

var endpoints = map[Operation]service.Endpoint{
	SetClientConfig:                  {Method: "POST", Path: "/mdm/v2/client/config", Body: true},
	ServiceConfig:                    {Method: "GET", Path: "/mdm/v2/service/config", Body: false},
	GetAssets:                        {Method: "GET", Path: "/mdm/v2/assets", Body: false},
	AssociateAssets:                  {Method: "POST", Path: "/mdm/v2/assets/associate", Body: true},
	DisassociateAssets:               {Method: "POST", Path: "/mdm/v2/assets/disassociate", Body: true},
	RevokeAssets:                     {Method: "POST", Path: "/mdm/v2/assets/revoke", Body: true},
	GetAssignments:                   {Method: "GET", Path: "/mdm/v2/assignments", Body: false},
	EnableSubscriptions:              {Method: "POST", Path: "/mdm/v2/subscriptions/enable", Body: false},
	DisableSubscriptions:             {Method: "POST", Path: "/mdm/v2/subscriptions/disable", Body: false},
	GetSubscriptions:                 {Method: "GET", Path: "/mdm/v2/subscriptions", Body: false},
	GetSubscriptionAssignments:       {Method: "GET", Path: "/mdm/v2/subscriptions/assignments", Body: false},
	AssociateSubscriptions:           {Method: "POST", Path: "/mdm/v2/subscriptions/associate", Body: true},
	DisassociateSubscriptions:        {Method: "POST", Path: "/mdm/v2/subscriptions/disassociate", Body: true},
	GetSubscriptionAdministrators:    {Method: "GET", Path: "/mdm/v2/subscriptions/admins", Body: false},
	AddSubscriptionAdministrators:    {Method: "POST", Path: "/mdm/v2/subscriptions/admins/add", Body: true},
	RemoveSubscriptionAdministrators: {Method: "POST", Path: "/mdm/v2/subscriptions/admins/remove", Body: true},
	GetUsers:                         {Method: "GET", Path: "/mdm/v2/users", Body: false},
	CreateUsers:                      {Method: "POST", Path: "/mdm/v2/users/create", Body: true},
	UpdateUsers:                      {Method: "POST", Path: "/mdm/v2/users/update", Body: true},
	RetireUsers:                      {Method: "POST", Path: "/mdm/v2/users/retire", Body: true},
	EventStatus:                      {Method: "GET", Path: "/mdm/v2/status", Body: false},
	GetClientConfig:                  {Method: "GET", Path: "/mdm/v2/client/config", Body: false},
}
