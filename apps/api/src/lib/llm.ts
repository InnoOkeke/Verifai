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
  description: string;
  summary: ReconciliationSummary;
  checklist: ChecklistItem[];
  invoices: LineItem[];
  ledger: LineItem[];
  history: Array<{ sender: string; content: string }>;
  question: string;
}): Promise<string> {
  const verticalInfo =
    VERTICALS[params.vertical as TaskVerticalId] ?? VERTICALS.insurance_claims;
  const systemPrompt = [
    verticalInfo.copilotRolePrompt,
    "Your job is to empower an ordinary (non-specialist) worker to perform expert-level auditing and verification.",
    "Be concrete, cite exact record IDs, clauses, amounts, and discrepancies from the provided documents, and explain domain rules in plain English.",
    "Never invent numbers or records that are not in the data.",
    "",
    `Vertical: ${verticalInfo.label}`,
    `Task: ${params.title}`,
    `Instructions: ${params.description}`,
    `Summary: ${JSON.stringify(params.summary)}`,
    `Checklist: ${JSON.stringify(params.checklist)}`,
    `Primary Document Records (first 30): ${JSON.stringify(params.invoices.slice(0, 30))}`,
    `Secondary Document Records (first 30): ${JSON.stringify(params.ledger.slice(0, 30))}`,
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
  title: string;
  summary: ReconciliationSummary;
  checklist: ChecklistItem[];
}): Promise<{ reportMarkdown: string; reportHash: string }> {
  const verticalInfo =
    VERTICALS[params.vertical as TaskVerticalId] ?? VERTICALS.insurance_claims;
  const systemPrompt = [
    `You are generating an official, audit-grade ${verticalInfo.reportTitle} in Markdown for Verifai (${verticalInfo.label}).`,
    "Include: Executive Summary, Totals & Net Variance (where applicable), Verified Checklist Status, Discrepancy Findings & Worker Resolutions, and Final Determination / Recommendation.",
    "Use only the exact figures and records provided.",
  ].join(" ");

  const userPrompt = JSON.stringify({
    taskId: params.taskId,
    title: params.title,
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
