import { createHmac, randomBytes } from "node:crypto";
import { config } from "../config.js";
import type { ChecklistItem, LineItem, ReconciliationSummary } from "../db/schema.js";
import { sha256Hex } from "./crypto.js";

export interface ZkComplianceProof {
  scheme: "verifai-sha256-hmac-v1";
  circuitName: "verifai_compliance_attestation";
  circuitHash: string;
  generatedAt: string;
  publicInputs: {
    taskIdHash: string;
    requiredChecklistMask: string;
    checklistPassed: boolean;
    unresolvedDiscrepancies: number;
    proofCommitment: string;
  };
  attestationSignature: string;
}

function getAttestationSchemaHash(): string {
  return sha256Hex("verifai_compliance_attestation:sha256-salted-hmac:v1");
}

function signPublicInputs(
  circuitHash: string,
  publicInputs: ZkComplianceProof["publicInputs"]
): string {
  return createHmac("sha256", config.AUTH_SECRET)
    .update(JSON.stringify({ circuitHash, publicInputs }))
    .digest("hex");
}

export function generateZkComplianceProof(params: {
  taskId: string;
  invoiceData: LineItem[];
  ledgerData: LineItem[];
  summary: ReconciliationSummary;
  checklist: ChecklistItem[];
  reportHash: string;
}): ZkComplianceProof {
  const unresolvedCount = params.summary.discrepancies.filter((d) => !d.resolved).length;
  if (unresolvedCount > 0) {
    throw new Error(
      `Compliance check failed: ${unresolvedCount} unresolved discrepancy(s) remain`
    );
  }

  let requiredMask = 0n;
  let actualMask = 0n;
  params.checklist.forEach((item, idx) => {
    const bit = 1n << BigInt(idx);
    requiredMask |= bit;
    if (item.completed) {
      actualMask |= bit;
    }
  });

  if (actualMask !== requiredMask) {
    throw new Error(
      "Compliance check failed: all acceptance checklist items must be completed before attesting"
    );
  }

  const taskIdHash = sha256Hex(params.taskId);
  const primaryDocHash = sha256Hex(JSON.stringify(params.invoiceData));
  const secondaryDocHash = sha256Hex(JSON.stringify(params.ledgerData));
  const workerSalt = randomBytes(32).toString("hex");

  // Salted SHA-256 hiding commitment: reveals zero raw document contents
  const proofCommitment = sha256Hex(
    `${taskIdHash}:${primaryDocHash}:${secondaryDocHash}:${params.reportHash}:${workerSalt}`
  );

  const circuitHash = getAttestationSchemaHash();
  const publicInputs: ZkComplianceProof["publicInputs"] = {
    taskIdHash,
    requiredChecklistMask: requiredMask.toString(),
    checklistPassed: true,
    unresolvedDiscrepancies: 0,
    proofCommitment,
  };

  const attestationSignature = signPublicInputs(circuitHash, publicInputs);

  return {
    scheme: "verifai-sha256-hmac-v1",
    circuitName: "verifai_compliance_attestation",
    circuitHash,
    generatedAt: new Date().toISOString(),
    publicInputs,
    attestationSignature,
  };
}

export function verifyZkComplianceProof(
  proof: ZkComplianceProof,
  taskId: string
): { valid: boolean; reason?: string } {
  const expectedTaskHash = sha256Hex(taskId);
  if (proof.publicInputs.taskIdHash !== expectedTaskHash) {
    return { valid: false, reason: "taskIdHash mismatch" };
  }
  if (!proof.publicInputs.checklistPassed || proof.publicInputs.unresolvedDiscrepancies !== 0) {
    return { valid: false, reason: "Compliance constraints not satisfied" };
  }
  const expectedSig = signPublicInputs(proof.circuitHash, proof.publicInputs);
  if (expectedSig !== proof.attestationSignature) {
    return { valid: false, reason: "Invalid proof attestation signature" };
  }
  return { valid: true };
}
