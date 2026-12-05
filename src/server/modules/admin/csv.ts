export const EXPORT_LIMIT = 5000;

/** Quotes fields and prefixes a leading spreadsheet formula character. */
export function csvField(value: string) {
  const safe = /^[=+\-@]/.test(value) ? `'${value}` : value;
  if (/[",\r\n]/.test(safe)) return `"${safe.replaceAll('"', '""')}"`;
  return safe;
}

export function buildCsv(header: string[], rows: string[][], limit = EXPORT_LIMIT) {
  const truncated = rows.length > limit;
  const kept = truncated ? rows.slice(0, limit) : rows;
  const lines = kept.map((row) => row.map((value) => csvField(value)).join(","));
  return { csv: [header.join(","), ...lines].join("\n"), count: kept.length, truncated };
}
