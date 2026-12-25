import React from "react";
import Link from "next/link";
import clsx from "clsx";
import {
  Bot,
  FileSpreadsheet,
  ArrowRight,
  Coins,
  Lock,
  CheckCircle2,
  Zap,
  ShieldCheck,
  Wallet,
  Fingerprint,
} from "lucide-react";
import { VerifaiLogo } from "@/components/VerifaiLogo";
import { YC_VERTICALS } from "@/lib/verticals";

const HomePage = (): React.JSX.Element => {
  const coreVerticals = YC_VERTICALS.filter((v) => v.tier === "core");
  const enterpriseVerticals = YC_VERTICALS.filter((v) => v.tier === "enterprise");

  return (
    <div className="min-h-screen flex flex-col bg-verifai-grid">
      <header className="sticky top-0 z-30 border-b border-zinc-800 bg-[#070a0f]/95 backdrop-blur-xl">
        <div className="mx-auto max-w-6xl px-6 h-16 flex items-center justify-between">
          <Link href="/">
            <VerifaiLogo size="md" showTagline />
          </Link>
          <nav className="flex items-center gap-6 text-sm text-zinc-400">
            <a href="#verticals" className="hidden sm:inline hover:text-zinc-100 transition-colors">
              Verticals
            </a>
            <a href="#stack" className="hidden sm:inline hover:text-zinc-100 transition-colors">
              Stellar Stack
            </a>
            <Link href="/login" className="hover:text-zinc-100 transition-colors">
              Passkey Sign In
            </Link>
            <Link
              href="/tasks"
              className="rounded-lg bg-emerald-500 px-4 py-1.5 font-semibold text-zinc-950 hover:bg-emerald-400 transition-colors"
            >
              Open Workspace
            </Link>
          </nav>
        </div>
      </header>

      <main className="flex-1 mx-auto max-w-6xl px-6 py-16 sm:py-24 w-full">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-7">
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-1 text-xs font-medium text-emerald-300 mb-6">
              <Zap className="h-3.5 w-3.5" />
              AI-Powered Expert Work &bull; Trustless Work Escrow &bull; Stellar Smart Accounts
            </div>

            <h1 className="font-display text-4xl sm:text-6xl font-bold tracking-tight text-zinc-50 leading-[1.08]">
              Specialist work for ordinary people,{" "}
              <span className="text-emerald-500">
                backed by trustless escrow.
              </span>
            </h1>

            <p className="mt-6 text-base sm:text-lg text-zinc-400 leading-relaxed max-w-2xl">
              From insurance claims, medical billing, taxes, benefits, and immigration paperwork to
              M&amp;A, supply chain, and global trade—Verifai pairs domain AI Copilots with
              programmable Stellar USDC escrow so payment follows verified delivery.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-4">
              <Link
                href="/login"
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-6 py-3 text-sm font-semibold text-zinc-950 hover:bg-emerald-400 transition-colors"
              >
                <Fingerprint className="h-4 w-4" />
                Start with 1-Click Passkey
              </Link>
              <Link
                href="/tasks"
                className="inline-flex items-center gap-2 rounded-xl border border-zinc-700 bg-[#0c111b] px-6 py-3 text-sm font-medium text-zinc-100 hover:bg-zinc-900 transition-colors"
              >
                Explore Tasks <ArrowRight className="h-4 w-4" />
              </Link>
            </div>

            <div className="mt-10 grid grid-cols-3 gap-4 border-t border-zinc-800 pt-6 text-xs">
              <div>
                <div className="font-mono text-base font-bold text-zinc-100">8 Verticals</div>
                <div className="text-zinc-400 mt-0.5">Claims to Global Trade</div>
              </div>
              <div>
                <div className="font-mono text-base font-bold text-emerald-500">Non-Custodial</div>
                <div className="text-zinc-400 mt-0.5">Trustless Work Soroban</div>
              </div>
              <div>
                <div className="font-mono text-base font-bold text-sky-400">Zero Passwords</div>
                <div className="text-zinc-400 mt-0.5">Stellar Smart Account Kit</div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="rounded-2xl border border-zinc-800 bg-[#0c111b] p-6">
              <div className="flex items-center justify-between border-b border-zinc-800 pb-4 mb-5">
                <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  Verifai Execution Loop
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  Stellar Testnet Live
                </span>
              </div>

              <div className="space-y-3.5 text-xs">
                <PipelineStep
                  step="01"
                  title="Business Locks USDC Escrow"
                  desc="Upload claims, tax batches, medical bills, or trade schedules and lock USDC in Trustless Work."
                  accent="emerald"
                />
                <PipelineStep
                  step="02"
                  title="Worker Onboards via Passkey"
                  desc="1-click WebAuthn Passkey deploys a gasless Soroban Smart Account—no seed phrases or XLM."
                  accent="sky"
                />
                <PipelineStep
                  step="03"
                  title="Domain AI Copilot + x402 Proof"
                  desc="Specialist AI walks the worker through every discrepancy and mints an x402-verified SHA-256 report."
                  accent="amber"
                />
                <PipelineStep
                  step="04"
                  title="Conditional Release in ~5s"
                  desc="Client approves deliverable → Soroban releases USDC directly to the worker's account."
                  accent="emerald"
                />
              </div>
            </div>
          </div>
        </div>

        <section id="verticals" className="mt-24 space-y-10">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-zinc-50">
              High-Value Specialist Verticals
            </h2>
            <p className="mt-2 text-sm text-zinc-400 max-w-2xl">
              Not a generic freelancer marketplace—purpose-built AI SOPs, verification rubrics, and
              conditional escrow for complex administrative, financial, and compliance operations.
            </p>
          </div>

          <div className="space-y-4">
            <div className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
              Core Operations &amp; Compliance
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
              {coreVerticals.map((v) => (
                <div
                  key={v.id}
                  className="rounded-xl border border-zinc-800 bg-[#0c111b] p-5 hover:border-emerald-500/40 transition-colors"
                >
                  <div className="font-display font-semibold text-sm text-zinc-100">{v.label}</div>
                  <p className="mt-1.5 text-xs text-zinc-400 leading-relaxed">{v.tagline}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-4">
            <div className="text-xs font-semibold uppercase tracking-wider text-sky-400">
              Complex Enterprise &amp; Global Commerce
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {enterpriseVerticals.map((v) => (
                <div
                  key={v.id}
                  className="rounded-xl border border-zinc-800 bg-[#0c111b] p-5 hover:border-sky-500/40 transition-colors"
                >
                  <div className="font-display font-semibold text-base text-zinc-100">{v.label}</div>
                  <p className="mt-1.5 text-xs text-zinc-400 leading-relaxed">{v.tagline}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="mt-20 grid grid-cols-1 md:grid-cols-3 gap-6">
          <FeatureCard
            icon={<FileSpreadsheet className="h-5 w-5 text-emerald-500" />}
            title="Deterministic + Clause Engine"
            body="Reconciles CSV/JSON financial tables and structured paperwork clauses automatically, surfacing exact variances before a worker starts."
          />
          <FeatureCard
            icon={<Bot className="h-5 w-5 text-sky-400" />}
            title="Vertical AI Copilots + x402"
            body="Each vertical injects domain-specific audit rules so ordinary operators deliver specialist-grade reports backed by x402 USDC receipts."
          />
          <FeatureCard
            icon={<Coins className="h-5 w-5 text-amber-400" />}
            title="Programmable Stellar Escrow"
            body="Trustless Work separates Approver, Service Provider, Release Signer, and Dispute Resolver roles on-chain."
          />
        </section>

        <section id="stack" className="mt-20 rounded-2xl border border-zinc-800 bg-[#0c111b] p-8">
          <div className="text-xs font-semibold uppercase tracking-widest text-zinc-400 mb-6">
            Powered by the Stellar &apos;26 Programmable Finance Stack
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-6 text-sm">
            <StackItem
              icon={<Lock className="h-4 w-4 text-emerald-500" />}
              name="Trustless Work"
              sub="USDC, EURC & PYUSD Escrows"
            />
            <StackItem
              icon={<Fingerprint className="h-4 w-4 text-sky-400" />}
              name="Smart Account Kit"
              sub="1-Click Passkey Onboarding"
            />
            <StackItem
              icon={<ShieldCheck className="h-4 w-4 text-emerald-400" />}
              name="Noir ZK + x402"
              sub="Private Proofs & Micro-Audits"
            />
            <StackItem
              icon={<Wallet className="h-4 w-4 text-amber-400" />}
              name="Reflector, CCTP & Blend"
              sub="Live FX, Cross-Chain & Yield"
            />
          </div>
        </section>
      </main>

      <footer className="border-t border-zinc-800 bg-[#070a0f]">
        <div className="mx-auto max-w-6xl px-6 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-zinc-500">
          <VerifaiLogo size="sm" />
          <div className="flex items-center gap-6">
            <Link href="/tasks" className="hover:text-zinc-200 transition-colors">
              Workspace
            </Link>
            <Link href="/login" className="hover:text-zinc-200 transition-colors">
              Passkey Sign In
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
};

interface PipelineStepProps {
  step: string;
  title: string;
  desc: string;
  accent: "emerald" | "sky" | "amber";
}

const PipelineStep = ({ step, title, desc, accent }: PipelineStepProps): React.JSX.Element => {
  const badgeClasses = clsx("shrink-0 rounded-md border px-2 py-0.5 font-mono text-[11px] font-bold", {
    "border-emerald-500/30 bg-emerald-500/15 text-emerald-300": accent === "emerald",
    "border-sky-500/30 bg-sky-500/15 text-sky-300": accent === "sky",
    "border-amber-500/30 bg-amber-500/15 text-amber-300": accent === "amber",
  });

  return (
    <div className="flex items-start gap-3.5 rounded-xl border border-zinc-800 bg-[#070a0f] p-3.5">
      <span className={badgeClasses}>{step}</span>
      <div>
        <div className="font-semibold text-zinc-100">{title}</div>
        <div className="mt-0.5 text-zinc-400 leading-relaxed">{desc}</div>
      </div>
    </div>
  );
};

interface FeatureCardProps {
  icon: React.ReactNode;
  title: string;
  body: string;
}

const FeatureCard = ({ icon, title, body }: FeatureCardProps): React.JSX.Element => {
  return (
    <div className="rounded-2xl border border-zinc-800 bg-[#0c111b] p-6 hover:border-emerald-500/40 transition-colors">
      <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-zinc-800 bg-[#070a0f] mb-4">
        {icon}
      </div>
      <h3 className="font-display font-semibold text-zinc-100 text-base">{title}</h3>
      <p className="mt-2 text-sm text-zinc-400 leading-relaxed">{body}</p>
    </div>
  );
};

interface StackItemProps {
  icon: React.ReactNode;
  name: string;
  sub: string;
}

const StackItem = ({ icon, name, sub }: StackItemProps): React.JSX.Element => {
  return (
    <div className="flex items-start gap-3">
      <div className="mt-0.5 rounded-lg border border-zinc-800 bg-[#070a0f] p-2">{icon}</div>
      <div>
        <div className="font-semibold text-zinc-100">{name}</div>
        <div className="text-xs text-zinc-400">{sub}</div>
      </div>
    </div>
  );
};

export default HomePage;
