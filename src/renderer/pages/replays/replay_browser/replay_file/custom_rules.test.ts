import type { GameInfo } from "@replays/types";
import { GameMode, ItemSpawnType, TimerType } from "@slippi/slippi-js";
import { describe, expect, it } from "vitest";

import { aMockGameWith, aMockPlayerWith } from "@/services/replay/mocks";

import { getCustomRules } from "./custom_rules";

const vsGame = (opts: Partial<GameInfo> = {}) => aMockGameWith({ mode: GameMode.VS, ...opts });
const onlineGame = (opts: Partial<GameInfo> = {}) => aMockGameWith({ mode: GameMode.ONLINE, ...opts });

const playersWithStocks = (...stocks: (number | undefined)[]) =>
  stocks.map((startStocks, playerIndex) => aMockPlayerWith({ playerIndex, startStocks }));

describe("getCustomRules", () => {
  it("finds nothing in standard singles and teams games", () => {
    for (const isTeams of [false, true]) {
      expect(getCustomRules(vsGame({ isTeams }))).toEqual([]);
      expect(getCustomRules(onlineGame({ isTeams }))).toEqual([]);
    }
  });

  it.each<[string, Partial<GameInfo>, ReturnType<typeof getCustomRules>]>([
    ["time mode", { inGameMode: 0 }, [{ type: "inGameMode", mode: "time" }]],
    ["coin mode", { inGameMode: 64 }, [{ type: "inGameMode", mode: "coin" }]],
    ["bonus mode", { inGameMode: 96 }, [{ type: "inGameMode", mode: "bonus" }]],
    ["fewer stocks", { players: playersWithStocks(1, 1) }, [{ type: "stocks", stocks: [1] }]],
    ["more stocks", { players: playersWithStocks(5, 5) }, [{ type: "stocks", stocks: [5] }]],
    ["a shorter timer", { startingTimerSeconds: 180 }, [{ type: "timer", seconds: 180 }]],
    ["a longer timer", { startingTimerSeconds: 600 }, [{ type: "timer", seconds: 600 }]],
    ["no timer", { timerType: TimerType.NONE }, [{ type: "noTimer" }]],
    ["a count-up timer", { timerType: TimerType.INCREASING }, [{ type: "countUpTimer" }]],
    ["items", { itemSpawnBehavior: ItemSpawnType.VERY_LOW }, [{ type: "itemsOn" }]],
    ["friendly fire off", { isTeams: true, friendlyFireEnabled: false }, [{ type: "friendlyFireOff" }]],
    ["another damage ratio", { damageRatio: 0.5 }, [{ type: "damageRatio", ratio: 0.5 }]],
  ])("finds %s in VS", (_name, opts, expected) => {
    expect(getCustomRules(vsGame(opts))).toEqual(expected);
  });

  it("ignores low stocks and a short timer online", () => {
    expect(getCustomRules(onlineGame({ players: playersWithStocks(1, 2), startingTimerSeconds: 180 }))).toEqual([]);
  });

  it("finds higher stocks and a longer timer online", () => {
    expect(getCustomRules(onlineGame({ players: playersWithStocks(5, 5), startingTimerSeconds: 600 }))).toEqual([
      { type: "stocks", stocks: [5] },
      { type: "timer", seconds: 600 },
    ]);
  });

  it("finds items online", () => {
    expect(getCustomRules(onlineGame({ itemSpawnBehavior: ItemSpawnType.HIGH }))).toEqual([{ type: "itemsOn" }]);
  });

  it("ignores friendly fire in singles", () => {
    expect(getCustomRules(vsGame({ isTeams: false, friendlyFireEnabled: false }))).toEqual([]);
  });

  it("lists the distinct stock counts in port order", () => {
    const players = [
      aMockPlayerWith({ playerIndex: 2, startStocks: 3 }),
      aMockPlayerWith({ playerIndex: 0, startStocks: 4 }),
      aMockPlayerWith({ playerIndex: 1, startStocks: 4 }),
    ];
    expect(getCustomRules(vsGame({ players }))).toEqual([{ type: "stocks", stocks: [4, 3] }]);
  });

  it("skips players with an unknown stock count", () => {
    expect(getCustomRules(vsGame({ players: playersWithStocks(undefined, 4) }))).toEqual([]);
    expect(getCustomRules(vsGame({ players: playersWithStocks(undefined, 1) }))).toEqual([
      { type: "stocks", stocks: [1] },
    ]);
  });

  it.each<[string, Partial<GameInfo>]>([
    ["in-game mode", { inGameMode: undefined }],
    ["timer type", { timerType: undefined, startingTimerSeconds: 180 }],
    ["timer seconds", { startingTimerSeconds: undefined }],
    ["friendly fire", { isTeams: true, friendlyFireEnabled: undefined }],
    ["damage ratio", { damageRatio: undefined }],
    ["unlisted timer type", { timerType: 1, startingTimerSeconds: 180 }],
  ])("finds nothing for an unknown %s", (_name, opts) => {
    expect(getCustomRules(vsGame(opts))).toEqual([]);
  });

  it("does not list stocks in time mode", () => {
    expect(getCustomRules(vsGame({ inGameMode: 0, players: playersWithStocks(1, 1) }))).toEqual([
      { type: "inGameMode", mode: "time" },
    ]);
  });

  it.each([GameMode.HOME_RUN_CONTEST, GameMode.TARGET_TEST, undefined])("does not judge mode %s", (mode) => {
    expect(getCustomRules(aMockGameWith({ mode, players: playersWithStocks(1) }))).toEqual([]);
  });

  it("does not judge a VS sudden death", () => {
    expect(getCustomRules(vsGame({ minorScene: 3, players: playersWithStocks(1, 1) }))).toEqual([]);
  });

  it("does not judge a game whose settings were not read", () => {
    expect(getCustomRules(vsGame({ itemSpawnBehavior: undefined, players: playersWithStocks(1, 1) }))).toEqual([]);
  });
});
