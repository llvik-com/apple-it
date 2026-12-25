package ade

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha1"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"github.com/llvik-com/apple-it/go/internal/service"
	"io"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"
)

const MaxTokenBytes = 16 * 1024

var (
	adeSecretField  = regexp.MustCompile(`^[!-~]+$`)
	adeSessionField = regexp.MustCompile(`^[A-Za-z0-9._~+/=-]+$`)
	adeTimeField    = regexp.MustCompile(`^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d{1,9})?(Z|[+-]\d\d:?\d\d)$`)
	adeMIME         = regexp.MustCompile(`(?is)^Content-Type:[^\r\n]+(?:\r?\n[^\r\n]+)*?\r?\n\r?\n(\{.*\})$`)
)

type Failure struct {
	Code  string
	Delay int
}

func (f Failure) Error() string { return f.Code }

func validADEField(value string, field *regexp.Regexp, limit int) bool {
	return len(value) <= limit && field.MatchString(value)
}

type Token struct {
	ConsumerKey    string `json:"consumer_key"`
	ConsumerSecret string `json:"consumer_secret"`
	AccessToken    string `json:"access_token"`
	AccessSecret   string `json:"access_secret"`
	ExpiresAt      string `json:"access_token_expiry,omitempty"`
}

func ParseTime(value string) (time.Time, bool) {
	if !adeTimeField.MatchString(value) {
		return time.Time{}, false
	}
	if n := len(value); value[n-5] == '+' || value[n-5] == '-' {
		value = value[:n-2] + ":" + value[n-2:]
	}
	parsed, err := time.Parse(time.RFC3339Nano, value)
	return parsed, err == nil
}

func ParseToken(data []byte, now time.Time) (Token, *time.Time, error) {
	invalid := Failure{Code: "ade_invalid_token"}
	var token Token
	if len(data) == 0 || len(data) > MaxTokenBytes || !utf8.Valid(data) {
		return token, nil, invalid
	}
	data = bytes.TrimSpace(bytes.TrimPrefix(data, []byte{0xef, 0xbb, 0xbf}))
	if mime := adeMIME.FindSubmatch(data); mime != nil {
		data = mime[1]
	}
	var fields map[string]json.RawMessage
	if json.Unmarshal(data, &fields) != nil ||
		json.Unmarshal(fields["consumer_key"], &token.ConsumerKey) != nil || !validADEField(token.ConsumerKey, adeSecretField, 1024) ||
		json.Unmarshal(fields["consumer_secret"], &token.ConsumerSecret) != nil || !validADEField(token.ConsumerSecret, adeSecretField, 1024) ||
		json.Unmarshal(fields["access_token"], &token.AccessToken) != nil || !validADEField(token.AccessToken, adeSecretField, 1024) ||
		json.Unmarshal(fields["access_secret"], &token.AccessSecret) != nil || !validADEField(token.AccessSecret, adeSecretField, 1024) {
		return Token{}, nil, invalid
	}
	var expiry *time.Time
	if raw, found := fields["access_token_expiry"]; found {
		if json.Unmarshal(raw, &token.ExpiresAt) != nil {
			return Token{}, nil, invalid
		}
		at, valid := ParseTime(token.ExpiresAt)
		if !valid {
			return Token{}, nil, invalid
		}
		if !now.Before(at) {
			return Token{}, nil, Failure{Code: "ade_expired_token"}
		}
		expiry = &at
	}
	return token, expiry, nil
}

func oauthEscape(value string) string {
	var out strings.Builder
	const hex = "0123456789ABCDEF"
	for i := 0; i < len(value); i++ {
		char := value[i]
		if char >= '0' && char <= '9' || char >= 'A' && char <= 'Z' || char >= 'a' && char <= 'z' ||
			char == '-' || char == '.' || char == '_' || char == '~' {
			out.WriteByte(char)
		} else {
			out.WriteByte('%')
			out.WriteByte(hex[char>>4])
			out.WriteByte(hex[char&15])
		}
	}
	return out.String()
}

