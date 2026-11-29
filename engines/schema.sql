CREATE TABLE IF NOT EXISTS rift_test_positions (
 wallet text PRIMARY KEY, balance numeric(30,0) NOT NULL CHECK(balance>=0), principal numeric(30,0) NOT NULL DEFAULT 0 CHECK(principal>=0), claim numeric(30,0) NOT NULL DEFAULT 0 CHECK(claim>=0), remainder numeric(30,0) NOT NULL DEFAULT 0 CHECK(remainder>=0),
 last_ms bigint NOT NULL, multiplier integer NOT NULL DEFAULT 1 CHECK(multiplier BETWEEN 1 AND 100), verified_micro numeric(30,0) NOT NULL DEFAULT 0 CHECK(verified_micro>=0), scan_status text NOT NULL DEFAULT 'NOT_SCANNED', scanned_at timestamptz);
CREATE TABLE IF NOT EXISTS rift_test_operations (
 wallet text NOT NULL REFERENCES rift_test_positions(wallet), request_id uuid NOT NULL, kind text NOT NULL CHECK(kind IN ('stake','claim','unstake')), gross numeric(30,0) NOT NULL, fee numeric(30,0) NOT NULL, net numeric(30,0) NOT NULL, created_at timestamptz DEFAULT now(), PRIMARY KEY(wallet,request_id));
CREATE TABLE IF NOT EXISTS rift_callout_receipts (
 signature text PRIMARY KEY, wallet text NOT NULL REFERENCES rift_test_positions(wallet), amount_micro numeric(30,0) NOT NULL CHECK(amount_micro>0), status text NOT NULL CHECK(status IN ('PENDING_ATTRIBUTION','VERIFIED')), callout_id text, observed_at timestamptz DEFAULT now());
