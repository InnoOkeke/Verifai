import crypto from "node:crypto";
import { del, get, put } from "@vercel/blob";
import * as XLSX from "xlsx";
import { extractText } from "unpdf";
import { and, eq, isNull } from "drizzle-orm";
import { config } from "../config.js";
import { db } from "../db/index.js";
import { reconciliationTasks, taskDocuments } from "../db/schema.js";

const getVaultKey = (): Buffer => {
  if (config.VAULT_ENCRYPTION_KEY && /^[0-9a-fA-F]{64}$/.test(config.VAULT_ENCRYPTION_KEY)) {
    return Buffer.from(config.VAULT_ENCRYPTION_KEY, "hex");
  }
  return crypto.createHash("sha256").update(config.AUTH_SECRET).digest();
};

export interface TaskDocumentPublic {
  id: string;
  role: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  sha256Hash: string;
  purgedAt: string | null;
  createdAt: string;
}

export const isVaultConfigured = (): boolean => {
  return Boolean(config.BLOB_READ_WRITE_TOKEN && config.BLOB_READ_WRITE_TOKEN.trim().length > 0);
};

export const encryptBuffer = (
  plaintext: Buffer
): { ciphertext: Buffer; ivHex: string; tagHex: string; sha256Hash: string } => {
  const key = getVaultKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  const sha256Hash = crypto.createHash("sha256").update(plaintext).digest("hex");

  return {
    ciphertext,
    ivHex: iv.toString("hex"),
    tagHex: tag.toString("hex"),
    sha256Hash,
  };
};

export const decryptBuffer = (
  ciphertext: Buffer,
  ivHex: string,
  tagHex: string
): Buffer => {
  const key = getVaultKey();
  const iv = Buffer.from(ivHex, "hex");
  const tag = Buffer.from(tagHex, "hex");
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
};

export const extractTextFromUploadedFile = async (
  filename: string,
  mimeType: string,
  data: Buffer
): Promise<string> => {
  const lower = filename.toLowerCase();

  if (
    lower.endsWith(".xlsx") ||
    lower.endsWith(".xls") ||
    mimeType.includes("spreadsheetml") ||
    mimeType.includes("ms-excel")
  ) {
    const workbook = XLSX.read(data, { type: "buffer" });
    const firstSheetName = workbook.SheetNames[0];
    if (!firstSheetName) {
      throw new Error(`Excel workbook "${filename}" contains no sheets`);
    }
    const sheet = workbook.Sheets[firstSheetName];
    const csv = XLSX.utils.sheet_to_csv(sheet).trim();
    if (!csv) {
      throw new Error(`Excel sheet "${firstSheetName}" in "${filename}" is empty`);
    }
    return csv;
  }

  if (lower.endsWith(".pdf") || mimeType === "application/pdf") {
    const extracted = await extractText(new Uint8Array(data), { mergePages: true });
    const text = (Array.isArray(extracted.text) ? extracted.text.join("\n") : extracted.text).trim();
    if (!text) {
      return `PDF Document: ${filename} (${data.byteLength} bytes, scanned image PDF stored in encrypted vault)`;
    }
    return text;
  }

  if (
    lower.endsWith(".png") ||
    lower.endsWith(".jpg") ||
    lower.endsWith(".jpeg") ||
    lower.endsWith(".webp") ||
    mimeType.startsWith("image/")
  ) {
    return `Scanned Document: ${filename} (${mimeType}, ${data.byteLength} bytes, stored in encrypted vault)`;
  }

  return data.toString("utf8");
};

