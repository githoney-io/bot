import { test } from "node:test";
import assert from "node:assert/strict";
import { formatTokens, parseTokens } from "../src/utils/tokens";

// The responses read the bot's configuration when they load.
Object.assign(process.env, {
  GITHUB_WEBHOOK_SECRET: "test-webhook-secret-0123456789",
  GITHUB_APP_ID: "12345",
  TW_BOT_URL: "http://tw-bot.invalid",
  TW_SECRET_KEY: "tw-secret",
  BACKEND_URL: "http://backend.invalid",
  FRONTEND_URL: "http://frontend.invalid",
  BACKEND_API_KEY: "backend-key",
  SOURCE: "test",
  API_KEY: "api-key"
});
const { Responses } = await import("../src/responses");
const { botErrorResponse } = await import("../src/helpers");

test("parseTokens reads an ADA-only list", () => {
  assert.deepEqual(parseTokens(["ADA=10"]), {
    ok: true,
    tokens: [{ name: "ADA", amount: 10 }]
  });
});

test("parseTokens upper-cases the name", () => {
  assert.deepEqual(parseTokens(["ada=10"]), {
    ok: true,
    tokens: [{ name: "ADA", amount: 10 }]
  });
});

test("parseTokens keeps every token in order", () => {
  assert.deepEqual(parseTokens(["ADA=10", "ttok=100.5"]), {
    ok: true,
    tokens: [
      { name: "ADA", amount: 10 },
      { name: "TTOK", amount: 100.5 }
    ]
  });
});

test("parseTokens accepts an empty list", () => {
  assert.deepEqual(parseTokens([]), { ok: true, tokens: [] });
});

for (const [why, entries, bad] of [
  ["no =", ["ADA=10", "TTOK100"], "TTOK100"],
  ["an empty name", ["=10"], "=10"],
  ["an empty amount", ["ADA="], "ADA="],
  ["an amount that is not a number", ["ADA=ten"], "ADA=ten"],
  ["an amount of 0", ["ADA=0"], "ADA=0"],
  ["a negative amount", ["ADA=-5"], "ADA=-5"],
  ["an infinite amount", ["ADA=Infinity"], "ADA=Infinity"],
  ["a repeated name", ["ADA=10", "ada=5"], "ada=5"],
  ["an empty entry", ["ADA=10", ""], ""]
] as [string, string[], string][]) {
  test(`parseTokens rejects ${why} and names the entry`, () => {
    assert.deepEqual(parseTokens(entries), { ok: false, entry: bad });
  });
}

test("formatTokens joins assets with +", () => {
  assert.equal(formatTokens([{ name: "ADA", amount: 200 }]), "200 ADA");
  assert.equal(
    formatTokens([
      { name: "ADA", amount: 200 },
      { name: "TTOK", amount: 100 }
    ]),
    "200 ADA + 100 TTOK"
  );
});

const created = (tokens: { name: string; amount: number }[]) =>
  Responses.CREATE_BOUNTY_SUCCESS({
    tokens,
    address: "addr_test1qexampleaddress000000000",
    bountyId: 7,
    deadline: 0,
    signUrl: "http://frontend.invalid/sign"
  });

test("the create reply shows a reward of one asset", () => {
  assert.match(
    created([{ name: "ADA", amount: 200 }]),
    /Reward: \*\*200 ADA\*\*/
  );
});

test("the create reply shows a reward of two assets", () => {
  assert.match(
    created([
      { name: "ADA", amount: 200 },
      { name: "TTOK", amount: 100 }
    ]),
    /Reward: \*\*200 ADA \+ 100 TTOK\*\*/
  );
});

test("the sponsor reply shows what is being added", () => {
  assert.match(
    Responses.SPONSOR_BOUNTY_SUCCESS("http://frontend.invalid/sign", [
      { name: "ADA", amount: 2 },
      { name: "TTOK", amount: 50 }
    ]),
    /Adding: \*\*2 ADA \+ 50 TTOK\*\*/
  );
});

test("TokenNotSupported is answered with the supported tickers", () => {
  const reply = botErrorResponse({
    botCode: "TokenNotSupported",
    supportedTokens: ["ADA", "TTOK"]
  });
  assert.match(reply ?? "", /Supported tokens: \*\*ADA, TTOK\*\*/);
});

test("TooManyTokens and SponsorNeedsAda have replies", () => {
  assert.match(botErrorResponse({ botCode: "TooManyTokens" }) ?? "", /5/);
  assert.match(botErrorResponse({ botCode: "SponsorNeedsAda" }) ?? "", /2 ADA/);
});

test("an unknown botCode has no reply", () => {
  assert.equal(botErrorResponse({ botCode: "Nope" }), undefined);
  assert.equal(botErrorResponse(undefined), undefined);
});

test("the bad-entry reply keeps the entry inside its code span", () => {
  assert.match(
    Responses.INVALID_TOKEN_ENTRY("AD`A"),
    /token entry `AD'A`\./
  );
});
