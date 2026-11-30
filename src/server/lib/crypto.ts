import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

const ALGORITHM = "aes-256-gcm";
const IV_BYTES = 12;

export function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

function decodeKey(keyBase64: string): Buffer {
  const key = Buffer.from(keyBase64, "base64");
  if (key.length !== 32) {
    throw new Error("TOKEN_ENCRYPTION_KEY must be 32 bytes, base64-encoded.");
  }
  return key;
}

export type EncryptedSecret = {
  ciphertext: Buffer;
  iv: Buffer;
};

/** AES-256-GCM. The auth tag is appended to the ciphertext. */
export function encryptSecret(plaintext: string, keyBase64: string): EncryptedSecret {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, decodeKey(keyBase64), iv);
  const ciphertext = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
    cipher.getAuthTag(),
  ]);
  return { ciphertext, iv };
}

export function decryptSecret(secret: EncryptedSecret, keyBase64: string): string {
  if (secret.ciphertext.length < 16) {
    throw new Error("Ciphertext is missing its auth tag.");
  }
  const tag = secret.ciphertext.subarray(secret.ciphertext.length - 16);
  const body = secret.ciphertext.subarray(0, secret.ciphertext.length - 16);
  const decipher = createDecipheriv(ALGORITHM, decodeKey(keyBase64), secret.iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(body), decipher.final()]).toString("utf8");
}
