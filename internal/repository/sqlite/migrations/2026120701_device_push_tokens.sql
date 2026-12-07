CREATE TABLE device_push_tokens (
    device_id TEXT PRIMARY KEY REFERENCES admin_devices(id) ON DELETE CASCADE,
    token TEXT NOT NULL UNIQUE
);
