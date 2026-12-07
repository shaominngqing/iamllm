package sqlite

import (
	"context"
	"path/filepath"
	"testing"
	"time"
)

func TestAnalyticsCountsBrowsersAndFirstReplies(t *testing.T) {
	ctx := context.Background()
	store, err := Open(ctx, filepath.Join(t.TempDir(), "analytics.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer store.Close()
	loc := time.FixedZone("UTC+8", 8*3600)
	now := time.Date(2026, 12, 4, 12, 0, 0, 0, loc)
	start := time.Date(2026, 11, 28, 0, 0, 0, 0, loc)
	add := func(id, source, visitor, status, answer string, at time.Time, delay time.Duration) {
		t.Helper()
		_, err := store.database.Exec(`INSERT INTO human_requests(id,model,messages_json,status,mode,created_at,expires_at,source,guest_visitor_hash,answer_source,updated_at)
			VALUES(?, 'test', '[]', ?, 'async', ?, 0, ?, NULLIF(?,''), ?, ?)`, id, status, at.UnixMilli(), source, visitor, answer, at.Add(delay).UnixMilli())
		if err != nil {
			t.Fatal(err)
		}
	}
	add("before", "guest_chat", "returning", "answered", "human", start.Add(-time.Millisecond), time.Second)
	add("repeat1", "guest_chat", "returning", "answered", "human", start, 4*time.Second)
	add("repeat2", "guest_chat", "returning", "pending", "", now.Add(-20*time.Minute), 0)
	add("new", "guest_chat", "new", "answered", "guest_stop", now.Add(-15*time.Minute), time.Minute)
	add("old", "guest_chat", "", "answered", "guest_stop", now.Add(-10*time.Minute), 8*time.Second)
	add("api", "openai_chat", "", "expired", "", now.Add(-5*time.Minute), time.Minute)
	add("future", "guest_chat", "other", "pending", "", now.Add(time.Millisecond), 0)
	if _, err := store.database.Exec(`INSERT INTO human_stream_chunks(request_id, position,content,created_at) VALUES('new',1,'ok',?)`, now.Add(-15*time.Minute+2*time.Second).UnixMilli()); err != nil {
		t.Fatal(err)
	}
	r, err := store.Analytics(ctx, now, 7)
	if err != nil {
		t.Fatal(err)
	}
	if r.Requests != 5 || r.Visitors != 2 || r.ReturningVisitors != 1 || r.UnidentifiedGuestRequests != 1 || r.Sources["guest_chat"] != 4 ||
		r.Outcomes["answered"] != 1 || r.Outcomes["stopped"] != 2 || r.Outcomes["pending"] != 1 || r.Outcomes["expired"] != 1 ||
		r.FirstReplySamples != 2 || r.MedianFirstReplyMS == nil || *r.MedianFirstReplyMS != 3000 {
		t.Fatalf("summary: %+v", r)
	}
	if len(r.Trend) != 7 || r.Trend[0].Visitors != 1 || r.Trend[6].Visitors != 2 || r.Trend[3].Requests != 0 || r.Trend[6].UnidentifiedGuestRequests != 1 {
		t.Fatalf("trend: %+v", r.Trend)
	}
	today, err := store.Analytics(ctx, now, 1)
	if err != nil || len(today.Trend) != 13 || today.Trend[11].Requests != 4 || today.Trend[12].Requests != 0 {
		t.Fatalf("hourly: %+v %v", today, err)
	}
	empty, err := store.Analytics(ctx, start.AddDate(0, -1, 0), 30)
	if err != nil || len(empty.Trend) != 30 || empty.Requests != 0 || empty.MedianFirstReplyMS != nil {
		t.Fatalf("empty: %+v %v", empty, err)
	}
}
