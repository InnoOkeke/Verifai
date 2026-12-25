"use client";

import React, { useRef, useState } from "react";
import clsx from "clsx";
import {
  ArrowLeft,
  ArrowRight,
  Clock,
  FileText,
  Lock,
  Plus,
  Trash2,
  UploadCloud,
  X,
} from "lucide-react";
import { VerticalIcon } from "@/components/VerticalFilterMenu";
import {
  apiFetch,
  type ReconciliationTask,
  type SupportedSettlementAsset,
} from "@/lib/api";
import {
  DELIVERABLE_PRESETS,
  getVerticalMeta,
  YC_VERTICALS,
  type TaskVerticalId,
} from "@/lib/verticals";

interface UploadedVaultFile {
  id: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  base64: string;
}

interface CreateWorkOrderModalProps {
  onClose: () => void;
  onCreated: (taskId: string) => void;
}

type OrderStep = 1 | 2;
type WorkMode = "general" | "reconcile";
type SlaPreset = "24h" | "48h" | "5d" | "7d" | "custom";

const readFileAsBase64 = (file: File): Promise<string> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const commaIdx = result.indexOf(",");
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error(`Failed to read ${file.name}`));
    reader.readAsDataURL(file);
  });
};

const computeDeadlineIso = (preset: SlaPreset, customDate: string): string | null => {
  const now = Date.now();
  if (preset === "24h") return new Date(now + 24 * 60 * 60 * 1000).toISOString();
  if (preset === "48h") return new Date(now + 48 * 60 * 60 * 1000).toISOString();
  if (preset === "5d") return new Date(now + 5 * 24 * 60 * 60 * 1000).toISOString();
  if (preset === "7d") return new Date(now + 7 * 24 * 60 * 60 * 1000).toISOString();
  if (preset === "custom" && customDate) {
    const parsed = new Date(`${customDate}T23:59:59Z`);
    return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
  }
  return null;
};

