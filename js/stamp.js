/* «Открытка с Севера» — почтовый штемпель: взять, навести, ударить.
   Мышь: нажать на штемпель и перетащить на документ либо нажать на штемпель, затем на документ.
   Касание: коснуться штемпеля, затем документа (или сразу документа).
   Клавиатура: Tab до штемпеля, Enter — взять, стрелки — сдвинуть, Enter — оттиск, Escape — вернуть. */
(function () {
  "use strict";
  const PS = (window.PS = window.PS || {});
  const st = (PS.stamp = {});
  let stage, btn, body, shadow, hint, live;
  let armed = null;          // { doc, defaultPoint(), onImpact(pt), onDone() }
  let mode = "rest";         // rest | carry | key | busy
  let carryPt = null;        // точка удара (низ штемпеля) в координатах сцены
  let down = null;
  let lastPointerAt = 0;

  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const SW = () => btn.offsetWidth, SH = () => btn.offsetHeight;
  const stageRect = () => stage.getBoundingClientRect();
  const toStage = (cx, cy) => { const r = stageRect(); return { x: cx - r.left, y: cy - r.top }; };

  function setPos(x, y) {
    btn.style.setProperty("--sx", `${Math.round(x)}px`);
    btn.style.setProperty("--sy", `${Math.round(y)}px`);
  }
  const posForDie = (p) => ({ x: p.x - SW() / 2, y: p.y - SH() + 3 });
  function moveDie(p) { carryPt = p; const q = posForDie(p); setPos(q.x, q.y); }

  /* ---------- перевод координат: сцена ⇄ документ (с учётом поворота) ---------- */
  st.toLocal = function (doc, p) {
    const sr = stageRect(), r = doc.getBoundingClientRect();
    const cx = r.left + r.width / 2 - sr.left, cy = r.top + r.height / 2 - sr.top;
    const a = (-(parseFloat(doc.dataset.rot) || 0) * Math.PI) / 180;
    const dx = p.x - cx, dy = p.y - cy;
    return { x: dx * Math.cos(a) - dy * Math.sin(a) + doc.offsetWidth / 2, y: dx * Math.sin(a) + dy * Math.cos(a) + doc.offsetHeight / 2 };
  };
  st.fromLocal = function (doc, lx, ly) {
    const sr = stageRect(), r = doc.getBoundingClientRect();
    const cx = r.left + r.width / 2 - sr.left, cy = r.top + r.height / 2 - sr.top;
    const a = ((parseFloat(doc.dataset.rot) || 0) * Math.PI) / 180;
    const dx = lx - doc.offsetWidth / 2, dy = ly - doc.offsetHeight / 2;
    return { x: cx + dx * Math.cos(a) - dy * Math.sin(a), y: cy + dx * Math.sin(a) + dy * Math.cos(a) };
  };
  function overDoc(p) {
    if (!armed) return false;
    const r = stageRect();
    const els = document.elementsFromPoint(p.x + r.left, p.y + r.top);
    return els.some((e) => e === armed.doc || armed.doc.contains(e));
  }

  /* ---------- место штемпеля на столе ---------- */
  function restPoint() {
    const sr = stageRect();
    const table = document.getElementById("table").getBoundingClientRect();
    const narrow = window.innerWidth < 900;
    let x, y;
    if (armed && !narrow) {
      const r = armed.doc.getBoundingClientRect();
      x = Math.min(r.right - sr.left + 26, table.right - sr.left - SW() - 8);
      y = Math.min(r.bottom - sr.top - SH() + 10, table.bottom - sr.top - SH() - 12);
      if (r.right - sr.left + 26 > table.right - sr.left - SW() - 8) { x = table.right - sr.left - SW() - 14; y = table.bottom - sr.top - SH() - 14; }
    } else {
      x = table.right - sr.left - SW() - (narrow ? 4 : 18);
      y = table.bottom - sr.top - SH() * (narrow ? 0.62 : 1) - (narrow ? 0 : 18);
    }
    return { x: Math.max(4, x), y: Math.max(4, y) };
  }
  st.placeRest = function () {
    if (mode === "carry" || mode === "busy") return;
    const p = restPoint();
    setPos(p.x, p.y);
    placeHint(p);
  };
  function placeHint(p) {
    if (!hint) return;
    const narrow = window.innerWidth < 900;
    if (narrow) { hint.style.left = `${Math.max(8, p.x - 200)}px`; hint.style.top = `${p.y + 8}px`; }
    else { hint.style.left = `${p.x - 206}px`; hint.style.top = `${p.y + SH() * 0.35}px`; }
  }
  function showHint(text) { if (!hint) return; hint.textContent = text; hint.classList.add("is-on"); }
  function hideHint() { if (hint) hint.classList.remove("is-on"); }
  function say(t) { if (live) { live.textContent = ""; setTimeout(() => (live.textContent = t), 30); } }

  /* ---------- взвод и разряд ---------- */
  st.arm = function (cfg) {
    if (armed && armed.doc !== cfg.doc) st.disarm();
    armed = cfg;
    btn.disabled = false; btn.tabIndex = 0;
    btn.classList.add("is-armed");
    cfg.doc.classList.add("is-armed");
    mode = "rest";
    requestAnimationFrame(() => { st.placeRest(); if (cfg.hint) showHint(cfg.hint); });
  };
  st.disarm = function () {
    if (armed) armed.doc.classList.remove("is-armed");
    armed = null;
    if (mode !== "busy") mode = "rest";
    btn.classList.remove("is-armed", "is-carry");
    btn.disabled = true; btn.tabIndex = -1;
    hideHint();
    st.placeRest();
  };
  st.isArmed = () => !!armed;

  async function glideTo(p, ms) {
    if (PS.reduced()) { moveDie(p); return; }
    btn.style.transition = `transform ${ms}ms cubic-bezier(.2,.7,.2,1)`;
    moveDie(p);
    await wait(ms + 10);
    btn.style.transition = "";
  }
  async function returnToRest() {
    btn.classList.remove("is-carry");
    mode = "rest";
    const p = restPoint();
    if (!PS.reduced()) { btn.style.transition = "transform .38s cubic-bezier(.2,.7,.2,1)"; }
    setPos(p.x, p.y);
    placeHint(p);
    await wait(PS.reduced() ? 0 : 400);
    btn.style.transition = "";
  }

  /* ---------- удар ---------- */
  async function strike(p) {
    if (!armed || mode === "busy") return;
    if (!overDoc(p)) p = armed.defaultPoint();
    if (armed.snap) p = armed.snap(p);
    const cfg = armed;
    mode = "busy";
    hideHint();
    btn.classList.add("is-carry");
    const reduced = PS.reduced();
    if (reduced) {
      moveDie(p);
      cfg.onImpact(p);
      PS.sound && PS.sound.thunk();
    } else {
      await glideTo(p, 200);
      btn.classList.remove("is-carry");
      const down = body.animate(
        [{ transform: "translateY(-18px) scale(1.06)" }, { transform: "translateY(-32px) scale(1.08)", offset: 0.55 }, { transform: "translateY(4px) scale(1.01, .95)" }],
        { duration: 300, easing: "cubic-bezier(.55,0,.8,.2)" }
      );
      shadow.animate([{ transform: "translate(14px,4px) scale(1.25)", opacity: 0.6 }, { transform: "translate(22px,6px) scale(1.35)", opacity: 0.4, offset: 0.55 }, { transform: "scale(.82)", opacity: 0.95 }], { duration: 300, easing: "cubic-bezier(.55,0,.8,.2)" });
      await down.finished;
      cfg.onImpact(p);
      PS.sound && PS.sound.thunk();
      if (navigator.vibrate) { try { navigator.vibrate(18); } catch (e) { /* не поддерживается */ } }
      await body.animate([{ transform: "translateY(4px) scale(1.01,.95)" }, { transform: "translateY(4px) scale(1,.97)", offset: 0.3 }, { transform: "translateY(-16px) scale(1.04)" }], { duration: 260, easing: "ease-out" }).finished;
    }
    await wait(reduced ? 0 : 120);
    armed = null;
    cfg.doc.classList.remove("is-armed");
    btn.classList.remove("is-armed", "is-carry");
    await returnToRest();
    btn.disabled = true; btn.tabIndex = -1;
    mode = "rest";
    cfg.onDone && cfg.onDone();
  }
  st.strikeDefault = function () { if (armed) strike(armed.defaultPoint()); };

  /* ---------- ввод ---------- */
  function onPointerDown(e) {
    if (!armed || mode === "busy") return;
    e.preventDefault();
    lastPointerAt = performance.now();
    try { btn.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    down = { x: e.clientX, y: e.clientY, id: e.pointerId, type: e.pointerType, wasCarry: mode === "carry" };
    if (mode !== "carry") {
      mode = "carry";
      btn.classList.add("is-carry");
      hideHint();
    }
  }
  function onPointerMove(e) {
    if (!down || e.pointerId !== down.id) return;
    if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) moveDie(toStage(e.clientX, e.clientY));
  }
  function onPointerUp(e) {
    if (!down || e.pointerId !== down.id) return;
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    const info = down; down = null;
    lastPointerAt = performance.now();
    const p = toStage(e.clientX, e.clientY);
    if (moved > 6) {
      if (overDoc(p)) strike(p); else { returnToRest(); showHint("Опустите штемпель на документ"); }
      return;
    }
    if (info.wasCarry && carryPt) { if (overDoc(carryPt)) strike(carryPt); else returnToRest(); return; }
    // просто нажали на штемпель — он в руке
    if (info.type === "mouse") {
      moveDie(p);
      showHint("Наведите на документ и нажмите");
      placeHint(posForDie(p));
    } else {
      const t = armed.defaultPoint();
      glideTo({ x: t.x + 30, y: t.y - 10 }, 220);
      showHint("Коснитесь документа там, где нужен оттиск");
      placeHint(posForDie(t));
    }
  }
  function onStageMove(e) {
    if (mode === "carry" && !down && e.pointerType === "mouse") moveDie(toStage(e.clientX, e.clientY));
  }
  function onDocDown(e) {
    if (!armed || mode === "busy") return;
    if (!(e.target === armed.doc || armed.doc.contains(e.target))) return;
    e.preventDefault();
    lastPointerAt = performance.now();
    strike(toStage(e.clientX, e.clientY));
  }
  function onClick(e) {
    // клик мышью обработан событиями указателя; здесь — Enter и пробел
    if (e.detail !== 0 || performance.now() - lastPointerAt < 500) return;
    if (!armed || mode === "busy") return;
    if (mode === "key") { strike(carryPt); return; }
    mode = "key";
    btn.classList.add("is-carry");
    hideHint();
    glideTo(armed.defaultPoint(), 220);
    say("Штемпель над документом. Стрелки сдвигают, Enter ставит оттиск, Escape возвращает на стол.");
  }
  function onKey(e) {
    if (mode !== "key" && mode !== "carry") return;
    const s = e.shiftKey ? 32 : 10;
    const d = { ArrowLeft: [-s, 0], ArrowRight: [s, 0], ArrowUp: [0, -s], ArrowDown: [0, s] }[e.key];
    if (d && carryPt) { e.preventDefault(); moveDie({ x: carryPt.x + d[0], y: carryPt.y + d[1] }); }
    if (e.key === "Escape") { e.preventDefault(); returnToRest(); say("Штемпель на столе."); }
  }

  st.init = function (opts) {
    stage = opts.stage; btn = opts.button; live = opts.live;
    body = btn.querySelector(".stamp__body");
    shadow = btn.querySelector(".stamp__shadow");
    body.innerHTML = PS.art.stampTool();
    hint = document.createElement("div");
    hint.className = "stamp-hint";
    hint.setAttribute("aria-hidden", "true");
    stage.appendChild(hint);
    btn.addEventListener("pointerdown", onPointerDown);
    btn.addEventListener("pointermove", onPointerMove);
    btn.addEventListener("pointerup", onPointerUp);
    btn.addEventListener("pointercancel", () => { down = null; returnToRest(); });
    btn.addEventListener("click", onClick);
    btn.addEventListener("keydown", onKey);
    stage.addEventListener("pointermove", onStageMove);
    stage.addEventListener("pointerdown", onDocDown);
    window.addEventListener("keydown", (e) => { if (e.key === "Escape" && mode === "carry") returnToRest(); });
    window.addEventListener("resize", () => { if (mode === "rest") st.placeRest(); });
    st.placeRest();
  };

  /* ---------- звук удара (синтез, без файлов) ---------- */
  const snd = (PS.sound = { on: false, ctx: null });
  snd.thunk = function () {
    if (!snd.on) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!snd.ctx) snd.ctx = new AC();
      const c = snd.ctx, t = c.currentTime;
      const len = Math.floor(c.sampleRate * 0.09), buf = c.createBuffer(1, len, c.sampleRate), ch = buf.getChannelData(0);
      for (let i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
      const n = c.createBufferSource(); n.buffer = buf;
      const lp = c.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 900;
      const g = c.createGain(); g.gain.setValueAtTime(0.9, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
      n.connect(lp).connect(g).connect(c.destination); n.start(t);
      const o = c.createOscillator(); o.type = "sine"; o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(52, t + 0.12);
      const og = c.createGain(); og.gain.setValueAtTime(0.7, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      o.connect(og).connect(c.destination); o.start(t); o.stop(t + 0.18);
    } catch (e) { /* без звука */ }
  };
})();
