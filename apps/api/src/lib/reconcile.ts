import type {
  DiscrepancyItem,
  LineItem,
  ReconciliationSummary,
} from "../db/schema.js";
import { convertAmountWithOracle, type OracleSnapshot } from "./oracle.js";

function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      out.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  out.push(current.trim());
  return out;
}

function parseAmount(raw: unknown): number {
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return Math.round(raw * 100) / 100;
  }
  const cleaned = String(raw ?? "0").replace(/[$,\s]/g, "");
  const num = Number(cleaned);
  return Number.isFinite(num) ? Math.round(num * 100) / 100 : 0;
}

function pickField(record: Record<string, unknown>, candidates: string[]): string {
  for (const key of Object.keys(record)) {
    const norm = key.toLowerCase().replace(/[^a-z0-9]/g, "");
    if (candidates.includes(norm)) {
      return String(record[key] ?? "").trim();
    }
  }
  return "";
}

export function parseFinancialRecords(rawText: string): LineItem[] {
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new Error("Uploaded financial file is empty");
  }

  let rawObjects: Array<Record<string, unknown>> = [];

  if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
    const parsed = JSON.parse(trimmed) as unknown;
    const arr = Array.isArray(parsed)
      ? parsed
      : Array.isArray((parsed as { items?: unknown }).items)
        ? (parsed as { items: unknown[] }).items
        : null;
    if (!arr) {
      throw new Error("JSON must be an array of line items or { items: [...] }");
    }
    rawObjects = arr.filter((x): x is Record<string, unknown> => typeof x === "object" && x !== null);
  } else {
    const lines = trimmed.split(/\r?\n/).filter((l) => l.trim().length > 0);
    const hasCsvDelimiters = lines.length >= 2 && lines[0].includes(",");
    if (hasCsvDelimiters) {
      const headers = splitCsvLine(lines[0]);
      for (let i = 1; i < lines.length; i++) {
        const cols = splitCsvLine(lines[i]);
        const obj: Record<string, unknown> = {};
        headers.forEach((h, idx) => {
          obj[h] = cols[idx] ?? "";
        });
        rawObjects.push(obj);
      }
    } else {
      // Plain-text / structured clause document (e.g. immigration paperwork, M&A clauses, policy text)
      lines.forEach((line, idx) => {
        const colonIdx = line.indexOf(":");
        const key = colonIdx > 0 && colonIdx < 40 ? line.slice(0, colonIdx).trim() : `CLAUSE-${idx + 1}`;
        const rest = colonIdx > 0 && colonIdx < 40 ? line.slice(colonIdx + 1).trim() : line.trim();
        const amountMatch = rest.match(/\$?\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/);
        rawObjects.push({
          id: key,
          date: "Document",
          vendor: key,
          description: rest,
          amount: amountMatch ? amountMatch[1] : "0",
          currency: "USD",
          reference: key,
        });
      });
    }
  }

  return rawObjects.map((rec, idx) => {
    const id =
      pickField(rec, ["id", "invoiceid", "invoicenumber", "ref", "reference", "txid"]) ||
      `ROW-${idx + 1}`;
    const date = pickField(rec, ["date", "invoicedate", "posteddate", "txdate"]) || "Unknown";
    const counterparty =
      pickField(rec, ["vendor", "counterparty", "merchant", "client", "payee", "name"]) ||
      "Unknown";
    const description =
      pickField(rec, ["description", "memo", "details", "item", "notes"]) || "";
    const amount = parseAmount(
      pickField(rec, ["amount", "total", "value", "netamount", "debit", "credit"])
    );
    const currency = (pickField(rec, ["currency", "ccy"]) || "USDC").toUpperCase();
    const reference = pickField(rec, ["ref", "reference", "po", "ponumber"]) || id;

    return {
      id,
      date,
      counterparty,
      description,
      amount,
      currency,
      reference,
    };
  });
}

