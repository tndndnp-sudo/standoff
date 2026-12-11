import { test } from "node:test";
import assert from "node:assert/strict";
import { getBestMove } from "../src/engine.js";

test("stockfish returns a legal best move from startpos", async () => {
  const fen = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
  const { bestmove } = await getBestMove(fen, { depth: 8 });
  assert.match(bestmove, /^[a-h][1-8][a-h][1-8][qrbn]?$/);
}, { timeout: 30000 });
