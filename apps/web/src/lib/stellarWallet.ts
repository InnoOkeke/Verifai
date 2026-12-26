import { StellarWalletsKit } from "@creit.tech/stellar-wallets-kit";
import { Networks } from "@creit.tech/stellar-wallets-kit/types";
import { VarialModule, VARIAL_ID } from "@creit.tech/stellar-wallets-kit/modules/varial";
import { MetaMaskModule } from "@creit.tech/stellar-wallets-kit/modules/metamask";
import { AlbedoModule } from "@creit.tech/stellar-wallets-kit/modules/albedo";
import { xBullModule } from "@creit.tech/stellar-wallets-kit/modules/xbull";
import {
  Address,
  Asset,
  Contract,
  Horizon,
  Memo,
  Networks as SdkNetworks,
  Operation,
  TransactionBuilder,
  nativeToScVal,
  rpc,
} from "@stellar/stellar-sdk";

interface SignEscrowTransactionParams {
  unsignedTransaction: string;
  address: string;
}

interface PayX402UsdcParams {
  senderAddress: string;
  receiver: string;
  amountUsdc: string;
  assetIssuer: string;
  memo: string;
}

let isKitInitialized = false;

const getNetworkConfig = (): {
  network: Networks;
  horizonUrl: string;
  networkPassphrase: string;
} => {
  const isMainnet = process.env.NEXT_PUBLIC_STELLAR_NETWORK === "mainnet";
  const network: Networks = isMainnet ? Networks.PUBLIC : Networks.TESTNET;
  const horizonUrl =
    process.env.NEXT_PUBLIC_STELLAR_HORIZON_URL ??
    (isMainnet
      ? "https://horizon.stellar.org"
      : "https://horizon-testnet.stellar.org");
  const networkPassphrase = isMainnet ? SdkNetworks.PUBLIC : SdkNetworks.TESTNET;

  return { network, horizonUrl, networkPassphrase };
};

export const ensureWalletKitInitialized = (): void => {
  if (typeof window === "undefined" || isKitInitialized) {
    return;
  }

  const { network } = getNetworkConfig();
  StellarWalletsKit.init({
    network,
    selectedWalletId: VARIAL_ID,
    modules: [
      new VarialModule(),
      new MetaMaskModule(),
      new AlbedoModule(),
      new xBullModule(),
    ],
  });
  isKitInitialized = true;
};

export const connectStellarWallet = async (): Promise<string> => {
  ensureWalletKitInitialized();
  const { address } = await StellarWalletsKit.authModal();
  if (!address) {
    throw new Error("No Stellar wallet address returned");
  }
  return address;
};

export const signEscrowTransaction = async ({
  unsignedTransaction,
  address,
}: SignEscrowTransactionParams): Promise<string> => {
  ensureWalletKitInitialized();
  const { networkPassphrase } = getNetworkConfig();
  const { signedTxXdr } = await StellarWalletsKit.signTransaction(
    unsignedTransaction,
    {
      networkPassphrase,
      address,
    }
  );
  return signedTxXdr;
};

export const signAndSubmitSorobanXdr = async ({
  unsignedTransaction,
  address,
}: SignEscrowTransactionParams): Promise<string> => {
  ensureWalletKitInitialized();
  const isMainnet = process.env.NEXT_PUBLIC_STELLAR_NETWORK === "mainnet";
  const rpcUrl =
    process.env.NEXT_PUBLIC_STELLAR_RPC_URL ??
    (isMainnet ? "https://mainnet.sorobanrpc.com" : "https://soroban-testnet.stellar.org");
  const { networkPassphrase } = getNetworkConfig();

  const { signedTxXdr } = await StellarWalletsKit.signTransaction(
    unsignedTransaction,
    {
      networkPassphrase,
      address,
    }
  );

  const sorobanServer = new rpc.Server(rpcUrl);
  const tx = TransactionBuilder.fromXDR(signedTxXdr, networkPassphrase);
  const response = await sorobanServer.sendTransaction(tx);
  if (response.status === "ERROR") {
    throw new Error("Soroban transaction rejected by network");
  }
  return response.hash;
};

