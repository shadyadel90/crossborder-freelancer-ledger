-- Tenancy, people, documents, model output, confirmations, FX snapshots and the ledger.
CREATE EXTENSION IF NOT EXISTS ltree;
CREATE SCHEMA app;

CREATE TABLE regions (
  region_id text PRIMARY KEY CHECK (region_id IN ('eu-central', 'me-central', 'us-east'))
);
INSERT INTO regions VALUES ('eu-central'), ('me-central'), ('us-east');

-- Which region holds each country's data. One row per country keeps residency a data decision.
CREATE TABLE countries (
  country_code char(2) PRIMARY KEY,
  region_id text NOT NULL REFERENCES regions,
  home_currency char(3) NOT NULL,
  UNIQUE (country_code, region_id)
);
INSERT INTO countries VALUES ('EG', 'me-central', 'EGP'), ('GB', 'eu-central', 'GBP'), ('US', 'us-east', 'USD');

-- ISO 4217 decimals, so the database can check a conversion by itself.
CREATE TABLE currencies (code char(3) PRIMARY KEY, exponent smallint NOT NULL CHECK (exponent BETWEEN 0 AND 4));
INSERT INTO currencies VALUES ('AED',2),('BHD',3),('EGP',2),('EUR',2),('GBP',2),('JOD',3),('JPY',0),('KWD',3),('SAR',2),('TND',3),('USD',2);

CREATE TABLE tenants (
  tenant_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL
);

-- One workspace per tenant and country. `path` places it in the tree: continent.country.workspace
CREATE TABLE workspaces (
  tenant_id uuid NOT NULL REFERENCES tenants,
  region_id text NOT NULL,
  country_code char(2) NOT NULL,
  path ltree NOT NULL,
  PRIMARY KEY (tenant_id, region_id, country_code),
  FOREIGN KEY (country_code, region_id) REFERENCES countries (country_code, region_id)
);

CREATE TABLE users (
  tenant_id uuid NOT NULL, region_id text NOT NULL, country_code char(2) NOT NULL,
  user_id uuid NOT NULL DEFAULT gen_random_uuid(),
  email text, display_name text, phone_e164 text CHECK (phone_e164 ~ '^\+[1-9][0-9]{6,14}$'),
  password_hash text CHECK (password_hash IS NULL OR password_hash LIKE '$argon2id$%'),
  role text NOT NULL CHECK (role IN ('owner', 'viewer')),
  anonymized_at timestamptz,
  PRIMARY KEY (tenant_id, region_id, country_code, user_id),
  FOREIGN KEY (tenant_id, region_id, country_code) REFERENCES workspaces,
  CHECK (anonymized_at IS NULL OR (email IS NULL AND display_name IS NULL AND phone_e164 IS NULL AND password_hash IS NULL))
);
CREATE UNIQUE INDEX users_email ON users (tenant_id, region_id, country_code, lower(email));

CREATE TABLE sessions (
  tenant_id uuid NOT NULL, region_id text NOT NULL, country_code char(2) NOT NULL,
  token_sha256 bytea PRIMARY KEY CHECK (octet_length(token_sha256) = 32),
  user_id uuid NOT NULL,
  expires_at timestamptz NOT NULL,
  FOREIGN KEY (tenant_id, region_id, country_code, user_id) REFERENCES users
);

CREATE TABLE documents (
  tenant_id uuid NOT NULL, region_id text NOT NULL, country_code char(2) NOT NULL,
  document_id uuid NOT NULL DEFAULT gen_random_uuid(),
  sha256 bytea NOT NULL CHECK (octet_length(sha256) = 32),
  media_type text NOT NULL, byte_size integer NOT NULL CHECK (byte_size > 0),
  storage_key text NOT NULL,
  state text NOT NULL DEFAULT 'quarantined' CHECK (state IN ('quarantined', 'accepted', 'rejected', 'deleted')),
  uploaded_by uuid NOT NULL,
  uploaded_at timestamptz NOT NULL DEFAULT now(),
  delete_after date NOT NULL,
  PRIMARY KEY (tenant_id, region_id, country_code, document_id),
  UNIQUE (tenant_id, region_id, country_code, sha256),
  FOREIGN KEY (tenant_id, region_id, country_code, uploaded_by) REFERENCES users
);

-- Model output. Text fields only: nothing in this table is typed as money.
CREATE TABLE extractions (
  tenant_id uuid NOT NULL, region_id text NOT NULL, country_code char(2) NOT NULL,
  extraction_id uuid NOT NULL DEFAULT gen_random_uuid(),
  document_id uuid NOT NULL,
  provider text NOT NULL, mode text NOT NULL CHECK (mode IN ('mock', 'live')),
  status text NOT NULL CHECK (status IN ('proposed', 'abstained')),
  proposal jsonb NOT NULL,
  injection_flags text[] NOT NULL DEFAULT '{}',
  attempts smallint NOT NULL CHECK (attempts BETWEEN 0 AND 4),
  cost_micro_usd bigint NOT NULL CHECK (cost_micro_usd >= 0),
  cost_simulated boolean NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, region_id, country_code, extraction_id),
  FOREIGN KEY (tenant_id, region_id, country_code, document_id) REFERENCES documents,
  CHECK (mode = 'live' OR cost_simulated)
);

