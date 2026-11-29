# RIFT X — Callout verifier 0.1.0

Node.js 22+; no npm dependencies for the read-only backend. This is a conservative integration, not an official Pump reward oracle. No real rewards can be attributed without an authorized independent source of exact per-token settlement data. No secrets included. No program is deployed.

## Start (Windows PowerShell)

```powershell
Copy-Item .env.example .env
npm test
npm start
```

Open `http://127.0.0.1:3001/api/health`. Configure `RIFT_MINT` after launch. Apply at https://developers.pump.fun/ for the actual use case, including financial boost and attribution. Set the approved key and `PUMP_APPROVED_USE=yes` only after approval. Keep the key server-side. The backend checks the official profile and live callout on RIFTX for the same connected Phantom wallet. It deliberately does not convert account-wide payouts, trading PnL or volume into project rewards. An embedded Pump wallet different from the staking wallet is unsupported in v0.1.0. Do not equate missing callouts or payouts with zero earnings.

## Official sources

- https://docs.pump.fun/getting-started/ — API key approval, authentication, rate limits.
- https://docs.pump.fun/openapi.public.json — `/users/{id}`, `/callout/user/{userId}/mint/{coinMint}`, `/payouts/leaderboard`. The last is account/pool aggregate, top 500, not per mint.
- https://docs.pump.fun/terms/ — approved use, attribution, 24-hour caching/deletion; this service does not persist the API responses. Obtain explicit permission for financial use and permanent on-chain attestations before enabling publishing.
- https://pump.fun/docs/callout-reward-terms — discretionary USDC rewards and disclosure of promotional consideration. Disclose RIFTX boost incentives in callouts; no artificial volume, wash trading or coordinated manipulation.

## Evidence required

The public API does not expose a documented exact settlement per mint in the inspected routes. The optional signed settlement adapter is OUR proposed protocol, not an existing official Pump endpoint. It requires a trusted provider able to independently attribute each finalized payment to the project. Do not self-sign arbitrary user-submitted data or infer attribution from the existence of a callout and a transfer. Ask Pump for authorized attribution data, authenticated payout receipts, the canonical distributor token accounts and permission to use them. If unavailable, keep automatic boost disabled.

For each staking wallet the provider places `settlements/<wallet>.json` in a private directory, inaccessible to browser/users. Envelope: `{ "payload": "<exact UTF-8 JSON string>", "signature": "<base64 Ed25519 signature of payload>" }`. The signed payload is a COMPLETE cumulative snapshot of exclusively attributed finalized payouts for that wallet, mint and campaign. Schema:

```json
{
 "version": 1,
 "network": "solana-mainnet-beta",
 "kind": "finalized-callout-rewards",
 "wallet": "<staking and payout wallet>",
 "mint": "<RIFTX mint>",
 "campaignStart": 1795910400000,
 "campaignEnd": 1796497200000,
 "issuedAt": 1796000000000,
 "items": [{"tx":"<Solana transaction signature>","calloutId":"<authoritative callout identifier>","amountMicro":"30000000","observedAt":1795999900000,"exclusive":true}]
}
```

Timestamps shown are illustrative; derive them from configured dates. The provider signs using its own protected Ed25519 key. Pin only its public PEM key via `SETTLEMENT_PUBLIC_KEY_FILE`. Configure `PAYOUT_SOURCE_ACCOUNTS` with confirmed legacy SPL USDC distributor token accounts (not owner wallet addresses), set `RIFT_MAX_MULTIPLIER` to the actual audited pool cap, and enable `SETTLEMENT_APPROVED=yes` only when authorized. Never expose the settlement directory or signing credentials in public hosting. For each item, the backend fetches a finalized mainnet transaction, checks exact source/destination, canonical USDC mint, owner and balance changes; rejects ambiguous/split/mixed allocations or duplicate transaction IDs for the same wallet. A transfer is not by itself proof of a callout: the independent signature attests attribution, and is a trust assumption. Current limit: 20 payments per snapshot, exact same wallet, no mixed payouts. Statement must be refreshed within five minutes. Store only independent settlement evidence with lawful retention rights; never persist public Pump API responses.

