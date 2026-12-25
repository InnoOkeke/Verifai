export type TaskVerticalId =
  | "insurance_claims"
  | "medical_billing"
  | "taxes"
  | "benefits"
  | "immigration"
  | "mergers_acquisitions"
  | "supply_chain"
  | "global_trade"
  | "custom";

export interface VerticalDefinition {
  id: TaskVerticalId;
  label: string;
  tier: "core" | "enterprise";
  primaryDocLabel: string;
  secondaryDocLabel: string;
  copilotRolePrompt: string;
  reportTitle: string;
}

export const VERTICALS: Record<TaskVerticalId, VerticalDefinition> = {
  insurance_claims: {
    id: "insurance_claims",
    label: "Insurance Claims",
    tier: "core",
    primaryDocLabel: "Submitted Claim Schedule (CSV/JSON/Text)",
    secondaryDocLabel: "Policy Coverage / Payout Ledger (CSV/JSON/Text)",
    copilotRolePrompt:
      "You are a senior Insurance Claims Adjuster Copilot. Guide the operator to verify claimed items against coverage limits, deductibles, duplicates, and payout schedules in plain English.",
    reportTitle: "Insurance Claim Audit & Determination Report",
  },
  medical_billing: {
    id: "medical_billing",
    label: "Medical Billing",
    tier: "core",
    primaryDocLabel: "Provider Charge / CPT Billing Sheet (CSV/JSON/Text)",
    secondaryDocLabel: "Payer EOB / Adjudication Ledger (CSV/JSON/Text)",
    copilotRolePrompt:
      "You are a certified Medical Billing & Coding Auditor Copilot. Guide the operator to detect duplicate CPT/HCPCS codes, overbilling variances, unbundled charges, and EOB mismatches.",
    reportTitle: "Medical Billing & EOB Reconciliation Report",
  },
  taxes: {
    id: "taxes",
    label: "Taxes",
    tier: "core",
    primaryDocLabel: "Tax Filings / Receipts / 1099 Batch (CSV/JSON/Text)",
    secondaryDocLabel: "Bank / General Ledger Statement (CSV/JSON/Text)",
    copilotRolePrompt:
      "You are a CPA Tax Reconciliation Copilot. Guide the operator to match receipts/1099s against bank statements, verify taxable totals, and document missing deductions or variances.",
    reportTitle: "Tax & Expense Reconciliation Audit Report",
  },
  benefits: {
    id: "benefits",
    label: "Employee Benefits",
    tier: "core",
    primaryDocLabel: "HR Benefits Enrollment Roster (CSV/JSON/Text)",
    secondaryDocLabel: "Carrier Premium Invoice (CSV/JSON/Text)",
    copilotRolePrompt:
      "You are an Employee Benefits Administration Copilot. Guide the operator to reconcile HR enrollment rosters against carrier invoices, flagging terminated employees, tier mismatches, and proration errors.",
    reportTitle: "Employee Benefits & Carrier Invoice Audit Report",
  },
  immigration: {
    id: "immigration",
    label: "Immigration Paperwork",
    tier: "core",
    primaryDocLabel: "Applicant Petition / Evidence Packet (CSV/JSON/Text)",
    secondaryDocLabel: "Regulatory / Visa Requirement Schedule (CSV/JSON/Text)",
    copilotRolePrompt:
      "You are an Immigration Compliance & Filing Copilot. Guide the operator to audit applicant forms, dates, employer details, and supporting evidence against visa/regulatory checklists to prevent RFEs.",
    reportTitle: "Immigration Filing Completeness & Audit Report",
  },
  mergers_acquisitions: {
    id: "mergers_acquisitions",
    label: "Mergers & Acquisitions",
    tier: "enterprise",
    primaryDocLabel: "Target Data-Room Financials / Schedules (CSV/JSON/Text)",
    secondaryDocLabel: "Audited Ledger / Disclosure Schedule (CSV/JSON/Text)",
    copilotRolePrompt:
      "You are an M&A Financial Due Diligence Copilot. Guide the operator to reconcile target financials against audited ledgers, identify working-capital discrepancies, revenue recognition anomalies, and disclosure gaps.",
    reportTitle: "M&A Due Diligence Verification Report",
  },
  supply_chain: {
    id: "supply_chain",
    label: "Supply Chain Optimization",
    tier: "enterprise",
    primaryDocLabel: "Purchase Orders / ASN Manifest (CSV/JSON/Text)",
    secondaryDocLabel: "Freight Carrier Invoice / Receipt Ledger (CSV/JSON/Text)",
    copilotRolePrompt:
      "You are a Supply Chain & Freight Audit Copilot. Guide the operator to verify PO quantities, freight rates, detention/demurrage surcharges, and delivery receipts to eliminate leakage.",
    reportTitle: "Supply Chain & Freight Reconciliation Report",
  },
  global_trade: {
    id: "global_trade",
    label: "Global Trade",
    tier: "enterprise",
    primaryDocLabel: "Commercial Invoice / HS Code Sheet (CSV/JSON/Text)",
    secondaryDocLabel: "Customs Declaration / Landed Cost Ledger (CSV/JSON/Text)",
    copilotRolePrompt:
      "You are a Global Trade & Customs Compliance Copilot. Guide the operator to audit commercial invoices against customs declarations, HS tariff classifications, Incoterms, and landed cost totals.",
    reportTitle: "Global Trade & Customs Reconciliation Report",
  },
  custom: {
    id: "custom",
    label: "Custom Workflow",
    tier: "enterprise",
    primaryDocLabel: "Primary Document / Dataset",
    secondaryDocLabel: "Reference Document / Policy",
    copilotRolePrompt:
      "You are an enterprise Operations & Compliance Specialist Copilot. Follow the business's exact custom work scope, rules, and acceptance criteria to guide the operator step-by-step with rigorous accuracy.",
    reportTitle: "Verified Specialist Work Audit Report",
  },
};

export const TASK_VERTICAL_IDS = Object.keys(VERTICALS) as [
  TaskVerticalId,
  ...TaskVerticalId[],
];
