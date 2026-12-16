export const DEFAULT_MANIFEST_APP_NAME = "BotHQ Cloud";

export interface GithubAppManifest {
  name: string;
  url: string;
  hook_attributes: {
    url: string;
    active: boolean;
  };
  redirect_url: string;
  callback_urls: string[];
  setup_url: string;
  setup_on_update: boolean;
  request_oauth_on_install: boolean;
  public: boolean;
  default_permissions: {
    actions: "read";
    actions_variables: "write";
    administration: "read";
    checks: "read";
    contents: "write";
    issues: "write";
    metadata: "read";
    pull_requests: "write";
    statuses: "read";
    workflows: "write";
  };
  default_events: [
    "issues",
    "issue_comment",
    "pull_request",
    "pull_request_review",
    "workflow_run",
  ];
}

export interface ManifestPermissionItem {
  key: keyof GithubAppManifest["default_permissions"];
  label: string;
  access: "read" | "write";
  purpose: string;
}

export const MANIFEST_PERMISSIONS: readonly ManifestPermissionItem[] = [
  {
    key: "actions",
    label: "Actions",
    access: "read",
    purpose: "Observe workflow runs and agent job status",
  },
  {
    key: "actions_variables",
    label: "Actions Variables",
    access: "write",
    purpose: "Sync non-secret model and policy configuration variables",
  },
  {
    key: "administration",
    label: "Administration",
    access: "read",
    purpose: "Verify repository collaborators and branch settings",
  },
  {
    key: "checks",
    label: "Checks",
    access: "read",
    purpose: "Read CI check suites and agent verification status",
  },
  {
    key: "contents",
    label: "Contents",
    access: "write",
    purpose: "Prepare agent rules and workflow scaffolding in future flows",
  },
  {
    key: "issues",
    label: "Issues",
    access: "write",
    purpose: "Read issues, labels, and update board workflow transitions",
  },
  {
    key: "metadata",
    label: "Metadata",
    access: "read",
    purpose: "Required baseline permission to list repositories",
  },
  {
    key: "pull_requests",
    label: "Pull Requests",
    access: "write",
    purpose: "Track PR review states, branches, and agent rounds",
  },
  {
    key: "statuses",
    label: "Commit Statuses",
    access: "read",
    purpose: "Inspect commit verification statuses on PR branches",
  },
  {
    key: "workflows",
    label: "Workflows",
    access: "write",
    purpose: "Install or update agent dispatch workflow templates",
  },
] as const;

export const MANIFEST_EVENTS = [
  "issues",
  "issue_comment",
  "pull_request",
  "pull_request_review",
  "workflow_run",
] as const;

export function buildGithubAppManifest(
  baseUrl: string,
  appName: string = DEFAULT_MANIFEST_APP_NAME
): GithubAppManifest {
  const normalizedBaseUrl = baseUrl.trim().replace(/\/+$/, "");
  const normalizedAppName = appName.trim() || DEFAULT_MANIFEST_APP_NAME;

  return {
    name: normalizedAppName,
    url: normalizedBaseUrl,
    hook_attributes: {
      url: `${normalizedBaseUrl}/api/webhooks/github`,
      active: true,
    },
    redirect_url: `${normalizedBaseUrl}/setup/callback`,
    callback_urls: [`${normalizedBaseUrl}/api/auth/github/callback`],
    setup_url: `${normalizedBaseUrl}/api/github/install/callback`,
    setup_on_update: true,
    request_oauth_on_install: true,
    public: true,
    default_permissions: {
      actions: "read",
      actions_variables: "write",
      administration: "read",
      checks: "read",
      contents: "write",
      issues: "write",
      metadata: "read",
      pull_requests: "write",
      statuses: "read",
      workflows: "write",
    },
    default_events: [
      "issues",
      "issue_comment",
      "pull_request",
      "pull_request_review",
      "workflow_run",
    ],
  };
}
