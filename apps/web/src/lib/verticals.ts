export type TaskVerticalId =
  | "insurance_claims"
  | "medical_billing"
  | "taxes"
  | "benefits"
  | "immigration"
  | "mergers_acquisitions"
  | "supply_chain"
  | "global_trade";

export interface VerticalMeta {
  id: TaskVerticalId;
  label: string;
  tier: "core" | "enterprise";
  tagline: string;
  primaryDocLabel: string;
  secondaryDocLabel: string;
  defaultChecklist: string[];
}

export const YC_VERTICALS: VerticalMeta[] = [
  {
    id: "insurance_claims",
    label: "Insurance Claims",
    tier: "core",
    tagline: "Verify policy coverage, deductibles, and payout line items.",
    primaryDocLabel: "Claim Schedule (CSV / JSON / Text)",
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
    primaryDocLabel: "Commercial Invoice / HS Code Sheet",
    secondaryDocLabel: "Customs Declaration / Landed Cost Ledger",
    defaultChecklist: [
      "Verify HS tariff classifications and declared customs values",
      "Reconcile commercial invoice totals with landed cost ledger",
      "Confirm Incoterms, duties, and country-of-origin consistency",
    ],
  },
];

export const getVerticalMeta = (id?: string): VerticalMeta => {
  return YC_VERTICALS.find((v) => v.id === id) ?? YC_VERTICALS[0];
};
