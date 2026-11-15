// Сборка картографической подложки и клиентских данных.
// Вход:  data/processed/offices.json, data/processed/stats.json,
//        node_modules/world-atlas/land-50m.json (Natural Earth 1:50m, public domain),
//        data/source/ne_10m_admin1_russia.topo.json (Natural Earth 1:10m admin-1, public domain; см. scripts/prep_admin.mjs)
// Выход: js/geo.js  — window.PS_GEO  (предпроецированные пути и точки)
//        js/data.js — window.PS_DATA (отделения, сводка, нормативы)
//
// Проекция: азимутальная равновеликая Ламберта с центром на Северном полюсе,
// центральный меридиан 105° в. д. (смотрит вниз). Площади не искажаются,
// поэтому разрежённость сети на востоке видна честно.
//
// Запуск: node scripts/build_geo.mjs

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as d3 from "d3-geo";
import * as topo from "topojson-client";

const range = (a, b, step = 1) => { const out = []; for (let v = a; step > 0 ? v < b : v > b; v += step) out.push(+v.toFixed(6)); return out; };

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const rd = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), "utf8"));

const offices = rd("data/processed/offices.json");
const stats = rd("data/processed/stats.json");
const landTopo = JSON.parse(fs.readFileSync(path.join(ROOT, "node_modules/world-atlas/land-50m.json"), "utf8"));
const adminTopo = rd("data/source/ne_10m_admin1_russia.topo.json");
const admin = topo.feature(adminTopo, adminTopo.objects.r);

const W = 1200, H = 800, PAD = 46;
const CENTRAL_MERIDIAN = 105;

const geoPts = offices.filter((o) => o.geo_ok && o.level !== "sorting");
const fitCollection = {
  type: "FeatureCollection",
  features: geoPts
    .filter((o) => !o.seasonal) // сезонная станция на ЗФИ не должна растягивать охват
    .map((o) => ({ type: "Feature", geometry: { type: "Point", coordinates: [o.lon, o.lat] } })),
};

const projection = d3
  .geoAzimuthalEqualArea()
  .rotate([-CENTRAL_MERIDIAN, -90])
  .fitExtent([[PAD, PAD + 70], [W - PAD, H - PAD]], fitCollection);
// небольшой запас сверху — чтобы в кадр вошли Земля Франца-Иосифа и полюсная часть
const M = 60;
projection.clipExtent([[-M, -M], [W + M, H + M]]);

const r1 = (v) => Math.round(v * 10) / 10;
const roundPath = (s) => (s ? s.replace(/-?\d+\.\d+/g, (n) => String(r1(+n))) : "");
const pathGen = d3.geoPath(projection);

// --- подложка
const land = topo.feature(landTopo, landTopo.objects.land);
const landPath = roundPath(pathGen(land));

const internal = topo.mesh(adminTopo, adminTopo.objects.r, (a, b) => a !== b);
const bordersPath = roundPath(pathGen(internal));

// регионы из выгрузки — для подписи и проверки попадания точек
const NE_NAME = {
  "Архангельская область": "Arkhangel'sk",
  "Мурманская область": "Murmansk",
  "Ненецкий автономный округ": "Nenets",
  "Республика Коми": "Komi",
  "Республика Карелия": "Karelia",
  "Ямало-Ненецкий автономный округ": "Yamal-Nenets",
  "Красноярский край": "Krasnoyarsk",
  "Республика Саха (Якутия)": "Sakha (Yakutia)",
  "Чукотский автономный округ": "Chukchi Autonomous Okrug",
};
const regionFeature = {};
// d3-geo ждёт обход по часовой стрелке; если площадь больше полусферы — кольца перевёрнуты
const rewind = (f) => {
  if (d3.geoArea(f) <= 2 * Math.PI) return f;
  const rev = (poly) => poly.map((ring) => ring.slice().reverse());
  const g = f.geometry.type === "Polygon"
    ? { type: "Polygon", coordinates: rev(f.geometry.coordinates) }
    : { type: "MultiPolygon", coordinates: f.geometry.coordinates.map(rev) };
  return { ...f, geometry: g };
};
for (const f of admin.features) regionFeature[f.properties.name] = rewind(f);

