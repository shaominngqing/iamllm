package httpapi

import (
	"context"
	"encoding/json"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"closeai/internal/application"
	"closeai/internal/domain"
	"closeai/internal/repository/sqlite"
)

func TestGeminiStreamSendsEachPartOnce(t *testing.T) {
	ctx := context.Background()
	store, err := sqlite.Open(ctx, filepath.Join(t.TempDir(), "test.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer store.Close()
	service := application.New(store, application.Options{ResponseTimeout: time.Second})
	server := Server{service: service}
	for _, mode := range []string{"direct", "chunks", "tool"} {
		t.Run(mode, func(t *testing.T) {
			item, err := service.CreateRequest(ctx, domain.RequestInput{
				Model: "human", Messages: []domain.Message{{Role: "user", Content: json.RawMessage(`"hi"`)}},
			})
			if err != nil {
				t.Fatal(err)
			}
			want := "hello world"
			switch mode {
			case "chunks":
				for _, part := range []string{"hello ", "world"} {
					if _, _, err := service.AppendChunk(ctx, item.ID, "", part); err != nil {
						t.Fatal(err)
					}
				}
				_, err = service.CompleteRequest(ctx, item.ID, domain.ReplyUpload{})
			case "tool":
				want = ""
				_, err = service.AnswerTool(ctx, item.ID, "lookup", map[string]any{})
			default:
				_, err = service.AnswerRequest(ctx, item.ID, want)
			}
			if err != nil {
				t.Fatal(err)
			}
			recorder := httptest.NewRecorder()
			server.streamGemini(recorder, httptest.NewRequest("POST", "/", nil), item)
			var text, finish string
			var calls int
			for _, frame := range strings.Split(strings.TrimSpace(recorder.Body.String()), "\n\n") {
				var event struct {
					Candidates []struct {
						Content struct {
							Parts []struct {
								Text         string
								FunctionCall *struct{ Name string }
							}
						}
						FinishReason string
					}
					UsageMetadata *struct{ TotalTokenCount int }
				}
				if err := json.Unmarshal([]byte(strings.TrimPrefix(frame, "data: ")), &event); err != nil {
					t.Fatal(err)
				}
				candidate := event.Candidates[0]
				finish = candidate.FinishReason
				for _, part := range candidate.Content.Parts {
					text += part.Text
					if part.FunctionCall != nil && part.FunctionCall.Name == "lookup" {
						calls++
					}
				}
				if finish == "STOP" && (event.UsageMetadata == nil || event.UsageMetadata.TotalTokenCount == 0) {
					t.Fatal("terminal frame omitted usage")
				}
			}
			if text != want || finish != "STOP" || (mode == "tool" && calls != 1) {
				t.Fatalf("text=%q finish=%s tool calls=%d", text, finish, calls)
			}
		})
	}
}
