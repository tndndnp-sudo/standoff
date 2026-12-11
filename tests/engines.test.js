import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ENGINES, engineLabel, findEngine, clampElo, UCI_ELO_SOURCE,
  emptyFairPlay, recordOpponentMove, fairPlayView,
} from "../src/engines.js";
import { piecesToMap, inferUciFromMaps } from "../src/boardReader.js";

test("15 engine presets", () => {
  assert.equal(ENGINES.length, 15);
});

test("limited elo inside observed UCI range", () => {
  for (const e of ENGINES) {
    if (!e.limitStrength) {
      assert.equal(e.elo, null);
      continue;
    }
    assert.ok(e.elo >= UCI_ELO_SOURCE.min && e.elo <= UCI_ELO_SOURCE.max);
  }
});

test("labels", () => {
  assert.equal(engineLabel(findEngine("sf-1600")), "Stockfish 19 · 1600 Elo");
  assert.equal(engineLabel(findEngine("sf-full")), "Stockfish 19 · uncapped");
});

test("clampElo", () => {
  assert.equal(clampElo(1000), 1320);
  assert.equal(clampElo(4000), 3190);
  assert.equal(clampElo(2000), 2000);
});

test("fair play high correlation disclaimer", () => {
  let s = emptyFairPlay();
  for (let i = 0; i < 10; i++) s = recordOpponentMove(s, "e2e4", ["e2e4", "d2d4"]);
  const v = fairPlayView(s);
  assert.equal(v.key, "high");
  assert.equal(v.top1Rate, 1);
  assert.match(v.text, /не доказательство/);
});

test("infer quiet move", () => {
  const a = piecesToMap([
    { color: "w", type: "p", square: "e2" },
    { color: "w", type: "k", square: "e1" },
    { color: "b", type: "k", square: "e8" },
  ]).map;
  const b = piecesToMap([
    { color: "w", type: "p", square: "e4" },
    { color: "w", type: "k", square: "e1" },
    { color: "b", type: "k", square: "e8" },
  ]).map;
  assert.equal(inferUciFromMaps(a, b), "e2e4");
});

test("infer capture", () => {
  const a = piecesToMap([
    { color: "w", type: "n", square: "f3" },
    { color: "b", type: "p", square: "e5" },
    { color: "w", type: "k", square: "e1" },
    { color: "b", type: "k", square: "e8" },
  ]).map;
  const b = piecesToMap([
    { color: "w", type: "n", square: "e5" },
    { color: "w", type: "k", square: "e1" },
    { color: "b", type: "k", square: "e8" },
  ]).map;
  assert.equal(inferUciFromMaps(a, b), "f3e5");
});