const qaOutside = [];
for (const o of geoPts) {
  const f = regionFeature[NE_NAME[o.region]];
  if (!f) continue;
  if (!d3.geoContains(f, [o.lon, o.lat])) {
    // проверяем, не лежит ли точка просто у берега (генерализация 1:50m)
    let nearest = Infinity;
    for (const ring of (f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates)) {
      for (const pt of ring[0]) nearest = Math.min(nearest, d3.geoDistance(pt, [o.lon, o.lat]) * 6371);
    }
    qaOutside.push({ index: o.index, name: o.name, region: o.region_short, km_to_border_vertex: Math.round(nearest) });
  }
}

// --- градусная сетка
const parallels = [60, 70, 80].map((lat) => ({
  lat,
  d: roundPath(pathGen({ type: "LineString", coordinates: range(-180, 181, 2).map((lon) => [lon, lat]) })),
}));
const arcticCircle = 66.5636;
const arcticPath = roundPath(pathGen({ type: "LineString", coordinates: range(-180, 181, 1).map((lon) => [lon, arcticCircle]) }));
const meridians = range(0, 360, 30).map((lon) => ({
  lon,
  d: roundPath(pathGen({ type: "LineString", coordinates: range(56, 90.01, 1).map((lat) => [lon > 180 ? lon - 360 : lon, lat]) })),
}));
const pole = projection([0, 90]).map(r1);
// подпись полярного круга — точка на 111° в. д.
const acLabel = projection([111, arcticCircle]);

// --- точки отделений
const P = (lon, lat) => projection([lon, lat]).map(r1);
const LEVEL = { capital: "c", center: "r", settlement: "s", sorting: "x" };
const clientOffices = offices.map((o) => {
  const xy = o.geo_ok ? P(o.lon, o.lat) : [null, null];
  return {
    i: o.index, n: o.name, s: o.settlement, r: o.region_short, d: o.district, c: o.center, k: o.capital,
    l: LEVEL[o.level], t: o.norm_days, dm: o.dist_moscow_km, dc: o.dist_center_km, nn: o.nn_km, nnn: o.nn_name,
    x: xy[0], y: xy[1], la: o.lat, lo: o.lon, g: o.geo_ok ? 1 : 0, ap: o.geo_approx ? 1 : 0, z: o.seasonal ? 1 : 0,
  };
});

// уникальные точки (несколько отделений в одном населённом пункте рисуем одним кружком)
const placeMap = new Map();
for (const o of clientOffices) {
  if (!o.g || o.l === "x") continue;
  const key = o.x + "," + o.y;
  if (!placeMap.has(key)) placeMap.set(key, { x: o.x, y: o.y, s: o.s, r: o.r, n: 0, l: o.l, i: o.i, ap: 1 });
  const p = placeMap.get(key);
  p.n += 1;
  if (!o.ap) p.ap = 0;
  const rank = { c: 0, r: 1, s: 2 };
  if (rank[o.l] < rank[p.l]) { p.l = o.l; p.i = o.i; p.s = o.s; }
}
const places = [...placeMap.values()];

// --- маршрут открытки: Москва → Анадырь → Лаврентия → Уэлен
const byIdx = Object.fromEntries(offices.map((o) => [o.index, o]));
const MOSCOW = [37.6173, 55.7558];
const ANADYR = [byIdx[689000].lon, byIdx[689000].lat];
const LAVR = [byIdx[689300].lon, byIdx[689300].lat];
const UELEN = [byIdx[689310].lon, byIdx[689310].lat];
const interp = d3.geoInterpolate(MOSCOW, ANADYR);
const arcCoords = range(0, 1.0001, 0.01).map((t) => interp(t));
const routeMain = roundPath(pathGen({ type: "LineString", coordinates: arcCoords }));
const routeLocal = roundPath(pathGen({ type: "LineString", coordinates: [ANADYR, LAVR, UELEN] }));
// точка, где дуга входит в кадр (для подписи «из Москвы»)
let entry = null;
for (const c of arcCoords) {
  const [x, y] = projection(c);
  if (x >= 0 && x <= W && y >= 0 && y <= H) { entry = [r1(x), r1(y)]; break; }
}

