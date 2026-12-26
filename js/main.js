// 操作・パネル・セーブをまとめて、毎フレーム進める
(function () {
  "use strict";
  const SIM = HWSim, { T, TILE, W, H, get } = HWWorld, $ = (id) => document.getElementById(id);
  const ME = "me", SAVE = "hw.save.v1", ORDER = ["plat", "soil", "moss", "core"];
  let s, playing = false, item = "plat", mouse = null, held = { l: false, r: false }, resetArm = 0;
  const keys = new Set();
  let jumpPressed = false;

  function fresh() { s = SIM.create((Math.random() * 1e9) | 0); SIM.join(s, ME); }
  try { s = SIM.load(localStorage.getItem(SAVE)); SIM.join(s, ME); $("start").textContent = "つづきから"; } catch (e) { fresh(); }
  const save = () => { try { localStorage.setItem(SAVE, SIM.save(s)); } catch (e) { /* 保存できなくても遊べる */ } };
  const me = () => s.players[ME];

  // ---- 操作 ----
  const KEY = { KeyA: "left", ArrowLeft: "left", KeyD: "right", ArrowRight: "right", KeyS: "down", ArrowDown: "down", KeyW: "jump", ArrowUp: "jump", Space: "jump" };
  addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    if (!playing) return;
    if (KEY[e.code]) { if (KEY[e.code] === "jump" && !e.repeat) jumpPressed = true; keys.add(e.code); e.preventDefault(); }
    if (e.repeat) return;
    const n = ["Digit1", "Digit2", "Digit3", "Digit4"].indexOf(e.code);
    if (n >= 0) item = ORDER[n];
    const c = ["KeyZ", "KeyX", "KeyC"].indexOf(e.code);
    if (c >= 0) pick(c);
    if (e.code === "KeyE") upgrade();
    if (e.code === "KeyM") sound();
  });
  addEventListener("keyup", (e) => keys.delete(e.code));
  addEventListener("blur", () => { keys.clear(); held.l = held.r = false; });
  const cv = HWRender.canvas;
  const point = (e) => { const r = cv.getBoundingClientRect(); mouse = { x: Math.floor((e.clientX - r.left) / r.width * W), y: Math.floor((e.clientY - r.top) / r.height * H) }; };
  cv.addEventListener("pointermove", point);
  cv.addEventListener("pointerleave", () => { mouse = null; });
  cv.addEventListener("pointerdown", (e) => { point(e); if (e.button === 0) held.l = true; if (e.button === 2) held.r = true; });
  addEventListener("pointerup", (e) => { if (e.button === 0) held.l = false; if (e.button === 2) held.r = false; });
  addEventListener("contextmenu", (e) => e.preventDefault());
  cv.addEventListener("wheel", (e) => { item = ORDER[(ORDER.indexOf(item) + (e.deltaY > 0 ? 1 : 3)) % 4]; e.preventDefault(); }, { passive: false });

  // step の外で起きたことは、その場で演出に回す（次の step で消えるため）
  const pick = (i) => { if (SIM.choosePerk(s, ME, i)) events(); };
  const upgrade = () => { if (SIM.upgradeCore(s, ME)) events(); };
  const sound = () => { HWSound.toggle(); $("sound").textContent = "音 " + (HWSound.on ? "あり" : "なし"); };
  $("sound").textContent = "音 " + (HWSound.on ? "あり" : "なし");
  // 押したあとボタンに焦点が残ると、スペースのジャンプで再び押してしまうので外す
  const click = (id, fn) => $(id).addEventListener("click", () => { fn(); $(id).blur(); });
  click("start", () => { HWSound.unlock(); $("title").hidden = true; playing = true; });
  click("upgrade", upgrade);
  click("sound", sound);
  click("reset", () => {   // 2回押しで実行（まちがい防止）
    if (Date.now() - resetArm > 3000) { resetArm = Date.now(); $("reset").textContent = "本当に消す?"; setTimeout(() => { $("reset").textContent = "さいしょから"; }, 3000); return; }
    resetArm = 0; $("reset").textContent = "さいしょから"; fresh(); save(); offerKey = "";
  });

  // ---- パネル ----
  function toast(str) { $("toast").textContent = str; $("toast").classList.add("show"); clearTimeout(toast.t); toast.t = setTimeout(() => $("toast").classList.remove("show"), 2600); }
  const set = (el, str) => { if (el.textContent !== str) el.textContent = str; };
  const bar = (sel, v, str) => { const el = document.querySelector(sel); el.firstElementChild.style.transform = `scaleX(${Math.max(0, Math.min(1, v))})`; set(el.lastElementChild, str); };
  const slots = ORDER.map((k, i) => {
    const b = document.createElement("button"); b.className = "slot"; b.innerHTML = `${i + 1} ${SIM.ITEMS[k].name}<small></small>`;
    b.onclick = () => { item = k; b.blur(); }; $("hotbar").append(b); return b;
  });
  let offerKey = "";
  function offers() {
    const list = me().offers, key = list.length + ":" + (list[0] || "");
    if (key === offerKey) return;
    offerKey = key; $("offers").hidden = !list.length; $("offers").replaceChildren();
    (list[0] || []).forEach((k, i) => {
      const b = document.createElement("button"), t = document.createElement("b");
      t.textContent = `[${"ZXC"[i]}] ${SIM.PERKS[k].name}`; b.append(t, SIM.PERKS[k].desc); b.onclick = () => pick(i); $("offers").append(b);
    });
  }
  function advice() {
    const L = s.lair, p = me();
    if (!s.core) return "湧き石がない! 4番で置くと、そこが狩場になる。";
    if (s.lair.perMin === 0) return "立てる床がない。湧き石のまわりを掘ろう。";
    if (L.floor < 16) return "せまい! 床を横に広げると湧きが増える。";
    if (L.dan < 2) return "上に掘って足場を置こう。段が増えると湧きが一気に伸びる。";
    if (!L.moss.length) return p.bag.neba >= 6 ? "水ごけを置ける! 経験値の高い敵が来る。" : "ねばを6こ集めると水ごけが作れる。";
    if (L.dan < 4) return "段は3マス間隔で置くと、むだなく数えられる。";
    return "いい狩場! 湧き石を強くすると、もっと遠くまで使える。";
  }
  const GOALS = [
    ["部屋を広げて、湧きを20体/分にする", () => s.lair.perMin >= 20 || s.waves > 0],
    ["足場を置いて「段の数」を2にする", () => s.lair.dan >= 2 || s.coreLevel > 1],
    ["水ごけを置いて、しずくクラゲを呼ぶ", () => s.lair.moss.length > 0 || s.coreLevel > 1],
    ["大湧きを起こす（25体たおす）", () => s.waves > 0],
    ["湧き石をレベル2にする", () => s.coreLevel >= 2],
    ["湧きを100体/分にする", () => s.lair.perMin >= 100],
    ["湧き石をレベル3にする", () => s.coreLevel >= 3],
  ];
  let goal = -1;
  function panel() {
    const p = me(), L = s.lair, st = SIM.stats(p), r = SIM.recent(s);
    set($("perMin"), String(L.perMin)); set($("floor"), L.floor + "マス"); set($("dan"), L.dan + "段"); set($("moss"), L.moss.length + "こ");
    set($("mix"), L.waterRatio ? `ねば${Math.round(100 - L.waterRatio * 100)}% しずく${Math.round(L.waterRatio * 100)}%` : "ねばだけ");
    set($("advice"), advice());
    if (s.wave) bar(".bar.wave", s.wave / SIM.TUNE.waveFrames, "大湧き中! 素材2倍"); else bar(".bar.wave", s.gauge / SIM.TUNE.waveKills, `${s.gauge} / ${SIM.TUNE.waveKills}体`);
    set($("actual"), `${r.kills}体・経験値${r.xp} /分`);
    set($("level"), "Lv " + p.level);
    bar(".bar.hp", p.hp / st.hp, `体力 ${p.hp}/${st.hp}`); bar(".bar.xp", p.xp / SIM.xpNeed(p.level), `${p.xp}/${SIM.xpNeed(p.level)}`);
    slots.forEach((b, i) => {
      const k = ORDER[i], cost = SIM.ITEMS[k].cost, m = Object.keys(cost)[0], n = Math.floor(p.bag[m] / cost[m]);
      b.classList.toggle("on", k === item); b.classList.toggle("none", !n);
      set(b.lastElementChild, k === "core" ? (n ? "置ける" : "設置中") : `あと${n}こ`);
    });
    const bag = ["soil", "stone", "neba", "shizuku"].map((k) => `${SIM.MATERIALS[k]} <b>${p.bag[k]}</b>`).join("</span><span>");
    if (panel.bag !== bag) { panel.bag = bag; $("bag").innerHTML = `<span>${bag}</span>`; }
    set($("coreLv"), "Lv " + s.coreLevel);
    const up = SIM.CORE_UP[s.coreLevel + 1], cost = up ? Object.entries(up).map(([k, n]) => `<span class="${p.bag[k] >= n ? "enough" : "short"}">${SIM.MATERIALS[k]} ${Math.min(n, p.bag[k])}/${n}</span>`).join("") : "さいごまで強くした!";
    if (panel.cost !== cost) { panel.cost = cost; $("coreCost").innerHTML = cost; }
    const can = !!up && !!s.core && SIM.canPay(p, up);
    $("upgrade").hidden = !up; $("upgrade").disabled = !can; $("upgrade").classList.toggle("ready", can); set($("upgrade"), "[E] 範囲と敵を強くする");
    const g = GOALS.findIndex(([, done]) => !done());
    if (g !== goal) { if (goal >= 0 && (g > goal || g < 0) && playing) toast("達成! " + GOALS[goal][0]); goal = g; }
    set($("goalText"), g < 0 ? "ぜんぶ達成! 最高の狩場を目指そう" : GOALS[g][0]);
    offers();
  }

  const SFX = { chip: "chip", dug: "dug", place: "place", jump: "jump", hit: "hit", kill: "kill", ouch: "ouch", level: "level", wave: "wave", coreUp: "up", perk: "up" };
  let diffFrom = null, diffTimer = 0;
  function events() {
    for (const e of s.events) {
      HWRender.onEvent(e, me());
      if (SFX[e.type]) HWSound.play(SFX[e.type]);
      if (e.type === "wave") toast("大湧き! 10秒間、敵がどんどん湧く");
      if (e.type === "waveEnd") toast("大湧きおわり。おつかれ!");
      if (e.type === "coreUp") toast(`湧き石が Lv${e.level} になった! 範囲が広がり、敵が強くなる`);
      if (e.type === "wake") toast("湧き石のそばで目が覚めた（なくした物はない）");
      if (e.type === "lair") {   // 続けて掘ったぶんはまとめて見せる
        if (performance.now() - diffTimer > 1500) diffFrom = e.from;
        diffTimer = performance.now();
        const d = e.to - diffFrom, el = $("diff");
        el.textContent = (d > 0 ? "+" : "") + d; el.className = ""; void el.offsetWidth; if (d) el.className = "show " + (d > 0 ? "up" : "down");
      }
    }
    s.events.length = 0;
  }

  function cursor() {
    if (!mouse || !playing || me().down) return null;
    const { x, y } = mouse, t = get(s.tiles, x, y), empty = t === T.AIR;
    const ok = empty ? !SIM.canPlace(s, ME, x, y, item) : t !== T.BED && SIM.inReach(me(), x, y);
    if (!ok) return { x, y, ok, hint: null };
    const key = [x, y, t, item, s.lair.perMin, s.lair.floor, s.lair.moss.length].join();
    if (cursor.key !== key) {
      cursor.key = key;
      const v = SIM.preview(s, x, y, empty ? SIM.ITEMS[item].tile : T.AIR), verb = empty ? "置く" : "掘る";
      cursor.hint = !v || (!v.perMin && !v.water) ? null
        : v.perMin ? { str: `${verb}と湧き${v.perMin > 0 ? "+" : ""}${v.perMin}`, color: v.perMin > 0 ? "#8fff9a" : "#ff9a8a" }
          : { str: `${verb}としずく${v.water > 0 ? "+" : ""}${v.water}%`, color: "#8fe3f0" };
    }
    return { x, y, ok, hint: cursor.hint };
  }

  function tick() {
    const input = { jumpPressed, dig: held.l && mouse && get(s.tiles, mouse.x, mouse.y) !== T.AIR ? mouse : null };
    for (const c of keys) input[KEY[c]] = true;
    jumpPressed = false;
    SIM.step(s, { [ME]: input });
    // 置く処理はstepのあと。ここで起きたことも同じフレームの events に入る
    if (held.r && mouse) SIM.place(s, ME, mouse.x, mouse.y, item);
    events();
  }
  let last = performance.now(), acc = 0, frame = 0;
  function loop(now) {
    acc = Math.min(100, acc + now - last); last = now;
    while (acc >= 1000 / 60) { acc -= 1000 / 60; if (playing) tick(); }
    HWRender.draw(s, me(), cursor());
    if (frame++ % 6 === 0) panel();
    requestAnimationFrame(loop);
  }
  setInterval(() => playing && save(), 5000);
  addEventListener("pagehide", () => playing && save());
  requestAnimationFrame(loop);
  window.HWDebug = { get s() { return s; }, tick, panel };   // 開発中の確認用
})();
