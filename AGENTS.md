# AGENTS.md — Verifai

Concise guide for coding agents and hackathon evaluators inspecting, running, or modifying **Verifai** (built for **Stellar Hacks: Full Orbit**).

## 1. Project Overview

Verifai is a B2B specialist operations marketplace combining **vertical AI Copilots** with **non-custodial Stellar Soroban escrow** (`USDC` / `EURC`), **1-Click WebAuthn Passkey Smart Accounts**, **HTTP `402` (`x402`) audit verification payments**, **Reflector SEP-40 oracles**, **Circle CCTP v2** cross-chain bridging (Stellar Domain `27`), and **Blend v2.1** idle-treasury yield.

- **Live Production Demo (Stellar Testnet):** https://verifai-task.vercel.app
- **Live API Health Endpoint:** https://verifai-task.vercel.app/api/health
- **Full Documentation & On-Chain Proof:** [README.md](./README.md)

## 2. Repository Structure (pnpm Monorepo)

```text
verifai/
├── apps/
│   ├── api/                 # @verifai/api — Fastify 5, Drizzle ORM (PostgreSQL), Soroban SDK
│   │   ├── src/
│   │   │   ├── config.ts    # Strict Zod env validation (exits on missing required vars)
│   │   │   ├── index.ts     # Fastify server entrypoint (default port 4200)
│   │   │   ├── db/          # Drizzle schema & pg connection pool
│   │   │   ├── lib/         # assets, auth, crypto, llm, oracle, reconcile, stellar, trustlessWork, vault, verticals, zkCompliance
│   │   │   └── routes/      # auth, tasks, copilot, escrow, integrations, relayer, indexer
│   │   └── Dockerfile
│   └── web/                 # @verifai/web — Next.js 15 App Router, React 19, Tailwind CSS
│       └── src/
│           ├── app/         # Landing (/), Passkey Auth (/login), Business/Worker Consoles (/tasks), Origin Proxy (/api/*)
│           ├── components/  # CreateWorkOrderModal, StellarTreasuryPanel, TrustlessWorkProvider, VerticalFilterMenu
│           └── lib/         # api, smartAccount, smartAccountEscrow, evmCctp, stellarWallet, verticals
├── .env.example             # Environment variable template (no secrets)
├── package.json             # Root workspace scripts
└── README.md                # Full architecture, Stellar proof, and judge walkthrough
```

## 3. How to Run Locally

### Prerequisites
- **Node.js** `>= 20` (Node `22` recommended)
- **pnpm** `>= 9`
- **PostgreSQL** database (e.g., Neon free tier)
- **Trustless Work** Testnet API key (`https://docs.trustlesswork.com`)
- **OpenAI-compatible LLM API key**

### Setup
1. Install dependencies:
   ```bash
   pnpm install
   ```
2. Create `apps/api/.env` and `apps/web/.env.local` from [`.env.example`](./.env.example).
   - **Required in `apps/api/.env`:** `DATABASE_URL`, `AUTH_SECRET` (`>= 32` chars), `CORS_ORIGIN` (`http://localhost:3000`), `STELLAR_NETWORK` (`testnet`), `STELLAR_HORIZON_URL`, `STELLAR_USDC_ISSUER`, `STELLAR_USDC_SAC`, `TRUSTLESS_WORK_API_URL`, `TRUSTLESS_WORK_API_KEY`, `VERIFAI_PLATFORM_ADDRESS`, `VERIFAI_DISPUTE_RESOLVER_ADDRESS`, `X402_RECEIVER_ADDRESS`, `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL`.
   - **Recommended / Optional in `apps/api/.env`:** `RELAYER_SECRET_KEY` (any Testnet `S...` key; auto-funded via Testnet Friendbot on first use — required for gasless Passkey deploys/escrow actions), `BLOB_READ_WRITE_TOKEN` (enables Private Vercel Blob encrypted vault), `VAULT_ENCRYPTION_KEY` (64-char hex; defaults to `SHA-256(AUTH_SECRET)`).
   - **Required in `apps/web/.env.local`:** `NEXT_PUBLIC_API_URL=http://localhost:4200`, `NEXT_PUBLIC_STELLAR_NETWORK=testnet`, `NEXT_PUBLIC_STELLAR_HORIZON_URL`, `NEXT_PUBLIC_STELLAR_RPC_URL`, `NEXT_PUBLIC_API_KEY`, `NEXT_PUBLIC_SMART_ACCOUNT_WASM_HASH`, `NEXT_PUBLIC_WEBAUTHN_VERIFIER_ADDRESS`, `NEXT_PUBLIC_SMART_ACCOUNT_RELAYER_URL=http://localhost:4200/v1/relayer`, `NEXT_PUBLIC_SMART_ACCOUNT_INDEXER_URL=http://localhost:4200/v1/indexer`.
   - **Optional (Production Same-Origin Proxy Mode):** Set `NEXT_PUBLIC_API_URL=/api`, `VERIFAI_API_UPSTREAM`, and `VERIFAI_PROXY_SECRET` on the Next.js host.
