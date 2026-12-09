import { Chess } from "./vendor/chess.js";

const GLYPH = {
  wk: "♔", wq: "♕", wr: "♖", wb: "♗", wn: "♘", wp: "♙",
  bk: "♚", bq: "♛", br: "♜", bb: "♝", bn: "♞", bp: "♟",
};

const THEMES = ["classic", "green", "midnight", "neon", "ice", "lava"];
const WEATHERS = ["off", "rain", "snow", "fog", "storm"];

const state = {
  chess: new Chess(),
  selected: null,
  orientation: "white",
  auto: false,
  busy: false,
  engines: [],
  engineId: "sf-1600",
  weather: "off",
  lastPred: null,
  lastPv: [],
  fair: { n: 0, top1: 0, top3: 0 },
  token: 0,
  pendingKind: null,
};

function $(id) { return document.getElementById(id); }

function currentEngine() {
  return state.engines.find((e) => e.id === state.engineId) || state.engines[0];
}

function label(e) {
  if (!e) return "";
  if (e.limitStrength && e.elo != null) return e.name + " · " + e.elo + " Elo";
  return e.name + " · uncapped";
}

async function loadEngines() {
  const res = await fetch("./engines.json");
  const data = await res.json();
  state.engines = data.engines || [];
  const box = $("engs");
  box.innerHTML = "";
  for (const e of state.engines) {
    const b = document.createElement("button");
    b.className = "eng" + (e.id === state.engineId ? " active" : "");
    b.dataset.id = e.id;
    b.innerHTML = "<span>" + e.name + "</span><small>" + (e.elo != null ? e.elo + " Elo" : "uncapped") + "</small>";
    b.onclick = () => {
      state.engineId = e.id;
      for (const x of box.querySelectorAll(".eng")) x.classList.toggle("active", x.dataset.id === e.id);
      if (window.PageBridge && PageBridge.setEngineId) PageBridge.setEngineId(e.id);
    };
    box.appendChild(b);
  }
}

function squareAt(file, rank) {
  return "abcdefgh"[file] + String(rank);
}

function render() {
  const board = $("board");
  board.innerHTML = "";
  const white = state.orientation === "white";
  const legal = state.selected
    ? state.chess.moves({ square: state.selected, verbose: true })
    : [];
  const legalTo = new Set(legal.map((m) => m.to));
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const file = white ? f : 7 - f;
      const rank = white ? 8 - r : r + 1;
      const sq = squareAt(file, rank);
      const el = document.createElement("div");
      const light = (file + rank) % 2 === 1;
      el.className = "sq " + (light ? "light" : "dark");
      if (state.selected === sq) el.classList.add("hi");
      if (legalTo.has(sq)) el.classList.add("dot");
      const piece = state.chess.get(sq);
      if (piece) {
        const span = document.createElement("span");
        span.className = "piece";
        span.textContent = GLYPH[piece.color + piece.type];
        el.appendChild(span);
      }
      el.onclick = () => onSquare(sq);
      board.appendChild(el);
    }
  }
  drawArrow(state.lastPred);
}

function drawArrow(uci) {
  const svg = $("arrow");
  svg.innerHTML = "";
  if (!uci || uci.length < 4) return;
  const white = state.orientation === "white";
  const map = (sq) => {
    const f = sq.charCodeAt(0) - 97;
    const r = Number(sq[1]);
    const x = white ? f : 7 - f;
    const y = white ? 8 - r : r - 1;
    return { x: x + 0.5, y: y + 0.5 };
  };
  const a = map(uci.slice(0, 2));
  const b = map(uci.slice(2, 4));
  const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
  line.setAttribute("x1", a.x); line.setAttribute("y1", a.y);
  line.setAttribute("x2", b.x); line.setAttribute("y2", b.y);
  line.setAttribute("stroke", "#e8c547");
  line.setAttribute("stroke-width", "0.18");
  line.setAttribute("stroke-linecap", "round");
  line.setAttribute("opacity", "0.85");
  svg.appendChild(line);
}

function onSquare(sq) {
  if (state.busy || state.chess.isGameOver()) return;
  const piece = state.chess.get(sq);
  if (state.selected) {
    const mv = state.chess.moves({ square: state.selected, verbose: true }).find((m) => m.to === sq);
    if (mv) {
      const before = state.chess.fen();
      state.chess.move({ from: state.selected, to: sq, promotion: "q" });
      state.selected = null;
      render();
      afterHumanMove(before);
      return;
    }
  }
  if (piece && piece.color === state.chess.turn()) state.selected = sq;
  else state.selected = null;
  render();
}

function afterHumanMove() {
  recordIfEngineMove();
  maybeEngineReply();
}

function recordIfEngineMove() {
  /* fair-play is for opponent in online mode; locally we skip unless vs-engine reply */
}

function engineSpec(fen, kind) {
  const e = currentEngine() || {};
  state.token += 1;
  state.pendingKind = kind;
  return JSON.stringify({
    fen,
    depth: window.PageBridge ? (PageBridge.getDepth() || 12) : 12,
    elo: e.elo,
    limitStrength: !!e.limitStrength,
    multipv: 3,
    token: String(state.token),
    kind,
  });
}

function analyze(fen, kind) {
  if (!window.PageBridge || !PageBridge.analyze) {
    $("pred").textContent = "движок только внутри APK";
    return;
  }
  state.busy = true;
  PageBridge.analyze(engineSpec(fen, kind));
}