-- What a person checked. This is where strings become integer minor units.
CREATE TABLE confirmations (
  tenant_id uuid NOT NULL, region_id text NOT NULL, country_code char(2) NOT NULL,
  confirmation_id uuid NOT NULL DEFAULT gen_random_uuid(),
  extraction_id uuid, line_index smallint,
  confirmed_by uuid NOT NULL,
  confirmed_at timestamptz NOT NULL DEFAULT now(),
  entry_date date NOT NULL, description text NOT NULL,
  direction text NOT NULL CHECK (direction IN ('in', 'out')),
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  currency char(3) NOT NULL REFERENCES currencies,
  edited_fields text[] NOT NULL DEFAULT '{}',
  PRIMARY KEY (tenant_id, region_id, country_code, confirmation_id),
  UNIQUE (tenant_id, region_id, country_code, extraction_id, line_index),
  FOREIGN KEY (tenant_id, region_id, country_code, extraction_id) REFERENCES extractions,
  FOREIGN KEY (tenant_id, region_id, country_code, confirmed_by) REFERENCES users
);

CREATE TABLE fx_snapshots (
  tenant_id uuid NOT NULL, region_id text NOT NULL, country_code char(2) NOT NULL,
  fx_id uuid NOT NULL DEFAULT gen_random_uuid(),
  base char(3) NOT NULL REFERENCES currencies, quote char(3) NOT NULL REFERENCES currencies,
  rate_digits bigint NOT NULL CHECK (rate_digits > 0),
  rate_scale smallint NOT NULL CHECK (rate_scale BETWEEN 0 AND 10),
  source text NOT NULL, is_sample boolean NOT NULL,
  as_of timestamptz NOT NULL, captured_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, region_id, country_code, fx_id),
  FOREIGN KEY (tenant_id, region_id, country_code) REFERENCES workspaces,
  CHECK (base <> quote OR (rate_digits = 1 AND rate_scale = 0))
);

CREATE TABLE ledger_entries (
  tenant_id uuid NOT NULL, region_id text NOT NULL, country_code char(2) NOT NULL,
  entry_id uuid NOT NULL DEFAULT gen_random_uuid(),
  confirmation_id uuid NOT NULL,
  fx_id uuid NOT NULL,
  home_minor bigint NOT NULL CHECK (home_minor >= 0),
  home_currency char(3) NOT NULL REFERENCES currencies,
  corrects_entry_id uuid,
  locked_by uuid NOT NULL,
  locked_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, region_id, country_code, entry_id),
  UNIQUE (tenant_id, region_id, country_code, confirmation_id),
  UNIQUE (tenant_id, region_id, country_code, corrects_entry_id),
  CHECK (corrects_entry_id <> entry_id),
  FOREIGN KEY (tenant_id, region_id, country_code, confirmation_id) REFERENCES confirmations,
  FOREIGN KEY (tenant_id, region_id, country_code, fx_id) REFERENCES fx_snapshots,
  FOREIGN KEY (tenant_id, region_id, country_code, corrects_entry_id) REFERENCES ledger_entries,
  FOREIGN KEY (tenant_id, region_id, country_code, locked_by) REFERENCES users
);

-- Every step names the person and, where a model helped, the model.
CREATE TABLE audit_log (
  tenant_id uuid NOT NULL, region_id text NOT NULL, country_code char(2) NOT NULL,
  audit_id bigint GENERATED ALWAYS AS IDENTITY,
  at timestamptz NOT NULL DEFAULT now(),
  action text NOT NULL, subject_id uuid,
  actor_kind text NOT NULL CHECK (actor_kind IN ('human', 'ai', 'system')),
  human_id uuid, assisted_by text,
  detail jsonb NOT NULL DEFAULT '{}',
  PRIMARY KEY (tenant_id, region_id, country_code, audit_id),
  FOREIGN KEY (tenant_id, region_id, country_code) REFERENCES workspaces,
  CHECK (actor_kind <> 'human' OR human_id IS NOT NULL)
);

CREATE TABLE ai_usage (
  tenant_id uuid NOT NULL, region_id text NOT NULL, country_code char(2) NOT NULL,
  day date NOT NULL, calls integer NOT NULL DEFAULT 0, micro_usd bigint NOT NULL DEFAULT 0,
  simulated_micro_usd bigint NOT NULL DEFAULT 0,
  PRIMARY KEY (tenant_id, region_id, country_code, day),
  FOREIGN KEY (tenant_id, region_id, country_code) REFERENCES workspaces
);