// --- рамки приближения (viewBox)
function bbox(list, padFrac = 0.18, minW = 160) {
  const xs = list.map((p) => p[0]), ys = list.map((p) => p[1]);
  let x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  let w = Math.max(x1 - x0, minW), h = Math.max(y1 - y0, minW * 0.62);
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  w *= 1 + padFrac * 2; h *= 1 + padFrac * 2;
  // приводим к соотношению сторон листа 3:2
  const ratio = W / H;
  if (w / h > ratio) h = w / ratio; else w = h * ratio;
  return [r1(cx - w / 2), r1(cy - h / 2), r1(w), r1(h)];
}
const taimyrOffices = clientOffices.filter((o) => o.g && o.d === "Таймырский Долгано-Ненецкий район");
const dud = clientOffices.find((o) => o.i === 647000);
const chukPts = [689000, 689300, 689310, 689313, 689315, 689320, 689330, 689201, 689251].map((i) => clientOffices.find((o) => o.i === i)).filter(Boolean);
const views = {
  overview: [0, 0, W, H],
  chukotka: bbox(chukPts.map((o) => [o.x, o.y]), 0.22, 120),
  taimyr: bbox(taimyrOffices.map((o) => [o.x, o.y]).concat([[dud.x, dud.y]]), 0.12, 200),
};

// подробная береговая линия (1:10m) для приближенных видов
const land10Topo = JSON.parse(fs.readFileSync(path.join(ROOT, "node_modules/world-atlas/land-10m.json"), "utf8"));
const land10 = topo.feature(land10Topo, land10Topo.objects.land);
const landDetail = {}, coastDetail = {};
const coast10 = topo.mesh(land10Topo, land10Topo.objects.land);
for (const key of ["chukotka", "taimyr"]) {
  const [vx, vy, vw, vh] = views[key];
  const m = vw * 0.08;
  const pj = d3.geoAzimuthalEqualArea().rotate(projection.rotate()).scale(projection.scale()).translate(projection.translate())
    .clipExtent([[vx - m, vy - m], [vx + vw + m, vy + vh + m]]);
  landDetail[key] = roundPath(d3.geoPath(pj)(land10));
  coastDetail[key] = roundPath(d3.geoPath(pj)(coast10));
}

// линии «последней мили» для Таймыра: от Дудинки к каждому посёлку района
const lastMile = taimyrOffices
  .filter((o) => o.l === "s")
  .reduce((acc, o) => { if (!acc.some((a) => a.s === o.s)) acc.push(o); return acc; }, [])
  .map((o) => ({ s: o.s, i: o.i, x: o.x, y: o.y, km: o.dc }));

// подписи регионов (центроид части региона, где есть отделения)
const regionLabels = Object.keys(NE_NAME).map((reg) => {
  const pts = clientOffices.filter((o) => o.g && o.r === stats.regions.find((s) => s.region === reg).short && o.z === 0);
  const xs = pts.map((p) => p.x).sort((a, b) => a - b), ys = pts.map((p) => p.y).sort((a, b) => a - b);
  return { region: reg, short: stats.regions.find((s) => s.region === reg).short, x: xs[Math.floor(xs.length / 2)], y: ys[Math.floor(ys.length / 2)] };
});

const GEO = {
  width: W, height: H,
  projection: `Азимутальная равновеликая проекция Ламберта, центр — Северный полюс, центральный меридиан ${CENTRAL_MERIDIAN}° в. д.`,
  land: landPath, landDetail, coastDetail, borders: bordersPath,
  parallels, arctic: arcticPath, arcticLabel: acLabel.map(r1), pole, meridians,
  places, views, lastMile,
  dudinka: { x: dud.x, y: dud.y },
  route: {
    main: routeMain, local: routeLocal, entry,
    points: [
      { s: "Анадырь", i: 689000, x: P(...ANADYR)[0], y: P(...ANADYR)[1] },
      { s: "Лаврентия", i: 689300, x: P(...LAVR)[0], y: P(...LAVR)[1] },
      { s: "Уэлен", i: 689310, x: P(...UELEN)[0], y: P(...UELEN)[1] },
    ],
  },
  regionLabels,
};

