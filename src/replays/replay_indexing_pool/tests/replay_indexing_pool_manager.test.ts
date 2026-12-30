import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createReplayIndexingPool } from "../replay_indexing_pool";
import { ReplayIndexingPoolManager } from "../replay_indexing_pool_manager";

vi.mock("../replay_indexing_pool", () => ({ createReplayIndexingPool: vi.fn() }));

const aPoolWith = (initialize: () => Promise<void>) =>
  ({
    initialize,
    parseReplayFileBatch: async (_folder: string, filenames: string[]) =>
      filenames.map((filename) => ({ success: false, filename, error: "not parsed" })),
    terminate: async () => undefined,
  } as unknown as ReturnType<typeof createReplayIndexingPool>);

describe("replay indexing pool manager", () => {
  const createPool = vi.mocked(createReplayIndexingPool);
  let manager: ReplayIndexingPoolManager;

  beforeEach(() => {
    createPool.mockReset();
    manager = new ReplayIndexingPoolManager();
  });

  afterEach(async () => {
    await manager.terminate();
  });

  it("should share a pool that is still starting between overlapping calls", async () => {
    let finishStarting = () => {};
    const started = new Promise<void>((resolve) => {
      finishStarting = resolve;
    });
    createPool.mockImplementation(() => aPoolWith(() => started));

    const first = manager.parseReplayFileBatch("folder", ["a.slp"]);
    const second = manager.parseReplayFileBatch("folder", ["b.slp"]);
    finishStarting();
    const [firstResults, secondResults] = await Promise.all([first, second]);

    expect(firstResults.map((r) => r.filename)).toEqual(["a.slp"]);
    expect(secondResults.map((r) => r.filename)).toEqual(["b.slp"]);
    expect(createPool).toHaveBeenCalledTimes(1);
  });

  it("should start a new pool after a failed start", async () => {
    createPool.mockReturnValueOnce(aPoolWith(() => Promise.reject(new Error("no workers"))));
    createPool.mockReturnValueOnce(aPoolWith(() => Promise.resolve()));

    await expect(manager.parseReplayFileBatch("folder", ["a.slp"])).rejects.toThrow("no workers");

    const results = await manager.parseReplayFileBatch("folder", ["a.slp"]);
    expect(results.map((r) => r.filename)).toEqual(["a.slp"]);
  });
});
