const $ = (id) => document.getElementById(id);
const els = { enabled: $("enabled"), depth: $("depth"), delayMs: $("delayMs"), userColor: $("userColor") };

chrome.storage.sync.get(["enabled", "depth", "delayMs", "userColor"], (r) => {
  els.enabled.checked = !!r.enabled;
  els.depth.value = r.depth ?? 12;
  els.delayMs.value = r.delayMs ?? 800;
  els.userColor.value = r.userColor ?? "auto";
});

function save() {
  chrome.storage.sync.set({
    enabled: els.enabled.checked,
    depth: Math.min(30, Math.max(1, Number(els.depth.value) || 12)),
    delayMs: Math.min(10000, Math.max(0, Number(els.delayMs.value) || 0)),
    userColor: els.userColor.value,
  });
}
for (const el of Object.values(els)) {
  el.addEventListener("change", save);
}
