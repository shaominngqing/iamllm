package httpapi

import (
	"net/http"
	"strings"

	"closeai/internal/domain"
	"closeai/internal/protocol"
)

func (server *Server) geminiGenerate(w http.ResponseWriter, r *http.Request) {
	action := r.PathValue("action")
	model, method, ok := strings.Cut(action, ":")
	if !ok {
		server.writeProtocolError(w, r, 404, "not_found", "Gemini method not found")
		return
	}
	stream := method == "streamGenerateContent"
	if method != "generateContent" && method != "streamGenerateContent" && method != "countTokens" {
		server.writeProtocolError(w, r, 404, "not_found", "Gemini method not found")
		return
	}
	var payload protocol.GeminiRequest
	if !decodeJSON(w, r, &payload) {
		return
	}
	input, err := protocol.NormalizeGemini(model, payload, stream)
	if err != nil {
		server.writeProtocolError(w, r, 400, "invalid_argument", err.Error())
		return
	}
	if method == "countTokens" {
		writeJSON(w, 200, map[string]any{"totalTokens": protocol.RoughTokens(input.Messages)})
		return
	}
	input.APIKeyID = apiKeyID(r)
	item, err := server.service.CreateRequest(r.Context(), input)
	if err != nil {
		server.writeProtocolError(w, r, 400, "invalid_argument", err.Error())
		return
	}
	if stream {
		_ = server.service.TouchClient(r.Context(), item.ID)
		server.streamGemini(w, r, item)
		return
	}
	answered, err := server.service.WaitForAnswer(r.Context(), item.ID)
	if err != nil {
		server.handleWaitError(w, r, err)
		return
	}
	writeJSON(w, 200, protocol.GeminiResponse(answered, true))
}

func (server *Server) streamGemini(w http.ResponseWriter, r *http.Request, item domain.HumanRequest) {
	flusher, ok := startSSE(w)
	if !ok {
		return
	}
	current, err := server.followTextStream(w, r, item, func(value string) {
		writeSSE(w, map[string]any{"candidates": []any{map[string]any{"content": map[string]any{"role": "model", "parts": []any{map[string]any{"text": value}}}, "index": 0}}})
		flusher.Flush()
	})
	if err != nil {
		return
	}
	writeSSE(w, protocol.GeminiResponse(current, false))
	flusher.Flush()
}
