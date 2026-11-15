/* «Открытка с Севера» — содержимое светового стола и смена сцен */
(function () {
  "use strict";
  const PS = (window.PS = window.PS || {});
  const D = window.PS_DATA, G = window.PS_GEO, art = PS.art;
  const sc = (PS.scenes = {});
  const $ = (s, el = document) => el.querySelector(s);

  /* ---------- общие помощники ---------- */
  const nf = new Intl.NumberFormat("ru-RU");
  const fmt = (n) => nf.format(n);
  const plural = (n, f) => { const a = Math.abs(n) % 100, b = a % 10; return a > 10 && a < 20 ? f[2] : b > 1 && b < 5 ? f[1] : b === 1 ? f[0] : f[2]; };
  const days = (n) => `${n} ${plural(n, ["день", "дня", "дней"])}`;
  const MONTHS_GEN = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];
  const MONTHS_NOM = ["январь", "февраль", "март", "апрель", "май", "июнь", "июль", "август", "сентябрь", "октябрь", "ноябрь", "декабрь"];
  const WEEKDAYS = ["воскресенье", "понедельник", "вторник", "среда", "четверг", "пятница", "суббота"];
  const deadline = (n) => { const d = new Date(2026, 11, 31); d.setDate(d.getDate() - n); return d; };
  const dateStr = (d) => `${d.getDate()} ${MONTHS_GEN[d.getMonth()]}`;
  sc.util = { fmt, plural, days, deadline, dateStr, WEEKDAYS, MONTHS_NOM };

  const byIndex = new Map(D.offices.map((o) => [o.i, o]));
  sc.byIndex = byIndex;
  const LEVEL_TXT = { c: "столица региона", r: "центр района или округа", s: "посёлок, село или малый город", x: "сортировочный центр" };
  sc.LEVEL_TXT = LEVEL_TXT;
  const REGION_FULL = Object.fromEntries(D.stats.regions.map((r) => [r.short, r.region]));
  sc.REGION_FULL = REGION_FULL;
  const hash = (n) => { let x = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b); x ^= x >>> 13; x = Math.imul(x, 0xc2b2ae35); x ^= x >>> 16; return (x >>> 0) / 4294967296; };

  /* ======================================================================
     КАРТА (предпроецированная, азимутальная равновеликая)
     ====================================================================== */
  let mapSvg, viewNow = G.views.overview.slice(), viewAnim = null;
  const CITY_LABELS = [
    [183001, "Мурманск", 7, -6, "start"], [163000, "Архангельск", 7, 12, "start", 1], [166000, "Нарьян-Мар", 6, -7, "start", 1],
    [169900, "Воркута", 7, 10, "start", 1], [629001, "Салехард", -7, -6, "end"], [663330, "Норильск", 7, 12, "start"],
    [647460, "Хатанга", 7, -6, "start", 1], [647340, "Диксон", -7, -6, "end", 1], [678400, "Тикси", 7, -6, "start"],
    [678830, "Черский", -7, -7, "end", 1], [689400, "Певек", -7, -7, "end", 1], [689000, "Анадырь", 8, 15, "start"],
    [689310, "Уэлен", 8, 4, "start"], [163110, "Бухта Тихая", 9, 4, "start", 1], [163055, "Белушья Губа", 8, 4, "start", 1],
  ];
  const DENSITY_POS = {
    "Мурманская обл.": [126, 196], "Архангельская обл.": [60, 470], "Карелия": [18, 252], "НАО": [214, 438],
    "Коми": [176, 540], "ЯНАО": [300, 600], "Красноярский край": [470, 640], "Якутия": [826, 540], "Чукотка": [1010, 404],
  };
  const LASTMILE_LABELS = new Set(["Хатанга", "Попигай", "Сындасско", "Новорыбная", "Диксон", "Волочанка", "Носок", "Караул", "Усть-Авам", "Хета"]);

  function buildMap() {
    const el = $("#sheet-map");
    const W = G.width, H = G.height;
    const ang = (() => {
      const [x, y] = G.arcticLabel, [px, py] = G.pole;
      let a = (Math.atan2(y - py, x - px) * 180) / Math.PI - 90;
      if (a > 90) a -= 180; if (a < -90) a += 180;
      return a;
    })();
    let s = `<svg id="map-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" style="--k:1" role="img" aria-label="Карта почтовых отделений Арктической зоны">`;
    s += `<g class="m-grat">${G.meridians.map((m) => `<path d="${m.d}"/>`).join("")}${G.parallels.map((p) => `<path d="${p.d}"/>`).join("")}</g>`;
    s += `<path class="m-land" d="${G.land}"/>`;
    for (const k in G.landDetail) s += `<g class="m-detail" data-v="${k}"><path class="m-land-detail" d="${G.landDetail[k]}"/><path class="m-coast-detail" d="${G.coastDetail[k]}"/></g>`;
    s += `<path class="m-borders" d="${G.borders}"/>`;
    s += `<path class="m-arctic" d="${G.arctic}"/>`;
    s += `<text class="m-arctic-label" transform="translate(${G.arcticLabel[0]} ${G.arcticLabel[1] - 6}) rotate(${ang.toFixed(1)})" text-anchor="middle">Северный полярный круг</text>`;

    // плотность сети: медиана до соседнего отделения по регионам
    s += `<g class="m-layer m-density" data-layer="density">`;
    for (const r of D.stats.regions) {
      const p = DENSITY_POS[r.short]; if (!p) continue;
      s += `<text x="${p[0]}" y="${p[1]}">${r.median_nn_km} км</text><text class="sub" x="${p[0]}" y="${p[1] + 14}">${r.short}</text>`;
    }
    s += `</g>`;

    // точки
    s += `<g class="m-places">`;
    for (const p of G.places) {
      const cls = p.l === "c" ? "pl-c" : p.l === "r" ? "pl-r" : "pl-s";
      const r = p.l === "c" ? 3.6 : p.l === "r" ? 2.7 : 1.9;
      s += `<circle class="${cls}${p.ap ? " pl-ap" : ""}" cx="${p.x}" cy="${p.y}" r="${r}" data-i="${p.i}"/>`;
    }
    s += `</g>`;

    // маршрут
    const rp = G.route.points;
    s += `<g class="m-layer m-route" data-layer="route">`;
    s += `<path d="${G.route.main}"/><path class="local" d="${G.route.local}"/>`;
    for (const p of rp) s += `<circle cx="${p.x}" cy="${p.y}" r="4.5"/>`;
    if (G.route.entry) s += `<text x="${G.route.entry[0] + 8}" y="${G.route.entry[1] - 10}">из Москвы</text>`;
    s += `<text x="${rp[0].x - 10}" y="${rp[0].y + 20}" text-anchor="end">Анадырь</text>`;
    s += `</g>`;
    // подписи для приближения к Чукотке
    const mid = { x: (rp[1].x + rp[2].x) / 2, y: (rp[1].y + rp[2].y) / 2 };
    s += `<g class="m-layer m-route" data-layer="chuk">`;
    s += `<text x="${rp[1].x + 7}" y="${rp[1].y + 14}">Лаврентия</text><text class="km" x="${rp[1].x + 7}" y="${rp[1].y + 28}">+2 дня</text>`;
    s += `<text x="${rp[2].x + 7}" y="${rp[2].y - 6}">Уэлен</text><text class="km" x="${rp[2].x + 7}" y="${rp[2].y + 8}">+3 дня</text>`;
    s += `<text class="km" x="${mid.x - 8}" y="${mid.y + 4}" text-anchor="end">82 км</text>`;
    s += `</g>`;

    // последняя миля на Таймыре
    s += `<g class="m-layer m-lastmile" data-layer="lastmile">`;
    for (const m of G.lastMile) s += `<line x1="${G.dudinka.x}" y1="${G.dudinka.y}" x2="${m.x}" y2="${m.y}"/>`;
    for (const m of G.lastMile) {
      if (!LASTMILE_LABELS.has(m.s)) continue;
      s += `<text x="${m.x + 4}" y="${m.y - 4}">${m.s}, ${fmt(m.km)} км</text>`;
    }
    s += `<text class="hub" x="${G.dudinka.x - 6}" y="${G.dudinka.y + 15}" text-anchor="end">Дудинка</text>`;
    s += `</g>`;

    // подписи городов
    s += `<g class="m-labels" data-layer="labels">`;
    for (const [i, name, dx, dy, anchor, minor] of CITY_LABELS) {
      const o = byIndex.get(i); if (!o || !o.g) continue;
      s += `<text class="m-label${name.length > 9 ? " m-label--sm" : ""}${minor ? " m-label--minor" : ""}" x="${o.x + dx}" y="${o.y + dy}" text-anchor="${anchor}">${name}</text>`;
    }
    s += `</g></svg>`;
    el.innerHTML = s;
    mapSvg = $("#map-svg");
    bindMapTooltip();
    applyVB(viewNow);
    if (window.ResizeObserver) new ResizeObserver(() => applyVB(viewNow)).observe(mapSvg);
  }

  let unit = 1; // сколько экранных пикселей в одной единице карты
  function applyVB(vb) {
    viewNow = vb;
    mapSvg.setAttribute("viewBox", vb.map((v) => v.toFixed(2)).join(" "));
    unit = (mapSvg.clientWidth || G.width) / vb[2];
    mapSvg.style.setProperty("--k", unit.toFixed(4));
  }
  sc.refreshMapUnit = () => { if (mapSvg) applyVB(viewNow); };
  function showDetail(name) {
    const land = mapSvg.querySelector(".m-land");
    mapSvg.querySelectorAll(".m-detail").forEach((g) => g.classList.toggle("is-on", g.dataset.v === name));
    land.classList.toggle("is-off", name !== "overview");
  }
  function setView(name) {
    const target = G.views[name] || G.views.overview;
    const from = viewNow.slice();
    if (viewAnim) cancelAnimationFrame(viewAnim);
    if (name === "overview") showDetail("overview");
    if (PS.reduced() || from.every((v, i) => Math.abs(v - target[i]) < 0.01)) { applyVB(target.slice()); showDetail(name); return; }
    const t0 = performance.now(), dur = 1100;
    const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
    // интерполяция в логарифме масштаба, чтобы приближение шло равномерно
    const lw0 = Math.log(from[2]), lw1 = Math.log(target[2]);
    const step = (now) => {
      const t = Math.min(1, (now - t0) / dur), e = ease(t);
      const w = Math.exp(lw0 + (lw1 - lw0) * e), h = (w * from[3]) / from[2];
      const cx0 = from[0] + from[2] / 2, cy0 = from[1] + from[3] / 2, cx1 = target[0] + target[2] / 2, cy1 = target[1] + target[3] / 2;
      const cx = cx0 + (cx1 - cx0) * e, cy = cy0 + (cy1 - cy0) * e;
      applyVB([cx - w / 2, cy - h / 2, w, h]);
      if (t < 1) viewAnim = requestAnimationFrame(step); else { viewAnim = null; showDetail(name); }
    };
    viewAnim = requestAnimationFrame(step);
  }

  function setLayers(on) {
    mapSvg.querySelectorAll(".m-layer").forEach((g) => g.classList.toggle("is-on", on.includes(g.dataset.layer)));
    const labels = mapSvg.querySelector(".m-labels");
    labels.style.opacity = on.includes("nolabels") ? 0 : 1;
  }

  /* подсказка по точке */
  function bindMapTooltip() {
    const tip = $("#tooltip"), stage = $("#stage");
    let hoverEl = null;
    const pick = (e) => {
      const ctm = mapSvg.getScreenCTM(); if (!ctm) return null;
      const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
      let best = null, bd = (14 / unit) ** 2;
      for (const p of G.places) {
        const d = (p.x - pt.x) ** 2 + (p.y - pt.y) ** 2;
        if (d < bd) { bd = d; best = p; }
      }
      return best;
    };
    const show = (e) => {
      if (!$("#sheet-map").classList.contains("is-on")) return hide();
      const p = pick(e);
      if (!p) return hide();
      const o = byIndex.get(p.i);
      const same = D.offices.filter((q) => q.g && q.x === p.x && q.y === p.y && q.l !== "x");
      const names = [...new Set(same.map((q) => q.s))];
      let html = `<b>${names.join(", ")}</b>${o.r}, ${o.d}`;
      if (same.length > 1) html += `<br>отделений: ${same.length}`;
      if (o.t) html += `<br>из Москвы по нормативу: ${days(o.t)}`;
      if (o.z) html += `<br>сезонное отделение`;
      if (p.ap) html += `<br>координаты приблизительные`;
      tip.innerHTML = html;
      const sr = stage.getBoundingClientRect();
      tip.style.left = `${Math.min(sr.width - 130, Math.max(130, e.clientX - sr.left))}px`;
      tip.style.top = `${e.clientY - sr.top}px`;
      tip.hidden = false;
      const el = mapSvg.querySelector(`circle[data-i="${p.i}"]`);
      if (hoverEl && hoverEl !== el) hoverEl.classList.remove("is-hover");
      if (el) { el.classList.add("is-hover"); hoverEl = el; }
    };
    const hide = () => { tip.hidden = true; if (hoverEl) hoverEl.classList.remove("is-hover"); hoverEl = null; };
    mapSvg.addEventListener("pointermove", (e) => { if (e.pointerType === "mouse") show(e); });
    mapSvg.addEventListener("pointerdown", (e) => { if (e.pointerType !== "mouse") show(e); });
    mapSvg.addEventListener("pointerleave", hide);
    document.addEventListener("scroll", hide, { passive: true });
  }

  /* ======================================================================
     ГРАФИКИ рисуются в натуральную величину листа: 1 единица = 1 пиксель,
     поэтому подписи одинаково читаются на телефоне и на большом экране
     ====================================================================== */
  function sheetSize(el) {
    const W = Math.round(el.clientWidth) || 900, H = Math.round(el.clientHeight) || 600;
    return { W: Math.max(280, W), H: Math.max(190, H), narrow: W < 560 };
  }
  const tickStep = (narrow) => (narrow ? 2000 : 1000);

  /* ГРАФИК 1. Москва → столица региона: расстояние и срок */
  function buildCapitals() {
    const el = $("#sheet-capitals");
    const { W, H, narrow } = sheetSize(el);
    const caps = D.norms.capitals.slice().sort((a, b) => a.km - b.km);
    const HL = new Set(["Петрозаводск", "Анадырь", "Красноярск", "Салехард"]);
    let s = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="График: расстояние от Москвы до столиц девяти регионов и контрольный срок пересылки письма">`;
    if (narrow) {
      // список: длина полосы — километры, справа — дни; полосы растут, дни почти не меняются
      const m = { l: 92, r: 52, t: 46, b: 22 };
      const rowH = (H - m.t - m.b) / caps.length;
      const x = (km) => m.l + (km / 6400) * (W - m.l - m.r);
      s += `<text class="ch-title" x="10" y="20">Из Москвы в столицу региона</text>`;
      s += `<text class="ch-sub" x="10" y="36">км по прямой и контрольный срок, дней</text>`;
      caps.forEach((c, i) => {
        const yy = m.t + i * rowH + rowH / 2;
        s += `<g class="ch-cap${HL.has(c.city) ? " hl" : ""}"><text x="${m.l - 8}" y="${yy + 4}" text-anchor="end">${c.city}</text>`;
        s += `<line x1="${m.l}" x2="${x(c.km)}" y1="${yy}" y2="${yy}" stroke="#3E3A7A" stroke-width="${Math.max(3, rowH * 0.32)}"/>`;
        s += `<text class="km" x="${x(c.km) + 5}" y="${yy + 4}">${fmt(c.km)}</text>`;
        s += `<text x="${W - 10}" y="${yy + 5}" text-anchor="end" style="font-weight:600">${c.days}</text></g>`;
      });
      s += `<text class="ch-hl-text" x="${W - 10}" y="${H - 6}" text-anchor="end">6 дней и на 696, и на 6 191 км</text>`;
    } else {
      const m = { l: 92, r: 46, t: 110, b: 82 };
      const x = (km) => m.l + (km / 6500) * (W - m.l - m.r);
      const y = (d) => m.t + ((7 - d) / (7 - 3.5)) * (H - m.t - m.b);
      const LBL = {
        "Петрозаводск": [-6, -36, "middle"], "Архангельск": [-10, 34, "middle"], "Сыктывкар": [18, -22, "start"],
        "Мурманск": [-14, -26, "end"], "Нарьян-Мар": [16, 32, "start"], "Салехард": [0, 34, "middle"],
        "Красноярск": [0, 34, "middle"], "Якутск": [0, -36, "middle"], "Анадырь": [0, -36, "middle"],
      };
      s += `<text class="ch-title" x="${m.l - 50}" y="46">Из Москвы в столицу региона</text>`;
      s += `<text class="ch-sub" x="${m.l - 50}" y="68">Контрольный срок пересылки письма и расстояние по прямой</text>`;
      s += `<g class="ch-grid">`;
      for (let d = 4; d <= 6; d++) s += `<line x1="${m.l}" x2="${W - m.r}" y1="${y(d)}" y2="${y(d)}"/>`;
      s += `</g><g class="ch-axis"><line x1="${m.l}" x2="${W - m.r}" y1="${H - m.b}" y2="${H - m.b}"/>`;
      for (let k = 0; k <= 6000; k += tickStep(narrow)) s += `<line x1="${x(k)}" x2="${x(k)}" y1="${H - m.b}" y2="${H - m.b + 6}"/><text x="${x(k)}" y="${H - m.b + 24}" text-anchor="middle">${fmt(k)}</text>`;
      s += `<text x="${W - m.r}" y="${H - m.b + 46}" text-anchor="end">км от Москвы</text>`;
      for (let d = 4; d <= 6; d++) s += `<text x="${m.l - 14}" y="${y(d) + 5}" text-anchor="end">${days(d)}</text>`;
      s += `</g>`;
      const pz = caps.find((c) => c.city === "Петрозаводск"), an = caps.find((c) => c.city === "Анадырь");
      s += `<path class="ch-hl-line" d="M${x(pz.km) + 16} ${y(6)} H${x(an.km) - 16}"/>`;
      s += `<text class="ch-hl-text" x="${(x(pz.km) + x(an.km)) / 2}" y="${y(6) + 22}" text-anchor="middle">одинаково: 6 дней на ${fmt(pz.km)} и на ${fmt(an.km)} км</text>`;
      for (const c of caps) {
        const cx = x(c.km), cy = y(c.days), [dx, dy, anc] = LBL[c.city] || [0, -36, "middle"];
        s += `<g class="ch-cap${HL.has(c.city) ? " hl" : ""}"><circle cx="${cx}" cy="${cy}" r="12"/><circle class="ring2" cx="${cx}" cy="${cy}" r="6.5"/>`;
        s += `<text x="${cx + dx}" y="${cy + dy}" text-anchor="${anc}">${c.city}</text><text class="km" x="${cx + dx}" y="${cy + dy + 15}" text-anchor="${anc}">${fmt(c.km)} км</text></g>`;
      }
      s += `<text class="ch-note" x="${m.l - 50}" y="${H - 14}">Приказ Минцифры России от 29.04.2022 № 400 в редакции от 18.11.2025, приложение № 1</text>`;
    }
    el.innerHTML = s + `</svg>`;
  }

  /* ГРАФИК 2. 789 отделений: расстояние от Москвы и нормативный срок */
  function buildSteps() {
    const el = $("#sheet-steps");
    const { W, H, narrow } = sheetSize(el);
    const m = narrow ? { l: 30, r: 12, t: 62, b: 38 } : { l: 84, r: 40, t: 126, b: 76 };
    const x = (km) => m.l + (km / 6600) * (W - m.l - m.r);
    const y = (d) => m.t + ((11.6 - d) / (11.6 - 3.5)) * (H - m.t - m.b);
    let s = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="График: 789 отделений по расстоянию от Москвы и нормативному сроку пересылки">`;
    if (narrow) {
      s += `<text class="ch-title" x="10" y="20">Срок из Москвы, по отделениям</text>`;
      s += `<g class="ch-legend" transform="translate(10 40)"><circle class="ch-dot c" cx="5" cy="-4" r="3.6"/><text x="13" y="0">столица</text><circle class="ch-dot r" cx="72" cy="-4" r="3.2"/><text x="80" y="0">центр района</text><circle class="ch-dot s" cx="168" cy="-4" r="2.4" style="opacity:1"/><text x="176" y="0">село</text></g>`;
    } else {
      s += `<text class="ch-title" x="${m.l - 50}" y="44">Срок пересылки письма из Москвы, по отделениям</text>`;
      s += `<text class="ch-sub" x="${m.l - 50}" y="66">Каждая точка — отделение. Срок растёт со ступенью, а не с расстоянием</text>`;
      s += `<g class="ch-legend" transform="translate(${m.l - 50} 96)"><circle class="ch-dot c" cx="6" cy="-4" r="4.2"/><text x="16" y="0">столица региона</text><circle class="ch-dot r" cx="156" cy="-4" r="3.8"/><text x="166" y="0">центр района или округа</text><circle class="ch-dot s" cx="366" cy="-4" r="2.8" style="opacity:1"/><text x="376" y="0">посёлок, село, малый город</text></g>`;
    }
    s += `<g class="ch-grid">`;
    for (let d = 4; d <= 11; d++) s += `<line x1="${m.l}" x2="${W - m.r}" y1="${y(d)}" y2="${y(d)}"/>`;
    s += `</g><g class="ch-axis"><line x1="${m.l}" x2="${W - m.r}" y1="${H - m.b}" y2="${H - m.b}"/>`;
    for (let k = 0; k <= 6000; k += tickStep(narrow)) s += `<line x1="${x(k)}" x2="${x(k)}" y1="${H - m.b}" y2="${H - m.b + 5}"/><text x="${x(k)}" y="${H - m.b + (narrow ? 17 : 24)}" text-anchor="middle">${fmt(k)}</text>`;
    if (!narrow) s += `<text x="${W - m.r}" y="${H - m.b + 46}" text-anchor="end">км от Москвы</text>`;
    for (let d = 4; d <= 11; d++) if (!narrow || d % 2 === 1) s += `<text x="${m.l - (narrow ? 6 : 14)}" y="${y(d) + 4}" text-anchor="end">${d === 11 && !narrow ? days(11) : d}</text>`;
    s += `</g>`;
    const pts = D.offices.filter((o) => o.g && o.t && o.dm);
    const order = { s: 0, r: 1, c: 2 };
    pts.sort((a, b) => order[a.l] - order[b.l]);
    const band = (y(4) - y(5)) * 0.52, jxw = narrow ? 6 : 18, rs = narrow ? 0.7 : 1;
    s += `<g>`;
    for (const o of pts) {
      const jy = (hash(o.i) - 0.5) * band, jx = (hash(o.i * 7 + 3) - 0.5) * jxw;
      const r = (o.l === "c" ? 4.2 : o.l === "r" ? 3.6 : 2.6) * rs;
      s += `<circle class="ch-dot ${o.l}" cx="${(x(o.dm) + jx).toFixed(1)}" cy="${(y(o.t) + jy).toFixed(1)}" r="${r.toFixed(1)}"/>`;
    }
    s += `</g>`;
    const PICK = narrow
      ? [[186522, "Колежма", "11 дней", 10, -22, "start"], [689310, "Уэлен", "11 дней", -10, -22, "end"], [647474, "Попигай", "9 дней", 10, 30, "start"]]
      : [[186522, "Колежма, Карелия", "948 км, 11 дней", -14, -40, "end"], [689310, "Уэлен, Чукотка", "6 263 км, 11 дней", -16, -40, "end"], [647474, "Попигай, Таймыр", "3 619 км, 9 дней", 16, 46, "start"]];
    s += `<g class="ch-pick">`;
    for (const [i, a, b, dx, dy, anc] of PICK) {
      const o = byIndex.get(i), cx = x(o.dm), cy = y(o.t);
      s += `<circle cx="${cx}" cy="${cy}" r="${narrow ? 7 : 9}"/><line x1="${cx + Math.sign(dx) * 5}" y1="${cy + Math.sign(dy) * 5}" x2="${cx + dx}" y2="${cy + dy + (dy < 0 ? 6 : -12)}"/>`;
      s += `<text x="${cx + dx}" y="${cy + dy - (dy < 0 ? 9 : 0)}" text-anchor="${anc}">${a}</text><text class="sub" x="${cx + dx}" y="${cy + dy + (dy < 0 ? 5 : 14)}" text-anchor="${anc}">${b}</text>`;
    }
    s += `</g>`;
    if (!narrow) s += `<text class="ch-note" x="${m.l - 50}" y="${H - 12}">Без продления для труднодоступных пунктов. Расстояние по прямой. Точки по вертикали слегка разнесены, чтобы не сливаться</text>`;
    el.innerHTML = s + `</svg>`;
  }

  /* ГРАФИК 3. Последняя ступень: километры в тех же трёх днях */
  function buildLastMile() {
    const el = $("#sheet-lastmile");
    const { W, H, narrow } = sheetSize(el);
    const regs = D.stats.regions.slice().sort((a, b) => a.median_last_mile_km - b.median_last_mile_km);
    const m = narrow ? { l: 118, r: 48, t: 46, b: 16 } : { l: 210, r: 70, t: 120, b: 64 };
    const max = 320, bh = (H - m.t - m.b) / regs.length;
    const x = (v) => m.l + (v / max) * (W - m.l - m.r);
    let s = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="График: медианное расстояние от центра района до села по регионам">`;
    s += `<text class="ch-title" x="${narrow ? 10 : 40}" y="${narrow ? 20 : 48}">От центра района до села</text>`;
    s += `<text class="ch-sub" x="${narrow ? 10 : 40}" y="${narrow ? 36 : 70}">${narrow ? "медиана, км; норматив везде 3 дня" : "Медиана расстояния по прямой, км. Норматив на этот отрезок везде один: 3 дня"}</text>`;
    if (!narrow) {
      s += `<g class="ch-grid">`;
      for (let v = 0; v <= 300; v += 100) s += `<line x1="${x(v)}" x2="${x(v)}" y1="${m.t - 10}" y2="${H - m.b}"/>`;
      s += `</g><g class="ch-axis">`;
      for (let v = 0; v <= 300; v += 100) s += `<text x="${x(v)}" y="${H - m.b + 22}" text-anchor="middle">${v}</text>`;
      s += `</g>`;
    }
    regs.forEach((r, i) => {
      const yy = m.t + i * bh, v = r.median_last_mile_km;
      const hot = v >= 150 ? " hot" : "";
      s += `<g class="ch-bar${hot}"><text x="${m.l - 10}" y="${yy + bh / 2 + 4}" text-anchor="end">${r.short}</text>`;
      s += `<rect x="${m.l}" y="${(yy + bh * 0.2).toFixed(1)}" width="${(x(v) - m.l).toFixed(1)}" height="${(bh * 0.6).toFixed(1)}"/>`;
      s += `<text class="v" x="${x(v) + 6}" y="${yy + bh / 2 + 4}">${v} км</text></g>`;
    });
    if (!narrow) s += `<text class="ch-note" x="40" y="${H - 14}">Самые далёкие от своего центра района: Сындасско и Попигай на Таймыре, 887 и 886 км от Дудинки</text>`;
    el.innerHTML = s + `</svg>`;
  }
  let chartW = 0;
  sc.rebuildCharts = function (force) {
    const w = $("#sheet-capitals").clientWidth;
    if (!force && Math.abs(w - chartW) < 16) return;
    chartW = w;
    buildCapitals(); buildSteps(); buildLastMile();
  };

  /* ======================================================================
     ФОРМУЛА 11 + 21 = 32 И ЛИСТКИ ОТРЫВНОГО КАЛЕНДАРЯ
     ====================================================================== */
  function buildCalendar() {
    const op = (t) => `<span class="op" aria-hidden="true">${t}</span>`;
    const idx = (n, cls = "") => `<span class="${cls}">${art.indexDigits(String(n), { h: 60, stroke: 6.2, gap: 22, label: String(n) })}</span>`;
    const leaf = (d, cls, note) => {
      const sun = d.getDay() === 0;
      return `<div class="leaf ${cls}"><div class="leaf__month">${MONTHS_NOM[d.getMonth()]} 2026</div><div class="leaf__day${sun ? " sun" : ""}">${d.getDate()}</div><div class="leaf__wd">${WEEKDAYS[d.getDay()]}</div><p class="leaf__note">${note}</p></div>`;
    };
    $("#sheet-calendar").innerHTML = `
<div class="cal-rule"><div class="cal-rule__eq">${idx(11)}${op("+")}${idx(21)}${op("=")}${idx(32, "sum")}</div>
<div class="cal-rule__cap"><span>дней по нормативу<br>до Уэлена</span><span>дней можно добавить<br>труднодоступному посёлку</span><span>дней всего</span></div></div>
<div class="cal-dates">${leaf(deadline(32), "leaf--hard", "Последний день отправки, если посёлок признан труднодоступным: 32 дня в пути")}${leaf(deadline(11), "leaf--norm", "Последний день отправки по обычному нормативу: 11 дней в пути")}</div>`;
  }

  /* ======================================================================
     КВИТАНЦИЯ ПО ОТДЕЛЕНИЮ
     ====================================================================== */
  sc.renderReceipt = function (i) {
    const o = byIndex.get(i) || byIndex.get(689310);
    const el = $("#sheet-receipt");
    let rows = "";
    if (o.l === "x") {
      rows = `<div class="receipt__row"><span>Это магистральный сортировочный центр</span><b>письма не выдаёт</b></div>`;
    } else {
      const d1 = deadline(o.t), d2 = deadline(o.t + 21);
      rows += `<div class="receipt__row"><span>Отправить к 31 декабря до</span><b>${dateStr(d1)}, ${WEEKDAYS[d1.getDay()]}</b></div>`;
      rows += `<div class="receipt__row"><span>Если посёлок признан труднодоступным: ${days(o.t + 21)}</span><b class="receipt__seal">${dateStr(d2)}, ${WEEKDAYS[d2.getDay()]}</b></div>`;
      rows += `<div class="receipt__row"><span>От Москвы по прямой</span><b>${o.dm ? fmt(o.dm) + " км" : "нет координат"}</b></div>`;
      if (o.l === "s") rows += `<div class="receipt__row"><span>До центра района (${o.c})</span><b>${o.dc ? fmt(o.dc) + " км" : "координаты приблизительные"}</b></div>`;
    }
    el.innerHTML = `<div class="receipt"><p class="receipt__head">Справка о контрольном сроке</p>
<p class="receipt__name">${o.s} <span style="font-size:.55em;color:var(--ink-soft)">${o.i}</span></p>
<p class="receipt__meta">${o.d}, ${REGION_FULL[o.r] || o.r}. ${LEVEL_TXT[o.l][0].toUpperCase() + LEVEL_TXT[o.l].slice(1)}${o.z ? ", работает сезонно" : ""}</p>
${o.t ? `<div class="receipt__days">${art.indexDigits(String(o.t), { h: 60, stroke: 6, gap: 22, label: String(o.t) })}<span>${plural(o.t, ["день", "дня", "дней"])} по нормативу<br>для письма из Москвы</span></div>` : ""}
${rows}</div>`;
  };

  /* ======================================================================
     ДОКУМЕНТЫ ДЛЯ ШТЕМПЕЛЯ
     ====================================================================== */
  const docs = {};
  sc.docs = docs;
  sc.POSTMARKS = {
    1: { top: "Москва", bottom: "101000 почтамт", date: "20 12 26", hour: "18", letter: "а", seed: 101 },
    2: { top: "Анадырь", bottom: "689000 Чукотский АО", date: "26 12 26", hour: "09", letter: "б", seed: 202 },
    3: { top: "Лаврентия", bottom: "689300 Чукотский р-н", date: "28 12 26", hour: "14", letter: "в", seed: 303 },
    4: { top: "Уэлен", bottom: "689310 Чукотский р-н", date: "31 12 26", hour: "22", letter: "г", seed: 404 },
  };
  function cardHTML() {
    return `<span class="card__title">Почтовая карточка</span>
<div class="card__msg"><p>Дорогие мои! С Новым годом! Пусть пурга будет короткой, а&nbsp;самолёты летают по&nbsp;расписанию.</p><p>Обнимаю, ваша Н.</p></div>
<div class="card__addr"><div class="card__stamp">${art.postageStamp("night", { withText: true })}</div>
<div class="card__line"><small>Куда</small>Чукотский АО, с. Уэлен</div>
<div class="card__line"><small>Кому</small>Тымнэ Н. А.</div>
<div class="card__line"><small></small>ул. Ленина, 3</div>
<div style="height:2.2em"></div></div>
<div class="card__index" aria-label="Индекс 689310">${art.indexDigits("689310", { h: 30, stroke: 3, gap: 13, box: true })}</div>`;
  }
  function makeDoc(name, cls, rot, target, html) {
    const el = document.createElement("div");
    el.className = `doc ${cls}`;
    el.dataset.doc = name;
    el.dataset.rot = rot;
    el.style.setProperty("--rot", rot + "deg");
    el.innerHTML = html + `<span class="doc__target" style="left:${target[0] * 100}%;top:${target[1] * 100}%"></span>`;
    el.dataset.tx = target[0]; el.dataset.ty = target[1];
    $("#docs").appendChild(el);
    docs[name] = el;
    return el;
  }
  function buildDocs() {
    makeDoc("card1", "doc--card", -1.6, [0.87, 0.24], cardHTML());
    const caps = D.norms.capitals.slice().sort((a, b) => a.km - b.km);
    makeDoc("vedomost", "doc--form", 1.2, [0.8, 0.9], `<p class="form__head">Ведомость</p><p class="form__title">Контрольные сроки пересылки письменной корреспонденции</p>
<p class="form__sub">Из Москвы в столицы регионов, календарных дней. Приказ Минцифры России от 29.04.2022 № 400 в редакции от 18.11.2025</p>
<table class="form__table"><thead><tr><th>Город</th><th style="text-align:right">км по прямой</th><th style="text-align:right">дней</th></tr></thead><tbody>
${caps.map((c) => `<tr class="${c.city === "Анадырь" ? "hl" : ""}"><td>${c.city}</td><td class="n">${fmt(c.km)}</td><td class="n">${c.days}</td></tr>`).join("")}</tbody></table>`);
    makeDoc("routesheet", "doc--route", -1, [0.8, 0.5], `<p class="form__head">Маршрутный лист</p><p class="form__title">Москва — Уэлен</p>
<p class="form__sub">Нормативные сроки по ступеням, календарных дней</p>
<ol class="route-list"><li><b>Москва → Анадырь</b><span>столица Чукотского автономного округа</span><em>6</em></li>
<li><b>Анадырь → Лаврентия</b><span>центр Чукотского района</span><em>+2</em></li>
<li><b>Лаврентия → Уэлен</b><span>село</span><em>+3</em></li>
<li class="total"><b>Итого</b><span>столько же, сколько до карельской Колежмы</span><em>${art.indexDigits("11", { h: 34, stroke: 4, gap: 12, label: "11" })}</em></li></ol>`);
    makeDoc("card2", "doc--card", 1.3, [0.68, 0.7], cardHTML());
  }
  /** перенести первый оттиск на открытку, которая вернулась в Уэлен */
  sc.copyImpression = function (im, toDoc) {
    toDoc.querySelectorAll(".impression.copy").forEach((n) => n.remove());
    if (!im) return;
    const c = document.createElement("div");
    c.className = "impression copy";
    c.style.left = `${im.x * 100}%`; c.style.top = `${im.y * 100}%`;
    c.style.transform = `rotate(${im.rot}deg)`;
    c.innerHTML = art.postmark({ ...sc.POSTMARKS[1], size: 112 });
    toDoc.insertBefore(c, toDoc.querySelector(".doc__target"));
  };

  /* ======================================================================
     ФИНАЛ: пять оттисков маршрута
     ====================================================================== */
  sc.renderOutro = function (finalMark) {
    const items = [1, 2, 3, 4].map((g) => ({ pm: sc.POSTMARKS[g], cap: `${sc.POSTMARKS[g].top}, ${sc.POSTMARKS[g].date.replace(/ /g, ".")}` }));
    if (finalMark) items.push({ pm: finalMark, cap: `${finalMark.top}, ваша открытка` });
    $("#sheet-outro").innerHTML = items.map((it, i) => `<div class="outro-mark" style="transform:rotate(${[-6, 4, -3, 7, -2][i]}deg)">${art.postmark({ ...it.pm, size: 140 })}<span>${it.cap}</span></div>`).join("");
  };

  /* ======================================================================
     СЦЕНЫ
     ====================================================================== */
  const SCENES = {
    hero: { sheet: "map", map: { view: "overview", layers: ["nolabels"], dim: true }, hero: true, clock: "18:00" },
    intro: { sheet: "map", map: { view: "overview", layers: [] , dim: true }, clock: "18:00" },
    gate1: { sheet: "map", map: { view: "overview", layers: ["nolabels"], dim: true }, doc: "card1", clock: "18:05" },
    "map-all": { sheet: "map", map: { view: "overview", layers: [] }, clock: "19:10" },
    "map-density": { sheet: "map", map: { view: "overview", layers: ["density", "nolabels"] }, clock: "19:20" },
    "map-route": { sheet: "map", map: { view: "overview", layers: ["route"] }, clock: "19:30" },
    gate2: { sheet: "map", map: { view: "overview", layers: ["route", "nolabels"], dim: true }, doc: "vedomost", clock: "19:40" },
    capitals: { sheet: "capitals", clock: "20:30" },
    "capitals-hl": { sheet: "capitals", hl: true, clock: "20:45" },
    gate3: { sheet: "capitals", dim: true, doc: "routesheet", clock: "21:00" },
    steps: { sheet: "steps", clock: "21:40" },
    "steps-hl": { sheet: "steps", hl: true, clock: "21:55" },
    gate4: { sheet: "steps", dim: true, doc: "card2", clock: "22:10" },
    "map-chukotka": { sheet: "map", map: { view: "chukotka", layers: ["route", "chuk", "nolabels"] }, clock: "22:40" },
    lastmile: { sheet: "lastmile", clock: "22:55" },
    "map-taimyr": { sheet: "map", map: { view: "taimyr", layers: ["lastmile", "nolabels"] }, clock: "23:10" },
    rule21: { sheet: "calendar", cal: "rule", clock: "23:25" },
    calendar: { sheet: "calendar", cal: "dates", clock: "23:35" },
    lookup: { sheet: "receipt", clock: "23:45" },
    final: { sheet: "postcard", clock: "23:55" },
    outro: { sheet: "outro", clock: "00:00" },
  };
  sc.SCENES = SCENES;
  const SHEETS = { map: "#sheet-map", capitals: "#sheet-capitals", steps: "#sheet-steps", lastmile: "#sheet-lastmile", calendar: "#sheet-calendar", receipt: "#sheet-receipt", postcard: "#sheet-postcard", outro: "#sheet-outro" };
  let current = null, clockNow = "";

  function setClock(t) {
    if (t === clockNow) return;
    clockNow = t;
    $("#clock").innerHTML = art.dotMatrix(t, { dot: 6, gap: 2.2 });
  }
  sc.current = () => current;

  sc.apply = function (key, force) {
    if (key === current && !force) return;
    const s = SCENES[key];
    if (!s) return;
    current = key;
    for (const [name, sel] of Object.entries(SHEETS)) {
      const el = $(sel);
      el.classList.toggle("is-on", name === s.sheet);
      el.classList.toggle("is-dim", name === s.sheet && !!s.dim);
    }
    if (s.sheet === "map") {
      setView(s.map.view);
      setLayers(s.map.layers || []);
      mapSvg.classList.toggle("map-dim", !!s.map.dim);
      $("#sheet-map").classList.toggle("is-dim", false);
    }
    $("#sheet-capitals").classList.toggle("is-hl", !!s.hl && s.sheet === "capitals");
    $("#sheet-steps").classList.toggle("is-hl", !!s.hl && s.sheet === "steps");
    if (s.cal) $("#sheet-calendar").dataset.mode = s.cal;
    for (const [name, el] of Object.entries(docs)) {
      const on = name === s.doc;
      if (on) el.classList.remove("is-filed");
      el.classList.toggle("is-on", on);
    }
    $("#stage").classList.toggle("is-hero", !!s.hero);
    setClock(s.clock);
    document.dispatchEvent(new CustomEvent("ps:scene", { detail: { key, scene: s } }));
  };

  sc.init = function () {
    buildMap();
    sc.rebuildCharts(true);
    buildCalendar();
    buildDocs();
    sc.renderReceipt(689310);
    sc.renderOutro(null);
    setClock("18:00");
  };
})();
