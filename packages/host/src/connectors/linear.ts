import type { FetchFn } from "./google.js";

const LINEAR_ENDPOINT = "https://api.linear.app/graphql";

export interface LinearIssue {
  id: string;
  identifier: string;
  title: string;
  state: string;
  url: string;
}

async function linearGraphql<T>(
  apiKey: string,
  query: string,
  variables: Record<string, unknown>,
  fetchFn: FetchFn = globalThis.fetch,
): Promise<T> {
  const res = await fetchFn(LINEAR_ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: apiKey.trim(),
    },
    body: JSON.stringify({ query, variables }),
  });
  if (!res.ok) {
    throw new Error(`Linear API returned HTTP ${res.status}`);
  }
  const payload = (await res.json()) as { data?: T; errors?: Array<{ message?: string }> };
  if (payload.errors?.length) {
    throw new Error(payload.errors[0]?.message || "Linear GraphQL error");
  }
  if (!payload.data) {
    throw new Error("Linear API returned no data");
  }
  return payload.data;
}

export async function linearListIssues(opts: {
  apiKey: string;
  query?: string | undefined;
  limit?: number | undefined;
  fetch?: FetchFn | undefined;
}): Promise<LinearIssue[]> {
  const first = Math.max(1, Math.min(20, Math.round(opts.limit ?? 10)));
  const q = opts.query?.trim();
  const gql = q
    ? `query($first: Int!, $q: String!) {
        searchIssues(term: $q, first: $first) {
          nodes { id identifier title url state { name } }
        }
      }`
    : `query($first: Int!) {
        issues(first: $first, orderBy: updatedAt) {
          nodes { id identifier title url state { name } }
        }
      }`;
  const data = await linearGraphql<{
    searchIssues?: {
      nodes: Array<{
        id: string;
        identifier: string;
        title: string;
        url: string;
        state?: { name?: string };
      }>;
    };
    issues?: {
      nodes: Array<{
        id: string;
        identifier: string;
        title: string;
        url: string;
        state?: { name?: string };
      }>;
    };
  }>(opts.apiKey, gql, q ? { first, q } : { first }, opts.fetch);
  const nodes = data.searchIssues?.nodes ?? data.issues?.nodes ?? [];
  return nodes.map((n) => ({
    id: n.id,
    identifier: n.identifier,
    title: n.title,
    state: n.state?.name || "Unknown",
    url: n.url,
  }));
}

export async function linearCreateIssue(opts: {
  apiKey: string;
  title: string;
  description?: string | undefined;
  teamId?: string | undefined;
  fetch?: FetchFn | undefined;
}): Promise<LinearIssue> {
  let teamId = opts.teamId?.trim();
  if (!teamId) {
    const teamsData = await linearGraphql<{ teams: { nodes: Array<{ id: string }> } }>(
      opts.apiKey,
      `query { teams(first: 1) { nodes { id } } }`,
      {},
      opts.fetch,
    );
    teamId = teamsData.teams?.nodes?.[0]?.id;
    if (!teamId) throw new Error("No Linear team found for this API key");
  }
  const data = await linearGraphql<{
    issueCreate: {
      success: boolean;
      issue?: {
        id: string;
        identifier: string;
        title: string;
        url: string;
        state?: { name?: string };
      };
    };
  }>(
    opts.apiKey,
    `mutation($input: IssueCreateInput!) {
      issueCreate(input: $input) {
        success
        issue { id identifier title url state { name } }
      }
    }`,
    {
      input: {
        teamId,
        title: opts.title,
        ...(opts.description?.trim() ? { description: opts.description.trim() } : {}),
      },
    },
    opts.fetch,
  );
  const issue = data.issueCreate?.issue;
  if (!data.issueCreate?.success || !issue) {
    throw new Error("Linear issueCreate did not return an issue");
  }
  return {
    id: issue.id,
    identifier: issue.identifier,
    title: issue.title,
    state: issue.state?.name || "Triage",
    url: issue.url,
  };
}

export async function linearCommentIssue(opts: {
  apiKey: string;
  issueId: string;
  body: string;
  fetch?: FetchFn | undefined;
}): Promise<{ id: string }> {
  const data = await linearGraphql<{
    commentCreate: { success: boolean; comment?: { id: string } };
  }>(
    opts.apiKey,
    `mutation($input: CommentCreateInput!) {
      commentCreate(input: $input) {
        success
        comment { id }
      }
    }`,
    { input: { issueId: opts.issueId, body: opts.body } },
    opts.fetch,
  );
  if (!data.commentCreate?.success || !data.commentCreate.comment?.id) {
    throw new Error("Linear commentCreate failed");
  }
  return { id: data.commentCreate.comment.id };
}
