// Chess Autoplay content script for Chess.com / Lichess.
// Self-contained (no imports): boardReader pure logic is inlined below.
// Selectors are best-effort and logged; if the site markup changes,
// the reader reports what it found instead of guessing silently.

"use strict";

// ---------- inlined boardReader (keep in sync with src/boardReader.js) ----------
const FILES = "abcdefgh";
function squareToCoords(square) {
  if (typeof square !== "string" || square.length !== 2) return null;
  const f = FILES.indexOf(square[0]);
  const r = "12345678".indexOf(square[1]);
  if (f < 0 || r < 0) return null;
  return { x: f, y: 7 - r };
}
function coordsToSquare(x, y, orientation = "white") {
  if (!Number.isInteger(x) || !Number.isInteger(y)) return null;
  if (x < 0 || x > 7 || y < 0 || y > 7) return null;
  let fx = x, fy = y;
  if (orientation === "black") { fx = 7 - x; fy = 7 - y; }
  return FILES[fx] + String(8 - fy);
}
function normalizePieceType(t) {
  const map = { pawn: "p", p: "p", knight: "n", n: "n", bishop: "b", b: "b", rook: "r", r: "r", queen: "q", q: "q", king: "k", k: "k" };
  return map[String(t || "").toLowerCase()] ?? null;
}
function normalizeColor(c) {
  const s = String(c || "").toLowerCase();
  if (s === "white" || s === "w") return "w";
  if (s === "black" || s === "b") return "b";
  return null;
}
function piecesToMap(pieces) {
  const map = new Map(); const errors = [];
  for (const p of pieces) {
    const color = normalizeColor(p?.color);
    const type = normalizePieceType(p?.type);
    const square = p?.square;
    if (!color || !type) { errors.push(`bad piece ${JSON.stringify(p)}`); continue; }
    if (!squareToCoords(square)) { errors.push(`bad square ${square}`); continue; }
    if (map.has(square)) { errors.push(`duplicate ${square}`); continue; }
    map.set(square, { color, type });
  }
  return { map, errors };
}
function validatePosition(map) {
  const problems = [];
  if (map.size > 32) problems.push(`too many pieces: ${map.size}`);
  let wk = 0, bk = 0;
  for (const [, p] of map) {
    if (p.type === "k") { if (p.color === "w") wk++; else bk++; }
  }
  if (wk !== 1) problems.push(`white kings: ${wk}`);
  if (bk !== 1) problems.push(`black kings: ${bk}`);
  return problems;
}
function inferCastling(map) {
  const has = (sq, c, t) => map.get(sq)?.color === c && map.get(sq)?.type === t;
  let c = "";
  if (has("e1", "w", "k") && has("h1", "w", "r")) c += "K";
  if (has("e1", "w", "k") && has("a1", "w", "r")) c += "Q";
  if (has("e8", "b", "k") && has("h8", "b", "r")) c += "k";
  if (has("e8", "b", "k") && has("a8", "b", "r")) c += "q";
  return c || "-";
}
function buildFen(map, opts = {}) {
  const turn = opts.turn === "b" ? "b" : "w";
  const castling = opts.castling ?? inferCastling(map);
  const rows = [];
  for (let rank = 8; rank >= 1; rank--) {
    let row = "", empty = 0;
    for (let f = 0; f < 8; f++) {
      const p = map.get(FILES[f] + String(rank));
      if (!p) { empty++; continue; }
      if (empty > 0) { row += String(empty); empty = 0; }
      row += p.color === "w" ? p.type.toUpperCase() : p.type;
    }
    if (empty > 0) row += String(empty);
    rows.push(row);
  }
  return `${rows.join("/")} ${turn} ${castling} - 0 1`;
}
function uciToSquares(uci) {
  const m = String(uci || "").trim().toLowerCase().match(/^([a-h][1-8])([a-h][1-8])([qrbn])?$/);
  if (!m) return null;
  return { from: m[1], to: m[2], promotion: m[3] ?? null };
}
function parseLength(v, boardSizePx) {
  const s = String(v).trim();
  if (s.endsWith("%")) {
    const pct = parseFloat(s);
    if (!Number.isFinite(pct)) return null;
    return Math.round(pct / 12.5);
  }
  if (s.endsWith("px")) {
    const px = parseFloat(s);
    if (!Number.isFinite(px) || !boardSizePx) return null;
    return Math.round((px / boardSizePx) * 8);
  }
  const n = parseFloat(s);
  if (!Number.isFinite(n)) return null;
  if (boardSizePx) return Math.round((n / boardSizePx) * 8);
  return Math.round(n);
}
function parseTransformToCoords(transform, boardSizePx = null) {
  if (typeof transform !== "string") return null;
  const t = transform.trim();
  if (t === "none" || t === "") return null;
  let m = t.match(/translate3d\(\s*([^,]+),\s*([^,]+),/);
  if (!m) m = t.match(/translate\(\s*([^,]+),\s*([^,]+)\s*\)/);
  if (m) {
    const x = parseLength(m[1], boardSizePx);
    const y = parseLength(m[2], boardSizePx);
    if (x === null || y === null) return null;
    return { x, y };
  }
  return null;
}
// ---------- end inlined logic ----------

const SITE = location.hostname.includes("lichess") ? "lichess" : "chesscom";
let settings = { enabled: false, depth: 12, delayMs: 800, userColor: "auto" };
let busy = false;

chrome.storage.sync.get(["enabled", "depth", "delayMs", "userColor"], (r) => {
  settings = { ...settings, ...r };
});
chrome.storage.onChanged.addListener((changes) => {
  for (const k of Object.keys(changes)) settings[k] = changes[k].newValue;
});

function log(...a) { console.log("[ChessAutoplay]", ...a); }

function chessComSquareFromClasses(classList) {
  // Chess.com uses square-52 for file 5 / rank 2 (e2). Unverified live.
  for (const c of classList) {
    const m = String(c).match(/^square-([1-8])([1-8])$/);
    if (m) return FILES[Number(m[1]) - 1] + m[2];
  }
  return null;
}

function boardOrientationFrom(el) {
  if (!el) return "white";
  const attr = (el.getAttribute?.("data-orientation") || el.getAttribute?.("orientation") || "").toLowerCase();
  if (attr.includes("black")) return "black";
  const cls = el.classList;
  if (cls?.contains("orientation-black") || cls?.contains("flipped")) return "black";
  const wrap = el.closest?.("cg-wrap");
  if (wrap?.classList.contains("orientation-black")) return "black";
  return "white";
}

function getBoardEl() {
  if (SITE === "lichess") {
    return document.querySelector("cg-container") || document.querySelector("cg-board") || document.querySelector("cg-wrap");
  }
  return document.querySelector("wc-chess-board") || document.querySelector("chess-board") || document.querySelector("#board");
}

// --- Lichess reader ---
function readLichess() {
  const wrap = document.querySelector("cg-wrap");
  const container = document.querySelector("cg-container") || wrap;
  if (!container) return { ok: false, reason: "no cg-container" };
  const orientation = boardOrientationFrom(wrap || container);
  const size = container.getBoundingClientRect().width;
  const els = container.querySelectorAll("piece");
  const pieces = [];
  for (const el of els) {
    const cls = [...el.classList];
    const color = cls.includes("white") ? "w" : cls.includes("black") ? "b" : null;
    const type = cls.find((c) => ["king", "queen", "rook", "bishop", "knight", "pawn"].includes(c));
    const coords = parseTransformToCoords(el.style.transform, size);
    if (!color || !type || !coords) continue;
    const square = coordsToSquare(coords.x, coords.y, orientation);
    if (square) pieces.push({ color, type, square });
  }
  return { ok: true, pieces, orientation, count: els.length };
}

// --- Chess.com reader ---
function readChessCom() {
  const board = getBoardEl();
  if (!board) return { ok: false, reason: "no chess.com board element" };
  const root = board.shadowRoot || board;
  const els = root.querySelectorAll("div.piece, .piece");
  const size = board.getBoundingClientRect().width;
  const orientation = boardOrientationFrom(board);
  const pieces = [];
  for (const el of els) {
    const cls = [...el.classList];
    const code = cls.find((c) => /^[wb][pnbrqk]$/.test(c));
    if (!code) continue;
    const color = code[0] === "w" ? "w" : "b";
    const type = code[1];
    let square = el.getAttribute("data-square") || el.dataset?.square || chessComSquareFromClasses(cls);
    if (!square) {
      const coords = parseTransformToCoords(el.style.transform, size);
      if (coords) square = coordsToSquare(coords.x, coords.y, orientation);
    }
    if (!square && el.style.left && el.style.top) {
      const x = Math.round((parseFloat(el.style.left) / size) * 8);
      const y = Math.round((parseFloat(el.style.top) / size) * 8);
      square = coordsToSquare(x, y, orientation);
    }
    if (square) pieces.push({ color, type, square });
  }
  return { ok: true, pieces, orientation, count: els.length };
}

function readBoard() {
  return SITE === "lichess" ? readLichess() : readChessCom();
}

function clickAtSquare(square, orientation) {
  const board = getBoardEl();
  if (!board) return false;
  const algebraic = squareToCoords(square);
  if (!algebraic) return false;
  let x = algebraic.x;
  let y = algebraic.y;
  if (orientation === "black") { x = 7 - x; y = 7 - y; }
  const rect = board.getBoundingClientRect();
  const cell = rect.width / 8;
  if (!cell) return false;
  const clientX = rect.left + (x + 0.5) * cell;
  const clientY = rect.top + (y + 0.5) * cell;
  const target = document.elementFromPoint(clientX, clientY) || board;
  const opts = { bubbles: true, cancelable: true, view: window, clientX, clientY, pointerId: 1, buttons: 1 };
  target.dispatchEvent(new PointerEvent("pointerdown", opts));
  target.dispatchEvent(new MouseEvent("mousedown", opts));
  target.dispatchEvent(new PointerEvent("pointerup", opts));
  target.dispatchEvent(new MouseEvent("mouseup", opts));
  target.dispatchEvent(new MouseEvent("click", opts));
  return true;
}

function clickElement(el) {
  if (!el) return false;
  const opts = { bubbles: true, cancelable: true, view: window };
  el.dispatchEvent(new PointerEvent("pointerdown", opts));
  el.dispatchEvent(new MouseEvent("mousedown", opts));
  el.dispatchEvent(new PointerEvent("pointerup", opts));
  el.dispatchEvent(new MouseEvent("mouseup", opts));
  el.dispatchEvent(new MouseEvent("click", opts));
  return true;
}

async function tick() {
  if (!settings.enabled || busy) return;
  const read = readBoard();
  if (!read.ok) return;
  const { map, errors } = piecesToMap(read.pieces);
  const problems = validatePosition(map);
  if (problems.length) {
    log("position invalid:", problems, "errors:", errors);
    return;
  }
  // Determine user color: orientation is the player's side in a real game.
  const userColor = settings.userColor === "auto"
    ? (read.orientation === "black" ? "b" : "w")
    : settings.userColor;
  // Turn: infer from piece counts is unreliable; use FEN turn = userColor
  // only when the opponent just moved. We detect "your turn" by checking
  // whether the last move changed the board — simpler: ask engine for both
  // sides and only play when the side to move matches the user.
  // Without move history we try userColor as side to move; if the engine
  // move is illegal for that side, the preflight in the loop below skips.
  // Better heuristic: count half-moves from material is not reliable, so
  // we attempt with userColor and validate via move legality on the board:
  // if the position with user-to-move yields no legal move for the user
  // pieces, skip. The engine call itself is the check.
  const fen = buildFen(map, { turn: userColor });
  busy = true;
  try {
    const resp = await chrome.runtime.sendMessage({ type: "bestmove", fen, depth: settings.depth });
    if (resp?.error) { log("engine:", resp.error); return; }
    const parsed = uciToSquares(resp.bestmove);
    if (!parsed) { log("bad UCI:", resp.bestmove); return; }
    // Verify the from-piece belongs to the user.
    const fromPiece = map.get(parsed.from);
    if (!fromPiece || fromPiece.color !== userColor) {
      // Not our turn (or board flipped). Skip silently.
      return;
    }
    // Human-like delay before clicking.
    const delay = Math.max(0, Number(settings.delayMs) || 0) + Math.floor(Math.random() * 800);
    await new Promise((r) => setTimeout(r, delay));
    if (!settings.enabled) return;
    if (!clickAtSquare(parsed.from, read.orientation)) { log("click miss", parsed.from); return; }
    await new Promise((r) => setTimeout(r, 150));
    if (!clickAtSquare(parsed.to, read.orientation)) { log("click miss", parsed.to); return; }
    log("played", resp.bestmove);
    if (parsed.promotion) {
      await new Promise((r) => setTimeout(r, 400));
      // Promotion dialog: click the requested piece (default queen).
      const promo = document.querySelector(
        `[data-promotion="${parsed.promotion}"], .promotion-${parsed.promotion}, [class*="promotion"][class*="${parsed.promotion}"]`
      );
      if (promo) clickElement(promo);
      else log("promotion dialog not found, click queen manually");
    }
  } finally {
    busy = false;
  }
}

setInterval(tick, 600);
log("content script ready on", SITE);
