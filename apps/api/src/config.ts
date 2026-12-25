import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  PORT: z.coerce.number().int().positive().default(4200),
  HOST: z.string().min(1).default("0.0.0.0"),
  DATABASE_URL: z.string().url("DATABASE_URL must be a valid PostgreSQL URL"),
  AUTH_SECRET: z.string().min(32, "AUTH_SECRET must be at least 32 characters"),
  CORS_ORIGIN: z.string().min(1, "CORS_ORIGIN is required"),
  COOKIE_DOMAIN: z.string().optional().default(""),
  TRUST_PROXY: z
    .string()
    .optional()
    .default("false")
    .transform((v) => v === "true"),

  STELLAR_NETWORK: z.enum(["testnet", "mainnet"]).default("testnet"),
  STELLAR_HORIZON_URL: z.string().url(),
  STELLAR_USDC_ISSUER: z.string().min(56).max(56),
  STELLAR_USDC_SAC: z.string().min(56).max(56),

  TRUSTLESS_WORK_API_URL: z.string().url(),
  TRUSTLESS_WORK_API_KEY: z.string().min(1),
  VERIFAI_PLATFORM_ADDRESS: z.string().min(56).max(56),
  VERIFAI_DISPUTE_RESOLVER_ADDRESS: z.string().min(56).max(56),
  VERIFAI_PLATFORM_FEE_PERCENT: z.coerce.number().min(0).max(20).default(2.5),

  X402_RECEIVER_ADDRESS: z.string().min(56).max(56),
  X402_PRICE_USDC: z.coerce.number().positive().default(0.1),

  RELAYER_SECRET_KEY: z
    .string()
    .optional()
    .default("")
    .refine(
      (v) => v === "" || /^S[A-Z2-7]{55}$/.test(v),
      "RELAYER_SECRET_KEY must be a valid Stellar secret key (S...)"
    ),

  BLOB_READ_WRITE_TOKEN: z.string().optional().default(""),
  VAULT_ENCRYPTION_KEY: z
    .string()
    .optional()
    .default("")
    .refine(
      (v) => v === "" || /^[0-9a-fA-F]{64}$/.test(v),
      "VAULT_ENCRYPTION_KEY must be a 64-char hex string (256-bit key)"
    ),

  LLM_BASE_URL: z.string().url(),
  LLM_API_KEY: z.string().min(1),
  LLM_MODEL: z.string().min(1),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error("Invalid environment configuration:", parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const config = parsed.data;
