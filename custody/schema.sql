CREATE SCHEMA IF NOT EXISTS rift_custody;
CREATE TABLE IF NOT EXISTS rift_custody.control (
 id integer PRIMARY KEY CHECK(id=1), fingerprint text NOT NULL, paused boolean NOT NULL DEFAULT true, reason text NOT NULL DEFAULT 'Initial safety lock', last_reconciled timestamptz, reconciliation jsonb
);
CREATE TABLE IF NOT EXISTS rift_custody.positions (
 wallet text PRIMARY KEY, principal numeric(40,0) NOT NULL DEFAULT 0 CHECK(principal>=0), claim numeric(40,0) NOT NULL DEFAULT 0 CHECK(claim>=0), remainder numeric(40,0) NOT NULL DEFAULT 0 CHECK(remainder>=0), last_ms bigint NOT NULL
);
CREATE TABLE IF NOT EXISTS rift_custody.orders (
 id uuid PRIMARY KEY, wallet text NOT NULL REFERENCES rift_custody.positions(wallet), kind text NOT NULL CHECK(kind IN ('stake','claim','unstake','compound')), gross numeric(40,0) NOT NULL CHECK(gross>0), fee numeric(40,0) NOT NULL CHECK(fee>=0), net numeric(40,0) NOT NULL CHECK(net>0), status text NOT NULL CHECK(status IN ('QUOTED','REQUESTED','PREPARED','FINALIZED','REVIEW','CANCELLED')), details jsonb NOT NULL, signature text UNIQUE, created_at timestamptz NOT NULL DEFAULT now(), finalized_at timestamptz, CHECK(gross=fee+net)
);
CREATE INDEX IF NOT EXISTS rift_custody_orders_status ON rift_custody.orders(status,kind,created_at);
CREATE TABLE IF NOT EXISTS rift_custody.audit (
 id bigserial PRIMARY KEY, event text NOT NULL, order_id uuid, details jsonb NOT NULL DEFAULT '{}', created_at timestamptz NOT NULL DEFAULT now()
);

-- Idempotent migration for installations created before native SOL fees.
ALTER TABLE rift_custody.orders DROP CONSTRAINT IF EXISTS orders_status_check;
ALTER TABLE rift_custody.orders ADD CONSTRAINT orders_status_check CHECK(status IN ('QUOTED','REQUESTED','PREPARED','FINALIZED','REVIEW','CANCELLED'));