## API and UI

- `GET /api/health`: configuration readiness only.
- `POST /api/callouts/challenge` body `{wallet}`: single-use, two-minute message.
- `POST /api/callouts/verify` body `{wallet,nonce,signature}`: base64 Phantom message signature. Returns callout status and either `ATTRIBUTED` with verified USDC, cumulative cents and **eligible** boost, or `ATTRIBUTION_UNAVAILABLE` with null values. `published:false` means no on-chain boost applied. Source attribution must be shown. Do not show eligible boost as active APR. Read the actual position's `earningsCents` and `multiplier` from the deployed contract for active APR.
- `integration/browser.js` exports `verifyCallouts(provider, baseUrl)`. Copy into the website public folder and call from an explicit Verify button, not on page load. Example:

```js
import {verifyCallouts} from './callout-browser.js';
verifyButton.onclick = async () => {
  try {
    const result = await verifyCallouts(window.phantom?.solana, 'http://127.0.0.1:3001');
    statusElement.textContent = result.status === 'ATTRIBUTED'
      ? `${result.verifiedUSDC} USDC · Eligible APR ${result.apr}% · Awaiting on-chain update`
      : 'Verification unavailable';
  } catch { statusElement.textContent = 'Verification unavailable'; }
};
```

Set `WEB_ORIGIN` to your exact frontend origin. For deployment use HTTPS, private settlement storage, a reverse proxy with per-client limits and network isolation; the included single-process global limiter is not a distributed production limiter. No API responses are stored. No automatic scraping or public signing endpoint. The original site files are unchanged.

## Operator flow / contract compatibility

`npm run verify -- WALLET` validates the signed statement and finalized chain receipts. Output cumulative integer cents. 0–19.99 → x1, 20 → x2, 30 → x3, 40 → x4, capped. This uses nominal USDC units as USD for boosts; no fiat conversion is claimed. Campaign begins at 00:00 UTC 29 Nov (provisional), ends at 19:00 UTC 5 Dec 2026; must match audited pool. Rewards reported after cutoff do not automatically qualify.

`integration/publish.mjs` uses the existing RIFT-X-staking v0.1.0 Anchor dependencies and generated IDL. It is an explicit operator CLI, not an exposed server endpoint. It pins the mainnet genesis hash, program ID, mint, admin, verifier and pool cap, derives correct PDAs, reads current cumulative cents and rejects decreases/unchanged values before publishing. The verifier wallet only needs SOL for fees and the assigned verifier role; never use treasury/admin keys. Configure `STAKING_ROOT`, `RIFT_PROGRAM_ID`, `RIFT_ADMIN`, `RIFT_VERIFIER_WALLET` on a segregated operator host. After audit, source approval and successful end-to-end testing, explicitly enable `ALLOW_BOOST_PUBLISH=YES` and run:

```powershell
node --env-file=.env integration/publish.mjs WALLET
```

Do not enable on the HTTP host. No automatic mainnet write. The existing contract permits only monotonic boost increases; if a payout is clawed back or source corrects attribution, stop publishing and investigate. A future audited contract needs a revocation/correction strategy. Same for post-deadline settlement: no increase is possible under the existing fixed deadline. The cumulative statement and on-chain total avoid counting an identical snapshot twice, but require authoritative source completeness and cross-wallet attribution integrity.

## Validation and outstanding work

9 automated tests use synthetic fixtures, including end-to-end signed settlement and receipt checking. No real API key, mint, trusted source, distributor addresses, deployed program, generated IDL or audited integration was available. No live Pump call, real RPC payment verification, Phantom browser or Anchor mainnet publication has been tested. The module is not production ready until these are verified and the contract audited. Do not use the test fixtures as real payments.
