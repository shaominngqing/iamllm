package httpapi

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"closeai/internal/application"
	"closeai/internal/config"
	"closeai/internal/domain"
	"closeai/internal/repository/sqlite"
	"github.com/google/uuid"
)

func TestGuestAttachmentDeliveryAndOwnership(t *testing.T) {
	ctx := context.Background()
	store, err := sqlite.Open(ctx, filepath.Join(t.TempDir(), "guest.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer store.Close()
	service := application.New(store, application.Options{JobTTL: time.Hour})
	server := New(config.Config{ModelName: "closeai"}, service, nil, slog.New(slog.NewTextHandler(io.Discard, nil)))
	visitor, message := uuid.NewString(), uuid.NewString()
	call := func(method, owner, body string, want int) *httptest.ResponseRecorder {
		t.Helper()
		r := httptest.NewRequest(method, "/chat/api/messages/"+message, strings.NewReader(body))
		r.Header.Set("Authorization", "Bearer "+owner)
		w := httptest.NewRecorder()
		server.Handler().ServeHTTP(w, r)
		if w.Code != want {
			t.Fatalf("%s: got %d, want %d (%s)", method, w.Code, want, w.Body)
		}
		return w
	}
	payload := `{"nickname":"小满","files":[{"name":"notes.txt","data":"aGk="}]}`
	call("POST", visitor, payload, 202)
	call("POST", visitor, payload, 200)
	call("GET", uuid.NewString(), "", 404)
	if _, err = store.ExpireDue(ctx, time.Now().Add(48*time.Hour).Unix()); err != nil {
		t.Fatal(err)
	}
	rows, err := service.ListRequests(ctx, domain.StatusPending, 20, 0, "")
	if err != nil || len(rows) != 1 || !strings.Contains(rows[0].Preview, "小满") {
		t.Fatalf("unexpected queue: %v %v", rows, err)
	}
	item, err := service.GetRequest(ctx, rows[0].ID)
	if err != nil {
		t.Fatal(err)
	}
	messages := visibleMessages(item.ID, item.Messages)
	if len(messages) != 1 || messages[0].Name != "小满" || !strings.Contains(string(messages[0].Content), "/attachments/0/0") {
		t.Fatalf("attachment lost: %v", messages)
	}
	if _, _, err := service.AppendChunk(ctx, item.ID, "test", "已收到"); err != nil {
		t.Fatal(err)
	}
	if _, err := service.CompleteRequest(ctx, item.ID, domain.ReplyUpload{Text: "，请查收", Files: []domain.ReplyFile{{Name: "答复.txt", MediaType: "text/plain", Data: []byte("附件正文")}}}); err != nil {
		t.Fatal(err)
	}
	var reply struct {
		Answer string
		Parts  []map[string]any `json:"reply_parts"`
	}
	if err = json.Unmarshal(call("GET", visitor, "", 200).Body.Bytes(), &reply); err != nil || reply.Answer != "已收到，请查收" || len(reply.Parts) != 2 {
		t.Fatalf("reply: %v %v", reply, err)
	}
	lateStop := call("PATCH", visitor, `{"visible_chars":0}`, 200)
	if lateStop.Body.String() != call("GET", visitor, "", 200).Body.String() || !strings.Contains(lateStop.Body.String(), `"status":"answered"`) || !strings.Contains(lateStop.Body.String(), "已收到，请查收") {
		t.Fatalf("a late stop changed the completed reply: %s", lateStop.Body)
	}
	path := reply.Parts[1]["file"].(map[string]any)["url"].(string)
	if path != "/chat/api/messages/"+message+"/reply-files/0" {
		t.Fatal(path)
	}
	for _, owner := range []string{visitor, uuid.NewString()} {
		req := httptest.NewRequest("GET", path, nil)
		req.Header.Set("Authorization", "Bearer "+owner)
		w := httptest.NewRecorder()
		server.Handler().ServeHTTP(w, req)
		if owner == visitor && (w.Code != 200 || w.Body.String() != "附件正文") || owner != visitor && w.Code != 404 {
			t.Fatalf("attachment ownership: %d", w.Code)
		}
	}
}

func TestLegacyFileOnlyMessageIsVisible(t *testing.T) {
	got := visibleMessages("req_old", []domain.Message{{Role: "user", Content: json.RawMessage(`[{"type":"file","file":{"filename":"旧文件.txt","url":"data:text/plain;base64,aGk="}}]`)}})
	if len(got) != 1 || !strings.Contains(string(got[0].Content), "/attachments/0/0") {
		t.Fatalf("lost file: %v", got)
	}
}

func TestGuestStopsReplyAndContinues(t *testing.T) {
	ctx := context.Background()
	store, err := sqlite.Open(ctx, filepath.Join(t.TempDir(), "stop.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer store.Close()
	const admin = "test-admin"
	service := application.New(store, application.Options{})
	control := application.NewControl(store, application.ControlOptions{AdminToken: admin})
	handler := New(config.Config{ModelName: "closeai"}, service, control, slog.New(slog.NewTextHandler(io.Discard, nil))).Handler()

	for _, tc := range []struct {
		name    string
		chunks  []string
		visible int
		want    string
	}{
		{"while waiting", nil, 0, ""},
		{"before first displayed character", []string{"尚未显示"}, 0, ""},
		{"mid chunk", []string{"甲", "🙂乙丙", "下一段"}, 3, "甲🙂乙"},
		{"after full chunk", []string{"甲乙", "丙"}, 2, "甲乙"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			call := func(method, path, token, body string, want int) map[string]any {
				t.Helper()
				r := httptest.NewRequest(method, path, strings.NewReader(body))
				r.Header.Set("Authorization", "Bearer "+token)
				w := httptest.NewRecorder()
				handler.ServeHTTP(w, r)
				if w.Code != want {
					t.Fatalf("%s %s: %d, want %d: %s", method, path, w.Code, want, w.Body)
				}
				var data map[string]any
				if err := json.Unmarshal(w.Body.Bytes(), &data); err != nil {
					t.Fatal(err)
				}
				return data
			}
			visitor, first := uuid.NewString(), uuid.NewString()
			guest := "/chat/api/messages/" + first
			desk := "/admin/api/v1/requests/" + guestRequestID(visitor, first)
			call("POST", guest, visitor, `{"nickname":"访客","text":"第一条"}`, 202)
			for i, chunk := range tc.chunks {
				call("POST", desk+"/chunks", admin, fmt.Sprintf(`{"chunk_id":"%d","content":%q}`, i, chunk), 201)
			}
			call("PUT", desk+"/draft", admin, `{"content":"未发出的草稿"}`, 200)
			call("GET", guest, visitor, "", 200)
			call("PATCH", guest, uuid.NewString(), `{"visible_chars":0}`, 404)
			call("PATCH", guest, visitor, `{"visible_chars":-1}`, 400)
			stopped := call("PATCH", guest, visitor, fmt.Sprintf(`{"visible_chars":%d}`, tc.visible), 200)
			retry := call("PATCH", guest, visitor, `{"visible_chars":0}`, 200)
			saved := call("GET", guest, visitor, "", 200)
			for _, reply := range []map[string]any{stopped, retry, saved} {
				if reply["answer"] != tc.want || reply["status"] != "stopped" {
					t.Fatalf("guest reply: %v", reply)
				}
			}
			detail := call("GET", desk, admin, "", 200)
			if detail["answer_source"] != domain.AnswerSourceGuestStop || detail["answer"] != tc.want || detail["status"] != "answered" || detail["client_online"] != false || detail["draft"] != "" {
				t.Fatalf("operator detail: %v", detail)
			}
			chunks := detail["stream_chunks"].([]any)
			var kept strings.Builder
			for _, value := range chunks {
				kept.WriteString(value.(map[string]any)["content"].(string))
			}
			if kept.String() != tc.want || detail["stream_chunk_count"] != float64(len(chunks)) {
				t.Fatalf("operator stream: %v", chunks)
			}
			call("POST", desk+"/chunks", admin, `{"content":"迟到的回复"}`, 409)
			call("POST", desk+"/answer", admin, `{"content":"整段回复"}`, 409)
			call("POST", desk+"/complete", admin, `{"files":[{"name":"晚到.txt","data":"aGk="}]}`, 409)
			call("PUT", desk+"/draft", admin, `{"content":"草稿"}`, 409)
			second := uuid.NewString()
			call("POST", "/chat/api/messages/"+second, visitor, fmt.Sprintf(`{"nickname":"访客","text":"下一条","previous":%q}`, first), 202)
			next := call("GET", "/admin/api/v1/requests/"+guestRequestID(visitor, second), admin, "", 200)
			history := next["messages"].([]any)
			if tc.want == "" && len(history) != 2 || tc.want != "" && (len(history) != 3 || history[1].(map[string]any)["content"] != tc.want) {
				t.Fatalf("follow-up history: %v", history)
			}
		})
	}
}
