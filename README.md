<div align="center">
  <img src="apps/web/public/verifai-logo.png" alt="Verifai Logo" width="88" height="88" />
  <h1>Verifai</h1>
  <p><strong>AI-Powered Specialist Work Backed by Trustless Stellar Escrow</strong></p>
  <p>
    Enabling ordinary operators to execute high-value specialist operations using vertical AI Copilots,
    protected by Passkey Soroban Smart Accounts, salted compliance attestations, and programmable Trustless Work escrow.
  </p>

  <p>
    <a href="https://verifai-task.vercel.app"><strong>Live Production App</strong></a> &middot;
    <a href="#7-verified-live-on-chain-testnet-proof"><strong>Live On-Chain Proof</strong></a> &middot;
    <a href="https://verifai-task.vercel.app/api/health"><strong>Live API Health</strong></a> &middot;
    <a href="#8-judge-quick-start-live-app"><strong>Judge Walkthrough</strong></a> &middot;
    <a href="#9-how-to-run"><strong>How to Run</strong></a>
  </p>
</div>

---

## 1. The Problem

Businesses spend trillions of dollars every year on structured, high-stakes operational work: auditing insurance claims, reconciling medical billing EOBs, verifying 1099 tax deductions, auditing employee benefits invoices, reviewing immigration visa packets, validating M&A data-room schedules, auditing freight invoices, and checking global trade customs tariffs.

Today, companies face two broken options:
1. **Hire expensive specialists or agencies:** Slow, costly, and hard to scale for spiky back-office workloads.
2. **Use general freelancer marketplaces (Upwork / Fiverr):** Built for slow hiring, bidding, and interviews. Payment escrow has no cryptographic tie to verified acceptance criteria, and sharing sensitive financial, medical, or M&A files over chat is a compliance liability.

### The Verifai Solution
Verifai combines **vertical AI Copilots** with **Stellar's programmable financial rails**:
- **The AI provides the domain expertise:** Businesses define their exact scope, SOPs, deliverable format, turnaround SLA, and pass/fail acceptance criteria. Verifai injects those rules alongside deterministic variance analysis into a specialist AI Copilot so an ordinary operator can execute work to expert standard.
- **Programmable Stellar escrow enforces payment:** Funds (`USDC` or `EURC`) lock in non-custodial **Trustless Work** Soroban escrow contracts and release in ~5 seconds only when acceptance criteria are met and cryptographically proven.
- **Zero crypto friction:** Both Business operators and Workers onboard with **1-Click Passkey Smart Accounts** (Face ID / Touch ID / Windows Hello) with zero passwords, zero seed phrases, zero browser wallet extensions, and zero XLM gas fees.

### Who It's For
Verifai is built for both sides of high-stakes B2B back-office operations:
1. **B2B Operations, Finance, Legal & Compliance Teams (Businesses):**
   - Companies handling recurring or spiky structured audits—insurance claims teams, healthcare revenue-cycle teams, accounting/tax firms, HR/benefits admins, immigration paralegal teams, M&A diligence teams, and freight/customs teams—who need expert-grade verification fast without hiring full-time specialists or exposing sensitive documents in unstructured freelancer chats.
   - **CFOs & Corporate Treasury Teams** who want air-gapped per-operator Passkey Smart Accounts funded with exact work-order budgets (`USDC`/`EURC`, bridged from existing EVM treasuries via Circle CCTP v2, earning Blend v2.1 yield while idle) and verifiable post-settlement document destruction.
2. **Global Operators & Remote Workers (Workers):**
   - Detail-oriented generalists, analysts, and emerging-market remote workers who lack expensive vertical certifications or local banking rails, yet want to earn high-value `USDC`/`EURC` bounties by executing structured specialist audits guided step-by-step by Verifai's vertical AI Copilots—with guaranteed on-chain escrow protection and instant ~5-second payouts directly to a gasless Passkey Smart Account.

---

## 2. Supported B2B Verticals

Purpose-built operational SOPs, verification rubrics, and conditional escrow across eight high-value enterprise domains, plus a **Custom Workflow** engine:

| Tier | Vertical | Core Verification Workflow |
| :--- | :--- | :--- |
| **Core Operations** | **Insurance Claims** | Policy coverage limits, deductibles, duplicate claims, and payout line items |
| **Core Operations** | **Medical Billing** | Provider CPT/HCPCS charge sheets audited against payer EOB ledgers |
| **Core Operations** | **Taxes** | 1099s, contractor receipts, and deductions reconciled against bank ledgers |
| **Core Operations** | **Employee Benefits** | HRIS enrollment rosters audited against carrier monthly premium invoices |
| **Core Operations** | **Immigration Paperwork** | Visa petitions, LCAs, I-9s, and evidence packets audited to prevent RFEs |
| **Enterprise & Trade** | **Mergers & Acquisitions** | Target data-room financials tied out against audited disclosure schedules |
| **Enterprise & Trade** | **Supply Chain Optimization** | Purchase orders, ASNs, and delivery receipts audited against freight invoices |
| **Enterprise & Trade** | **Global Trade** | Commercial invoices, HS tariff codes, Incoterms, and customs landed costs |
| **Flexible** | **Custom Workflow** | Any bespoke company SOP, document packet (0 to 10 files), and custom release criteria |