export const storeEncryptedDocument = async (params: {
  taskId: string;
  role: "primary" | "reference" | "attachment";
  filename: string;
  mimeType: string;
  data: Buffer;
}): Promise<TaskDocumentPublic> => {
  const { ciphertext, ivHex, tagHex, sha256Hash } = encryptBuffer(params.data);
  const docId = crypto.randomUUID();
  let blobPathname: string | null = null;

  if (isVaultConfigured()) {
    const pathname = `vault/${params.taskId}/${docId}.enc`;
    const uploaded = await put(pathname, ciphertext, {
      access: "private",
      addRandomSuffix: false,
      contentType: "application/octet-stream",
      token: config.BLOB_READ_WRITE_TOKEN,
    });
    blobPathname = uploaded.pathname;
  }

  const [saved] = await db
    .insert(taskDocuments)
    .values({
      id: docId,
      taskId: params.taskId,
      role: params.role,
      filename: params.filename,
      mimeType: params.mimeType,
      sizeBytes: params.data.byteLength,
      sha256Hash,
      blobPathname,
      encryptionIv: blobPathname ? ivHex : null,
      encryptionTag: blobPathname ? tagHex : null,
    })
    .returning();

  return {
    id: saved.id,
    role: saved.role,
    filename: saved.filename,
    mimeType: saved.mimeType,
    sizeBytes: saved.sizeBytes,
    sha256Hash: saved.sha256Hash,
    purgedAt: saved.purgedAt ? saved.purgedAt.toISOString() : null,
    createdAt: saved.createdAt.toISOString(),
  };
};

export const retrieveDecryptedDocument = async (
  taskId: string,
  docId: string
): Promise<
  | { status: "ok"; buffer: Buffer; filename: string; mimeType: string }
  | { status: "not_found" }
  | { status: "purged"; purgedAt: string; sha256Hash: string }
> => {
  const [doc] = await db
    .select()
    .from(taskDocuments)
    .where(and(eq(taskDocuments.id, docId), eq(taskDocuments.taskId, taskId)))
    .limit(1);

  if (!doc) {
    return { status: "not_found" };
  }
  if (doc.purgedAt || !doc.blobPathname || !doc.encryptionIv || !doc.encryptionTag) {
    return {
      status: "purged",
      purgedAt: (doc.purgedAt ?? new Date()).toISOString(),
      sha256Hash: doc.sha256Hash,
    };
  }
  if (!isVaultConfigured()) {
    return { status: "not_found" };
  }

  const blobRes = await get(doc.blobPathname, {
    access: "private",
    token: config.BLOB_READ_WRITE_TOKEN,
    useCache: false,
  });

  if (!blobRes || blobRes.statusCode !== 200 || !blobRes.stream) {
    return { status: "not_found" };
  }

  const reader = blobRes.stream.getReader();
  const chunks: Uint8Array[] = [];
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) chunks.push(value);
  }
  const ciphertext = Buffer.concat(chunks.map((c) => Buffer.from(c)));
  const plaintext = decryptBuffer(ciphertext, doc.encryptionIv, doc.encryptionTag);

  const actualHash = crypto.createHash("sha256").update(plaintext).digest("hex");
  if (actualHash !== doc.sha256Hash) {
    throw new Error("Vault integrity check failed: decrypted document SHA-256 mismatch");
  }

  return {
    status: "ok",
    buffer: plaintext,
    filename: doc.filename,
    mimeType: doc.mimeType,
  };
};

export const purgeTaskDocuments = async (
  taskId: string
): Promise<{ purgedCount: number; purgedAt: string }> => {
  const docs = await db
    .select()
    .from(taskDocuments)
    .where(and(eq(taskDocuments.taskId, taskId), isNull(taskDocuments.purgedAt)));

  const pathnames = docs
    .map((d) => d.blobPathname)
    .filter((p): p is string => typeof p === "string" && p.length > 0);

  if (pathnames.length > 0 && isVaultConfigured()) {
    await del(pathnames, { token: config.BLOB_READ_WRITE_TOKEN });
  }

  const now = new Date();

  if (docs.length > 0) {
    await db
      .update(taskDocuments)
      .set({
        blobPathname: null,
        encryptionIv: null,
        encryptionTag: null,
        purgedAt: now,
      })
      .where(and(eq(taskDocuments.taskId, taskId), isNull(taskDocuments.purgedAt)));
  }

  await db
    .update(reconciliationTasks)
    .set({
      documentsPurgedAt: now,
      invoiceData: [],
      ledgerData: [],
      updatedAt: now,
    })
    .where(eq(reconciliationTasks.id, taskId));

  return { purgedCount: docs.length, purgedAt: now.toISOString() };
};
