import { test } from "node:test";
import assert from "node:assert/strict";
import { isUserTurn, validateEngineMove, preflight, humanDelay } from "../src/autoplay.js";

const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

test("isUserTurn", () => {
  assert.equal(isUserTurn(START, "w"), true);
  assert.equal(isUserTurn(START, "b"), false);
});

test("validate legal move", () => {
  const v = validateEngineMove(START, "e2e4");
  assert.equal(v.ok, true);
});

test("validate illegal move rejected", () => {
  const v = validateEngineMove(START, "e2e5");
  assert.equal(v.ok, false);
});

test("preflight blocks when not user turn", () => {
  const r = preflight({ fen: START, userColor: "b", uci: "e2e4", enabled: true });
  assert.equal(r.ok, false);
});

test("preflight ok", () => {
  const r = preflight({ fen: START, userColor: "w", uci: "e2e4", enabled: true });
  assert.equal(r.ok, true);
  assert.equal(r.from, "e2");
  assert.equal(r.to, "e4");
});

test("humanDelay deterministic with injected rand", () => {
  assert.equal(humanDelay(1000, () => 0), 1000);
  assert.equal(humanDelay(1000, () => 0.5), 1400);
});
