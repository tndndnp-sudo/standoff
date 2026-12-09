// Board reading: pure functions, no DOM dependency.
// Coordinate system: files a-h left->right from White's perspective,
// ranks 1-8 bottom->top from White's perspective (standard algebraic).
// Board coords (x,y): x=0 is file a, y=0 is rank 8 (top row as seen by White).
// Orientation flips the mapping.

export const FILES = "abcdefgh";
export const RANKS = "12345678";

export function squareToCoords(square) {
  if (typeof square !== "string" || square.length !== 2) return null;
  const f = FILES.indexOf(square[0]);
  const r = RANKS.indexOf(square[1]);
  if (f < 0 || r < 0) return null;
  // x: file index, y: 0 = rank 8
  return { x: f, y: 7 - r };
}

export function coordsToSquare(x, y, orientation = "white") {
  if (!Number.isInteger(x) || !Number.isInteger(y)) return null;
  if (x < 0 || x > 7 || y < 0 || y > 7) return null;
  let fx = x;
  let fy = y;
  if (orientation === "black") {
    fx = 7 - x;
    fy = 7 - y;
  }
  return FILES[fx] + String(8 - fy);
}

export function normalizePieceType(t) {
  if (typeof t !== "string") return null;
  const s = t.toLowerCase();
  const map = {
    pawn: "p", p: "p",
    knight: "n", n: "n",
    bishop: "b", b: "b",
    rook: "r", r: "r",
    queen: "q", q: "q",
    king: "k", k: "k",
  };
  return map[s] ?? null;
}

export function normalizeColor(c) {
  if (typeof c !== "string") return null;
  const s = c.toLowerCase();
  if (s === "white" || s === "w") return "w";
  if (s === "black" || s === "b") return "b";
  return null;
}

/**
 * Convert a list of observed pieces into a square->piece map.
 * @param {Array<{color:string,type:string,square:string}>} pieces
 * @returns {{map: Map<string,{color:string,type:string}>, errors: string[]}}
 */
export function piecesToMap(pieces) {
  const map = new Map();
  const errors = [];
  if (!Array.isArray(pieces)) return { map, errors: ["pieces is not an array"] };
  for (const p of pieces) {
    const color = normalizeColor(p?.color);
    const type = normalizePieceType(p?.type);
    const square = p?.square;
    if (!color || !type) {
      errors.push(`bad piece ${JSON.stringify(p)}`);
      continue;
    }
    if (!squareToCoords(square)) {
      errors.push(`bad square ${square}`);
      continue;
    }
    if (map.has(square)) {
      errors.push(`duplicate square ${square}`);
      continue;
    }
    map.set(square, { color, type });
  }
  return { map, errors };
}

/**
 * Validate a position map. Returns list of problems (empty = plausible).
 */
export function validatePosition(map) {
  const problems = [];
  if (!(map instanceof Map)) return ["map is not a Map"];
  if (map.size > 32) problems.push(`too many pieces: ${map.size}`);
  let wk = 0, bk = 0, wp = 0, bp = 0;
  for (const [sq, p] of map) {
    if (p.type === "k") { if (p.color === "w") wk++; else bk++; }
    if (p.type === "p") {
      if (p.color === "w") wp++; else bp++;
      if (sq[1] === "1" || sq[1] === "8") problems.push(`pawn on back rank ${sq}`);
    }
  }
  if (wk !== 1) problems.push(`white kings: ${wk}`);
  if (bk !== 1) problems.push(`black kings: ${bk}`);
  if (wp > 8) problems.push(`white pawns: ${wp}`);
  if (bp > 8) problems.push(`black pawns: ${bp}`);
  return problems;
}

/**
 * Infer castling rights from piece placement (optimistic).
 * Returns FEN castling field, e.g. "KQkq" or "-".
 */
export function inferCastling(map) {
  const has = (sq, color, type) =>
    map.get(sq)?.color === color && map.get(sq)?.type === type;
  let c = "";
  if (has("e1", "w", "k") && has("h1", "w", "r")) c += "K";
  if (has("e1", "w", "k") && has("a1", "w", "r")) c += "Q";
  if (has("e8", "b", "k") && has("h8", "b", "r")) c += "k";
  if (has("e8", "b", "k") && has("a8", "b", "r")) c += "q";
  return c || "-";
}

/**
 * Build FEN from a square->piece map.
 * @param {Map<string,{color,type}>} map
 * @param {object} opts {turn:'w'|'b', castling?:string, enPassant?:string, halfmove?:number, fullmove?:number}
 */
