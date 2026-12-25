// Package mdm constructs command dictionaries and checks decoded MDM messages.
// Use ParsePlist and EncodeCommand for input and output. Authenticate the device before processing its message.
package mdm

import (
	"errors"
	"maps"
	"strings"
)

type Dictionary = map[string]any

func Command(uuid string, t CommandType, fields Dictionary) (Dictionary, error) {
	if _, reserved := fields["RequestType"]; reserved || strings.TrimSpace(uuid) == "" || !t.Valid() {
		return nil, errors.New("invalid MDM command")
	}
	cmd := Dictionary{"RequestType": string(t)}
	maps.Copy(cmd, fields)
	return Dictionary{"CommandUUID": uuid, "Command": cmd}, nil
}
func CheckIn(message Dictionary) (CheckInType, error) {
	s, _ := message["MessageType"].(string)
	if t := CheckInType(s); t.Valid() {
		return t, nil
	}
	return "", errors.New("unknown MDM check-in")
}

type Status string

const (
	Idle               Status = "Idle"
	Acknowledged       Status = "Acknowledged"
	CommandError       Status = "Error"
	CommandFormatError Status = "CommandFormatError"
	NotNow             Status = "NotNow"
)

func (s Status) Valid() bool {
	switch s {
	case Idle, Acknowledged, CommandError, CommandFormatError, NotNow:
		return true
	}
	return false
}

// Result validates the UUID of a receipt if expected is nonempty.
func Result(message Dictionary, expected string) (Status, error) {
	s, _ := message["Status"].(string)
	id, _ := message["CommandUUID"].(string)
	status := Status(s)
	if status.Valid() && ((status == Idle && expected == "") || (status != Idle && strings.TrimSpace(id) != "" && (expected == "" || expected == id))) {
		return status, nil
	}
	return "", errors.New("invalid or mismatched MDM response")
}
