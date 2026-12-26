// 操作・パネル・セーブをまとめて、毎フレーム進める
(function () {
  "use strict";
  const SIM = HWSim, { T, TILE, W, H, LAYERS, layerAt, get } = HWWorld, $ = (id) => document.getElementById(id);
  const ME = "me", SAVE = "hw.save.v3", ORDER = ["plat", "soil", "bench", "core", "trap", "moss"];
  let s, playing = false, item = "plat", mouse = null, held = { l: false, r: false }, resetArm = 0;
  const keys = new Set();
  let jumpPressed = false;

  // 地図の見た所は画面だけの情報なので、世界のデータとは分けて持つ
  let seen = new Uint8Array(W * H), away = null, goal = -1, layer = -1;
  const done = new Set();
  const packSeen = () => { let o = ""; for (let i = 0; i < seen.length; i += 4) o += (seen[i] | seen[i + 1] << 1 | seen[i + 2] << 2 | seen[i + 3] << 3).toString(16); return o; };
  const unpackSeen = (o) => { seen = new Uint8Array(W * H); [...o].forEach((c, i) => { const v = parseInt(c, 16) || 0; for (let k = 0; k < 4; k++) seen[i * 4 + k] = v >> k & 1; }); };
  function fresh() { done.clear(); s = SIM.create((Math.random() * 1e9) | 0); SIM.join(s, ME); seen = new Uint8Array(W * H); goal = -1; layer = -1; HWRender.cam.ready = false; }

  try {
    const box = JSON.parse(localStorage.getItem(SAVE));
    s = SIM.load(box.world); SIM.join(s, ME); unpackSeen(box.seen);
    away = SIM.offline(s, ME, (Date.now() - box.at) / 60000);
    $("start").textContent = "つづきから";
    if (away) {
      const e = document.createElement("p"); e.className = "offline";
      e.textContent = `留守の${away.minutes >= 60 ? Math.floor(away.minutes / 60) + "時間" : ""}${away.minutes % 60}分で、放置部屋が${away.kills}体たおした! 部屋へ受け取りに行こう`;
      $("start").before(e);
    }
  } catch (e) { fresh(); }
  const save = () => { try { localStorage.setItem(SAVE, JSON.stringify({ at: Date.now(), world: SIM.save(s), seen: packSeen() })); } catch (e) { /* 保存できなくても遊べる */ } };
  const me = () => s.players[ME], lair = () => s.lairs[ME];

  // ---- 操作 ----
  const KEY = { KeyA: "left", ArrowLeft: "left", KeyD: "right", ArrowRight: "right", KeyS: "down", ArrowDown: "down", KeyW: "jump", ArrowUp: "jump", Space: "jump", KeyR: "warp" };
  addEventListener("keydown", (e) => {
    if (e.code === "Tab" && playing) { e.preventDefault(); if (!e.repeat) toggleBag(); return; }
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    if (!playing) return;
    if (KEY[e.code]) { if (KEY[e.code] === "jump" && !e.repeat) jumpPressed = true; keys.add(e.code); e.preventDefault(); }
    if (e.repeat) return;
    const n = ["Digit1", "Digit2", "Digit3", "Digit4", "Digit5", "Digit6"].indexOf(e.code);
    if (n >= 0) choose(ORDER[n]);
    if (e.code === "Escape") toggleBag(false);
    if (e.code === "KeyE") upgrade();
    if (e.code === "KeyM") sound();
  });
  addEventListener("keyup", (e) => keys.delete(e.code));
  addEventListener("blur", () => { keys.clear(); held.l = held.r = false; });
  const cv = HWRender.canvas;
  // マウスは画面上の位置で覚え、カメラが動いたらマスを計算しなおす
  let spot = null;
  const choose = (k) => { if (!SIM.ITEMS[k].late || me().unlocked) item = k; else toast("まだ使えない。もっと深くに手がかりがあるらしい"); };
  const point = (e) => { const r = cv.getBoundingClientRect(); spot = { x: (e.clientX - r.left) / r.width * HWRender.VW, y: (e.clientY - r.top) / r.height * HWRender.VH }; aim(); };
  const aim = () => { mouse = spot && { x: Math.floor((spot.x + HWRender.cam.x) / TILE), y: Math.floor((spot.y + HWRender.cam.y) / TILE) }; };
  cv.addEventListener("pointermove", point);
  cv.addEventListener("pointerleave", () => { spot = mouse = null; });
  cv.addEventListener("pointerdown", (e) => { point(e); if (e.button === 0) held.l = true; if (e.button === 2) { if (get(s.tiles, mouse.x, mouse.y) === T.BENCH && SIM.inReach(me(), mouse.x, mouse.y)) toggleBag(true); else held.r = true; } });
  addEventListener("pointerup", (e) => { if (e.button === 0) held.l = false; if (e.button === 2) held.r = false; });
  addEventListener("contextmenu", (e) => e.preventDefault());
  cv.addEventListener("wheel", (e) => { const list = ORDER.filter((k) => !SIM.ITEMS[k].late || me().unlocked); item = list[(list.indexOf(item) + (e.deltaY > 0 ? 1 : list.length - 1)) % list.length]; e.preventDefault(); }, { passive: false });

  // step の外で起きたことは、その場で演出に回す（次の step で消えるため）
  const toggleBag = (on) => { $("window").hidden = on === undefined ? !$("window").hidden : !on; bagKey = ""; bagPanel(); };
  const upgrade = () => { if (SIM.upgradeCore(s, ME)) events(); };
  const sound = () => { HWSound.toggle(); $("sound").textContent = "音 " + (HWSound.on ? "あり" : "なし"); };
  $("sound").textContent = "音 " + (HWSound.on ? "あり" : "なし");
  // 押したあとボタンに焦点が残ると、スペースのジャンプで再び押してしまうので外す
  const click = (id, fn) => $(id).addEventListener("click", () => { fn(); $(id).blur(); });
  click("start", () => { HWSound.unlock(); $("title").hidden = true; playing = true; });
  click("upgrade", upgrade);
  click("bagOpen", () => playing && toggleBag());
  click("bagClose", () => toggleBag(false));
  click("sound", sound);
  click("reset", () => {   // 2回押しで実行（まちがい防止）
    if (Date.now() - resetArm > 3000) { resetArm = Date.now(); $("reset").textContent = "本当に消す?"; setTimeout(() => { $("reset").textContent = "さいしょから"; }, 3000); return; }
    resetArm = 0; $("reset").textContent = "さいしょから"; fresh(); item = "plat"; save(); toggleBag(false);
  });

  // ---- パネル ----
  function toast(str) { $("toast").textContent = str; $("toast").classList.add("show"); clearTimeout(toast.t); toast.t = setTimeout(() => $("toast").classList.remove("show"), 2600); }
  const set = (el, str) => { if (el.textContent !== str) el.textContent = str; };
  const bar = (sel, v, str) => { const el = document.querySelector(sel); el.firstElementChild.style.transform = `scaleX(${Math.max(0, Math.min(1, v))})`; set(el.lastElementChild, str); };
  // ---- アイテムの枠と、マウスを乗せたときの説明 ----
  const costSpan = (k, n) => `<span class="${me().bag[k] >= n ? "enough" : "short"}"><img src="${HWItems.url(k)}" alt="">${SIM.MATERIALS[k].name} ${me().bag[k]}/${n}</span>`;
  // tip は「種類:名前」。説明の中身は、乗せたときに今の状態から作る
  function cell(key, tip, opt) {
    const b = document.createElement("button"), img = document.createElement("img");
    b.className = "cell " + (opt.cls || ""); b.dataset.tip = tip + ":" + key;
    img.src = HWItems.url(key, opt.shadow); img.alt = opt.shadow ? "???" : (SIM.GEAR[key] || SIM.ITEMS[key] || SIM.MATERIALS[key]).name;
    b.append(img);
    if (opt.n !== undefined) { const c = document.createElement("b"); c.textContent = opt.n; b.append(c); }
    if (opt.on) b.onclick = (e) => { opt.on(e); b.blur(); };
    return b;
  }
  const slots = ORDER.map((k, i) => {
    const b = cell(k, "slot", { n: 0, on: () => choose(k) }), n = document.createElement("i");
    n.textContent = i + 1; b.append(n); $("hotbar").append(b); return b;
  });
  const SPEC = {
    weapon: [["強さ", "atk"], ["速さ", "interval", (v) => (60 / v).toFixed(1) + "回/秒", true], ["範囲", "range"], ["いちどに当たる数", "targets"]],
    pick: [["掘る速さ", "dig", (v) => v + "倍"]], armor: [["体力", "hp"]],
    boots: [["走る速さ", "run", (v) => v + "倍"], ["ジャンプ力", "jump", (v) => v + "倍"], ["空中ジャンプ", "airJumps", (v) => v + "回"]],
  };
  // 装備の性能。いま着ている物と比べて、上がるなら▲、下がるなら▼
  function specHtml(key) {
    const d = SIM.GEAR[key], now = SIM.GEAR[me().gear[d.slot]];
    return SPEC[d.slot].map(([label, k, f, low]) => {
      const diff = (d[k] - now[k]) * (low ? -1 : 1), show = f || String;
      return `${label} ${show(d[k])}${diff ? ` <span class="${diff > 0 ? "up" : "down"}">${diff > 0 ? "▲" : "▼"} いま ${show(now[k])}</span>` : ""}`;
    }).join("<br>");
  }
  function tipHtml(kind, key) {
    const p = me(), g = SIM.GEAR[key], m = SIM.MATERIALS[key], r = SIM.recipe(key), head = (name, right, tier) => `<span class="kind">${right}</span><span class="t${tier || 0}">${name}</span><br>`;
    if (kind === "slot") {
      const d = SIM.ITEMS[key];
      if (d.late && !p.unlocked) return head("???", "") + "まだ作り方が分からない。もっと深くに手がかりがあるらしい。";
      return head(d.name, "置く物") + (d.desc || m.desc) + `<div class="do">右クリックで置く（あと${p.bag[d.use]}こ）</div>`;
    }
    if (kind === "item") return head(m.name, p.bag[key] + "こ") + m.desc + (SIM.ITEMS[key] ? `<div class="do">${ORDER.indexOf(key) + 1}キーか、クリックで手に持つ</div>` : "");
    if (kind === "worn" || kind === "spare") return head(g.name, SIM.SLOTS[g.slot], g.tier) + (g.desc ? g.desc + "<br>" : "") + specHtml(key) + `<div class="do">${kind === "worn" ? "装備中" : "クリックで装備する"}</div>`;
    if (!SIM.known(p, key)) return head("???", g ? SIM.SLOTS[g.slot] : "道具") + (r.late ? "まだ作り方が分からない。もっと深くに手がかりがあるらしい。" : "新しい鉱石を見つけると、作り方が分かる。");
    const act = !SIM.canPay(p, r.cost) ? "素材が足りない" : !r.hand && !SIM.nearBench(s, p) ? "作業台の近くで作れる" : g ? "クリックで作って装備する" : "クリックで作る（Shift で5こ）";
    return head(g ? g.name : m.name, g ? SIM.SLOTS[g.slot] : `持っている数 ${p.bag[key]}`, g && g.tier) + (g ? (g.desc ? g.desc + "<br>" : "") + specHtml(key) : m.desc)
      + `<div class="do">必要な素材<div class="cost">${Object.entries(r.cost).map(([k, n]) => costSpan(k, n)).join("")}</div></div><div class="do">${act}</div>`;
  }
  let point2 = null;
  function showTip() {   // パネルを作りなおしても説明が消えないよう、毎回マウスの下を調べる
    const el = point2 && document.elementFromPoint(point2.x, point2.y), c = el && el.closest("[data-tip]"), tip = $("tip");
    tip.hidden = !c || !playing;
    if (tip.hidden) return;
    const [kind, key] = c.dataset.tip.split(":"), html = tipHtml(kind, key);
    if (showTip.html !== html) { showTip.html = html; tip.innerHTML = html; }
    const w = tip.offsetWidth, h = tip.offsetHeight;
    const r = c.getBoundingClientRect(), below = r.bottom + 8 + h < innerHeight;   // 枠の下か上に出す（横に出すと、見比べたい隣の絵が隠れる）
    tip.style.left = Math.max(4, Math.min(innerWidth - w - 4, r.left)) + "px";
    tip.style.top = Math.max(4, below ? r.bottom + 8 : r.top - h - 8) + "px";
  }
  addEventListener("pointermove", (e) => { point2 = { x: e.clientX, y: e.clientY }; showTip(); });
  // ---- 持ち物と、作る画面（TAB）----
  let bagKey = "";
  function bagPanel() {
    const p = me(), near = SIM.nearBench(s, p), can = (k) => SIM.canCraft(p, k) && (SIM.recipe(k).hand || near), gearKeys = Object.keys(SIM.GEAR);
    $("bagOpen").classList.toggle("ready", gearKeys.some((k) => SIM.canCraft(p, k)) || (!p.did["make:bench"] && SIM.canCraft(p, "bench")));
    if ($("window").hidden) return;
    const key = JSON.stringify([p.gear, p.owned, p.found, p.bag, p.unlocked, near]);
    if (key === bagKey) return;   // 変わったときだけ作りなおす（クリックを取りこぼさないように）
    bagKey = key;
    const redo = () => { events(); bagKey = ""; bagPanel(); showTip(); };
    const make = (k) => (e) => { for (let i = e.shiftKey && SIM.MAKE[k] ? 5 : 1; i > 0; i--) SIM.craft(s, ME, k); redo(); };
    const f = $("face").getContext("2d"); f.imageSmoothingEnabled = false; f.clearRect(0, 0, 64, 64); f.drawImage(HWSprites.get("idle", { suit: SIM.GEAR[p.gear.armor].tier }), 0, -2, 64, 64);
    $("worn").replaceChildren(...Object.keys(SIM.SLOTS).map((k) => cell(p.gear[k], "worn", { cls: "worn" })));
    const st = SIM.stats(p); $("stats").innerHTML = `強さ ${st.atk}　体力 ${st.hp}<br>掘る ${st.dig}倍`;
    $("spare").replaceChildren(...gearKeys.filter((k) => p.owned[k] && p.gear[SIM.GEAR[k].slot] !== k).map((k) => cell(k, "spare", { on: () => { SIM.equip(s, ME, k); redo(); } })));
    $("items").replaceChildren(...Object.keys(SIM.MATERIALS).filter((k) => p.bag[k]).map((k) => cell(k, "item", { n: p.bag[k], on: SIM.ITEMS[k] && (() => choose(k)) })));
    set($("makeTitle"), near ? "作業台で作る" : "手で作る"); set($("makeNote"), near ? "" : "点線の物は、作業台の近くで作れる。");
    $("make").replaceChildren();
    const groups = [["道具", Object.keys(SIM.MAKE)], ...Object.keys(SIM.SLOTS).map((q) => [SIM.SLOTS[q], gearKeys.filter((k) => SIM.GEAR[k].slot === q && SIM.GEAR[k].cost && !p.owned[k])])];
    for (const [name, list] of groups) {
      if (!list.length) continue;
      const box = document.createElement("div"), h = document.createElement("h3"), grid = document.createElement("div");
      h.textContent = name; grid.className = "grid";
      for (const k of list) { const ok = SIM.known(p, k); grid.append(cell(k, "make", { shadow: !ok, on: make(k), cls: !ok ? "shadow" : can(k) ? "can" : "dim" + (near || SIM.recipe(k).hand ? "" : " far") })); }
      box.append(h, grid); $("make").append(box);
    }
  }
  function advice() {
    const l = lair(), v = l.view, p = me();
    if (!v.floor) return "立てる床がない。湧き石のまわりを掘ろう。";
    if (!v.traps) return "トゲ玉(5)を置くと、いない間も勝手に倒してくれる。";
    const r = SIM.income(s, ME);
    if (r.ready && v.perMin >= 15 && r.kills < v.perMin * 0.4 && !SIM.lairAt(s, SIM.tileX(p), SIM.tileY(p))) return "湧きに対して倒せていない。敵がたまる下の床や、通り道にトゲ玉を置こう。";
    if (v.dan < 2) return "足場で段を増やすと、湧きが一気に伸びる。段の間は3マスが得。";
    if (v.traps * 2 > v.floor) return "トゲ玉が多すぎるかも。置いたマスには湧かなくなる。";
    if (!v.moss.length) return "水ごけ(6)を置くと、しずくクラゲも湧く。";
    return l.level < 3 ? "いい部屋! 湧き石を強くすると、もっと広く使える。" : "深い所に作りなおすと、敵が強くなって稼ぎも増える。";
  }
  const crafted = (tier) => Object.keys(me().owned).some((k) => SIM.GEAR[k].tier >= tier);
  const need = (k, n) => `（${SIM.MATERIALS[k].name} ${Math.min(n, me().bag[k])}/${n}）`;
  const GOALS = [
    [() => `敵を5体たおす（${Math.min(5, me().kills)}/5）`, () => me().kills >= 5],
    [() => "TABを開いて、手で作業台を作る" + need("soil", 10) + need("neba", 5), () => me().did["make:bench"] || crafted(1)],
    [() => "作業台(3)を地面に置く", () => me().did["place:bench"] || crafted(1)],
    [() => "洞窟でオレンジ色に光る銅を掘る" + need("copper", 6), () => me().found.copper && (me().bag.copper >= 6 || crafted(1))],
    [() => "作業台の近くで、銅のつるはしを作る" + need("copper", 6) + need("neba", 6), () => SIM.GEAR[me().gear.pick].tier >= 1],
    [() => "銅の武器を作る" + need("copper", 8), () => SIM.GEAR[me().gear.weapon].tier >= 1],
    [() => "「しめった洞窟」まで降りる（深さ23m）", () => me().deepest >= LAYERS[1].top - s.home.y],
    [() => "黄色く光る ひかり石を掘る" + need("hikari", SIM.UNLOCK.hikari), () => me().unlocked],
    [() => "作業台で湧き石を作って(4)、好きな場所に置く" + need("neba", 30), () => !!lair()],
    [() => "放置部屋を掘り広げて、トゲ玉(5)を2つ置く", () => lair() && lair().view.traps >= 2],
    [() => "部屋の外で待つか冒険して、たまった分を受け取る", () => me().collected >= 10],
    [() => "放置の稼ぎを30体/分にする", () => SIM.income(s, ME).kills >= 30],
    [() => "ひかりのつるはしを作る" + need("hikari", 8) + need("stone", 30), () => SIM.GEAR[me().gear.pick].tier >= 2],
    [() => "「ふかい闇」まで降りる（深さ51m）", () => me().deepest >= LAYERS[2].top - s.home.y],
    [() => "やみの武器を作る" + need("yami", 14), () => SIM.GEAR[me().gear.weapon].tier >= 3],
    [() => "湧き石をレベル3にする", () => lair() && lair().level >= 3],
  ];

  function panel() {
    const p = me(), l = lair(), st = SIM.stats(p), y = SIM.tileY(p), lay = layerAt(y);
    if (lay !== layer) { if (playing && layer >= 0) toast(`${LAYERS[lay].name}${lay > layer ? "　敵が強くなる…!" : ""}`); layer = lay; }
    set($("layer"), LAYERS[lay].name); set($("depth"), SIM.depth(s, p) + "m");
    if (p.wave) bar(".bar.wave", p.wave / SIM.TUNE.waveFrames, "大湧き中! 素材2倍"); else bar(".bar.wave", p.gauge / SIM.TUNE.waveKills, `${p.gauge} / ${SIM.TUNE.waveKills}体`);
    bar(".bar.hp", p.hp / st.hp, `体力 ${Math.max(0, p.hp)}/${st.hp}`);
    slots.forEach((b, i) => {
      const k = ORDER[i], def = SIM.ITEMS[k], locked = def.late && !p.unlocked, n = p.bag[def.use];
      b.classList.toggle("on", k === item); b.classList.toggle("dim", !n); b.classList.toggle("shadow", !!locked);
      const src = HWItems.url(k, locked); if (b.firstChild.src !== src) b.firstChild.src = src;
      set(b.children[1], locked ? "" : String(n));
    });
    showTip();
    $("lair").hidden = !l;
    if (l) {
      const v = l.view, r = SIM.income(s, ME), up = SIM.CORE_UP[l.level + 1];
      set($("coreLv"), "Lv " + l.level); set($("perMin"), String(v.perMin)); set($("floor"), `${v.floor}マス / ${v.dan}段`); set($("moss"), `${v.traps} / ${v.moss.length}`);
      set($("actual"), r.ready ? `${Math.round(r.kills)}体/分` : "計測中…"); set($("chest"), `${l.chest.kills}体ぶん`); set($("advice"), advice());
      const cost = up ? Object.entries(up).map(([k, n]) => costSpan(k, n)).join("") : "さいごまで強くした!";
      if (panel.cost !== cost) { panel.cost = cost; $("coreCost").innerHTML = cost; }
      const can = !!up && SIM.canPay(p, up);
      $("upgrade").hidden = !up; $("upgrade").disabled = !can; $("upgrade").classList.toggle("ready", can); set($("upgrade"), "[E] 部屋の範囲を広げる");
    }
    GOALS.forEach(([, ok], i) => { if (!done.has(i) && ok()) { done.add(i); if (i === goal && playing) toast("目標達成!"); } });
    goal = GOALS.findIndex((_, i) => !done.has(i));
    set($("goalText"), goal < 0 ? "ぜんぶ達成! 最高の放置部屋を目指そう" : GOALS[goal][0]());
    bagPanel();
    if (frame % 30 === 1) {   // frame は panel を呼ぶ直前に1つ進んでいる
      const { cam, VW, VH } = HWRender, x0 = Math.max(0, Math.floor(cam.x / TILE)), y0 = Math.max(0, Math.floor(cam.y / TILE));
      for (let my = y0; my < Math.min(H, y0 + VH / TILE); my++) seen.fill(1, my * W + x0, my * W + Math.min(W, x0 + VW / TILE));
      HWRender.minimap($("map"), s, p, seen);
    }
  }

  const SFX = { chip: "chip", dug: "dug", place: "place", jump: "jump", hit: "hit", kill: "kill", ouch: "ouch", pick: "pick", wave: "wave", coreUp: "up", craft: "craft", collect: "up", unlock: "level", warp: "up" };
  let diffFrom = null, diffTimer = 0;
  function events() {
    for (const e of s.events) {
      HWRender.onEvent(e, me());
      if (SFX[e.type]) HWSound.play(SFX[e.type]);
      if (e.type === "wave") toast("大湧き! 10秒間、敵がどんどん湧く");
      if (e.type === "waveEnd") toast("大湧きおわり。おつかれ!");
      if (e.type === "coreUp") toast(`湧き石が Lv${e.level} になった! 部屋をもっと広げられる`);
      if (e.type === "craft") toast(SIM.GEAR[e.key] ? `${SIM.GEAR[e.key].name}を作って身につけた!` : `${SIM.MATERIALS[e.key].name}を作った`);
      if (e.type === "tooHard") toast(`かたくて掘れない… ${e.tile === T.YAMI ? "ひかりのつるはし" : "銅のつるはし"}が必要`);
      if (e.type === "found" && ["copper", "hikari", "yami"].includes(e.k)) toast(`${SIM.MATERIALS[e.k].name}を見つけた! 新しい装備の作り方が分かった`);
      if (e.type === "unlock") toast("ひらめいた! 湧き石・トゲ玉・水ごけが作れるようになった");
      if (e.type === "wake") toast("地上で目が覚めた（なくした物はない）");
      if (e.type === "lair" && e.owner === ME) {   // 続けて掘ったぶんはまとめて見せる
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
    const v0 = lair() && lair().view, key = [x, y, t, item, v0 && [v0.perMin, v0.floor, v0.moss.length]].join();
    if (cursor.key !== key) {
      cursor.key = key;
      const v = SIM.preview(s, ME, x, y, empty ? SIM.ITEMS[item].tile : T.AIR), verb = empty ? "置く" : "掘る";
      cursor.hint = !v || (!v.perMin && !v.water) ? null
        : v.perMin ? { str: `${verb}と湧き${v.perMin > 0 ? "+" : ""}${v.perMin}`, color: v.perMin > 0 ? "#8fff9a" : "#ff9a8a" }
          : { str: `${verb}としずく${v.water > 0 ? "+" : ""}${v.water}%`, color: "#8fe3f0" };
    }
    if (t === T.BENCH) return { x, y, ok, hint: { str: "右クリックで開く", color: "#ffd257" } };
    return { x, y, ok, hint: cursor.hint };
  }

  function tick() {
    const input = { jumpPressed, dig: held.l && mouse && get(s.tiles, mouse.x, mouse.y) !== T.AIR ? mouse : null };
    for (const c of keys) input[KEY[c]] = true;
    jumpPressed = false;
    SIM.step(s, { [ME]: input });
    HWRender.follow(me()); aim();   // 必ず人が動いたあとに。先に動かすと1コマ遅れて画面が揺れる
    // 置く処理はstepのあと。ここで起きたことも同じフレームの events に入る
    if (held.r && mouse) SIM.place(s, ME, mouse.x, mouse.y, item);
    events();
  }
  let last = performance.now(), acc = 0, frame = 0;
  function loop(now) {
    acc = Math.min(100, acc + now - last); last = now;
    while (acc >= 1000 / 60) { acc -= 1000 / 60; if (playing) tick(); }
    if (!playing) HWRender.follow(me());
    HWRender.draw(s, me(), cursor());
    if (frame++ % 6 === 0) panel();
    requestAnimationFrame(loop);
  }
  setInterval(() => playing && save(), 5000);
  addEventListener("pagehide", () => playing && save());
  requestAnimationFrame(loop);
  window.HWDebug = { get s() { return s; }, tick, panel };   // 開発中の確認用
})();
