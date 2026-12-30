CREATE TABLE clients(id serial PRIMARY KEY, name text NOT NULL, key_hash text UNIQUE NOT NULL,
  algorithm text NOT NULL, rate_limit int NOT NULL, window_ms int NOT NULL);
CREATE TABLE request_logs(client_id int REFERENCES clients(id), service text, status int,
  latency_ms real, created_at timestamptz DEFAULT now());
CREATE INDEX ON request_logs(client_id, created_at);
