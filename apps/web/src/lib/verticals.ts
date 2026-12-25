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

export interface VerticalMeta {
  id: TaskVerticalId;
  label: string;
  tier: "core" | "enterprise";
  tagline: string;
  exampleTitle: string;
  exampleBrief: string;
  defaultDeliverable: string;
  primaryDocLabel: string;
  secondaryDocLabel: string;
  defaultChecklist: string[];
}

export const DELIVERABLE_PRESETS = [
  "Verified Audit Report",
  "Corrected Spreadsheet / CSV",
  "Compliance Filing Packet",
  "Discrepancy & Exception Memo",
] as const;

export const YC_VERTICALS: VerticalMeta[] = [
  {
    id: "insurance_claims",
    label: "Insurance Claims",
    tier: "core",
    tagline: "Verify policy coverage, deductibles, and payout line items.",
    exampleTitle: "Commercial Auto Claim #4821 Policy & Payout Review",
    exampleBrief:
      "Review the submitted repair invoices and incident report against policy coverage caps and the $1,500 deductible. Flag any duplicate line items or uncovered exclusions.",
    defaultDeliverable: "Verified Audit Report",
    primaryDocLabel: "Claim Schedule / Invoices",
    secondaryDocLabel: "Policy Coverage / Payout Ledger",
    defaultChecklist: [
      "Verify incident dates fall within active policy coverage",
      "Confirm claim line items match deductible & coverage caps",
      "Flag duplicate claims or unverified receipts",
    ],
  },
  {
    id: "medical_billing",
    label: "Medical Billing",
    tier: "core",
    tagline: "Audit CPT/ICD provider bills against payer EOB ledgers.",
    exampleTitle: "Q4 Outpatient CPT Coding & Payer EOB Audit",
    exampleBrief:
      "Cross-check billed CPT/HCPCS codes against payer EOB allowed amounts. Identify unbundled charges, duplicate claims, and actionable payer denial codes.",
    defaultDeliverable: "Discrepancy & Exception Memo",
    primaryDocLabel: "Provider Charge / CPT Sheet",
    secondaryDocLabel: "Payer EOB / Adjudication Ledger",
    defaultChecklist: [
      "Check for duplicate or unbundled CPT/HCPCS codes",
      "Reconcile billed charges vs. EOB allowed amounts",
      "Document payer denial codes and balance variances",
    ],
  },
  {
    id: "taxes",
    label: "Taxes",
    tier: "core",
    tagline: "Reconcile 1099s, receipts, and deductions against bank ledgers.",
    exampleTitle: "FY2025 Contractor 1099 & Deductible Expense Audit",
    exampleBrief:
      "Match contractor payments and expense receipts against bank statements. Categorize deductible expenses and document any unreconciled transfers or missing W-9s.",
    defaultDeliverable: "Corrected Spreadsheet / CSV",
    primaryDocLabel: "Tax Filings / 1099 / Receipt Batch",
    secondaryDocLabel: "Bank / General Ledger Statement",
    defaultChecklist: [
      "Match all 1099/vendor receipts to settled bank entries",
      "Verify deductible expense totals and tax categories",
      "Flag missing documentation or unreconciled variances",
    ],
  },
  {
    id: "benefits",
    label: "Employee Benefits",
    tier: "core",
    tagline: "Audit HR enrollment rosters against carrier invoices.",
    exampleTitle: "Monthly Medical & Dental Carrier Invoice Audit",
    exampleBrief:
      "Compare our active HRIS employee roster against the monthly carrier invoice. Flag terminated staff still billed, wrong coverage tiers, and mid-month proration errors.",
    defaultDeliverable: "Discrepancy & Exception Memo",
    primaryDocLabel: "HR Enrollment Roster",
    secondaryDocLabel: "Carrier Premium Invoice",
    defaultChecklist: [
      "Verify no terminated employees remain billed on carrier invoice",
      "Confirm coverage tiers and employee proration amounts",
      "Document enrollment discrepancies for carrier credit",
    ],
  },
  {
    id: "immigration",
    label: "Immigration Paperwork",
    tier: "core",
    tagline: "Audit visa petitions, I-9s, and RFE packets for completeness.",
    exampleTitle: "H-1B Transfer Petition & Supporting Exhibits Review",
    exampleBrief:
      "Audit the applicant's petition forms, LCA wage figures, employment letter, degrees, and I-94 dates for complete consistency to prevent an RFE.",
    defaultDeliverable: "Compliance Filing Packet",
    primaryDocLabel: "Applicant Petition / Evidence Packet",
    secondaryDocLabel: "Regulatory / Visa Checklist",
    defaultChecklist: [
      "Verify employer, wage, and date consistency across forms",
      "Confirm all required supporting exhibits are present",
      "Flag missing signatures or potential RFE triggers",
    ],
  },
  {
    id: "mergers_acquisitions",
    label: "Mergers & Acquisitions",
    tier: "enterprise",
    tagline: "Verify data-room financials, schedules, and working capital.",
    exampleTitle: "Target Co. Quality-of-Earnings & Working Capital Tie-Out",
    exampleBrief:
      "Reconcile data-room revenue schedules and debt disclosures against audited financials. Highlight working-capital adjustments and missing material contracts.",
    defaultDeliverable: "Verified Audit Report",
    primaryDocLabel: "Target Data-Room Schedule",
    secondaryDocLabel: "Audited Ledger / Disclosure Schedule",
    defaultChecklist: [
      "Reconcile reported revenue & liabilities against audited ledger",
      "Verify working capital adjustments and debt schedules",
      "Flag material disclosure gaps or contract anomalies",
    ],
  },
  {
    id: "supply_chain",
    label: "Supply Chain Optimization",
    tier: "enterprise",
    tagline: "Audit POs, Bills of Lading, and freight carrier invoices.",
    exampleTitle: "Q4 Ocean & Drayage Freight Invoice vs. PO Audit",
    exampleBrief:
      "Verify carrier invoices against contracted rates, purchase orders, and signed delivery receipts. Flag detention, demurrage, or unauthorized accessorial surcharges.",
    defaultDeliverable: "Corrected Spreadsheet / CSV",
    primaryDocLabel: "Purchase Orders / ASN Manifest",
    secondaryDocLabel: "Freight Carrier Invoice / Receipt Ledger",
    defaultChecklist: [
      "Match invoiced quantities against confirmed delivery receipts",
      "Verify contracted freight rates and accessorial surcharges",
      "Flag detention, demurrage, or duplicate freight charges",
    ],
  },
  {
    id: "global_trade",
    label: "Global Trade",
    tier: "enterprise",
    tagline: "Verify commercial invoices, HS codes, tariffs, and landed cost.",
    exampleTitle: "EU-to-US Import Shipment HS Tariff & Landed Cost Audit",
    exampleBrief:
      "Audit commercial invoices, packing lists, and customs declarations. Validate HS tariff classifications, Incoterms, country of origin, and duty calculations.",
    defaultDeliverable: "Compliance Filing Packet",
    primaryDocLabel: "Commercial Invoice / HS Code Sheet",
    secondaryDocLabel: "Customs Declaration / Landed Cost Ledger",
    defaultChecklist: [
      "Verify HS tariff classifications and declared customs values",
      "Reconcile commercial invoice totals with landed cost ledger",
      "Confirm Incoterms, duties, and country-of-origin consistency",
    ],
  },
  {
    id: "custom",
    label: "Custom Workflow",
    tier: "enterprise",
    tagline: "Define your own operational SOP, files, and release criteria.",
    exampleTitle: "Vendor Security Questionnaire & SOC2 Evidence Review",
    exampleBrief:
      "Describe the exact task scope, business rules, thresholds, and output expectations so the operator and AI Copilot execute precisely to spec.",
    defaultDeliverable: "Verified Audit Report",
    primaryDocLabel: "Primary Document / Dataset",
    secondaryDocLabel: "Reference Document / Policy",
    defaultChecklist: [
      "Verify every requirement in the work brief is addressed",
      "Document all findings, exceptions, and supporting evidence",
      "Deliver output matching the requested format before SLA deadline",
    ],
  },
];

export const getVerticalMeta = (id?: string): VerticalMeta => {
  return YC_VERTICALS.find((v) => v.id === id) ?? YC_VERTICALS[0];
};