---

## 3. Stellar Stack Integration

Verifai was engineered for **Stellar Hacks: Full Orbit**, integrating live Soroban smart contracts and ecosystem primitives on Stellar Testnet using real RPC calls and verified Testnet transactions:

| Primitive | How Verifai Uses It | Live Testnet Endpoint / Contract |
| :--- | :--- | :--- |
| **Trustless Work Single-Release Escrow** | Non-custodial Soroban escrow separating Business (`approver` / `releaseSigner`), Worker (`serviceProvider` / `receiver`), Platform, and Dispute Resolver roles across **USDC and EURC**. | Deployer: `CDHBR6AFWLSLZGAQSXGYRBUEMZHV4AYHH7EAXVOU5VKOV3P5LSERR37D` |
| **Stellar Smart Account Kit + OpenZeppelin v0.8** | 1-click WebAuthn Passkey onboarding deploying gasless Soroban Smart Accounts (`C...`) for both Businesses and Workers. Signs Soroban `SorobanAuthorizationEntry` calls directly via `kit.signAuthEntry`, backed by a built-in Schema-2 Smart Account indexer (`GET /v1/indexer/api/lookup/:credentialIdHex`) for cross-device Passkey login. | WASM Hash: `c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1`<br/>WebAuthn Verifier: `CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F` |
| **Self-Hosted Gasless Soroban Relayer** | Dedicated backend relayer (`POST /v1/relayer`) with serialized transaction queuing, automatic Testnet Friendbot recovery, and 100% XLM fee sponsorship for Passkey deployments and escrow actions. | Sponsor: `GAGVHCV6OKITNZ3BGW4IZSFDGJS3OH4CN4MLLJ7XIDUK57L7KCT3KKRE` |
| **HTTP `402` (`x402`) Micro-Payments** | Gates verified AI audit report generation behind an HTTP `402 Payment Required` challenge settled via 1-click Passkey Soroban USDC SAC transfer (`0.10 USDC`) verified on-chain. | USDC SAC: `CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA` |
| **Reflector SEP-40 Price Oracles** | Live Soroban RPC simulations fetching on-chain FX (`EUR`, `GBP`, `CAD`, `BRL`) and crypto (`USDC`, `XLM`) prices to normalize multi-currency discrepancies and compute each Smart Account's combined live **USD balance** (`USDC + EURC`). | FX Oracle: `CCSSOHTBL3LEWUCBBEB5NJFC2OKFRC74OWEIJIZLRJBGAAU4VMU5NV4W`<br/>Crypto Oracle: `CCYOZJCOPG34LLQQ7N24YXBM7LL62R7ONMZ3G6WZAAYPB5OYKOMJRN63` |
| **Circle CCTP v2 (Stellar Domain 27)** | End-to-end native USDC bridge from Base, Ethereum, Arbitrum, and OP Sepolia: burns USDC via `TokenMessengerV2.depositForBurn`, auto-polls Circle Iris attestations, and mints natively into the user's Stellar Smart Account gaslessly via Verifai's Relayer. | TokenMessengerV2 (EVM): `0x8FE6B999Dc680CcFDD5Bf7EB0974218be2542DAA`<br/>MessageTransmitter (Stellar): `CBJ6MTCKKZG73PMDZCJMSFRD7DQEMI4FKDH7CGDSV4W6FHCRBCQAVVJY` |
| **Blend v2.1 Yield Pool** | Reads live on-chain utilization, Supply APY (`get_reserve`), and user supplied positions (`get_positions`), letting Business and Worker Smart Accounts **Supply** and **Withdraw** idle balances with 1-click Passkey (`submit`). Uses native `XLM` on Testnet (see note below) and Circle `USDC`/`EURC` on Mainnet. | Pool: `CCEBVDYM32YNYCVNRXQKDFFPISJJCV557CDZEIRBEE4NCV4KHPQ44HGF` |

