"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import clsx from "clsx";
import {
  ArrowLeft,
  Bot,
  Send,
  CheckCircle2,
  Circle,
  Lock,
  Coins,
  FileCheck,
  AlertTriangle,
  ExternalLink,
  RefreshCw,
  ShieldCheck,
  Download,
  FileText,
} from "lucide-react";
import { VerifaiLogo } from "@/components/VerifaiLogo";
import {
  useApproveMilestone,
  useChangeMilestoneStatus,
  useFundEscrow,
  useGetEscrowFromIndexerByContractIds,
  useInitializeEscrow,
  useReleaseFunds,
  useResolveDispute,
  useSendTransaction,
  useStartDispute,
} from "@trustless-work/escrow/hooks";
import type {
  ApproveMilestonePayload,
  ChangeMilestoneStatusPayload,
  EscrowRequestResponse,
  FundEscrowPayload,
  GetEscrowsFromIndexerResponse,
  InitializeSingleReleaseEscrowPayload,
  InitializeSingleReleaseEscrowResponse,
  SingleReleaseEscrow,
  SingleReleaseReleaseFundsPayload,
  SingleReleaseResolveDisputePayload,
  SingleReleaseStartDisputePayload,
} from "@trustless-work/escrow/types";
import { useEscrowStore } from "@/components/TrustlessWorkProvider";
import {
  apiFetch,
  downloadEncryptedDocument,
  type ApiError,
  type CopilotMessage,
  type EscrowPlatformConfig,
  type ReconciliationTask,
  type TaskDocumentMeta,
  type User,
} from "@/lib/api";
import { payX402Usdc, signEscrowTransaction } from "@/lib/stellarWallet";
import {
  approveMilestoneWithPasskey,
  completeMilestoneWithPasskey,
  disputeEscrowWithPasskey,
  fundEscrowWithPasskey,
  payX402WithPasskey,
  releaseFundsWithPasskey,
} from "@/lib/smartAccountEscrow";
import { getVerticalMeta } from "@/lib/verticals";

interface TaskParticipant {
  id: string;
  name: string;
  stellarAddress: string | null;
  smartAccountId: string | null;
}

interface TaskDetailResponse {
  task: ReconciliationTask;
  creator: TaskParticipant | null;
  worker: TaskParticipant | null;
  messages: CopilotMessage[];
  documents?: TaskDocumentMeta[];
  redacted?: boolean;
}

interface X402ChallengePayload {
  x402?: {
    receiver: string;
    amountUsdc: string;
    assetIssuer: string;
    assetSac?: string;
    memo: string;
  };
}

type EscrowActionName =
  | "claim"
  | "x402"
  | "zk"
  | "deploy"
  | "fund"
  | "complete"
  | "approve"
  | "release"
  | "dispute"
  | "resolve"
  | "sync";

const isInitializeEscrowResponse = (
  value: unknown
): value is InitializeSingleReleaseEscrowResponse => {
  return (
    typeof value === "object" &&
    value !== null &&
    "contractId" in value &&
    typeof (value as { contractId?: unknown }).contractId === "string" &&
    "escrow" in value
  );
};

