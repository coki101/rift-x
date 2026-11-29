# RIFT X — off-chain test engine
No Squads, no private keys, no custom Solana program deployment, and no custody of real funds in this release. The existing website layout is unchanged. The new mode uses persistent fictional balances (12,500 test RIFTX per verified wallet) and a fixed test price of 0.025 USD. Neither the balance nor the test price is real. Market chart continues to show observed market data.

## Render / local setup
Use Node 22+, install dependencies using npm install, create a PostgreSQL database, and configure the following environment variables in Render (never commit credentials):
- RIFT_OFFCHAIN_TEST=yes
- DATABASE_URL=<PostgreSQL connection string>
- WEB_ORIGIN=<exact website origin, e.g. https://your-service.onrender.com>
- RIFT_MINT=<project mint, defaults to existing site mint>
- SOLANA_RPC_URL=https://api.mainnet-beta.solana.com
- RIFT_MAX_MULTIPLIER=10 (example only; approve actual cap before use)
- PAYOUT_SOURCE_ACCOUNTS=<comma-separated independently verified USDC distributor token accounts>
- CAMPAIGN_START=2026-11-29T00:00:00Z
- CAMPAIGN_END=2026-12-05T19:00:00Z

The database schema is created at startup. Set RIFT_OFFCHAIN_TEST=no (or omit) to preserve existing deployment behavior. Do not set RIFT_REAL_FUNDS=yes; real custody is deliberately blocked. Sign in through the Stake or Verify Callouts buttons after connecting Phantom. The signature authorizes a temporary test session, not a transfer. Refreshes update the dashboard every 30 seconds; session tokens are held in browser memory and expire in one hour. Re-login after service restart.

## Accounting and tracker
Minimum 20 USD equivalent at the fixed test price, 1% fee on each test operation, 30% base APR, x2 at $20, x3 at $30, +1 per additional $10 up to configured cap. Integer accounting in six fictional decimal places, timestamp-based accrual, idempotency IDs, row locks, capital locked until Dec 5 19:00 UTC, accrual stops at that date. Claims do not unlock principal. The database is the source of truth; no browser storage is trusted for test positions.

A five-minute in-process scheduler scans batches of 10 registered wallets. It consults finalized public Solana RPC, up to 5 USDC token accounts and their latest 25 signatures per wallet; this is bounded discovery, not exhaustive historical indexing. A scan may take more than five minutes; no overlap within one process, advisory DB lock across workers. Render free services may sleep. Observed payments from configured sources are pending attribution, never counted by themselves. Signed authorized settlement files (existing verifier format) can be supplied only when a reliable, permitted token-level source exists: SETTLEMENT_APPROVED=yes, SETTLEMENT_PUBLIC_KEY_FILE and SETTLEMENT_DIR. No API bypass; no automatic attribution from generic USDC payouts. The existing signed evidence is validated per receipt; unique signatures prevent double credits. Tracker updates test positions only; stale status is displayed. Existing published figures are not reset to zero on upstream failure. No private keys are required.

## Verification and release gates
Run npm test and node --check on the new modules. The mathematical checks were evaluated separately during development; PostgreSQL integration, real RPC source validation, browser end-to-end testing and custody security/legal review still required. Do not use this release to receive real deposits. Production design requires separate principal, reward and treasury wallets, external signing, reserves, reconciliation, confirmed settlement and authorized custody. Migration to the eventual contract requires a reviewed migration procedure; not implemented. Existing on-chain program source remains intact.
