export interface SplitPhone {
  country_code: string; // "+91" style, or ""
  mobile_without_country_code: string; // digits only, or ""
}

/** A pragmatic set of well-known dial codes (1–3 digits) for split scoring. */
const KNOWN_DIAL_CODES = new Set<string>([
  "1", "7", "20", "27", "30", "31", "32", "33", "34", "36", "39", "40", "41",
  "43", "44", "45", "46", "47", "48", "49", "51", "52", "53", "54", "55", "56",
  "57", "58", "60", "61", "62", "63", "64", "65", "66", "81", "82", "84", "86",
  "90", "91", "92", "93", "94", "95", "98", "212", "213", "216", "218", "220",
  "233", "234", "254", "255", "256", "260", "263", "264", "351", "352", "353",
  "354", "355", "358", "359", "370", "371", "372", "380", "381", "385", "386",
  "852", "853", "855", "856", "880", "886", "960", "961", "962", "963", "964",
  "965", "966", "967", "968", "970", "971", "972", "973", "974", "975", "976",
  "977", "992", "993", "994", "995", "998",
]);

const EMPTY: SplitPhone = { country_code: "", mobile_without_country_code: "" };

/** Remove common textual prefixes/labels and non-dial characters. */
function preClean(raw: string): { hasPlus: boolean; digits: string } {
  let s = raw.trim().toLowerCase();
  s = s.replace(/^(p|tel|phone|mob|mobile|cell|ph|no|number)\s*[:.\-]?\s*/i, "");
  const hasPlus = /^\s*\+/.test(s) || s.startsWith("00");
  const digits = s.replace(/\D/g, "");
  return { hasPlus, digits };
}

/** Score a candidate (code, national) split; higher is better. */
function scoreSplit(code: string, national: string): number {
  let score = 0;
  if (KNOWN_DIAL_CODES.has(code)) score += 100;
  const n = national.length;
  if (n >= 9 && n <= 11) score += 20;
  else if (n >= 7 && n <= 12) score += 10;
  else score -= 50;
  // Prefer longer *known* codes (971 over 97) to resolve ambiguity.
  if (KNOWN_DIAL_CODES.has(code)) score += code.length;
  return score;
}

/** Choose the best (code, national) split from a purely-international number. */
function splitInternational(digits: string): SplitPhone {
  let best: { code: string; national: string; score: number } | null = null;
  for (let len = 1; len <= 3; len++) {
    if (digits.length - len < 6) break;
    const code = digits.slice(0, len);
    const national = stripLeadingZero(digits.slice(len));
    const score = scoreSplit(code, national);
    if (!best || score > best.score) best = { code, national, score };
  }
  if (best && best.score > 0) {
    return {
      country_code: `+${best.code}`,
      mobile_without_country_code: best.national,
    };
  }
  // Could not split confidently — preserve all digits, no code.
  return { country_code: "", mobile_without_country_code: digits };
}

function stripLeadingZero(national: string): string {
  return national.length > 7 && national.startsWith("0")
    ? national.replace(/^0+/, "")
    : national;
}

/**
 * Universal phone splitter (§4.4) — a testable defense/fallback layer.
 *
 * - "+<code><national>" or "00<code><national>" → split by best-scoring code.
 * - Bare national number with a `contextCode` ("+91"): peel the code if the
 *   digits start with it, otherwise attach the context code.
 * - Never discards digits: if a confident split is impossible, all digits go
 *   into `mobile_without_country_code` and `country_code` stays "".
 */
export function splitPhone(raw: string, contextCode = ""): SplitPhone {
  if (!raw) return EMPTY;
  const { hasPlus, digits } = preClean(raw);
  if (digits.length < 5) return EMPTY;

  if (hasPlus) {
    // "00" international prefix behaves like "+".
    const intl = digits.startsWith("00") ? digits.slice(2) : digits;
    return splitInternational(intl);
  }

  const ctx = contextCode.replace(/\D/g, "");
  if (ctx && digits.startsWith(ctx) && digits.length - ctx.length >= 7) {
    return {
      country_code: `+${ctx}`,
      mobile_without_country_code: stripLeadingZero(digits.slice(ctx.length)),
    };
  }

  const national = stripLeadingZero(digits);
  return {
    country_code: ctx ? `+${ctx}` : "",
    mobile_without_country_code: national,
  };
}
