/* «Открытка с Севера» — графика: индексные цифры, табло, штемпель, оттиски, марки, рисунки открыток.
   Всё рисуется кодом (SVG и canvas), без внешних изображений. */
(function () {
  "use strict";
  const PS = (window.PS = window.PS || {});
  const art = (PS.art = {});
  let uid = 0;
  const nextId = (p) => `${p}${++uid}`;

  /* ---------- детерминированный генератор случайных чисел ---------- */
  art.rng = function (seed) {
    let s = (seed >>> 0) || 1;
    return function () {
      s ^= s << 13; s >>>= 0;
      s ^= s >>> 17;
      s ^= s << 5; s >>>= 0;
      return (s >>> 0) / 4294967296;
    };
  };

  /* ---------- индексные цифры (шаблон с конвертов СССР, 1971) ----------
     Девять отрезков: три горизонтали, четыре половинки вертикалей, две диагонали «/». */
  const SEG = {
    top: [[0, 0], [1, 0]], mid: [[0, 1], [1, 1]], bot: [[0, 2], [1, 2]],
    lu: [[0, 0], [0, 1]], ll: [[0, 1], [0, 2]], ru: [[1, 0], [1, 1]], rl: [[1, 1], [1, 2]],
    du: [[1, 0], [0, 1]], dl: [[1, 1], [0, 2]],
  };
  const DIGIT = {
    0: ["top", "ru", "rl", "bot", "ll", "lu"],
    1: ["du", "ru", "rl"],
    2: ["top", "ru", "dl", "bot"],
    3: ["top", "du", "mid", "rl", "bot"],
    4: ["lu", "mid", "ru", "rl"],
    5: ["top", "lu", "mid", "rl", "bot"],
    6: ["du", "ll", "bot", "rl", "mid"],
    7: ["top", "du", "ll"],
    8: ["top", "mid", "bot", "lu", "ll", "ru", "rl"],
    9: ["top", "lu", "ru", "mid", "dl"],
  };
  art.DIGIT = DIGIT;

  /** SVG-строка с цифрами индекса. opts: h (высота цифры), color, grid (показывать пунктир шаблона), box (рамки-клетки) */
  art.indexDigits = function (str, opts = {}) {
    const h = opts.h || 40, w = h / 2, sw = opts.stroke || Math.max(2, h / 11);
    const gap = opts.gap ?? h * 0.42, pad = opts.box ? h * 0.18 : sw;
    const color = opts.color || "currentColor", gridColor = opts.gridColor || "currentColor";
    const chars = String(str).split("");
    const cellW = w + gap;
    const W = chars.length * cellW - gap + pad * 2, H = h + pad * 2;
    let out = "";
    chars.forEach((ch, i) => {
      const ox = pad + i * cellW, oy = pad;
      const P = ([x, y]) => `${(ox + x * w).toFixed(2)},${(oy + (y * h) / 2).toFixed(2)}`;
      if (opts.box) out += `<rect x="${ox - pad * 0.6}" y="${oy - pad * 0.6}" width="${w + pad * 1.2}" height="${h + pad * 1.2}" fill="none" stroke="${gridColor}" stroke-opacity=".35" stroke-width="${Math.max(0.8, sw / 4)}"/>`;
      if (opts.grid !== false) {
        for (const k in SEG) out += `<line x1="${P(SEG[k][0]).split(",")[0]}" y1="${P(SEG[k][0]).split(",")[1]}" x2="${P(SEG[k][1]).split(",")[0]}" y2="${P(SEG[k][1]).split(",")[1]}" stroke="${gridColor}" stroke-opacity=".32" stroke-width="${Math.max(0.8, sw / 3.2)}" stroke-dasharray="${(sw / 1.6).toFixed(1)} ${(sw / 1.2).toFixed(1)}"/>`;
      }
      const segs = DIGIT[ch];
      if (segs) {
        const pts = segs.map((k) => `M${P(SEG[k][0])}L${P(SEG[k][1])}`).join("");
        out += `<path d="${pts}" fill="none" stroke="${color}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/>`;
      } else if (ch === "." || ch === ",") {
        out += `<circle cx="${ox + w / 2}" cy="${oy + h - sw / 2}" r="${sw * 0.7}" fill="${color}"/>`;
      }
    });
    const label = opts.label ? ` role="img" aria-label="${opts.label}"` : ` aria-hidden="true"`;
    return `<svg class="${opts.cls || "idx"}" viewBox="0 0 ${W.toFixed(1)} ${H.toFixed(1)}" width="${(W * (opts.scale || 1)).toFixed(1)}" height="${(H * (opts.scale || 1)).toFixed(1)}"${label}>${out}</svg>`;
  };

  /** то же на canvas: левый верхний угол (x, y), высота цифры h */
  art.drawIndexDigits = function (ctx, str, x, y, h, opts = {}) {
    const w = h / 2, sw = opts.stroke || Math.max(2, h / 11), gap = opts.gap ?? h * 0.42;
    const box = !!opts.box, pad = box ? h * 0.18 : 0;
    ctx.save();
    ctx.lineCap = "round"; ctx.lineJoin = "round";
    String(str).split("").forEach((ch, i) => {
      const ox = x + i * (w + gap), oy = y;
      const P = ([px, py]) => [ox + px * w, oy + (py * h) / 2];
      if (box) {
        ctx.strokeStyle = opts.gridColor || opts.color; ctx.globalAlpha = 0.35; ctx.lineWidth = Math.max(1, sw / 4);
        ctx.strokeRect(ox - pad * 0.6, oy - pad * 0.6, w + pad * 1.2, h + pad * 1.2);
      }
      if (opts.grid !== false) {
        ctx.globalAlpha = 0.35; ctx.strokeStyle = opts.gridColor || opts.color; ctx.lineWidth = Math.max(1, sw / 3.2);
        ctx.setLineDash([sw / 1.6, sw / 1.2]);
        for (const k in SEG) { const a = P(SEG[k][0]), b = P(SEG[k][1]); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); }
        ctx.setLineDash([]);
      }
      const segs = DIGIT[ch];
      if (segs) {
        ctx.globalAlpha = opts.alpha ?? 0.92; ctx.strokeStyle = opts.color; ctx.lineWidth = sw;
        ctx.beginPath();
        segs.forEach((k) => { const a = P(SEG[k][0]), b = P(SEG[k][1]); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); });
        ctx.stroke();
      }
    });
    ctx.restore();
  };

  /* ---------- точечное табло 5×7 (даты на маршруте) ---------- */
  const DOT = {
    0: ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
    1: ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
    2: ["01110", "10001", "00001", "00010", "00100", "01000", "11111"],
    3: ["11111", "00010", "00100", "00010", "00001", "10001", "01110"],
    4: ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
    5: ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
    6: ["00110", "01000", "10000", "11110", "10001", "10001", "01110"],
    7: ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
    8: ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
    9: ["01110", "10001", "10001", "01111", "00001", "00010", "01100"],
    ".": ["0", "0", "0", "0", "0", "0", "1"],
    " ": ["0", "0", "0", "0", "0", "0", "0"],
  };
  art.dotMatrix = function (str, opts = {}) {
    const d = opts.dot || 6, g = opts.gap || 2.2, cell = d + g;
    let x = 0, out = "";
    for (const ch of String(str)) {
      const rows = DOT[ch] || DOT[" "];
      const cols = rows[0].length;
      rows.forEach((row, ry) => {
        for (let cx = 0; cx < cols; cx++) {
          const on = row[cx] === "1";
          out += `<circle cx="${(x + cx * cell + d / 2).toFixed(1)}" cy="${(ry * cell + d / 2).toFixed(1)}" r="${(d / 2).toFixed(2)}" class="${on ? "on" : "off"}"/>`;
        }
      });
      x += cols * cell + cell;
    }
    const W = x - cell, H = 7 * cell - g;
    return `<svg class="dotmatrix" viewBox="0 0 ${W.toFixed(1)} ${H.toFixed(1)}" aria-hidden="true">${out}</svg>`;
  };

  /* ---------- календарный штемпель (оттиск) ---------- */
  function starPath(cx, cy, r, n = 5, inner = 0.45) {
    let d = "";
    for (let i = 0; i < n * 2; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / n, rr = i % 2 ? r * inner : r;
      d += (i ? "L" : "M") + (cx + rr * Math.cos(a)).toFixed(2) + "," + (cy + rr * Math.sin(a)).toFixed(2);
    }
    return d + "Z";
  }

  // Общие размеры для оттисков в рассказе и на скачанной открытке.
  // Обе дуги заданы по базовой линии букв, нижняя читается слева направо.
  function markLabels(opts) {
    const top = (opts.top || "").toUpperCase(), bottom = (opts.bottom || "").toUpperCase();
    return {
      top, bottom,
      fsTop: top.length > 13 ? 7.4 : top.length > 10 ? 8.4 : 9.6,
      fsBot: bottom.length > 16 ? 7.2 : 8.4,
      tracking: bottom.length > 22 ? 0.5 : 1.2,
    };
  }

  /** opts: top, bottom, date ("20 12 26"), letter, color, seed, size */
  art.postmark = function (opts) {
    const id = nextId("pm"), size = opts.size || 120, c = 60;
    const color = opts.color || "#3E3A7A", rnd = art.rng(opts.seed || 7);
    const { top, bottom, fsTop, fsBot, tracking } = markLabels(opts);
    // крап — следы неровной краски
    let holes = "";
    for (let i = 0; i < 70; i++) {
      const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * 58;
      const speck = 0.4 + rnd() * 1.5;
      if (Math.abs(r * Math.sin(a)) <= 8) continue;
      holes += `<circle cx="${(c + r * Math.cos(a)).toFixed(1)}" cy="${(c + r * Math.sin(a)).toFixed(1)}" r="${speck.toFixed(2)}" fill="#000" opacity="${r > 37 && r < 54 ? 0.35 : 1}"/>`;
    }
    const wear = rnd() * 360;
    holes += `<path d="M${c - 70},${c + 22} Q ${c},${c + 4} ${c + 70},${c + 30}" stroke="#000" stroke-width="${(3 + rnd() * 4).toFixed(1)}" stroke-opacity=".55" fill="none" transform="rotate(${wear.toFixed(0)} ${c} ${c})"/>`;
    const fade = (0.35 + rnd() * 0.35).toFixed(2);
    return `<svg class="postmark" viewBox="0 0 120 120" width="${size}" height="${size}" role="img" aria-label="Оттиск: ${opts.top}, ${opts.date}">
<defs>
<path id="${id}t" d="M ${c - 43},${c} A 43 43 0 0 1 ${c + 43},${c}"/>
<path id="${id}b" d="M ${c - 48.5},${c} A 48.5 48.5 0 0 0 ${c + 48.5},${c}"/>
<radialGradient id="${id}g" cx="${(30 + rnd() * 40).toFixed(0)}%" cy="${(30 + rnd() * 40).toFixed(0)}%" r="75%"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="${fade}"/></radialGradient>
<mask id="${id}m" maskUnits="userSpaceOnUse" x="0" y="0" width="120" height="120"><rect width="120" height="120" fill="url(#${id}g)"/>${holes}</mask>
</defs>
<g mask="url(#${id}m)" fill="${color}" stroke="${color}">
<circle cx="${c}" cy="${c}" r="57" fill="none" stroke-width="2.6"/>
<circle cx="${c}" cy="${c}" r="34.5" fill="none" stroke-width="1.3"/>
<text font-family="Jost, sans-serif" font-weight="600" font-size="${fsTop}" letter-spacing="1.2" stroke="none"><textPath href="#${id}t" startOffset="50%" text-anchor="middle">${top}</textPath></text>
<text font-family="Jost, sans-serif" font-weight="500" font-size="${fsBot}" letter-spacing="${tracking}" stroke="none"><textPath href="#${id}b" startOffset="50%" text-anchor="middle">${bottom}</textPath></text>
<path d="${starPath(c - 46, c + 1, 3.4)}${starPath(c + 46, c + 1, 3.4)}" stroke="none"/>
<line x1="${c - 33}" y1="${c - 9}" x2="${c + 33}" y2="${c - 9}" stroke-width="1.1"/>
<line x1="${c - 33}" y1="${c + 10}" x2="${c + 33}" y2="${c + 10}" stroke-width="1.1"/>
<text x="${c}" y="${c + 5}" text-anchor="middle" font-family="Jost, sans-serif" font-weight="600" font-size="12.5" textLength="56" lengthAdjust="spacingAndGlyphs" stroke="none">${opts.date || ""}</text>
<text x="${c}" y="${c - 16}" text-anchor="middle" font-family="Jost, sans-serif" font-weight="500" font-size="7" stroke="none">${opts.letter || "а"}</text>
</g></svg>`;
  };

  /** оттиск на canvas (для открытки). cx, cy — центр, r — внешний радиус */
  art.drawPostmark = function (ctx, opts, cx, cy, r) {
    const color = opts.color || "#3E3A7A", rnd = art.rng(opts.seed || 11);
    const k = r / 57;
    const off = document.createElement("canvas");
    const S = 2 * Math.ceil(r * 1.15);
    off.width = S; off.height = S;
    const o = off.getContext("2d");
    o.translate(S / 2, S / 2);
    o.fillStyle = color; o.strokeStyle = color;
    o.lineWidth = 2.6 * k; o.beginPath(); o.arc(0, 0, 57 * k, 0, Math.PI * 2); o.stroke();
    o.lineWidth = 1.3 * k; o.beginPath(); o.arc(0, 0, 34.5 * k, 0, Math.PI * 2); o.stroke();
    const { top, bottom, fsTop, fsBot, tracking } = markLabels(opts);
    const arcText = (text, radius, fs, weight, bottomSide) => {
      o.font = `${weight} ${fs * k}px Jost, sans-serif`;
      const chars = text.split("");
      const spacing = (bottomSide ? tracking : 1.2) * k;
      const widths = chars.map((ch) => o.measureText(ch).width + spacing);
      const total = widths.reduce((a, b) => a + b, 0) - spacing;
      const ang = total / radius;
      let a = bottomSide ? Math.PI / 2 + ang / 2 : -Math.PI / 2 - ang / 2;
      chars.forEach((ch, i) => {
        const cw = widths[i] - spacing;
        const step = (widths[i]) / radius;
        const mid = bottomSide ? a - (cw / 2) / radius : a + (cw / 2) / radius;
        o.save();
        o.rotate(mid);
        if (bottomSide) { o.translate(radius, 0); o.rotate(-Math.PI / 2); }
        else { o.translate(radius, 0); o.rotate(Math.PI / 2); }
        o.textAlign = "center"; o.textBaseline = "alphabetic";
        o.fillText(ch, 0, 0);
        o.restore();
        a = bottomSide ? a - step : a + step;
      });
    };
    arcText(top, 43 * k, fsTop, 600, false);
    arcText(bottom, 48.5 * k, fsBot, 500, true);
    const star = (x) => {
      o.beginPath();
      for (let i = 0; i < 10; i++) {
        const aa = -Math.PI / 2 + (i * Math.PI) / 5, rr = (i % 2 ? 1.5 : 3.4) * k;
        o.lineTo(x + rr * Math.cos(aa), 1 * k + rr * Math.sin(aa));
      }
      o.closePath(); o.fill();
    };
    star(-46 * k); star(46 * k);
    o.lineWidth = 1.1 * k;
    o.beginPath(); o.moveTo(-33 * k, -9 * k); o.lineTo(33 * k, -9 * k); o.moveTo(-33 * k, 10 * k); o.lineTo(33 * k, 10 * k); o.stroke();
    o.textAlign = "center"; o.textBaseline = "alphabetic";
    o.font = `600 ${12.5 * k}px Jost, sans-serif`;
    o.fillText(opts.date || "", 0, 5 * k, 56 * k);
    o.font = `500 ${7 * k}px Jost, sans-serif`;
    o.fillText(opts.letter || "а", 0, -16 * k);
    // крап и неровный нажим
    o.globalCompositeOperation = "destination-out";
    for (let i = 0; i < 90; i++) {
      const a = rnd() * Math.PI * 2, rr = Math.sqrt(rnd()) * 60 * k;
      o.globalAlpha = 0.5 + rnd() * 0.5;
      const speck = (0.4 + rnd() * 1.6) * k;
      if (Math.abs(rr * Math.sin(a)) < 8 * k) continue;
      if (rr > 37 * k && rr < 54 * k) o.globalAlpha *= 0.35;
      o.beginPath(); o.arc(rr * Math.cos(a), rr * Math.sin(a), speck, 0, Math.PI * 2); o.fill();
    }
    const g = o.createRadialGradient((rnd() - 0.5) * 50 * k, (rnd() - 0.5) * 50 * k, 5 * k, 0, 0, 70 * k);
    g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(1, `rgba(0,0,0,${0.35 + rnd() * 0.3})`);
    o.globalAlpha = 1; o.fillStyle = g; o.fillRect(-S / 2, -S / 2, S, S);
    ctx.save();
    ctx.globalAlpha = opts.alpha ?? 0.88;
    ctx.translate(cx, cy); ctx.rotate(opts.rot || 0);
    ctx.drawImage(off, -S / 2, -S / 2);
    ctx.restore();
  };

  /* ---------- ручной штемпель (инструмент) ---------- */
  art.stampTool = function () {
    const id = nextId("st");
    return `<svg class="stamp-svg" viewBox="0 0 120 196" aria-hidden="true">
<defs>
<radialGradient id="${id}k" cx="38%" cy="32%" r="70%"><stop offset="0" stop-color="#5a5b66"/><stop offset=".35" stop-color="#22232a"/><stop offset="1" stop-color="#07070a"/></radialGradient>
<linearGradient id="${id}n" x1="0" x2="1"><stop offset="0" stop-color="#1a1b20"/><stop offset=".45" stop-color="#3a3b44"/><stop offset="1" stop-color="#101114"/></linearGradient>
<linearGradient id="${id}b" x1="0" x2="1"><stop offset="0" stop-color="#7f878c"/><stop offset=".18" stop-color="#d7dcde"/><stop offset=".5" stop-color="#9aa2a7"/><stop offset=".82" stop-color="#c3c9cc"/><stop offset="1" stop-color="#5d656a"/></linearGradient>
<linearGradient id="${id}c" x1="0" x2="1"><stop offset="0" stop-color="#7b5a22"/><stop offset=".4" stop-color="#d9b25e"/><stop offset="1" stop-color="#6d4e1b"/></linearGradient>
</defs>
<ellipse cx="60" cy="28" rx="27" ry="25" fill="url(#${id}k)"/>
<ellipse cx="50" cy="18" rx="8" ry="5" fill="#fff" opacity=".18"/>
<rect x="50" y="48" width="20" height="30" fill="url(#${id}n)"/>
<rect x="38" y="76" width="44" height="11" rx="2" fill="url(#${id}c)"/>
<rect x="25" y="86" width="70" height="66" rx="4" fill="url(#${id}b)"/>
<rect x="25" y="86" width="70" height="66" rx="4" fill="none" stroke="#3b4247" stroke-width="1"/>
<text x="60" y="102" text-anchor="middle" font-family="Jost, sans-serif" font-weight="600" font-size="9" letter-spacing="2.4" fill="#2d3338">ПОЧТА</text>
<rect x="35" y="110" width="50" height="18" rx="2" fill="#15171c"/>
<text x="60" y="123" text-anchor="middle" font-family="Jost, sans-serif" font-weight="500" font-size="9.5" letter-spacing="1.2" fill="#e9dcb8" class="stamp-date">XII 26</text>
<text x="60" y="143" text-anchor="middle" font-family="Jost, sans-serif" font-size="6.5" letter-spacing="1" fill="#3b4247">КШ-2 №7</text>
<rect x="20" y="151" width="80" height="16" rx="3" fill="#24233a"/>
<rect x="22" y="164" width="76" height="5" rx="2" fill="#3E3A7A"/>
</svg>`;
  };

  /* ---------- почтовая марка (без текста — подписи добавляются отдельно) ---------- */
  art.postageStamp = function (design, opts = {}) {
    const id = nextId("ps");
    const W = 220, H = 264, m = 14;
    let holes = "";
    for (let x = 0; x <= W; x += 11) holes += `<circle cx="${x}" cy="0" r="4.4"/><circle cx="${x}" cy="${H}" r="4.4"/>`;
    for (let y = 0; y <= H; y += 11) holes += `<circle cx="0" cy="${y}" r="4.4"/><circle cx="${W}" cy="${y}" r="4.4"/>`;
    const scene = stampScene(design, m + 10, m + 30, W - 2 * m - 20, H - 2 * m - 74);
    const text = opts.withText
      ? `<text x="${W / 2}" y="${m + 22}" text-anchor="middle" font-family="Jost, sans-serif" font-weight="600" font-size="15" letter-spacing="1.6" fill="#A5382B">ПОЛЯРНАЯ ПОЧТА</text>
<text x="${m + 12}" y="${H - m - 16}" font-family="Old Standard TT, serif" font-size="30" fill="#1F2433">6<tspan font-size="16"> коп.</tspan></text>
<text x="${W - m - 12}" y="${H - m - 16}" text-anchor="end" font-family="Jost, sans-serif" font-weight="500" font-size="16" fill="#1F2433">2027</text>`
      : "";
    return `<svg class="pstamp" viewBox="0 0 ${W} ${H}" width="${opts.width || W}" aria-hidden="true">
<defs><mask id="${id}m"><rect width="${W}" height="${H}" fill="#fff"/><g fill="#000">${holes}</g></mask>
<clipPath id="${id}c"><rect x="${m + 10}" y="${m + 30}" width="${W - 2 * m - 20}" height="${H - 2 * m - 74}"/></clipPath></defs>
<g mask="url(#${id}m)"><rect width="${W}" height="${H}" fill="#F3EBDA"/></g>
<rect x="${m}" y="${m}" width="${W - 2 * m}" height="${H - 2 * m}" fill="none" stroke="#1F2433" stroke-opacity=".25" stroke-width="1"/>
<g clip-path="url(#${id}c)">${scene}</g>
${text}</svg>`;
  };
  art.stampLabels = { title: "ПОЛЯРНАЯ ПОЧТА", value: "6", unit: " коп.", year: "2027" };

  function stampScene(design, x, y, w, h) {
    const g = `transform="translate(${x} ${y}) scale(${w / 160} ${h / 150})"`;
    const sky = { night: "#1D3159", icebreaker: "#183457", reindeer: "#253858", orbit: "#14223F" }[design] || "#1D3159";
    let s = `<g ${g}><rect width="160" height="150" fill="${sky}"/>`;
    if (design === "icebreaker") {
      s += `<circle cx="112" cy="40" r="22" fill="#F3E2B3"/><path d="M0 104 L160 100 L160 150 L0 150Z" fill="#DCE8EE"/><path d="M18 98 L132 96 L126 116 L30 118Z" fill="#A5382B"/><rect x="62" y="74" width="40" height="22" fill="#EDE6D6"/><rect x="80" y="60" width="10" height="14" fill="#2A3555"/>`;
    } else if (design === "reindeer") {
      s += `<path d="M0 30 C 40 10, 90 50, 160 22 L160 44 C 100 64, 50 30, 0 56Z" fill="#7FD6B5" opacity=".45"/><rect y="104" width="160" height="46" fill="#E8EEF0"/><ellipse cx="96" cy="100" rx="24" ry="10" fill="#7A5440"/><path d="M114 94 l10 -14 l6 2 M118 82 l-4 -8 M124 80 l6 -8" stroke="#5A3C2E" stroke-width="3" fill="none"/><path d="M80 108 l-4 14 M90 108 l2 14 M104 108 l-2 14 M112 106 l4 14" stroke="#5A3C2E" stroke-width="3"/><rect x="30" y="104" width="34" height="8" fill="#8C6A4A"/><ellipse cx="46" cy="98" rx="12" ry="9" fill="#D8C49A"/>`;
    } else if (design === "orbit") {
      s += `<circle cx="80" cy="170" r="86" fill="#1F3456"/><circle cx="80" cy="170" r="56" fill="none" stroke="#7FD6B5" stroke-dasharray="4 4"/><ellipse cx="80" cy="74" rx="66" ry="20" fill="none" stroke="#E9E2CF" stroke-dasharray="3 4" transform="rotate(-12 80 74)"/><circle cx="128" cy="62" r="7" fill="#E9E2CF"/><path d="${starPath(40, 34, 12, 4, 0.3)}" fill="#FFC46B"/>`;
    } else {
      s += `<path d="M0 40 C 50 20, 100 56, 160 30 L160 50 C 100 72, 50 40, 0 64Z" fill="#7FD6B5" opacity=".4"/><path d="M0 110 C 60 92, 110 116, 160 102 L160 150 L0 150Z" fill="#EEF2F1"/><rect x="96" y="90" width="34" height="24" fill="#8E3A2C"/><path d="M92 92 L113 76 L134 92Z" fill="#2A3555"/><rect x="102" y="97" width="9" height="8" fill="#FFC46B"/><path d="M30 60 l40 -6 l6 4 l-40 7Z" fill="#B8432F"/><rect x="40" y="48" width="26" height="4" fill="#EDE3CC"/>`;
    }
    return s + "</g>";
  }

  /* ---------- рисунки открыток (лицевая сторона, 900×1200, без текста) ---------- */
  function stars(rnd, n, x0, y0, x1, y1, color = "#F3E9CF") {
    let s = "";
    for (let i = 0; i < n; i++) {
      const x = x0 + rnd() * (x1 - x0), y = y0 + rnd() * (y1 - y0), r = 0.8 + rnd() * 2.2;
      if (rnd() < 0.12) s += `<path d="${starPath(x, y, r * 3.2, 4, 0.28)}" fill="${color}" opacity="${(0.6 + rnd() * 0.4).toFixed(2)}"/>`;
      else s += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r.toFixed(2)}" fill="${color}" opacity="${(0.35 + rnd() * 0.6).toFixed(2)}"/>`;
    }
    return s;
  }
  function fir(x, y, s, col = "#1E4A47", snow = "#F1F4F2") {
    const t = (yy, w, hh) => `<path d="M${x} ${y - yy - hh} L${x + w} ${y - yy} L${x - w} ${y - yy}Z" fill="${col}"/><path d="M${x} ${y - yy - hh} L${x + w * 0.42} ${y - yy - hh * 0.58} Q ${x} ${y - yy - hh * 0.5} ${x - w * 0.42} ${y - yy - hh * 0.58}Z" fill="${snow}"/>`;
    return `<g>${`<rect x="${x - 6 * s}" y="${y - 10 * s}" width="${12 * s}" height="${16 * s}" fill="#3A2522"/>`}${t(8 * s, 46 * s, 62 * s)}${t(52 * s, 36 * s, 54 * s)}${t(92 * s, 26 * s, 48 * s)}</g>`;
  }
  function auroraRays(rnd, n, x0, x1, yTop, yBot, color, op) {
    let s = "";
    for (let i = 0; i < n; i++) {
      const x = x0 + rnd() * (x1 - x0), w = 2 + rnd() * 9, t = yTop + rnd() * 60, b = yBot - rnd() * 80;
      s += `<rect x="${x.toFixed(1)}" y="${t.toFixed(1)}" width="${w.toFixed(1)}" height="${(b - t).toFixed(1)}" fill="${color}" opacity="${(op * (0.4 + rnd() * 0.8)).toFixed(3)}"/>`;
    }
    return s;
  }

  const ILLU = {
    night(id) {
      const rnd = art.rng(19);
      return `<defs><linearGradient id="${id}s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0F1B33"/><stop offset=".6" stop-color="#1C3058"/><stop offset="1" stop-color="#2D4776"/></linearGradient>
<linearGradient id="${id}a" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7FD6B5" stop-opacity="0"/><stop offset=".55" stop-color="#7FD6B5" stop-opacity=".5"/><stop offset="1" stop-color="#7FD6B5" stop-opacity="0"/></linearGradient></defs>
<rect width="900" height="1200" fill="url(#${id}s)"/>
${stars(rnd, 70, 0, 0, 900, 760)}
<g opacity=".9"><path d="M-30 430 C 150 300, 330 470, 520 340 S 820 250, 940 320 L 940 420 C 800 370, 640 470, 500 450 S 160 400, -30 540 Z" fill="url(#${id}a)"/>
${auroraRays(rnd, 70, 0, 900, 250, 520, "#7FD6B5", 0.12)}
<path d="M-30 350 C 200 250, 380 370, 560 290 S 840 200, 940 260 L 940 300 C 820 270, 650 360, 520 360 S 180 320, -30 400 Z" fill="#A99BEA" opacity=".22"/></g>
<path d="M0 870 C 150 810, 300 840, 420 800 S 700 770, 900 830 V1200 H0Z" fill="#B7C7D4"/>
<path d="M0 940 C 200 890, 380 950, 560 910 S 800 880, 900 910 V1200 H0Z" fill="#D5E0E7"/>
<path d="M0 1020 C 240 970, 520 1050, 900 990 V1200 H0Z" fill="#EEF2F1"/>
<ellipse cx="640" cy="1000" rx="120" ry="22" fill="#FFC46B" opacity=".22"/>
<rect x="590" y="880" width="170" height="104" fill="#8E3A2C"/>
<path d="M590 896 h170 M590 916 h170 M590 936 h170 M590 956 h170" stroke="#6E2A20" stroke-width="2"/>
<path d="M572 888 L675 818 L778 888Z" fill="#2A3555"/>
<path d="M572 888 L675 818 L778 888 L766 888 L675 830 L584 888Z" fill="#F4F6F4"/>
<rect x="722" y="826" width="20" height="44" fill="#3A2522"/>
<path d="M732 820 C 720 800, 748 790, 736 770 S 750 740, 742 722" stroke="#D9E3EA" stroke-width="5" fill="none" opacity=".55" stroke-linecap="round"/>
<rect x="608" y="908" width="44" height="40" fill="#FFC46B"/><path d="M630 908 v40 M608 928 h44" stroke="#8E3A2C" stroke-width="4"/>
<rect x="690" y="918" width="36" height="66" fill="#3A2522"/><rect x="676" y="898" width="64" height="14" fill="#EDE3CC"/>
<path d="M684 905 h48" stroke="#8E3A2C" stroke-width="3" stroke-dasharray="6 3"/>
${fir(470, 1010, 1.15)}${fir(830, 1000, 0.85)}${fir(110, 1060, 1.5)}${fir(250, 1030, 0.8)}
<g transform="translate(240 590) rotate(-7)">
<path d="M-2 -2 L-12 -40 L8 -38 L26 -6Z" fill="#B8432F"/>
<path d="M-10 4 L44 0 L44 8 L-6 10Z" fill="#EDE3CC"/>
<path d="M6 -6 L182 -16 C 204 -16, 226 -11, 236 -2 C 226 9, 204 13, 182 13 L8 7 Z" fill="#B8432F"/>
<path d="M30 -2 L176 -9" stroke="#EDE3CC" stroke-width="4"/>
<path d="M170 -14 L198 -14 L206 -5 L172 -5Z" fill="#CFE0EA"/>
<rect x="118" y="-50" width="128" height="13" rx="5" fill="#EDE3CC"/>
<rect x="116" y="10" width="116" height="11" rx="5" fill="#D8CBAE"/>
<path d="M142 -37 V12 M220 -37 V12 M150 -37 L212 12" stroke="#3A2522" stroke-width="2.4"/>
<ellipse cx="242" cy="-2" rx="5" ry="30" fill="#EDE3CC" opacity=".55"/><circle cx="240" cy="-2" r="5" fill="#3A2522"/>
<path d="M152 22 L156 36 M196 22 L192 36" stroke="#3A2522" stroke-width="3"/>
<path d="M136 37 L208 37 Q 218 37 222 30" stroke="#3A2522" stroke-width="4" fill="none" stroke-linecap="round"/>
</g>`;
    },
    icebreaker(id) {
      const rnd = art.rng(29);
      let floes = "";
      const rows = [[790, 26, 0.9], [850, 34, 1], [930, 50, 1.1], [1040, 70, 1.25]];
      rows.forEach(([y, hgt, sc], ri) => {
        let x = -40 + rnd() * 30;
        while (x < 940) {
          const w = (80 + rnd() * 120) * sc;
          const c = ["#DDE8EE", "#C6D7E0", "#EAF1F3", "#D2E1E8"][Math.floor(rnd() * 4)];
          const j = () => (rnd() - 0.5) * 14 * sc;
          floes += `<path d="M${x + j()} ${y + j()} L${x + w + j()} ${y + j() - 6} L${x + w * 0.92 + j()} ${y + hgt + j()} L${x + w * 0.1 + j()} ${y + hgt + j()}Z" fill="${c}"/>`;
          x += w + (6 + rnd() * 22) * sc;
        }
      });
      return `<defs><linearGradient id="${id}s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0B1B34"/><stop offset=".7" stop-color="#1B3A60"/><stop offset="1" stop-color="#28507A"/></linearGradient></defs>
<rect width="900" height="1200" fill="url(#${id}s)"/>
${stars(rnd, 60, 0, 0, 900, 700)}
<circle cx="640" cy="330" r="230" fill="#F3E2B3" opacity=".05"/><circle cx="640" cy="330" r="170" fill="#F3E2B3" opacity=".07"/>
<circle cx="640" cy="330" r="118" fill="#F3E2B3"/>
<circle cx="604" cy="300" r="18" fill="#E2CF9B"/><circle cx="676" cy="370" r="26" fill="#E2CF9B"/><circle cx="660" cy="276" r="10" fill="#E2CF9B"/>
<rect y="760" width="900" height="440" fill="#0E2442"/>
${floes}
<path d="M560 780 C 600 880, 660 980, 700 1200 L 560 1200 C 560 1000, 540 880, 520 780Z" fill="#F3E2B3" opacity=".12"/>
<g transform="translate(0 0)">
<path d="M120 748 L770 734 L752 822 L196 834Z" fill="#A5382B"/>
<path d="M150 806 L760 796 L752 822 L196 834Z" fill="#EDE3CC"/>
<path d="M110 760 L150 790 L90 820 L70 800Z" fill="#EAF1F3"/><path d="M96 812 L160 826 L120 852Z" fill="#DDE8EE"/>
<rect x="430" y="622" width="210" height="114" fill="#EDE6D6"/>
<rect x="462" y="566" width="146" height="58" fill="#E2DACA"/>
<path d="M472 588 h126" stroke="#FFC46B" stroke-width="12" stroke-dasharray="14 6"/>
<path d="M444 660 h182" stroke="#2A3555" stroke-width="10" stroke-dasharray="10 14"/>
<path d="M520 506 L584 506 L594 566 L512 566Z" fill="#2A3555"/><rect x="514" y="526" width="76" height="12" fill="#A5382B"/>
<path d="M476 560 V 410 M456 450 h40" stroke="#2A3555" stroke-width="5"/>
<path d="${starPath(476, 396, 22, 8, 0.45)}" fill="#FFC46B"/>
${Array.from({ length: 16 }, (_, i) => { const t = (i + 1) / 17; const x = 476 + (150 - 476) * t, y = 404 + (744 - 404) * t + Math.sin(t * Math.PI) * 30; return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="5" fill="${i % 3 ? "#FFC46B" : "#7FD6B5"}"/>`; }).join("")}
${Array.from({ length: 12 }, (_, i) => { const t = (i + 1) / 13; const x = 476 + (760 - 476) * t, y = 404 + (734 - 404) * t + Math.sin(t * Math.PI) * 26; return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="5" fill="${i % 3 ? "#FFC46B" : "#E7A0A0"}"/>`; }).join("")}
${Array.from({ length: 7 }, (_, i) => `<circle cx="${250 + i * 66}" cy="776" r="8" fill="${i === 2 || i === 5 ? "#FFC46B" : "#1B2B45"}"/>`).join("")}
</g>`;
    },
    reindeer(id) {
      const rnd = art.rng(37);
      const deer = (x, y, s, col) => `<g transform="translate(${x} ${y}) scale(${s})">
<path d="M-62 -6 C -60 -34, 40 -40, 58 -14 C 64 4, 40 18, -40 16 C -58 14, -64 6, -62 -6Z" fill="${col}"/>
<path d="M40 -26 L70 -78 L86 -74 L62 -18Z" fill="${col}"/>
<path d="M68 -84 C 80 -94, 104 -90, 108 -80 L90 -70 Z" fill="${col}"/>
<path d="M76 -88 L70 -120 M70 -120 L58 -136 M70 -120 L80 -138 M72 -104 L56 -112 M86 -90 L98 -122 M98 -122 L92 -142 M98 -122 L112 -136 M94 -106 L110 -110" stroke="#4A3226" stroke-width="5" stroke-linecap="round" fill="none"/>
<path d="M-44 10 L-62 54 M-30 12 L-22 58 M30 10 L18 56 M44 6 L64 50" stroke="${col}" stroke-width="9" stroke-linecap="round"/>
<path d="M-62 -8 L-74 -14" stroke="#EDE6D6" stroke-width="8" stroke-linecap="round"/>
<path d="M-10 -24 C 10 -30, 30 -28, 44 -20" stroke="#EDE6D6" stroke-width="5" opacity=".7" fill="none"/>
</g>`;
      return `<defs><linearGradient id="${id}s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#18253F"/><stop offset=".7" stop-color="#2A3D62"/><stop offset="1" stop-color="#3A5582"/></linearGradient>
<linearGradient id="${id}a" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9C8CE0" stop-opacity="0"/><stop offset=".4" stop-color="#7FD6B5" stop-opacity=".55"/><stop offset="1" stop-color="#7FD6B5" stop-opacity="0"/></linearGradient></defs>
<rect width="900" height="1200" fill="url(#${id}s)"/>
${stars(rnd, 64, 0, 0, 900, 720)}
<path d="M-20 210 C 200 160, 300 380, 520 300 S 800 180, 920 240 L920 520 C 760 420, 600 560, 420 500 S 120 420, -20 520Z" fill="url(#${id}a)" opacity=".85"/>
${auroraRays(rnd, 80, 0, 900, 200, 520, "#7FD6B5", 0.1)}
<rect y="770" width="900" height="430" fill="#E8EEF0"/>
<path d="M0 770 C 200 750, 500 790, 900 760 V 800 C 600 820, 300 790, 0 812Z" fill="#D2DEE5"/>
${Array.from({ length: 9 }, (_, i) => { const x = 610 + i * 30 + rnd() * 10, h = 14 + rnd() * 16; return `<rect x="${x.toFixed(0)}" y="${(764 - h).toFixed(0)}" width="22" height="${h.toFixed(0)}" fill="#2A3555"/><path d="M${x - 3} ${764 - h} L${x + 11} ${752 - h} L${x + 25} ${764 - h}Z" fill="#2A3555"/><rect x="${x + 7}" y="${770 - h}" width="7" height="6" fill="#FFC46B"/>`; }).join("")}
<path d="M-20 1110 C 200 1060, 360 1020, 640 960" stroke="#C9D6DE" stroke-width="5" fill="none" stroke-dasharray="2 14" stroke-linecap="round"/>
<path d="M-20 1140 C 200 1090, 380 1050, 650 990" stroke="#C9D6DE" stroke-width="5" fill="none" stroke-dasharray="2 14" stroke-linecap="round"/>
<path d="M330 1006 L520 960 M330 1030 L540 980" stroke="#3A2522" stroke-width="3"/>
${deer(600, 950, 1.0, "#6E4B39")}${deer(690, 912, 0.92, "#7D5643")}
<path d="M150 1060 C 200 1040, 300 1030, 360 1010" stroke="#4A3226" stroke-width="8" fill="none" stroke-linecap="round"/>
<path d="M120 1084 C 200 1066, 300 1056, 372 1032 Q 392 1024 386 1008" stroke="#4A3226" stroke-width="8" fill="none" stroke-linecap="round"/>
<path d="M160 1040 L340 1006 L346 1020 L166 1056Z" fill="#8C6A4A"/>
<path d="M180 1040 C 170 980, 230 950, 270 966 C 310 980, 312 1020, 296 1032Z" fill="#D8C49A"/>
<path d="M232 958 L240 940 L252 958" stroke="#8C6A4A" stroke-width="5" fill="none"/>
<circle cx="250" cy="1002" r="16" fill="#A5382B"/><circle cx="250" cy="1002" r="9" fill="none" stroke="#EDE3CC" stroke-width="2"/>`;
    },
    orbit(id) {
      const rnd = art.rng(43);
      let mer = "";
      for (let a = 0; a < 360; a += 30) {
        const r = (a * Math.PI) / 180;
        mer += `<line x1="450" y1="1010" x2="${(450 + 440 * Math.cos(r)).toFixed(1)}" y2="${(1010 + 440 * Math.sin(r)).toFixed(1)}" stroke="#2C4B74" stroke-width="1.6"/>`;
      }
      const trail = Array.from({ length: 9 }, (_, i) => {
        const t = 0.2 + i * 0.045, ang = -Math.PI * (0.18 + t);
        const x = 450 + 390 * Math.cos(ang), y = 640 + 120 * Math.sin(ang);
        const sz = 14 - i * 1.4;
        return `<rect x="${(x - sz / 2).toFixed(1)}" y="${(y - sz / 2).toFixed(1)}" width="${sz.toFixed(1)}" height="${sz.toFixed(1)}" fill="${i % 2 ? "#7FD6B5" : "#E9E2CF"}" opacity="${(1 - i * 0.1).toFixed(2)}" transform="rotate(-12 450 640)"/>`;
      }).join("");
      return `<defs><radialGradient id="${id}g" cx="50%" cy="85%" r="70%"><stop offset="0" stop-color="#22385E"/><stop offset="1" stop-color="#0E182E"/></radialGradient>
<clipPath id="${id}c"><circle cx="450" cy="1010" r="430"/></clipPath></defs>
<rect width="900" height="1200" fill="url(#${id}g)"/>
${stars(rnd, 90, 0, 0, 900, 820)}
<circle cx="450" cy="1010" r="430" fill="#1E3457"/>
<g clip-path="url(#${id}c)">
<path d="M150 900 C 210 820, 330 860, 360 800 S 520 760, 600 820 S 760 830, 800 900 C 700 880, 640 950, 520 920 S 260 960, 150 900Z" fill="#2E4A6E"/>
<path d="M520 1100 C 600 1060, 720 1080, 800 1040 L 900 1200 L 520 1200Z" fill="#2E4A6E"/>
<path d="M60 1080 C 140 1040, 220 1100, 300 1070 L 260 1200 L 0 1200Z" fill="#2E4A6E"/>
${mer}
<circle cx="450" cy="1010" r="110" fill="none" stroke="#355A86" stroke-width="2"/>
<circle cx="450" cy="1010" r="220" fill="none" stroke="#7FD6B5" stroke-width="2.4" stroke-dasharray="10 9"/>
<circle cx="450" cy="1010" r="330" fill="none" stroke="#355A86" stroke-width="2"/>
<circle cx="450" cy="1010" r="9" fill="#FFC46B"/>
</g>
<ellipse cx="450" cy="640" rx="390" ry="120" fill="none" stroke="#E9E2CF" stroke-width="2.4" stroke-dasharray="3 10" stroke-linecap="round" transform="rotate(-12 450 640)"/>
${trail}
<g transform="translate(704 506)">
<path d="M-8 6 L-150 64 M-4 12 L-120 96 M4 14 L-70 120 M-12 -2 L-160 26" stroke="#E9E2CF" stroke-width="3" stroke-linecap="round"/>
<circle r="30" fill="#E9E2CF"/><circle cx="-9" cy="-10" r="10" fill="#fff" opacity=".6"/><path d="M-30 0 A 30 30 0 0 0 30 0" fill="#C9C0A8"/>
</g>
<path d="${starPath(240, 250, 64, 4, 0.22)}" fill="#FFC46B"/>
<path d="${starPath(240, 250, 34, 4, 0.3)}" fill="#FFE2A6" transform="rotate(45 240 250)"/>`;
    },
  };
  art.DESIGNS = [
    { id: "night", title: "Полярная ночь" },
    { id: "icebreaker", title: "Ледокол" },
    { id: "reindeer", title: "Олени" },
    { id: "orbit", title: "Полярная звезда" },
  ];
  art.illustration = function (design) {
    const id = nextId("il");
    const body = (ILLU[design] || ILLU.night)(id);
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 1200" width="900" height="1200">${body}</svg>`;
  };
  art.toDataURL = (svg) => "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg.includes("xmlns=") ? svg : svg.replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"'));
  art.loadImage = (src) => new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = src; });
  art.starPath = starPath;
})();