const TaskWorkspacePage = (): React.JSX.Element => {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const taskId = params.id;

  const { deployEscrow } = useInitializeEscrow();
  const { fundEscrow } = useFundEscrow();
  const { changeMilestoneStatus } = useChangeMilestoneStatus();
  const { approveMilestone } = useApproveMilestone();
  const { releaseFunds } = useReleaseFunds();
  const { startDispute } = useStartDispute();
  const { resolveDispute } = useResolveDispute();
  const { sendTransaction } = useSendTransaction();
  const { getEscrowByContractIds } = useGetEscrowFromIndexerByContractIds();
  const { escrow: contextEscrow, setEscrowState } = useEscrowStore();

  const [user, setUser] = useState<User | null>(null);
  const [escrowConfig, setEscrowConfig] = useState<EscrowPlatformConfig | null>(null);
  const [detail, setDetail] = useState<TaskDetailResponse | null>(null);
  const [indexedEscrow, setIndexedEscrow] = useState<GetEscrowsFromIndexerResponse | null>(null);
  const [question, setQuestion] = useState<string>("");
  const [asking, setAsking] = useState<boolean>(false);
  const [discrepancyFilter, setDiscrepancyFilter] = useState<"all" | "unresolved">("all");
  const [checklistFilter, setChecklistFilter] = useState<"all" | "remaining">("all");
  const copilotEndRef = useRef<HTMLDivElement | null>(null);
  const [busyAction, setBusyAction] = useState<EscrowActionName | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const loadWorkspaceData = useCallback(async (): Promise<void> => {
    try {
      const [me, cfg, data] = await Promise.all([
        apiFetch<{ user: User }>("/v1/auth/me"),
        apiFetch<EscrowPlatformConfig>("/v1/config/escrow"),
        apiFetch<TaskDetailResponse>(`/v1/tasks/${taskId}`),
      ]);
      setUser(me.user);
      setEscrowConfig(cfg);
      setDetail(data);
    } catch (err) {
      const apiErr = err as ApiError;
      if (apiErr.status === 401) {
        router.replace("/login");
        return;
      }
      setError(err instanceof Error ? err.message : "Failed to load task");
    }
  }, [taskId, router]);

  useEffect(() => {
    void loadWorkspaceData();
  }, [loadWorkspaceData]);

  const handleSyncIndexedEscrow = async (): Promise<void> => {
    if (!detail?.task.escrowContractId) return;
    setError(null);
    setBusyAction("sync");
    try {
      const escrows = await getEscrowByContractIds({
        contractIds: [detail.task.escrowContractId],
        validateOnChain: true,
      });
      if (escrows.length > 0) {
        setIndexedEscrow(escrows[0]);
        setInfo("Synced live Soroban escrow state from Trustless Work indexer.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to sync escrow from indexer");
    } finally {
      setBusyAction(null);
    }
  };

  const handleClaimTask = async (): Promise<void> => {
    setError(null);
    setBusyAction("claim");
    try {
      await apiFetch(`/v1/tasks/${taskId}/claim`, { method: "POST" });
      await loadWorkspaceData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to claim task");
    } finally {
      setBusyAction(null);
    }
  };

  const handleToggleChecklist = async (itemId: string): Promise<void> => {
    if (!detail) return;
    const next = detail.task.checklist.map((item) =>
      item.id === itemId ? { ...item, completed: !item.completed } : item
    );
    try {
      const res = await apiFetch<{ task: ReconciliationTask }>(`/v1/tasks/${taskId}/checklist`, {
        method: "PATCH",
        body: JSON.stringify({ checklist: next }),
      });
      setDetail({ ...detail, task: res.task });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update checklist");
    }
  };

  const handleResolveDiscrepancy = async (
    discrepancyId: string,
    resolved: boolean
  ): Promise<void> => {
    if (!detail) return;
    try {
      const res = await apiFetch<{ task: ReconciliationTask }>(`/v1/tasks/${taskId}/checklist`, {
        method: "PATCH",
        body: JSON.stringify({ discrepancyId, resolved }),
      });
      setDetail({ ...detail, task: res.task });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update discrepancy");
    }
  };

  const handleAskCopilot = async (e: React.FormEvent<HTMLFormElement>): Promise<void> => {
    e.preventDefault();
    if (!question.trim() || !detail || asking) return;
    setError(null);
    setAsking(true);
    const trimmedQuestion = question.trim();
    const optimisticId = `optimistic-${Date.now()}`;
    const optimisticMessage: CopilotMessage = {
      id: optimisticId,
      taskId,
      sender: "worker",
      content: trimmedQuestion,
      createdAt: new Date().toISOString(),
    };

    setQuestion("");
    setDetail((prev) =>
      prev ? { ...prev, messages: [...prev.messages, optimisticMessage] } : prev
    );

    try {
      const res = await apiFetch<{ message?: CopilotMessage }>(`/v1/tasks/${taskId}/copilot`, {
        method: "POST",
        body: JSON.stringify({ question: trimmedQuestion }),
      });
      if (res.message) {
        const replyMsg = res.message;
        setDetail((prev) =>
          prev ? { ...prev, messages: [...prev.messages, replyMsg] } : prev
        );
      }
      await loadWorkspaceData();
    } catch (err) {
      setDetail((prev) =>
        prev
          ? { ...prev, messages: prev.messages.filter((m) => m.id !== optimisticId) }
          : prev
      );
      setQuestion(trimmedQuestion);
      setError(err instanceof Error ? err.message : "Copilot request failed");
    } finally {
      setAsking(false);
    }
  };

  useEffect(() => {
    copilotEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [detail?.messages.length, asking]);

  const handleVerifyX402 = async (): Promise<void> => {
    const activeSmartAccount = user?.smartAccountId;
    if (!activeSmartAccount && !user?.stellarAddress) {
      setError("Passkey Smart Account is required to pay the x402 verification fee.");
      return;
    }
    setError(null);
    setInfo(null);
    setBusyAction("x402");

    try {
      try {
        const res = await apiFetch<{ task: ReconciliationTask }>(`/v1/tasks/${taskId}/verify-x402`, {
          method: "POST",
        });
        if (detail) setDetail({ ...detail, task: res.task });
        setInfo("Audit report verified and hashed.");
        return;
      } catch (err) {
        const apiErr = err as ApiError;
        const challenge = apiErr.payload as X402ChallengePayload | undefined;
        if (apiErr.status !== 402 || !challenge?.x402) {
          throw err;
        }

        let txHash: string;
        if (activeSmartAccount && (challenge.x402.assetSac || escrowConfig?.usdcSacAddress)) {
          setInfo(
            `x402 Payment Required (${challenge.x402.amountUsdc} USDC). Confirm with your Passkey (gasless via Verifai Relayer)...`
          );
          txHash = await payX402WithPasskey({
            usdcSacAddress: challenge.x402.assetSac || escrowConfig?.usdcSacAddress || "",
            receiver: challenge.x402.receiver,
            amountUsdc: challenge.x402.amountUsdc,
            smartAccountId: activeSmartAccount,
          });
        } else if (user?.stellarAddress) {
          setInfo(
            `x402 Payment Required (${challenge.x402.amountUsdc} USDC). Waiting for wallet signature...`
          );
          txHash = await payX402Usdc({
            senderAddress: user.stellarAddress,
            receiver: challenge.x402.receiver,
            amountUsdc: challenge.x402.amountUsdc,
            assetIssuer: challenge.x402.assetIssuer,
            memo: challenge.x402.memo,
          });
        } else {
          throw new Error("No Smart Account or Stellar wallet configured for x402 payment.");
        }

        const verifiedRes = await apiFetch<{ task: ReconciliationTask }>(
          `/v1/tasks/${taskId}/verify-x402`,
          {
            method: "POST",
            headers: { "X-PAYMENT": txHash },
          }
        );
        if (detail) setDetail({ ...detail, task: verifiedRes.task });
        setInfo(`x402 payment verified (${txHash.slice(0, 10)}...) and Audit Report generated.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "x402 verification failed");
    } finally {
      setBusyAction(null);
    }
  };

  const executeSignedEscrowTx = async (
    requestResponse: EscrowRequestResponse,
    signerAddress: string
  ): Promise<Awaited<ReturnType<typeof sendTransaction>>> => {
    if (!requestResponse.unsignedTransaction) {
      throw new Error("Trustless Work did not return an unsignedTransaction XDR");
    }

    setInfo("Waiting for Stellar wallet signature...");
    const signedTxXdr = await signEscrowTransaction({
      unsignedTransaction: requestResponse.unsignedTransaction,
      address: signerAddress,
    });

    setInfo("Submitting signed transaction through Trustless Work...");
    const sent = await sendTransaction(signedTxXdr);
    if (sent.status !== "SUCCESS") {
      throw new Error(sent.message || "Trustless Work transaction submission failed");
    }
    return sent;
  };

  const handleDeployEscrow = async (): Promise<void> => {
    if (!detail || !user) return;
    if (!user.smartAccountId && !user.stellarAddress) {
      setError("Create your Passkey Smart Account before deploying an escrow.");
      return;
    }
    const workerAccount = detail.worker?.smartAccountId || detail.worker?.stellarAddress;
    if (!workerAccount) {
      setError("Assigned worker must have a Passkey Smart Account before deploying escrow.");
      return;
    }

    setError(null);
    setInfo("Deploying Trustless Work Soroban escrow gaslessly via Verifai Relayer...");
    setBusyAction("deploy");
    try {
      const res = await apiFetch<{
        contractId: string;
        escrow?: SingleReleaseEscrow;
        task: ReconciliationTask;
      }>(`/v1/tasks/${taskId}/escrow/deploy`, { method: "POST" });

      if (res.contractId && res.escrow) {
        setEscrowState(res.contractId, res.escrow);
      }
      await loadWorkspaceData();
      setInfo(
        res.contractId
          ? `Trustless Work escrow deployed (${res.contractId.slice(0, 8)}...) with your Smart Account as Approver & Release Signer.`
          : "Trustless Work escrow deployed."
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to deploy escrow");
    } finally {
      setBusyAction(null);
    }
  };

  const handleFundEscrow = async (): Promise<void> => {
    if (!detail?.task.escrowContractId || !user) {
      setError("Deploy the escrow contract first.");
      return;
    }

    setError(null);
    setInfo(null);
    setBusyAction("fund");
    try {
      let txHash: string | undefined;
      if (user.smartAccountId) {
        setInfo(
          `Confirm with your Passkey to lock ${detail.task.bountyUsdc} ${detail.task.bountyAsset || "USDC"} from your Smart Account into escrow (gasless via Verifai Relayer)...`
        );
        const res = await fundEscrowWithPasskey({
          contractId: detail.task.escrowContractId,
          businessSmartAccount: user.smartAccountId,
          amount: Number(detail.task.bountyUsdc),
        });
        txHash = res.hash;
      } else if (user.stellarAddress) {
        const payload: FundEscrowPayload = {
          contractId: detail.task.escrowContractId,
          signer: user.stellarAddress,
          amount: Number(detail.task.bountyUsdc),
        };
        const fundRes = await fundEscrow(payload, "single-release");
        await executeSignedEscrowTx(fundRes, user.stellarAddress);
      } else {
        throw new Error("Passkey Smart Account is required to fund escrow.");
      }

      await apiFetch(`/v1/tasks/${taskId}/escrow/confirm`, {
        method: "POST",
        body: JSON.stringify({
          contractId: detail.task.escrowContractId,
          ...(txHash ? { txHash } : {}),
          escrowStatus: "working",
          nextStatus: "escrow_funded",
        }),
      });
      await loadWorkspaceData();
      setInfo(
        `Locked ${detail.task.bountyUsdc} ${detail.task.bountyAsset || "USDC"} into Trustless Work escrow.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fund escrow");
    } finally {
      setBusyAction(null);
    }
  };

  const handleCompleteMilestone = async (): Promise<void> => {
    if (!detail?.task.escrowContractId || !user) {
      setError("Escrow contract must be deployed and funded first.");
      return;
    }
    if (!detail.task.reportHash) {
      setError("Run the x402 AI Audit Report first so your deliverable hash can be anchored.");
      return;
    }

    setError(null);
    setInfo(null);
    setBusyAction("complete");
    try {
      const evidenceRef = detail.task.zkProof
        ? `attest:${detail.task.zkProof.publicInputs.proofCommitment}`
        : `sha256:${detail.task.reportHash}`;

      let txHash: string | undefined;
      if (user.smartAccountId) {
        setInfo("Confirm with your Passkey to anchor verified proof on-chain (gasless)...");
        const res = await completeMilestoneWithPasskey({
          contractId: detail.task.escrowContractId,
          workerSmartAccount: user.smartAccountId,
          evidence: evidenceRef,
        });
        txHash = res.hash;
      } else if (user.stellarAddress) {
        const payload: ChangeMilestoneStatusPayload = {
          contractId: detail.task.escrowContractId,
          milestoneIndex: "0",
          newStatus: "completed",
          newEvidence: evidenceRef,
          serviceProvider: user.stellarAddress,
        };
        const statusRes = await changeMilestoneStatus(payload, "single-release");
        await executeSignedEscrowTx(statusRes, user.stellarAddress);
      } else {
        throw new Error("Passkey Smart Account is required to submit milestone completion.");
      }

      await apiFetch(`/v1/tasks/${taskId}/escrow/confirm`, {
        method: "POST",
        body: JSON.stringify({
          contractId: detail.task.escrowContractId,
          ...(txHash ? { txHash } : {}),
          escrowStatus: "pendingApproval",
          nextStatus: "in_review",
        }),
      });
      await loadWorkspaceData();
      setInfo("Submitted verified audit proof to Trustless Work escrow.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update milestone status");
    } finally {
      setBusyAction(null);
    }
  };

  const handleApproveMilestone = async (): Promise<void> => {
    if (!detail?.task.escrowContractId || !user) {
      setError("Escrow contract is required.");
      return;
    }

    setError(null);
    setInfo(null);
    setBusyAction("approve");
    try {
      let txHash: string | undefined;
      if (user.smartAccountId) {
        setInfo("Confirm with your Passkey to approve this deliverable on Soroban...");
        const res = await approveMilestoneWithPasskey({
          contractId: detail.task.escrowContractId,
          businessSmartAccount: user.smartAccountId,
        });
        txHash = res.hash;
      } else if (user.stellarAddress) {
        const payload: ApproveMilestonePayload = {
          contractId: detail.task.escrowContractId,
          milestoneIndex: "0",
          approver: user.stellarAddress,
        };
        const approveRes = await approveMilestone(payload, "single-release");
        await executeSignedEscrowTx(approveRes, user.stellarAddress);
      } else {
        throw new Error("Passkey Smart Account is required to approve milestone.");
      }

      await apiFetch(`/v1/tasks/${taskId}/escrow/confirm`, {
        method: "POST",
        body: JSON.stringify({
          contractId: detail.task.escrowContractId,
          ...(txHash ? { txHash } : {}),
          escrowStatus: "pendingRelease",
          nextStatus: "approved",
        }),
      });
      await loadWorkspaceData();
      setInfo("Milestone approved on-chain. Ready to release funds.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to approve milestone");
    } finally {
      setBusyAction(null);
    }
  };

  const handleReleaseFunds = async (): Promise<void> => {
    if (!detail?.task.escrowContractId || !user || !escrowConfig) {
      setError("Escrow contract is required.");
      return;
    }

    setError(null);
    setInfo(null);
    setBusyAction("release");
    try {
      let txHash: string | undefined;
      if (user.smartAccountId) {
        setInfo("Confirm with your Passkey to release escrowed funds to the Worker...");
        const res = await releaseFundsWithPasskey({
          contractId: detail.task.escrowContractId,
          businessSmartAccount: user.smartAccountId,
          trustlessWorkAddress:
            escrowConfig.trustlessWorkFeeAddress || escrowConfig.platformAddress,
        });
        txHash = res.hash;
      } else if (user.stellarAddress) {
        const payload: SingleReleaseReleaseFundsPayload = {
          contractId: detail.task.escrowContractId,
          releaseSigner: user.stellarAddress,
        };
        const releaseRes = await releaseFunds(payload, "single-release");
        await executeSignedEscrowTx(releaseRes, user.stellarAddress);
      } else {
        throw new Error("Passkey Smart Account is required to release funds.");
      }

      await apiFetch(`/v1/tasks/${taskId}/escrow/confirm`, {
        method: "POST",
        body: JSON.stringify({
          contractId: detail.task.escrowContractId,
          ...(txHash ? { txHash } : {}),
          escrowStatus: "released",
          nextStatus: "completed",
        }),
      });
      await loadWorkspaceData();
      setInfo(
        `Released ${detail.task.bountyUsdc} ${detail.task.bountyAsset || "USDC"} directly to Worker's Smart Account.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to release funds");
    } finally {
      setBusyAction(null);
    }
  };

  const handleStartDispute = async (): Promise<void> => {
    if (!detail?.task.escrowContractId || !user) {
      setError("Escrow contract is required.");
      return;
    }

    setError(null);
    setInfo(null);
    setBusyAction("dispute");
    try {
      let txHash: string | undefined;
      if (user.smartAccountId) {
        setInfo("Confirm with your Passkey to flag a dispute on Soroban...");
        const res = await disputeEscrowWithPasskey({
          contractId: detail.task.escrowContractId,
          signerSmartAccount: user.smartAccountId,
        });
        txHash = res.hash;
      } else if (user.stellarAddress) {
        const payload: SingleReleaseStartDisputePayload = {
          contractId: detail.task.escrowContractId,
          signer: user.stellarAddress,
        };
        const disputeRes = await startDispute(payload, "single-release");
        await executeSignedEscrowTx(disputeRes, user.stellarAddress);
      } else {
        throw new Error("Passkey Smart Account is required to raise a dispute.");
      }

      await apiFetch(`/v1/tasks/${taskId}/escrow/confirm`, {
        method: "POST",
        body: JSON.stringify({
          contractId: detail.task.escrowContractId,
          ...(txHash ? { txHash } : {}),
          escrowStatus: "inDispute",
          nextStatus: "disputed",
        }),
      });
      await loadWorkspaceData();
      setInfo("Dispute raised on-chain. Funds are frozen pending dispute resolver decision.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to start dispute");
    } finally {
      setBusyAction(null);
    }
  };

  const handleResolveDispute = async (recipientAddress: string): Promise<void> => {
    if (!detail?.task.escrowContractId || !user?.stellarAddress) {
      setError("Escrow contract and connected Stellar wallet are required.");
      return;
    }

    setError(null);
    setInfo(null);
    setBusyAction("resolve");
    try {
      const payload: SingleReleaseResolveDisputePayload = {
        contractId: detail.task.escrowContractId,
        disputeResolver: user.stellarAddress,
        distributions: [
          {
            address: recipientAddress,
            amount: Number(detail.task.bountyUsdc),
          },
        ],
      };
      const resolveRes = await resolveDispute(payload, "single-release");
      await executeSignedEscrowTx(resolveRes, user.stellarAddress);

      await apiFetch(`/v1/tasks/${taskId}/escrow/confirm`, {
        method: "POST",
        body: JSON.stringify({
          contractId: detail.task.escrowContractId,
          escrowStatus: "resolved",
          nextStatus: "resolved",
        }),
      });
      await loadWorkspaceData();
      setInfo("Dispute resolved on-chain and funds distributed.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to resolve dispute");
    } finally {
      setBusyAction(null);
    }
  };

  const handleGenerateZkProof = async (): Promise<void> => {
    setError(null);
    setInfo(null);
    setBusyAction("zk");
    try {
      const res = await apiFetch<{ task: ReconciliationTask }>(`/v1/tasks/${taskId}/zk-proof`, {
        method: "POST",
      });
      if (detail) setDetail({ ...detail, task: res.task });
      setInfo(
        "Compliance Attestation sealed! Salted SHA-256 commitment generated while client files stay off-chain."
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to seal compliance attestation");
    } finally {
      setBusyAction(null);
    }
  };

  const handleVerifyZkProof = async (): Promise<void> => {
    setError(null);
    setInfo(null);
    setBusyAction("zk");
    try {
      const res = await apiFetch<{ valid: boolean; reason?: string }>(
        `/v1/tasks/${taskId}/zk-verify`,
        { method: "POST" }
      );
      if (res.valid) {
        setInfo("Compliance Attestation verified: all flags resolved, criteria complete, and HMAC signature valid.");
      } else {
        setError(res.reason || "Compliance attestation verification failed");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Compliance verification failed");
    } finally {
      setBusyAction(null);
    }
  };

  if (!detail || !user) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm text-zinc-400">
        Loading workspace...
      </div>
    );
  }

  const { task, creator, worker, messages, documents = [], redacted } = detail;
  const isBusinessUser = user.defaultRole === "business";
  const isWorkerUser = user.defaultRole === "worker";
  const isCreator = isBusinessUser && user.id === task.creatorId;
  const isWorker = isWorkerUser && user.id === task.workerId;
  const isPreviewingOpenTask = Boolean(redacted && isWorkerUser && !task.workerId);
  const isDisputeResolver = Boolean(
    escrowConfig &&
      user.stellarAddress &&
      user.stellarAddress === escrowConfig.disputeResolverAddress
  );
  const explorerNet =
    process.env.NEXT_PUBLIC_STELLAR_NETWORK === "mainnet" ? "public" : "testnet";
  const activeContextEscrow =
    contextEscrow && contextEscrow.contractId === task.escrowContractId
      ? contextEscrow
      : null;

  const verticalMeta = getVerticalMeta(task.vertical);

  const totalFlags = task.reconciliationSummary.discrepancies.length;
  const resolvedFlags = task.reconciliationSummary.discrepancies.filter(
    (item) => item.resolved
  ).length;
  const unresolvedFlagsCount = totalFlags - resolvedFlags;
  const allFlagsResolved = totalFlags === 0 || resolvedFlags === totalFlags;
  const totalChecks = task.checklist.length;
  const completedChecks = task.checklist.filter((item) => item.completed).length;
  const remainingChecksCount = totalChecks - completedChecks;
  const allChecksDone = totalChecks === 0 || completedChecks === totalChecks;
  const visibleDiscrepancies =
    discrepancyFilter === "unresolved"
      ? task.reconciliationSummary.discrepancies.filter((item) => !item.resolved)
      : task.reconciliationSummary.discrepancies;
  const visibleChecklist =
    checklistFilter === "remaining"
      ? task.checklist.filter((item) => !item.completed)
      : task.checklist;
  const workerAuditReady = allFlagsResolved && allChecksDone;
  const workerAttested = Boolean(task.reportHash);
  const workerZkMinted = Boolean(task.zkProof);
  const showWorkerGuide =
    isWorker &&
    task.status !== "in_review" &&
    task.status !== "approved" &&
    task.status !== "completed" &&
    task.status !== "resolved" &&
    task.status !== "disputed";

  return (
    <div className="min-h-screen flex flex-col bg-verifai-grid">
      <header className="sticky top-0 z-20 border-b border-white/10 bg-[#070a0f]/85 backdrop-blur-xl">
        <div className="mx-auto max-w-7xl px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <Link href="/tasks" className="text-zinc-400 hover:text-zinc-100 inline-flex items-center gap-1.5 text-xs shrink-0">
              <ArrowLeft className="h-4 w-4" /> Tasks
            </Link>
            <span className="text-zinc-700">/</span>
            <VerifaiLogo size="sm" className="hidden sm:inline-flex shrink-0" />
            <span className="font-display font-semibold text-zinc-100 truncate max-w-xs sm:max-w-md">
              {task.title}
            </span>
          </div>
          <div className="flex items-center gap-3 text-xs shrink-0">
            <span className="hidden md:inline rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-emerald-300 font-medium">
              {task.vertical === "custom" && task.customVerticalLabel
                ? task.customVerticalLabel
                : verticalMeta.label}
            </span>
            <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-zinc-200 capitalize">
              {task.status.replace(/_/g, " ")}
            </span>
            <span className="tabular-nums font-semibold text-[15px] text-emerald-400">
              {task.bountyUsdc} {task.bountyAsset || "USDC"}
            </span>
          </div>
        </div>
      </header>

      <main className="flex-1 mx-auto max-w-7xl w-full px-6 py-6 space-y-6">
        <EscrowProgressStepper status={task.status} />
        {error && (
          <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-3.5 text-xs text-red-300">
            {error}
          </div>
        )}
        {info && (
          <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-xs text-emerald-300">
            {info}
          </div>
        )}

        {isPreviewingOpenTask && (
          <div className="rounded-xl border border-sky-500/40 bg-sky-500/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs">
            <div className="space-y-1">
              <div className="font-semibold text-sky-300">
                Confidential B2B Preview Mode
              </div>
              <p className="text-zinc-300">
                Raw client records, line-item discrepancies, and the AI Copilot are redacted until
                you claim this work order. Once claimed, the Business locks the {task.bountyUsdc}{" "}
                {task.bountyAsset || "USDC"} bounty in Trustless Work escrow on Soroban.
              </p>
            </div>
            <button
              type="button"
              disabled={busyAction === "claim"}
              onClick={() => void handleClaimTask()}
              className="shrink-0 rounded-lg bg-emerald-500 px-4 py-2 font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
            >
              {busyAction === "claim" ? "Claiming..." : "Accept & Claim Work Order"}
            </button>
          </div>
        )}

        <div className="rounded-xl border border-zinc-800 bg-[#0c111b] p-5 flex flex-col md:flex-row md:items-start justify-between gap-4 text-[13px]">
          <div className="space-y-1.5 max-w-3xl">
            <div className="font-semibold text-zinc-100 text-sm">Work Brief &amp; Rules</div>
            <p className="text-zinc-400 leading-relaxed whitespace-pre-wrap">{task.description}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0 text-xs">
            {task.deliverableFormat && (
              <span className="rounded-md border border-zinc-800 bg-[#070a0f] px-3 py-1.5 text-zinc-300 font-medium">
                Deliverable: {task.deliverableFormat}
              </span>
            )}
            {task.deadlineAt && (
              <span className="rounded-md border border-zinc-800 bg-[#070a0f] px-3 py-1.5 tabular-nums text-zinc-300 font-medium">
                SLA Due: {new Date(task.deadlineAt).toLocaleDateString()}
              </span>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <MetricCard
            label="Invoice Total"
            value={`$${task.reconciliationSummary.invoiceTotalAmount.toLocaleString()}`}
          />
          <MetricCard
            label="Ledger Total"
            value={`$${task.reconciliationSummary.ledgerTotalAmount.toLocaleString()}`}
          />
          <MetricCard
            label="Net Variance"
            value={`$${task.reconciliationSummary.netVariance.toLocaleString()}`}
            highlight={task.reconciliationSummary.netVariance !== 0}
          />
          <MetricCard
            label="Flagged Discrepancies"
            value={task.reconciliationSummary.discrepancies.length}
          />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="space-y-6">
            <div className="rounded-xl border border-zinc-800 bg-[#0c111b] p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
                  <Lock className="h-4 w-4 text-emerald-400" />
                  <span>Encrypted Source Vault</span>
                </div>
                {task.documentsPurgedAt ? (
                  <span className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase text-emerald-300">
                    Auto-Purged
                  </span>
                ) : (
                  <span className="rounded-md border border-zinc-800 bg-[#070a0f] px-2 py-0.5 text-[10px] font-medium text-zinc-400">
                    AES-256-GCM
                  </span>
                )}
              </div>

              {task.documentsPurgedAt && (
                <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-2.5 text-[11px] text-emerald-300">
                  Raw source files were permanently purged after escrow settlement. SHA-256 file
                  fingerprints and the signed compliance attestation remain verifiable.
                </div>
              )}

              {documents.length === 0 ? (
                <p className="text-xs text-zinc-500">
                  No vaulted attachments on this legacy task.
                </p>
              ) : (
                <div className="space-y-2">
                  {documents.map((doc) => {
                    const isPurged = Boolean(doc.purgedAt || task.documentsPurgedAt);
                    return (
                      <div
                        key={doc.id}
                        className="rounded-lg border border-zinc-800 bg-[#070a0f] p-3 flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 text-zinc-100 font-medium truncate">
                            <FileText className="h-3.5 w-3.5 text-zinc-400 shrink-0" />
                            <span className="truncate">{doc.filename}</span>
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-2 font-mono text-[10px] text-zinc-500">
                            <span className="uppercase">{doc.role}</span>
                            <span>{Math.max(1, Math.round(doc.sizeBytes / 1024))} KB</span>
                            <span>SHA256 {doc.sha256Hash.slice(0, 10)}...</span>
                          </div>
                        </div>

                        {isPurged ? (
                          <span className="shrink-0 text-[10px] font-medium text-emerald-400">
                            Purged
                          </span>
                        ) : isPreviewingOpenTask ? (
                          <span className="shrink-0 text-[10px] font-medium text-zinc-500">
                            Locked
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setError(null);
                              void downloadEncryptedDocument(task.id, doc.id, doc.filename).catch(
                                (err: unknown) => {
                                  setError(
                                    err instanceof Error
                                      ? err.message
                                      : "Failed to decrypt document"
                                  );
                                }
                              );
                            }}
                            className="shrink-0 inline-flex items-center gap-1 rounded-md border border-zinc-700 bg-[#0c111b] px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:border-zinc-600"
                          >
                            <Download className="h-3 w-3" /> Decrypt
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-semibold text-zinc-100">Detected Discrepancies</h2>
                  {totalFlags > 0 && (
                    <span
                      className={clsx(
                        "rounded-full border px-2 py-0.5 text-[10px] font-mono font-medium",
                        {
                          "border-emerald-500/40 bg-emerald-500/10 text-emerald-300": allFlagsResolved,
                          "border-amber-500/40 bg-amber-500/10 text-amber-300": !allFlagsResolved,
                        }
                      )}
                    >
                      {resolvedFlags}/{totalFlags} resolved
                    </span>
                  )}
                </div>
                {totalFlags > 0 && (
                  <div className="inline-flex items-center rounded-lg border border-zinc-800 bg-[#070a0f] p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setDiscrepancyFilter("all")}
                      className={clsx("rounded-md px-2.5 py-1 font-medium transition", {
                        "bg-zinc-800 text-zinc-100": discrepancyFilter === "all",
                        "text-zinc-400 hover:text-zinc-200": discrepancyFilter !== "all",
                      })}
                    >
                      All ({totalFlags})
                    </button>
                    <button
                      type="button"
                      onClick={() => setDiscrepancyFilter("unresolved")}
                      className={clsx("rounded-md px-2.5 py-1 font-medium transition", {
                        "bg-zinc-800 text-zinc-100": discrepancyFilter === "unresolved",
                        "text-zinc-400 hover:text-zinc-200": discrepancyFilter !== "unresolved",
                      })}
                    >
                      Unresolved ({unresolvedFlagsCount})
                    </button>
                  </div>
                )}
              </div>
              {totalFlags === 0 ? (
                <p className="text-xs text-zinc-400">Zero discrepancies detected.</p>
              ) : visibleDiscrepancies.length === 0 ? (
                <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 px-3 py-2.5 text-xs text-emerald-300">
                  All {totalFlags} discrepancies have been resolved.
                </div>
              ) : (
                <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1.5">
                  {visibleDiscrepancies.map((disc) => (
                    <div
                      key={disc.id}
                      className={clsx("rounded-lg border p-3 text-xs", {
                        "border-emerald-500/30 bg-emerald-500/5": disc.resolved,
                        "border-amber-500/30 bg-amber-500/5": !disc.resolved,
                      })}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span
                          className={clsx(
                            "inline-flex items-center gap-1 font-semibold uppercase text-[10px]",
                            {
                              "text-emerald-300": disc.resolved,
                              "text-amber-300": !disc.resolved,
                            }
                          )}
                        >
                          <AlertTriangle className="h-3 w-3" /> {disc.type.replace(/_/g, " ")}
                        </span>
                        {isWorker && (
                          <button
                            type="button"
                            onClick={() => void handleResolveDiscrepancy(disc.id, !disc.resolved)}
                            className="text-[11px] font-medium text-emerald-400 hover:underline"
                          >
                            {disc.resolved ? "Resolved ✓" : "Mark Resolved"}
                          </button>
                        )}
                      </div>
                      <p className="text-zinc-300 leading-relaxed">{disc.explanation}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-semibold text-zinc-100">Acceptance Checklist</h2>
                  {totalChecks > 0 && (
                    <span
                      className={clsx(
                        "rounded-full border px-2 py-0.5 text-[10px] font-mono font-medium",
                        {
                          "border-emerald-500/40 bg-emerald-500/10 text-emerald-300": allChecksDone,
                          "border-zinc-700 bg-zinc-800/80 text-zinc-300": !allChecksDone,
                        }
                      )}
                    >
                      {completedChecks}/{totalChecks} done
                    </span>
                  )}
                  {!isWorker && (
                    <span className="text-[10px] font-medium uppercase text-zinc-500">
                      Read-Only
                    </span>
                  )}
                </div>
                {totalChecks > 0 && (
                  <div className="inline-flex items-center rounded-lg border border-zinc-800 bg-[#070a0f] p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setChecklistFilter("all")}
                      className={clsx("rounded-md px-2.5 py-1 font-medium transition", {
                        "bg-zinc-800 text-zinc-100": checklistFilter === "all",
                        "text-zinc-400 hover:text-zinc-200": checklistFilter !== "all",
                      })}
                    >
                      All ({totalChecks})
                    </button>
                    <button
                      type="button"
                      onClick={() => setChecklistFilter("remaining")}
                      className={clsx("rounded-md px-2.5 py-1 font-medium transition", {
                        "bg-zinc-800 text-zinc-100": checklistFilter === "remaining",
                        "text-zinc-400 hover:text-zinc-200": checklistFilter !== "remaining",
                      })}
                    >
                      Remaining ({remainingChecksCount})
                    </button>
                  </div>
                )}
              </div>
              {visibleChecklist.length === 0 ? (
                <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 px-3 py-2.5 text-xs text-emerald-300">
                  All {totalChecks} acceptance criteria completed.
                </div>
              ) : (
                <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1.5">
                  {visibleChecklist.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      disabled={!isWorker}
                      onClick={() => {
                        if (isWorker) void handleToggleChecklist(item.id);
                      }}
                      className={clsx(
                        "w-full flex items-start gap-2.5 rounded-lg border px-3 py-2 text-left text-[13px] transition",
                        {
                          "border-emerald-500/20 bg-emerald-500/5 text-zinc-400": item.completed,
                          "border-zinc-800 bg-[#070a0f] text-zinc-200": !item.completed,
                          "hover:border-zinc-700 hover:text-white cursor-pointer": isWorker,
                          "cursor-default opacity-90": !isWorker,
                        }
                      )}
                    >
                      {item.completed ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                      ) : (
                        <Circle className="h-4 w-4 text-zinc-500 shrink-0 mt-0.5" />
                      )}
                      <span
                        className={clsx("leading-snug", {
                          "line-through text-zinc-500": item.completed,
                        })}
                      >
                        {item.label}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-5 flex flex-col h-[600px]">
            <div className="flex items-center justify-between border-b border-zinc-800 pb-3 mb-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
                <Bot className="h-4 w-4 text-sky-400" />
                <span>Verifai AI Copilot</span>
              </div>
              {isWorker && (
                <button
                  type="button"
                  onClick={() => void handleVerifyX402()}
                  disabled={busyAction === "x402" || workerAttested}
                  className={clsx(
                    "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium disabled:opacity-60",
                    {
                      "bg-emerald-500/15 border-emerald-500/40 text-emerald-300": workerAttested,
                      "bg-sky-500/20 border-sky-500/40 text-sky-300 hover:bg-sky-500/30":
                        !workerAttested,
                    }
                  )}
                >
                  <FileCheck className="h-3.5 w-3.5" />
                  {busyAction === "x402"
                    ? "Attesting..."
                    : workerAttested
                      ? "AI Report Attested"
                      : "Attest AI Report (0.10 USDC)"}
                </button>
              )}
            </div>

            <div className="flex-1 overflow-y-auto space-y-3 pr-1">
              {messages.length === 0 && !asking ? (
                <div className="text-xs text-zinc-500 space-y-2">
                  <p>Ask the AI Copilot to explain any discrepancy or guide your audit:</p>
                  <p className="italic text-zinc-400">
                    &ldquo;Walk me through the highest-severity discrepancies and how to document them.&rdquo;
                  </p>
                </div>
              ) : (
                <>
                  {messages.map((msg) => (
                    <div
                      key={msg.id}
                      className={clsx(
                        "rounded-lg p-3.5 text-[13px] leading-relaxed whitespace-pre-wrap",
                        {
                          "bg-zinc-800 text-zinc-100 ml-6": msg.sender === "worker",
                          "bg-zinc-950 border border-zinc-800 text-zinc-200 mr-6":
                            msg.sender === "copilot",
                        }
                      )}
                    >
                      {msg.content}
                    </div>
                  ))}
                  {asking && (
                    <div className="rounded-lg p-3.5 text-[13px] bg-zinc-950 border border-zinc-800 text-zinc-400 mr-6 inline-flex items-center gap-2">
                      <span className="h-2 w-2 rounded-full bg-sky-400 animate-pulse" />
                      <span>AI Copilot is analyzing work order records...</span>
                    </div>
                  )}
                </>
              )}
              <div ref={copilotEndRef} />

              {task.reportMarkdown && (
                <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3 text-xs space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-emerald-300">
                      Verified Audit Report (SHA-256: {task.reportHash?.slice(0, 12)}...)
                    </span>
                    {!task.zkProof ? (
                      isWorker ? (
                        <button
                          type="button"
                          disabled={busyAction === "zk"}
                          onClick={() => void handleGenerateZkProof()}
                          className="inline-flex items-center gap-1 rounded bg-emerald-500 px-2.5 py-1 text-[11px] font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
                        >
                          <ShieldCheck className="h-3.5 w-3.5" />
                          {busyAction === "zk" ? "Sealing..." : "Seal Compliance Attestation"}
                        </button>
                      ) : (
                        <span className="text-[11px] text-zinc-400">Awaiting Compliance Attestation</span>
                      )
                    ) : (
                      <button
                        type="button"
                        disabled={busyAction === "zk"}
                        onClick={() => void handleVerifyZkProof()}
                        className="inline-flex items-center gap-1 rounded border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/25 disabled:opacity-50"
                      >
                        <ShieldCheck className="h-3.5 w-3.5" />
                        Verify Compliance Attestation
                      </button>
                    )}
                  </div>
                  {task.zkProof && (
                    <div className="rounded border border-emerald-500/30 bg-[#070a0f] p-2 font-mono text-[10px] text-emerald-300 break-all">
                      Salted Commitment: {task.zkProof.publicInputs.proofCommitment}
                    </div>
                  )}
                  <pre className="whitespace-pre-wrap font-sans text-zinc-300">
                    {task.reportMarkdown}
                  </pre>
                </div>
              )}
            </div>

            {!isPreviewingOpenTask && (
              <form
                onSubmit={(e) => void handleAskCopilot(e)}
                className="mt-3 pt-3 border-t border-zinc-800 flex gap-2"
              >
                <input
                  type="text"
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  placeholder="Ask Copilot about an invoice or variance..."
                  className="flex-1 h-10 rounded-lg border border-zinc-800 bg-zinc-950 px-3.5 text-[13px] text-zinc-100 focus:border-sky-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={asking}
                  className="rounded-lg bg-sky-500 px-3 py-2 text-zinc-950 hover:bg-sky-400 disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" />
                </button>
              </form>
            )}
          </div>

          <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
                <Lock className="h-4 w-4 text-emerald-400" />
                <span>Trustless Work Escrow</span>
              </div>
              {task.escrowContractId && (
                <button
                  type="button"
                  onClick={() => void handleSyncIndexedEscrow()}
                  disabled={busyAction === "sync"}
                  className="text-zinc-400 hover:text-zinc-100"
                  title="Sync on-chain escrow balance"
                >
                  <RefreshCw
                    className={clsx("h-3.5 w-3.5", {
                      "animate-spin": busyAction === "sync",
                    })}
                  />
                </button>
              )}
            </div>

            <div className="space-y-2 text-xs">
              <InfoRow label="Business" value={creator?.name || "N/A"} />
              <InfoRow label="Worker" value={worker?.name || "Unclaimed"} />
              {worker?.smartAccountId && (
                <div className="flex items-center justify-between">
                  <span className="text-zinc-400">Worker Passkey</span>
                  <a
                    href={`https://stellar.expert/explorer/${explorerNet}/contract/${worker.smartAccountId}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-mono text-sky-400 hover:underline"
                  >
                    {worker.smartAccountId.slice(0, 6)}...{worker.smartAccountId.slice(-4)}
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              )}
              <InfoRow
                label="Escrow Amount"
                value={`${task.bountyUsdc} ${task.bountyAsset || "USDC"}`}
              />
              {task.oracleSnapshot && (
                <InfoRow
                  label="FX Oracle"
                  value={task.oracleSnapshot.provider}
                />
              )}
              <InfoRow label="Escrow Status" value={task.escrowStatus || "Not deployed"} />
              {indexedEscrow && typeof indexedEscrow.balance === "number" && (
                <InfoRow label="On-Chain Balance" value={`${indexedEscrow.balance} USDC`} />
              )}
              {activeContextEscrow && (
                <InfoRow
                  label="Platform Fee"
                  value={`${activeContextEscrow.platformFee}% (${activeContextEscrow.trustline.symbol})`}
                />
              )}
              {task.escrowContractId && (
                <div className="flex items-center justify-between">
                  <span className="text-zinc-400">Contract</span>
                  <a
                    href={`https://stellar.expert/explorer/${explorerNet}/contract/${task.escrowContractId}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-mono text-emerald-400 hover:underline"
                  >
                    {task.escrowContractId.slice(0, 6)}...{task.escrowContractId.slice(-4)}
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              )}
              {task.x402TxHash && (
                <div className="flex items-center justify-between">
                  <span className="text-zinc-400">x402 Receipt</span>
                  <a
                    href={`https://stellar.expert/explorer/${explorerNet}/tx/${task.x402TxHash}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-mono text-sky-400 hover:underline"
                  >
                    {task.x402TxHash.slice(0, 6)}...{task.x402TxHash.slice(-4)}
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              )}
            </div>

            <div className="pt-3 border-t border-zinc-800 space-y-2.5">
              {!task.workerId && isWorkerUser && (
                <EscrowActionButton
                  label="1. Claim Work Order"
                  loading={busyAction === "claim"}
                  onClick={() => void handleClaimTask()}
                />
              )}

              {isCreator && !task.workerId && (
                <div className="rounded-lg border border-zinc-800 bg-[#070a0f] p-3 text-xs text-zinc-400">
                  Published to the Worker Queue. Once a verified Worker claims this order, you will
                  deploy and lock {task.bountyUsdc} {task.bountyAsset || "USDC"} in Trustless Work
                  escrow.
                </div>
              )}

              {isWorker && !task.escrowContractId && (
                <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
                  Waiting for the Business to deploy and lock escrow funds before final on-chain
                  submission. You can complete Steps 1 to 3 below now.
                </div>
              )}

              {showWorkerGuide && (
                <div className="rounded-xl border border-zinc-800 bg-[#070a0f] p-3.5 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                      Worker Completion Steps
                    </span>
                    <span className="font-mono text-[10px] text-zinc-500">
                      {[workerAuditReady, workerAttested, workerZkMinted].filter(Boolean).length}/3 ready
                    </span>
                  </div>

                  <div className="space-y-2 text-xs">
                    <div
                      className={clsx("rounded-lg border p-2.5", {
                        "border-emerald-500/30 bg-emerald-500/10 text-emerald-200": workerAuditReady,
                        "border-zinc-800 bg-[#0c111b] text-zinc-200": !workerAuditReady,
                      })}
                    >
                      <div className="flex items-center justify-between gap-2 font-medium">
                        <span>1. Resolve Flags &amp; Checklist</span>
                        <span className="font-mono text-[10px]">
                          {workerAuditReady
                            ? "Done"
                            : `${resolvedFlags}/${totalFlags} flags · ${completedChecks}/${totalChecks} checks`}
                        </span>
                      </div>
                      {!workerAuditReady && (
                        <p className="mt-1 text-[11px] text-zinc-400">
                          Review the flagged records and check off every acceptance criterion on the
                          left.
                        </p>
                      )}
                    </div>

                    <div
                      className={clsx("rounded-lg border p-2.5 space-y-2", {
                        "border-emerald-500/30 bg-emerald-500/10 text-emerald-200": workerAttested,
                        "border-sky-500/40 bg-sky-500/10 text-zinc-100":
                          !workerAttested && workerAuditReady,
                        "border-zinc-800 bg-[#0c111b] text-zinc-300":
                          !workerAttested && !workerAuditReady,
                      })}
                    >
                      <div className="flex items-center justify-between gap-2 font-medium">
                        <span>2. Attest AI Audit Report</span>
                        <span className="font-mono text-[10px]">
                          {workerAttested ? "Attested" : "0.10 USDC x402"}
                        </span>
                      </div>
                      {!workerAttested && (
                        <>
                          <p className="text-[11px] text-zinc-400">
                            Required before submitting. Signs a 0.10 USDC x402 Passkey transfer to
                            generate and hash your verified AI audit report.
                          </p>
                          <button
                            type="button"
                            disabled={busyAction !== null}
                            onClick={() => void handleVerifyX402()}
                            className="w-full rounded-lg bg-sky-500 py-2 text-xs font-semibold text-zinc-950 hover:bg-sky-400 disabled:opacity-50 transition-colors"
                          >
                            {busyAction === "x402"
                              ? "Confirming x402 Passkey..."
                              : "Attest & Generate AI Report (0.10 USDC)"}
                          </button>
                        </>
                      )}
                    </div>

                    <div
                      className={clsx("rounded-lg border p-2.5 space-y-2", {
                        "border-emerald-500/30 bg-emerald-500/10 text-emerald-200": workerZkMinted,
                        "border-emerald-500/40 bg-[#0c111b] text-zinc-100":
                          workerAttested && !workerZkMinted,
                        "border-zinc-800 bg-[#0c111b] text-zinc-500": !workerAttested,
                      })}
                    >
                      <div className="flex items-center justify-between gap-2 font-medium">
                        <span>3. Seal Compliance Attestation</span>
                        <span className="font-mono text-[10px]">
                          {workerZkMinted ? "Sealed" : workerAttested ? "Next" : "Pending Step 2"}
                        </span>
                      </div>
                      {workerAttested && !workerZkMinted && (
                        <>
                          <p className="text-[11px] text-zinc-400">
                            Seals a salted SHA-256 commitment and HMAC signature verifying 100%
                            completion without exposing client data on-chain.
                          </p>
                          <button
                            type="button"
                            disabled={busyAction !== null}
                            onClick={() => void handleGenerateZkProof()}
                            className="w-full rounded-lg border border-emerald-500/50 bg-emerald-500/15 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25 disabled:opacity-50 transition-colors"
                          >
                            {busyAction === "zk" ? "Sealing Attestation..." : "Seal Compliance Attestation"}
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {isCreator && task.workerId && !task.escrowContractId && (
                <EscrowActionButton
                  label="2. Deploy Trustless Work Escrow"
                  loading={busyAction === "deploy"}
                  onClick={() => void handleDeployEscrow()}
                />
              )}

              {isCreator && task.escrowContractId && task.status === "escrow_deployed" && (
                <EscrowActionButton
                  label={`3. Lock ${task.bountyUsdc} ${task.bountyAsset || "USDC"} in Escrow`}
                  loading={busyAction === "fund"}
                  onClick={() => void handleFundEscrow()}
                />
              )}

              {isWorker && task.escrowContractId && task.status === "escrow_funded" && (
                <button
                  type="button"
                  disabled={busyAction !== null || !workerAttested}
                  onClick={() => void handleCompleteMilestone()}
                  className={clsx(
                    "w-full rounded-lg py-2.5 text-xs font-semibold transition-colors disabled:opacity-50",
                    {
                      "bg-emerald-500 text-zinc-950 hover:bg-emerald-400": workerAttested,
                      "border border-zinc-700 bg-zinc-900 text-zinc-400 cursor-not-allowed":
                        !workerAttested,
                    }
                  )}
                >
                  {busyAction === "complete"
                    ? "Submitting Proof..."
                    : workerAttested
                      ? "4. Submit Verified Proof to Escrow"
                      : "4. Complete Step 2 Above to Submit"}
                </button>
              )}

              {isCreator && task.escrowContractId && task.status === "in_review" && (
                <EscrowActionButton
                  label="5a. Approve Deliverable"
                  loading={busyAction === "approve"}
                  onClick={() => void handleApproveMilestone()}
                />
              )}

              {isCreator &&
                task.escrowContractId &&
                (task.status === "approved" || task.status === "in_review") && (
                  <EscrowActionButton
                    label={`5b. Release ${task.bountyAsset || "USDC"} to Worker`}
                    loading={busyAction === "release"}
                    onClick={() => void handleReleaseFunds()}
                  />
                )}

              {(isCreator || isWorker) &&
                task.escrowContractId &&
                task.status !== "completed" &&
                task.status !== "resolved" &&
                task.status !== "disputed" && (
                  <button
                    type="button"
                    onClick={() => void handleStartDispute()}
                    disabled={busyAction !== null}
                    className="w-full rounded-lg border border-red-500/40 bg-red-500/10 py-2 text-xs font-medium text-red-300 hover:bg-red-500/20 disabled:opacity-50"
                  >
                    Raise Dispute
                  </button>
                )}

              {isDisputeResolver &&
                task.escrowContractId &&
                task.status === "disputed" &&
                worker?.stellarAddress &&
                creator?.stellarAddress && (
                  <div className="space-y-2 pt-2 border-t border-zinc-800">
                    <div className="text-[11px] font-semibold text-amber-300">
                      Dispute Resolver Controls
                    </div>
                    <EscrowActionButton
                      label="Resolve → Pay Worker"
                      loading={busyAction === "resolve"}
                      onClick={() => void handleResolveDispute(worker.stellarAddress!)}
                    />
                    <button
                      type="button"
                      onClick={() => void handleResolveDispute(creator.stellarAddress!)}
                      disabled={busyAction !== null}
                      className="w-full rounded-lg border border-amber-500/40 bg-amber-500/10 py-2 text-xs font-medium text-amber-300 hover:bg-amber-500/20 disabled:opacity-50"
                    >
                      Resolve → Refund Business
                    </button>
                  </div>
                )}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};

interface EscrowProgressStepperProps {
  status: string;
}

const ESCROW_STAGES: Array<{ key: string; label: string }> = [
  { key: "open", label: "Posted" },
  { key: "claimed", label: "Claimed" },
  { key: "escrow_deployed", label: "Escrow Deployed" },
  { key: "escrow_funded", label: "USDC Locked" },
  { key: "in_review", label: "In Review" },
  { key: "approved", label: "Approved" },
  { key: "completed", label: "Released" },
];

const EscrowProgressStepper = ({ status }: EscrowProgressStepperProps): React.JSX.Element => {
  const isDisputed = status === "disputed";
  const isResolved = status === "resolved";
  const activeIdx = isResolved
    ? ESCROW_STAGES.length - 1
    : Math.max(
        0,
        ESCROW_STAGES.findIndex((s) => s.key === status)
      );

  return (
    <div className="rounded-xl border border-white/10 bg-[#0c111b]/80 px-5 py-3.5 overflow-x-auto">
      <div className="flex items-center justify-between gap-2 min-w-[600px]">
        {ESCROW_STAGES.map((stage, idx) => {
          const isReached = !isDisputed && idx <= activeIdx;
          const isCurrent = !isDisputed && idx === activeIdx;
          return (
            <div key={stage.key} className="flex items-center gap-2 flex-1 last:flex-none">
              <div className="flex items-center gap-2 shrink-0">
                <span
                  className={clsx(
                    "inline-flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-mono font-bold border",
                    {
                      "bg-emerald-500 text-zinc-950 border-emerald-400": isReached,
                      "bg-zinc-900 text-zinc-500 border-zinc-700": !isReached,
                    }
                  )}
                >
                  {idx + 1}
                </span>
                <span
                  className={clsx("text-xs font-medium", {
                    "text-emerald-300": isCurrent,
                    "text-zinc-200": isReached && !isCurrent,
                    "text-zinc-500": !isReached,
                  })}
                >
                  {stage.label}
                </span>
              </div>
              {idx < ESCROW_STAGES.length - 1 && (
                <div
                  className={clsx("h-px flex-1", {
                    "bg-emerald-500/60": !isDisputed && idx < activeIdx,
                    "bg-zinc-800": isDisputed || idx >= activeIdx,
                  })}
                />
              )}
            </div>
          );
        })}
        {isDisputed && (
          <span className="ml-2 rounded-full border border-red-500/40 bg-red-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-red-300 shrink-0">
            Disputed
          </span>
        )}
      </div>
    </div>
  );
};

interface MetricCardProps {
  label: string;
  value: string | number;
  highlight?: boolean;
}

const MetricCard = ({ label, value, highlight }: MetricCardProps): React.JSX.Element => {
  return (
    <div className="rounded-xl border border-zinc-800 bg-[#0c111b] p-5">
      <div className="text-xs font-medium text-zinc-400">{label}</div>
      <div
        className={clsx("mt-1.5 font-display text-2xl font-semibold tabular-nums", {
          "text-amber-400": Boolean(highlight),
          "text-zinc-50": !highlight,
        })}
      >
        {value}
      </div>
    </div>
  );
};

interface InfoRowProps {
  label: string;
  value: string;
}

const InfoRow = ({ label, value }: InfoRowProps): React.JSX.Element => {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-zinc-400">{label}</span>
      <span className="text-zinc-200 font-medium">{value}</span>
    </div>
  );
};

interface EscrowActionButtonProps {
  label: string;
  loading: boolean;
  onClick: () => void;
}

const EscrowActionButton = ({
  label,
  loading,
  onClick,
}: EscrowActionButtonProps): React.JSX.Element => {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={loading}
      className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-500 py-2.5 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
    >
      <Coins className="h-3.5 w-3.5" />
      {loading ? "Processing..." : label}
    </button>
  );
};

export default TaskWorkspacePage;
