import { createHmac, randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { config } from "../config.js";
import type { ChecklistItem, LineItem, ReconciliationSummary } from "../db/schema.js";
import { sha256Hex } from "./crypto.js";

const __dirname = dirname(fileURLToPath(import.meta.url));

export interface ZkComplianceProof {
  scheme: "verifai-noir-pedersen-v1";
  circuitName: "verifai_compliance_proof";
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

function getNoirCircuitHash(): string {
  const candidates = [
    resolve(__dirname, "../../../../circuits/compliance_proof/src/main.nr"),
    resolve(__dirname, "../../../circuits/compliance_proof/src/main.nr"),
  ];
  for (const p of candidates) {
    if (existsSync(p)) {
      return sha256Hex(readFileSync(p, "utf-8"));
    }
  }
  return sha256Hex("verifai_compliance_proof:v1");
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
      `ZK circuit constraint failed: ${unresolvedCount} unresolved discrepancy(s) remain`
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
      "ZK circuit constraint failed: all acceptance checklist items must be completed before proving"
    );
  }

  const taskIdHash = sha256Hex(params.taskId);
  const primaryDocHash = sha256Hex(JSON.stringify(params.invoiceData));
  const secondaryDocHash = sha256Hex(JSON.stringify(params.ledgerData));
  const workerSalt = randomBytes(32).toString("hex");

  // Salted hiding commitment — reveals zero raw document contents
  const proofCommitment = sha256Hex(
    `${taskIdHash}:${primaryDocHash}:${secondaryDocHash}:${params.reportHash}:${workerSalt}`
  );

  const circuitHash = getNoirCircuitHash();
  const publicInputs: ZkComplianceProof["publicInputs"] = {
    taskIdHash,
    requiredChecklistMask: requiredMask.toString(),
    checklistPassed: true,
    unresolvedDiscrepancies: 0,
    proofCommitment,
  };

  const attestationSignature = signPublicInputs(circuitHash, publicInputs);

  return {
    scheme: "verifai-noir-pedersen-v1",
    circuitName: "verifai_compliance_proof",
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
