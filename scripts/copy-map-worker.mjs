// Copies MapLibre's web worker into public/vendor/ so the browser can load it from our own origin.
// Turbopack can't resolve MapLibre's default worker URL ("Worker failed to load"), which left the map without routes
// or markers. Runs automatically before `dev` and `build`. The copy is git-ignored and versioned by file name.
import { copyFileSync, mkdirSync, readFileSync } from "node:fs";

const { version } = JSON.parse(readFileSync("node_modules/maplibre-gl/package.json", "utf8"));
mkdirSync("public/vendor", { recursive: true });
copyFileSync("node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs", `public/vendor/maplibre-gl-worker-${version}.mjs`);
console.log(`MapLibre worker ${version} → public/vendor/`);
