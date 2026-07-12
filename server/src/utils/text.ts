/** Suffix appended to any cell value that exceeds the truncation limit. */
const TRUNCATION_SUFFIX = "…[truncated]";

/**
 * Truncate a single cell value so an oversized note (2,000-char cells are a
 * real edge case) cannot blow up the AI payload. Pure and testable.
 */
export function truncateCell(value: string, max = 500): string {
  if (value.length <= max) return value;
  return value.slice(0, max) + TRUNCATION_SUFFIX;
}

/** Replace every real line break with the two literal characters `\n`. */
export function escapeNewlines(value: string): string {
  return value.replace(/\r\n|\r|\n/g, "\\n");
}

/** Collapse runs of whitespace and trim — used for names and short fields. */
export function collapseWhitespace(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

/** Convert an ALL-CAPS or all-lowercase token stream to Title Case. */
export function toTitleCase(value: string): string {
  return value
    .toLowerCase()
    .replace(/\b([a-zÀ-ɏ])/g, (c) => c.toUpperCase());
}

/** Strip a UTF-8 BOM from the start of a decoded string, if present. */
export function stripBom(value: string): string {
  return value.charCodeAt(0) === 0xfeff ? value.slice(1) : value;
}
