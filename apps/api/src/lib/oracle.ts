import {
  Account,
  Contract,
  Networks,
  TransactionBuilder,
  rpc,
  scValToNative,
  xdr,
} from "@stellar/stellar-sdk";
import { config } from "../config.js";

// Canonical Reflector SEP-40 Oracle contracts on Stellar Testnet
const REFLECTOR_FX_TESTNET =
  process.env.REFLECTOR_FX_ORACLE_CONTRACT ||
  "CCSSOHTBL3LEWUCBBEB5NJFC2OKFRC74OWEIJIZLRJBGAAU4VMU5NV4W";
const REFLECTOR_CRYPTO_TESTNET =
  process.env.REFLECTOR_CRYPTO_ORACLE_CONTRACT ||
  "CCYOZJCOPG34LLQQ7N24YXBM7LL62R7ONMZ3G6WZAAYPB5OYKOMJRN63";

// Deterministic dummy source account (simulation only, never signed or submitted)
const SIM_SOURCE = "GAAZI4TCR3TY5OJHCTJC2A4QSY6CJWJH5IAJTGKIN2ER7LBNVKOCCWN7";

export interface OraclePricePoint {
  symbol: string;
  usdPrice: number;
  timestamp: number;
  oracleContract: string;
}

export interface OracleSnapshot {
  provider: "Reflector SEP-40 (Soroban)";
  network: string;
  fetchedAt: string;
  rates: Record<string, OraclePricePoint>;
}

let cachedSnapshot: { data: OracleSnapshot; expiresAt: number } | null = null;

async function simulateReflectorLastPrice(
  server: rpc.Server,
  networkPassphrase: string,
  contractId: string,
  symbol: string,
  decimals: number
): Promise<OraclePricePoint | null> {
  try {
    const contract = new Contract(contractId);
    const assetScVal = xdr.ScVal.scvVec([
      xdr.ScVal.scvSymbol("Other"),
      xdr.ScVal.scvSymbol(symbol),
    ]);

    const tx = new TransactionBuilder(new Account(SIM_SOURCE, "0"), {
      fee: "100",
      networkPassphrase,
    })
      .addOperation(contract.call("lastprice", assetScVal))
      .setTimeout(30)
      .build();

    const sim = await server.simulateTransaction(tx);
    if (!rpc.Api.isSimulationSuccess(sim) || !sim.result?.retval) {
      return null;
    }

    const native = scValToNative(sim.result.retval) as {
      price?: bigint | number;
      timestamp?: bigint | number;
    } | null;

    if (!native || native.price === undefined) {
      return null;
    }

    const scale = 10 ** decimals;
    const usdPrice = Number(native.price) / scale;
    if (!Number.isFinite(usdPrice) || usdPrice <= 0) {
      return null;
    }

    return {
      symbol,
      usdPrice: Number(usdPrice.toFixed(6)),
      timestamp: Number(native.timestamp ?? Math.floor(Date.now() / 1000)),
      oracleContract: contractId,
    };
  } catch {
    return null;
  }
}

export async function getReflectorOracleRates(): Promise<OracleSnapshot> {
  if (cachedSnapshot && Date.now() < cachedSnapshot.expiresAt) {
    return cachedSnapshot.data;
  }

  const rpcUrl =
    process.env.STELLAR_RPC_URL ||
    (config.STELLAR_NETWORK === "mainnet"
      ? "https://mainnet.sorobanrpc.com"
      : "https://soroban-testnet.stellar.org");
  const networkPassphrase =
    config.STELLAR_NETWORK === "mainnet" ? Networks.PUBLIC : Networks.TESTNET;
  const server = new rpc.Server(rpcUrl);

  // Reflector SEP-40 uses 14 decimals across FX & Crypto oracles
  const DECIMALS = 14;

  const [eur, gbp, cad, brl, xlm, usdc] = await Promise.all([
    simulateReflectorLastPrice(server, networkPassphrase, REFLECTOR_FX_TESTNET, "EUR", DECIMALS),
    simulateReflectorLastPrice(server, networkPassphrase, REFLECTOR_FX_TESTNET, "GBP", DECIMALS),
    simulateReflectorLastPrice(server, networkPassphrase, REFLECTOR_FX_TESTNET, "CAD", DECIMALS),
    simulateReflectorLastPrice(server, networkPassphrase, REFLECTOR_FX_TESTNET, "BRL", DECIMALS),
    simulateReflectorLastPrice(server, networkPassphrase, REFLECTOR_CRYPTO_TESTNET, "XLM", DECIMALS),
    simulateReflectorLastPrice(server, networkPassphrase, REFLECTOR_CRYPTO_TESTNET, "USDC", DECIMALS),
  ]);

  const nowSec = Math.floor(Date.now() / 1000);
  const rates: Record<string, OraclePricePoint> = {
    USD: {
      symbol: "USD",
      usdPrice: 1,
      timestamp: nowSec,
      oracleContract: REFLECTOR_FX_TESTNET,
    },
    PYUSD: {
      symbol: "PYUSD",
      usdPrice: 1,
      timestamp: nowSec,
      oracleContract: REFLECTOR_CRYPTO_TESTNET,
    },
  };

  if (usdc) {
    rates.USDC = usdc;
  } else {
    rates.USDC = {
      symbol: "USDC",
      usdPrice: 1,
      timestamp: nowSec,
      oracleContract: REFLECTOR_CRYPTO_TESTNET,
    };
  }
  if (eur) {
    rates.EUR = eur;
    rates.EURC = { ...eur, symbol: "EURC" };
  }
  if (gbp) rates.GBP = gbp;
  if (cad) rates.CAD = cad;
  if (brl) rates.BRL = brl;
  if (xlm) rates.XLM = xlm;

  const snapshot: OracleSnapshot = {
    provider: "Reflector SEP-40 (Soroban)",
    network: config.STELLAR_NETWORK,
    fetchedAt: new Date().toISOString(),
    rates,
  };

  cachedSnapshot = {
    data: snapshot,
    expiresAt: Date.now() + 60_000,
  };

  return snapshot;
}

export function convertAmountWithOracle(
  amount: number,
  fromCurrency: string,
  toCurrency: string,
  snapshot: OracleSnapshot
): { convertedAmount: number; fxRateUsed: number } {
  const from = fromCurrency.toUpperCase();
  const to = toCurrency.toUpperCase();
  if (from === to) {
    return { convertedAmount: Math.round(amount * 100) / 100, fxRateUsed: 1 };
  }
  const fromRate = snapshot.rates[from]?.usdPrice;
  const toRate = snapshot.rates[to]?.usdPrice;
  if (!fromRate || !toRate) {
    return { convertedAmount: Math.round(amount * 100) / 100, fxRateUsed: 1 };
  }
  const fxRateUsed = Number((fromRate / toRate).toFixed(6));
  const convertedAmount = Math.round(amount * fxRateUsed * 100) / 100;
  return { convertedAmount, fxRateUsed };
}
