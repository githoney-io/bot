export const NETWORK = {
  MAINNET: "mainnet",
  PREPROD: "preprod"
} as const;

export type NETWORK = (typeof NETWORK)[keyof typeof NETWORK];

// Network names arrive from user input, so compare them case-insensitively.
export const isMainnet = (network: string) =>
  network.toLowerCase() === NETWORK.MAINNET;

export const ONE_ADA_IN_LOVELACE = 1000000;
export const ONE_DAY_MS = 24 * 60 * 60 * 1000;

export const BOT_CODES = {
  BOUNTY_ALREADY_EXIST: "BountyAlreadyExist",
  BOUNTY_TAKEN: "BountyTaken",
  BOUNTY_NOT_FOUND: "BountyNotFound",
  BOUNTY_EXPIRED: "BountyExpired",
  CLOSE_WRONG_FROM: "CloseWrongFrom",
  BOUNTY_HASH_NOT_FOUND: "BountyHashNotFound",
  NOT_OPEN_FOR_FUNDING: "NotOpenForFunding",
  NO_SUBMISSIONS_FOUND: "NoSubmissionsFound",
  BOUNTY_ALREADY_ACCEPTED: "BountyAlreadyAccepted",
  TOKEN_NOT_SUPPORTED: "TokenNotSupported",
  TOO_MANY_TOKENS: "TooManyTokens",
  SPONSOR_NEEDS_ADA: "SponsorNeedsAda"
};

export const HELP_COMMAND = "help";
export const VALID_COMMANDS = {
  CREATE: "create-bounty",
  SPONSOR: "sponsor-bounty",
  ACCEPT: "accept-bounty",
  LINK: "link-bounty"
};
