// Copy Stockfish, chess.js, engines.json into extension/ and android assets.
import { mkdirSync, copyFileSync, existsSync, writeFileSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ENGINES, UCI_ELO_SOURCE } from "../src/engines.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const srcDir = join(root, "node_modules", "stockfish", "bin");
const dests = [
  join(root, "extension", "stockfish"),
  join(root, "android", "app", "src", "main", "assets", "stockfish"),
];
const files = ["stockfish-19-lite-single.js", "stockfish-19-lite-single.wasm"];
for (const dstDir of dests) {
  mkdirSync(dstDir, { recursive: true });
  for (const f of files) {
    const src = join(srcDir, f);
    if (!existsSync(src)) {
      console.error(`missing ${src} — run npm install first`);
      process.exit(1);
    }
    copyFileSync(src, join(dstDir, f));
    console.log(`copied ${f} -> ${dstDir}`);
  }
}

const chessSrc = join(root, "node_modules", "chess.js", "dist", "esm", "chess.js");
if (!existsSync(chessSrc)) {
  console.error("missing chess.js — run npm install");
  process.exit(1);
}
const vendorDir = join(root, "android", "app", "src", "main", "assets", "vendor");
mkdirSync(vendorDir, { recursive: true });
copyFileSync(chessSrc, join(vendorDir, "chess.js"));
console.log("copied chess.js -> android vendor");

const enginesPayload = {
  source: `${UCI_ELO_SOURCE.package} ${UCI_ELO_SOURCE.flavor} uci dump`,
  uciElo: { min: UCI_ELO_SOURCE.min, max: UCI_ELO_SOURCE.max, option: UCI_ELO_SOURCE.option },
  note: "One engine, 15 UCI_Elo presets. Uncapped Elo is unknown.",
  engines: ENGINES,
};
const enginesJson = JSON.stringify(enginesPayload, null, 2);
writeFileSync(join(root, "android", "app", "src", "main", "assets", "engines.json"), enginesJson);
writeFileSync(join(root, "config", "engines.json"), enginesJson);
console.log("wrote engines.json");
console.log("build done");