export const payX402Usdc = async ({
  senderAddress,
  receiver,
  amountUsdc,
  assetIssuer,
  memo,
}: PayX402UsdcParams): Promise<string> => {
  ensureWalletKitInitialized();
  const { horizonUrl, networkPassphrase } = getNetworkConfig();
  const server = new Horizon.Server(horizonUrl);
  const account = await server.loadAccount(senderAddress);
  const usdc = new Asset("USDC", assetIssuer);

  const transaction = new TransactionBuilder(account, {
    fee: "1000",
    networkPassphrase,
  })
    .addOperation(
      Operation.payment({
        destination: receiver,
        asset: usdc,
        amount: amountUsdc,
      })
    )
    .addMemo(Memo.text(memo))
    .setTimeout(60)
    .build();

  const { signedTxXdr } = await StellarWalletsKit.signTransaction(
    transaction.toXDR(),
    {
      networkPassphrase,
      address: senderAddress,
    }
  );

  const signedTx = TransactionBuilder.fromXDR(signedTxXdr, networkPassphrase);
  const submission = await server.submitTransaction(signedTx);
  return submission.hash;
};

export interface DepositAssetParams {
  assetSymbol: "USDC" | "EURC" | "PYUSD";
  assetIssuer: string;
  sacAddress?: string;
  destinationSmartAccount: string;
  amount: number;
}

const pollSorobanRpcRaw = async (rpcUrl: string, txHash: string): Promise<void> => {
  for (let attempt = 0; attempt < 25; attempt += 1) {
    const res = await fetch(rpcUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "getTransaction",
        params: { hash: txHash },
      }),
    });
    if (res.ok) {
      const json = (await res.json().catch(() => ({}))) as {
        result?: { status?: string };
      };
      if (json.result?.status === "SUCCESS") return;
      if (json.result?.status === "FAILED") {
        throw new Error(`Deposit transaction failed on-chain (${txHash.slice(0, 10)}...)`);
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 1500));
  }
  throw new Error(`Timed out waiting for Soroban confirmation (${txHash.slice(0, 10)}...)`);
};

export const depositAssetFromStellarWallet = async ({
  assetSymbol,
  assetIssuer,
  sacAddress,
  destinationSmartAccount,
  amount,
}: DepositAssetParams): Promise<{ hash: string; sender: string }> => {
  const sender = await connectStellarWallet();
  const isMainnet = process.env.NEXT_PUBLIC_STELLAR_NETWORK === "mainnet";
  const rpcUrl =
    process.env.NEXT_PUBLIC_STELLAR_RPC_URL ??
    (isMainnet ? "https://mainnet.sorobanrpc.com" : "https://soroban-testnet.stellar.org");
  const { networkPassphrase } = getNetworkConfig();

  const sorobanServer = new rpc.Server(rpcUrl);
  const sourceAccount = await sorobanServer.getAccount(sender);
  const resolvedSac =
    sacAddress || new Asset(assetSymbol, assetIssuer).contractId(networkPassphrase);
  const token = new Contract(resolvedSac);
  const stroops = BigInt(Math.round(amount * 10_000_000));

  const tx = new TransactionBuilder(sourceAccount, {
    fee: "100000",
    networkPassphrase,
  })
    .addOperation(
      token.call(
        "transfer",
        Address.fromString(sender).toScVal(),
        Address.fromString(destinationSmartAccount).toScVal(),
        nativeToScVal(stroops, { type: "i128" })
      )
    )
    .setTimeout(120)
    .build();

  const prepared = await sorobanServer.prepareTransaction(tx);
  const { signedTxXdr } = await StellarWalletsKit.signTransaction(prepared.toXDR(), {
    networkPassphrase,
    address: sender,
  });

  const signedTx = TransactionBuilder.fromXDR(signedTxXdr, networkPassphrase);
  const sendRes = await sorobanServer.sendTransaction(signedTx);
  if (sendRes.status === "ERROR") {
    throw new Error(
      `Stellar wallet transfer of ${amount} ${assetSymbol} was rejected. Check your wallet ${assetSymbol} balance and trustline.`
    );
  }

  await pollSorobanRpcRaw(rpcUrl, sendRes.hash);
  return { hash: sendRes.hash, sender };
};
