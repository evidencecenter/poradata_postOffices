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
    const close = () => { list.hidden = true; input.removeAttribute("aria-activedescendant"); input.setAttribute("aria-expanded", "false"); active = -1; };
    let selection = input.value;
    const pick = (o) => {
      selection = `${o.s} ${o.i}`;
      input.value = selection;
      close();
      onSelect(o);
    };
    const fitList = () => {
      if (list.hidden) return;
      const r = input.getBoundingClientRect();
      const view = window.visualViewport;
      const top = view?.offsetTop || 0;
      const above = r.top - top - 12, below = top + (view?.height || window.innerHeight) - r.bottom - 12;
      const up = below < Math.min(list.scrollHeight, 240) && above > below;
      list.classList.toggle("opens-up", up);
      list.style.maxHeight = Math.max(70, Math.min(240, up ? above : below)) + "px";
    };
    window.visualViewport?.addEventListener("resize", fitList);
    window.visualViewport?.addEventListener("scroll", fitList);
    window.addEventListener("resize", fitList);
    window.addEventListener("scroll", fitList, { passive: true });
    const draw = () => {
      list.innerHTML = items.map((o, k) => `<li role="option" id="${list.id}-${k}" aria-selected="${k === active}" data-k="${k}">${o.n === o.s ? o.s : o.n} <b class="idx-num">${o.i}</b><small>${o.d}, ${o.r}</small></li>`).join("");
      list.hidden = items.length === 0;
      fitList();
      const option = list.children[active];
      if (option) {
        if (option.offsetTop < list.scrollTop) list.scrollTop = option.offsetTop;
        if (option.offsetTop + option.offsetHeight > list.scrollTop + list.clientHeight)
          list.scrollTop = option.offsetTop + option.offsetHeight - list.clientHeight;
      }
      input.setAttribute("aria-expanded", String(items.length > 0));
      if (active >= 0) input.setAttribute("aria-activedescendant", `${list.id}-${active}`); else input.removeAttribute("aria-activedescendant");
    };
    input.addEventListener("input", () => { items = search(input.value); active = items.length ? 0 : -1; draw(); });
    input.addEventListener("keydown", (e) => {
      if (list.hidden) {
        if (e.key === "ArrowDown") { e.preventDefault(); items = search(input.value); active = items.length ? 0 : -1; draw(); }
        return;
      }
      if (e.key === "ArrowDown") { e.preventDefault(); active = Math.min(items.length - 1, active + 1); draw(); }
      else if (e.key === "ArrowUp") { e.preventDefault(); active = Math.max(0, active - 1); draw(); }
      else if (e.key === "Enter") { if (items[active]) { e.preventDefault(); pick(items[active]); } }
      else if (e.key === "Escape") close();
    });
    list.addEventListener("pointerdown", (e) => e.preventDefault());
    list.addEventListener("click", (e) => { const li = e.target.closest("li"); if (li) pick(items[+li.dataset.k]); });
    input.addEventListener("blur", () => setTimeout(() => {
      if (document.activeElement === input) return;
      close();
      // В поле отправителя должен остаться индекс, который попадёт на марку.
      if (input.id === "pc-office") input.value = selection;
    }, 120));
    input.addEventListener("focus", () => { if (input.value && !/\d{6}$/.test(input.value)) { items = search(input.value); draw(); } });
  };

  /* ---------- Путь одной открытки ---------- */
  function placeImpression(n, animate = false) {
    const button = document.querySelector(`[data-gate="${n}"] .stamp-alt`);
    button.disabled = true;
    button.textContent = "Штемпель поставлен";
    const doc = PS.scenes.card;
    if (doc.querySelector(`.impression[data-step="${n}"]`)) return;
    const [x, y] = PS.scenes.positions[n];
    const el = document.createElement("div");
    el.className = "impression" + (animate ? " is-new" : "");
    el.dataset.step = n;
    el.style.left = x * 100 + "%";
    el.style.top = y * 100 + "%";
    el.style.transform = "rotate(" + (imps[n]?.rot || 0) + "deg)";
    el.innerHTML = PS.art.postmark(PS.scenes.POSTMARKS[n]);
    doc.insertBefore(el, doc.querySelector(".doc__target"));
    if (animate) {
      doc.classList.add("is-hit");
      setTimeout(() => doc.classList.remove("is-hit"), 260);
    }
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
      setTimeout(() => {
        if (PS.scenes.current() !== "gate" + n) return;
        scrollToEl(first);
        first.focus({ preventScroll: true });
      }, 750);
    }
  }

  function passGate(n) {
    passed.add(n);
    save();
    unlock(n, { scroll: PS.scenes.current() === "gate" + n });
  }

  function armGate(n) {
    if (passed.has(n)) { PS.stamp.disarm(); return; }
    const doc = PS.scenes.card;
    const [x, y] = PS.scenes.positions[n];
    const point = () => PS.stamp.fromLocal(doc, doc.offsetWidth * x, doc.offsetHeight * y);
    PS.stamp.arm({
      doc,
      defaultPoint: point,
      // Попадание в любую часть карточки оставляет адрес и предыдущие даты открытыми.
      snap: point,
      onImpact() {
        imps[n] = { rot: Math.round((Math.random() - .5) * 18) };
        placeImpression(n, true);
      },
      onDone() { passGate(n); },
    });
  }

  /* ---------- финальная открытка ---------- */
  const finalDone = () => {
    $("#pc-actions").hidden = false;
    $("#pc-alt").hidden = true;
    $("#pc-howto").textContent = "Открытка готова. Её можно скачать или изменить.";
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
    for (const n of passed) placeImpression(n);

    // поиск отделения
    PS.combobox($("#lookup"), $("#lookup-list"), (o) => PS.scenes.renderReceipt(o.i));

    // конструктор
    function resetFinal() {
      PS.postcard.reset();
      chapter(5).hidden = true;
      $("#pc-actions").hidden = true;
      $("#pc-alt").hidden = false;
      if (PS.scenes.current() === "final") armFinal();
    }
    PS.postcard.init({
      onChange(what) {
        if (what === "office" && PS.postcard.state.stamped) {
          resetFinal();
          $("#pc-howto").textContent = "Отделение изменилось. Поставьте штемпель заново.";
        }
      },
    });
    PS.combobox($("#pc-office"), $("#pc-office-list"), (o) => PS.postcard.setOffice(o.i));
    $("#pc-download").addEventListener("click", () => PS.postcard.download());
    if (PS.postcard.canShare()) { const b = $("#pc-share"); b.hidden = false; b.addEventListener("click", () => PS.postcard.share()); }
    $("#pc-again").addEventListener("click", () => {
      resetFinal();
      $("#pc-howto").textContent = "Поставьте штемпель на марку ещё раз.";
    });

    // штемпель без перетаскивания: та же анимация удара, оттиск в отмеченное место
    document.addEventListener("click", (e) => {
      const b = e.target.closest(".stamp-alt");
      if (!b) return;
      const gate = b.closest("[data-scene]");
      const strike = () => {
        if (PS.scenes.current() === gate.dataset.scene && PS.stamp.isArmed()) PS.stamp.strikeDefault();
      };
      if (PS.scenes.current() === gate.dataset.scene) strike();
      else {
        scrollToEl(gate.querySelector(".slip") || gate);
        setTimeout(strike, PS.reduced() ? 50 : 700);
      }
    });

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