3. Push database schema:
   ```bash
   pnpm db:push
   ```

### Start the Demo
Run in two terminals:
```bash
# Terminal 1 — Fastify API (http://localhost:4200)
pnpm dev:api

# Terminal 2 — Next.js Web App (http://localhost:3000)
pnpm dev:web
```

### Build & Typecheck
```bash
pnpm typecheck
pnpm build
```

### Smoke-Test Verification
```bash
curl http://localhost:4200/health
curl http://localhost:4200/v1/oracle/rates
curl http://localhost:4200/v1/integrations/cctp/config
curl http://localhost:4200/v1/integrations/blend/pool
```

## 4. Verified Stellar Testnet Contracts & Proof

- **Network:** Stellar Testnet (`https://soroban-testnet.stellar.org`, `https://horizon-testnet.stellar.org`)
- **Trustless Work Single-Release Deployer:** `CDHBR6AFWLSLZGAQSXGYRBUEMZHV4AYHH7EAXVOU5VKOV3P5LSERR37D`
- **OpenZeppelin Smart Account WASM Hash:** `c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1`
- **WebAuthn Verifier Contract:** `CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F`
- **Circle Testnet USDC SAC:** `CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA`
- **Reflector SEP-40 Oracles:** FX `CCSSOHTBL3LEWUCBBEB5NJFC2OKFRC74OWEIJIZLRJBGAAU4VMU5NV4W` | Crypto `CCYOZJCOPG34LLQQ7N24YXBM7LL62R7ONMZ3G6WZAAYPB5OYKOMJRN63`
- **Circle CCTP v2 (Stellar Domain 27):** MessageTransmitter `CBJ6MTCKKZG73PMDZCJMSFRD7DQEMI4FKDH7CGDSV4W6FHCRBCQAVVJY`
- **Blend v2.1 TestnetV2 Pool:** `CCEBVDYM32YNYCVNRXQKDFFPISJJCV557CDZEIRBEE4NCV4KHPQ44HGF`
- **Live End-to-End Testnet Escrow Contract:** `CATU7O3Y6245ENWJCOVUXVLOJK4CR4GBLLKS5XNETRHROGKRON7PGMZJ`
- **Sample Verified Release Tx:** `817537d1e15e6c70be21d487c4d62f1461a7f76e41e3d3d8d34e679cad2014a2`
- **Sample Verified CCTP Gasless Mint Tx:** `c2077c357bcba1e6d2f81c43e7ca2aa2c734a28f0fb796c6d5d2c7f3d9f5cc3e`

Full 6-step escrow + CCTP transaction table is in [README.md §7](./README.md#7-verified-live-on-chain-testnet-proof).

## 5. Key Architectural Invariants & Conventions

- **Strict RBAC & Tenant Isolation:** Businesses only see tasks where `creatorId = user.id`; Workers cannot create tasks or invoke business escrow actions; raw records, files, and AI Copilot threads stay redacted until a single Worker claims the task. Preserve these guards in `apps/api/src/routes/tasks.ts`, `copilot.ts`, and `escrow.ts`.
- **Encrypted Vault & Auto-Purge:** Source documents are encrypted in memory with AES-256-GCM before upload to Private Vercel Blob (`apps/api/src/lib/vault.ts`) and permanently deleted (`purgeTaskDocuments`) once escrow settles (`completed` / `resolved`). Never store raw PII/files on-chain.
- **Relayer Serialization:** `apps/api/src/routes/relayer.ts` serializes Stellar submissions through an in-memory promise queue to prevent sequence-number collisions on the sponsor account.
- **ESM Imports in `apps/api`:** `@verifai/api` uses `"type": "module"` — relative TypeScript imports must keep `.js` extensions (e.g., `import { config } from "./config.js"`).
- **Honest Scope & Limitations:** Stellar Testnet only (unaudited); compliance attestations are salted `SHA-256` commitments + `HMAC-SHA256` signatures off-chain with hashes anchored on-chain in Trustless Work milestone evidence; Blend v2.1 defaults to native `XLM` on Testnet because the `TestnetV2` pool does not list Circle's Testnet `USDC`/`EURC` SACs; scanned image-only PDFs are stored encrypted without OCR.