### Why Verifai Integrates Circle CCTP v2 & Blend v2.1
Both treasury rails live cleanly inside the **Smart Account & Treasury** modal (`Direct Deposit` | `Bridge (CCTP)` | `Yield (Blend)`) so the operational workspace stays clutter-free while solving two real enterprise treasury bottlenecks:
1. **Why Circle CCTP v2 (Cross-Chain Bridge):** Most B2B finance teams already hold corporate USDC treasuries on Ethereum, Base, Arbitrum, or Optimism rather than Stellar. CCTP v2 lets a Business burn native USDC on its existing EVM chain and mint native USDC directly into an operator's isolated Stellar Passkey Smart Account (`C...`) with zero wrapped tokens, zero bridge custody risk, and gasless Stellar-side minting.
2. **Why Blend v2.1 (Idle Treasury Yield):** Businesses pre-funding monthly audit budgets and Workers accumulating payouts should not leave idle capital sitting at `0%` APY between work orders. Blend v2.1 turns every Verifai Smart Account into a self-custodial yield-bearing treasury (comparable to Mercury or Brex Treasury on-chain), allowing 1-click Passkey Supply and instant Withdraw whenever a new escrow needs funding.
   - **Testnet Note (Why Blend defaults to `XLM` right now):** Blend's official Stellar `TestnetV2` pool (`CCEBVD...4HGF`) only lists native **`XLM`** and Blend's own mock Testnet USDC token rather than Circle's Testnet `USDC`/`EURC` SAC contracts. To make live on-chain `Supply` and `Withdraw` testable in 1 click without third-party mock faucets, Verifai defaults Blend yield to native **`XLM`** on Testnet (with gasless 50 Testnet XLM funding from our Relayer). On **Stellar Mainnet**, Blend v2 pools natively list Circle **`USDC`** and **`EURC`**, so idle stablecoins inside Verifai Smart Accounts supply directly into Blend with zero conversion.

---

## 4. System Architecture

```mermaid
flowchart LR
    subgraph Client["Web Application (Next.js 15 on Vercel fra1)"]
        UI["Business & Worker Consoles"]
        SAK["Smart Account Kit (WebAuthn Passkey)"]
        PROXY["Server-Side API Proxy (/api/*)"]
    end

    subgraph Backend["Verifai API (Fastify + TypeScript)"]
        AUTH["Passkey Session & RBAC Guard"]
        RECON["Deterministic Parser (PDF / Excel / CSV)"]
        VAULT["AES-256-GCM Vault & Auto-Purge"]
        COPILOT["Vertical AI Copilot + x402 Gate + Attestations"]
        RELAY["Gasless Soroban Relayer (/v1/relayer)"]
    end

    subgraph Storage["Private Off-Chain Storage"]
        NEON["Neon PostgreSQL (Metadata & State)"]
        BLOB["Private Vercel Blob (Ciphertext Only)"]
    end

    subgraph Stellar["Stellar Soroban Network (Testnet)"]
        TW["Trustless Work Escrow Contracts"]
        SA["OpenZeppelin Smart Accounts (C...)"]
        ORACLES["Reflector SEP-40 / Circle CCTP / Blend v2.1"]
    end

    UI --> SAK
    UI --> PROXY
    PROXY -->|"TLS + Shared Proxy Secret"| AUTH
    AUTH --> RECON
    AUTH --> VAULT
    AUTH --> COPILOT
    SAK -->|"Signed Auth Entry (Base64 XDR)"| PROXY
    PROXY --> RELAY
    RECON --> NEON
    VAULT -->|"AES-256-GCM Ciphertext"| BLOB
    VAULT -->|"del() on Settlement"| BLOB
    RELAY -->|"Gas-Sponsored Soroban Tx"| TW
    RELAY --> SA
    COPILOT --> ORACLES
```

### Why Air-Gapped Corporate Treasuries Matter
Enterprise CFOs do not want to connect a multi-million-dollar corporate treasury wallet directly to a web application. On Verifai:
1. Each Business employee/operator signs in with their own isolated **Passkey Smart Account (`C...`)**.
2. Corporate finance tops up that Smart Account with only the exact work order budget (`USDC` or `EURC`) from any exchange, anchor, or treasury wallet.
3. The operator deploys, funds, approves, and releases escrows with **1-Click Passkey** while the corporate treasury stays completely offline and air-gapped.

---

## 5. End-to-End Escrow Lifecycle

```mermaid
sequenceDiagram
    participant B as Business (Passkey C...)
    participant API as Verifai API + Relayer (G...)
    participant W as Worker (Passkey C...)
    participant TW as Trustless Work Soroban Escrow
    participant V as Private Encrypted Vault

    B->>API: 1. Publish Work Order + Source Files (PDF/Excel/CSV)
    API->>V: Encrypt files (AES-256-GCM) & store in Private Blob
    W->>API: 2. Preview redacted brief -> Accept & Claim Work Order
    B->>API: 3. Deploy Escrow (1-Click, gasless via Relayer)
    API->>TW: Deploy single-release escrow (roles = Business C... & Worker C...)
    B->>TW: 4. Lock USDC/EURC (1-Click Passkey -> Relayer submits)
    W->>API: 5. Audit with AI Copilot, pay x402 (Passkey), seal Compliance Attestation
    W->>TW: 6. Submit Milestone Proof (attest:<commitment> or sha256:<reportHash>) via Passkey
    B->>TW: 7. Approve Deliverable & Release Funds via Passkey (~5s payout to Worker C...)
    API->>V: 8. Auto-Purge all encrypted blobs & wipe raw client rows
```

