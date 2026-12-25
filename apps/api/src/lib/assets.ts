import { config } from "../config.js";

export type SupportedSettlementAsset = "USDC" | "EURC" | "PYUSD";

export interface SettlementAssetMeta {
  symbol: SupportedSettlementAsset;
  name: string;
  fiatPeg: "USD" | "EUR";
  issuer: string;
  sacAddress?: string;
}

export const SETTLEMENT_ASSETS: Record<SupportedSettlementAsset, SettlementAssetMeta> = {
  USDC: {
    symbol: "USDC",
    name: "USD Coin (Circle)",
    fiatPeg: "USD",
    issuer: config.STELLAR_USDC_ISSUER,
    sacAddress: config.STELLAR_USDC_SAC,
  },
  EURC: {
    symbol: "EURC",
    name: "Euro Coin (Circle)",
    fiatPeg: "EUR",
    issuer:
      process.env.STELLAR_EURC_ISSUER ||
      "GB3Q6QDZYTHWT7E5PVS3W7FUT5GVAFC5KSZFFLPU25GO7VTC3NM2ZTVO",
  },
  PYUSD: {
    symbol: "PYUSD",
    name: "PayPal USD",
    fiatPeg: "USD",
    issuer:
      process.env.STELLAR_PYUSD_ISSUER ||
      "GBT2KJDKUZYZTQPCSR57VZT5NJHI4H7FOB5LT5FPRWSR7I5B4FS3UU7G",
    sacAddress:
      process.env.STELLAR_PYUSD_SAC ||
      "CACZL3MGXXP3O6ROMB4Q36ROFULRWD6QARPE3AKWPSWMYZVF2474CBXP",
  },
};

export const SUPPORTED_SETTLEMENT_ASSETS = ["USDC", "EURC", "PYUSD"] as const;

export function getSettlementAsset(symbol?: string): SettlementAssetMeta {
  if (symbol === "EURC") return SETTLEMENT_ASSETS.EURC;
  if (symbol === "PYUSD") return SETTLEMENT_ASSETS.PYUSD;
  return SETTLEMENT_ASSETS.USDC;
}
