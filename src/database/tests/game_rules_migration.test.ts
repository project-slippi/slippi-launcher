import { FileRepository } from "@database/repositories/file_repository";
import { GameRepository } from "@database/repositories/game_repository";
import { PlayerRepository } from "@database/repositories/player_repository";
import type { Database } from "@database/schema";
import Sqlite from "better-sqlite3";
import { promises as fs } from "fs";
import { FileMigrationProvider, Kysely, Migrator, SqliteDialect } from "kysely";
import path from "path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import webpackPaths from "../../../.erb/configs/webpack.paths";
import { ESMCompatibleMigrationProvider } from "./esm_migration_provider";
import { aMockFileWith, aMockGameWith, aMockPlayerWith } from "./mocks";

describe("game rules migration", () => {
  let db: Kysely<Database>;
  let migrator: Migrator;

  beforeEach(() => {
    db = new Kysely<Database>({
      dialect: new SqliteDialect({ database: new Sqlite(":memory:") }),
    });
    const migrationFolder = webpackPaths.distMigrationsPath;
    const provider =
      process.platform === "win32"
        ? new ESMCompatibleMigrationProvider(migrationFolder)
        : new FileMigrationProvider({ fs, path, migrationFolder });
    migrator = new Migrator({ db, provider });
  });

  afterEach(async () => {
    await db.destroy();
  });

  it("keeps existing rows and leaves the new columns NULL", async () => {
    const initial = await migrator.migrateTo("20231030T2041_initial");
    expect(initial.error).toBeUndefined();

    const file = await FileRepository.insertFile(db, aMockFileWith());
    const game = await GameRepository.insertGame(db, aMockGameWith(file._id));
    await PlayerRepository.insertPlayer(db, aMockPlayerWith(game._id));
    const playersBefore = await db.selectFrom("player").selectAll().execute();

    const latest = await migrator.migrateToLatest();
    expect(latest.error).toBeUndefined();

    expect(await db.selectFrom("file").selectAll().execute()).toEqual([file]);
    expect(await db.selectFrom("player").selectAll().execute()).toEqual(playersBefore);
    expect(await db.selectFrom("game").selectAll().execute()).toEqual([
      {
        ...game,
        in_game_mode: null,
        friendly_fire: null,
        item_spawn: null,
        damage_ratio: null,
        minor_scene: null,
      },
    ]);
  });
});
