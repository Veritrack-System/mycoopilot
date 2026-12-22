/**
 * Analytics allowed hosts. A visit counts only when its page's host matches an entry exactly
 * (port included), so an entry that can never match is refused instead of saved.
 */

const LABEL = "[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?";
const HOST = new RegExp(`^(${LABEL}(?:\\.${LABEL})*)(?::(\\d{1,5}))?$`);

export const HOST_HINT = "Use a host like example.com or localhost:8080, with no https:// or path.";

/** The host in lowercase, or null when it is not a plain hostname with an optional port. */
export function normalizeHost(input: string): string | null {
  const value = input.trim().toLowerCase();
  const match = HOST.exec(value);
  if (!match) return null;
  const [, name = "", port] = match;
  if (name.length > 253) return null;
  // One label is only a real host for localhost; "foo" or "com" would never match a page.
  if (!name.includes(".") && name !== "localhost") return null;
  if (port !== undefined && (Number(port) < 1 || Number(port) > 65535)) return null;
  return value;
}