window.__onAnalyze = function (result) {
  if (typeof result === "string") {
    try { result = JSON.parse(result); } catch (e) { state.busy = false; return; }
  }
  state.busy = false;
  const best = result.bestmove;
  const pvs = result.pvs || [];
  state.lastPv = pvs.map((p) => (p.pv && p.pv[0]) || null).filter(Boolean);
  if (state.pendingKind === "reply" && best && best !== "(none)") {
    try { state.chess.move({ from: best.slice(0, 2), to: best.slice(2, 4), promotion: best[4] || "q" }); } catch (e) {}
    state.lastPred = null;
    render();
    if (!state.chess.isGameOver()) predictOpponent();
    return;
  }
  if (state.pendingKind === "auto" && best && best !== "(none)") {
    try { state.chess.move({ from: best.slice(0, 2), to: best.slice(2, 4), promotion: best[4] || "q" }); } catch (e) {}
    render();
    maybeEngineReply();
    return;
  }
  if (state.pendingKind === "predict") {
    state.lastPred = best;
    $("pred").textContent = best ? best : "—";
    render();
  }
};

function maybeEngineReply() {
  if (state.chess.isGameOver()) return;
  if (state.auto && window.PageBridge && PageBridge.isEnabled && PageBridge.isEnabled()) {
    analyze(state.chess.fen(), "auto");
    return;
  }
  const userIsWhite = state.orientation === "white";
  const engineTurn = userIsWhite ? "b" : "w";
  if (state.chess.turn() === engineTurn) analyze(state.chess.fen(), "reply");
  else predictOpponent();
}

function predictOpponent() {
  if (state.chess.isGameOver()) return;
  analyze(state.chess.fen(), "predict");
}

function setFairView() {
  const n = state.fair.n;
  const r = n ? state.fair.top1 / n : 0;
  $("bar").style.width = Math.round(r * 100) + "%";
  if (n < 8) $("fair").textContent = "мало ходов для оценки";
  else if (r >= 0.85) $("fair").textContent = "высокая корреляция с движком — это не доказательство чита";
  else if (r >= 0.55) $("fair").textContent = "средняя корреляция с движком";
  else $("fair").textContent = "низкая корреляция с движком";
}

function setupThemes() {
  const box = $("themes");
  for (const t of THEMES) {
    const b = document.createElement("button");
    b.textContent = t;
    b.onclick = () => {
      document.body.className = "theme-" + t;
      for (const x of box.querySelectorAll("button")) x.classList.toggle("active", x === b);
    };
    if (t === "green") b.classList.add("active");
    box.appendChild(b);
  }
}

function setupWeather() {
  const box = $("weather");
  for (const w of WEATHERS) {
    const b = document.createElement("button");
    b.textContent = w;
    b.onclick = () => {
      state.weather = w;
      $("fog").style.opacity = w === "fog" ? "1" : "0";
      for (const x of box.querySelectorAll("button")) x.classList.toggle("active", x === b);
    };
    if (w === "off") b.classList.add("active");
    box.appendChild(b);
  }
}

function weatherLoop() {
  const c = $("wx");
  const ctx = c.getContext("2d");
  const drops = [];
  function resize() { c.width = innerWidth; c.height = innerHeight; }
  addEventListener("resize", resize); resize();
  for (let i = 0; i < 120; i++) drops.push({ x: Math.random(), y: Math.random(), z: Math.random() });
  function tick() {
    ctx.clearRect(0, 0, c.width, c.height);
    const w = state.weather;
    if (w === "rain" || w === "storm") {
      ctx.strokeStyle = "rgba(180,200,255,.55)";
      ctx.lineWidth = 1;
      for (const d of drops) {
        d.y += 0.03 + d.z * 0.04;
        if (d.y > 1) d.y = 0;
        const x = d.x * c.width, y = d.y * c.height;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 4, y + 14); ctx.stroke();
      }
      if (w === "storm" && Math.random() < 0.012) {
        document.body.classList.add("flash");
        setTimeout(() => document.body.classList.remove("flash"), 180);
      }
    } else if (w === "snow") {
      ctx.fillStyle = "rgba(255,255,255,.8)";
      for (const d of drops) {
        d.y += 0.004 + d.z * 0.008;
        d.x += Math.sin(d.y * 8) * 0.001;
        if (d.y > 1) d.y = 0;
        ctx.beginPath();
        ctx.arc(d.x * c.width, d.y * c.height, 1.4 + d.z * 2, 0, 7);
        ctx.fill();
      }
    }
    requestAnimationFrame(tick);
  }
  tick();
}

$("btnNew").onclick = () => {
  state.chess = new Chess();
  state.selected = null;
  state.lastPred = null;
  state.fair = { n: 0, top1: 0, top3: 0 };
  setFairView();
  render();
  $("pred").textContent = "—";
};
$("btnFlip").onclick = () => {
  state.orientation = state.orientation === "white" ? "black" : "white";
  render();
};
$("btnAuto").onclick = () => {
  state.auto = !state.auto;
  $("btnAuto").textContent = state.auto ? "Авто: вкл" : "Авто: выкл";
  $("btnAuto").classList.toggle("active", state.auto);
  if (window.PageBridge && PageBridge.setEnabled) PageBridge.setEnabled(state.auto);
  if (state.auto) maybeEngineReply();
};

setupThemes();
setupWeather();
weatherLoop();
loadEngines().then(() => render()).catch(() => render());
setFairView();
