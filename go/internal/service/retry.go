package service

import (
	"math"
	"net/http"
	"strconv"
	"time"
)

func RetryAfter(value string, minimum int, now time.Time) int {
	const maximum = 30 * 24 * 60 * 60
	if seconds, err := strconv.ParseUint(value, 10, 64); err == nil {
		return max(minimum, int(min(seconds, maximum)))
	}
	if date, err := http.ParseTime(value); err == nil {
		seconds := math.Ceil(date.Sub(now).Seconds())
		return max(minimum, int(min(seconds, maximum)))
	}
	return minimum
}
