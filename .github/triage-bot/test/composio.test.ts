import { describe, expect, test } from "vitest";

import { type Json, triageTools } from "../src/bot.ts";
import {
  COMPOSIO_GITHUB_VERSION,
  type ComposioArgs,
  composioGitHub,
  type ComposioExecutor,
} from "../src/composio.ts";

const REPO = "AbdullahMukadam/tristack";

type Executed = { slug: string; userId: string; version: string; args: ComposioArgs };

function fakeComposio(responses: Map<string, Json>, failing: string[] = []) {
  const executed: Executed[] = [];
  const composio: ComposioExecutor = {
    tools: {
      execute: async (slug, body) => {
        executed.push({ slug, userId: body.userId, version: body.version, args: body.arguments });
        if (failing.includes(slug)) return { data: {}, error: "Not Found", successful: false };
        return { data: responses.get(slug) ?? {}, error: null, successful: true };
      },
    },
  };
  return { composio, executed };
}

const tools = (composio: ComposioExecutor) =>
  Object.fromEntries(triageTools(composioGitHub(composio, "abdullah")).map((t) => [t.name, t]));

describe("composio GitHub backend", () => {
  test("maps each tool to its Composio slug with owner, repo and issue_number", async () => {
    const { composio, executed } = fakeComposio(
      new Map(
        Object.entries<Json>({
          GITHUB_GET_AN_ISSUE: {
            number: 7,
            title: "Crash",
            body: "FastAPI crash",
            user: { login: "x" },
            labels: [{ name: "bug" }],
          },
          GITHUB_LIST_LABELS_FOR_A_REPOSITORY: [{ name: "bug" }],
          GITHUB_SEARCH_ISSUES_AND_PULL_REQUESTS: { items: [] },
          GITHUB_CREATE_AN_ISSUE_COMMENT: { html_url: "https://github.com/x/7#c1" },
        }),
      ),
    );
    const t = tools(composio);
    await t.github_get_issue!.impl({ repo: REPO, number: 7 });
    await t.github_list_labels!.impl({ repo: REPO });
    await t.github_search_issues!.impl({ repo: REPO, query: "fastapi crash" });
    await t.github_add_label!.impl({ repo: REPO, number: 7, label: "bug" });
    await t.github_post_comment!.impl({ repo: REPO, number: 7, body: "Thanks!" });

    const scope = { owner: "AbdullahMukadam", repo: "tristack" };
    expect(executed).toEqual(
      [
        { slug: "GITHUB_GET_AN_ISSUE", args: { ...scope, issue_number: 7 } },
        { slug: "GITHUB_LIST_LABELS_FOR_A_REPOSITORY", args: { ...scope, per_page: 100 } },
        {
          slug: "GITHUB_SEARCH_ISSUES_AND_PULL_REQUESTS",
          args: { q: `repo:${REPO} is:issue fastapi crash`, per_page: 5 },
        },
        {
          slug: "GITHUB_ADD_LABELS_TO_AN_ISSUE",
          args: { ...scope, issue_number: 7, labels: ["bug"] },
        },
        {
          slug: "GITHUB_CREATE_AN_ISSUE_COMMENT",
          args: { ...scope, issue_number: 7, body: "Thanks!" },
        },
      ].map((e) => ({ ...e, userId: "abdullah", version: COMPOSIO_GITHUB_VERSION })),
    );
  });

  test("reads results that Composio wraps in an extra object", async () => {
    const { composio } = fakeComposio(
      new Map(
        Object.entries<Json>({
          GITHUB_GET_AN_ISSUE: {
            details: { number: 7, title: "Crash", body: null, user: null, labels: [] },
          },
          GITHUB_CREATE_AN_ISSUE_COMMENT: { comment: { html_url: "https://github.com/x/7#c1" } },
          GITHUB_LIST_LABELS_FOR_A_REPOSITORY: { labels: [{ name: "go" }] },
        }),
      ),
    );
    const t = tools(composio);
    await expect(t.github_get_issue!.impl({ repo: REPO, number: 7 })).resolves.toMatchObject({
      number: 7,
      title: "Crash",
      body: "",
    });
    await expect(t.github_list_labels!.impl({ repo: REPO })).resolves.toEqual(["go"]);
    await expect(
      t.github_post_comment!.impl({ repo: REPO, number: 7, body: "Hi" }),
    ).resolves.toEqual({ url: "https://github.com/x/7#c1" });
  });

  test("a failed Composio call throws, so the guard reports a tool error", async () => {
    const { composio } = fakeComposio(new Map(), ["GITHUB_ADD_LABELS_TO_AN_ISSUE"]);
    await expect(
      tools(composio).github_add_label!.impl({ repo: REPO, number: 7, label: "bug" }),
    ).rejects.toThrow("Composio GITHUB_ADD_LABELS_TO_AN_ISSUE failed: Not Found");
  });
});
