export interface Token {
  name: string;
  amount: number;
}

export type ParseTokensResult =
  | { ok: true; tokens: Token[] }
  | { ok: false; entry: string };

export const TOKENS_FORMAT = "TICKER=amount&TICKER=amount";

// Rules the backend enforces, quoted in the bot's replies.
export const MIN_BOUNTY_ADA = 10;
export const MIN_SPONSOR_ADA_WITH_TOKEN = 2;
export const MAX_BOUNTY_ASSETS = 5;

// Parses `--tokens` entries of the form `name=amount`. Names are upper-cased;
// which tokens exist is the backend's decision. Fails on the first entry with
// no `=`, an empty name, an amount that is not a number above 0, or a name
// that repeats.
export function parseTokens(entries: string[]): ParseTokensResult {
  const tokens: Token[] = [];
  for (const entry of entries) {
    const separator = entry.indexOf("=");
    if (separator === -1) return { ok: false, entry };

    const name = entry.slice(0, separator).trim().toUpperCase();
    const rawAmount = entry.slice(separator + 1).trim();
    const amount = Number(rawAmount);
    if (
      name === "" ||
      rawAmount === "" ||
      !Number.isFinite(amount) ||
      amount <= 0 ||
      tokens.some((t) => t.name === name)
    ) {
      return { ok: false, entry };
    }
    tokens.push({ name, amount });
  }
  return { ok: true, tokens };
}

export const MAX_ECHOED_ENTRY = 40;

// A user's entry made safe to echo inside one inline code span: whitespace and
// control characters collapse to single spaces, backticks become quotes, and
// the text is capped so it cannot carry a heading, a link or a mention out.
export function echoEntry(entry: string): string {
  const flat = entry
    .replace(/[\s\p{Cc}\p{Cf}]+/gu, " ")
    .replace(/`/g, "'")
    .trim();
  const chars = [...flat];
  return chars.length > MAX_ECHOED_ENTRY
    ? `${chars.slice(0, MAX_ECHOED_ENTRY).join("")}…`
    : flat;
}

export const adaAmount = (tokens: Token[]) =>
  tokens.find((t) => t.name === "ADA")?.amount;

// `200 ADA + 100 TTOK`
export const formatTokens = (tokens: Token[]) =>
  tokens.map((t) => `${t.amount} ${t.name}`).join(" + ");
