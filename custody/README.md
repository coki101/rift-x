# RIFT VAULT — real custody release candidate
This implementation is centralized custody, not a smart contract. Never activate real funds until independent review, licensing/authorization assessment, funded reserves, PostgreSQL integration, end-to-end testing and operational procedures are complete. No Squads. No private keys in the public server or GitHub. All flags default off; even when configured, the database starts paused. No real transfers have been made during development.

## Configuration
### Editable backend file
Open `custody/wallets.config.mjs` and fill the three public addresses in `WALLET_CONFIG`. Save, commit and deploy the updated code. All three must be set together. If the file is blank, the backend uses the existing wallet environment variables. Conflicting environment addresses stop initialization: remove them or make them match. This repository is public; do not enter any private keys, seed phrases, operator tokens, or database credentials in the file. Changing wallets after initialization still requires a reviewed migration because the database pins the configuration fingerprint.

Set the remaining settings in Render environment (never public config.js):
- DATABASE_URL: persistent PostgreSQL, separate from test data (schema rift_custody).
- Project mint: set `mint` in `public/config.js` only after the actual RIFTX token is created. The website ignores legacy RIFT_MINT environment overrides. An empty mint keeps custody and callouts in PRE_LAUNCH mode; no deposits are accepted. The local operator CLI still requires RIFT_MINT for independent transaction verification.
- SOLANA_RPC_URL: reliable mainnet RPC.
- WEB_ORIGIN: exact HTTPS origin (Render external URL fallback).
- RIFT_PRINCIPAL_WALLET, RIFT_REWARDS_WALLET, RIFT_TREASURY_WALLET: optional alternative to the backend configuration file; three distinct public wallet addresses. Existing associated SPL token accounts are required; create and fund them outside this application. The principal wallet must hold only user backing, not reward reserves. The rewards wallet must be pre-funded; fee wallets must have SOL as needed for network fees.
- RIFT_OPERATOR_TOKEN: strong unique operator secret (at least 32 characters), held in Render and locally, never frontend/GitHub.
- RIFT_CUSTODY_ENABLED=yes only after configuration and review; RIFT_REAL_FUNDS=no initially. After validation, explicit yes and operator resume are both required.
- RIFT_MONITOR_ONLY=yes for callout discovery, RIFT_OFFCHAIN_TEST=no. Callout boosts are not applied to real liabilities until reliable attribution, approved cap and updated reserve model exist.
- RIFT_MIN_MARKET_LIQUIDITY_USD defaults to 25000; minimum 20 USD equivalent is estimated using a public DexScreener market quote, NOT a USDT oracle. A quote may be manipulated; an approved production price oracle policy is still required. Very small prices below 0.000001 USD are currently rejected rather than rounded to zero.

Classic SPL Token and a narrow Token-2022 allowlist (mint metadata pointer/token metadata and token-account immutable owner only) are implemented. Transfer-fee, transfer-hook, permanent delegate, frozen accounts, freeze-authority mints and all other extensions are rejected. Live validation of the actual mint is still required. Wallets and mint are fingerprinted in the DB; changing configuration requires a reviewed migration. User ATA must already exist and remain open. No automatic ATA creation. User deposits transfer net amount to principal and fee to treasury atomically with a unique memo; verify exact finalized instructions, signer, blockhash and token balance deltas. Only recognized quotes are credited. Never deposit directly to the vault or retry a transaction whose outcome is unknown. A duplicate/late/unrecognized direct transfer requires manual investigation and refund; no automatic recovery tool yet. Scan is bounded (latest 50 signatures per principal/reward ATA and 250 pending orders); user signature submission and operator finalization are fallback, not an exhaustive indexer.

## Operations
Stake: server prepares unsigned transaction with exact amount, fee and net; user signs in Phantom; finalized receipt credits net. APR accrues at base 30% from ledger credit time, not from signature time. Capital lock and accrual end Dec 5 2026 19:00 UTC. New stake closes two minutes before unlock to avoid expiration race.
Claim/Unstake/Compound: authenticated user requests a payment; gross amount is reserved immediately, with pending request shown in Vault History. Operator signs the exact prepared transaction on a secure machine. Claim source is rewards wallet; unstake source is principal wallet; compound moves net reward into principal wallet and credits new principal only on finality. All fees are 1% in integer base units, rounded down, and sent to treasury. Funds are not instant; requests remain pending until confirmed. No automatic cancellation or reissue of expired orders (manual reconciliation/recovery procedure still required).
Reconcile: checks principal backing and separate reward reserve including future base APR and pending obligations. If insufficient or RPC verification fails, pause is persistent. Reconciliation checks are not a full audit and assume no external withdrawals from custody wallets. No direct operator transfers outside the protocol. An existing signed transaction can still settle after a pause; the server cannot revoke it. Valid receipts can still be recorded during pause.
Every 30 seconds the worker scans recent finalized receipts and checks backing. Render free service can sleep; use always-on hosting only with cost approval. Use a single application instance initially; ledger mutations serialized with a database lock. No automated real payouts without operator approval. Base APR only; callout tracker remains independently read-only for real users.

## Local operator CLI
Set RIFT_OPERATOR_URL, RIFT_OPERATOR_TOKEN and RIFT_MINT in your secure local environment; set RIFT_OPERATOR_KEYPAIR_FILE only on the local signer machine. For a hardware wallet, export the unsigned wire with prepare and use an independently reviewed compatible signer. Never store seed phrase/private keys in Render. For each approval verify recipient and gross/fee/net against original request; do not rely solely on UI.
```sh
node custody/operator.mjs list
node custody/operator.mjs reconcile
node custody/operator.mjs pause
node custody/operator.mjs resume
node custody/operator.mjs prepare ORDER_UUID
node custody/operator.mjs approve ORDER_UUID
node custody/operator.mjs finalize ORDER_UUID SOLANA_SIGNATURE
```
The approve command signs once, saves a local signed transaction journal before broadcast, and submits the signature for verification. If response is lost, inspect the saved wire and on-chain history; never generate a replacement automatically. Reconciliation/resume does not prove legal authorization, signer security or user consent. Real funds mode is not a production safety certification.

## Required release testing
Run npm test and all node --check commands. Validate with isolated test infrastructure and controlled wallets, including wrong mint/fee/memo/signer, replay, concurrent requests, expired blockhash, RPC and database outages, dropped response, reserve exhaustion, reconciliation pause, operator approval and restart. Mainnet adapter currently rejects devnet by design; a separately configured devnet harness is required. PostgreSQL integration, RPC, browser and signer flows have not been independently executed. Keep flags disabled until all gates pass. No migration manager or full admin GUI yet.
