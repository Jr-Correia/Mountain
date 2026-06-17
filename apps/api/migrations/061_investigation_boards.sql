-- Maven M4: pastas de investigação (distinto de cases P6 judicial)
CREATE TABLE investigation_boards (
  id text PRIMARY KEY,
  title text NOT NULL,
  status text NOT NULL DEFAULT 'open',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE investigation_board_items (
  board_id text REFERENCES investigation_boards(id) ON DELETE CASCADE,
  queue_item_id text NOT NULL,
  snapshot jsonb NOT NULL,
  note text,
  decision text,
  decided_at timestamptz,
  PRIMARY KEY (board_id, queue_item_id)
);

CREATE TABLE investigation_board_events (
  id bigserial PRIMARY KEY,
  board_id text NOT NULL,
  event_type text NOT NULL,
  payload jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX investigation_board_items_board_idx ON investigation_board_items (board_id);
CREATE INDEX investigation_board_events_board_idx ON investigation_board_events (board_id);
