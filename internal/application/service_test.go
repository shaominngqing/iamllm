package application

import (
	"context"
	"encoding/json"
	"errors"
	"path/filepath"
	"testing"
	"time"

	"closeai/internal/domain"
	"closeai/internal/repository/sqlite"
)

type interruptedAutoReply struct {
	*sqlite.Store
}

func (store interruptedAutoReply) AppendAutoChunk(ctx context.Context, id string, position int, content string, idle time.Duration) error {
	if position == 2 {
		return errors.New("interrupted write")
	}
	return store.Store.AppendAutoChunk(ctx, id, position, content, idle)
}

func TestAutoReplyResumesWithoutLosingWhitespace(t *testing.T) {
	ctx := context.Background()
	store, err := sqlite.Open(ctx, filepath.Join(t.TempDir(), "test.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer store.Close()
	request, err := domain.NewHumanRequest(domain.RequestInput{
		Model: "human", Messages: []domain.Message{{Role: "user", Content: json.RawMessage(`"hi"`)}},
	}, time.Hour)
	if err != nil {
		t.Fatal(err)
	}
	request.AutoReplyText = "abc   def\nhello world"
	request.AutoReplyRuleID = "rule"
	request.AutoReplyDueAt = time.Now().UnixMilli()
	if err := store.CreateRequest(ctx, request); err != nil {
		t.Fatal(err)
	}
	options := Options{StreamChunkChars: 3}
	if err := New(interruptedAutoReply{store}, options).processAutoReplies(ctx); err == nil {
		t.Fatal("failed write was ignored")
	}
	status, count, err := store.RequestProgress(ctx, request.ID)
	if err != nil || status != domain.StatusPending || count != 1 {
		t.Fatalf("after interruption: status=%s chunks=%d err=%v", status, count, err)
	}
	service := New(store, options)
	if err := service.processAutoReplies(ctx); err != nil {
		t.Fatal(err)
	}
	got, err := service.WaitForAnswer(ctx, request.ID)
	if err != nil || got.AnswerSource != "automation" || got.Answer != request.AutoReplyText {
		t.Fatalf("after resume: answer=%q source=%s err=%v", got.Answer, got.AnswerSource, err)
	}
}
