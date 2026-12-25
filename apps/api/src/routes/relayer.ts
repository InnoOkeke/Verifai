import type { FastifyInstance } from "fastify";
import {
  FeeBumpTransaction,
  Keypair,
  Networks,
  Operation,
  Transaction,
  TransactionBuilder,
  rpc as StellarRpc,
  xdr,
} from "@stellar/stellar-sdk";
import { z } from "zod";
import { config } from "../config.js";

const funcAuthPayloadSchema = z.object({
  func: z.string().min(1),
  auth: z.array(z.string()).max(32),
});

const xdrPayloadSchema = z.object({
  xdr: z.string().min(1),
});

const relayerBodySchema = z.union([funcAuthPayloadSchema, xdrPayloadSchema]);

const getSorobanRpcUrl = (): string => {
  return config.STELLAR_NETWORK === "mainnet"
    ? "https://mainnet.sorobanrpc.com"
    : "https://soroban-testnet.stellar.org";
};

const getNetworkPassphrase = (): string => {
  return config.STELLAR_NETWORK === "mainnet" ? Networks.PUBLIC : Networks.TESTNET;
};

let submissionChain: Promise<unknown> = Promise.resolve();

const enqueueRelayerJob = <T>(job: () => Promise<T>): Promise<T> => {
  const next = submissionChain.then(job, job);
  submissionChain = next.catch(() => undefined);
  return next;
};

const ensureTestnetSponsorFunded = async (
  rpcServer: StellarRpc.Server,
  publicKey: string
) => {
  try {
    return await rpcServer.getAccount(publicKey);
  } catch (err) {
    if (config.STELLAR_NETWORK !== "testnet") {
      throw err;
    }
    const fbRes = await fetch(
      `https://friendbot.stellar.org?addr=${encodeURIComponent(publicKey)}`
    );
    if (!fbRes.ok) {
      throw new Error(`Unable to fund Testnet relayer sponsor account (${fbRes.status})`);
    }
    return await rpcServer.getAccount(publicKey);
  }
};

export async function relayerRoutes(app: FastifyInstance): Promise<void> {
  app.post(
    "/v1/relayer",
    {
      config: {
        rateLimit: {
          max: 30,
          timeWindow: "1 minute",
        },
      },
    },
    async (request, reply) => {
      if (!config.RELAYER_SECRET_KEY) {
        return reply.code(503).send({
          success: false,
          error: "Fee-sponsoring relayer is not configured on this server",
        });
      }

      const parsed = relayerBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          success: false,
          code: "INVALID_PARAMS",
          error: "Expected { func, auth } or { xdr } payload",
        });
      }

      const sponsorKeypair = Keypair.fromSecret(config.RELAYER_SECRET_KEY);
      const rpcServer = new StellarRpc.Server(getSorobanRpcUrl());
      const networkPassphrase = getNetworkPassphrase();

      try {
        const result = await enqueueRelayerJob(async () => {
          if ("func" in parsed.data) {
            let hostFunc: xdr.HostFunction;
            let authEntries: xdr.SorobanAuthorizationEntry[];
            try {
              hostFunc = xdr.HostFunction.fromXDR(parsed.data.func, "base64");
              authEntries = parsed.data.auth.map((entry) =>
                xdr.SorobanAuthorizationEntry.fromXDR(entry, "base64")
              );
            } catch {
              return {
                statusCode: 400,
                body: {
                  success: false,
                  code: "INVALID_XDR",
                  error: "Invalid base64 HostFunction or SorobanAuthorizationEntry XDR",
                },
              };
            }

            const sourceAccount = await ensureTestnetSponsorFunded(
              rpcServer,
              sponsorKeypair.publicKey()
            );

            const builtTx = new TransactionBuilder(sourceAccount, {
              fee: "100000",
              networkPassphrase,
            })
              .addOperation(
                Operation.invokeHostFunction({
                  func: hostFunc,
                  auth: authEntries,
                })
              )
              .setTimeout(60)
              .build();

            const preparedTx = await rpcServer.prepareTransaction(builtTx);
            preparedTx.sign(sponsorKeypair);

            const sendRes = await rpcServer.sendTransaction(preparedTx);
            if (sendRes.status === "ERROR") {
              return {
                statusCode: 400,
                body: {
                  success: false,
                  code: "ONCHAIN_FAILED",
                  error: "Soroban relayer transaction rejected by RPC",
                  details: {
                    errorResultXdr: sendRes.errorResult?.toXDR("base64"),
                  },
                },
              };
            }

            return {
              statusCode: 200,
              body: {
                success: true,
                hash: sendRes.hash,
                status: sendRes.status,
              },
            };
          }

          let innerTx: Transaction | FeeBumpTransaction;
          try {
            innerTx = TransactionBuilder.fromXDR(parsed.data.xdr, networkPassphrase);
          } catch {
            return {
              statusCode: 400,
              body: {
                success: false,
                code: "INVALID_XDR",
                error: "Invalid transaction envelope XDR",
              },
            };
          }

          const txToSubmit =
            innerTx instanceof FeeBumpTransaction
              ? innerTx
              : (() => {
                  const bumped = TransactionBuilder.buildFeeBumpTransaction(
                    sponsorKeypair,
                    "2000000",
                    innerTx,
                    networkPassphrase
                  );
                  bumped.sign(sponsorKeypair);
                  return bumped;
                })();

          const sendRes = await rpcServer.sendTransaction(txToSubmit);
          if (sendRes.status === "ERROR") {
            return {
              statusCode: 400,
              body: {
                success: false,
                code: "ONCHAIN_FAILED",
                error: "Fee-bump transaction rejected by Soroban RPC",
                details: {
                  errorResultXdr: sendRes.errorResult?.toXDR("base64"),
                },
              },
            };
          }

          return {
            statusCode: 200,
            body: {
              success: true,
              hash: sendRes.hash,
              status: sendRes.status,
            },
          };
        });

        return reply.code(result.statusCode).send(result.body);
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Relayer submission failed";
        app.log.error({ err }, "Soroban relayer submission error");
        return reply.code(500).send({
          success: false,
          code: "SIMULATION_FAILED",
          error: message,
        });
      }
    }
  );
}
