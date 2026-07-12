/**
 * Hard rule 3: `created_at` must be parseable by JS `new Date()`. This is the
 * server-side gate — the AI is asked to emit "YYYY-MM-DD HH:mm:ss", but we
 * never trust it, we verify. Pure & unit-tested.
 */
export function isJsParseableDate(value: string): boolean {
  const v = value.trim();
  if (!v) return false;
  return !Number.isNaN(new Date(v).getTime());
}
