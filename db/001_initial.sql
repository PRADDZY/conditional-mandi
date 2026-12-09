CREATE TABLE workspaces (
  id uuid PRIMARY KEY,
  name text NOT NULL,
  demo boolean NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE TABLE actors (
  id uuid PRIMARY KEY,
  workspace_id uuid NOT NULL REFERENCES workspaces ON DELETE CASCADE,
  name text NOT NULL,
  role text NOT NULL CHECK (role IN ('coordinator', 'farmer', 'buyer', 'reviewer')),
  demo_key text,
  UNIQUE (workspace_id, demo_key)
);

CREATE TABLE sessions (
  token_hash text PRIMARY KEY,
  actor_id uuid NOT NULL REFERENCES actors ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);

CREATE TABLE invites (
  token_hash text PRIMARY KEY,
  actor_id uuid NOT NULL REFERENCES actors ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);

CREATE TABLE lots (
  id uuid PRIMARY KEY,
  workspace_id uuid NOT NULL REFERENCES workspaces ON DELETE CASCADE,
  farmer_id uuid NOT NULL REFERENCES actors,
  version integer NOT NULL CHECK (version > 0),
  state text NOT NULL CHECK (state IN ('draft', 'active', 'withdrawn', 'handed_over'))
);

CREATE TABLE lot_versions (
  lot_id uuid NOT NULL REFERENCES lots ON DELETE CASCADE,
  version integer NOT NULL,
  terms jsonb NOT NULL,
  recorded_by uuid NOT NULL REFERENCES actors,
  understood_at timestamptz,
  confirmed_at timestamptz,
  PRIMARY KEY (lot_id, version)
);

CREATE TABLE offers (
  id uuid PRIMARY KEY,
  workspace_id uuid NOT NULL REFERENCES workspaces ON DELETE CASCADE,
  buyer_id uuid NOT NULL REFERENCES actors,
  terms jsonb NOT NULL
);

CREATE TABLE quotes (
  id uuid PRIMARY KEY,
  workspace_id uuid NOT NULL REFERENCES workspaces ON DELETE CASCADE,
  terms jsonb NOT NULL
);

CREATE TABLE buyer_reviews (
  workspace_id uuid NOT NULL REFERENCES workspaces ON DELETE CASCADE,
  buyer_id uuid NOT NULL REFERENCES actors,
  status text NOT NULL CHECK (status IN ('submitted', 'reviewed', 'rejected')),
  evidence text NOT NULL,
  scope text NOT NULL,
  reviewer_id uuid REFERENCES actors,
  reviewed_at timestamptz,
  expires_at timestamptz NOT NULL,
  PRIMARY KEY (workspace_id, buyer_id)
);

CREATE TABLE agreements (
  id uuid PRIMARY KEY,
  workspace_id uuid NOT NULL REFERENCES workspaces ON DELETE CASCADE,
  version integer NOT NULL CHECK (version > 0),
  state text NOT NULL CHECK (state IN ('open','invalid','in_transit','settling','closed')),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE TABLE revisions (
  agreement_id uuid NOT NULL REFERENCES agreements ON DELETE CASCADE,
  version integer NOT NULL,
  snapshot jsonb NOT NULL,
  PRIMARY KEY (agreement_id, version)
);

CREATE TABLE acceptances (
  agreement_id uuid NOT NULL,
  version integer NOT NULL,
  actor_id uuid NOT NULL REFERENCES actors,
  accepted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (agreement_id, version, actor_id),
  FOREIGN KEY (agreement_id, version) REFERENCES revisions ON DELETE CASCADE
);

CREATE TABLE reservations (
  agreement_id uuid NOT NULL,
  version integer NOT NULL,
  lot_id uuid NOT NULL REFERENCES lots ON DELETE CASCADE,
  active boolean NOT NULL DEFAULT true,
  expires_at timestamptz NOT NULL,
  PRIMARY KEY (agreement_id, version, lot_id),
  FOREIGN KEY (agreement_id, version) REFERENCES revisions ON DELETE CASCADE
);

CREATE UNIQUE INDEX one_active_reservation ON reservations (lot_id) WHERE active;

CREATE TABLE bookings (
  agreement_id uuid NOT NULL,
  version integer NOT NULL,
  reference text NOT NULL,
  recorded_by uuid NOT NULL REFERENCES actors,
  confirmed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  cancelled_at timestamptz,
  PRIMARY KEY (agreement_id, version),
  FOREIGN KEY (agreement_id, version) REFERENCES revisions ON DELETE CASCADE
);

CREATE TABLE fulfilment_events (
  agreement_id uuid NOT NULL,
  version integer NOT NULL,
  type text NOT NULL CHECK (type IN ('handover','delivery')),
  data jsonb NOT NULL,
  occurred_at timestamptz NOT NULL,
  actor_id uuid NOT NULL REFERENCES actors,
  PRIMARY KEY (agreement_id, version, type),
  FOREIGN KEY (agreement_id, version) REFERENCES revisions ON DELETE CASCADE
);

CREATE TABLE payments (
  id uuid PRIMARY KEY,
  agreement_id uuid NOT NULL,
  version integer NOT NULL,
  payer_id uuid NOT NULL REFERENCES actors,
  payee_id uuid NOT NULL REFERENCES actors,
  paise bigint NOT NULL CHECK (paise > 0),
  reference text NOT NULL,
  reported_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  received_at timestamptz,
  FOREIGN KEY (agreement_id, version) REFERENCES revisions ON DELETE CASCADE
);

CREATE TABLE issues (
  id uuid PRIMARY KEY,
  agreement_id uuid NOT NULL,
  version integer NOT NULL,
  actor_id uuid NOT NULL REFERENCES actors,
  description text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  resolved_at timestamptz,
  resolution text,
  FOREIGN KEY (agreement_id, version) REFERENCES revisions ON DELETE CASCADE
);

CREATE TABLE audit_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  workspace_id uuid NOT NULL REFERENCES workspaces ON DELETE CASCADE,
  actor_id uuid NOT NULL REFERENCES actors,
  entity_id uuid,
  event text NOT NULL,
  data jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE TABLE command_receipts (
  workspace_id uuid NOT NULL REFERENCES workspaces ON DELETE CASCADE,
  actor_id uuid NOT NULL REFERENCES actors,
  key uuid NOT NULL,
  fingerprint text NOT NULL,
  result jsonb NOT NULL,
  PRIMARY KEY (workspace_id, actor_id, key)
);

CREATE INDEX lots_by_workspace ON lots (workspace_id, state);
CREATE INDEX agreements_by_workspace ON agreements (workspace_id, updated_at DESC);
CREATE INDEX audit_by_workspace ON audit_events (workspace_id, id DESC);
