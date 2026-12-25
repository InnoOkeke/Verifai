import { StellarWalletsKit } from "@creit.tech/stellar-wallets-kit";
import { Networks } from "@creit.tech/stellar-wallets-kit/types";
import { VarialModule, VARIAL_ID } from "@creit.tech/stellar-wallets-kit/modules/varial";
import { MetaMaskModule } from "@creit.tech/stellar-wallets-kit/modules/metamask";
import { AlbedoModule } from "@creit.tech/stellar-wallets-kit/modules/albedo";
import { xBullModule } from "@creit.tech/stellar-wallets-kit/modules/xbull";
import {
  Asset,
  Horizon,
  Memo,
  Networks as SdkNetworks,
  Operation,
  TransactionBuilder,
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
