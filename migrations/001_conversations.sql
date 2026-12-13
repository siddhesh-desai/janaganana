CREATE TABLE IF NOT EXISTS conversations (
 id uuid PRIMARY KEY, owner text NOT NULL, snapshot jsonb NOT NULL,
 expires_at timestamptz NOT NULL DEFAULT now()+interval '24 hours', deleted_at timestamptz
);
CREATE INDEX IF NOT EXISTS conversations_expiry ON conversations(expires_at);
CREATE TABLE IF NOT EXISTS conversation_jobs (
 id uuid PRIMARY KEY, conversation_id uuid NOT NULL REFERENCES conversations(id),
 kind text NOT NULL, payload jsonb NOT NULL, status text NOT NULL DEFAULT 'ready',
 attempts integer NOT NULL DEFAULT 0, available_at timestamptz NOT NULL DEFAULT now(),
 lease_until timestamptz, lease_token uuid, error text, unique_key text UNIQUE NOT NULL
);
CREATE INDEX IF NOT EXISTS conversation_jobs_ready ON conversation_jobs(status,available_at);
CREATE TABLE IF NOT EXISTS conversation_audio (
 conversation_id uuid NOT NULL REFERENCES conversations(id), epoch uuid NOT NULL, sequence integer NOT NULL CHECK(sequence>=0),
 object_key text UNIQUE NOT NULL, hash text NOT NULL, size integer NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(conversation_id,epoch,sequence)
);
CREATE TABLE IF NOT EXISTS conversation_audio_epochs (
 conversation_id uuid NOT NULL REFERENCES conversations(id), epoch uuid NOT NULL,
 expected_last integer, state text NOT NULL DEFAULT 'open',
 PRIMARY KEY(conversation_id,epoch)
);
