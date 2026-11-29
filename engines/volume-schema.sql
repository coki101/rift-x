
-- Created only for the read-only monitor, not for the financial ledger.
CREATE TABLE IF NOT EXISTS rift_monitor.callout_volume_review (
 mint text NOT NULL,wallet text NOT NULL,callout_id uuid NOT NULL,link text NOT NULL,
 reported_cents numeric(22,0) NOT NULL CHECK(reported_cents>=0),reviewed_cents numeric(22,0) CHECK(reviewed_cents>=0),
 status text NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','REVIEWED','REJECTED')),
 revision integer NOT NULL DEFAULT 1,note text NOT NULL DEFAULT '',updated_at timestamptz NOT NULL DEFAULT now(),reviewed_at timestamptz,
 PRIMARY KEY(mint,wallet),CHECK((status='REVIEWED')=(reviewed_cents IS NOT NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS callout_volume_review_unique_approved ON rift_monitor.callout_volume_review(mint,callout_id) WHERE status='REVIEWED';
CREATE TABLE IF NOT EXISTS rift_monitor.callout_volume_audit (
 mint text NOT NULL,wallet text NOT NULL,revision integer NOT NULL,callout_id uuid NOT NULL,link text NOT NULL,reported_cents numeric(22,0) NOT NULL,
 reviewed_cents numeric(22,0),decision text NOT NULL,admin text NOT NULL,note text NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(mint,wallet,revision)
);
