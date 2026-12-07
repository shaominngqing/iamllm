package httpapi

import (
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"mime"
	"net/http"
	"path/filepath"
	"strconv"
	"strings"
	"unicode"
	"unicode/utf8"

	"closeai/internal/domain"
	"closeai/internal/repository"
	"github.com/google/uuid"
)

// A browser owns its messages through a private random token. The public client
// ID is also the idempotency key, so reconnecting never enqueues a second copy.
func guestRequestID(visitor, message string) string {
	return fmt.Sprintf("guest_%x", sha256.Sum256([]byte(visitor+"/"+message)))
}

type uploadFile struct {
	Name string `json:"name"`
	Data []byte `json:"data"`
}

func parseUploads(files []uploadFile) ([]domain.ReplyFile, error) {
	if len(files) > 8 {
		return nil, errors.New("一次最多发送 8 个附件")
	}
	result := make([]domain.ReplyFile, 0, len(files))
	total := 0
	for _, f := range files {
		total += len(f.Data)
		name := filepath.Base(strings.TrimSpace(strings.ReplaceAll(f.Name, "\\", "/")))
		if total > 8<<20 || name == "." || name == ".." || name == "/" || utf8.RuneCountInString(name) > 255 || strings.IndexFunc(name, unicode.IsControl) >= 0 {
			return nil, errors.New("附件总大小上限为 8 MB，请检查文件名")
		}
		kind := http.DetectContentType(f.Data)
		if kind == "application/zip" || kind == "application/octet-stream" {
			if ext := mime.TypeByExtension(strings.ToLower(filepath.Ext(name))); ext != "" && !strings.HasPrefix(ext, "image/") {
				kind = strings.Split(ext, ";")[0]
			}
		}
		result = append(result, domain.ReplyFile{Name: name, MediaType: kind, Data: f.Data})
	}
	return result, nil
}

func (server *Server) replyFile(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	if strings.HasPrefix(r.URL.Path, "/chat/") {
		visitor := bearerToken(r)
		if uuid.Validate(visitor) != nil || uuid.Validate(id) != nil {
			http.NotFound(w, r)
			return
		}
		id = guestRequestID(visitor, id)
	}
	index, err := strconv.Atoi(r.PathValue("index"))
	if err != nil {
		http.NotFound(w, r)
		return
	}
	f, err := server.service.GetReplyFile(r.Context(), id, index)
	if err != nil {
		server.writeRepositoryError(w, r, err)
		return
	}
	w.Header().Set("Content-Type", f.MediaType)
	w.Header().Set("Content-Disposition", "attachment")
	w.Header().Set("Cache-Control", "private, no-store")
	w.Header().Set("Content-Security-Policy", "sandbox; default-src 'none'")
	_, _ = w.Write(f.Data)
}

