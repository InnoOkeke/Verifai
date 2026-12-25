"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import clsx from "clsx";
import {
  Plus,
  LogOut,
  ArrowRight,
  AlertTriangle,
  Fingerprint,
  Building2,
  Briefcase,
  ShieldCheck,
  Search,
  X,
  Copy,
  Check,
  RefreshCw,
} from "lucide-react";
import { VerifaiLogo } from "@/components/VerifaiLogo";
import { StellarTreasuryPanel } from "@/components/StellarTreasuryPanel";
import { VerticalFilterMenu, VerticalIcon } from "@/components/VerticalFilterMenu";
import {
  apiFetch,
  type OracleSnapshot,
  type ReconciliationTask,
  type SmartAccountBalancesResponse,
  type SupportedSettlementAsset,
  type User,
} from "@/lib/api";
import { createPasskeySmartAccount } from "@/lib/smartAccount";
import { getVerticalMeta, YC_VERTICALS, type TaskVerticalId } from "@/lib/verticals";

type WorkerTab = "available" | "my_jobs";
type BusinessTab = "all" | "open" | "needs_funding" | "in_review" | "completed";

const getNextActionBadge = (
  task: ReconciliationTask,
  isBusiness: boolean
): { label: string; tone: "emerald" | "amber" | "sky" | "zinc" } => {
  if (task.status === "completed" || task.status === "resolved") {
    return { label: "Settled on Soroban", tone: "emerald" };
  }
  if (task.status === "disputed") {
    return { label: "In Dispute Arbitration", tone: "amber" };
  }
  if (task.status === "in_review") {
    return isBusiness
      ? { label: "Deliverable Ready for Review", tone: "amber" }
      : { label: "Awaiting Business Approval", tone: "sky" };
  }
  if (task.status === "approved") {
    return isBusiness
      ? { label: "Approved. Release Funds", tone: "emerald" }
      : { label: "Approved. Payout Pending", tone: "emerald" };
  }
  if (task.status === "escrow_funded") {
    return { label: "Escrow Locked. In Progress", tone: "emerald" };
  }
  if (task.status === "claimed" || task.status === "escrow_deployed") {
    return isBusiness
      ? { label: "Worker Claimed. Lock Escrow", tone: "amber" }
      : { label: "Claimed. Awaiting Escrow Lock", tone: "amber" };
  }
  return isBusiness
    ? { label: "Open in Worker Queue", tone: "sky" }
    : { label: "Available to Claim", tone: "sky" };
};

