package httpapi

import (
	"errors"
	"net/http"

	"closeai/internal/domain"
	"closeai/internal/repository"
)

func (server *Server) createJob(w http.ResponseWriter, r *http.Request) {
	var payload chatCompletionRequest
	if !decodeJSON(w, r, &payload) {
		return
	}
	input := payload.normalize()
	input.Mode = "async"
	input.IDPrefix = "job"
	input.Source = "human_job"
	input.APIKeyID = apiKeyID(r)
	if err := input.Validate(); err != nil {
		server.writeProtocolError(w, r, 400, "invalid_request_error", err.Error())
		return
	}
	item, err := server.service.CreateRequest(r.Context(), input)
	if err != nil {
		server.internalError(w, r, err)
		return
	}
	writeJSON(w, 202, map[string]any{"id": item.ID, "object": "human.job", "status": item.Status, "created_at": item.CreatedAt / 1000, "expires_at": item.ExpiresAt})
}

func (server *Server) getJob(w http.ResponseWriter, r *http.Request) {
	item, err := server.service.GetRequest(r.Context(), r.PathValue("id"))
	if errors.Is(err, repository.ErrNotFound) {
		server.writeProtocolError(w, r, 404, "not_found_error", "Job not found")
		return
	}
	if err != nil {
		server.internalError(w, r, err)
		return
	}
	if !requestOwnedBy(r, item) {
		server.writeProtocolError(w, r, 404, "not_found_error", "Job not found")
		return
	}
	result := map[string]any{"id": item.ID, "object": "human.job", "status": item.Status, "created_at": item.CreatedAt / 1000, "expires_at": item.ExpiresAt}
	if item.Status == domain.StatusAnswered {
		result["response"] = chatCompletion(item)
	}
	writeJSON(w, 200, result)
}
