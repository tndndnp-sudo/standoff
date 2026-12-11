import { test } from "node:test";
import assert from "node:assert/strict";
import {
  squareToCoords, coordsToSquare, piecesToMap, validatePosition,
  inferCastling, buildFen, uciToSquares, parseTransformToCoords,
} from "../src/boardReader.js";

test("square/coords roundtrip white orientation", () => {
  assert.deepEqual(squareToCoords("a1"), { x: 0, y: 7 });
  assert.deepEqual(squareToCoords("h8"), { x: 7, y: 0 });
  assert.equal(coordsToSquare(0, 7, "white"), "a1");
  assert.equal(coordsToSquare(7, 0, "white"), "h8");
});

test("coords flip for black orientation", () => {
  assert.equal(coordsToSquare(0, 0, "black"), "h1");
  assert.equal(coordsToSquare(7, 7, "black"), "a8");
});

test("startpos FEN", () => {
  const pieces = [];
  const back = ["r", "n", "b", "q", "k", "b", "n", "r"];
  const files = "abcdefgh";
  for (let f = 0; f < 8; f++) {
    pieces.push({ color: "w", type: back[f], square: files[f] + "1" });
    pieces.push({ color: "w", type: "p", square: files[f] + "2" });
    pieces.push({ color: "b", type: "p", square: files[f] + "7" });
    pieces.push({ color: "b", type: back[f], square: files[f] + "8" });
  }
  const { map, errors } = piecesToMap(pieces);
  assert.deepEqual(errors, []);
  assert.deepEqual(validatePosition(map), []);
  assert.equal(inferCastling(map), "KQkq");
  const fen = buildFen(map, { turn: "w" });
  assert.equal(fen, "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1");
});

test("uci parsing", () => {
  assert.deepEqual(uciToSquares("e2e4"), { from: "e2", to: "e4", promotion: null });
  assert.deepEqual(uciToSquares("e7e8q"), { from: "e7", to: "e8", promotion: "q" });
  assert.equal(uciToSquares("bad"), null);
  assert.equal(uciToSquares("e2e9"), null);
});

test("transform parsing percent", () => {
  assert.deepEqual(parseTransformToCoords("translate(0%, 0%)"), { x: 0, y: 0 });
  assert.deepEqual(parseTransformToCoords("translate(87.5%, 12.5%)"), { x: 7, y: 1 });
  assert.deepEqual(parseTransformToCoords("translate3d(50%, 25%, 0px)"), { x: 4, y: 2 });
});

test("transform parsing px", () => {
  assert.deepEqual(parseTransformToCoords("translate(100px, 200px)", 800), { x: 1, y: 2 });
});

test("duplicate square reported", () => {
  const { errors } = piecesToMap([
    { color: "w", type: "k", square: "e1" },
    { color: "b", type: "k", square: "e1" },
  ]);
  assert.ok(errors.some((e) => e.includes("duplicate")));
});