| Stage | Status | Actor | On-Chain / Security Action |
| :--- | :--- | :--- | :--- |
| **1. Published** | `open` | Business | Work order published to Worker Queue. Raw files AES-256-GCM encrypted in private vault; redacted to unassigned workers. |
| **2. Claimed** | `claimed` | Worker | Exclusive single-worker lock. Raw files & AI Copilot unlock strictly for the assigned Worker. |
| **3. Escrow Deployed** | `escrow_deployed` | Business + Relayer | Verifai Relayer pays XLM gas to deploy Trustless Work single-release Soroban escrow with Business & Worker `C...` Smart Accounts in `roles`. |
| **4. Funds Locked** | `escrow_funded` | Business | Business signs `fund_escrow` with 1-Click Passkey; `USDC`/`EURC` locks in the Soroban contract. |
| **5. Proof Submitted** | `in_review` | Worker | Worker resolves discrepancies, completes criteria, passes HTTP `402` USDC verification, seals the compliance attestation, and anchors the proof hash via `change_milestone_status`. |
| **6. Approved & Released** | `completed` | Business | Business signs `approve_milestone` and `release_funds` with 1-Click Passkey. Worker Smart Account receives payout in ~5s; source documents auto-purge immediately. |
| **7. Dispute (If Needed)** | `disputed` -> `resolved` | Either Party / Resolver | Either party flags `dispute_escrow` via Passkey to freeze funds. Dispute Resolver arbitrates on-chain using the immutable audit report hash and compliance attestation. |

---

## 6. Enterprise Privacy, Tenant Isolation & Security Controls

Verifai is built with zero-trust backend enforcement so sensitive client files (medical billing, taxes, immigration records, M&A financials) are protected at every layer:

### Strict Role & Tenant Isolation
- **Business-to-Business Isolation:** `GET /v1/tasks` scopes Business accounts exclusively to `creatorId = user.id`. Attempting to read or download another business's work order or files returns `403 Forbidden`.
- **Strict Role Separation:** Workers cannot create work orders (`POST /v1/tasks` returns `403`) or invoke business escrow transitions (`deploy`, `fund`, `approve`, `release`). Businesses cannot claim tasks (`POST /v1/tasks/:id/claim` returns `403`) or mutate a worker's execution checklist, x402 verification, or compliance attestation.
- **Pre-Claim Redaction:** Workers browsing the open `Available Queue` only see summary metadata (vertical, title, bounty, deliverable, SLA, flag count). Raw client line items (`invoiceData`, `ledgerData`), line-item discrepancy descriptions, AI Copilot threads, and encrypted file downloads are strictly redacted and locked until a single Worker claims the order. Once claimed, all other workers lose access (`403`).

### Cryptographic Document Vault & Post-Settlement Auto-Purge
- **Envelope Encryption Before Storage:** Every uploaded PDF, Excel workbook, CSV, JSON, or scan is encrypted in memory with **AES-256-GCM** (256-bit server-only key, random 12-byte IV, 16-byte authentication tag) before being written to a **Private Vercel Blob** store. No public URLs exist.
- **Verified Decryption Stream:** Downloads (`GET /v1/tasks/:id/documents/:docId`) verify session auth, role, and task assignment, decrypt in memory, re-verify the original plaintext **SHA-256** digest, and stream with `Cache-Control: no-store`.
- **Automatic Destruction on Settlement:** When escrow transitions to `completed` or `resolved`, `purgeTaskDocuments()` permanently deletes all encrypted blobs from Vercel Blob (`del()`), wipes raw `invoiceData` and `ledgerData` from PostgreSQL, stamps `documentsPurgedAt`, and responds with `410 Gone` to future download requests. Only the original file `SHA-256` fingerprints, signed audit report hash, and **salted compliance attestation** remain as verifiable compliance evidence.

### Infrastructure & API Hardening
- **Hidden Origin Architecture (Production):** In production, all browser traffic routes through Next.js server-side proxy handlers (`/api/*` via `apps/web/src/app/api/[...path]/route.ts`) to the API origin over TLS, attaching a server-only `X-Verifai-Proxy-Secret` header enforced at the production reverse-proxy / ingress layer (direct unauthenticated origin requests receive `403 Forbidden`). In local development, the frontend talks directly to Fastify on `http://localhost:4200`.
- **Zero Raw Data On-Chain:** Neither source files nor PII/PHI ever touch the Stellar ledger.
- **Session & Rate-Limit Protection:** Cryptographically random session tokens stored hashed (`SHA-256`) in PostgreSQL, `HttpOnly` + `Secure` + `SameSite` cookies alongside `Authorization: Bearer` support, and per-route Fastify rate limiting (including `30 req/min` protection on the gasless Soroban relayer).

---

## 7. Verified Live On-Chain Testnet Proof

