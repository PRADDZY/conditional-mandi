CREATE TABLE ai_runs (
  id uuid PRIMARY KEY,
  workspace_id uuid NOT NULL REFERENCES workspaces ON DELETE CASCADE,
  actor_id uuid NOT NULL REFERENCES actors,
  task text NOT NULL CHECK (task IN ('extract','recommend')),
  model text NOT NULL,
  prompt_version text NOT NULL,
  input_revision text NOT NULL,
  status text NOT NULL CHECK (status IN ('running','validated','failed')),
  started_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  elapsed_ms integer
);

CREATE INDEX ai_by_workspace_time ON ai_runs (workspace_id, started_at);
