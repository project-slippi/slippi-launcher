import { FileRepository } from "@database/repositories/file_repository";
import { GameRepository } from "@database/repositories/game_repository";
import type { Database } from "@database/schema";
import { initTestDb } from "@database/tests/init_test_db";
import { aMockFileWith, aMockGameWith } from "@database/tests/mocks";
import { GameMode } from "@slippi/slippi-js/node";
import { mkdtemp, rm, writeFile } from "fs/promises";
import type { Kysely } from "kysely";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { ParseFileResult } from "../../replay_indexing_pool/replay_indexing.worker";
import type { ReplayIndexingPoolManager } from "../../replay_indexing_pool/replay_indexing_pool_manager";
import { DatabaseReplayProvider } from "../database_replay_provider";

const RULES = {
  inGameMode: 32,
  friendlyFireEnabled: false,
  itemSpawnBehavior: 2,
  damageRatio: 1.5,
  minorScene: 2,
};

const NO_RULES = {
  inGameMode: undefined,
  friendlyFireEnabled: undefined,
  itemSpawnBehavior: undefined,
  damageRatio: undefined,
  minorScene: undefined,
};

describe("replay game rules", () => {
  let db: Kysely<Database>;
  let provider: DatabaseReplayProvider;
  let tmpDir: string;
  let readFiles: string[];
  let unreadableFiles: Set<string>;
  let poolError: Error | undefined;
  let beforeParse: (() => Promise<void>) | undefined;

  const parse = (filename: string): ParseFileResult => {
    readFiles.push(filename);
    if (unreadableFiles.has(filename)) {
      return { success: false, filename, error: "corrupt file" };
    }
    return {
      success: true,
      filename,
      data: {
        filename,
        sizeBytes: 0,
        birthTime: undefined,
        metadata: undefined,
        winnerIndices: [],
        settings: {
          gameMode: GameMode.ONLINE,
          inGameMode: RULES.inGameMode,
          friendlyFireEnabled: RULES.friendlyFireEnabled,
          itemSpawnBehavior: RULES.itemSpawnBehavior,
          gameInfoBlock: { damageRatio: RULES.damageRatio },
          scene: RULES.minorScene,
          players: [{ playerIndex: 0, port: 1 }],
        } as any,
      },
    };
  };

  const workerPool = {
    getPoolSize: () => 1,
    parseReplayFile: async (_folder: string, filename: string) => parse(filename),
    parseReplayFileBatch: async (_folder: string, filenames: string[]) => {
      if (poolError) {
        throw poolError;
      }
      await beforeParse?.();
      return filenames.map(parse);
    },
  } as unknown as ReplayIndexingPoolManager;

  beforeEach(async () => {
    db = await initTestDb();
    provider = new DatabaseReplayProvider(db, workerPool);
    tmpDir = await mkdtemp(path.join(os.tmpdir(), "game-rules-"));
    readFiles = [];
    unreadableFiles = new Set();
    poolError = undefined;
    beforeParse = undefined;
  });

  afterEach(async () => {
    await db.destroy();
    await rm(tmpDir, { recursive: true, force: true });
  });

  const addFile = async (name: string, folder = tmpDir) => {
    await writeFile(path.join(folder, name), "");
  };

  const addIndexedGame = async (name: string, mode: GameMode = GameMode.ONLINE, folder = tmpDir) => {
    const { _id: fileId } = await FileRepository.insertFile(db, aMockFileWith({ folder, name }));
    await GameRepository.insertGame(db, aMockGameWith(fileId, { mode }));
  };

  const search = async (folder: string | undefined = tmpDir) => {
    const { files } = await provider.searchReplays(folder, 50);
    return Object.fromEntries(files.map((file) => [file.fileName, file.game]));
  };

  it("stores the rules of new files", async () => {
    await addFile("new.slp");

    expect((await search())["new.slp"]).toMatchObject(RULES);
  });

  it("fills in and saves missing rules, and does not read the file again", async () => {
    await addFile("old.slp");
    await addIndexedGame("old.slp");

    expect((await search())["old.slp"]).toMatchObject(RULES);
    expect((await search())["old.slp"]).toMatchObject(RULES);
    expect(readFiles).toEqual(["old.slp"]);
  });

  it("leaves the rules unknown for a file that fails to parse", async () => {
    await addFile("bad.slp");
    await addFile("good.slp");
    await addIndexedGame("bad.slp");
    await addIndexedGame("good.slp");
    unreadableFiles.add("bad.slp");

    const games = await search();

    expect(games["bad.slp"]).toMatchObject(NO_RULES);
    expect(games["good.slp"]).toMatchObject(RULES);
  });

  it("reads a file again after a failed read", async () => {
    await addFile("old.slp");
    await addIndexedGame("old.slp");
    unreadableFiles.add("old.slp");
    await search();
    unreadableFiles.clear();

    expect((await search())["old.slp"]).toMatchObject(RULES);
  });

  it("does not overwrite the rules of a newer game that got the id of a deleted one", async () => {
    await addFile("old.slp");
    await addIndexedGame("old.slp");
    const replaceGame = async () => {
      await db.deleteFrom("file").execute();
      const { _id: fileId } = await FileRepository.insertFile(db, aMockFileWith({ folder: tmpDir, name: "new.slp" }));
      await GameRepository.insertGame(db, aMockGameWith(fileId, { mode: GameMode.ONLINE, item_spawn: 255 }));
    };
    beforeParse = replaceGame;

    await search();

    const games = await db.selectFrom("game").select(["_id", "item_spawn"]).execute();
    expect(games).toEqual([{ _id: 1, item_spawn: 255 }]);
  });

  it("still returns the page when the worker pool fails", async () => {
    await addFile("old.slp");
    await addIndexedGame("old.slp");
    poolError = new Error("pool failed");

    expect((await search())["old.slp"]).toMatchObject(NO_RULES);
  });

  it("does not read files from a missing folder", async () => {
    const missingFolder = path.join(tmpDir, "missing");
    await addIndexedGame("gone.slp", GameMode.ONLINE, missingFolder);

    expect((await search(missingFolder))["gone.slp"]).toMatchObject(NO_RULES);
    expect(readFiles).toEqual([]);
  });

  it("does not read a Home-Run Contest", async () => {
    await addFile("homerun.slp");
    await addIndexedGame("homerun.slp", GameMode.HOME_RUN_CONTEST);

    expect((await search())["homerun.slp"]).toMatchObject(NO_RULES);
    expect(readFiles).toEqual([]);
  });

  it("fills in rows from several folders", async () => {
    const otherDir = await mkdtemp(path.join(tmpDir, "other-"));
    await addFile("a.slp");
    await addFile("b.slp", otherDir);
    await addIndexedGame("a.slp", GameMode.VS);
    await addIndexedGame("b.slp", GameMode.ONLINE, otherDir);

    const { files } = await provider.searchReplays(undefined, 50);

    expect(files).toHaveLength(2);
    files.forEach((file) => expect(file.game).toMatchObject(RULES));
  });
});