func (server *Server) guestMessage(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	visitor, message := bearerToken(r), r.PathValue("id")
	if uuid.Validate(visitor) != nil || uuid.Validate(message) != nil {
		writeAdminError(w, 400, "invalid_identifier", "访客凭据或消息编号无效")
		return
	}
	id := guestRequestID(visitor, message)
	if r.Method == http.MethodPatch {
		var stop struct {
			VisibleChars *int `json:"visible_chars"`
		}
		if !decodeJSON(w, r, &stop) {
			return
		}
		if stop.VisibleChars == nil || *stop.VisibleChars < 0 {
			writeAdminError(w, 400, "invalid_visible_chars", "缺少有效的已显示字符数")
			return
		}
		item, err := server.service.StopGuestReply(r.Context(), id, *stop.VisibleChars)
		if err != nil {
			server.writeRepositoryError(w, r, err)
			return
		}
		writeGuestReply(w, item, message)
		return
	}
	status, count, err := server.service.RequestProgress(r.Context(), id)
	if err == nil {
		if r.Method == http.MethodPost {
			writeJSON(w, 200, map[string]any{"status": status})
			return
		}
		if status == domain.StatusPending {
			_ = server.service.TouchClient(r.Context(), id)
		}
		answer := ""
		if status == domain.StatusAnswered {
			item, err := server.service.GetRequest(r.Context(), id)
			if err != nil {
				server.internalError(w, r, err)
				return
			}
			writeGuestReply(w, item, message)
			return
		}
		if count > 0 {
			chunks, err := server.service.ListChunks(r.Context(), id, 0)
			if err != nil {
				server.internalError(w, r, err)
				return
			}
			var buf strings.Builder
			for _, chunk := range chunks {
				buf.WriteString(chunk.Content)
			}
			answer = buf.String()
		}
		writeJSON(w, 200, map[string]any{"status": status, "answer": answer})
		return
	}
	if !errors.Is(err, repository.ErrNotFound) {
		server.internalError(w, r, err)
		return
	}
	if r.Method == http.MethodGet {
		http.NotFound(w, r)
		return
	}
	var payload struct {
		Nickname string       `json:"nickname"`
		Text     string       `json:"text"`
		Previous string       `json:"previous"`
		Files    []uploadFile `json:"files"`
	}
	if !decodeJSON(w, r, &payload) {
		return
	}
	name := strings.TrimSpace(payload.Nickname)
	text := strings.TrimSpace(payload.Text)
	if name == "" || utf8.RuneCountInString(name) > 24 || strings.IndexFunc(name, unicode.IsControl) >= 0 || len(text) > 64000 || (text == "" && len(payload.Files) == 0) || len(payload.Files) > 8 {
		writeAdminError(w, 400, "invalid_message", "请填写昵称，并发送文字或最多 8 个附件")
		return
	}
	messages := []domain.Message{}
	if payload.Previous != "" {
		previous, err := server.service.GetRequest(r.Context(), guestRequestID(visitor, payload.Previous))
		if err != nil {
			server.writeRepositoryError(w, r, err)
			return
		}
		messages = visibleMessages(previous.ID, previous.Messages)
		if previous.Response != nil && (previous.AnswerSource != domain.AnswerSourceGuestStop || previous.Answer != "") {
			messages = append(messages, domain.Message{Role: "assistant", Content: previous.Response.Content})
		} else if previous.Answer != "" {
			answer, _ := json.Marshal(previous.Answer)
			messages = append(messages, domain.Message{Role: "assistant", Content: answer})
		}
		if len(messages) > 80 {
			messages = messages[len(messages)-80:]
		}
	}
	parts := []map[string]any{}
	if text != "" {
		parts = append(parts, map[string]any{"type": "text", "text": text})
	}
	files, err := parseUploads(payload.Files)
	if err != nil {
		writeAdminError(w, 400, "invalid_attachment", err.Error())
		return
	}
	for _, file := range files {
		filename, mime := file.Name, file.MediaType
		url := "data:" + mime + ";base64," + base64.StdEncoding.EncodeToString(file.Data)
		switch mime {
		case "image/jpeg", "image/png", "image/gif", "image/webp":
			parts = append(parts, map[string]any{"type": "image_url", "filename": filename, "image_url": map[string]string{"url": url}})
		default:
			parts = append(parts, map[string]any{"type": "file", "file": map[string]string{"url": url, "filename": filename, "mime_type": mime}})
		}
	}
	content, _ := json.Marshal(parts)
	messages = append(messages, domain.Message{Role: "user", Name: name, Content: content})
	_, err = server.service.CreateRequest(r.Context(), domain.RequestInput{GuestRequestID: id, GuestVisitorHash: fmt.Sprintf("%x", sha256.Sum256([]byte("closeai/visitor/"+visitor))), Model: server.config.ModelName, Messages: messages, Source: "guest_chat", Mode: "async", Stream: true})
	if err != nil {
		// A retry can overlap the original insertion. Both refer to the same row.
		if _, _, lookupErr := server.service.RequestProgress(r.Context(), id); lookupErr != nil {
			server.internalError(w, r, err)
			return
		}
	}
	writeJSON(w, http.StatusAccepted, map[string]string{"status": "pending"})
}

func writeGuestReply(w http.ResponseWriter, item domain.HumanRequest, message string) {
	status := string(item.Status)
	if item.AnswerSource == domain.AnswerSourceGuestStop {
		status = "stopped"
	}
	var replyParts []map[string]any
	if item.Response != nil && json.Unmarshal(item.Response.Content, &replyParts) == nil {
		for _, part := range replyParts {
			var entry map[string]any
			if part["type"] == "image_url" {
				entry, _ = part["image_url"].(map[string]any)
			} else {
				entry, _ = part["file"].(map[string]any)
			}
			if entry != nil {
				path, _ := entry["url"].(string)
				entry["url"] = strings.Replace(path, "/admin/api/v1/requests/"+item.ID+"/", "/chat/api/messages/"+message+"/", 1)
			}
		}
	}
	writeJSON(w, 200, map[string]any{"status": status, "answer": item.Answer, "reply_parts": replyParts})
}
