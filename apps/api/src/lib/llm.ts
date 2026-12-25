import { config } from "../config.js";
import type { ChecklistItem, LineItem, ReconciliationSummary } from "../db/schema.js";
import { sha256Hex } from "./crypto.js";
import { VERTICALS, type TaskVerticalId } from "./verticals.js";

interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

async function callLlm(messages: ChatMessage[]): Promise<string> {
  const baseUrl = config.LLM_BASE_URL.replace(/\/+$/, "");
  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${config.LLM_API_KEY}`,
    },
    body: JSON.stringify({
      model: config.LLM_MODEL,
      temperature: 0.2,
      messages,
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`LLM request failed (${res.status}): ${errText.slice(0, 300)}`);
  }

  const json = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = json.choices?.[0]?.message?.content?.trim();
  if (!content) {
    throw new Error("LLM returned an empty response");
  }
  return content;
}

export async function askReconciliationCopilot(params: {
  title: string;
  vertical: string;
  customVerticalLabel?: string | null;
  deliverableFormat?: string | null;
  description: string;
  summary: ReconciliationSummary;
  checklist: ChecklistItem[];
  invoices: LineItem[];
  ledger: LineItem[];
  history: Array<{ sender: string; content: string }>;
  question: string;
}): Promise<string> {
  const verticalInfo =
    VERTICALS[params.vertical as TaskVerticalId] ?? VERTICALS.custom;
  const verticalDisplay =
    params.vertical === "custom" && params.customVerticalLabel
      ? params.customVerticalLabel
      : verticalInfo.label;
  const systemPrompt = [
    verticalInfo.copilotRolePrompt,
    "Your job is to empower an ordinary (non-specialist) worker to perform expert-level auditing and verification.",
    "Be concrete, cite exact record IDs, clauses, amounts, and discrepancies from the provided documents, and explain domain rules in plain English.",
    "Never invent numbers or records that are not in the data.",
    "",
    `Workflow: ${verticalDisplay}`,
    `Expected Deliverable: ${params.deliverableFormat || "Verified Audit Report"}`,
    `Work Order Title: ${params.title}`,
    `Business Scope & Custom Rules: ${params.description}`,
    `Summary: ${JSON.stringify(params.summary)}`,
    `Acceptance Criteria: ${JSON.stringify(params.checklist)}`,
    `Primary Extracted Records (first 30): ${JSON.stringify(params.invoices.slice(0, 30))}`,
    `Reference Extracted Records (first 30): ${JSON.stringify(params.ledger.slice(0, 30))}`,
  ].join("\n");

  const messages: ChatMessage[] = [
    { role: "system", content: systemPrompt },
    ...params.history.slice(-10).map((m) => ({
      role: (m.sender === "worker" ? "user" : "assistant") as "user" | "assistant",
      content: m.content,
    })),
    { role: "user", content: params.question },
  ];

  return callLlm(messages);
}

export async function generateReconciliationReport(params: {
  taskId: string;
  vertical: string;
  customVerticalLabel?: string | null;
  deliverableFormat?: string | null;
  description?: string | null;
  title: string;
  summary: ReconciliationSummary;
  checklist: ChecklistItem[];
}): Promise<{ reportMarkdown: string; reportHash: string }> {
  const verticalInfo =
    VERTICALS[params.vertical as TaskVerticalId] ?? VERTICALS.custom;
  const verticalDisplay =
    params.vertical === "custom" && params.customVerticalLabel
      ? params.customVerticalLabel
      : verticalInfo.label;
  const systemPrompt = [
    `You are generating an official, audit-grade ${params.deliverableFormat || verticalInfo.reportTitle} in Markdown for Verifai (${verticalDisplay}).`,
    "Include: Executive Summary, Totals & Net Variance (where applicable), Verified Acceptance Criteria Status, Findings & Worker Resolutions, and Final Determination / Recommendation.",
    "Use only the exact figures and records provided.",
  ].join(" ");

  const userPrompt = JSON.stringify({
    taskId: params.taskId,
    workflow: verticalDisplay,
    deliverableFormat: params.deliverableFormat || verticalInfo.reportTitle,
    title: params.title,
    businessScope: params.description || "",
    summary: params.summary,
    checklist: params.checklist,
  });

  const reportMarkdown = await callLlm([
    { role: "system", content: systemPrompt },
    { role: "user", content: userPrompt },
  ]);

  const reportHash = sha256Hex(`${params.taskId}:${reportMarkdown}`);
  return { reportMarkdown, reportHash };
}
