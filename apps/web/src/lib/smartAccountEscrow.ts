import {
  Account,
  Address,
  BASE_FEE,
  Networks,
  Operation,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  xdr,
} from "@stellar/stellar-sdk";
import { getSmartAccountKit } from "@/lib/smartAccount";

const DEFAULT_TESTNET_RPC = "https://soroban-testnet.stellar.org";
const READ_SIM_SOURCE = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";

const getNetworkContext = (): {
  rpcUrl: string;
  networkPassphrase: string;
  server: rpc.Server;
} => {
  const isMainnet = process.env.NEXT_PUBLIC_STELLAR_NETWORK === "mainnet";
  const rpcUrl =
    process.env.NEXT_PUBLIC_STELLAR_RPC_URL ??
    (isMainnet ? "https://mainnet.sorobanrpc.com" : DEFAULT_TESTNET_RPC);
  const networkPassphrase = isMainnet ? Networks.PUBLIC : Networks.TESTNET;
  return {
    rpcUrl,
    networkPassphrase,
    server: new rpc.Server(rpcUrl),
  };
};

const ensurePasskeyWalletReady = async (expectedContractId: string): Promise<void> => {
  const kit = getSmartAccountKit();
  if (kit.contractId === expectedContractId && kit.credentialId) {
    return;
  }

  // Try silent restore from IndexedDB session first (avoids an extra Passkey prompt)
  try {
    const restored = await kit.connectWallet({ prompt: false });
    if (restored && restored.contractId === expectedContractId) {
      return;
    }
  } catch {
    // Fall through to interactive Passkey selection
  }

  // Prompt WebAuthn Passkey picker without contractId so SDK resolves credentialId via WebAuthn
  const connected = await kit.connectWallet({
    prompt: true,
    fresh: true,
  });
  if (!connected || !connected.contractId) {
    throw new Error("Could not connect your Passkey Smart Account for signing");
  }
  if (connected.contractId !== expectedContractId) {
    throw new Error(
      `Selected Passkey (${connected.contractId.slice(0, 6)}...) does not match this account (${expectedContractId.slice(0, 6)}...). Please select the Passkey for this account.`
    );
  }
};

const pollSorobanTransaction = async (
  rpcUrl: string,
  txHash: string
): Promise<void> => {
  for (let attempt = 0; attempt < 25; attempt += 1) {
    const response = await fetch(rpcUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "getTransaction",
        params: { hash: txHash },
      }),
    });
    if (response.ok) {
      const json = (await response.json().catch(() => ({}))) as {
        result?: { status?: string };
      };
      const status = json.result?.status;
      if (status === "SUCCESS") {
        return;
      }
      if (status === "FAILED") {
        throw new Error(`Soroban transaction failed on-chain (${txHash.slice(0, 10)}...)`);
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 1500));
  }
  throw new Error(`Timed out waiting for Soroban confirmation (${txHash.slice(0, 10)}...)`);
};

interface SmartAccountContextRule {
  id: number;
  context_type: {
    tag: string;
    values?: unknown;
  };
}

const resolveContextRuleIdsForAuthEntry = (
  entry: xdr.SorobanAuthorizationEntry,
  rules: readonly SmartAccountContextRule[]
): number[] => {
  const defaultRule = rules.find((rule) => rule.context_type.tag === "Default");
  const contextRuleIds: number[] = [];

  const walkInvocation = (invocation: xdr.SorobanAuthorizedInvocation): void => {
    const fn = invocation.function();
    let matchedRule: SmartAccountContextRule | undefined;

    if (fn.switch().name === "sorobanAuthorizedFunctionTypeContractFn") {
      const targetContract = Address.fromScAddress(
        fn.contractFn().contractAddress()
      ).toString();
      matchedRule = rules.find(
        (rule) =>
          rule.context_type.tag === "CallContract" &&
          Array.isArray(rule.context_type.values) &&
          rule.context_type.values[0] === targetContract
      );
    }

    const chosen = matchedRule ?? defaultRule;
    if (!chosen) {
      throw new Error(
        "No matching Smart Account context rule found to authorize this Soroban contract call"
      );
    }
    contextRuleIds.push(chosen.id);

    for (const sub of invocation.subInvocations()) {
      walkInvocation(sub);
    }
  };

  walkInvocation(entry.rootInvocation());
  return contextRuleIds;
};

