import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import axios, { AxiosError, AxiosHeaders } from "axios";

// The handlers read the bot's configuration when they load.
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
const { commandErrorHandler } = await import("../src/helpers");
const { createBounty } = await import("../src/handlers/createBounty");
const { sponsorBounty } = await import("../src/handlers/sponsorBounty");

type Call = { what: string; args: any[] };

// A GithubFacade that records what the bot does instead of calling GitHub.
const fakeGithub = () => {
  const calls: Call[] = [];
  const record =
    (what: string, result: any = undefined) =>
    async (...args: any[]) => {
      calls.push({ what, args });
      return result;
    };
  const github = {
    owner: "acme",
    repo: "widgets",
    acknowledgeCommand: record("ack"),
    rejectCommand: record("reject"),
    replyToCommand: record("reply"),
    octokit: {
      rest: {
        users: {
          getByUsername: record("getUser", {
            data: { login: "alice", id: 1 }
          })
        },
        orgs: { get: record("getOrg", { data: { login: "acme", id: 2 } }) },
        repos: {
          get: record("getRepo", {
            data: { name: "widgets", html_url: "https://github.invalid/w" }
          })
        },
        issues: { addLabels: record("addLabels") }
      }
    }
  };
  const of = (what: string) => calls.filter((c) => c.what === what);
  return { github: github as any, calls, of };
};

const backendError = (status: number, data: any) =>
  new AxiosError("backend", "ERR_BAD_REQUEST", undefined, undefined, {
    status,
    statusText: "",
    data,
    headers: {},
    config: { headers: new AxiosHeaders() }
  });

// Stubs axios.post, which callEp uses, and records the requests.
const realPost = axios.post;
const posts: { url: string; body: any }[] = [];
const stubBackend = (reply: (url: string) => any) => {
  axios.post = (async (url: string, body: any) => {
    posts.push({ url, body });
    return reply(url);
  }) as typeof axios.post;
};
afterEach(() => {
  axios.post = realPost;
  posts.length = 0;
});

const ok = (bountyId: number) => () => ({
  status: 200,
  data: { data: { bounty: { id: bountyId }, fundingId: 9 } }
});

const createParams = (tokens: string[]) => ({
  commentId: 11,
  bountyInfo: {
    creatorUsername: "alice",
    issueInfo: {
      number: 3,
      title: "Fix it",
      description: "",
      labels: [],
      source: "GITHUB",
      organization: "acme",
      repository: "widgets",
      issueUrl: "https://github.invalid/acme/widgets/issues/3"
    },
    bountyData: {
      tokens,
      duration: 7,
      address: "addr_test1qexampleaddress000000000",
      network: "preprod" as const
    }
  }
});

const sponsorParams = (tokens: string[]) => ({
  commentId: 12,
  sponsorInfo: {
    sponsorUsername: "bob",
    issue: 3,
    tokens,
    address: "addr_test1qexampleaddress000000000",
    organization: "acme",
    repository: "widgets"
  }
});

// commandErrorHandler

for (const isPrAction of [false, true]) {
  test(`a known botCode is answered with its reply (isPrAction ${isPrAction})`, async () => {
    const { github, of } = fakeGithub();
    await commandErrorHandler(
      backendError(409, { botCode: "TooManyTokens" }),
      3,
      github,
      11,
      isPrAction
    );
    assert.deepEqual(
      of("reply").map((c) => c.args),
      [[3, Responses.TOO_MANY_TOKENS]]
    );
  });
}

test("TokenNotSupported is answered with the response's tickers", async () => {
  const { github, of } = fakeGithub();
  await commandErrorHandler(
    backendError(409, {
      botCode: "TokenNotSupported",
      supportedTokens: ["ADA", "TTOK"]
    }),
    3,
    github,
    11
  );
  assert.deepEqual(
    of("reply").map((c) => c.args),
    [[3, Responses.TOKEN_NOT_SUPPORTED(["ADA", "TTOK"])]]
  );
});

test("an unknown botCode on a PR action is silent", async () => {
  const { github, calls } = fakeGithub();
  await commandErrorHandler(
    backendError(409, { botCode: "Nope", error: "conflict" }),
    3,
    github,
    11,
    true
  );
  assert.deepEqual(calls, []);
});

test("an unknown botCode on a command gets the backend's error", async () => {
  const { github, of } = fakeGithub();
  await commandErrorHandler(
    backendError(409, { botCode: "Nope", error: "conflict" }),
    3,
    github,
    11
  );
  assert.deepEqual(
    of("reply").map((c) => c.args),
    [[3, Responses.BACKEND_ERROR("conflict")]]
  );
});

