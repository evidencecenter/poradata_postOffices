// Однократная подготовка границ регионов России из Natural Earth 1:10m admin-1 (public domain).
// Источник: https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_admin_1_states_provinces.geojson
// Запуск: node scripts/prep_admin.mjs path/to/ne_10m_admin_1_states_provinces.geojson
// Результат: data/source/ne_10m_admin1_russia.topo.json (упрощённая и квантованная TopoJSON)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as topoServer from "topojson-server";
import * as simp from "topojson-simplify";
import * as topo from "topojson-client";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const src = process.argv[2];
if (!src) { console.error("укажите путь к ne_10m_admin_1_states_provinces.geojson"); process.exit(1); }
const ne = JSON.parse(fs.readFileSync(src, "utf8"));
const features = ne.features
  .filter((f) => (f.properties.adm0_a3 === "RUS") && !["Crimea", "Sevastopol"].includes(f.properties.name))
  .map((f) => ({ type: "Feature", properties: { name: f.properties.name, name_ru: f.properties.name_ru }, geometry: f.geometry }));
let t = topoServer.topology({ r: { type: "FeatureCollection", features } }, 1e6);
t = simp.presimplify(t, simp.sphericalTriangleArea);
t = simp.simplify(t, simp.quantile(t, 0.12)); // оставляем ~12% самых значимых вершин
t = topo.quantize(t, 1e5);
fs.writeFileSync(path.join(ROOT, "data/source/ne_10m_admin1_russia.topo.json"), JSON.stringify(t));
console.log("features", features.length, "KB", (fs.statSync(path.join(ROOT, "data/source/ne_10m_admin1_russia.topo.json")).size / 1024).toFixed(0));
