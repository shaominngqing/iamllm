package sqlite

import (
	"context"
	"database/sql"
	"slices"
	"time"

	"closeai/internal/domain"
)

func (store *Store) Analytics(ctx context.Context, now time.Time, days int) (domain.Analytics, error) {
	start := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, now.Location()).AddDate(0, 0, 1-days)
	result := domain.Analytics{
		Days: days, Timezone: now.Location().String(), Start: start.Format(time.RFC3339), AsOf: now.Format(time.RFC3339),
		Outcomes: map[string]int{"answered": 0, "stopped": 0, "pending": 0, "expired": 0}, Sources: map[string]int{},
	}
	// Calendar days can change length across daylight-saving boundaries.
	var boundaries []int64
	for t := start; !t.After(now); {
		boundaries = append(boundaries, t.UnixMilli())
		result.Trend = append(result.Trend, domain.AnalyticsBucket{Start: t.Format(time.RFC3339)})
		if days == 1 {
			t = t.Add(time.Hour)
		} else {
			t = t.AddDate(0, 0, 1)
		}
	}
	rows, err := store.database.QueryContext(ctx, `
		SELECT r.created_at, r.source, r.status, COALESCE(r.answer_source,''), COALESCE(r.guest_visitor_hash,''),
			EXISTS(SELECT 1 FROM human_requests p WHERE p.guest_visitor_hash = r.guest_visitor_hash AND p.created_at < ?),
			COALESCE(c.created_at, CASE WHEN r.status='answered' AND COALESCE(r.answer_source,'') <> ? THEN r.updated_at END)
		FROM human_requests r
		LEFT JOIN human_stream_chunks c ON c.request_id=r.id AND c.position=1
		WHERE r.created_at BETWEEN ? AND ?
		ORDER BY r.created_at`, start.UnixMilli(), domain.AnswerSourceGuestStop, start.UnixMilli(), now.UnixMilli())
	if err != nil {
		return result, err
	}
	defer rows.Close()
	visitors := make(map[string]bool)
	bucketVisitors := make(map[string]bool)
	var delays []int64
	bucket := 0
	for rows.Next() {
		var created int64
		var source, status, answerSource, visitor string
		var returning bool
		var firstReply sql.NullInt64
		if err := rows.Scan(&created, &source, &status, &answerSource, &visitor, &returning, &firstReply); err != nil {
			return result, err
		}
		for bucket+1 < len(boundaries) && created >= boundaries[bucket+1] {
			bucket++
			clear(bucketVisitors)
		}
		result.Requests++
		result.Trend[bucket].Requests++
		result.Sources[source]++
		if answerSource == domain.AnswerSourceGuestStop {
			status = "stopped"
		}
		result.Outcomes[status]++
		if source == "guest_chat" {
			if visitor == "" {
				result.UnidentifiedGuestRequests++
				result.Trend[bucket].UnidentifiedGuestRequests++
			} else {
				if !visitors[visitor] {
					visitors[visitor] = true
					if returning {
						result.ReturningVisitors++
					}
				}
				if !bucketVisitors[visitor] {
					bucketVisitors[visitor] = true
					result.Trend[bucket].Visitors++
				}
			}
		}
		if firstReply.Valid && firstReply.Int64 >= created {
			delays = append(delays, firstReply.Int64-created)
		}
	}
	if err := rows.Err(); err != nil {
		return result, err
	}
	result.Visitors = len(visitors)
	result.FirstReplySamples = len(delays)
	if n := len(delays); n > 0 {
		slices.Sort(delays)
		median := (delays[(n-1)/2] + delays[n/2]) / 2
		result.MedianFirstReplyMS = &median
	}
	return result, nil
}