export function reconcileRecords(
  invoices: LineItem[],
  ledger: LineItem[],
  settlementCurrency = "USDC",
  oracleSnapshot?: OracleSnapshot
): ReconciliationSummary {
  const discrepancies: DiscrepancyItem[] = [];
  const ledgerByRef = new Map<string, LineItem[]>();
  const seenInvoiceRefs = new Map<string, number>();

  const normAmount = (item: LineItem): number => {
    if (!oracleSnapshot) return item.amount;
    return convertAmountWithOracle(
      item.amount,
      item.currency || settlementCurrency,
      settlementCurrency,
      oracleSnapshot
    ).convertedAmount;
  };

  for (const row of ledger) {
    const key = (row.reference || row.id).toUpperCase();
    const list = ledgerByRef.get(key) ?? [];
    list.push(row);
    ledgerByRef.set(key, list);
  }

  const matchedLedgerKeys = new Set<string>();
  let matchedCount = 0;

  invoices.forEach((inv, idx) => {
    const key = (inv.reference || inv.id).toUpperCase();
    const invNorm = normAmount(inv);
    const count = (seenInvoiceRefs.get(key) ?? 0) + 1;
    seenInvoiceRefs.set(key, count);

    if (count > 1) {
      discrepancies.push({
        id: `disc-dup-${idx + 1}`,
        type: "duplicate_invoice",
        severity: "high",
        invoiceRef: inv.id,
        invoiceAmount: invNorm,
        delta: invNorm,
        explanation: `Duplicate record reference "${inv.id}" (${inv.counterparty}, ${inv.amount} ${inv.currency} ≈ ${invNorm} ${settlementCurrency}) appears ${count} times.`,
        resolved: false,
      });
    }

    const ledgerMatches = ledgerByRef.get(key);
    if (!ledgerMatches || ledgerMatches.length === 0) {
      discrepancies.push({
        id: `disc-missing-ledger-${idx + 1}`,
        type: "missing_in_ledger",
        severity: "high",
        invoiceRef: inv.id,
        invoiceAmount: invNorm,
        delta: invNorm,
        explanation: `Record "${inv.id}" for ${inv.counterparty} (${inv.amount} ${inv.currency} ≈ ${invNorm} ${settlementCurrency}) has no matching entry in the secondary ledger.`,
        resolved: false,
      });
      return;
    }

    matchedLedgerKeys.add(key);
    const ledgerRow = ledgerMatches[0];
    const ledgerNorm = normAmount(ledgerRow);
    const delta = Math.round((invNorm - ledgerNorm) * 100) / 100;

    if (Math.abs(delta) > 0.01) {
      discrepancies.push({
        id: `disc-amt-${idx + 1}`,
        type: "amount_mismatch",
        severity: Math.abs(delta) >= 50 ? "high" : "medium",
        invoiceRef: inv.id,
        ledgerRef: ledgerRow.id,
        invoiceAmount: invNorm,
        ledgerAmount: ledgerNorm,
        delta,
        explanation: `Amount mismatch on "${inv.id}" (${inv.counterparty}): Primary is ${inv.amount} ${inv.currency} (${invNorm} ${settlementCurrency}), Ledger is ${ledgerRow.amount} ${ledgerRow.currency} (${ledgerNorm} ${settlementCurrency}) — delta ${delta > 0 ? "+" : ""}${delta} ${settlementCurrency}.`,
        resolved: false,
      });
    } else {
      matchedCount++;
    }
  });

  ledger.forEach((row, idx) => {
    const key = (row.reference || row.id).toUpperCase();
    if (!matchedLedgerKeys.has(key)) {
      const rowNorm = normAmount(row);
      discrepancies.push({
        id: `disc-missing-inv-${idx + 1}`,
        type: "missing_in_invoice",
        severity: "medium",
        ledgerRef: row.id,
        ledgerAmount: rowNorm,
        delta: -rowNorm,
        explanation: `Ledger entry "${row.id}" (${row.counterparty}, ${row.amount} ${row.currency} ≈ ${rowNorm} ${settlementCurrency}) has no corresponding primary record.`,
        resolved: false,
      });
    }
  });

  const invoiceTotalAmount =
    Math.round(invoices.reduce((acc, r) => acc + normAmount(r), 0) * 100) / 100;
  const ledgerTotalAmount =
    Math.round(ledger.reduce((acc, r) => acc + normAmount(r), 0) * 100) / 100;
  const netVariance = Math.round((invoiceTotalAmount - ledgerTotalAmount) * 100) / 100;

  return {
    totalInvoices: invoices.length,
    totalLedgerRows: ledger.length,
    invoiceTotalAmount,
    ledgerTotalAmount,
    netVariance,
    matchedCount,
    discrepancies,
  };
}