func Authorization(token Token, nonce string, now time.Time) string {
	fields := [][2]string{
		{"oauth_consumer_key", token.ConsumerKey},
		{"oauth_nonce", nonce},
		{"oauth_signature_method", "HMAC-SHA1"},
		{"oauth_timestamp", strconv.FormatInt(now.Unix(), 10)},
		{"oauth_token", token.AccessToken},
		{"oauth_version", "1.0"},
	}
	normalized := make([]string, 0, len(fields))
	for _, field := range fields {
		normalized = append(normalized, field[0]+"="+oauthEscape(field[1]))
	}
	// Apple's session endpoint uses OAuth 1 with HMAC-SHA1.
	mac := hmac.New(sha1.New, []byte(oauthEscape(token.ConsumerSecret)+"&"+oauthEscape(token.AccessSecret)))
	mac.Write([]byte("GET&" + oauthEscape(origin+"/session") + "&" + oauthEscape(strings.Join(normalized, "&"))))
	fields = append(fields, [2]string{"oauth_signature", base64.StdEncoding.EncodeToString(mac.Sum(nil))})
	header := make([]string, 0, len(fields)+1)
	header = append(header, `OAuth realm="ADM"`)
	for _, field := range fields {
		header = append(header, field[0]+`="`+oauthEscape(field[1])+`"`)
	}
	return strings.Join(header, ", ")
}

// Connection manages a single server's session. Calls must be sequential.
type Connection struct {
	token     Token
	http      *http.Client
	session   string
	userAgent string
}

// NewConnection isolates session state and rejects redirects even with custom transports.
func NewConnection(token Token, transport http.RoundTripper, userAgent string) *Connection {
	if userAgent == "" {
		userAgent = "apple-it-go/1"
	}
	return &Connection{token: token, userAgent: userAgent, http: &http.Client{Transport: transport, Timeout: 8 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}}
}
func (a *Connection) request(ctx context.Context, method, path string, body []byte) (*http.Response, error) {
	request, err := http.NewRequestWithContext(ctx, method, origin+path, bytes.NewReader(body))
	if err != nil {
		return nil, Failure{Code: "ade_unavailable"}
	}
	request.Header = headers()
	request.Header.Set("User-Agent", a.userAgent)
	if path == "/session" {
		var nonce [16]byte
		if _, err := rand.Read(nonce[:]); err != nil {
			return nil, Failure{Code: "ade_unavailable"}
		}
		request.Header.Set("Authorization", Authorization(a.token, hex.EncodeToString(nonce[:]), time.Now()))
	} else {
		request.Header.Set("X-ADM-Auth-Session", a.session)
		if method == http.MethodPost {
			request.Header.Set("Content-Type", "application/json")
		}
	}
	response, err := a.http.Do(request)
	if err != nil {
		return nil, Failure{Code: "ade_unavailable"}
	}
	if response.StatusCode >= 300 && response.StatusCode < 400 {
		response.Body.Close()
		return nil, Failure{Code: "ade_unavailable"}
	}
	return response, nil
}

func readADEPayload(response *http.Response, limit int64) ([]byte, error) {
	if response.Body == nil || response.ContentLength > limit {
		return nil, Failure{Code: "ade_invalid_response"}
	}
	data, err := io.ReadAll(io.LimitReader(response.Body, limit+1))
	if err != nil {
		return nil, Failure{Code: "ade_unavailable"}
	}
	if int64(len(data)) > limit || !utf8.Valid(data) {
		return nil, Failure{Code: "ade_invalid_response"}
	}
	return bytes.TrimPrefix(data, []byte{0xef, 0xbb, 0xbf}), nil
}

func readADEJson(response *http.Response, limit int64, dst any) error {
	data, err := readADEPayload(response, limit)
	if err != nil {
		return err
	}
	if json.Unmarshal(data, dst) != nil {
		return Failure{Code: "ade_invalid_response"}
	}
	return nil
}

func classifyADEError(response *http.Response, session bool) error {
	delay := min(service.RetryAfter(strings.TrimSpace(response.Header.Get("Retry-After")), 0, time.Now()), 86400)
	switch response.StatusCode {
	case 400, 403:
		data, _ := readADEPayload(response, 4096)
		code := strings.TrimSpace(string(data))
		switch {
		case strings.HasPrefix(code, "{"):
			var payload struct {
				Error string `json:"error"`
			}
			if json.Unmarshal(data, &payload) == nil {
				code = payload.Error
			}
		case strings.HasPrefix(code, "\""):
			_ = json.Unmarshal(data, &code)
		}
		if !session && response.StatusCode == 400 &&
			(code == "INVALID_CURSOR" || code == "EXPIRED_CURSOR" || code == "EXHAUSTED_CURSOR") {
			return Failure{Code: "ade_cursor_invalid"}
		}
		if response.StatusCode == 403 {
			if code == "T_C_NOT_SIGNED" {
				return Failure{"ade_terms_not_signed", delay}
			}
			return Failure{"ade_access_denied", delay}
		}
	case 401:
		return Failure{"ade_credentials_rejected", delay}
	case 429:
		return Failure{"ade_rate_limited", delay}
	}
	if response.StatusCode >= 500 {
		return Failure{"ade_unavailable", delay}
	}
	return Failure{"ade_request_rejected", delay}
}

