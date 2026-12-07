package httpapi

import (
	"encoding/json"
	"fmt"
	"net/http"
	"time"

	"closeai/internal/application"
	"closeai/internal/domain"
)

func (server *Server) followTextStream(w http.ResponseWriter, r *http.Request, item domain.HumanRequest, send func(string)) (domain.HumanRequest, error) {
	ctx := r.Context()
	position := 0
	lastClientTouch := time.Now()
	lastKeepalive := lastClientTouch
	deadline := time.NewTimer(server.service.ResponseTimeout())
	defer deadline.Stop()
	ticker := time.NewTicker(server.service.PollInterval())
	defer ticker.Stop()
	for {
		status, count, err := server.service.RequestProgress(ctx, item.ID)
		if err != nil {
			return item, err
		}
		if status == domain.StatusExpired {
			return item, application.ErrResponseTimeout
		}
		if count > position {
			chunks, err := server.service.ListChunks(ctx, item.ID, position)
			if err != nil {
				return item, err
			}
			for _, chunk := range chunks {
				send(chunk.Content)
				position = chunk.Position
			}
		}
		if status == domain.StatusAnswered {
			item, err = server.service.GetRequest(ctx, item.ID)
			if err == nil && position == 0 && item.Answer != "" {
				send(item.Answer)
			}
			return item, err
		}
		if time.Since(lastClientTouch) >= 5*time.Second {
			_ = server.service.TouchClient(ctx, item.ID)
			lastClientTouch = time.Now()
		}
		if time.Since(lastKeepalive) >= 10*time.Second {
			_, _ = fmt.Fprint(w, ": waiting for human response\n\n")
			_ = http.NewResponseController(w).Flush()
			lastKeepalive = time.Now()
		}
		select {
		case <-ctx.Done():
			return item, ctx.Err()
		case <-deadline.C:
			_, err = server.service.SettleTimeout(ctx, item.ID)
			if err != nil {
				return item, err
			}
		case <-ticker.C:
		}
	}
}

func startSSE(w http.ResponseWriter) (http.Flusher, bool) {
	flusher, ok := w.(http.Flusher)
	if !ok {
		writeJSON(w, 500, map[string]any{"error": "streaming unavailable"})
		return nil, false
	}
	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache")
	w.Header().Set("X-Accel-Buffering", "no")
	w.WriteHeader(200)
	return flusher, true
}

func writeNamedSSE(w http.ResponseWriter, event string, value any) {
	payload, _ := json.Marshal(value)
	_, _ = fmt.Fprintf(w, "event: %s\ndata: %s\n\n", event, payload)
}

func writeSSE(writer http.ResponseWriter, value any) {
	if value == "[DONE]" {
		_, _ = fmt.Fprint(writer, "data: [DONE]\n\n")
		return
	}
	payload, _ := json.Marshal(value)
	_, _ = fmt.Fprintf(writer, "data: %s\n\n", payload)
}
