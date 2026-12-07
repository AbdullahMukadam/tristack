import { type GitHubApi, Json } from "./bot.ts";

export const COMPOSIO_GITHUB_VERSION = "20261203_01";

export const COMPOSIO_TOOLS = {
  getIssue: "GITHUB_GET_AN_ISSUE",
  listLabels: "GITHUB_LIST_LABELS_FOR_A_REPOSITORY",
  searchIssues: "GITHUB_SEARCH_ISSUES_AND_PULL_REQUESTS",
  addLabel: "GITHUB_ADD_LABELS_TO_AN_ISSUE",
  postComment: "GITHUB_CREATE_AN_ISSUE_COMMENT",
} as const;

export type ComposioArgs = Record<string, string | number | string[]>;

export interface ComposioExecutor {
  tools: {
    execute(
      slug: string,
      body: { userId: string; version: string; arguments: ComposioArgs },
    ): Promise<{ data: unknown; error: string | null; successful: boolean }>;
  };
}

function splitRepo(repo: string) {
  const [owner = "", name = ""] = repo.split("/");
  return { owner, repo: name };
}

export function composioGitHub(
  composio: ComposioExecutor,
  userId: string,
  version: string = COMPOSIO_GITHUB_VERSION,
): GitHubApi {
  const run = async (slug: string, args: ComposioArgs) => {
    const result = await composio.tools.execute(slug, { userId, version, arguments: args });
    if (!result.successful)
      throw new Error(`Composio ${slug} failed: ${result.error ?? "unknown"}`);
    return Json.parse(result.data);
  };
  return {
    getIssue: (repo, number) =>
      run(COMPOSIO_TOOLS.getIssue, { ...splitRepo(repo), issue_number: number }),
    listLabels: (repo) => run(COMPOSIO_TOOLS.listLabels, { ...splitRepo(repo), per_page: 100 }),
    searchIssues: (query, perPage) =>
      run(COMPOSIO_TOOLS.searchIssues, { q: query, per_page: perPage }),
    addLabel: (repo, number, label) =>
      run(COMPOSIO_TOOLS.addLabel, { ...splitRepo(repo), issue_number: number, labels: [label] }),
    postComment: (repo, number, body) =>
      run(COMPOSIO_TOOLS.postComment, { ...splitRepo(repo), issue_number: number, body }),
  };
}