export const CreateWorkOrderModal = ({
  onClose,
  onCreated,
}: CreateWorkOrderModalProps): React.JSX.Element => {
  const [step, setStep] = useState<OrderStep>(1);
  const [vertical, setVertical] = useState<TaskVerticalId>("insurance_claims");
  const [customVerticalLabel, setCustomVerticalLabel] = useState<string>("");
  const [title, setTitle] = useState<string>("");
  const [description, setDescription] = useState<string>("");
  const [deliverablePreset, setDeliverablePreset] = useState<string>(
    YC_VERTICALS[0].defaultDeliverable
  );
  const [customDeliverable, setCustomDeliverable] = useState<string>("");
  const [slaPreset, setSlaPreset] = useState<SlaPreset>("48h");
  const [customDate, setCustomDate] = useState<string>("");
  const [bountyUsdc, setBountyUsdc] = useState<string>("75");
  const [bountyAsset, setBountyAsset] = useState<SupportedSettlementAsset>("USDC");

  const [mode, setMode] = useState<WorkMode>("general");
  const [attachments, setAttachments] = useState<UploadedVaultFile[]>([]);
  const [primaryFile, setPrimaryFile] = useState<UploadedVaultFile | null>(null);
  const [referenceFile, setReferenceFile] = useState<UploadedVaultFile | null>(null);
  const [showRawPaste, setShowRawPaste] = useState<boolean>(false);
  const [invoiceRaw, setInvoiceRaw] = useState<string>("");
  const [ledgerRaw, setLedgerRaw] = useState<string>("");
  const [dragging, setDragging] = useState<boolean>(false);

  const [criteria, setCriteria] = useState<string[]>([...YC_VERTICALS[0].defaultChecklist]);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const multiInputRef = useRef<HTMLInputElement | null>(null);

  const selectedMeta = getVerticalMeta(vertical);

  const handleSelectVertical = (nextVertical: TaskVerticalId): void => {
    setVertical(nextVertical);
    const meta = getVerticalMeta(nextVertical);
    setDeliverablePreset(meta.defaultDeliverable);
    setCriteria([...meta.defaultChecklist]);
    setError(null);
  };

  const handleContinueStep = (): void => {
    setError(null);
    if (vertical === "custom" && customVerticalLabel.trim().length < 2) {
      setError("Enter a name for your custom workflow.");
      return;
    }
    if (title.trim().length < 3) {
      setError("Enter a clear work order title (at least 3 characters).");
      return;
    }
    if (description.trim().length < 10) {
      setError("Describe the work scope, rules, or instructions (at least 10 characters).");
      return;
    }
    if (deliverablePreset === "custom" && customDeliverable.trim().length < 2) {
      setError("Specify your custom expected deliverable format.");
      return;
    }
    if (!Number.isFinite(Number(bountyUsdc)) || Number(bountyUsdc) <= 0) {
      setError("Enter a valid positive escrow bounty amount.");
      return;
    }
    setStep(2);
  };

  const ingestFiles = async (
    fileList: FileList | null,
    slot: "attachments" | "primary" | "reference"
  ): Promise<void> => {
    if (!fileList || fileList.length === 0) return;
    setError(null);

    const files = Array.from(fileList);
    for (const file of files) {
      if (file.size > 10 * 1024 * 1024) {
        setError(`"${file.name}" exceeds the 10 MB per-file limit.`);
        return;
      }
    }

    try {
      const converted: UploadedVaultFile[] = await Promise.all(
        files.map(async (file) => ({
          id: `${file.name}-${file.size}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          filename: file.name,
          mimeType: file.type || "application/octet-stream",
          sizeBytes: file.size,
          base64: await readFileAsBase64(file),
        }))
      );

      if (slot === "primary") {
        setPrimaryFile(converted[0] ?? null);
        return;
      }
      if (slot === "reference") {
        setReferenceFile(converted[0] ?? null);
        return;
      }

      setAttachments((prev) => [...prev, ...converted].slice(0, 10));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load selected file");
    }
  };

  const handleCriterionChange = (index: number, nextValue: string): void => {
    setCriteria((prev) => prev.map((item, idx) => (idx === index ? nextValue : item)));
  };

  const handleAddCriterion = (): void => {
    if (criteria.length >= 15) return;
    setCriteria((prev) => [...prev, ""]);
  };

  const handleRemoveCriterion = (index: number): void => {
    if (criteria.length <= 1) return;
    setCriteria((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>): Promise<void> => {
    e.preventDefault();
    setError(null);

    const cleanedCriteria = criteria.map((c) => c.trim()).filter((c) => c.length >= 2);
    if (cleanedCriteria.length === 0) {
      setError("Add at least one acceptance criterion for escrow release.");
      return;
    }

    if (mode === "reconcile") {
      const hasPrimary = Boolean(primaryFile || invoiceRaw.trim().length >= 5);
      const hasRef = Boolean(referenceFile || ledgerRaw.trim().length >= 5);
      if (!hasPrimary || !hasRef) {
        setError("Auto-Compare mode requires both a primary and a reference file (or pasted data).");
        return;
      }
    }

    setSubmitting(true);
    try {
      const finalDeliverable =
        deliverablePreset === "custom" ? customDeliverable.trim() : deliverablePreset;
      const deadlineAt = computeDeadlineIso(slaPreset, customDate);

      const payload: Record<string, unknown> = {
        mode,
        vertical,
        ...(vertical === "custom" ? { customVerticalLabel: customVerticalLabel.trim() } : {}),
        title: title.trim(),
        description: description.trim(),
        deliverableFormat: finalDeliverable,
        deadlineAt,
        bountyUsdc: Number(bountyUsdc),
        bountyAsset,
        checklistLabels: cleanedCriteria,
      };

      if (mode === "reconcile") {
        if (primaryFile) {
          payload.invoiceFile = {
            filename: primaryFile.filename,
            mimeType: primaryFile.mimeType,
            base64: primaryFile.base64,
          };
        } else {
          payload.invoiceFilename = "primary_records.csv";
          payload.invoiceRaw = invoiceRaw.trim();
        }
        if (referenceFile) {
          payload.ledgerFile = {
            filename: referenceFile.filename,
            mimeType: referenceFile.mimeType,
            base64: referenceFile.base64,
          };
        } else {
          payload.ledgerFilename = "reference_ledger.csv";
          payload.ledgerRaw = ledgerRaw.trim();
        }
      } else {
        payload.attachments = attachments.map((f) => ({
          filename: f.filename,
          mimeType: f.mimeType,
          base64: f.base64,
        }));
        if (invoiceRaw.trim()) {
          payload.invoiceRaw = invoiceRaw.trim();
          payload.invoiceFilename = "work_notes.txt";
        }
      }

      const res = await apiFetch<{ task: ReconciliationTask }>("/v1/tasks", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      onCreated(res.task.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to publish work order");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 px-4 py-6 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-2xl border border-zinc-800 bg-[#0c111b] shadow-2xl my-auto overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-zinc-800 px-6 py-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-zinc-50">
              New Work Order
            </h2>
            <p className="text-[13px] text-zinc-400 mt-0.5">
              {step === 1
                ? "Define your exact scope, deliverable, turnaround SLA, and escrow bounty."
                : "Attach optional encrypted documents and set the conditions for escrow release."}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-900 hover:text-zinc-200"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 border-b border-zinc-800 bg-[#070a0f] text-[13px] font-medium">
          <button
            type="button"
            onClick={() => setStep(1)}
            className={clsx("px-6 py-2.5 text-left transition-colors border-b-2", {
              "border-emerald-500 text-zinc-100": step === 1,
              "border-transparent text-zinc-500 hover:text-zinc-300": step !== 1,
            })}
          >
            1. Scope &amp; Terms
          </button>
          <button
            type="button"
            onClick={handleContinueStep}
            className={clsx("px-6 py-2.5 text-left transition-colors border-b-2", {
              "border-emerald-500 text-zinc-100": step === 2,
              "border-transparent text-zinc-500 hover:text-zinc-300": step !== 2,
            })}
          >
            2. Documents &amp; Release Criteria
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="p-6 space-y-5">
          {error && (
            <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-300">
              {error}
            </div>
          )}

          {step === 1 ? (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[13px] font-medium text-zinc-300 mb-1.5">
                    Workflow Category
                  </label>
                  <div className="relative">
                    <select
                      value={vertical}
                      onChange={(e) => handleSelectVertical(e.target.value as TaskVerticalId)}
                      className="w-full h-11 rounded-lg border border-zinc-800 bg-[#070a0f] px-3 text-sm font-medium text-zinc-100 focus:border-zinc-600 focus:outline-none"
                    >
                      <optgroup label="Core Operations">
                        {YC_VERTICALS.filter((v) => v.tier === "core").map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.label}
                          </option>
                        ))}
                      </optgroup>
                      <optgroup label="Enterprise & Custom">
                        {YC_VERTICALS.filter((v) => v.tier === "enterprise").map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.label}
                          </option>
                        ))}
                      </optgroup>
                    </select>
                  </div>
                </div>

                {vertical === "custom" ? (
                  <div>
                    <label className="block text-[13px] font-medium text-zinc-300 mb-1.5">
                      Custom Workflow Name
                    </label>
                    <input
                      type="text"
                      value={customVerticalLabel}
                      onChange={(e) => setCustomVerticalLabel(e.target.value)}
                      placeholder="e.g. Vendor Security Audit, Lease Review"
                      className="w-full h-11 rounded-lg border border-zinc-800 bg-[#070a0f] px-3 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-zinc-600 focus:outline-none"
                    />
                  </div>
                ) : (
                  <div className="rounded-lg border border-zinc-800 bg-[#070a0f] px-3 py-2 flex items-center gap-2.5 self-end h-11">
                    <VerticalIcon verticalId={vertical} className="h-4 w-4 text-emerald-400 shrink-0" />
                    <span className="text-xs text-zinc-400 truncate">{selectedMeta.tagline}</span>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-[13px] font-medium text-zinc-300 mb-1.5">
                  Work Order Title
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={selectedMeta.exampleTitle}
                  className="w-full h-11 rounded-lg border border-zinc-800 bg-[#070a0f] px-3.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-zinc-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[13px] font-medium text-zinc-300 mb-1.5">
                  Work Brief, SOP &amp; Custom Rules
                </label>
                <textarea
                  required
                  rows={4}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder={selectedMeta.exampleBrief}
                  className="w-full rounded-lg border border-zinc-800 bg-[#070a0f] px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-500 leading-relaxed focus:border-zinc-600 focus:outline-none"
                />
                <p className="mt-1.5 text-xs text-zinc-500">
                  Injected directly into the operator&apos;s AI Copilot so every company rule and edge case is enforced.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[13px] font-medium text-zinc-300 mb-1.5">
                    Expected Deliverable
                  </label>
                  <select
                    value={deliverablePreset}
                    onChange={(e) => setDeliverablePreset(e.target.value)}
                    className="w-full h-11 rounded-lg border border-zinc-800 bg-[#070a0f] px-3 text-sm text-zinc-100 focus:border-zinc-600 focus:outline-none"
                  >
                    {DELIVERABLE_PRESETS.map((preset) => (
                      <option key={preset} value={preset}>
                        {preset}
                      </option>
                    ))}
                    <option value="custom">Custom deliverable format...</option>
                  </select>
                  {deliverablePreset === "custom" && (
                    <input
                      type="text"
                      value={customDeliverable}
                      onChange={(e) => setCustomDeliverable(e.target.value)}
                      placeholder="e.g. Annotated PDF + Summary Table"
                      className="mt-2 w-full h-10 rounded-lg border border-zinc-800 bg-[#070a0f] px-3 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-zinc-600 focus:outline-none"
                    />
                  )}
                </div>

                <div>
                  <label className="block text-[13px] font-medium text-zinc-300 mb-1.5">
                    Turnaround SLA
                  </label>
                  <div className="grid grid-cols-5 gap-1 rounded-lg border border-zinc-800 bg-[#070a0f] p-1 text-xs">
                    {(
                      [
                        { id: "24h", label: "24h" },
                        { id: "48h", label: "48h" },
                        { id: "5d", label: "5d" },
                        { id: "7d", label: "7d" },
                        { id: "custom", label: "Date" },
                      ] as Array<{ id: SlaPreset; label: string }>
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setSlaPreset(opt.id)}
                        className={clsx("h-9 rounded-md font-medium transition-colors", {
                          "bg-zinc-100 text-zinc-950 font-semibold": slaPreset === opt.id,
                          "text-zinc-400 hover:text-zinc-100": slaPreset !== opt.id,
                        })}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  {slaPreset === "custom" && (
                    <input
                      type="date"
                      value={customDate}
                      onChange={(e) => setCustomDate(e.target.value)}
                      className="mt-2 w-full h-10 rounded-lg border border-zinc-800 bg-[#070a0f] px-3 text-sm text-zinc-100 focus:border-zinc-600 focus:outline-none"
                    />
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
                <div className="sm:col-span-2">
                  <label className="block text-[13px] font-medium text-zinc-300 mb-1.5">
                    Fixed Escrow Bounty
                  </label>
                  <input
                    type="number"
                    required
                    min="1"
                    step="0.01"
                    value={bountyUsdc}
                    onChange={(e) => setBountyUsdc(e.target.value)}
                    className="w-full h-11 rounded-lg border border-zinc-800 bg-[#070a0f] px-3.5 text-sm font-semibold tabular-nums text-zinc-100 focus:border-zinc-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[13px] font-medium text-zinc-300 mb-1.5">
                    Settlement Dollar
                  </label>
                  <select
                    value={bountyAsset}
                    onChange={(e) => setBountyAsset(e.target.value as SupportedSettlementAsset)}
                    className="w-full h-11 rounded-lg border border-zinc-800 bg-[#070a0f] px-3 text-sm font-medium text-zinc-100 focus:border-zinc-600 focus:outline-none"
                  >
                    <option value="USDC">USDC (Circle)</option>
                    <option value="EURC">EURC (Euro Coin)</option>
                    <option value="PYUSD">PYUSD (PayPal)</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 border-t border-zinc-800 pt-4">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg border border-zinc-800 px-4 py-2.5 text-[13px] font-medium text-zinc-300 hover:bg-zinc-900"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleContinueStep}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-5 py-2.5 text-[13px] font-semibold text-zinc-950 hover:bg-emerald-400"
                >
                  Continue <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              <div className="space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <label className="text-xs font-medium text-zinc-200">
                    Source Documents (Optional)
                  </label>
                  <div className="inline-flex rounded-lg border border-zinc-800 bg-[#070a0f] p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setMode("general")}
                      className={clsx("rounded-md px-2.5 py-1 font-medium transition-colors", {
                        "bg-zinc-100 text-zinc-950 font-semibold": mode === "general",
                        "text-zinc-400 hover:text-zinc-200": mode !== "general",
                      })}
                    >
                      Document Packet (0-10)
                    </button>
                    <button
                      type="button"
                      onClick={() => setMode("reconcile")}
                      className={clsx("rounded-md px-2.5 py-1 font-medium transition-colors", {
                        "bg-zinc-100 text-zinc-950 font-semibold": mode === "reconcile",
                        "text-zinc-400 hover:text-zinc-200": mode !== "reconcile",
                      })}
                    >
                      Auto-Compare 2 Datasets
                    </button>
                  </div>
                </div>

                {mode === "general" ? (
                  <div className="space-y-2.5">
                    <div
                      onDragOver={(e) => {
                        e.preventDefault();
                        setDragging(true);
                      }}
                      onDragLeave={() => setDragging(false)}
                      onDrop={(e) => {
                        e.preventDefault();
                        setDragging(false);
                        void ingestFiles(e.dataTransfer.files, "attachments");
                      }}
                      onClick={() => multiInputRef.current?.click()}
                      className={clsx(
                        "cursor-pointer rounded-xl border border-dashed p-5 text-center transition-colors",
                        {
                          "border-emerald-500 bg-emerald-500/5": dragging,
                          "border-zinc-700 bg-[#070a0f] hover:border-zinc-500": !dragging,
                        }
                      )}
                    >
                      <input
                        ref={multiInputRef}
                        type="file"
                        multiple
                        accept=".pdf,.xlsx,.xls,.csv,.json,.txt,.png,.jpg,.jpeg,.webp"
                        onChange={(e) => void ingestFiles(e.target.files, "attachments")}
                        className="hidden"
                      />
                      <UploadCloud className="h-5 w-5 text-zinc-400 mx-auto mb-2" />
                      <div className="text-xs font-medium text-zinc-200">
                        Drop PDFs, Excel workbooks, CSVs, or scans here, or click to browse
                      </div>
                      <div className="text-[11px] text-zinc-500 mt-1">
                        Up to 10 files (10 MB each). Leave empty for instructions-only work orders.
                      </div>
                    </div>

                    {attachments.length > 0 && (
                      <div className="space-y-1.5">
                        {attachments.map((file) => (
                          <div
                            key={file.id}
                            className="flex items-center justify-between gap-2 rounded-lg border border-zinc-800 bg-[#070a0f] px-3 py-2 text-xs"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <FileText className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                              <span className="truncate text-zinc-200">{file.filename}</span>
                              <span className="font-mono text-[10px] text-zinc-500 shrink-0">
                                {Math.max(1, Math.round(file.sizeBytes / 1024))} KB
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                setAttachments((prev) => prev.filter((item) => item.id !== file.id))
                              }
                              className="text-zinc-500 hover:text-zinc-200"
                              aria-label={`Remove ${file.filename}`}
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="rounded-xl border border-zinc-800 bg-[#070a0f] p-3.5 space-y-2">
                        <div className="text-xs font-medium text-zinc-200">
                          {selectedMeta.primaryDocLabel}
                        </div>
                        <input
                          type="file"
                          accept=".pdf,.xlsx,.xls,.csv,.json,.txt"
                          onChange={(e) => void ingestFiles(e.target.files, "primary")}
                          className="block w-full text-[11px] text-zinc-400 file:mr-2 file:rounded file:border-0 file:bg-zinc-800 file:px-2.5 py-1 file:text-[11px] file:text-zinc-200"
                        />
                        {primaryFile && (
                          <div className="flex items-center justify-between gap-2 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 text-[11px] text-emerald-300">
                            <span className="truncate">{primaryFile.filename}</span>
                            <button
                              type="button"
                              onClick={() => setPrimaryFile(null)}
                              aria-label="Remove primary file"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </div>
                        )}
                      </div>

                      <div className="rounded-xl border border-zinc-800 bg-[#070a0f] p-3.5 space-y-2">
                        <div className="text-xs font-medium text-zinc-200">
                          {selectedMeta.secondaryDocLabel}
                        </div>
                        <input
                          type="file"
                          accept=".pdf,.xlsx,.xls,.csv,.json,.txt"
                          onChange={(e) => void ingestFiles(e.target.files, "reference")}
                          className="block w-full text-[11px] text-zinc-400 file:mr-2 file:rounded file:border-0 file:bg-zinc-800 file:px-2.5 py-1 file:text-[11px] file:text-zinc-200"
                        />
                        {referenceFile && (
                          <div className="flex items-center justify-between gap-2 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 text-[11px] text-emerald-300">
                            <span className="truncate">{referenceFile.filename}</span>
                            <button
                              type="button"
                              onClick={() => setReferenceFile(null)}
                              aria-label="Remove reference file"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setShowRawPaste((prev) => !prev)}
                      className="text-[11px] text-zinc-400 hover:text-zinc-200 underline"
                    >
                      {showRawPaste ? "Hide pasted text fields" : "Or paste raw CSV / JSON text"}
                    </button>

                    {showRawPaste && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <textarea
                          rows={3}
                          value={invoiceRaw}
                          onChange={(e) => setInvoiceRaw(e.target.value)}
                          placeholder="Paste primary CSV / JSON..."
                          className="w-full rounded-lg border border-zinc-800 bg-[#070a0f] px-3 py-2 text-xs font-mono text-zinc-200"
                        />
                        <textarea
                          rows={3}
                          value={ledgerRaw}
                          onChange={(e) => setLedgerRaw(e.target.value)}
                          placeholder="Paste reference CSV / JSON..."
                          className="w-full rounded-lg border border-zinc-800 bg-[#070a0f] px-3 py-2 text-xs font-mono text-zinc-200"
                        />
                      </div>
                    )}
                  </div>
                )}

                <div className="rounded-lg border border-zinc-800 bg-[#070a0f] px-3 py-2 flex items-center gap-2 text-[11px] text-zinc-400">
                  <Lock className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                  <span>
                    AES-256-GCM encrypted in private vault. Auto-purged immediately upon escrow settlement.
                  </span>
                </div>
              </div>

              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <div>
                    <label className="block text-xs font-medium text-zinc-200">
                      Escrow Release Criteria
                    </label>
                    <p className="text-[11px] text-zinc-500">
                      Every requirement below must be verified before funds release.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleAddCriterion}
                    disabled={criteria.length >= 15}
                    className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-[#070a0f] px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:border-zinc-500 disabled:opacity-40"
                  >
                    <Plus className="h-3 w-3" /> Add Criterion
                  </button>
                </div>

                <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                  {criteria.map((criterion, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <span className="w-5 text-center font-mono text-[11px] text-zinc-500 shrink-0">
                        {idx + 1}.
                      </span>
                      <input
                        type="text"
                        value={criterion}
                        onChange={(e) => handleCriterionChange(idx, e.target.value)}
                        placeholder="Describe a verifiable requirement..."
                        className="flex-1 h-10 rounded-lg border border-zinc-800 bg-[#070a0f] px-3 text-[13px] text-zinc-100 placeholder:text-zinc-500 focus:border-zinc-600 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => handleRemoveCriterion(idx)}
                        disabled={criteria.length <= 1}
                        className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-900 hover:text-zinc-200 disabled:opacity-30"
                        aria-label="Remove criterion"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-zinc-800 pt-4">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 px-4 py-2.5 text-[13px] font-medium text-zinc-300 hover:bg-zinc-900"
                >
                  <ArrowLeft className="h-4 w-4" /> Back
                </button>
                <div className="flex items-center gap-3">
                  <span className="hidden sm:inline-flex items-center gap-1 tabular-nums text-xs text-zinc-400">
                    <Clock className="h-3.5 w-3.5 text-zinc-500" />
                    {slaPreset === "custom" ? customDate || "Custom SLA" : `${slaPreset} SLA`}
                  </span>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="rounded-lg bg-emerald-500 px-5 py-2.5 text-[13px] font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
                  >
                    {submitting ? "Encrypting & Publishing..." : "Publish Work Order"}
                  </button>
                </div>
              </div>
            </div>
          )}
        </form>
      </div>
    </div>
  );
};
