CREATE TABLE reply_files (
    request_id TEXT NOT NULL REFERENCES human_requests(id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    mime_type TEXT NOT NULL,
    data BLOB NOT NULL,
    PRIMARY KEY(request_id, position)
);
