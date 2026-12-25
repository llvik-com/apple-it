package apns

import (
	"encoding/json"
	"github.com/llvik-com/apple-it/go/internal/service"
	"io"
	"math"
	"net/http"
	"strconv"
	"strings"
	"time"
)

type Outcome struct {
	State, Failure  string
	ProviderID      string
	Delay           int
	Invalidate      bool
	InvalidatedAtMs *int64
}

func apnsBackoff(initial, ceiling, attempt int) int {
	return min(initial<<min(max(attempt-1, 0), 7), ceiling)
}

func ErrorBody(body io.Reader) []byte {
	const maxErrorBytes = 2048
	content, err := io.ReadAll(io.LimitReader(body, maxErrorBytes+1))
	if err != nil || len(content) > maxErrorBytes {
		return nil
	}
	return content
}

func apnsResponseReason(body io.Reader) string {
	var response struct {
		Reason string `json:"reason"`
	}
	if json.Unmarshal(ErrorBody(body), &response) != nil {
		return ""
	}
	return response.Reason
}

func apnsInvalidationTimestamp(body io.Reader) *int64 {
	var response map[string]json.RawMessage
	if json.Unmarshal(ErrorBody(body), &response) != nil {
		return nil
	}
	const maxSafeInteger = 1<<53 - 1
	var timestamp *float64
	if json.Unmarshal(response["timestamp"], &timestamp) != nil || timestamp == nil ||
		*timestamp < 0 || *timestamp > maxSafeInteger || math.Trunc(*timestamp) != *timestamp {
		return nil
	}
	milliseconds := int64(*timestamp)
	return &milliseconds
}

// Classify consumes a bounded error payload. The caller closes the response body.
func Classify(response *http.Response, attempt int, now time.Time) Outcome {
	status := response.StatusCode
	switch status {
	case http.StatusOK:
		outcome := Outcome{State: "sent"}
		if ids := response.Header.Values("Apns-Id"); len(ids) == 1 && uuid.MatchString(ids[0]) {
			outcome.ProviderID = strings.ToLower(ids[0])
		}
		return outcome
	case http.StatusGone:
		return Outcome{State: "failed", Failure: "apns_token_unregistered", Invalidate: true, InvalidatedAtMs: apnsInvalidationTimestamp(response.Body)}
	case http.StatusForbidden:
		switch apnsResponseReason(response.Body) {
		case "BadCertificate", "BadCertificateEnvironment", "MissingProviderToken":
			return Outcome{State: "failed", Failure: "apns_certificate_rejected"}
		}
	case http.StatusBadRequest, http.StatusTooManyRequests:
		reason := apnsResponseReason(response.Body)
		if reason == "BadDeviceToken" || reason == "DeviceTokenNotForTopic" {
			return Outcome{State: "failed", Failure: "apns_token_rejected", Invalidate: true}
		}
		if status == http.StatusTooManyRequests && reason != "TooManyProviderTokenUpdates" {
			delay := service.RetryAfter(response.Header.Get("Retry-After"), apnsBackoff(60, 900, attempt), now)
			return Outcome{State: "retry", Failure: "apns_rate_limited", Delay: delay}
		}
	}
	if status >= 500 && status <= 599 {
		delay := service.RetryAfter(response.Header.Get("Retry-After"), apnsBackoff(900, 3600, attempt), now)
		return Outcome{State: "retry", Failure: "apns_provider_unavailable", Delay: delay}
	}
	return Outcome{State: "failed", Failure: "apns_http_" + strconv.Itoa(status)}
}