Every stage of the Verifai lifecycle below was executed live on **Stellar Testnet** through [verifai-task.vercel.app](https://verifai-task.vercel.app) using **1-Click Passkey Smart Accounts** (zero browser wallet extensions, zero XLM gas paid by Business or Worker) and real **Trustless Work** Soroban single-release escrow contracts.

### On-Chain Entities
| Entity | Role | Stellar Testnet Address / Explorer Link |
| :--- | :--- | :--- |
| **Business Smart Account** | Approver & Release Signer (WebAuthn Passkey) | [`CCTMJ5...ABB5`](https://stellar.expert/explorer/testnet/contract/CCTMJ5QNELLTB3BV2UL3YJBXX4FSELAAE22MTA6TY7ELB3V6CEX3ABB5) ([Deploy Tx](https://stellar.expert/explorer/testnet/tx/1563685983d9039ce1fe35b169a1b03b565a4f2595cf89642b82787e6f83f567)) |
| **Worker Smart Account** | Service Provider & Payout Receiver (WebAuthn Passkey) | [`CA4QIN...KEOC`](https://stellar.expert/explorer/testnet/contract/CA4QIN37AZ7EZIV6AHW3P37F6HLL4OEYIFRUBUBMEJL5JWGVQHPZKEOC) ([Deploy Tx](https://stellar.expert/explorer/testnet/tx/f8fef1c9dacb6eb5e1319f95cecd839533bd5b8273a5e7112ba7d85436237435)) |
| **Trustless Work Escrow** | Single-Release `USDC` Escrow (`verifai-91cc2fcf-my41z3df`) | [`CATU7O...GMZJ`](https://stellar.expert/explorer/testnet/contract/CATU7O3Y6245ENWJCOVUXVLOJK4CR4GBLLKS5XNETRHROGKRON7PGMZJ) |
| **Verifai Gasless Relayer** | Fee Sponsor (`XLM` gas sponsorship) | [`GAGVHC...KKRE`](https://stellar.expert/explorer/testnet/account/GAGVHCV6OKITNZ3BGW4IZSFDGJS3OH4CN4MLLJ7XIDUK57L7KCT3KKRE) |
| **Platform & x402 Receiver** | Platform Fee (`2.5%`) & `x402` Audit Fee Receiver | [`GB4HZF...OMIW`](https://stellar.expert/explorer/testnet/account/GB4HZFRNHXFNOGCT7HJMQD4THJBS2DYT54UOAJR2FYXLJJFMU77AOMIW) |

### End-to-End Settlement Transaction Log
Work Order: **`Q4 Commercial Insurance Claims & Multi-Currency Payout Audit`** (`2.00 USDC`, 2 AES-256-GCM encrypted source files, live Reflector SEP-40 `EUR` FX normalization).

| Step | On-Chain Action | Signer | Verified Stellar Expert Transaction |
| :--- | :--- | :--- | :--- |
| **1. Deploy Escrow** | `tw_new_single_release_escrow` (Trustless Work Deployer) | Verifai Relayer (gasless) | [`74709315...9dbe6f`](https://stellar.expert/explorer/testnet/tx/747093152a08f1a71b3148d41f2fc13ee0e7fc4374a5fa5c73c277f13b9dbe6f) |
| **2. Lock Funds (`2.00 USDC`)** | `fund_escrow` (`USDC` SAC nested transfer) | Business Passkey (`C...`) | [`1b8eaa69...bd8cb8`](https://stellar.expert/explorer/testnet/tx/1b8eaa69b85000c761acbf8def0e3b7132f1919396b3eba161c16cd93abd8cb8) |
| **3. `x402` Audit Payment (`0.10 USDC`)** | `transfer` on Testnet `USDC` SAC (`HTTP 402` challenge) | Worker Passkey (`C...`) | [`07fa1eda...7e6f105`](https://stellar.expert/explorer/testnet/tx/07fa1eda81337ca2554b5a05219f20c0edc5b678474ef7a890c9c6e957e6f105) |
| **4. Anchor Audit Evidence** | `change_milestone_status` (`sha256:bdd2d0dc...`) | Worker Passkey (`C...`) | [`6a768c46...8527cc`](https://stellar.expert/explorer/testnet/tx/6a768c462dcad956cf50744b9b5b2858b114d5a818c02b2276e9f5aeac8527cc) |
| **5. Approve Deliverable** | `approve_milestone` (Milestone `#0`) | Business Passkey (`C...`) | [`ca2308f6...8852ec`](https://stellar.expert/explorer/testnet/tx/ca2308f6d40e282c1d81a39ca810caf82c55964043ed0864e3ad7e208b8852ec) |
| **6. Release Funds & Auto-Purge** | `release_funds` -> Worker paid `+1.9440 USDC`, vault purged | Business Passkey (`C...`) | [`817537d1...2014a2`](https://stellar.expert/explorer/testnet/tx/817537d1e15e6c70be21d487c4d62f1461a7f76e41e3d3d8d34e679cad2014a2) |

### Live Cross-Chain Funding Proof (Circle CCTP v2: Base Sepolia -> Stellar Domain 27)
Native `5.00 USDC` bridged directly from an EVM wallet on Base Sepolia into the Business Passkey Smart Account ([`CCTMJ5...ABB5`](https://stellar.expert/explorer/testnet/contract/CCTMJ5QNELLTB3BV2UL3YJBXX4FSELAAE22MTA6TY7ELB3V6CEX3ABB5)) with zero wrapped tokens and gasless Stellar-side minting:

| Stage | Network & Contract | Verified Explorer Link |
| :--- | :--- | :--- |
| **1. EVM Burn (`5.00 USDC`)** | Base Sepolia (`TokenMessengerV2.depositForBurn`, Domain `27`) | [`0x74fca2a1...672ea672`](https://sepolia.basescan.org/tx/0x74fca2a137d1a7d384728b2353391662620fabd46cd81ab3fc2a52a7672ea672) |
| **2. Gasless Stellar Mint (`+5.00 USDC`)** | Stellar Testnet (`MessageTransmitter.receive_message` via Verifai Relayer) | [`c2077c35...f5cc3e`](https://stellar.expert/explorer/testnet/tx/c2077c357bcba1e6d2f81c43e7ca2aa2c734a28f0fb796c6d5d2c7f3d9f5cc3e) |

### Verified Settlement & Privacy Proof
- **Exact On-Chain Balance Reconciliation:**
  - Escrow (`CATU7O...GMZJ`): `0.0000` -> `2.0000` -> **`0.0000 USDC`** (fully settled)
  - Business (`CCTMJ5...ABB5`): `5.0000` -> **`3.0000 USDC`** (`-2.0000 USDC` locked & released)
  - Worker (`CA4QIN...KEOC`): `5.0000` -> `4.9000` (`-0.1000` `x402`) -> **`6.8440 USDC`** (`+1.9440 USDC` net after `2.5%` platform fee and `0.3%` Trustless Work protocol fee)
- **Verified AI Audit Report Fingerprint (`SHA-256`):** `bdd2d0dcd73517368fc292cf0d7ac18433f45bc307bacf108b576272cdb4e272`
- **Post-Settlement Data Destruction (`2026-12-26T07:17:07Z`, 2s after release):**
  - `q4_commercial_claims_packet.csv` (`SHA-256: c7c1fef679d47811968cdc02f876690e79e308d6b8ca336c61235d144da01979`) -> **Permanently deleted from Private Blob (`410 Gone`)**
  - `approved_policy_payout_ledger.csv` (`SHA-256: 20a6547ff90d9635b0a8eaa11d88923073d41c354278de247b91c950a721b32b`) -> **Permanently deleted from Private Blob (`410 Gone`)**
  - Raw client line-item arrays (`invoice_data`, `ledger_data`) in PostgreSQL wiped to `0` rows.

---

## 8. Judge Quick Start (Live App)

Judges can evaluate the full live deployment on **Stellar Testnet** in ~2 minutes with zero local setup:

1. **Open the live app:** [https://verifai-task.vercel.app](https://verifai-task.vercel.app)
2. **Create a Business account (1-Click Passkey):**
   - Go to `/login` -> **Create Account** -> enter Name, Email, select **Business**, and click **Continue with Email & Passkey**.
   - Approve your device Passkey prompt (Face ID / Touch ID / Windows Hello). Verifai's relayer deploys your live Soroban Smart Account (`C...`) on Stellar Testnet automatically.
3. **Publish a B2B Work Order:**
   - Click **+ New Work Order** -> choose a vertical (or **Custom Workflow**), enter your scope/rules, deliverable format, SLA, and bounty.
   - Step 2: drop a PDF/Excel/CSV file (or toggle **Auto-Compare 2 Datasets**), customize the **Escrow Release Criteria**, and click **Publish Work Order**.
   - Click **Deposit Funds** in the Business Console to view your Smart Account address (`C...`), live on-chain `USDC` / `EURC` balances, and fund it with free Testnet `USDC` / `EURC` via the linked **Circle Testnet USDC / EURC Faucet** (`https://faucet.circle.com`) or the built-in **Bridge (CCTP)** tab.
4. **Test Worker Isolation & Execution:**
   - Open an Incognito window -> `/login` -> create a **Worker** account with a second email & Passkey.
   - *(Tip for Step 5)* Click **Smart Account** in the Worker Console to copy the Worker's `C...` address and request free Testnet `USDC` from the linked **Circle Testnet Faucet** (needed for the `0.10 USDC` HTTP `402` AI verification payment).
   - Observe the dedicated **Worker Console** (no task-creation buttons) -> open the published work order and notice **Confidential B2B Preview Mode** (raw records & vault files locked until claimed).
   - Click **Accept & Claim Work Order** -> raw data, Encrypted Source Vault decryption, and the domain **AI Copilot** unlock immediately.
5. **Run the Full On-Chain Escrow Flow:**
   - Back in the Business window: click **Deploy Trustless Work Escrow** (gasless via Verifai Relayer), then **Lock Funds in Escrow** (1-Click Passkey).
   - In the Worker window: follow the guided **Worker Completion Steps** in the right panel (resolve flags, complete checklist, click **Attest & Generate AI Report (0.10 USDC)**, **Seal Compliance Attestation**, and **Submit Verified Proof to Escrow** with 1-Click Passkey).
   - In the Business window: verify the Compliance Attestation, click **Approve Deliverable**, and **Release Funds** (1-Click Passkey) -> funds settle to the Worker's Smart Account in ~5s and the Encrypted Source Vault transitions to **Auto-Purged**.

---

## 9. How to Run

> See also [AGENTS.md](./AGENTS.md) for a concise machine-readable runbook covering architecture, commands, and verification checks.

### Prerequisites
- **Node.js** `20+` (Node `22` recommended)
- **pnpm** `9+` (`pnpm 10` recommended)
- A **PostgreSQL** database (e.g., [Neon](https://neon.tech) free tier)
- A **Trustless Work** Testnet API key ([docs.trustlesswork.com](https://docs.trustlesswork.com))
- An **OpenAI-compatible LLM API key** for the AI Copilot
- *(Optional)* A **Vercel Blob** private store token (`BLOB_READ_WRITE_TOKEN`) for encrypted file vault storage

### Step 1: Clone & Install
```bash
git clone https://github.com/InnoOkeke/Verifai.git
cd Verifai
pnpm install
```

### Step 2: Configure Environment Variables
Use [`.env.example`](./.env.example) as a template (never commit secrets) and create two local env files:

#### A. Backend API (`apps/api/.env`)
Validated on boot by `apps/api/src/config.ts`:

| Variable | Required | Example / Testnet Default | Purpose |
| :--- | :--- | :--- | :--- |
| `DATABASE_URL` | Yes | `postgresql://...` | PostgreSQL connection string (Neon or local Postgres) |
| `AUTH_SECRET` | Yes | 64-char random hex | Session token signing & fallback vault key derivation (`>=32` chars) |
| `CORS_ORIGIN` | Yes | `http://localhost:3000` | Comma-separated allowed frontend origins |
| `STELLAR_NETWORK` | Yes | `testnet` | `testnet` or `mainnet` |
| `STELLAR_HORIZON_URL` | Yes | `https://horizon-testnet.stellar.org` | Horizon endpoint |
| `STELLAR_RPC_URL` | No | `https://soroban-testnet.stellar.org` | Soroban RPC endpoint |
| `STELLAR_USDC_ISSUER` | Yes | `GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5` | Circle Testnet USDC issuer |
| `STELLAR_USDC_SAC` | Yes | `CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA` | Testnet USDC Soroban Asset Contract |
| `TRUSTLESS_WORK_API_URL` | Yes | `https://dev.api.trustlesswork.com` | Trustless Work API base URL |
| `TRUSTLESS_WORK_API_KEY` | Yes | `your-trustless-work-api-key` | Trustless Work API key |
| `VERIFAI_PLATFORM_ADDRESS` | Yes | `G...` (56-char public key) | Platform fee recipient address |
| `VERIFAI_DISPUTE_RESOLVER_ADDRESS` | Yes | `G...` (56-char public key) | Escrow dispute resolver address |
| `X402_RECEIVER_ADDRESS` | Yes | `G...` (56-char public key) | HTTP `402` audit fee recipient address |
| `LLM_BASE_URL` | Yes | `https://api.openai.com/v1` | OpenAI-compatible chat completions base URL |
| `LLM_API_KEY` | Yes | `your-llm-api-key` | LLM API key |
| `LLM_MODEL` | Yes | `gpt-4o-mini` | Model identifier |
| `RELAYER_SECRET_KEY` | Recommended | `S...` (56-char secret key) | Gasless Soroban relayer sponsor (auto-funded via Testnet Friendbot) |
| `BLOB_READ_WRITE_TOKEN` | Optional | `vercel_blob_rw_...` | Enables Private Vercel Blob encrypted document storage |
| `VAULT_ENCRYPTION_KEY` | Optional | 64-char hex (256-bit) | AES-256-GCM vault key (defaults to SHA-256 of `AUTH_SECRET`) |

#### B. Frontend Web App (`apps/web/.env.local`)
```env
NEXT_PUBLIC_API_URL=http://localhost:4200
NEXT_PUBLIC_STELLAR_NETWORK=testnet
NEXT_PUBLIC_STELLAR_HORIZON_URL=https://horizon-testnet.stellar.org
NEXT_PUBLIC_STELLAR_RPC_URL=https://soroban-testnet.stellar.org
NEXT_PUBLIC_API_KEY=your-trustless-work-api-key
NEXT_PUBLIC_SMART_ACCOUNT_WASM_HASH=c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1
NEXT_PUBLIC_WEBAUTHN_VERIFIER_ADDRESS=CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F
NEXT_PUBLIC_SMART_ACCOUNT_RELAYER_URL=http://localhost:4200/v1/relayer
NEXT_PUBLIC_SMART_ACCOUNT_INDEXER_URL=http://localhost:4200/v1/indexer
```
> **Production Proxy Mode (Optional):** When deploying behind the Next.js same-origin proxy (`NEXT_PUBLIC_API_URL=/api`), also set `VERIFAI_API_UPSTREAM` (the backend base URL) and optionally `VERIFAI_PROXY_SECRET` on the web host.

> **Tip for `RELAYER_SECRET_KEY` on Testnet:** Generate any Stellar Testnet keypair (`Keypair.random()`). Verifai's relayer automatically funds it via Stellar Testnet Friendbot on first use.

### Step 3: Push Database Schema & Build
```bash
pnpm db:push
pnpm typecheck
pnpm build
```

### Step 4: Start Backend & Frontend
In two separate terminals:
```bash
# Terminal 1: Fastify API (http://localhost:4200)
pnpm dev:api

# Terminal 2: Next.js Web App (http://localhost:3000)
pnpm dev:web
```
Open [http://localhost:3000](http://localhost:3000) in your browser.

### Step 5: Verify Live Endpoints
```bash
# Database & API health
curl http://localhost:4200/health

# Live Reflector SEP-40 on-chain Soroban FX/Crypto rates
curl http://localhost:4200/v1/oracle/rates

# Live Circle CCTP (Stellar Domain 27) & Blend v2.1 pool state
curl http://localhost:4200/v1/integrations/cctp/config
curl http://localhost:4200/v1/integrations/blend/pool
```

---

## 10. Repository Structure

```text
verifai/
├── apps/
│   ├── api/                        # Fastify 5 + Drizzle ORM + Soroban Backend
│   │   ├── src/
│   │   │   ├── db/                 # PostgreSQL schema (users, sessions, tasks, documents, copilot)
│   │   │   ├── lib/
│   │   │   │   ├── assets.ts       # Multi-currency settlement metadata (USDC, EURC)
│   │   │   │   ├── llm.ts          # Vertical-aware AI Copilot & SHA-256 report generator
│   │   │   │   ├── oracle.ts       # Live Reflector SEP-40 Soroban RPC simulation client
│   │   │   │   ├── reconcile.ts    # Deterministic CSV/JSON/Clause variance engine
│   │   │   │   ├── stellar.ts      # Soroban SAC + Horizon x402 payment verifier
│   │   │   │   ├── trustlessWork.ts# Trustless Work single-release deployer & helper client
│   │   │   │   ├── vault.ts        # AES-256-GCM encryption, PDF/Excel parser, Blob vault & auto-purge
│   │   │   │   ├── verticals.ts    # 8 enterprise B2B verticals + Custom Workflow definitions
│   │   │   │   └── zkCompliance.ts # Salted SHA-256 compliance commitment & HMAC verifier
│   │   │   └── routes/             # auth, tasks, copilot, escrow, integrations, relayer, indexer
│   │   └── Dockerfile
│   └── web/                        # Next.js 15 App Router + Tailwind CSS Frontend
│       └── src/
│           ├── app/
│           │   ├── page.tsx        # Landing page & 8-vertical bento showcase
│           │   ├── login/          # 1-Click Passkey Sign-In & Email + Passkey onboarding
│           │   ├── tasks/          # Separate Business & Worker consoles + Task workspace
│           │   └── api/            # Server-side origin proxy routes (/api/*)
│           ├── components/         # CreateWorkOrderModal, VerticalFilterMenu, StellarTreasuryPanel, Logo
│           └── lib/                # smartAccount, smartAccountEscrow, evmCctp, stellarWallet, api
├── AGENTS.md                       # Concise runbook & architecture guide for agents/judges
└── .env.example
```

---

## 11. Honest Scope & Limitations

- **Stellar Testnet Only (Unaudited):** Verifai runs live on Stellar Testnet for hackathon evaluation. Smart account integrations, relayer logic, and escrow flows have not undergone a third-party security audit and should not be used with real Mainnet funds without an audit.
- **Compliance Attestations (Off-Chain Commitment + On-Chain Hash Anchor):** Compliance attestations enforce 100% checklist completion and zero unresolved discrepancies, sealing a salted `SHA-256` hiding commitment and `HMAC-SHA256` integrity signature off-chain while anchoring the commitment / audit report hash on-chain in Trustless Work milestone evidence.
- **Blend v2.1 Testnet Reserve Asset:** Blend's official `TestnetV2` pool (`CCEBVD...4HGF`) lists native `XLM` and Blend's mock Testnet USDC rather than Circle's Testnet `USDC`/`EURC` SAC contracts. Accordingly, Testnet Blend Supply/Withdraw defaults to native `XLM` (funded gaslessly with 50 Testnet XLM via our Relayer), while Mainnet Blend v2 pools natively support Circle `USDC` and `EURC`.
- **Hosted Relayer & AI Model Configuration:** Gas sponsorship relies on the self-hosted Testnet relayer (`POST /v1/relayer`) with per-minute rate limiting, and AI Copilot synthesis connects to an OpenAI-compatible LLM endpoint configured server-side alongside deterministic variance calculations.
- **Scanned / Image-Only PDFs (No OCR):** Text-layer PDFs, Excel workbooks (`.xlsx`/`.xls`), CSV, and JSON files are parsed into structured records for deterministic reconciliation. Scanned image-only PDFs and images are encrypted and stored in the private vault, but are not OCR'd (a metadata placeholder is passed to the AI Copilot while the worker downloads the decrypted source file).

---

## 12. License

MIT License. Built for **Stellar Hacks: Full Orbit**.
