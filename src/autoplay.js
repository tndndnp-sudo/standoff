// Autoplay decision logic (pure, testable).
// The content script owns DOM clicks; this module decides WHEN to play
// and validates the engine move before any click happens.

import { Chess } from "chess.js";
import { uciToSquares, buildFen } from "./boardReader.js";

/**
 * Is it the user's turn?
 * @param {string} fen - current position
 * @param {'w'|'b'} userColor
 */
export function isUserTurn(fen, userColor) {
  const parts = String(fen).split(" ");
  const turn = parts[1];
  return turn === userColor;
}

/**
 * Validate an engine UCI move against a FEN using chess.js.
 * Returns {ok, move} or {ok:false, reason}.
 */
export function validateEngineMove(fen, uci) {
  const parsed = uciToSquares(uci);
  if (!parsed) return { ok: false, reason: `bad UCI: ${uci}` };
  let chess;
  try {
    chess = new Chess(fen);
  } catch (e) {
    return { ok: false, reason: `bad FEN: ${e.message}` };
  }
  if (chess.isGameOver()) return { ok: false, reason: "game over" };
  const legal = chess.moves({ verbose: true });
  const match = legal.find(
    (m) => m.from === parsed.from && m.to === parsed.to &&
      (m.promotion ?? null) === parsed.promotion
  );
  if (!match) return { ok: false, reason: `illegal move ${uci} in ${fen}` };
  return { ok: true, move: match };
}

/**
 * Human-like delay between reading the board and clicking.
 * @param {number} baseMs - configured delay
 * @param {() => number} rand - random source (injectable for tests)
 */
export function humanDelay(baseMs, rand = Math.random) {
  const jitter = Math.floor(rand() * 800);
  return Math.max(0, baseMs) + jitter;
}

/**
 * Full pre-flight check before clicking.
 * @param {object} args {fen, userColor, uci, enabled}
 * @returns {{ok:boolean, reason?:string, from?:string, to?:string, promotion?:string|null}}
 */
export function preflight({ fen, userColor, uci, enabled }) {
  if (!enabled) return { ok: false, reason: "disabled" };
  if (!fen) return { ok: false, reason: "no FEN" };
  if (!uci) return { ok: false, reason: "no engine move" };
  if (userColor !== "w" && userColor !== "b") return { ok: false, reason: "no user color" };
  if (!isUserTurn(fen, userColor)) return { ok: false, reason: "not user turn" };
  const v = validateEngineMove(fen, uci);
  if (!v.ok) return v;
  const parsed = uciToSquares(uci);
  return { ok: true, from: parsed.from, to: parsed.to, promotion: parsed.promotion };
}

export { buildFen };
