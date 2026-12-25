"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import clsx from "clsx";
import { Plus, Wallet, LogOut, ArrowRight, AlertTriangle, Fingerprint } from "lucide-react";
import { VerifaiLogo } from "@/components/VerifaiLogo";
import {
  apiFetch,
  type OracleSnapshot,
  type ReconciliationTask,
  type SupportedSettlementAsset,
  type User,
} from "@/lib/api";
import { connectStellarWallet } from "@/lib/stellarWallet";
import { createPasskeySmartAccount } from "@/lib/smartAccount";
import { getVerticalMeta, YC_VERTICALS, type TaskVerticalId } from "@/lib/verticals";

const TasksPage = (): React.JSX.Element => {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [tasks, setTasks] = useState<ReconciliationTask[]>([]);
  const [oracleRates, setOracleRates] = useState<OracleSnapshot | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState<boolean>(false);
  const [filterVertical, setFilterVertical] = useState<string>("all");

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
      const [res, oracle] = await Promise.all([
        apiFetch<{ tasks: ReconciliationTask[] }>("/v1/tasks"),
        apiFetch<OracleSnapshot>("/v1/oracle/rates").catch(() => null),
      ]);
      setTasks(res.tasks);
      setOracleRates(oracle);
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

  const handleBindWallet = async (): Promise<void> => {
    setError(null);
    try {
      const addr = await connectStellarWallet();
      const res = await apiFetch<{ user: User }>("/v1/auth/wallet", {
        method: "PATCH",
        body: JSON.stringify({ stellarAddress: addr }),
      });
      setUser(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to connect Stellar wallet");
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
      setError(err instanceof Error ? err.message : "Failed to create task");
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = async (): Promise<void> => {
    await apiFetch("/v1/auth/logout", { method: "POST" }).catch(() => {});
    router.replace("/login");
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm text-zinc-400">
        Loading Verifai workspace...
      </div>
    );
  }

  const selectedVerticalMeta = getVerticalMeta(vertical);
  const filteredTasks =
    filterVertical === "all"
      ? tasks
      : tasks.filter((t) => t.vertical === filterVertical);

  return (
    <div className="min-h-screen flex flex-col bg-verifai-grid">
      <header className="sticky top-0 z-20 border-b border-white/10 bg-[#070a0f]/85 backdrop-blur-xl">
        <div className="mx-auto max-w-6xl px-6 h-16 flex items-center justify-between gap-4">
          <Link href="/">
            <VerifaiLogo size="sm" />
          </Link>

          <div className="flex items-center gap-3 text-xs">
            {user?.smartAccountId ? (
              <a
                href={`https://stellar.expert/explorer/${process.env.NEXT_PUBLIC_STELLAR_NETWORK === "mainnet" ? "public" : "testnet"}/contract/${user.smartAccountId}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-1.5 font-mono text-sky-300 hover:bg-sky-500/20"
                title="View your Passkey Smart Account on Stellar Expert"
              >
                <Fingerprint className="h-3.5 w-3.5" />
                {user.smartAccountId.slice(0, 5)}...{user.smartAccountId.slice(-4)}
              </a>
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
            {user?.stellarAddress ? (
              <button
                type="button"
                onClick={() => void handleBindWallet()}
                className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 font-mono text-emerald-300 hover:bg-emerald-500/20"
                title="Click to switch connected Stellar wallet"
              >
                {user.stellarAddress.slice(0, 6)}...{user.stellarAddress.slice(-4)}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleBindWallet()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 font-medium text-amber-300 hover:bg-amber-500/20"
              >
                <Wallet className="h-3.5 w-3.5" /> Connect Stellar Wallet
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowCreate(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-1.5 font-semibold text-zinc-950 hover:bg-emerald-400"
            >
              <Plus className="h-3.5 w-3.5" /> New Expert Task
            </button>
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

      <main className="flex-1 mx-auto max-w-6xl px-6 py-10 w-full">
        {oracleRates && (
          <div className="mb-6 rounded-xl border border-zinc-800 bg-[#0c111b] px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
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

        <div className="mb-6">
          <h1 className="font-display text-2xl font-bold text-zinc-50">
            AI-Guided Specialist Work Queue
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Claim a verified task across insurance claims, medical billing, taxes, benefits,
            immigration, M&amp;A, supply chain, or global trade, and get paid in Stellar USDC.
          </p>
        </div>

        <div className="mb-6 flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => setFilterVertical("all")}
            className={clsx("rounded-lg px-3 py-1.5 font-medium border transition-colors", {
              "bg-emerald-500 text-zinc-950 border-emerald-500 font-semibold":
                filterVertical === "all",
              "bg-[#0c111b] text-zinc-400 border-zinc-800 hover:text-zinc-200":
                filterVertical !== "all",
            })}
          >
            All Verticals
          </button>
          {YC_VERTICALS.map((v) => (
            <button
              key={v.id}
              type="button"
              onClick={() => setFilterVertical(v.id)}
              className={clsx("rounded-lg px-3 py-1.5 font-medium border transition-colors", {
                "bg-emerald-500 text-zinc-950 border-emerald-500 font-semibold":
                  filterVertical === v.id,
                "bg-[#0c111b] text-zinc-400 border-zinc-800 hover:text-zinc-200":
                  filterVertical !== v.id,
              })}
            >
              {v.label}
            </button>
          ))}
        </div>

        {error && (
          <div className="mb-6 rounded-lg border border-red-500/30 bg-red-500/10 p-3.5 text-xs text-red-300">
            {error}
          </div>
        )}

        {filteredTasks.length === 0 ? (
          <div className="rounded-xl border border-zinc-800 bg-[#0c111b] p-12 text-center">
            <h2 className="text-lg font-semibold text-zinc-100">No tasks in this vertical yet</h2>
            <p className="mt-2 text-sm text-zinc-400">
              Post documents or CSV/JSON schedules to automatically flag variances and lock a USDC
              escrow bounty.
            </p>
            <button
              type="button"
              onClick={() => setShowCreate(true)}
              className="mt-6 inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-4 py-2 text-sm font-semibold text-zinc-950 hover:bg-emerald-400"
            >
              <Plus className="h-4 w-4" /> Create First Task
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {filteredTasks.map((taskItem) => {
              const vMeta = getVerticalMeta(taskItem.vertical);
              return (
                <Link
                  key={taskItem.id}
                  href={`/tasks/${taskItem.id}`}
                  className="group rounded-xl border border-zinc-800 bg-[#0c111b] p-6 hover:border-emerald-500/40 transition-colors flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-3">
                      <div className="flex items-center gap-2">
                        <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300">
                          {vMeta.label}
                        </span>
                        <span className="rounded-full bg-zinc-800 px-2.5 py-0.5 text-[11px] font-medium text-zinc-300 capitalize">
                          {taskItem.status.replace(/_/g, " ")}
                        </span>
                      </div>
                      <span className="font-mono text-sm font-bold text-emerald-400">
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

                  <div className="mt-5 pt-4 border-t border-zinc-800/80 flex items-center justify-between text-xs text-zinc-400">
                    <span className="inline-flex items-center gap-1.5">
                      <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />
                      {taskItem.reconciliationSummary.discrepancies.length} flags (variance{" "}
                      {taskItem.reconciliationSummary.netVariance})
                    </span>
                    <span className="inline-flex items-center gap-1 text-zinc-200 font-medium">
                      Open <ArrowRight className="h-3.5 w-3.5" />
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </main>

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 px-4 py-6 overflow-y-auto">
          <div className="w-full max-w-2xl rounded-xl border border-zinc-800 bg-zinc-900 p-6 my-auto">
            <h2 className="text-lg font-semibold text-zinc-100">
              Create AI-Guided Expert Task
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
                  <label className="block text-xs font-medium text-zinc-300 mb-1">Task Title</label>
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
                  {submitting ? "Parsing & Reconciling..." : "Create Task"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default TasksPage;
