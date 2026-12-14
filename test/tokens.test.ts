import { test } from "node:test";
import assert from "node:assert/strict";
import {
  adaAmount,
  echoEntry,
  formatTokens,
  MAX_ECHOED_ENTRY,
  parseTokens
} from "../src/utils/tokens";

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

test("the bad-entry reply flattens a multi-line entry with a link and a mention", () => {
  const lineSeparator = String.fromCharCode(0x2028);
  const entry =
    "X\n\n###\tSign here [link](https://evil.example)\r\n@someone" +
    lineSeparator +
    "> quote";
  const reply = Responses.INVALID_TOKEN_ENTRY(entry);

  const echoed = reply.match(/token entry `([^`]*)`\./);
  assert.ok(echoed, "the entry stays inside one code span on one line");
  assert.doesNotMatch(echoed[1], /[\r\n\t]/);
  assert.ok(!echoed[1].includes(lineSeparator));
  assert.ok([...echoed[1]].length <= MAX_ECHOED_ENTRY + 1);

  // Only the reply's own heading starts a line; nothing of the entry does.
  const headings = reply.split("\n").filter((l) => /^\s*#/.test(l));
  assert.equal(headings.length, 1);
  assert.ok(!reply.includes("evil.example"));
  assert.ok(!reply.includes("@someone"));
});

test("echoEntry collapses whitespace and caps long entries", () => {
  assert.equal(echoEntry(" ADA \n\t= ten "), "ADA = ten");
  assert.equal(echoEntry("A".repeat(MAX_ECHOED_ENTRY)), "A".repeat(40));
  assert.equal(
    echoEntry("B".repeat(MAX_ECHOED_ENTRY + 5)),
    `${"B".repeat(MAX_ECHOED_ENTRY)}…`
  );
});

test("echoEntry collapses line endings, control and format characters", () => {
  // Each one sits well inside the cap, so the collapse itself is tested.
  for (const code of [0x0d, 0x0b, 0x0c, 0x85, 0x2028, 0x2029, 0x200b, 0x202e]) {
    const c = String.fromCharCode(code);
    assert.equal(
      echoEntry(`a${c}b`),
      "a b",
      `U+${code.toString(16).toUpperCase().padStart(4, "0")}`
    );
  }
  assert.equal(
    echoEntry("X\r\r### [a](https://e.v)\t@b"),
    "X ### [a](https://e.v) @b"
  );
  assert.equal(echoEntry("X\r\n\r\n###"), "X ###");
});

test("adaAmount reads the ADA amount and nothing else", () => {
  assert.equal(adaAmount([{ name: "ADA", amount: 12 }]), 12);
  assert.equal(
    adaAmount([
      { name: "TTOK", amount: 5 },
      { name: "ADA", amount: 10 }
    ]),
    10
  );
  assert.equal(adaAmount([{ name: "TTOK", amount: 5 }]), undefined);
  assert.equal(adaAmount([]), undefined);
});
