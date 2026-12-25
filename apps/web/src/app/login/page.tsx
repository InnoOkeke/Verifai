"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import clsx from "clsx";
import { Fingerprint, Mail, Wallet } from "lucide-react";
import { VerifaiLogo } from "@/components/VerifaiLogo";
import { apiFetch, type User } from "@/lib/api";
import { connectStellarWallet } from "@/lib/stellarWallet";
import {
  connectPasskeySmartAccount,
  createPasskeySmartAccount,
} from "@/lib/smartAccount";

type AuthMode = "signin" | "register";
type DefaultRole = "worker" | "business";

const LoginPage = (): React.JSX.Element => {
  const router = useRouter();
  const [mode, setMode] = useState<AuthMode>("signin");
  const [name, setName] = useState<string>("");
  const [email, setEmail] = useState<string>("");
  const [defaultRole, setDefaultRole] = useState<DefaultRole>("worker");
  const [stellarAddress, setStellarAddress] = useState<string>("");
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(false);

  const handleConnectWallet = async (): Promise<void> => {
    setError(null);
    try {
      const address = await connectStellarWallet();
      setStellarAddress(address);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not connect Stellar wallet");
    }
  };

  const handleOneClickPasskeySignIn = async (): Promise<void> => {
    setError(null);
    setStatusMessage("Waiting for your device Passkey...");
    setLoading(true);
    try {
      const passkey = await connectPasskeySmartAccount();
      setStatusMessage("Verifying Smart Account session...");
      await apiFetch<{ user: User }>("/v1/auth/passkey/login", {
        method: "POST",
        body: JSON.stringify({
          smartAccountId: passkey.contractId,
          credentialId: passkey.credentialId,
          ...(email.trim() ? { email: email.trim() } : {}),
        }),
      });
      router.push("/tasks");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Passkey sign-in failed");
    } finally {
      setLoading(false);
      setStatusMessage(null);
    }
  };

  const handleEmailPasskeyRegister = async (
    e: React.FormEvent<HTMLFormElement>
  ): Promise<void> => {
    e.preventDefault();
    if (!email.trim() || !name.trim()) {
      setError("Name and email are required");
      return;
    }

    setError(null);
    setStatusMessage("Creating Passkey & deploying gasless Stellar Smart Account...");
    setLoading(true);
    try {
      const passkey = await createPasskeySmartAccount(email.trim());
      setStatusMessage("Finalizing Verifai account...");
      await apiFetch<{ user: User }>("/v1/auth/passkey/register", {
        method: "POST",
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          defaultRole,
          smartAccountId: passkey.contractId,
          credentialId: passkey.credentialId,
          ...(stellarAddress.trim() ? { stellarAddress: stellarAddress.trim() } : {}),
        }),
      });
      router.push("/tasks");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Account creation failed");
    } finally {
      setLoading(false);
      setStatusMessage(null);
    }
  };

  const handleSwitchMode = (nextMode: AuthMode): void => {
    setMode(nextMode);
    setError(null);
    setStatusMessage(null);
  };

  return (
    <div className="min-h-screen flex items-center justify-center px-4 py-10 bg-verifai-grid">
      <div className="w-full max-w-md rounded-2xl border border-zinc-800 bg-[#0c111b] p-8">
        <Link href="/" className="inline-block mb-6">
          <VerifaiLogo size="md" showTagline />
        </Link>

        <div className="grid grid-cols-2 rounded-xl border border-zinc-800 bg-[#070a0f] p-1 mb-6 text-xs font-medium">
          <button
            type="button"
            onClick={() => handleSwitchMode("signin")}
            className={clsx("rounded-lg py-2 transition-colors", {
              "bg-emerald-500 text-zinc-950 font-semibold": mode === "signin",
              "text-zinc-400 hover:text-zinc-200": mode !== "signin",
            })}
          >
            Passkey Sign In
          </button>
          <button
            type="button"
            onClick={() => handleSwitchMode("register")}
            className={clsx("rounded-lg py-2 transition-colors", {
              "bg-emerald-500 text-zinc-950 font-semibold": mode === "register",
              "text-zinc-400 hover:text-zinc-200": mode !== "register",
            })}
          >
            Create Account
          </button>
        </div>

        {mode === "signin" ? (
          <div className="space-y-5">
            <div>
              <h1 className="font-display text-2xl font-bold text-zinc-50">
                1-Click Passkey Sign In
              </h1>
              <p className="mt-1.5 text-sm text-zinc-400">
                Sign in instantly with Touch ID, Face ID, or Windows Hello. No passwords required.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                Email (optional, only needed to link a new device)
              </label>
              <div className="relative">
                <Mail className="h-4 w-4 text-zinc-500 absolute left-3.5 top-2.5" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@company.com"
                  className="w-full rounded-lg border border-zinc-800 bg-[#070a0f] pl-10 pr-3.5 py-2 text-sm text-zinc-100 focus:border-emerald-500 focus:outline-none"
                />
              </div>
            </div>

            {statusMessage && (
              <div className="rounded-lg border border-sky-500/30 bg-sky-500/10 px-3.5 py-2.5 text-xs text-sky-300">
                {statusMessage}
              </div>
            )}

            {error && (
              <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-300">
                {error}
              </div>
            )}

            <button
              type="button"
              disabled={loading}
              onClick={() => void handleOneClickPasskeySignIn()}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 py-3 text-sm font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50 transition-colors"
            >
              <Fingerprint className="h-4 w-4" />
              {loading ? "Authenticating..." : "Sign In with Passkey"}
            </button>

            <p className="text-center text-xs text-zinc-400">
              First time on Verifai?{" "}
              <button
                type="button"
                onClick={() => handleSwitchMode("register")}
                className="text-emerald-400 hover:underline font-medium"
              >
                Create an email + passkey account
              </button>
            </p>
          </div>
        ) : (
          <form onSubmit={(e) => void handleEmailPasskeyRegister(e)} className="space-y-4">
            <div>
              <h1 className="font-display text-2xl font-bold text-zinc-50">
                Email + Passkey Account
              </h1>
              <p className="mt-1.5 text-sm text-zinc-400">
                Deploys your gasless Stellar Smart Account on Soroban. No passwords or seed phrases.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">Full Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Alex Rivera"
                className="w-full rounded-lg border border-zinc-800 bg-[#070a0f] px-3.5 py-2 text-sm text-zinc-100 focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">Email Address</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
                className="w-full rounded-lg border border-zinc-800 bg-[#070a0f] px-3.5 py-2 text-sm text-zinc-100 focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">Primary Role</label>
              <select
                value={defaultRole}
                onChange={(e) => setDefaultRole(e.target.value as DefaultRole)}
                className="w-full rounded-lg border border-zinc-800 bg-[#070a0f] px-3.5 py-2 text-sm text-zinc-100 focus:border-emerald-500 focus:outline-none"
              >
                <option value="worker">Worker (Audit with AI Copilot &amp; Earn USDC)</option>
                <option value="business">Business (Post Tasks &amp; Lock Escrow)</option>
              </select>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-medium text-zinc-300">
                  External Stellar Wallet (optional for Businesses)
                </label>
                <button
                  type="button"
                  onClick={() => void handleConnectWallet()}
                  className="inline-flex items-center gap-1 text-xs text-sky-400 hover:underline"
                >
                  <Wallet className="h-3 w-3" /> Varial / MetaMask
                </button>
              </div>
              <input
                type="text"
                value={stellarAddress}
                onChange={(e) => setStellarAddress(e.target.value)}
                placeholder="G... (optional)"
                className="w-full rounded-lg border border-zinc-800 bg-[#070a0f] px-3.5 py-2 text-xs font-mono text-zinc-100 focus:border-emerald-500 focus:outline-none"
              />
            </div>

            {statusMessage && (
              <div className="rounded-lg border border-sky-500/30 bg-sky-500/10 px-3.5 py-2.5 text-xs text-sky-300">
                {statusMessage}
              </div>
            )}

            {error && (
              <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-300">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 py-3 text-sm font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50 transition-colors"
            >
              <Fingerprint className="h-4 w-4" />
              {loading ? "Deploying Smart Account..." : "Continue with Email & Passkey"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};

export default LoginPage;
