/* «Открытка с Севера» — сборка: прокрутка, гейты со штемпелем, поиск отделения, конструктор */
(function () {
  "use strict";
  const PS = (window.PS = window.PS || {});
  const D = window.PS_DATA;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  PS.reduced = () => mq.matches;

  if (!D || !window.PS_GEO) { console.error("Данные не загрузились"); return; }
  document.documentElement.classList.add("js");

  const GATE_DOC = { 1: "card1", 2: "vedomost", 3: "routesheet", 4: "card2" };
  const STORE = "ps-postoffices-v1";
  const saved = (() => { try { return JSON.parse(sessionStorage.getItem(STORE)) || {}; } catch (e) { return {}; } })();
  const passed = new Set((saved.passed || []).filter((n) => n < 5));
  const imps = saved.imps || {};
  const save = () => { try { sessionStorage.setItem(STORE, JSON.stringify({ passed: [...passed], imps })); } catch (e) { /* приватный режим */ } };

  /* ---------- поиск отделения (общий компонент) ---------- */
  const norm = (s) => s.toLowerCase().replace(/ё/g, "е").replace(/[^a-zа-я0-9]+/g, " ").trim();
  const searchIndex = D.offices.filter((o) => o.l !== "x").map((o) => ({ o, key: norm(o.s), full: norm(o.n + " " + o.s + " " + o.d) }));
  function search(q) {
    q = norm(q); if (!q) return [];
    const num = /^\d+$/.test(q);
    const res = [];
    for (const it of searchIndex) {
      let score = -1;
      if (num) { if (String(it.o.i).startsWith(q)) score = 0; }
      else if (it.key === q) score = 0;
      else if (it.key.startsWith(q)) score = 1;
      else if (it.full.includes(q)) score = 2;
      if (score >= 0) res.push([score, it.o]);
    }
    res.sort((a, b) => a[0] - b[0] || a[1].s.localeCompare(b[1].s, "ru") || a[1].i - b[1].i);
    return res.slice(0, 8).map((r) => r[1]);
  }
  PS.combobox = function (input, list, onSelect) {
    let items = [], active = -1;
    const close = () => { list.hidden = true; input.setAttribute("aria-expanded", "false"); active = -1; };
    const pick = (o) => { input.value = `${o.s} ${o.i}`; close(); onSelect(o); };
    const draw = () => {
      list.innerHTML = items.map((o, k) => `<li role="option" id="${list.id}-${k}" aria-selected="${k === active}" data-k="${k}">${o.n === o.s ? o.s : o.n} <b class="idx-num">${o.i}</b><small>${o.d}, ${o.r}</small></li>`).join("");
      list.hidden = items.length === 0;
      input.setAttribute("aria-expanded", String(items.length > 0));
      if (active >= 0) input.setAttribute("aria-activedescendant", `${list.id}-${active}`); else input.removeAttribute("aria-activedescendant");
    };
    input.addEventListener("input", () => { items = search(input.value); active = items.length ? 0 : -1; draw(); });
    input.addEventListener("keydown", (e) => {
      if (list.hidden && e.key === "ArrowDown") { items = search(input.value); active = 0; draw(); return; }
      if (e.key === "ArrowDown") { e.preventDefault(); active = Math.min(items.length - 1, active + 1); draw(); }
      else if (e.key === "ArrowUp") { e.preventDefault(); active = Math.max(0, active - 1); draw(); }
      else if (e.key === "Enter") { if (items[active]) { e.preventDefault(); pick(items[active]); } }
      else if (e.key === "Escape") close();
    });
    list.addEventListener("pointerdown", (e) => { const li = e.target.closest("li"); if (li) { e.preventDefault(); pick(items[+li.dataset.k]); } });
    input.addEventListener("blur", () => setTimeout(close, 120));
    input.addEventListener("focus", () => { if (input.value && !/\d{6}$/.test(input.value)) { items = search(input.value); draw(); } });
  };

  /* ---------- оттиски на документах ---------- */
  function placeImpression(doc, local, pm, rot, animate) {
    const el = document.createElement("div");
    el.className = "impression" + (animate ? " is-new" : "");
    el.style.left = `${(local.x / doc.offsetWidth) * 100}%`;
    el.style.top = `${(local.y / doc.offsetHeight) * 100}%`;
    el.style.transform = `rotate(${rot}deg)`;
    el.innerHTML = PS.art.postmark({ ...pm, size: 112 });
    doc.querySelectorAll(".impression:not(.copy)").forEach((n) => n.remove());
    doc.insertBefore(el, doc.querySelector(".doc__target"));
    if (animate) { doc.classList.add("is-hit"); setTimeout(() => doc.classList.remove("is-hit"), 260); }
  }

  function chapter(n) { return $(`.chapter[data-chapter="${n}"]`); }
  function scrollToEl(el) {
    const narrow = window.innerWidth < 900;
    const y = window.scrollY + el.getBoundingClientRect().top - window.innerHeight * (narrow ? 0.56 : 0.3);
    window.scrollTo({ top: Math.max(0, y), behavior: PS.reduced() ? "auto" : "smooth" });
  }

  function unlock(n, opts = {}) {
    const ch = chapter(n);
    if (!ch) return;
    ch.hidden = false;
    if (n === 5) $("#method").hidden = false;
    if (opts.scroll) {
      const first = ch.querySelector(".slip");
      setTimeout(() => { scrollToEl(first); first.focus({ preventScroll: true }); }, PS.reduced() ? 0 : 650);
    }
  }

  function passGate(n) {
    passed.add(n);
    save();
    const doc = PS.scenes.docs[GATE_DOC[n]];
    if (doc) setTimeout(() => { if (PS.scenes.current() === `gate${n}`) doc.classList.add("is-filed"); }, PS.reduced() ? 300 : 700);
    unlock(n, { scroll: true });
  }

  function armGate(n) {
    if (passed.has(n)) { PS.stamp.disarm(); return; }
    const doc = PS.scenes.docs[GATE_DOC[n]];
    if (n === 4) PS.scenes.copyImpression(imps[1], doc);
    PS.stamp.arm({
      doc,
      hint: n === 1 ? "Это штемпель. Возьмите его" : null,
      defaultPoint: () => PS.stamp.fromLocal(doc, doc.offsetWidth * +doc.dataset.tx, doc.offsetHeight * +doc.dataset.ty),
      onImpact(p) {
        const local = PS.stamp.toLocal(doc, p);
        const rot = Math.round((Math.random() - 0.5) * 24);
        imps[n] = { x: local.x / doc.offsetWidth, y: local.y / doc.offsetHeight, rot };
        placeImpression(doc, local, PS.scenes.POSTMARKS[n], rot, true);
      },
      onDone() { passGate(n); },
    });
  }

  /* ---------- финальная открытка ---------- */
  const finalDone = () => {
    $("#pc-actions").hidden = false;
    $("#pc-alt").hidden = true;
    $("#pc-howto").textContent = "Открытка готова. Её можно скачать или изменить.";
    PS.scenes.renderOutro(PS.postcard.postmarkFor());
    unlock(5);
  };
  function armFinal() {
    if (PS.postcard.state.stamped) { PS.stamp.disarm(); return; }
    PS.stamp.arm(PS.postcard.armConfig(finalDone));
  }

  /* ---------- выбор сцены по прокрутке ---------- */
  let sceneEls = [];
  const collect = () => { sceneEls = $$("[data-scene]").filter((el) => el.offsetParent !== null || el.getClientRects().length); };
  function pickScene() {
    const narrow = window.innerWidth < 900;
    const line = window.innerHeight * (narrow ? 0.72 : 0.55);
    let chosen = null;
    for (const el of sceneEls) {
      const r = el.getBoundingClientRect();
      if (r.height === 0) continue;
      if (r.top <= line) chosen = el;
      else break;
    }
    PS.scenes.apply(chosen ? chosen.dataset.scene : "hero");
  }
  let ticking = false;
  const onScroll = () => { if (!ticking) { ticking = true; requestAnimationFrame(() => { ticking = false; pickScene(); }); } };

  document.addEventListener("ps:scene", (e) => {
    const key = e.detail.key;
    const m = /^gate(\d)$/.exec(key);
    if (m) armGate(+m[1]);
    else if (key === "final") armFinal();
    else PS.stamp.disarm();
  });

  /* ---------- запуск ---------- */
  function boot() {
    PS.scenes.init();
    PS.stamp.init({ stage: $("#stage"), button: $("#stamp"), live: $("#live") });

    // главы, до которых ещё не дошли, прячем; методика открывается после финала или по ссылке
    $$(".chapter").forEach((ch) => { const n = +ch.dataset.chapter; if (!passed.has(n)) ch.hidden = true; });
    const after = $("#method");
    after.hidden = true;
    $(".skip").addEventListener("click", () => { after.hidden = false; });
    // восстановленные оттиски
    for (const n of passed) {
      const doc = PS.scenes.docs[GATE_DOC[n]], im = imps[n];
      if (doc && im) placeImpression(doc, { x: im.x * doc.offsetWidth || 0, y: im.y * doc.offsetHeight || 0 }, PS.scenes.POSTMARKS[n], im.rot, false);
    }

    // поиск отделения
    PS.combobox($("#lookup"), $("#lookup-list"), (o) => PS.scenes.renderReceipt(o.i));

    // конструктор
    PS.postcard.init({
      onChange(what) {
        if (what === "office" && PS.postcard.state.stamped) {
          PS.postcard.reset();
          $("#pc-actions").hidden = true;
          $("#pc-alt").hidden = false;
          $("#pc-howto").textContent = "Отделение изменилось. Поставьте штемпель заново.";
          if (PS.scenes.current() === "final") armFinal();
        }
      },
    });
    PS.combobox($("#pc-office"), $("#pc-office-list"), (o) => PS.postcard.setOffice(o.i));
    $("#pc-download").addEventListener("click", () => PS.postcard.download());
    if (PS.postcard.canShare()) { const b = $("#pc-share"); b.hidden = false; b.addEventListener("click", () => PS.postcard.share()); }
    $("#pc-again").addEventListener("click", () => {
      PS.postcard.reset();
      $("#pc-actions").hidden = true;
      $("#pc-alt").hidden = false;
      $("#pc-howto").textContent = "Поставьте штемпель на марку ещё раз.";
      if (PS.scenes.current() === "final") armFinal();
    });

    // штемпель без перетаскивания: та же анимация удара, оттиск в отмеченное место
    document.addEventListener("click", (e) => {
      const b = e.target.closest(".stamp-alt");
      if (!b) return;
      if (PS.stamp.isArmed()) PS.stamp.strikeDefault();
      else { const gate = b.closest("[data-scene]"); if (gate) { scrollToEl(gate.querySelector(".slip") || gate); setTimeout(() => PS.stamp.isArmed() && PS.stamp.strikeDefault(), PS.reduced() ? 50 : 700); } }
    });
    const altFinal = $("#pc-alt");

    // звук
    const sb = $("#sound");
    sb.addEventListener("click", () => {
      PS.sound.on = !PS.sound.on;
      sb.setAttribute("aria-pressed", String(PS.sound.on));
      sb.textContent = PS.sound.on ? "Звук включён" : "Звук выключен";
      if (PS.sound.on) PS.sound.thunk();
    });

    collect();
    PS.scenes.apply("hero", true);
    pickScene();
    window.addEventListener("scroll", onScroll, { passive: true });
    let rz = null;
    window.addEventListener("resize", () => { collect(); pickScene(); PS.stamp.placeRest(); PS.scenes.refreshMapUnit(); clearTimeout(rz); rz = setTimeout(() => PS.scenes.rebuildCharts(), 160); });
    new MutationObserver(() => { collect(); pickScene(); }).observe($("#steps"), { attributes: true, subtree: true, attributeFilter: ["hidden"] });
    mq.addEventListener && mq.addEventListener("change", () => PS.scenes.apply(PS.scenes.current(), true));
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
