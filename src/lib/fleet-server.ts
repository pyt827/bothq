import { findOwnedActiveRepos } from "@/lib/auth-guards";
import {
  type FleetVariableName,
  pickFleetVariables,
} from "@/lib/fleet";
import {
  getInstallationAccessToken,
  GithubApiError,
  listRepoVariables,
} from "@/lib/github-app";

export interface FleetRepoRow {
  repoId: string;
  fullName: string;
  defaultBranch: string;
  isPrivate: boolean;
  variables: Partial<Record<FleetVariableName, string>>;
  error: string | null;
}

export async function loadUserFleetRows(
  userId: string
): Promise<FleetRepoRow[]> {
  const repos = await findOwnedActiveRepos(userId);

  return Promise.all(
    repos.map(async (repo): Promise<FleetRepoRow> => {
      try {
        const token = await getInstallationAccessToken(
          repo.installation.installationId
        );
        const rawVars = await listRepoVariables(token, repo.owner, repo.name);
        return {
          repoId: repo.id,
          fullName: repo.fullName,
          defaultBranch: repo.defaultBranch,
          isPrivate: repo.isPrivate,
          variables: pickFleetVariables(rawVars),
          error: null,
        };
      } catch (error) {
        const message =
          error instanceof GithubApiError
            ? `Unable to read Actions variables (HTTP ${error.status})`
            : "Unable to read Actions variables";
        return {
          repoId: repo.id,
          fullName: repo.fullName,
          defaultBranch: repo.defaultBranch,
          isPrivate: repo.isPrivate,
          variables: {},
          error: message,
        };
      }
    })
  );
}