const invokeEscrowContractWithPasskey = async (params: {
  contractId: string;
  method: string;
  args: xdr.ScVal[];
  smartAccountId: string;
}): Promise<{ hash: string }> => {
  await ensurePasskeyWalletReady(params.smartAccountId);
  const kit = getSmartAccountKit();
  if (!kit.relayer) {
    throw new Error("Verifai gasless relayer is not configured");
  }

  const { rpcUrl, networkPassphrase, server } = getNetworkContext();

  const hostFunc = xdr.HostFunction.hostFunctionTypeInvokeContract(
    new xdr.InvokeContractArgs({
      contractAddress: Address.fromString(params.contractId).toScAddress(),
      functionName: params.method,
      args: params.args,
    })
  );

  const simTx = new TransactionBuilder(new Account(READ_SIM_SOURCE, "0"), {
    fee: BASE_FEE,
    networkPassphrase,
  })
    .addOperation(Operation.invokeHostFunction({ func: hostFunc, auth: [] }))
    .setTimeout(60)
    .build();

  const sim = await server.simulateTransaction(simTx);
  if (rpc.Api.isSimulationError(sim)) {
    throw new Error(`Soroban simulation failed: ${sim.error}`);
  }
  if (!rpc.Api.isSimulationSuccess(sim)) {
    throw new Error("Soroban simulation did not succeed");
  }

  const rawAuthEntries = sim.result?.auth ?? [];
  const rules = await kit.rules.list();
  const signedAuthXdrs: string[] = [];

  for (const entry of rawAuthEntries) {
    const entryBase64 = entry.toXDR("base64");
    const creds = entry.credentials();
    const isThisSmartAccount =
      creds.switch().name === "sorobanCredentialsAddress" &&
      Address.fromScAddress(creds.address().address()).toString() === params.smartAccountId;

    if (!isThisSmartAccount) {
      signedAuthXdrs.push(entryBase64);
      continue;
    }

    const contextRuleIds = resolveContextRuleIdsForAuthEntry(entry, rules);
    const signedBase64 = await kit.signAuthEntry(entryBase64, {
      contextRuleIds,
    });
    signedAuthXdrs.push(signedBase64);
  }

  const relayerResult = await kit.relayer.send(hostFunc.toXDR("base64"), signedAuthXdrs);
  if (!relayerResult.success || !relayerResult.hash) {
    throw new Error(
      relayerResult.error || `Relayer submission failed for ${params.method}`
    );
  }

  await pollSorobanTransaction(rpcUrl, relayerResult.hash);
  return { hash: relayerResult.hash };
};

const readLiveEscrowStructScVal = async (contractId: string): Promise<xdr.ScVal> => {
  const { rpcUrl, networkPassphrase, server } = getNetworkContext();
  const readFunc = xdr.HostFunction.hostFunctionTypeInvokeContract(
    new xdr.InvokeContractArgs({
      contractAddress: Address.fromString(contractId).toScAddress(),
      functionName: "get_escrow",
      args: [],
    })
  );

  const tx = new TransactionBuilder(new Account(READ_SIM_SOURCE, "0"), {
    fee: BASE_FEE,
    networkPassphrase,
  })
    .addOperation(Operation.invokeHostFunction({ func: readFunc, auth: [] }))
    .setTimeout(30)
    .build();

  const sim = await server.simulateTransaction(tx);
  if (!rpc.Api.isSimulationSuccess(sim) || !sim.result?.retval) {
    throw new Error("Could not read on-chain escrow state from Soroban");
  }
  return sim.result.retval;
};

export const fundEscrowWithPasskey = async (params: {
  contractId: string;
  businessSmartAccount: string;
  amount: number;
}): Promise<{ hash: string }> => {
  const expectedEscrowScVal = await readLiveEscrowStructScVal(params.contractId);
  const stroops = BigInt(Math.round(params.amount * 10_000_000));

  return invokeEscrowContractWithPasskey({
    contractId: params.contractId,
    method: "fund_escrow",
    args: [
      Address.fromString(params.businessSmartAccount).toScVal(),
      expectedEscrowScVal,
      nativeToScVal(stroops, { type: "i128" }),
    ],
    smartAccountId: params.businessSmartAccount,
  });
};

export const completeMilestoneWithPasskey = async (params: {
  contractId: string;
  workerSmartAccount: string;
  evidence: string;
}): Promise<{ hash: string }> => {
  return invokeEscrowContractWithPasskey({
    contractId: params.contractId,
    method: "change_milestone_status",
    args: [
      nativeToScVal(0, { type: "u32" }),
      nativeToScVal("completed", { type: "string" }),
      nativeToScVal(params.evidence, { type: "string" }),
      Address.fromString(params.workerSmartAccount).toScVal(),
    ],
    smartAccountId: params.workerSmartAccount,
  });
};

