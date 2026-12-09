// Stockfish 19 lite-single strength presets.
// Elo numbers are UCI_Elo spin values from a live `uci` dump of stockfish@19.0.1
// lite-single in this repo (option UCI_Elo min 1320 max 3190).
// Uncapped preset disables UCI_LimitStrength; Elo is unknown (not a UCI_Elo value).

export const UCI_ELO_SOURCE = {
  package: "stockfish@19.0.1",
  flavor: "lite-single",
  option: "UCI_Elo",
  min: 1320,
  max: 3190,
  observedVia: "uci dump in this workspace",
};

export const ENGINES = [
  { id: "sf-1320", name: "Stockfish 19", elo: 1320, limitStrength: true },
  { id: "sf-1400", name: "Stockfish 19", elo: 1400, limitStrength: true },
  { id: "sf-1500", name: "Stockfish 19", elo: 1500, limitStrength: true },
  { id: "sf-1600", name: "Stockfish 19", elo: 1600, limitStrength: true },
  { id: "sf-1700", name: "Stockfish 19", elo: 1700, limitStrength: true },
  { id: "sf-1800", name: "Stockfish 19", elo: 1800, limitStrength: true },
  { id: "sf-1900", name: "Stockfish 19", elo: 1900, limitStrength: true },
  { id: "sf-2000", name: "Stockfish 19", elo: 2000, limitStrength: true },
  { id: "sf-2200", name: "Stockfish 19", elo: 2200, limitStrength: true },
  { id: "sf-2400", name: "Stockfish 19", elo: 2400, limitStrength: true },
  { id: "sf-2600", name: "Stockfish 19", elo: 2600, limitStrength: true },
  { id: "sf-2800", name: "Stockfish 19", elo: 2800, limitStrength: true },
  { id: "sf-3000", name: "Stockfish 19", elo: 3000, limitStrength: true },
  { id: "sf-3190", name: "Stockfish 19", elo: 3190, limitStrength: true },
  { id: "sf-full", name: "Stockfish 19", elo: null, limitStrength: false, eloLabel: "uncapped" },
];

export function engineLabel(e) {
  if (!e) return "unknown";
  if (e.limitStrength && Number.isInteger(e.elo)) return `${e.name} · ${e.elo} Elo`;
  return `${e.name} · uncapped`;
}

export function findEngine(id) {
  return ENGINES.find((x) => x.id === id) ?? null;
}

export function clampElo(elo) {
  if (!Number.isInteger(elo)) return null;
  if (elo < UCI_ELO_SOURCE.min) return UCI_ELO_SOURCE.min;
  if (elo > UCI_ELO_SOURCE.max) return UCI_ELO_SOURCE.max;
  return elo;
}

/**
 * Fair-play heuristic: share of opponent moves that matched engine PV.
 * NOT a cheat verdict.
 */
export function emptyFairPlay() {
  return { n: 0, top1: 0, top3: 0 };
}

export function recordOpponentMove(state, opponentUci, pvUcis) {
  const next = { n: state.n + 1, top1: state.top1, top3: state.top3 };
  const list = Array.isArray(pvUcis) ? pvUcis.filter(Boolean) : [];
  if (opponentUci && opponentUci === list[0]) next.top1 += 1;
  if (opponentUci && list.slice(0, 3).includes(opponentUci)) next.top3 += 1;
  return next;
}

export function fairPlayView(state) {
  const n = state.n;
  const r1 = n ? state.top1 / n : 0;
  const r3 = n ? state.top3 / n : 0;
  let key = "low-sample";
  let text = "мало ходов для оценки";
  if (n >= 8 && r1 >= 0.85) {
    key = "high";
    text = "высокая корреляция с движком — это не доказательство чита";
  } else if (n >= 8 && r1 >= 0.55) {
    key = "mid";
    text = "средняя корреляция с движком";
  } else if (n >= 8) {
    key = "low";
    text = "низкая корреляция с движком";
  }
  return {
    n,
    top1Rate: r1,
    top3Rate: r3,
    key,
    text,
  };
}
