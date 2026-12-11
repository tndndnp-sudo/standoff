// Stockfish UCI wrapper.
// Node: uses the `stockfish` npm package (lite-single, no cross-origin isolation needed).
// Browser: the same engine files are loaded as a Worker from extension/stockfish/.
// This module provides the Node side (used by tests and the CLI) and the UCI
// command builders shared with the browser side.

import { createRequire } from "node:module";

export function uciPositionCommand(fen) {
  return `position fen ${fen}`;
}

export function uciGoCommand(depth = 12, movetimeMs = null) {
  if (movetimeMs) return `go movetime ${movetimeMs}`;
  return `go depth ${depth}`;
}

/**
 * Run Stockfish (Node) and return the best move in UCI notation.
 * @param {string} fen
 * @param {object} opts {depth?:number, movetimeMs?:number, engine?:string}
 * @returns {Promise<{bestmove:string, ponder:string|null, lines:string[]}>}
 */
export async function getBestMove(fen, opts = {}) {
  const depth = opts.depth ?? 12;
  const movetimeMs = opts.movetimeMs ?? null;
  const engineKind = opts.engine ?? "lite-single";
  const require = createRequire(import.meta.url);
  const initEngine = require("stockfish");

  return new Promise((resolve, reject) => {
    const lines = [];
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        try { engine.terminate(); } catch {}
        reject(new Error("engine timeout"));
      }
    }, 30000);

    const engine = initEngine(engineKind, (line) => {
      if (typeof line !== "string") return;
      lines.push(line);
      const m = line.match(/bestmove\s+(\S+)(?:\s+ponder\s+(\S+))?/);
      if (m) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        try { engine.terminate(); } catch {}
        resolve({ bestmove: m[1], ponder: m[2] ?? null, lines });
      }
    });

    engine.processCommand("uci");
    engine.processCommand(uciPositionCommand(fen));
    engine.processCommand(uciGoCommand(depth, movetimeMs));
  });
}