const DATA = {
  generated: new Date().toISOString().slice(0, 10),
  offices: clientOffices,
  stats,
  norms: {
    source: "Приказ Минцифры России от 29.04.2022 № 400 «Об утверждении нормативов частоты сбора письменной корреспонденции из почтовых ящиков, нормативов её обмена, перевозки и доставки, а также контрольных сроков пересылки письменной корреспонденции» в редакции приказа от 18.11.2025 № 1037 (действует с 01.03.2026)",
    capitalToCenter: 2, centerToSettlement: 3, hardToReachExtra: 21,
    capitals: stats.regions.map((s) => ({ region: s.region, short: s.short, city: s.capital, days: s.capital_days, km: s.capital_dist_km })),
  },
};

fs.writeFileSync(path.join(ROOT, "js/geo.js"), "/* сгенерировано scripts/build_geo.mjs */\nwindow.PS_GEO=" + JSON.stringify(GEO) + ";\n");
fs.writeFileSync(path.join(ROOT, "js/data.js"), "/* сгенерировано scripts/build_geo.mjs */\nwindow.PS_DATA=" + JSON.stringify(DATA) + ";\n");

// превью для проверки глазами
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
<rect width="${W}" height="${H}" fill="#0d1526"/>
${meridians.map((m) => `<path d="${m.d}" fill="none" stroke="#2a3a5a" stroke-width="0.6"/>`).join("")}
${parallels.map((p) => `<path d="${p.d}" fill="none" stroke="#2a3a5a" stroke-width="0.6"/>`).join("")}
<path d="${landPath}" fill="#1d2a44" stroke="#4a5d82" stroke-width="0.6"/>
<path d="${bordersPath}" fill="none" stroke="#5b6f96" stroke-width="0.5" stroke-dasharray="2 2"/>
<path d="${arcticPath}" fill="none" stroke="#c9a96b" stroke-width="0.8" stroke-dasharray="5 4"/>
<path d="${routeMain}" fill="none" stroke="#d0563d" stroke-width="1.4" stroke-dasharray="6 4"/>
${places.map((p) => `<circle cx="${p.x}" cy="${p.y}" r="${p.l === "s" ? 1.6 : 2.6}" fill="${p.l === "s" ? "#f2e6c9" : "#ffcf7a"}"/>`).join("")}
${regionLabels.map((l) => `<text x="${l.x}" y="${l.y}" fill="#9fb3d9" font-size="13" font-family="sans-serif">${l.short}</text>`).join("")}
${Object.entries(views).map(([k, v]) => `<rect x="${v[0]}" y="${v[1]}" width="${v[2]}" height="${v[3]}" fill="none" stroke="#6fd3b8" stroke-width="1"/><text x="${v[0] + 4}" y="${v[1] + 14}" fill="#6fd3b8" font-size="12">${k}</text>`).join("")}
</svg>`;
fs.mkdirSync(path.join(ROOT, "tmp"), { recursive: true });
fs.writeFileSync(path.join(ROOT, "tmp/map-preview.svg"), svg);

console.log("landDetail KB", Object.fromEntries(Object.entries(landDetail).map(([k, v]) => [k, (v.length / 1024).toFixed(0)])));
console.log("land path KB", (landPath.length / 1024).toFixed(0), "borders KB", (bordersPath.length / 1024).toFixed(0));
console.log("places", places.length, "views", JSON.stringify(views));
console.log("route entry", entry, "lastMile", lastMile.length);
console.log("QA outside region polygon:", JSON.stringify(qaOutside));
console.log("geo.js KB", (fs.statSync(path.join(ROOT, "js/geo.js")).size / 1024).toFixed(0), "data.js KB", (fs.statSync(path.join(ROOT, "js/data.js")).size / 1024).toFixed(0));