func (a *Connection) authenticate(ctx context.Context) error {
	response, err := a.request(ctx, http.MethodGet, "/session", nil)
	if err != nil {
		return err
	}
	defer response.Body.Close()
	if response.StatusCode < 200 || response.StatusCode >= 300 {
		return classifyADEError(response, true)
	}
	var result struct {
		Token string `json:"auth_session_token"`
	}
	if err := readADEJson(response, 8192, &result); err != nil {
		return err
	}
	if !validADEField(result.Token, adeSessionField, 2048) {
		return Failure{Code: "ade_invalid_response"}
	}
	a.session = result.Token
	return nil
}

// Do checks the caller's lease before each exchange, including one reauthentication after HTTP 401.
func (a *Connection) Do(ctx context.Context, op Operation, value any, current func() error) (map[string]any, error) {
	if a == nil || a.http == nil {
		return nil, Failure{Code: "ade_invalid_token"}
	}
	for _, v := range []string{a.token.ConsumerKey, a.token.ConsumerSecret, a.token.AccessToken, a.token.AccessSecret} {
		if !validADEField(v, adeSecretField, 1024) {
			return nil, Failure{Code: "ade_invalid_token"}
		}
	}
	if a.token.ExpiresAt != "" {
		at, ok := ParseTime(a.token.ExpiresAt)
		if !ok {
			return nil, Failure{Code: "ade_invalid_token"}
		}
		if !time.Now().Before(at) {
			return nil, Failure{Code: "ade_expired_token"}
		}
	}
	switch op {
	case FetchDevices, SyncDevices, DefineProfile, AssignProfile, GetAccount:
	default:
		return nil, Failure{Code: "ade_request_rejected"}
	}
	e := endpoints[op]
	if e.Body != (value != nil) {
		return nil, Failure{Code: "ade_request_rejected"}
	}
	var body []byte
	if e.Body {
		var err error
		body, err = json.Marshal(value)
		if err != nil {
			return nil, err
		}
	}
	if current == nil {
		current = func() error { return nil }
	}
	for attempt := range 2 {
		if a.session == "" {
			if err := current(); err != nil {
				return nil, err
			}
			if err := a.authenticate(ctx); err != nil {
				return nil, err
			}
		}
		if err := current(); err != nil {
			return nil, err
		}
		response, err := a.request(ctx, e.Method, e.Path, body)
		if err != nil {
			return nil, err
		}
		if response.StatusCode == http.StatusUnauthorized && attempt == 0 {
			a.session = ""
			response.Body.Close()
			continue
		}
		limit := int64(4 * 1024 * 1024)
		if op == GetAccount {
			limit = 32 * 1024
		}
		raw, err := a.readResponse(response, limit)
		response.Body.Close()
		return raw, err
	}
	return nil, Failure{Code: "ade_credentials_rejected"}
}

func (a *Connection) readResponse(response *http.Response, limit int64) (map[string]any, error) {
	if response.StatusCode < 200 || response.StatusCode >= 300 {
		return nil, classifyADEError(response, false)
	}
	var raw map[string]any
	if err := readADEJson(response, limit, &raw); err != nil {
		return nil, err
	}
	if raw == nil {
		return nil, Failure{Code: "ade_invalid_response"}
	}
	if replacement := response.Header.Values("X-ADM-Auth-Session"); len(replacement) != 0 {
		if len(replacement) != 1 || !validADEField(replacement[0], adeSessionField, 2048) {
			return nil, Failure{Code: "ade_invalid_response"}
		}
		a.session = replacement[0]
	}
	return raw, nil
}

var serverID = regexp.MustCompile(`(?i)^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$`)

func (a *Connection) ServerID(ctx context.Context) (string, error) {
	info, err := a.Do(ctx, GetAccount, nil, nil)
	if err != nil {
		return "", err
	}
	id, _ := info["server_uuid"].(string)
	if !serverID.MatchString(id) {
		return "", Failure{Code: "ade_invalid_response"}
	}
	return strings.ToLower(strings.ReplaceAll(id, "-", "")), nil
}
