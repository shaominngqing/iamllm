package httpapi

import (
	"encoding/json"
	"errors"
	"net/http"
	"strings"

	"closeai/internal/domain"
	"closeai/internal/protocol"
	"closeai/internal/repository"
)

func (server *Server) responses(w http.ResponseWriter, r *http.Request) {
	var payload protocol.ResponsesRequest
	if !decodeJSON(w, r, &payload) {
		return
	}
	input, err := protocol.NormalizeResponses(payload)
	if err != nil {
		server.writeProtocolError(w, r, 400, "invalid_request_error", err.Error())
		return
	}
	input.APIKeyID = apiKeyID(r)
	if payload.PreviousResponseID != "" {
		previous, err := server.service.GetRequest(r.Context(), payload.PreviousResponseID)
		if err != nil {
			server.writeProtocolError(w, r, 404, "not_found_error", "Previous response not found")
			return
		}
		if !requestOwnedBy(r, previous) {
			server.writeProtocolError(w, r, 404, "not_found_error", "Previous response not found")
			return
		}
		if previous.Status != domain.StatusAnswered {
			server.writeProtocolError(w, r, 409, "invalid_request_error", "Previous response has not completed yet")
			return
		}
		history := append([]domain.Message{}, previous.Messages...)
		response := previous.Response
		if response == nil {
			response = domain.TextResponse(previous.Answer)
		}
		encoded, _ := json.Marshal(response.Content)
		history = append(history, domain.Message{Role: "assistant", Content: encoded})
		input.Messages = append(history, input.Messages...)
	}
	item, err := server.service.CreateRequest(r.Context(), input)
	if err != nil {
		server.writeProtocolError(w, r, 400, "invalid_request_error", err.Error())
		return
	}
	w.Header().Set("X-Human-Request-ID", item.ID)
	if payload.Background {
		writeJSON(w, 200, map[string]any{"id": item.ID, "object": "response", "created_at": item.CreatedAt / 1000, "status": string(item.Status), "model": item.Model, "output": []any{}})
		return
	}
	if payload.Stream {
		_ = server.service.TouchClient(r.Context(), item.ID)
		server.streamResponses(w, r, item)
		return
	}
	answered, err := server.service.WaitForAnswer(r.Context(), item.ID)
	if err != nil {
		server.handleWaitError(w, r, err)
		return
	}
	writeJSON(w, 200, protocol.OpenAIResponse(answered))
}

func (server *Server) responseStatus(w http.ResponseWriter, r *http.Request) {
	item, err := server.service.GetRequest(r.Context(), r.PathValue("id"))
	if errors.Is(err, repository.ErrNotFound) {
		server.writeProtocolError(w, r, 404, "not_found_error", "Response not found")
		return
	}
	if err != nil {
		server.internalError(w, r, err)
		return
	}
	if !requestOwnedBy(r, item) {
		server.writeProtocolError(w, r, 404, "not_found_error", "Response not found")
		return
	}
	if item.Status == domain.StatusAnswered {
		writeJSON(w, 200, protocol.OpenAIResponse(item))
		return
	}
	writeJSON(w, 200, map[string]any{"id": item.ID, "object": "response", "created_at": item.CreatedAt / 1000, "status": string(item.Status), "model": item.Model, "output": []any{}})
}

func (server *Server) streamResponses(w http.ResponseWriter, r *http.Request, item domain.HumanRequest) {
	flusher, ok := startSSE(w)
	if !ok {
		return
	}
	created := map[string]any{"id": item.ID, "object": "response", "created_at": item.CreatedAt / 1000, "status": "in_progress", "model": item.Model, "output": []any{}}
	writeNamedSSE(w, "response.created", map[string]any{"type": "response.created", "response": created})
	writeNamedSSE(w, "response.in_progress", map[string]any{"type": "response.in_progress", "response": created})
	outputIndex := 0
	messageID := "msg_" + strings.TrimPrefix(item.ID, "resp_")
	writeNamedSSE(w, "response.output_item.added", map[string]any{"type": "response.output_item.added", "output_index": outputIndex, "item": map[string]any{"id": messageID, "type": "message", "status": "in_progress", "role": "assistant", "content": []any{}}})
	writeNamedSSE(w, "response.content_part.added", map[string]any{"type": "response.content_part.added", "item_id": messageID, "output_index": outputIndex, "content_index": 0, "part": map[string]any{"type": "output_text", "text": "", "annotations": []any{}}})
	flusher.Flush()
	current, err := server.followTextStream(w, r, item, func(value string) {
		writeNamedSSE(w, "response.output_text.delta", map[string]any{"type": "response.output_text.delta", "item_id": messageID, "output_index": 0, "content_index": 0, "delta": value})
		flusher.Flush()
	})
	if err != nil {
		return
	}
	if current.Response != nil && len(current.Response.ToolCalls) > 0 {
		for _, call := range current.Response.ToolCalls {
			writeNamedSSE(w, "response.output_item.added", map[string]any{"type": "response.output_item.added", "output_index": outputIndex, "item": map[string]any{"type": "function_call", "id": "fc_" + call.ID, "call_id": call.ID, "name": call.Function.Name, "arguments": "", "status": "in_progress"}})
			writeNamedSSE(w, "response.function_call_arguments.delta", map[string]any{"type": "response.function_call_arguments.delta", "item_id": "fc_" + call.ID, "output_index": outputIndex, "delta": call.Function.Arguments})
			writeNamedSSE(w, "response.function_call_arguments.done", map[string]any{"type": "response.function_call_arguments.done", "item_id": "fc_" + call.ID, "output_index": outputIndex, "arguments": call.Function.Arguments})
			outputIndex++
		}
	}
	text := ""
	if current.Response != nil {
		text = current.Response.Text()
	}
	writeNamedSSE(w, "response.output_text.done", map[string]any{"type": "response.output_text.done", "item_id": messageID, "output_index": 0, "content_index": 0, "text": text})
	writeNamedSSE(w, "response.content_part.done", map[string]any{"type": "response.content_part.done", "item_id": messageID, "output_index": 0, "content_index": 0, "part": map[string]any{"type": "output_text", "text": text, "annotations": []any{}}})
	writeNamedSSE(w, "response.output_item.done", map[string]any{"type": "response.output_item.done", "output_index": 0, "item": map[string]any{"id": messageID, "type": "message", "status": "completed", "role": "assistant", "content": []any{map[string]any{"type": "output_text", "text": text, "annotations": []any{}}}}})
	writeNamedSSE(w, "response.completed", map[string]any{"type": "response.completed", "response": protocol.OpenAIResponse(current)})
	flusher.Flush()
}
