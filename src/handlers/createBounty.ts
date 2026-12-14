import { GithubFacade } from "../adapters";
import { callEp, commandErrorHandler } from "../helpers";
import { CreateBountyParams } from "../interfaces/core.interface";
import { isMainnet, ONE_DAY_MS } from "../utils/constants";
import chalk from "chalk";
import { callTwBot } from "../utils/twBot";
import appConfig from "../config/app-config";
import { Responses } from "../responses";
import { adaAmount, parseTokens } from "../utils/tokens";
import {
  getGithubOrgData,
  getGithubRepoData,
  getGithubUserData
} from "../utils/githubQueries";

// Calls to {BACKEND_URL}/bounty (POST)
export async function createBounty(
  params: CreateBountyParams,
  github: GithubFacade
) {
  try {
    const { bountyInfo, commentId } = params;
    const { creatorUsername, issueInfo, bountyData } = bountyInfo;
    const { duration, address } = bountyData;
    const network = bountyData.network.toLowerCase();
    const { labels, source, number: issueNumber } = issueInfo;

    const deadline_ut = duration * ONE_DAY_MS;

    const parsed = parseTokens(bountyData.tokens);
    if (!parsed.ok) {
      await github.rejectCommand(commentId);
      await github.replyToCommand(
        issueNumber,
        Responses.INVALID_TOKEN_ENTRY(parsed.entry)
      );
      return;
    }
    const { tokens } = parsed;

    const adaReward = adaAmount(tokens);
    if (adaReward === undefined) {
      await github.rejectCommand(commentId);
      await github.replyToCommand(issueNumber, Responses.BOUNTY_NEEDS_ADA);
      return;
    }

    await github.acknowledgeCommand(commentId);
    const creatorData = await getGithubUserData(creatorUsername, github);
    const orgData = await getGithubOrgData(issueInfo.organization, github);
    const repoData = await getGithubRepoData(
      issueInfo.organization,
      issueInfo.repository,
      github
    );

    const {
      data: { bounty, fundingId }
    } = await callEp("bounty", {
      address,
      tokens,
      title: issueInfo.title,
      description: issueInfo.description,
      duration: deadline_ut,
      creator: creatorData,
      organization: orgData,
      repository: repoData,
      network,
      platform: source.toLowerCase(),
      categories: labels,
      issue: issueInfo.number,
      issueUrl: issueInfo.issueUrl
    });
    console.debug(bounty);

    const signUrl = `${appConfig.FRONTEND_URL}/bounty/sign/${bounty.id}/create?fundingId=${fundingId}`;
    await github.replyToCommand(
      issueNumber,
      Responses.CREATE_BOUNTY_SUCCESS({
        address,
        tokens,
        bountyId: bounty.id,
        deadline: Date.now() + deadline_ut,
        signUrl,
        isTestnet: !isMainnet(network)
      })
    );

    await github.octokit.rest.issues.addLabels({
      owner: issueInfo.organization,
      repo: issueInfo.repository,
      issue_number: issueInfo.number,
      labels: ["githoney-bounty"]
    });

    // Only mainnet bounties are announced publicly.
    if (isMainnet(network)) {
      callTwBot(
        issueInfo.title,
        adaReward,
        issueInfo.organization,
        issueInfo.repository,
        issueInfo.number,
        duration * 24 * 60 * 60 * 1000
      );
    } else {
      console.log(`Skipping tweet for ${network} bounty ${bounty.id}`);
    }
  } catch (e) {
    console.error(chalk.red(`Error creating bounty. ${e}`));

    await commandErrorHandler(
      e,
      params.bountyInfo.issueInfo.number,
      github,
      params.commentId
    );
  }
}
