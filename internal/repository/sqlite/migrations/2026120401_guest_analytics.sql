ALTER TABLE human_requests ADD COLUMN guest_visitor_hash TEXT;
CREATE INDEX idx_requests_created ON human_requests(created_at);
CREATE INDEX idx_requests_guest_history ON human_requests(guest_visitor_hash, created_at)
WHERE guest_visitor_hash IS NOT NULL;
