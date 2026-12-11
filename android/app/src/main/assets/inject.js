if (window.__chessAutoplayInjected) return;
window.__chessAutoplayInjected = true;

const FILES = "abcdefgh";
function squareToCoords(square) {
  if (typeof square !== "string" || square.length !== 2) return null;
  const f = FILES.indexOf(square[0]);
  const r = "12345678".indexOf(square[1]);
  if (f < 0 || r < 0) return null;
  return { x: f, y: 7 - r };
}
function coordsToSquare(x, y, orientation) {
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
    if (!color || !type) { errors.push("bad piece"); continue; }
    if (!squareToCoords(square)) { errors.push("bad square"); continue; }
    if (map.has(square)) { errors.push("duplicate"); continue; }
    map.set(square, { color, type });
  }
  return { map, errors };
}
function validatePosition(map) {
  const problems = [];
  if (map.size > 32) problems.push("too many pieces");
  let wk = 0, bk = 0;
  for (const [, p] of map) {
    if (p.type === "k") { if (p.color === "w") wk++; else bk++; }
  }
  if (wk !== 1) problems.push("white kings");
  if (bk !== 1) problems.push("black kings");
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
function buildFen(map, opts) {
  const turn = opts && opts.turn === "b" ? "b" : "w";
  const castling = (opts && opts.castling) || inferCastling(map);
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
  return rows.join("/") + " " + turn + " " + castling + " - 0 1";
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
function parseTransformToCoords(transform, boardSizePx) {
  if (typeof transform !== "string") return null;
  const t = transform.trim();
  if (t === "none" || t === "") return null;
  let m = t.match(/translate3d\(\s*([^,]+),\s*([^,]+),/);
  if (!m) m = t.match(/translate\(\s*([^,]+),\s*([^,]+)\s*\)/);
  if (!m) return null;
  const x = parseLength(m[1], boardSizePx);
  const y = parseLength(m[2], boardSizePx);
  if (x === null || y === null) return null;
  return { x, y };
}

function log() {
  try {
    const a = ["[ChessAutoplay]"].concat([].slice.call(arguments).map(String));
    console.log.apply(console, a);
    if (window.PageBridge && PageBridge.log) PageBridge.log(a.join(" "));
  } catch (e) {}
}

function settings() {
  if (!window.PageBridge) return { enabled: false, depth: 12, delayMs: 800, userColor: "auto" };
  return {
    enabled: !!PageBridge.isEnabled(),
    depth: PageBridge.getDepth() || 12,
    delayMs: PageBridge.getDelayMs() || 800,
    userColor: PageBridge.getUserColor() || "auto"
  };
}

const SITE = location.hostname.includes("lichess") ? "lichess" : "chesscom";
let busy = false;
let lastFen = "";

function chessComSquareFromClasses(classList) {
  for (const c of classList) {
    const m = String(c).match(/^square-([1-8])([1-8])$/);
    if (m) return FILES[Number(m[1]) - 1] + m[2];
  }
  return null;
}
function boardOrientationFrom(el) {
  if (!el) return "white";
  const attr = ((el.getAttribute && (el.getAttribute("data-orientation") || el.getAttribute("orientation"))) || "").toLowerCase();
  if (attr.includes("black")) return "black";
  const cls = el.classList;
  if (cls && (cls.contains("orientation-black") || cls.contains("flipped"))) return "black";
  const wrap = el.closest && el.closest("cg-wrap");
  if (wrap && wrap.classList.contains("orientation-black")) return "black";
  return "white";
}
function getBoardEl() {
  if (SITE === "lichess") {
    return document.querySelector("cg-container") || document.querySelector("cg-board") || document.querySelector("cg-wrap");
  }
  return document.querySelector("wc-chess-board") || document.querySelector("chess-board") || document.querySelector("#board");
}
function readLichess() {
  const wrap = document.querySelector("cg-wrap");
  const container = document.querySelector("cg-container") || wrap;
  if (!container) return { ok: false, reason: "no cg-container" };
  const orientation = boardOrientationFrom(wrap || container);
  const size = container.getBoundingClientRect().width;
  const els = container.querySelectorAll("piece");
  const pieces = [];
  for (const el of els) {
    const cls = [].slice.call(el.classList);
    const color = cls.indexOf("white") >= 0 ? "w" : cls.indexOf("black") >= 0 ? "b" : null;
    const type = cls.find(function (c) { return ["king", "queen", "rook", "bishop", "knight", "pawn"].indexOf(c) >= 0; });
    const coords = parseTransformToCoords(el.style.transform, size);
    if (!color || !type || !coords) continue;
    const square = coordsToSquare(coords.x, coords.y, orientation);
    if (square) pieces.push({ color, type, square });
  }
  return { ok: true, pieces, orientation, count: els.length };
}
function readChessCom() {
  const board = getBoardEl();
  if (!board) return { ok: false, reason: "no chess.com board" };
  const root = board.shadowRoot || board;
  const els = root.querySelectorAll("div.piece, .piece");
  const size = board.getBoundingClientRect().width;
  const orientation = boardOrientationFrom(board);
  const pieces = [];
  for (const el of els) {
    const cls = [].slice.call(el.classList);
    const code = cls.find(function (c) { return /^[wb][pnbrqk]$/.test(c); });
    if (!code) continue;
    const color = code[0] === "w" ? "w" : "b";
    const type = code[1];
    let square = el.getAttribute("data-square") || (el.dataset && el.dataset.square) || chessComSquareFromClasses(cls);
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

function fireAt(clientX, clientY) {
  const target = document.elementFromPoint(clientX, clientY);
  if (!target) return false;
  try {
    const touch = new Touch({
      identifier: 1, target: target,
      clientX: clientX, clientY: clientY,
      screenX: clientX, screenY: clientY,
      pageX: clientX, pageY: clientY
    });
    const te = { bubbles: true, cancelable: true, view: window, touches: [touch], targetTouches: [touch], changedTouches: [touch] };
    target.dispatchEvent(new TouchEvent("touchstart", te));
    target.dispatchEvent(new TouchEvent("touchend", { bubbles: true, cancelable: true, view: window, touches: [], targetTouches: [], changedTouches: [touch] }));
  } catch (e) {}
  const opts = { bubbles: true, cancelable: true, view: window, clientX: clientX, clientY: clientY, pointerId: 1, buttons: 1, pointerType: "touch" };
  try { target.dispatchEvent(new PointerEvent("pointerdown", opts)); } catch (e) {}
  try { target.dispatchEvent(new MouseEvent("mousedown", opts)); } catch (e) {}
  try { target.dispatchEvent(new PointerEvent("pointerup", opts)); } catch (e) {}
  try { target.dispatchEvent(new MouseEvent("mouseup", opts)); } catch (e) {}
  try { target.dispatchEvent(new MouseEvent("click", opts)); } catch (e) {}
  return true;
}

function clickAtSquare(square, orientation) {
  const board = getBoardEl();
  if (!board) return false;
  const algebraic = squareToCoords(square);
  if (!algebraic) return false;
  let x = algebraic.x, y = algebraic.y;
  if (orientation === "black") { x = 7 - x; y = 7 - y; }
  const rect = board.getBoundingClientRect();
  const cell = rect.width / 8;
  if (!cell) return false;
  return fireAt(rect.left + (x + 0.5) * cell, rect.top + (y + 0.5) * cell);
}

function clickElement(el) {
  if (!el) return false;
  const r = el.getBoundingClientRect();
  return fireAt(r.left + r.width / 2, r.top + r.height / 2);
}

let pending = null;
let lastMap = null;
let lastPredict = null;
let fair = { n: 0, top1: 0 };

window.__onAnalyze = function (result) {
  if (typeof result === "string") {
    try { result = JSON.parse(result); } catch (e) { return; }
  }
  if (!pending) return;
  const job = pending;
  pending = null;
  job(result);
};
window.__autoplayOnMove = function (uci) {
  if (!pending) return;
  const job = pending;
  pending = null;
  job({ bestmove: uci, pvs: [] });
};

function askEngine(fen, depth) {
  return new Promise(function (resolve, reject) {
    const t = setTimeout(function () {
      if (pending) { pending = null; reject(new Error("timeout")); }
    }, 30000);
    pending = function (result) {
      clearTimeout(t);
      resolve(result);
    };
    if (!window.PageBridge) { pending = null; reject(new Error("no bridge")); return; }
    PageBridge.requestBestMove(fen, depth);
  });
}

async function tick() {
  const st = settings();
  if (!location.hostname.includes("lichess") && !location.hostname.includes("chess.com")) return;
  const read = readBoard();
  if (!read.ok) return;
  const parsedMap = piecesToMap(read.pieces);
  const problems = validatePosition(parsedMap.map);
  if (problems.length) return;
  if (lastMap && lastPredict) {
    const inferred = inferOnlineMove(lastMap, parsedMap.map);
    if (inferred) {
      fair.n += 1;
      if (inferred === lastPredict) fair.top1 += 1;
      lastPredict = null;
      log("fair", fair.n, fair.top1);
    }
  }
  lastMap = parsedMap.map;
  if (!st.enabled || busy) return;
  const userColor = st.userColor === "auto" ? (read.orientation === "black" ? "b" : "w") : st.userColor;
  const fen = buildFen(parsedMap.map, { turn: userColor });
  if (fen === lastFen) return;
  busy = true;
  try {
    const result = await askEngine(fen, st.depth);
    const uci = result && result.bestmove;
    const mv = uciToSquares(uci);
    if (!mv) { log("bad UCI", uci); return; }
    const fromPiece = parsedMap.map.get(mv.from);
    if (!fromPiece || fromPiece.color !== userColor) return;
    lastFen = fen;
    const pv0 = result.pvs && result.pvs[0] && result.pvs[0].pv;
    if (pv0 && pv0[1]) {
      lastPredict = pv0[1];
      if (PageBridge.setPredict) PageBridge.setPredict(pv0[1]);
    }
    const delay = Math.max(0, st.delayMs) + Math.floor(Math.random() * 800);
    await new Promise(function (r) { setTimeout(r, delay); });
    if (!settings().enabled) return;
    if (!clickAtSquare(mv.from, read.orientation)) { log("click miss", mv.from); return; }
    await new Promise(function (r) { setTimeout(r, 180); });
    if (!clickAtSquare(mv.to, read.orientation)) { log("click miss", mv.to); return; }
    log("played", uci);
    if (mv.promotion) {
      await new Promise(function (r) { setTimeout(r, 400); });
      const promo = document.querySelector("[data-promotion='" + mv.promotion + "'], .promotion-" + mv.promotion);
      if (promo) clickElement(promo);
      else log("promotion dialog not found");
    }
  } catch (e) {
    log("tick", e && e.message);
  } finally {
    busy = false;
  }
}

function inferOnlineMove(prev, next) {
  const emptyFroms = [];
  const tos = [];
  prev.forEach(function (p, sq) {
    const n = next.get(sq);
    if ((!n || n.color !== p.color || n.type !== p.type) && !n) emptyFroms.push({ sq: sq, p: p });
  });
  next.forEach(function (p, sq) {
    const o = prev.get(sq);
    if (!o || o.color !== p.color || o.type !== p.type) tos.push({ sq: sq, p: p });
  });
  if (emptyFroms.length === 1 && tos.length === 1) return emptyFroms[0].sq + tos[0].sq;
  return null;
}

setInterval(tick, 700);
log("injected on", SITE, location.href);
