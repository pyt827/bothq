import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  deactivateRemovedReposForInstallation,
  syncInstallationRepos,
} from "@/lib/sync";

const { mockUpsertManagedRepo, mockUpdateManyManagedRepo } = vi.hoisted(() => ({
  mockUpsertManagedRepo: vi.fn(),
  mockUpdateManyManagedRepo: vi.fn(),
}));

vi.mock("@/lib/db", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db")>();
  return {
    ...actual,
    getDb: () => ({
      managedRepo: {
        upsert: mockUpsertManagedRepo,
        updateMany: mockUpdateManyManagedRepo,
      },
    }),
  };
});

describe("installation repository authorization cleanup", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("deactivates repos no longer present in the installation repository list during syncInstallationRepos", async () => {
    mockUpsertManagedRepo.mockResolvedValueOnce({
      id: "repo_db_1",
      githubRepoId: BigInt(101),
    });
    mockUpdateManyManagedRepo.mockResolvedValueOnce({ count: 2 });

    const result = await syncInstallationRepos("inst_db_1", BigInt(999), [
      {
        id: 101,
        name: "web-app",
        full_name: "acme/web-app",
        private: true,
        default_branch: "main",
        owner: { login: "acme" },
      },
    ]);

    expect(result.activeRepoIds).toEqual(["repo_db_1"]);
    expect(result.deactivatedCount).toBe(2);
    expect(mockUpdateManyManagedRepo).toHaveBeenCalledWith({
      where: {
        installationId: "inst_db_1",
        isActive: true,
        githubRepoId: { notIn: [BigInt(101)] },
      },
      data: { isActive: false },
    });
  });

  it("deactivates all active repos for an installation when remote list becomes empty", async () => {
    mockUpdateManyManagedRepo.mockResolvedValueOnce({ count: 3 });

    const result = await syncInstallationRepos("inst_db_2", BigInt(888), []);
    expect(result.activeRepoIds).toEqual([]);
    expect(result.deactivatedCount).toBe(3);
    expect(mockUpdateManyManagedRepo).toHaveBeenCalledWith({
      where: {
        installationId: "inst_db_2",
        isActive: true,
      },
      data: { isActive: false },
    });
  });

  it("deactivates explicitly removed repos on installation_repositories removed webhook", async () => {
    mockUpdateManyManagedRepo.mockResolvedValueOnce({ count: 1 });

    const count = await deactivateRemovedReposForInstallation("inst_db_1", [
      202,
      303,
    ]);
    expect(count).toBe(1);
    expect(mockUpdateManyManagedRepo).toHaveBeenCalledWith({
      where: {
        installationId: "inst_db_1",
        githubRepoId: { in: [BigInt(202), BigInt(303)] },
        isActive: true,
      },
      data: { isActive: false },
    });
  });
});
