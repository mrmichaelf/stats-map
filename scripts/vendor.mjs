import { copyFileSync } from 'node:fs';
for (const [from, to] of [
  ['maplibre-gl/dist/maplibre-gl.mjs', 'maplibre-gl.mjs'],
  ['maplibre-gl/dist/maplibre-gl-worker.mjs', 'maplibre-gl-worker.mjs'],
  ['maplibre-gl/dist/maplibre-gl.css', 'maplibre-gl.css'],
  ['maplibre-gl/LICENSE.txt', 'maplibre-gl.LICENSE.txt'],
  ['topojson-client/dist/topojson-client.min.js', 'topojson-client.min.js'],
]) copyFileSync(`node_modules/${from}`, `docs/vendor/${to}`);
