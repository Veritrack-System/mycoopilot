import type { PermissionKey } from "../../authz/catalogue";
import type { Actor } from "../../authz/resolve";
import { AppError } from "../../lib/errors";

export type Refusal = { ok: false; reason: string; message: string };

export function refuse(reason: string, message: string): Refusal {
  return { ok: false, reason, message };
}

export function need(actor: Actor, key: PermissionKey) {
  if (!actor.permissions.has(key)) {
    throw new AppError("forbidden", "You don't have permission to do that.");
  }
}

export function likePattern(value: string) {
  return `%${value.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}