export const approveMilestoneWithPasskey = async (params: {
  contractId: string;
  businessSmartAccount: string;
}): Promise<{ hash: string }> => {
  return invokeEscrowContractWithPasskey({
    contractId: params.contractId,
    method: "approve_milestone",
    args: [
      nativeToScVal(0, { type: "u32" }),
      Address.fromString(params.businessSmartAccount).toScVal(),
    ],
    smartAccountId: params.businessSmartAccount,
  });
};

export const releaseFundsWithPasskey = async (params: {
  contractId: string;
  businessSmartAccount: string;
  trustlessWorkAddress: string;
}): Promise<{ hash: string }> => {
  return invokeEscrowContractWithPasskey({
    contractId: params.contractId,
    method: "release_funds",
    args: [
      Address.fromString(params.businessSmartAccount).toScVal(),
      Address.fromString(params.trustlessWorkAddress).toScVal(),
    ],
    smartAccountId: params.businessSmartAccount,
  });
};

export const disputeEscrowWithPasskey = async (params: {
  contractId: string;
  signerSmartAccount: string;
}): Promise<{ hash: string }> => {
  return invokeEscrowContractWithPasskey({
    contractId: params.contractId,
    method: "dispute_escrow",
    args: [Address.fromString(params.signerSmartAccount).toScVal()],
    smartAccountId: params.signerSmartAccount,
  });
};

export const payX402WithPasskey = async (params: {
  usdcSacAddress: string;
  receiver: string;
  amountUsdc: string;
  smartAccountId: string;
}): Promise<string> => {
  const stroops = BigInt(Math.round(Number(params.amountUsdc) * 10_000_000));
  const { hash } = await invokeEscrowContractWithPasskey({
    contractId: params.usdcSacAddress,
    method: "transfer",
    args: [
      Address.fromString(params.smartAccountId).toScVal(),
      Address.fromString(params.receiver).toScVal(),
      nativeToScVal(stroops, { type: "i128" }),
    ],
    smartAccountId: params.smartAccountId,
  });
  return hash;
};

export const supplyBlendWithPasskey = async (params: {
  poolId: string;
  usdcReserveContract: string;
  smartAccountId: string;
  amountUsdc: number;
}): Promise<{ hash: string }> => {
  const userAddr = Address.fromString(params.smartAccountId);
  const rawStroops = BigInt(Math.round(params.amountUsdc * 10_000_000));
  const supplyRequest = xdr.ScVal.scvMap([
    new xdr.ScMapEntry({
      key: xdr.ScVal.scvSymbol("address"),
      val: Address.fromString(params.usdcReserveContract).toScVal(),
    }),
    new xdr.ScMapEntry({
      key: xdr.ScVal.scvSymbol("amount"),
      val: nativeToScVal(rawStroops, { type: "i128" }),
    }),
    new xdr.ScMapEntry({
      key: xdr.ScVal.scvSymbol("request_type"),
      val: nativeToScVal(0, { type: "u32" }),
    }),
  ]);

  return invokeEscrowContractWithPasskey({
    contractId: params.poolId,
    method: "submit",
    args: [
      userAddr.toScVal(),
      userAddr.toScVal(),
      userAddr.toScVal(),
      xdr.ScVal.scvVec([supplyRequest]),
    ],
    smartAccountId: params.smartAccountId,
  });
};

export const withdrawBlendWithPasskey = async (params: {
  poolId: string;
  usdcReserveContract: string;
  smartAccountId: string;
  amountUsdc: number;
}): Promise<{ hash: string }> => {
  const userAddr = Address.fromString(params.smartAccountId);
  const rawStroops = BigInt(Math.round(params.amountUsdc * 10_000_000));
  const withdrawRequest = xdr.ScVal.scvMap([
    new xdr.ScMapEntry({
      key: xdr.ScVal.scvSymbol("address"),
      val: Address.fromString(params.usdcReserveContract).toScVal(),
    }),
    new xdr.ScMapEntry({
      key: xdr.ScVal.scvSymbol("amount"),
      val: nativeToScVal(rawStroops, { type: "i128" }),
    }),
    new xdr.ScMapEntry({
      key: xdr.ScVal.scvSymbol("request_type"),
      val: nativeToScVal(1, { type: "u32" }),
    }),
  ]);

  return invokeEscrowContractWithPasskey({
    contractId: params.poolId,
    method: "submit",
    args: [
      userAddr.toScVal(),
      userAddr.toScVal(),
      userAddr.toScVal(),
      xdr.ScVal.scvVec([withdrawRequest]),
    ],
    smartAccountId: params.smartAccountId,
  });
};
