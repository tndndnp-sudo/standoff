// Background service worker: hosts the Stockfish engine as a Worker.
// Stockfish lite-single needs no cross-origin isolation headers.

let engine = null;
let pending = null;

function ensureEngine() {
  if (engine) return engine;
  engine = new Worker(chrome.runtime.getURL("stockfish/stockfish-19-lite-single.js"));
  engine.onmessage = (ev) => {
    const line = String(ev.data);
    if (pending && /bestmove\s+\S+/.test(line)) {
      const m = line.match(/bestmove\s+(\S+)(?:\s+ponder\s+(\S+))?/);
      const p = pending;
      pending = null;
      p.resolve({ bestmove: m[1], ponder: m[2] ?? null });
    }
  };
  engine.onerror = (e) => {
    if (pending) {
      const p = pending;
      pending = null;
      p.reject(new Error("engine error: " + (e.message || "unknown")));
    }
  };
  engine.postMessage("uci");
  return engine;
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.type !== "bestmove") return false;
  const fen = msg.fen;
  const depth = Math.min(30, Math.max(1, Number(msg.depth) || 12));
  if (!fen) {
    sendResponse({ error: "no FEN" });
    return true;
  }
  if (pending) {
    sendResponse({ error: "engine busy" });
    return true;
  }
  const w = ensureEngine();
  pending = {
    resolve: (r) => sendResponse(r),
    reject: (e) => sendResponse({ error: e.message }),
  };
  w.postMessage(`position fen ${fen}`);
  w.postMessage(`go depth ${depth}`);
  // timeout
  setTimeout(() => {
    if (pending) {
      const p = pending;
      pending = null;
      p.reject(new Error("engine timeout"));
    }
  }, 30000);
  return true; // async response
});