test("a 400 rejects the command and lists the wrong parameters", async () => {
  const { github, of } = fakeGithub();
  await commandErrorHandler(
    backendError(400, {
      error: {
        name: "ZodError",
        issues: [{ path: ["tokens", 0, "amount"], message: "Too small" }]
      }
    }),
    3,
    github,
    11
  );
  assert.deepEqual(
    of("reject").map((c) => c.args),
    [[11]]
  );
  assert.deepEqual(
    of("reply").map((c) => c.args),
    [
      [
        3,
        Responses.PARAMETERS_WRONG(
          "> Parameter: **tokens.0.amount** - Error: **Too small**.\n"
        )
      ]
    ]
  );
});

test("an error that is not the backend's is an internal error", async () => {
  const { github, of } = fakeGithub();
  await commandErrorHandler(new Error("boom"), 3, github, 11);
  assert.deepEqual(
    of("reply").map((c) => c.args),
    [[3, Responses.INTERNAL_SERVER_ERROR]]
  );
});

// createBounty

test("create sends every token to the backend", async () => {
  stubBackend(ok(7));
  const { github, of } = fakeGithub();
  await createBounty(createParams(["ada=10", "TTOK=100"]), github);

  assert.equal(posts.length, 1);
  assert.equal(posts[0].url, "http://backend.invalid/bounty");
  assert.deepEqual(posts[0].body.tokens, [
    { name: "ADA", amount: 10 },
    { name: "TTOK", amount: 100 }
  ]);
  assert.equal(of("ack").length, 1);
  assert.equal(of("reject").length, 0);
  assert.match(of("reply")[0].args[1], /Reward: \*\*10 ADA \+ 100 TTOK\*\*/);
});

test("create with only ADA sends the same body as before", async () => {
  stubBackend(ok(7));
  const { github } = fakeGithub();
  await createBounty(createParams(["ADA=10"]), github);
  assert.deepEqual(posts[0].body.tokens, [{ name: "ADA", amount: 10 }]);
});

test("create without ADA is rejected and never reaches the backend", async () => {
  stubBackend(ok(7));
  const { github, of } = fakeGithub();
  await createBounty(createParams(["TTOK=100"]), github);

  assert.equal(posts.length, 0);
  assert.deepEqual(
    of("reject").map((c) => c.args),
    [[11]]
  );
  assert.equal(of("ack").length, 0);
  assert.deepEqual(
    of("reply").map((c) => c.args),
    [[3, Responses.BOUNTY_NEEDS_ADA]]
  );
});

test("create with a bad entry is rejected and names the entry", async () => {
  stubBackend(ok(7));
  const { github, of } = fakeGithub();
  await createBounty(createParams(["ADA=10", "TTOK"]), github);

  assert.equal(posts.length, 0);
  assert.equal(of("reject").length, 1);
  assert.deepEqual(
    of("reply").map((c) => c.args),
    [[3, Responses.INVALID_TOKEN_ENTRY("TTOK")]]
  );
});

// sponsorBounty

test("sponsor sends every token to the backend", async () => {
  stubBackend(ok(7));
  const { github, of } = fakeGithub();
  await sponsorBounty(sponsorParams(["ADA=2", "ttok=50"]), github);

  assert.equal(posts.length, 1);
  assert.equal(posts[0].url, "http://backend.invalid/bounty/sponsor");
  assert.deepEqual(posts[0].body.tokens, [
    { name: "ADA", amount: 2 },
    { name: "TTOK", amount: 50 }
  ]);
  assert.equal(of("ack").length, 1);
  assert.match(of("reply")[0].args[1], /Adding: \*\*2 ADA \+ 50 TTOK\*\*/);
});

test("sponsor with a bad entry is rejected and never reaches the backend", async () => {
  stubBackend(ok(7));
  const { github, of } = fakeGithub();
  await sponsorBounty(sponsorParams(["ADA=2", "TTOK=-1"]), github);

  assert.equal(posts.length, 0);
  assert.deepEqual(
    of("reject").map((c) => c.args),
    [[12]]
  );
  assert.equal(of("ack").length, 0);
  assert.deepEqual(
    of("reply").map((c) => c.args),
    [[3, Responses.INVALID_TOKEN_ENTRY("TTOK=-1")]]
  );
});

test("sponsor answers a backend token error with its reply", async () => {
  stubBackend(() => {
    throw backendError(409, { botCode: "SponsorNeedsAda" });
  });
  const { github, of } = fakeGithub();
  await sponsorBounty(sponsorParams(["TTOK=50"]), github);

  assert.equal(posts.length, 1);
  assert.deepEqual(
    of("reply").map((c) => c.args),
    [[3, Responses.SPONSOR_NEEDS_ADA]]
  );
});
