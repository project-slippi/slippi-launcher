import { exists } from "@common/exists";
import type { GameInfo } from "@replays/types";
import { GameMode, ItemSpawnType, TimerType } from "@slippi/slippi-js";

export type CustomRule =
  | { type: "inGameMode"; mode: "time" | "coin" | "bonus" }
  | { type: "stocks"; stocks: number[] }
  | { type: "timer"; seconds: number }
  | { type: "noTimer" }
  | { type: "countUpTimer" }
  | { type: "itemsOn" }
  | { type: "friendlyFireOff" }
  | { type: "damageRatio"; ratio: number };

const STANDARD_STOCKS = 4;
const STANDARD_TIMER_SECONDS = 8 * 60;
const STANDARD_DAMAGE_RATIO = 1;
const SUDDEN_DEATH_SCENE = 3;

const NON_STOCK_MODES: Partial<Record<number, "time" | "coin" | "bonus">> = {
  0: "time",
  64: "coin",
  96: "bonus",
};

/** An empty result means no known difference, not that the rules were standard. */
export function getCustomRules(game: GameInfo): CustomRule[] {
  const isOnline = game.mode === GameMode.ONLINE;
  if (!isOnline && game.mode !== GameMode.VS) {
    return [];
  }

  const settingsWereRead = game.itemSpawnBehavior !== undefined;
  if (!settingsWereRead) {
    return [];
  }

  // Melee itself starts sudden death after a tie, with 1 stock
  if (!isOnline && game.minorScene === SUDDEN_DEATH_SCENE) {
    return [];
  }

  // Normal netplay lowers stocks and time (ranked tiebreaks, restarts after a desync),
  // so online only a higher value proves custom rules.
  const isCustomValue = (value: number, standard: number) => (isOnline ? value > standard : value !== standard);

  const rules: CustomRule[] = [];

  const mode = game.inGameMode === undefined ? undefined : NON_STOCK_MODES[game.inGameMode];
  if (mode) {
    rules.push({ type: "inGameMode", mode });
  } else {
    const stocks = [...game.players]
      .sort((a, b) => a.port - b.port)
      .map((player) => player.startStocks)
      .filter(exists);
    if (stocks.some((count) => isCustomValue(count, STANDARD_STOCKS))) {
      rules.push({ type: "stocks", stocks: [...new Set(stocks)] });
    }
  }

  switch (game.timerType) {
    case TimerType.NONE:
      rules.push({ type: "noTimer" });
      break;
    case TimerType.INCREASING:
      rules.push({ type: "countUpTimer" });
      break;
    case TimerType.DECREASING: {
      const seconds = game.startingTimerSeconds;
      if (seconds !== undefined && isCustomValue(seconds, STANDARD_TIMER_SECONDS)) {
        rules.push({ type: "timer", seconds });
      }
      break;
    }
  }

  if (game.itemSpawnBehavior !== ItemSpawnType.OFF) {
    rules.push({ type: "itemsOn" });
  }

  if (game.isTeams && game.friendlyFireEnabled === false) {
    rules.push({ type: "friendlyFireOff" });
  }

  if (game.damageRatio !== undefined && game.damageRatio !== STANDARD_DAMAGE_RATIO) {
    rules.push({ type: "damageRatio", ratio: game.damageRatio });
  }

  return rules;
}
