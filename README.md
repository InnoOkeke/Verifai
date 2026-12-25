# Verifai

**AI-powered expert work backed by trustless Stellar escrow.**

Verifai enables ordinary workers to complete complex, high-value specialist work using vertical-specific AI Copilots while programmable Soroban USDC escrow protects customer payments.

## Supported Verticals (YC RFS Aligned)

**Core Operations & Compliance:**
- **Insurance Claims** — policy vs. claim verification, deductibles, duplicate detection
- **Medical Billing** — CPT/HCPCS charge audits against payer EOB ledgers
- **Taxes** — 1099/receipt reconciliation against bank & general ledgers
- **Employee Benefits** — HR enrollment rosters vs. carrier premium invoices
- **Immigration Paperwork** — visa petition & evidence packet audits to prevent RFEs

**Complex Enterprise & Global Commerce:**
- **Mergers & Acquisitions** — data-room financials vs. audited & disclosure schedules
- **Supply Chain Optimization** — POs & ASNs vs. freight carrier invoices & detention charges
- **Global Trade** — commercial invoices, HS tariff codes, customs declarations & landed costs

## Architecture

- `apps/api` — Fastify + Drizzle ORM + Neon PostgreSQL
  - Deterministic CSV/JSON/Clause reconciliation engine
  - Domain-specialized LLM AI Copilots & SHA-256 audit reports
  - Passwordless 1-click Passkey & Email Smart Account auth (`/v1/auth/passkey/*`)
  - HTTP `402` (`x402`) Stellar USDC micro-payment verification via Horizon
  - Trustless Work single-release Soroban escrow config & state persistence
- `apps/web` — Next.js 15 App Router + Tailwind CSS
  - Official **Trustless Work React SDK** (`@trustless-work/escrow` v3)
  - **Stellar Smart Account Kit** (`smart-account-kit`) for gasless WebAuthn Passkey onboarding
  - **Stellar Wallets Kit** (`Varial`, `MetaMask`, `Albedo`, `xBull`)

## Setup

1. Configure `apps/api/.env` and `apps/web/.env.local` using `.env.example`.
2. Install, push schema, and build:
   ```bash
   pnpm install
   pnpm db:push
   pnpm build
   ```
3. Run locally:
   ```bash
   pnpm dev:api
   pnpm dev:web
   ```