const TasksPage = (): React.JSX.Element => {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [tasks, setTasks] = useState<ReconciliationTask[]>([]);
  const [oracleRates, setOracleRates] = useState<OracleSnapshot | null>(null);
  const [balances, setBalances] = useState<SmartAccountBalancesResponse | null>(null);
  const [copiedAddr, setCopiedAddr] = useState<boolean>(false);
  const [refreshingBal, setRefreshingBal] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState<boolean>(false);
  const [filterVertical, setFilterVertical] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [workerTab, setWorkerTab] = useState<WorkerTab>("available");
  const [businessTab, setBusinessTab] = useState<BusinessTab>("all");

  const [title, setTitle] = useState<string>("");
  const [vertical, setVertical] = useState<TaskVerticalId>("insurance_claims");
  const [description, setDescription] = useState<string>("");
  const [bountyUsdc, setBountyUsdc] = useState<string>("50");
  const [bountyAsset, setBountyAsset] = useState<SupportedSettlementAsset>("USDC");
  const [invoiceFilename, setInvoiceFilename] = useState<string>("primary_records.csv");
  const [ledgerFilename, setLedgerFilename] = useState<string>("reference_ledger.csv");
  const [invoiceRaw, setInvoiceRaw] = useState<string>("");
  const [ledgerRaw, setLedgerRaw] = useState<string>("");
  const [checklistText, setChecklistText] = useState<string>(
    YC_VERTICALS[0].defaultChecklist.join("\n")
  );
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [passkeyBusy, setPasskeyBusy] = useState<boolean>(false);

  const loadWorkspaceData = useCallback(async (): Promise<void> => {
    try {
      const me = await apiFetch<{ user: User }>("/v1/auth/me");
      setUser(me.user);
      const [res, oracle, bal] = await Promise.all([
        apiFetch<{ tasks: ReconciliationTask[] }>("/v1/tasks"),
        apiFetch<OracleSnapshot>("/v1/oracle/rates").catch(() => null),
        apiFetch<SmartAccountBalancesResponse>("/v1/smart-account/balances").catch(() => null),
      ]);
      setTasks(res.tasks);
      setOracleRates(oracle);
      setBalances(bal);
    } catch {
      router.replace("/login");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void loadWorkspaceData();
  }, [loadWorkspaceData]);

  const handleCreatePasskey = async (): Promise<void> => {
    setError(null);
    setPasskeyBusy(true);
    try {
      const result = await createPasskeySmartAccount(user?.email || user?.name || "Verifai User");
      const res = await apiFetch<{ user: User }>("/v1/auth/wallet", {
        method: "PATCH",
        body: JSON.stringify({ smartAccountId: result.contractId }),
      });
      setUser(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create Passkey Smart Account");
    } finally {
      setPasskeyBusy(false);
    }
  };

  const handleCopySmartAccount = async (): Promise<void> => {
    if (!user?.smartAccountId) return;
    try {
      await navigator.clipboard.writeText(user.smartAccountId);
      setCopiedAddr(true);
      setTimeout(() => setCopiedAddr(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleRefreshBalances = async (): Promise<void> => {
    setRefreshingBal(true);
    try {
      const bal = await apiFetch<SmartAccountBalancesResponse>("/v1/smart-account/balances");
      setBalances(bal);
    } catch {
      // Ignore refresh failure
    } finally {
      setRefreshingBal(false);
    }
  };

  const handleFileUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    target: "invoice" | "ledger"
  ): Promise<void> => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    if (target === "invoice") {
      setInvoiceFilename(file.name);
      setInvoiceRaw(text);
      return;
    }
    setLedgerFilename(file.name);
    setLedgerRaw(text);
  };

  const handleVerticalChange = (nextVertical: TaskVerticalId): void => {
    setVertical(nextVertical);
    const meta = getVerticalMeta(nextVertical);
    setChecklistText(meta.defaultChecklist.join("\n"));
  };

  const handleCreateTask = async (e: React.FormEvent<HTMLFormElement>): Promise<void> => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const checklistLabels = checklistText
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await apiFetch<{ task: ReconciliationTask }>("/v1/tasks", {
        method: "POST",
        body: JSON.stringify({
          title,
          vertical,
          description,
          bountyUsdc: Number(bountyUsdc),
          bountyAsset,
          invoiceFilename,
          ledgerFilename,
          invoiceRaw,
          ledgerRaw,
          checklistLabels,
        }),
      });
      setShowCreate(false);
      router.push(`/tasks/${res.task.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create work order");
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = async (): Promise<void> => {
    await apiFetch("/v1/auth/logout", { method: "POST" }).catch(() => {});
    router.replace("/login");
  };

  if (loading || !user) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm text-zinc-400">
        Loading Verifai workspace...
      </div>
    );
  }

  const isBusiness = user.defaultRole === "business";
  const selectedVerticalMeta = getVerticalMeta(vertical);

  const workerAvailableTasks = tasks.filter((t) => !t.workerId && t.status === "open");
  const workerMyTasks = tasks.filter((t) => t.workerId === user.id);
  const workerActiveTasks = workerMyTasks.filter(
    (t) => t.status !== "completed" && t.status !== "resolved"
  );
  const workerCompletedTasks = workerMyTasks.filter(
    (t) => t.status === "completed" || t.status === "resolved"
  );
  const workerTotalEarned = workerCompletedTasks.reduce(
    (acc, t) => acc + Number(t.bountyUsdc || 0),
    0
  );

  const businessNeedsAction = tasks.filter(
    (t) =>
      t.status === "claimed" ||
      t.status === "escrow_deployed" ||
      t.status === "in_review" ||
      t.status === "approved"
  );
  const businessCompleted = tasks.filter(
    (t) => t.status === "completed" || t.status === "resolved"
  );
  const businessTotalVolume = tasks.reduce((acc, t) => acc + Number(t.bountyUsdc || 0), 0);

  const roleScopedTasks = isBusiness
    ? tasks.filter((t) => {
        if (businessTab === "open") return t.status === "open";
        if (businessTab === "needs_funding") {
          return t.status === "claimed" || t.status === "escrow_deployed";
        }
        if (businessTab === "in_review") {
          return t.status === "in_review" || t.status === "approved";
        }
        if (businessTab === "completed") {
          return t.status === "completed" || t.status === "resolved";
        }
        return true;
      })
    : workerTab === "available"
      ? workerAvailableTasks
      : workerMyTasks;

  const verticalCounts = roleScopedTasks.reduce<Record<string, number>>((acc, item) => {
    acc[item.vertical] = (acc[item.vertical] ?? 0) + 1;
    return acc;
  }, {});

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredTasks = roleScopedTasks.filter((t) => {
    const matchesVertical = filterVertical === "all" || t.vertical === filterVertical;
    const matchesQuery =
      normalizedQuery.length === 0 ||
      t.title.toLowerCase().includes(normalizedQuery) ||
      t.description.toLowerCase().includes(normalizedQuery);
    return matchesVertical && matchesQuery;
  });

  const explorerNet =
    process.env.NEXT_PUBLIC_STELLAR_NETWORK === "mainnet" ? "public" : "testnet";

  return (
    <div className="min-h-screen flex flex-col bg-verifai-grid">
      <header className="sticky top-0 z-20 border-b border-zinc-800 bg-[#070a0f]/95 backdrop-blur-xl">
        <div className="mx-auto max-w-6xl px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Link href="/">
              <VerifaiLogo size="sm" />
            </Link>
            <span
              className={clsx(
                "inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide",
                {
                  "border-emerald-500/40 bg-emerald-500/10 text-emerald-300": isBusiness,
                  "border-sky-500/40 bg-sky-500/10 text-sky-300": !isBusiness,
                }
              )}
            >
              {user.smartAccountId && (
          <div className="rounded-xl border border-zinc-800 bg-[#0c111b] p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-2 text-xs font-semibold text-zinc-100">
                <Fingerprint className="h-4 w-4 text-sky-400 shrink-0" />
                <span>
                  {isBusiness
                    ? "Operator Passkey Smart Account (Air-Gapped from Corporate Treasury)"
                    : "Worker Passkey Smart Account (Gasless Payout Account)"}
                </span>
              </div>
              <p className="text-xs text-zinc-400">
                {isBusiness
                  ? "Fund this Smart Account from your company treasury or exchange with exact task budgets. Escrow deployment, locking, approval, and release sign with 1-click Passkey."
                  : "All completed work order payouts settle directly to this Smart Account on Soroban with zero XLM gas fees."}
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <code className="rounded-md border border-zinc-800 bg-[#070a0f] px-2.5 py-1 font-mono text-[11px] text-zinc-300 break-all">
                  {user.smartAccountId}
                </code>
                <button
                  type="button"
                  onClick={() => void handleCopySmartAccount()}
                  className="inline-flex items-center gap-1.5 rounded-md border border-zinc-700 bg-[#070a0f] px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:border-zinc-600"
                >
                  {copiedAddr ? (
                    <>
                      <Check className="h-3 w-3 text-emerald-400" /> Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" /> Copy Address
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="flex items-center gap-3 shrink-0 border-t md:border-t-0 md:border-l border-zinc-800 pt-3 md:pt-0 md:pl-5">
              <div className="grid grid-cols-3 gap-4 text-right font-mono text-xs">
                <div>
                  <div className="text-[10px] text-zinc-500">USDC</div>
                  <div className="font-semibold text-emerald-400">
                    {balances?.balances.USDC ?? "0.00"}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-zinc-500">EURC</div>
                  <div className="font-semibold text-zinc-200">
                    {balances?.balances.EURC ?? "0.00"}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-zinc-500">PYUSD</div>
                  <div className="font-semibold text-zinc-200">
                    {balances?.balances.PYUSD ?? "0.00"}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void handleRefreshBalances()}
                disabled={refreshingBal}
                className="rounded-lg border border-zinc-800 bg-[#070a0f] p-2 text-zinc-400 hover:text-zinc-100"
                title="Refresh live Soroban token balances"
              >
                <RefreshCw
                  className={clsx("h-3.5 w-3.5", { "animate-spin": refreshingBal })}
                />
              </button>
            </div>
          </div>
        )}

        {isBusiness ? (
                <>
                  <Building2 className="h-3.5 w-3.5" /> Business Console
                </>
              ) : (
                <>
                  <Briefcase className="h-3.5 w-3.5" /> Worker Console
                </>
              )}
            </span>
          </div>

          <div className="flex items-center gap-3 text-xs">
            {user.smartAccountId ? (
              <div className="inline-flex items-center rounded-lg border border-zinc-800 bg-[#0c111b] overflow-hidden">
                <a
                  href={`https://stellar.expert/explorer/${explorerNet}/contract/${user.smartAccountId}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 font-mono text-sky-300 hover:bg-zinc-900"
                  title="View your Passkey Smart Account on Stellar Expert"
                >
                  <Fingerprint className="h-3.5 w-3.5" />
                  {user.smartAccountId.slice(0, 5)}...{user.smartAccountId.slice(-4)}
                </a>
                <button
                  type="button"
                  onClick={() => void handleCopySmartAccount()}
                  className="border-l border-zinc-800 px-2.5 py-1.5 text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100"
                  title="Copy Smart Account address to top up funds"
                >
                  {copiedAddr ? (
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={passkeyBusy}
                onClick={() => void handleCreatePasskey()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/10 px-3 py-1.5 font-medium text-sky-300 hover:bg-sky-500/20 disabled:opacity-50"
              >
                <Fingerprint className="h-3.5 w-3.5" />
                {passkeyBusy ? "Deploying..." : "Create Passkey Account"}
              </button>
            )}
            {isBusiness && (
              <button
                type="button"
                onClick={() => setShowCreate(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-1.5 font-semibold text-zinc-950 hover:bg-emerald-400"
              >
                <Plus className="h-3.5 w-3.5" /> New Work Order
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="text-zinc-400 hover:text-zinc-100 p-1.5"
              aria-label="Sign out"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 mx-auto max-w-6xl px-6 py-10 w-full space-y-6">
        {oracleRates && (
          <div className="rounded-xl border border-zinc-800 bg-[#0c111b] px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
            <span className="font-semibold text-emerald-400">
              Live Reflector SEP-40 Oracle (On-Chain Soroban):
            </span>
            <div className="flex flex-wrap items-center gap-4 font-mono text-zinc-300">
              {["EUR", "GBP", "XLM", "USDC"].map((sym) => {
                const pt = oracleRates.rates[sym];
                if (!pt) return null;
                return (
                  <span key={sym}>
                    {sym}/USD <strong className="text-zinc-50">${pt.usdPrice.toFixed(4)}</strong>
                  </span>
                );
              })}
            </div>
          </div>
        )}

        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold text-zinc-50">
              {isBusiness ? "Company Work Orders & Escrow" : "Verified Specialist Work Queue"}
            </h1>
            <p className="text-sm text-zinc-400 mt-1">
              {isBusiness
                ? "Post private operational datasets, lock non-custodial Stellar escrow bounties, and approve ZK-verified deliverables. Other companies cannot view your orders."
                : "Claim open work orders across claims, medical billing, taxes, benefits, immigration, M&A, supply chain, and global trade. Client records unlock upon claim."}
            </p>
          </div>
          <div className="text-xs text-zinc-400 shrink-0">
            Signed in as <span className="text-zinc-100 font-medium">{user.name}</span>
          </div>
        </div>

        {user.smartAccountId && (
          <div className="rounded-xl border border-zinc-800 bg-[#0c111b] p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-2 text-xs font-semibold text-zinc-100">
                <Fingerprint className="h-4 w-4 text-sky-400 shrink-0" />
                <span>
                  {isBusiness
                    ? "Operator Passkey Smart Account (Air-Gapped from Corporate Treasury)"
                    : "Worker Passkey Smart Account (Gasless Payout Account)"}
                </span>
              </div>
              <p className="text-xs text-zinc-400">
                {isBusiness
                  ? "Fund this Smart Account from your company treasury or exchange with exact task budgets. Escrow deployment, locking, approval, and release sign with 1-click Passkey."
                  : "All completed work order payouts settle directly to this Smart Account on Soroban with zero XLM gas fees."}
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <code className="rounded-md border border-zinc-800 bg-[#070a0f] px-2.5 py-1 font-mono text-[11px] text-zinc-300 break-all">
                  {user.smartAccountId}
                </code>
                <button
                  type="button"
                  onClick={() => void handleCopySmartAccount()}
                  className="inline-flex items-center gap-1.5 rounded-md border border-zinc-700 bg-[#070a0f] px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:border-zinc-600"
                >
                  {copiedAddr ? (
                    <>
                      <Check className="h-3 w-3 text-emerald-400" /> Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" /> Copy Address
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="flex items-center gap-3 shrink-0 border-t md:border-t-0 md:border-l border-zinc-800 pt-3 md:pt-0 md:pl-5">
              <div className="grid grid-cols-3 gap-4 text-right font-mono text-xs">
                <div>
                  <div className="text-[10px] text-zinc-500">USDC</div>
                  <div className="font-semibold text-emerald-400">
                    {balances?.balances.USDC ?? "0.00"}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-zinc-500">EURC</div>
                  <div className="font-semibold text-zinc-200">
                    {balances?.balances.EURC ?? "0.00"}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-zinc-500">PYUSD</div>
                  <div className="font-semibold text-zinc-200">
                    {balances?.balances.PYUSD ?? "0.00"}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void handleRefreshBalances()}
                disabled={refreshingBal}
                className="rounded-lg border border-zinc-800 bg-[#070a0f] p-2 text-zinc-400 hover:text-zinc-100"
                title="Refresh live Soroban token balances"
              >
                <RefreshCw
                  className={clsx("h-3.5 w-3.5", { "animate-spin": refreshingBal })}
                />
              </button>
            </div>
          </div>
        )}

        {isBusiness ? (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <SummaryStat label="Company Work Orders" value={String(tasks.length)} />
            <SummaryStat
              label="Total Escrow Volume"
              value={`$${businessTotalVolume.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
              accent="emerald"
            />
            <SummaryStat
              label="Needs Action"
              value={String(businessNeedsAction.length)}
              accent={businessNeedsAction.length > 0 ? "amber" : "default"}
            />
            <SummaryStat label="Settled Payouts" value={String(businessCompleted.length)} />
          </div>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <SummaryStat
              label="Available Queue"
              value={String(workerAvailableTasks.length)}
              accent="sky"
            />
            <SummaryStat label="My Active Jobs" value={String(workerActiveTasks.length)} />
            <SummaryStat label="Completed Jobs" value={String(workerCompletedTasks.length)} />
            <SummaryStat
              label="Total Earned"
              value={`$${workerTotalEarned.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
              accent="emerald"
            />
          </div>
        )}

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-2">
          {user.smartAccountId && (
          <div className="rounded-xl border border-zinc-800 bg-[#0c111b] p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-2 text-xs font-semibold text-zinc-100">
                <Fingerprint className="h-4 w-4 text-sky-400 shrink-0" />
                <span>
                  {isBusiness
                    ? "Operator Passkey Smart Account (Air-Gapped from Corporate Treasury)"
                    : "Worker Passkey Smart Account (Gasless Payout Account)"}
                </span>
              </div>
              <p className="text-xs text-zinc-400">
                {isBusiness
                  ? "Fund this Smart Account from your company treasury or exchange with exact task budgets. Escrow deployment, locking, approval, and release sign with 1-click Passkey."
                  : "All completed work order payouts settle directly to this Smart Account on Soroban with zero XLM gas fees."}
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <code className="rounded-md border border-zinc-800 bg-[#070a0f] px-2.5 py-1 font-mono text-[11px] text-zinc-300 break-all">
                  {user.smartAccountId}
                </code>
                <button
                  type="button"
                  onClick={() => void handleCopySmartAccount()}
                  className="inline-flex items-center gap-1.5 rounded-md border border-zinc-700 bg-[#070a0f] px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:border-zinc-600"
                >
                  {copiedAddr ? (
                    <>
                      <Check className="h-3 w-3 text-emerald-400" /> Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" /> Copy Address
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="flex items-center gap-3 shrink-0 border-t md:border-t-0 md:border-l border-zinc-800 pt-3 md:pt-0 md:pl-5">
              <div className="grid grid-cols-3 gap-4 text-right font-mono text-xs">
                <div>
                  <div className="text-[10px] text-zinc-500">USDC</div>
                  <div className="font-semibold text-emerald-400">
                    {balances?.balances.USDC ?? "0.00"}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-zinc-500">EURC</div>
                  <div className="font-semibold text-zinc-200">
                    {balances?.balances.EURC ?? "0.00"}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-zinc-500">PYUSD</div>
                  <div className="font-semibold text-zinc-200">
                    {balances?.balances.PYUSD ?? "0.00"}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void handleRefreshBalances()}
                disabled={refreshingBal}
                className="rounded-lg border border-zinc-800 bg-[#070a0f] p-2 text-zinc-400 hover:text-zinc-100"
                title="Refresh live Soroban token balances"
              >
                <RefreshCw
                  className={clsx("h-3.5 w-3.5", { "animate-spin": refreshingBal })}
                />
              </button>
            </div>
          </div>
        )}

        {isBusiness ? (
            <div className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-zinc-800 bg-[#0c111b] p-1 text-xs">
              {(
                [
                  { id: "all", label: "All", count: tasks.length },
                  {
                    id: "open",
                    label: "Open",
                    count: tasks.filter((t) => t.status === "open").length,
                  },
                  {
                    id: "needs_funding",
                    label: "Needs Escrow",
                    count: tasks.filter(
                      (t) => t.status === "claimed" || t.status === "escrow_deployed"
                    ).length,
                  },
                  {
                    id: "in_review",
                    label: "In Review",
                    count: tasks.filter(
                      (t) => t.status === "in_review" || t.status === "approved"
                    ).length,
                  },
                  { id: "completed", label: "Settled", count: businessCompleted.length },
                ] as Array<{ id: BusinessTab; label: string; count: number }>
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setBusinessTab(tab.id)}
                  className={clsx(
                    "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition-colors",
                    {
                      "bg-zinc-100 text-zinc-950 font-semibold": businessTab === tab.id,
                      "text-zinc-400 hover:text-zinc-100": businessTab !== tab.id,
                    }
                  )}
                >
                  <span>{tab.label}</span>
                  <span
                    className={clsx("font-mono text-[10px]", {
                      "text-zinc-600": businessTab === tab.id,
                      "text-zinc-500": businessTab !== tab.id,
                    })}
                  >
                    {tab.count}
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <div className="inline-flex items-center gap-1 rounded-xl border border-zinc-800 bg-[#0c111b] p-1 text-xs self-start">
              <button
                type="button"
                onClick={() => setWorkerTab("available")}
                className={clsx(
                  "inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 font-medium transition-colors",
                  {
                    "bg-zinc-100 text-zinc-950 font-semibold": workerTab === "available",
                    "text-zinc-400 hover:text-zinc-100": workerTab !== "available",
                  }
                )}
              >
                <span>Available Queue</span>
                <span
                  className={clsx("font-mono text-[10px]", {
                    "text-zinc-600": workerTab === "available",
                    "text-zinc-500": workerTab !== "available",
                  })}
                >
                  {workerAvailableTasks.length}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setWorkerTab("my_jobs")}
                className={clsx(
                  "inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 font-medium transition-colors",
                  {
                    "bg-zinc-100 text-zinc-950 font-semibold": workerTab === "my_jobs",
                    "text-zinc-400 hover:text-zinc-100": workerTab !== "my_jobs",
                  }
                )}
              >
                <span>My Jobs</span>
                <span
                  className={clsx("font-mono text-[10px]", {
                    "text-zinc-600": workerTab === "my_jobs",
                    "text-zinc-500": workerTab !== "my_jobs",
                  })}
                >
                  {workerMyTasks.length}
                </span>
              </button>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 sm:flex-none sm:w-56">
              <Search className="h-3.5 w-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search work orders..."
                className="h-9 w-full rounded-lg border border-zinc-800 bg-[#0c111b] pl-8 pr-7 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-zinc-600 focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-200"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <VerticalFilterMenu
              value={filterVertical}
              onChange={setFilterVertical}
              counts={verticalCounts}
              totalCount={roleScopedTasks.length}
            />
          </div>
        </div>

        {error && (
          <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-3.5 text-xs text-red-300">
            {error}
          </div>
        )}

        {filteredTasks.length === 0 ? (
          <div className="rounded-xl border border-zinc-800 bg-[#0c111b] p-12 text-center">
            <h2 className="text-lg font-semibold text-zinc-100">
              {isBusiness
                ? "No company work orders match this filter"
                : workerTab === "available"
                  ? "No open work orders available in this vertical"
                  : "You have not claimed any jobs yet"}
            </h2>
            <p className="mt-2 text-sm text-zinc-400 max-w-lg mx-auto">
              {isBusiness
                ? "Create a new work order with your primary and ledger files to flag variances automatically and lock a Stellar escrow bounty."
                : workerTab === "available"
                  ? "Businesses publish new insurance, medical billing, tax, and global trade work orders here. Check back shortly or switch verticals."
                  : "Open the Available Work Queue to claim a work order and start earning verified Stellar payouts."}
            </p>
            {isBusiness && (
              <button
                type="button"
                onClick={() => setShowCreate(true)}
                className="mt-6 inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-4 py-2 text-sm font-semibold text-zinc-950 hover:bg-emerald-400"
              >
                <Plus className="h-4 w-4" /> Create First Work Order
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {filteredTasks.map((taskItem) => {
              const vMeta = getVerticalMeta(taskItem.vertical);
              const badge = getNextActionBadge(taskItem, isBusiness);
              return (
                <Link
                  key={taskItem.id}
                  href={`/tasks/${taskItem.id}`}
                  className="group rounded-xl border border-zinc-800 bg-[#0c111b] p-6 hover:border-emerald-500/40 transition-colors flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1.5 rounded-md border border-zinc-800 bg-[#070a0f] px-2.5 py-0.5 text-[11px] font-medium text-zinc-300">
                          <VerticalIcon verticalId={vMeta.id} className="h-3 w-3 text-emerald-400" />
                          {vMeta.label}
                        </span>
                        <span
                          className={clsx(
                            "rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                            {
                              "border-emerald-500/30 bg-emerald-500/10 text-emerald-300":
                                badge.tone === "emerald",
                              "border-amber-500/30 bg-amber-500/10 text-amber-300":
                                badge.tone === "amber",
                              "border-sky-500/30 bg-sky-500/10 text-sky-300":
                                badge.tone === "sky",
                              "border-zinc-700 bg-zinc-800 text-zinc-300": badge.tone === "zinc",
                            }
                          )}
                        >
                          {badge.label}
                        </span>
                      </div>
                      <span className="font-mono text-sm font-bold text-emerald-400 shrink-0">
                        {taskItem.bountyUsdc} {taskItem.bountyAsset || "USDC"}
                      </span>
                    </div>
                    <h2 className="text-lg font-semibold text-zinc-100 group-hover:text-emerald-300 transition-colors">
                      {taskItem.title}
                    </h2>
                    <p className="mt-1.5 text-xs text-zinc-400 line-clamp-2">
                      {taskItem.description}
                    </p>
                  </div>

                  <div className="mt-5 pt-4 border-t border-zinc-800 flex items-center justify-between text-xs text-zinc-400">
                    <span className="inline-flex items-center gap-1.5">
                      <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />
                      {taskItem.reconciliationSummary.discrepancies.length} flags (variance{" "}
                      {taskItem.reconciliationSummary.netVariance})
                    </span>
                    <span className="inline-flex items-center gap-1 text-zinc-200 font-medium">
                      {isBusiness
                        ? "Manage Order"
                        : taskItem.workerId === user.id
                          ? "Continue Job"
                          : "Inspect & Claim"}{" "}
                      <ArrowRight className="h-3.5 w-3.5" />
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        )}

        {isBusiness && (
          <div className="pt-4">
            <StellarTreasuryPanel
              userSmartAccountId={user.smartAccountId}
              userStellarAddress={user.stellarAddress}
              defaultAmount="100"
            />
          </div>
        )}

        {!isBusiness && (
          <div className="rounded-xl border border-zinc-800 bg-[#0c111b] p-4 flex items-center gap-3 text-xs text-zinc-400">
            <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0" />
            <span>
              Confidentiality Policy: Client financial, medical, and legal records stay redacted
              until you claim a work order. Payouts settle directly to your Stellar wallet through
              non-custodial Trustless Work escrow.
            </span>
          </div>
        )}
      </main>

      {isBusiness && showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 px-4 py-6 overflow-y-auto">
          <div className="w-full max-w-2xl rounded-xl border border-zinc-800 bg-zinc-900 p-6 my-auto">
            <h2 className="text-lg font-semibold text-zinc-100">
              Create B2B Work Order
            </h2>
            <form onSubmit={(e) => void handleCreateTask(e)} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1">
                  Specialist Vertical
                </label>
                <select
                  value={vertical}
                  onChange={(e) => handleVerticalChange(e.target.value as TaskVerticalId)}
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
                >
                  {YC_VERTICALS.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label}: {v.tagline}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-zinc-300 mb-1">
                    Work Order Title
                  </label>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Q4 Vendor Invoices vs Bank Statement"
                    className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1">
                    Bounty Amount
                  </label>
                  <input
                    type="number"
                    required
                    min="1"
                    step="0.01"
                    value={bountyUsdc}
                    onChange={(e) => setBountyUsdc(e.target.value)}
                    className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm font-mono text-zinc-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1">
                    Escrow Dollar
                  </label>
                  <select
                    value={bountyAsset}
                    onChange={(e) => setBountyAsset(e.target.value as SupportedSettlementAsset)}
                    className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm font-mono text-zinc-100"
                  >
                    <option value="USDC">USDC (Circle)</option>
                    <option value="EURC">EURC (Euro Coin)</option>
                    <option value="PYUSD">PYUSD (PayPal)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1">Instructions</label>
                <textarea
                  required
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Verify all vendor invoices against settled bank ledger rows and document any variance."
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1">
                    {selectedVerticalMeta.primaryDocLabel}
                  </label>
                  <input
                    type="file"
                    accept=".csv,.json,.txt"
                    onChange={(e) => void handleFileUpload(e, "invoice")}
                    className="block w-full text-xs text-zinc-400 file:mr-3 file:rounded file:border-0 file:bg-zinc-800 file:px-3 file:py-1.5 file:text-xs file:text-zinc-200"
                  />
                  <textarea
                    required
                    rows={4}
                    value={invoiceRaw}
                    onChange={(e) => setInvoiceRaw(e.target.value)}
                    placeholder="CSV, JSON, or clause-per-line text..."
                    className="mt-2 w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs font-mono text-zinc-200"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1">
                    {selectedVerticalMeta.secondaryDocLabel}
                  </label>
                  <input
                    type="file"
                    accept=".csv,.json,.txt"
                    onChange={(e) => void handleFileUpload(e, "ledger")}
                    className="block w-full text-xs text-zinc-400 file:mr-3 file:rounded file:border-0 file:bg-zinc-800 file:px-3 file:py-1.5 file:text-xs file:text-zinc-200"
                  />
                  <textarea
                    required
                    rows={4}
                    value={ledgerRaw}
                    onChange={(e) => setLedgerRaw(e.target.value)}
                    placeholder="CSV, JSON, or reference checklist text..."
                    className="mt-2 w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs font-mono text-zinc-200"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1">
                  Acceptance Checklist (one item per line)
                </label>
                <textarea
                  required
                  rows={3}
                  value={checklistText}
                  onChange={(e) => setChecklistText(e.target.value)}
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-200"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="rounded-lg border border-zinc-700 px-4 py-2 text-xs text-zinc-300 hover:bg-zinc-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
                >
                  {submitting ? "Parsing & Reconciling..." : "Publish Work Order"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

interface SummaryStatProps {
  label: string;
  value: string;
  accent?: "default" | "emerald" | "amber" | "sky";
}

const SummaryStat = ({
  label,
  value,
  accent = "default",
}: SummaryStatProps): React.JSX.Element => {
  return (
    <div className="rounded-xl border border-zinc-800 bg-[#0c111b] p-4">
      <div className="text-[11px] font-medium text-zinc-400">{label}</div>
      <div
        className={clsx("mt-1 font-mono text-xl font-bold", {
          "text-zinc-100": accent === "default",
          "text-emerald-400": accent === "emerald",
          "text-amber-400": accent === "amber",
          "text-sky-400": accent === "sky",
        })}
      >
        {value}
      </div>
    </div>
  );
};

export default TasksPage;
