package httpapi

import (
	"net/http"

	"closeai/internal/domain"
	"closeai/internal/protocol"
)

func (server *Server) anthropicMessages(w http.ResponseWriter, r *http.Request) {
	var payload protocol.AnthropicRequest
	if !decodeJSON(w, r, &payload) {
		return
	}
	if payload.MaxTokens <= 0 {
		server.writeProtocolError(w, r, 400, "invalid_request_error", "max_tokens must be greater than zero")
		return
	}
	input, err := protocol.NormalizeAnthropic(payload)
	if err != nil {
		server.writeProtocolError(w, r, 400, "invalid_request_error", err.Error())
		return
	}
	input.APIKeyID = apiKeyID(r)
	item, err := server.service.CreateRequest(r.Context(), input)
	if err != nil {
		server.writeProtocolError(w, r, 400, "invalid_request_error", err.Error())
		return
	}
	w.Header().Set("request-id", item.ID)
	if payload.Stream {
		_ = server.service.TouchClient(r.Context(), item.ID)
		server.streamAnthropic(w, r, item)
		return
	}
	answered, err := server.service.WaitForAnswer(r.Context(), item.ID)
	if err != nil {
		server.handleWaitError(w, r, err)
		return
	}
	writeJSON(w, 200, protocol.AnthropicResponse(answered))
}

func (server *Server) anthropicCountTokens(w http.ResponseWriter, r *http.Request) {
	var payload protocol.AnthropicRequest
	if !decodeJSON(w, r, &payload) {
		return
	}
	input, err := protocol.NormalizeAnthropic(payload)
	if err != nil {
		server.writeProtocolError(w, r, 400, "invalid_request_error", err.Error())
		return
	}
	writeJSON(w, 200, map[string]any{"input_tokens": protocol.RoughTokens(input.Messages)})
}

func (server *Server) streamAnthropic(w http.ResponseWriter, r *http.Request, item domain.HumanRequest) {
	flusher, ok := startSSE(w)
	if !ok {
		return
	}
	writeNamedSSE(w, "message_start", map[string]any{"type": "message_start", "message": map[string]any{"id": item.ID, "type": "message", "role": "assistant", "model": item.Model, "content": []any{}, "stop_reason": nil, "stop_sequence": nil, "usage": map[string]any{"input_tokens": protocol.RoughTokens(item.Messages), "output_tokens": 0}}})
	writeNamedSSE(w, "content_block_start", map[string]any{"type": "content_block_start", "index": 0, "content_block": map[string]any{"type": "text", "text": ""}})
	flusher.Flush()
	current, err := server.followTextStream(w, r, item, func(value string) {
		writeNamedSSE(w, "content_block_delta", map[string]any{"type": "content_block_delta", "index": 0, "delta": map[string]any{"type": "text_delta", "text": value}})
		flusher.Flush()
	})
	if err != nil {
		return
	}
	writeNamedSSE(w, "content_block_stop", map[string]any{"type": "content_block_stop", "index": 0})
	stop := "end_turn"
	if current.Response != nil && len(current.Response.ToolCalls) > 0 {
		stop = "tool_use"
		for index, call := range current.Response.ToolCalls {
			writeNamedSSE(w, "content_block_start", map[string]any{"type": "content_block_start", "index": index + 1, "content_block": map[string]any{"type": "tool_use", "id": call.ID, "name": call.Function.Name, "input": map[string]any{}}})
			writeNamedSSE(w, "content_block_delta", map[string]any{"type": "content_block_delta", "index": index + 1, "delta": map[string]any{"type": "input_json_delta", "partial_json": call.Function.Arguments}})
			writeNamedSSE(w, "content_block_stop", map[string]any{"type": "content_block_stop", "index": index + 1})
		}
	}
	writeNamedSSE(w, "message_delta", map[string]any{"type": "message_delta", "delta": map[string]any{"stop_reason": stop, "stop_sequence": nil}, "usage": map[string]any{"output_tokens": max(1, len([]rune(current.Answer))/4)}})
	writeNamedSSE(w, "message_stop", map[string]any{"type": "message_stop"})
	flusher.Flush()
}
