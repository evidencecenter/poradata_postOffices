/* «Открытка с Севера» — конструктор открытки: рисунок слева, адресная сторона справа.
   Превью и итоговый файл рисуются одной функцией на canvas, поэтому скачивается ровно то, что видно. */
(function () {
  "use strict";
  const PS = (window.PS = window.PS || {});
  const art = PS.art;
  const pc = (PS.postcard = {});
  const CW = 1800, CH = 1200;
  const DEFAULT_TEXT = "С Новым годом! Пусть все письма доходят вовремя.";
  const state = (pc.state = { to: "", text: "", from: "", design: "night", office: 689310, zip: "", stamped: false, mark: null });
  const illu = {}, marks = {};
  let preview, fontsReady, grainTile = null, renderToken = 0, onChange = () => {};

  const GREET = {
    night: { x: 70, y: 190, align: "left" },
    icebreaker: { x: 66, y: 176, align: "left" },
    reindeer: { x: 70, y: 176, align: "left" },
    orbit: { x: 840, y: 170, align: "right" },
  };

  function getIllu(d) { if (!illu[d]) illu[d] = art.loadImage(art.toDataURL(art.illustration(d))); return illu[d]; }
  function getMark(d) { if (!marks[d]) marks[d] = art.loadImage(art.toDataURL(art.postageStamp(d))); return marks[d]; }
  function grain() {
    if (grainTile) return grainTile;
    const c = document.createElement("canvas"); c.width = c.height = 160;
    const x = c.getContext("2d"), im = x.createImageData(160, 160), rnd = art.rng(5);
    for (let i = 0; i < im.data.length; i += 4) { const v = 110 + rnd() * 120; im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = 255; }
    x.putImageData(im, 0, 0);
    grainTile = c;
    return c;
  }
  function office() { return PS.scenes.byIndex.get(state.office) || PS.scenes.byIndex.get(689310); }
  pc.postmarkFor = function (o) {
    o = o || office();
    return { top: o.s, bottom: `${o.i} ${o.r}`, date: "31 12 26", hour: "23", letter: "д", seed: o.i % 997 };
  };

  function wrap(ctx, text, maxW) {
    const words = text.replace(/\s+/g, " ").trim().split(" ");
    const lines = []; let line = "";
    for (const w of words) {
      const t = line ? line + " " + w : w;
      if (ctx.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t;
    }
    if (line) lines.push(line);
    return lines;
  }
  function spaced(ctx, text, x, y, sp) {
    let cx = x;
    for (const ch of text) { ctx.fillText(ch, cx, y); cx += ctx.measureText(ch).width + sp; }
  }

  /** основа открытки без оттиска */
  async function drawBase(ctx) {
    await fontsReady;
    const [img, mk] = await Promise.all([getIllu(state.design), getMark(state.design)]);
    ctx.fillStyle = "#EFE7D4"; ctx.fillRect(0, 0, CW, CH);
    ctx.drawImage(img, 0, 0, 900, 1200);
    // поздравление на рисунке
    const g = GREET[state.design] || GREET.night;
    ctx.save();
    ctx.fillStyle = "#F3EAD2"; ctx.textAlign = g.align; ctx.textBaseline = "alphabetic";
    ctx.shadowColor = "rgba(6,12,26,.5)"; ctx.shadowBlur = 22;
    ctx.font = 'italic 400 118px "Old Standard TT", Georgia, serif';
    ctx.fillText("С Новым", g.x, g.y);
    ctx.fillText("годом!", g.x + (g.align === "left" ? 56 : 0), g.y + 122);
    ctx.restore();
    // сгиб между сторонами
    const sh = ctx.createLinearGradient(900, 0, 940, 0);
    sh.addColorStop(0, "rgba(40,30,15,.22)"); sh.addColorStop(1, "rgba(40,30,15,0)");
    ctx.fillStyle = sh; ctx.fillRect(900, 0, 40, CH);
    // адресная сторона
    ctx.fillStyle = "#6b665b"; ctx.font = '600 24px Jost, sans-serif'; ctx.textAlign = "left";
    spaced(ctx, "ПОЧТОВАЯ КАРТОЧКА", 966, 100, 4.2);
    // марка
    const s = 214 / 220, mx = 1524, my = 58;
    ctx.save(); ctx.translate(mx, my); ctx.rotate(0.014);
    ctx.shadowColor = "rgba(0,0,0,.18)"; ctx.shadowBlur = 4; ctx.shadowOffsetY = 1;
    ctx.drawImage(mk, 0, 0, 220 * s, 264 * s);
    ctx.shadowColor = "transparent";
    ctx.fillStyle = "#A5382B"; ctx.font = "600 15px Jost, sans-serif"; ctx.textAlign = "center";
    ctx.save(); ctx.scale(s, s); spacedCenter(ctx, art.stampLabels.title, 110, 36, 1.6);
    ctx.textAlign = "left"; ctx.fillStyle = "#1F2433"; ctx.font = '400 30px "Old Standard TT", serif'; ctx.fillText("6", 26, 234);
    ctx.font = '400 16px "Old Standard TT", serif'; ctx.fillText(" коп.", 42, 234);
    ctx.textAlign = "right"; ctx.font = "500 16px Jost, sans-serif"; ctx.fillText(art.stampLabels.year, 194, 234);
    ctx.restore(); ctx.restore();
    // текст
    ctx.fillStyle = "#26306a"; ctx.textAlign = "left";
    let fs = 50;
    const msg = (state.text || DEFAULT_TEXT).trim();
    let lines;
    for (; fs >= 34; fs -= 2) { ctx.font = `400 ${fs}px "Bad Script", cursive`; lines = wrap(ctx, msg, 760); if (lines.length * fs * 1.36 <= 380) break; }
    lines = lines.slice(0, 7);
    lines.forEach((l, i) => ctx.fillText(l, 970, 480 + i * fs * 1.36));
    // строки адреса
    ctx.strokeStyle = "rgba(31,36,51,.5)"; ctx.lineWidth = 2;
    const row = (y, label, value) => {
      ctx.beginPath(); ctx.moveTo(966, y); ctx.lineTo(1744, y); ctx.stroke();
      ctx.fillStyle = "#6b665b"; ctx.font = "500 22px Jost, sans-serif"; ctx.fillText(label, 966, y - 16);
      if (value) { ctx.fillStyle = "#26306a"; ctx.font = '400 50px "Bad Script", cursive'; ctx.fillText(value, 1086, y - 14); }
    };
    row(900, "Кому", state.to);
    row(990, "От кого", state.from);
    // индекс: цифрами с конвертов 1970-х
    art.drawIndexDigits(ctx, state.zip.padEnd(6, " ").slice(0, 6), 984, 1052, 74, { color: "#26306a", gridColor: "#26306a", stroke: 7, gap: 30, box: true });
    ctx.fillStyle = "#8a8577"; ctx.font = "400 20px Jost, sans-serif"; ctx.textAlign = "right";
    ctx.fillText("Открытка с Севера, ПОРА считать", 1744, 1156);
    ctx.textAlign = "left";
    // зерно бумаги
    ctx.save(); ctx.globalAlpha = 0.07; ctx.globalCompositeOperation = "multiply";
    ctx.fillStyle = ctx.createPattern(grain(), "repeat"); ctx.fillRect(0, 0, CW, CH);
    ctx.restore();
  }
  function spacedCenter(ctx, text, cx, y, sp) {
    const w = [...text].reduce((a, ch) => a + ctx.measureText(ch).width + sp, -sp);
    const align = ctx.textAlign; ctx.textAlign = "left";
    spaced(ctx, text, cx - w / 2, y, sp);
    ctx.textAlign = align;
  }
  function drawMark(ctx, alpha) {
    if (!state.stamped || !state.mark) return;
    art.drawPostmark(ctx, { ...pc.postmarkFor(), rot: state.mark.rot, seed: state.mark.seed, alpha: (alpha ?? 1) * 0.9 }, state.mark.x, state.mark.y, 122);
  }

  async function render(canvas, scale, markAlpha) {
    const token = ++renderToken;
    const off = document.createElement("canvas");
    off.width = Math.round(CW * scale); off.height = Math.round(CH * scale);
    const o = off.getContext("2d");
    o.scale(scale, scale);
    await drawBase(o);
    if (token !== renderToken && canvas === preview) return null;
    drawMark(o, markAlpha);
    const ctx = canvas.getContext("2d");
    if (canvas.width !== off.width) { canvas.width = off.width; canvas.height = off.height; }
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(off, 0, 0);
    return off;
  }
  pc.render = () => render(preview, preview.width / CW);

  /** анимация проявления оттиска поверх готовой основы */
  async function inkIn() {
    const scale = preview.width / CW;
    const base = document.createElement("canvas"); base.width = preview.width; base.height = preview.height;
    const b = base.getContext("2d"); b.scale(scale, scale);
    await drawBase(b);
    const ctx = preview.getContext("2d");
    const t0 = performance.now(), dur = PS.reduced() ? 1 : 300;
    return new Promise((res) => {
      const step = (now) => {
        const t = Math.min(1, (now - t0) / dur);
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.drawImage(base, 0, 0);
        ctx.save(); ctx.scale(scale, scale); drawMark(ctx, 0.25 + 0.75 * t); ctx.restore();
        if (t < 1) requestAnimationFrame(step); else res();
      };
      requestAnimationFrame(step);
    });
  }

  /* ---------- штемпель на открытке ---------- */
  pc.armConfig = function (onDone) {
    const stage = document.getElementById("stage");
    const toCard = (p) => {
      const r = preview.getBoundingClientRect(), s = stage.getBoundingClientRect();
      return { x: ((p.x - (r.left - s.left)) / r.width) * CW, y: ((p.y - (r.top - s.top)) / r.height) * CH };
    };
    return {
      doc: preview,
      hint: "Поставьте штемпель на марку",
      defaultPoint() {
        const r = preview.getBoundingClientRect(), s = stage.getBoundingClientRect();
        return { x: r.left - s.left + r.width * (1540 / CW), y: r.top - s.top + r.height * (300 / CH) };
      },
      // оттиск ложится на угол марки, как на настоящей открытке; точка нажатия лишь слегка его сдвигает
      snap(p) {
        const d = this.defaultPoint(), r = preview.getBoundingClientRect();
        const lim = r.width * (46 / CW);
        const clamp = (v) => Math.max(-lim, Math.min(lim, v));
        return { x: d.x + clamp((p.x - d.x) * 0.2), y: d.y + clamp((p.y - d.y) * 0.2) };
      },
      onImpact(p) {
        const c = toCard(p);
        state.mark = { x: Math.max(980, Math.min(1720, c.x)), y: Math.max(140, Math.min(1080, c.y)), rot: (Math.random() - 0.5) * 0.6, seed: (Math.random() * 1e6) | 0 };
        state.stamped = true;
        preview.classList.add("is-hit");
        setTimeout(() => preview.classList.remove("is-hit"), 260);
        inkIn();
      },
      onDone() { onDone && onDone(); },
    };
  };

  pc.reset = function () {
    state.stamped = false; state.mark = null;
    pc.render();
  };

  /* ---------- скачать и поделиться ---------- */
  async function toBlob() {
    const c = document.createElement("canvas");
    await render(c, 1);
    return new Promise((res) => c.toBlob(res, "image/png"));
  }
  pc.download = async function () {
    const blob = await toBlob();
    // внутри claude.ai файл отдаётся через платформу, на обычном сайте — ссылкой на скачивание
    if (window.claude && typeof window.claude.use === "function") {
      try {
        const dl = await window.claude.use("downloads");
        if (dl) { await dl.save({ filename: "otkrytka-s-severa.png", data: blob }); return; }
      } catch (e) { if (e && (e.code === "declined" || e.code === "rate_limited")) return; }
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "otkrytka-s-severa.png";
    document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  };
  pc.share = async function () {
    const blob = await toBlob();
    const file = new File([blob], "otkrytka-s-severa.png", { type: "image/png" });
    try { await navigator.share({ files: [file], title: "Открытка с Севера" }); } catch (e) { /* отменено */ }
  };
  pc.canShare = function () {
    try { return !!(navigator.canShare && navigator.canShare({ files: [new File([new Blob(["x"], { type: "image/png" })], "x.png", { type: "image/png" })] })); } catch (e) { return false; }
  };

  /* ---------- форма ---------- */
  pc.setOffice = function (i) {
    state.office = i;
    onChange("office");
    pc.render();
  };
  pc.init = function (opts) {
    preview = document.getElementById("pc-canvas");
    onChange = opts.onChange || onChange;
    fontsReady = Promise.all([
      document.fonts.load('italic 118px "Old Standard TT"'),
      document.fonts.load('400 30px "Old Standard TT"'),
      document.fonts.load('46px "Bad Script"'),
      document.fonts.load('600 24px Jost'),
      document.fonts.load('500 22px Jost'),
    ]).catch(() => null);
    const row = document.getElementById("pc-designs");
    row.innerHTML = art.DESIGNS.map((d, i) => `<label class="pc-design"><input type="radio" name="design" value="${d.id}"${i === 0 ? " checked" : ""}><img alt="" src="${art.toDataURL(art.illustration(d.id))}"><span>${d.title}</span></label>`).join("");
    const form = document.getElementById("pc-form");
    const count = document.getElementById("pc-count");
    let tmr = null;
    const changed = (what) => { clearTimeout(tmr); tmr = setTimeout(() => { onChange(what); pc.render(); }, 120); };
    form.addEventListener("input", (e) => {
      const t = e.target;
      if (t.name === "to") state.to = t.value;
      if (t.name === "text") { state.text = t.value; count.textContent = `${t.value.length} из 180`; }
      if (t.name === "from") state.from = t.value;
      if (t.name === "zip") { t.value = t.value.replace(/\D/g, "").slice(0, 6); state.zip = t.value; }
      if (t.name === "design") state.design = t.value;
      if (t.name) changed(t.name);
    });
    form.addEventListener("submit", (e) => e.preventDefault());
    pc.render();
  };
})();
