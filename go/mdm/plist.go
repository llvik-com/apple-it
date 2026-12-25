package mdm

import (
	"bytes"
	"encoding/xml"
	"errors"
	"io"
	"regexp"
	"strings"

	"howett.net/plist"
)

const (
	MaxPlistBytes              = 128 * 1024
	MaxProfileListReceiptBytes = 1024 * 1024
	MaxDDMStatusReportBytes    = 1024 * 1024
)

var (
	ErrInvalidPlist = errors.New("invalid MDM plist")
	appleDoctype    = regexp.MustCompile(`^DOCTYPE\s+plist\s+PUBLIC\s+(?:"-//Apple(?: Computer)?//DTD PLIST 1\.0//EN"|'-//Apple(?: Computer)?//DTD PLIST 1\.0//EN')\s+(?:"https?://www\.apple\.com/DTDs/PropertyList-1\.0\.dtd"|'https?://www\.apple\.com/DTDs/PropertyList-1\.0\.dtd')\s*$`)
)

type plistFrame struct {
	name     string
	text     []byte
	children int
	keys     map[string]struct{}
}

func ParsePlist(body []byte) (map[string]any, error) {
	return ParsePlistWithLimit(body, MaxPlistBytes)
}

func ParsePlistWithLimit(body []byte, maxBytes int) (map[string]any, error) {
	if len(body) == 0 || len(body) > maxBytes {
		return nil, ErrInvalidPlist
	}
	body = bytes.TrimPrefix(body, []byte{0xef, 0xbb, 0xbf})
	if err := validatePlistXML(body); err != nil {
		return nil, err
	}
	var message map[string]any
	if format, err := plist.Unmarshal(body, &message); err != nil || format != plist.XMLFormat {
		return nil, ErrInvalidPlist
	}
	return message, nil
}

// Validate the XML shape and reject duplicate keys before the decoder turns it into a map.
func validatePlistXML(body []byte) error {
	decoder := xml.NewDecoder(bytes.NewReader(body))
	stack := make([]plistFrame, 0, 24)
	elements := 0
	var rootSeen, declarationSeen, doctypeSeen bool
	for {
		token, err := decoder.Token()
		if err == io.EOF && rootSeen && len(stack) == 0 {
			return nil
		}
		if err != nil {
			return ErrInvalidPlist
		}
		switch item := token.(type) {
		case xml.ProcInst:
			if item.Target != "xml" || declarationSeen || rootSeen || doctypeSeen {
				return ErrInvalidPlist
			}
			declarationSeen = true
		case xml.Directive:
			if rootSeen || doctypeSeen || !appleDoctype.Match(item) {
				return ErrInvalidPlist
			}
			doctypeSeen = true
		case xml.StartElement:
			elements++
			if !validPlistElement(stack, item, rootSeen) || len(stack) >= 24 || elements > 8192 {
				return ErrInvalidPlist
			}
			rootSeen = true
			if len(stack) > 0 {
				stack[len(stack)-1].children++
			}
			stack = append(stack, plistFrame{name: item.Name.Local})
		case xml.CharData:
			if len(stack) == 0 {
				if len(bytes.TrimSpace(item)) != 0 {
					return ErrInvalidPlist
				}
				continue
			}
			frame := &stack[len(stack)-1]
			switch frame.name {
			case "key":
				frame.text = append(frame.text, item...)
			case "plist", "dict", "array", "true", "false":
				if len(bytes.TrimSpace(item)) != 0 {
					return ErrInvalidPlist
				}
			}
		case xml.EndElement:
			if len(stack) == 0 {
				return ErrInvalidPlist
			}
			frame := stack[len(stack)-1]
			stack = stack[:len(stack)-1]
			if (frame.name == "plist" && frame.children != 1) || (frame.name == "dict" && frame.children%2 != 0) {
				return ErrInvalidPlist
			}
			if frame.name == "key" {
				parent := &stack[len(stack)-1]
				key := string(frame.text)
				if _, exists := parent.keys[key]; exists {
					return ErrInvalidPlist
				}
				if parent.keys == nil {
					parent.keys = make(map[string]struct{})
				}
				parent.keys[key] = struct{}{}
			}
		}
	}
}

func validPlistElement(stack []plistFrame, element xml.StartElement, rootSeen bool) bool {
	if element.Name.Space != "" {
		return false
	}
	name := element.Name.Local
	if len(stack) == 0 {
		return !rootSeen && name == "plist" && (len(element.Attr) == 0 ||
			(len(element.Attr) == 1 && element.Attr[0].Name == (xml.Name{Local: "version"}) && element.Attr[0].Value == "1.0"))
	}
	if len(element.Attr) > 0 {
		return false
	}
	parent := stack[len(stack)-1]
	switch parent.name {
	case "plist":
		return parent.children == 0 && name == "dict"
	case "dict":
		if parent.children%2 == 0 {
			return name == "key"
		}
	case "array":
	default:
		return false
	}
	switch name {
	case "dict", "array", "string", "data", "integer", "real", "date", "true", "false":
		return true
	default:
		return false
	}
}

// EncodeCommand validates the command type and serializes the complete XML envelope.
func EncodeCommand(uuid string, command Dictionary) ([]byte, error) {
	name, ok := command["RequestType"].(string)
	if !ok || !CommandType(name).Valid() || strings.TrimSpace(uuid) == "" {
		return nil, ErrInvalidPlist
	}
	return plist.Marshal(Dictionary{"CommandUUID": uuid, "Command": command}, plist.XMLFormat)
}
