import type { Kysely } from "kysely";

export async function up(db: Kysely<any>): Promise<void> {
  await db.schema.alterTable("game").addColumn("in_game_mode", "integer").execute();
  await db.schema.alterTable("game").addColumn("friendly_fire", "integer").execute();
  await db.schema.alterTable("game").addColumn("item_spawn", "integer").execute();
  await db.schema.alterTable("game").addColumn("damage_ratio", "real").execute();
  await db.schema.alterTable("game").addColumn("minor_scene", "integer").execute();
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.alterTable("game").dropColumn("in_game_mode").execute();
  await db.schema.alterTable("game").dropColumn("friendly_fire").execute();
  await db.schema.alterTable("game").dropColumn("item_spawn").execute();
  await db.schema.alterTable("game").dropColumn("damage_ratio").execute();
  await db.schema.alterTable("game").dropColumn("minor_scene").execute();
}
