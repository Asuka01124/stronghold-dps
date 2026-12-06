CREATE TABLE shares (
  code TEXT PRIMARY KEY CHECK (length(code) = 16 AND code NOT GLOB '*[^A-Za-z0-9]*'),
  payload TEXT NOT NULL UNIQUE CHECK (length(payload) BETWEEN 4 AND 4096)
) STRICT;
