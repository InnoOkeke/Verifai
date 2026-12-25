"use client";

import React, { createContext, useContext, useState } from "react";
import {
  TrustlessWorkConfig,
  development,
  mainNet,
  type baseURL,
} from "@trustless-work/escrow";
import type { SingleReleaseEscrow } from "@trustless-work/escrow/types";

interface EscrowContextValue {
  contractId: string | null;
  escrow: SingleReleaseEscrow | null;
  setEscrowState: (contractId: string | null, escrow: SingleReleaseEscrow | null) => void;
}

const EscrowContext = createContext<EscrowContextValue | undefined>(undefined);

export const useEscrowStore = (): EscrowContextValue => {
  const ctx = useContext(EscrowContext);
  if (!ctx) {
    throw new Error("useEscrowStore must be used inside TrustlessWorkProvider");
  }
  return ctx;
};

interface TrustlessWorkProviderProps {
  children: React.ReactNode;
}

export const TrustlessWorkProvider = ({
  children,
}: TrustlessWorkProviderProps): React.JSX.Element => {
  const [contractId, setContractId] = useState<string | null>(null);
  const [escrow, setEscrow] = useState<SingleReleaseEscrow | null>(null);

  const network = process.env.NEXT_PUBLIC_STELLAR_NETWORK;
  const resolvedBaseUrl: baseURL = network === "mainnet" ? mainNet : development;
  const apiKey: string =
    process.env.NEXT_PUBLIC_API_KEY ??
    process.env.NEXT_PUBLIC_TRUSTLESS_WORK_API_KEY ??
    "";

  const setEscrowState = (
    nextContractId: string | null,
    nextEscrow: SingleReleaseEscrow | null
  ): void => {
    setContractId(nextContractId);
    setEscrow(nextEscrow);
  };

  return (
    <TrustlessWorkConfig baseURL={resolvedBaseUrl} apiKey={apiKey}>
      <EscrowContext.Provider value={{ contractId, escrow, setEscrowState }}>
        {children}
      </EscrowContext.Provider>
    </TrustlessWorkConfig>
  );
};