export function buildFen(map, opts = {}) {
  const turn = opts.turn === "b" ? "b" : "w";
  const castling = opts.castling ?? inferCastling(map);
  const enPassant = opts.enPassant ?? "-";
  const halfmove = Number.isInteger(opts.halfmove) ? opts.halfmove : 0;
  const fullmove = Number.isInteger(opts.fullmove) ? opts.fullmove : 1;
  const rows = [];
  for (let rank = 8; rank >= 1; rank--) {
    let row = "";
    let empty = 0;
    for (let f = 0; f < 8; f++) {
      const sq = FILES[f] + String(rank);
      const p = map.get(sq);
      if (!p) { empty++; continue; }
      if (empty > 0) { row += String(empty); empty = 0; }
      row += p.color === "w" ? p.type.toUpperCase() : p.type;
    }
    if (empty > 0) row += String(empty);
    rows.push(row);
  }
  return `${rows.join("/")} ${turn} ${castling} ${enPassant} ${halfmove} ${fullmove}`;
}

/**
 * Parse UCI move like "e2e4" or "e7e8q".
 */
export function uciToSquares(uci) {
  if (typeof uci !== "string") return null;
  const s = uci.trim().toLowerCase();
  const m = s.match(/^([a-h][1-8])([a-h][1-8])([qrbn])?$/);
  if (!m) return null;
  return { from: m[1], to: m[2], promotion: m[3] ?? null };
}

/**
 * Parse a CSS transform translate() into board coords.
 * Handles: translate(x, y), translate3d(x, y, z), translateX/Y with px or %.
 * Returns {x, y} in 0..7 board cells, or null.
 * Board size in px is needed for px values; for % values, 12.5% = 1 cell.
 */
export function parseTransformToCoords(transform, boardSizePx = null) {
  if (typeof transform !== "string") return null;
  const t = transform.trim();
  if (t === "none" || t === "") return null;
  // Try translate3d / translate with two args
  let m = t.match(/translate3d\(\s*([^,]+),\s*([^,]+),/);
  if (!m) m = t.match(/translate\(\s*([^,]+),\s*([^,]+)\s*\)/);
  if (m) {
    const x = parseLength(m[1], boardSizePx);
    const y = parseLength(m[2], boardSizePx);
    if (x === null || y === null) return null;
    return { x, y };
  }
  // translateX / translateY separately
  const mx = t.match(/translateX\(\s*([^)]+)\s*\)/);
  const my = t.match(/translateY\(\s*([^)]+)\s*\)/);
  if (mx && my) {
    const x = parseLength(mx[1], boardSizePx);
    const y = parseLength(my[1], boardSizePx);
    if (x === null || y === null) return null;
    return { x, y };
  }
  return null;
}

function parseLength(v, boardSizePx) {
  if (typeof v !== "string") return null;
  const s = v.trim();
  if (s.endsWith("%")) {
    const pct = parseFloat(s);
    if (!Number.isFinite(pct)) return null;
    const cell = Math.round(pct / 12.5);
    return cell;
  }
  if (s.endsWith("px")) {
    const px = parseFloat(s);
    if (!Number.isFinite(px)) return null;
    if (!boardSizePx || !Number.isFinite(boardSizePx) || boardSizePx <= 0) return null;
    const cell = Math.round((px / boardSizePx) * 8);
    return cell;
  }
  // unitless number: treat as px if board size known, else as cell index
  const n = parseFloat(s);
  if (!Number.isFinite(n)) return null;
  if (boardSizePx) return Math.round((n / boardSizePx) * 8);
  return Math.round(n);
}

/**
 * Parse left/top style (px) into board coords.
 */
export function parseLeftTopToCoords(left, top, boardSizePx) {
  if (!boardSizePx || boardSizePx <= 0) return null;
  const lx = parseFloat(left);
  const ty = parseFloat(top);
  if (!Number.isFinite(lx) || !Number.isFinite(ty)) return null;
  return {
    x: Math.round((lx / boardSizePx) * 8),
    y: Math.round((ty / boardSizePx) * 8),
  };
}

function pieceKey(p) {
  return p ? `${p.color}${p.type}` : "";
}

/**
 * Infer a UCI move by diffing two piece maps.
 * Handles quiet moves, captures, promotions. Castling/ep → null if ambiguous.
 */
export function inferUciFromMaps(prev, next) {
  if (!(prev instanceof Map) || !(next instanceof Map)) return null;
  const emptyFroms = [];
  const tos = [];
  for (const [sq, p] of prev) {
    if (pieceKey(next.get(sq)) !== pieceKey(p) && !next.get(sq)) emptyFroms.push({ sq, p });
  }
  for (const [sq, p] of next) {
    if (pieceKey(prev.get(sq)) !== pieceKey(p)) tos.push({ sq, p });
  }
  if (emptyFroms.length === 1 && tos.length === 1) {
    const from = emptyFroms[0];
    const to = tos[0];
    let promo = "";
    if (from.p.type === "p" && to.p.type !== "p" && to.p.color === from.p.color) {
      promo = to.p.type;
    }
    return from.sq + to.sq + promo;
  }
  return null;
}
