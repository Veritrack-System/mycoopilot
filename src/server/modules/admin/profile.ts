import { eq } from "drizzle-orm";

import type { Actor } from "../../authz/resolve";
import { getDb } from "../../db/client";
import { user } from "../../db/schema";
import {
  IMAGE_FORMATS,
  deleteStoredImage,
  getStoredImage,
  orgFolder,
  signUpload,
} from "../../integrations/cloudinary";
import { writeAudit } from "../../lib/audit";
import { AppError } from "../../lib/errors";
import { refuse, type Refusal } from "./access";

const MAX_BYTES = 5 * 1024 * 1024;
const AVATAR_ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function avatarPrefix(actor: Actor) {
  return `${orgFolder(actor.orgId)}avatars/`;
}

function isOwnAvatar(actor: Actor, publicId: string) {
  const root = avatarPrefix(actor);
  return publicId.startsWith(root) && AVATAR_ID.test(publicId.slice(root.length));
}

async function currentUser(actor: Actor) {
  const [row] = await getDb()
    .select({ name: user.name, email: user.email, image: user.image })
    .from(user)
    .where(eq(user.id, actor.userId))
    .limit(1);
  return {
    name: row?.name ?? actor.name,
    email: row?.email ?? actor.email,
    image: row?.image ?? null,
  };
}

export async function getProfile(actor: Actor) {
  const person = await currentUser(actor);
  return { ...person, isOwner: actor.isOwner };
}

export async function prepareAvatarUpload(actor: Actor) {
  try {
    const publicId = `${avatarPrefix(actor)}${crypto.randomUUID()}`;
    const signed = signUpload(publicId, { transformation: "c_fill,g_auto,h_512,w_512" });
    return { ok: true as const, publicId, uploadUrl: signed.uploadUrl, fields: signed.fields };
  } catch (error) {
    if (error instanceof AppError) return refuse(error.code, error.message);
    throw error;
  }
}

export async function updateProfileName(
  actor: Actor,
  input: { name: string },
): Promise<{ ok: true } | Refusal> {
  const name = input.name.trim();
  if (name.length < 1 || name.length > 80) return refuse("validation", "Enter a name of 1–80 characters.");
  const current = await currentUser(actor);
  if (current.name === name) return { ok: true };
  await getDb().transaction(async (tx) => {
    await tx.update(user).set({ name }).where(eq(user.id, actor.userId));
    await writeAudit(tx, actor, {
      action: "account.profile",
      targetType: "user",
      targetId: actor.userId,
      summary: "Updated their name.",
      diff: { before: { name: current.name }, after: { name } },
    });
  });
  return { ok: true };
}

export async function saveAvatar(
  actor: Actor,
  input: { publicId: string },
): Promise<{ ok: true; image: string } | Refusal> {
  let allowed = false;
  try {
    allowed = isOwnAvatar(actor, input.publicId);
  } catch (error) {
    if (error instanceof AppError) return refuse(error.code, error.message);
    throw error;
  }
  if (!allowed) return refuse("validation", "That photo isn't valid.");

  let stored: Awaited<ReturnType<typeof getStoredImage>>;
  try {
    stored = await getStoredImage(input.publicId);
  } catch (error) {
    if (error instanceof AppError) return refuse(error.code, error.message);
    throw error;
  }
  if (!stored) return refuse("not_found", "That photo isn't in storage yet.");
  const format = stored.format.toLowerCase();
  if (!(IMAGE_FORMATS as readonly string[]).includes(format) || stored.bytes > MAX_BYTES) {
    await deleteStoredImage(input.publicId).catch(() => undefined);
    return refuse("validation", "Use a JPEG, PNG, WebP or AVIF under 5 MB.");
  }

  const current = await currentUser(actor);
  const image = stored.url;
  await getDb().transaction(async (tx) => {
    await tx.update(user).set({ image }).where(eq(user.id, actor.userId));
    await writeAudit(tx, actor, {
      action: "account.avatar",
      targetType: "user",
      targetId: actor.userId,
      summary: "Updated their photo.",
    });
  });
  await removePrevious(actor, current.image, image);
  return { ok: true, image };
}

export async function clearAvatar(actor: Actor): Promise<{ ok: true } | Refusal> {
  const current = await currentUser(actor);
  if (!current.image) return { ok: true };
  await getDb().transaction(async (tx) => {
    await tx.update(user).set({ image: null }).where(eq(user.id, actor.userId));
    await writeAudit(tx, actor, {
      action: "account.avatar",
      targetType: "user",
      targetId: actor.userId,
      summary: "Removed their photo.",
    });
  });
  await removePrevious(actor, current.image, null);
  return { ok: true };
}

async function removePrevious(actor: Actor, previous: string | null, next: string | null) {
  if (!previous || previous === next) return;
  try {
    const id = publicIdFromUrl(previous);
    if (!id || !isOwnAvatar(actor, id)) return;
    await deleteStoredImage(id);
  } catch {
    // The profile row is already saved. A leftover file can be cleaned up later.
  }
}

function publicIdFromUrl(url: string): string | null {
  try {
    const path = new URL(url).pathname;
    const marker = "/image/upload/";
    const at = path.indexOf(marker);
    if (at < 0) return null;
    const rest = path
      .slice(at + marker.length)
      .replace(/^v\d+\//, "")
      .replace(/\.[a-z0-9]+$/i, "");
    if (!rest || rest.includes("..")) return null;
    return decodeURIComponent(rest);
  } catch {
    return null;
  }
}
