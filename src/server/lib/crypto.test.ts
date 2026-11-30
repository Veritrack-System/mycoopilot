// @vitest-environment node

import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";

import { decryptSecret, encryptSecret, sha256Hex } from "@/server/lib/crypto";

describe("secrets", () => {
  it("round-trips a refresh token and hashes invite tokens", () => {
    const key = randomBytes(32).toString("base64");
    const encrypted = encryptSecret("refresh-token", key);
    expect(decryptSecret(encrypted, key)).toBe("refresh-token");
    expect(sha256Hex("invite")).toHaveLength(64);
    expect(sha256Hex("invite")).toBe(sha256Hex("invite"));
  });
});
