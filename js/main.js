// 操作・パネル・セーブをまとめて、毎フレーム進める
(function () {
  "use strict";
  const SIM = HWSim, { T, TILE, W, H, LAYERS, BIOMES, STAR_TOP, layerAt, biomeAt, get } = HWWorld, $ = (id) => document.getElementById(id);
  const NET = HWNet.on, SAVE = "hw.save.v4", HANDS = SIM.TUNE.hotbar;
  let ME = "me", s, playing = false, sel = 0, mouse = null, held = { l: false, r: false }, resetArm = 0;
  const keys = new Set();
  let jumpPressed = false;

  // 地図の見た所は画面だけの情報なので、世界のデータとは分けて持つ
  let seen = new Uint8Array(W * H), away = null, goal = -1, layer = -1, land = -1;
  let lands = {};   // 行ったことのある土地（大きい地図に名前が出る）
  const done = new Set();
  const packSeen = () => { let o = ""; for (let i = 0; i < seen.length; i += 4) o += (seen[i] | seen[i + 1] << 1 | seen[i + 2] << 2 | seen[i + 3] << 3).toString(16); return o; };
  const unpackSeen = (o) => { seen = new Uint8Array(W * H); [...o].forEach((c, i) => { const v = parseInt(c, 16) || 0; for (let k = 0; k < 4; k++) seen[i * 4 + k] = v >> k & 1; }); };
  function fresh() { done.clear(); s = SIM.create((Math.random() * 1e9) | 0); SIM.join(s, ME); seen = new Uint8Array(W * H); goal = -1; layer = -1; land = -1; lands = {}; HWRender.cam.ready = false; }

  if (NET) fresh();   // サーバーにつながるまでの背景
  else try {
    const box = JSON.parse(localStorage.getItem(SAVE));
    s = SIM.load(box.world); SIM.join(s, ME); unpackSeen(box.seen); lands = box.lands || {};
    away = SIM.offline(s, ME, (Date.now() - box.at) / 60000);
    $("start").textContent = "つづきから";
    if (away) {
      const e = document.createElement("p"); e.className = "offline";
      e.textContent = `留守の${away.minutes >= 60 ? Math.floor(away.minutes / 60) + "時間" : ""}${away.minutes % 60}分で、放置部屋が${away.kills}体たおした! 湧き石の箱へ受け取りに行こう`;
      $("start").before(e);
    }
  } catch (e) { fresh(); }
  // 持ち物の並べ替えなどは、みんなで遊ぶときもまず手もとで動かし（待たされない）、同じ操作をサーバーへ送る。
  // 作る・置く・強くするは、結果をサーバーが決める
  const act = (k, ...a) => {
    if (!NET) return { move: SIM.move, quick: SIM.quick, equip: SIM.equip, takeAll: SIM.takeAll, stash: SIM.stash, sort: SIM.sort, loot: SIM.loot, use: SIM.use, open: () => 0, craft: SIM.craft, upgrade: SIM.upgradeCore, place: SIM.place, enchant: SIM.enchant, transfer: SIM.transfer }[k](s, ME, ...a);
    if (!HWNet.live) return 0;
    HWNet.act(k, a);
    return ["move", "quick", "equip", "takeAll", "stash", "sort"].includes(k) ? SIM[k](s, ME, ...a) : 0;
  };
  const seenKey = () => "hw.seen." + s.world + "." + ME;
  const save = () => { if (NET) { try { if (HWNet.live) localStorage.setItem(seenKey(), Object.keys(lands).join("") + "/" + packSeen()); } catch (e) { /* 地図が残らないだけ */ } return; } try { localStorage.setItem(SAVE, JSON.stringify({ at: Date.now(), world: SIM.save(s), seen: packSeen(), lands })); } catch (e) { /* 保存できなくても遊べる */ } };
  const me = () => s.players[ME], lair = () => s.lairs[ME];

  // ---- 操作 ----
  const KEY = { KeyA: "left", ArrowLeft: "left", KeyD: "right", ArrowRight: "right", KeyS: "down", ArrowDown: "down", KeyW: "jump", ArrowUp: "jump", Space: "jump", KeyR: "warp" };
  addEventListener("keydown", (e) => {
    if (e.code === "Tab" && playing) { e.preventDefault(); if (!e.repeat) toggleBag(); return; }
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    if (!playing) return;
    if (KEY[e.code]) { if (KEY[e.code] === "jump" && !e.repeat) jumpPressed = true; keys.add(e.code); e.preventDefault(); }
    if (e.repeat) return;
    const n = e.code.startsWith("Digit") ? Number(e.code[5]) - 1 : -1;
    if (n >= 0 && n < HANDS) { if (!numberKey(n)) sel = n; }
    if (e.code === "Escape") { toggleBag(false); toggleMap(false); }
    if (e.code === "KeyR" && !me().down && !SIM.stats(me()).warp) toast(me().found.xhome ? "帰り道の羅針盤を、アクセサリーの枠に付けると帰れる" : "帰るには「帰り道の羅針盤」が必要。地下のダンジョンの宝箱に入っている", 3600);
    if (e.code === "KeyE") upgrade();
    if (e.code === "KeyM") toggleMap();
  });
  addEventListener("keyup", (e) => keys.delete(e.code));
  addEventListener("blur", () => { keys.clear(); held.l = held.r = false; });
  const cv = HWRender.canvas;
  // マウスは画面上の位置で覚え、カメラが動いたらマスを計算しなおす
  let spot = null;
  const inHand = () => me().slots[sel], item = () => (inHand() && SIM.ITEMS[inHand().k] ? inHand().k : "");   // 手に持っている、置ける物
  const point = (e) => { const r = cv.getBoundingClientRect(); spot = { x: (e.clientX - r.left) / r.width * HWRender.VW, y: (e.clientY - r.top) / r.height * HWRender.VH }; aim(); };
  const aim = () => { mouse = spot && { x: Math.floor((spot.x + HWRender.cam.x) / TILE), y: Math.floor((spot.y + HWRender.cam.y) / TILE) }; };
  cv.addEventListener("pointermove", point);
  cv.addEventListener("pointerleave", () => { spot = mouse = null; });
  cv.addEventListener("pointerdown", (e) => { point(e); if (e.button === 0) held.l = true; if (e.button === 2) { const t = get(s.tiles, mouse.x, mouse.y), h = inHand();
      if (t === T.TREASURE) { if (SIM.lootWait(s, me(), mouse.x, mouse.y) >= 0) toast(lootLine(mouse.x, mouse.y)); else if (!SIM.inReach(me(), mouse.x, mouse.y)) toast("もう少し近づくと、あけられる"); else if (act("loot", mouse.x, mouse.y)) events(); }
      else if (isBox(t) && SIM.inReach(me(), mouse.x, mouse.y)) openBox(mouse.y * W + mouse.x);
      else if (h && SIM.CALLS[h.k] && !me().down && SIM.callProblem(s, ME, h.k)) toast(SIM.callProblem(s, ME, h.k));
      else if (h && SIM.USE[h.k]) { if (act("use", "s" + sel)) events(); else if (h.k === "potion" && me().hp >= SIM.stats(me()).hp) toast("体力はもう満タン"); }
      else if (t === T.ETABLE && SIM.inReach(me(), mouse.x, mouse.y)) { tab = "ench"; ench = ENCH0(); toggleBag(true); }
      else if ((t === T.BENCH || (t === T.CORE && SIM.chestNear(s, ME))) && SIM.inReach(me(), mouse.x, mouse.y)) toggleBag(true);
      else if (h && SIM.GEAR[h.k]) { if (act("equip", "s" + sel)) { events(); toast(`${SIM.nameOf(h.k)}を身につけた`); } else if (SIM.GEAR[h.k].slot === "acc") toast(SAME); }   // 手持ちの装備は右クリックで着替え
      else { held.r = true; putDown(); }   // 素早いクリックでも置けるよう、押した瞬間に1つ置く
    } });
  addEventListener("pointerup", (e) => { if (e.button === 0) held.l = false; if (e.button === 2) held.r = false; });
  addEventListener("contextmenu", (e) => e.preventDefault());
  cv.addEventListener("wheel", (e) => { sel = (sel + (e.deltaY > 0 ? 1 : HANDS - 1)) % HANDS; e.preventDefault(); }, { passive: false });

  // step の外で起きたことは、その場で演出に回す（次の step で消えるため）
  let boxAt = null;   // 開いているチェスト（マスの番号）
  const SAME = "同じアクセサリーは、2つ付けられない";
  const isBox = (t) => t === T.CHEST || t === T.ICHEST;
  const openBox = (i) => { boxAt = i; act("open", i); toggleBag(true); };
  const closeBox = () => { if (boxAt === null) return; boxAt = null; act("open", null); };
  const toggleBag = (on) => { $("window").hidden = on === undefined ? !$("window").hidden : !on; if ($("window").hidden) closeBox(); hold = null; drawGhost(); bagKey = ""; bagPanel(); };
  const toggleMap = (on) => { const el = $("mapWindow"); el.hidden = on === undefined ? !el.hidden : !on; if (!el.hidden) HWRender.bigmap($("bigmap"), s, me()); };
  const upgrade = () => { if (act("upgrade")) events(); };
  let putAt = "", putTime = 0;
  function putDown() {   // 手に持った物を置く。サーバーの返事を待つ間に、同じマスへ何度も頼まない
    if (!mouse || !item()) return;
    if (NET) { const at = mouse.x + "," + mouse.y; if (SIM.canPlace(s, ME, mouse.x, mouse.y, item()) || (at === putAt && s.time - putTime < 20)) return; putAt = at; putTime = s.time; }
    if (act("place", mouse.x, mouse.y, item(), sel)) events();
  }
  const sound = () => { HWSound.toggle(); $("sound").textContent = "音 " + (HWSound.on ? "あり" : "なし"); };
  $("sound").textContent = "音 " + (HWSound.on ? "あり" : "なし");
  // 押したあとボタンに焦点が残ると、スペースのジャンプで再び押してしまうので外す
  const click = (id, fn) => $(id).addEventListener("click", () => { fn(); $(id).blur(); });
  const begin = () => { $("title").hidden = true; playing = true; };
  // ---- みんなで遊ぶ：参加・切断 ----
  const WHY = { pass: "合言葉がちがう。もう一度たしかめてね。", name: "名前は1〜10文字で入れてね。", taken: "その名前の人が、いま遊んでいる。別の名前にしてね。", full: "満員で入れない。", elsewhere: "同じキャラで、別の画面から入りなおした。こちらは終わり。" };
  const connecting = (on) => { $("start").disabled = on; $("start").textContent = on ? "つないでいる…" : "参加する"; };
  function connect() {
    if (!$("join").reportValidity()) return;
    const name = $("name").value.trim(), pass = $("pass").value.trim();
    $("joinNote").textContent = ""; connecting(true);
    HWNet.join(name, pass, {
      welcome(world, id) {
        const again = s.world === world.world && ME === id;   // 切れてつなぎなおした
        s = world; ME = id; hold = null;
        if (!again) { done.clear(); goal = -1; layer = -1; land = -1; lands = {}; seen = new Uint8Array(W * H); try { const [a, b] = (localStorage.getItem(seenKey()) || "/").split("/"); lands = Object.fromEntries([...a].map((q) => [q, 1])); unpackSeen(b || ""); localStorage.setItem("hw.who", JSON.stringify([name, pass])); } catch (e) { /* 次も入力してもらう */ } }
        document.activeElement.blur(); connecting(false); begin(); bagKey = "";
        if (again) toast("つながった!");
      },
      lost() { playing = false; $("title").hidden = false; $("joinNote").textContent = "サーバーにつながらない。つながるまで自動で試しているよ…"; connecting(true); toggleBag(false); },
      refused(why) {
        if (why === "update" && sessionStorage.getItem("hw.reload") !== document.body.dataset.online) { sessionStorage.setItem("hw.reload", document.body.dataset.online); return location.reload(); }
        playing = false; $("title").hidden = false; connecting(false); $("joinNote").textContent = WHY[why] || "入れなかった。ページを開きなおしてみてね。";
      },
    });
  }
  if (NET) {
    $("join").hidden = false; $("people").hidden = false; $("reset").hidden = true; connecting(false);
    try { [$("name").value, $("pass").value] = JSON.parse(localStorage.getItem("hw.who")) || ["", ""]; } catch (e) { /* 初めて */ }
    $("join").addEventListener("submit", (e) => { e.preventDefault(); $("start").click(); });
    for (const id of ["name", "pass"]) $(id).addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.isComposing) $("start").click(); });
  }
  click("start", () => { HWSound.unlock(); if (NET) connect(); else begin(); });
  click("upgrade", upgrade);
  click("bagOpen", () => playing && toggleBag());
  click("bagClose", () => toggleBag(false));
  click("takeAll", () => { if (!act("takeAll", boxAt)) toast("持ち物がいっぱい"); redo(); });
  click("stash", () => { if (!act("stash", boxAt)) toast("箱と同じ種類の物を持っていない"); redo(); });
  const tidy = (box) => { hold = null; act("sort", box); redo(); };
  click("sortBag", () => tidy(null));
  click("sortBox", () => tidy(boxAt === null ? "c" : boxAt));
  click("sound", sound);
  $("map").addEventListener("click", () => playing && toggleMap());
  $("mapWindow").addEventListener("click", () => toggleMap(false));
  click("reset", () => {   // 2回押しで実行（まちがい防止）
    if (Date.now() - resetArm > 3000) { resetArm = Date.now(); $("reset").textContent = "本当に消す?"; setTimeout(() => { $("reset").textContent = "さいしょから"; }, 3000); return; }
    resetArm = 0; $("reset").textContent = "さいしょから"; fresh(); sel = 0; save(); toggleBag(false);
  });

  // ---- パネル ----
  function toast(str, ms = 2600) { $("toast").textContent = str; $("toast").classList.add("show"); clearTimeout(toast.t); toast.t = setTimeout(() => $("toast").classList.remove("show"), ms); }
  const set = (el, str) => { if (el.textContent !== str) el.textContent = str; };
  const bar = (sel, v, str) => { const el = document.querySelector(sel); el.firstElementChild.style.transform = `scaleX(${Math.max(0, Math.min(1, v))})`; set(el.lastElementChild, str); };
  // ---- アイテムの枠と、マウスを乗せたときの説明 ----
  // 作業台の近くでは、まわりのチェストの中身も作るのに使える（数に足して見せる）
  const stock = () => (SIM.nearBench(s, me()) ? SIM.benchStock(s, ME) : null);
  const haveAll = (k, st) => SIM.have(me(), k) + ((st && st.count[k]) || 0);
  const costSpan = (k, n, st) => `<span class="${haveAll(k, st) >= n ? "enough" : "short"}"><img src="${HWItems.url(k)}" alt="">${SIM.nameOf(k)} ${haveAll(k, st)}/${n}</span>`;
  // エンチャントの名前の一覧（レアは金色）
  const enchHtml = (e) => (e && e.length ? `<div class="enchs">${e.map((k) => `<span class="${SIM.ENCH[k].rare ? "rare" : ""}">${SIM.ENCH[k].name}</span>`).join("")}</div>` : "");
  // 中身のある枠・空の枠。ref は枠の呼び名（s0 など）で、ドラッグの行き先と説明の両方に使う
  function slotCell(ref, cls) {
    const b = document.createElement("button");
    b.dataset.ref = ref; b.dataset.tip = "ref:" + ref;
    b.append(document.createElement("img"), document.createElement("b"));
    fillCell(b, cls);
    return b;
  }
  function fillCell(b, cls) {
    const ref = b.dataset.ref, c = SIM.at(s, ME, ref), lift = hold && hold.ref === ref, img = b.firstChild, n = c ? c.n - (lift ? hold.n : 0) : 0;
    b.className = "cell " + (cls || "") + (c ? "" : " empty") + (lift && !n ? " lift" : "") + (c && c.e ? (c.e.some((k) => SIM.ENCH[k].rare) ? " ench rare" : " ench") : "");
    img.hidden = !c;
    if (c) { const src = HWItems.url(c.k); if (img.src !== src) img.src = src; img.alt = SIM.nameOf(c.k); }
    set(b.children[1], c && SIM.maxStack(c.k) > 1 ? String(n || c.n) : "");
  }
  let hold = null;
  const slots = Array.from({ length: HANDS }, (_, i) => {
    const b = slotCell("s" + i), n = document.createElement("i");
    n.textContent = i + 1; b.append(n); $("hotbar").append(b); return b;
  });

  // ---- つまむ・置く（マインクラフトと同じ操作）----
  // 左: ぜんぶつまむ／置く　右: 半分つまむ／1こ置く・装備は着替え　Shift+左: まとめて送る　画面の外: 捨てる
  // つまんでいる間も、物は元の枠に入ったまま。置いた瞬間に1回で移すので、途中で閉じても無くならない
  const under = (e) => { const el = document.elementFromPoint(e.clientX, e.clientY); return { cell: el && el.closest("[data-ref]"), panel: el && el.closest("#window, footer, aside") }; };
  function put(to, n) {
    const c = SIM.at(s, ME, hold.ref);
    if (!c || c.k !== hold.k) { hold = null; return; }   // つまんでいる間に使い切った
    n = Math.min(n, hold.n, c.n);
    if (act("move", hold.ref, to, n) === n && n < hold.n) hold.n -= n; else hold = null;
  }
  function drawGhost() {
    const el = $("ghost"); el.hidden = !hold || !point2;
    if (el.hidden) return;
    const src = HWItems.url(hold.k); if (el.firstChild.src !== src) el.firstChild.src = src;
    set(el.lastChild, hold.n > 1 ? String(hold.n) : ""); el.style.left = point2.x + "px"; el.style.top = point2.y + "px";
  }
  const redo = () => { events(); bagKey = ""; bagPanel(); showTip(); drawGhost(); };
  addEventListener("pointerdown", (e) => {
    if (!playing || (e.button !== 0 && e.button !== 2)) return;
    const { cell, panel } = under(e), right = e.button === 2;
    if ($("window").hidden) { if (cell && !right) sel = Number(cell.dataset.ref.slice(1)); return; }
    if (hold) {
      if (cell) { if (cell.dataset.ref === hold.ref && !right) hold = null; else if (cell.dataset.ref !== hold.ref) put(cell.dataset.ref, right ? 1 : hold.n); }
      else if (!panel) put("out", right ? 1 : hold.n);
      else hold = null;
      e.stopPropagation(); e.preventDefault(); redo();
      return;
    }
    const c = cell && SIM.at(s, ME, cell.dataset.ref);
    if (!c) return;
    const ref = cell.dataset.ref;
    if (e.shiftKey) { if (ref.startsWith("w-acc")) unwear(ref); else if (!act("quick", ref, boxAt) && !ref.startsWith("w")) toast("入る場所がない"); }
    else if (right && SIM.GEAR[c.k]) { if (ref.startsWith("w")) { if (SIM.GEAR[c.k].slot === "acc") unwear(ref); } else if (!act("equip", ref) && SIM.GEAR[c.k].slot === "acc") toast(SAME); }
    else hold = { ref, k: c.k, n: right ? Math.ceil(c.n / 2) : c.n, drag: true };
    e.stopPropagation(); e.preventDefault(); redo();
  }, true);
  addEventListener("pointerup", (e) => {
    if (!hold || !hold.drag) return;
    const { cell, panel } = under(e);
    hold.drag = false;
    if (cell && cell.dataset.ref === hold.ref) return;   // 動かさずに離した：つまんだまま。次のクリックで置く
    if (cell) put(cell.dataset.ref, hold.n); else if (!panel) put("out", hold.n); else hold = null;
    hold = null; redo();
  }, true);
  // アクセサリーをはずして、持ち物の空いている枠へ
  function unwear(ref) { const i = me().slots.findIndex((c, k) => !c && k >= HANDS); if (i < 0 || !act("move", ref, "s" + i, 1)) toast("入る場所がない"); }
  // 枠にマウスを乗せて数字キー：その番号の手持ちへ
  function numberKey(n) {
    const el = !$("window").hidden && point2 && document.elementFromPoint(point2.x, point2.y), c = el && el.closest("[data-ref]"), it = c && SIM.at(s, ME, c.dataset.ref);
    if (!it || hold) return false;
    act("move", c.dataset.ref, "s" + n, it.n); redo();
    return true;
  }

  // 作る物の枠
  function makeCell(key, opt) {
    const b = document.createElement("button"), img = document.createElement("img");
    b.className = "cell " + opt.cls; b.dataset.tip = "make:" + key;
    img.src = HWItems.url(key, opt.shadow); img.alt = opt.shadow ? "???" : SIM.nameOf(key);
    b.append(img);
    if (opt.mark) { const m = document.createElement("em"); m.textContent = "✓"; b.append(m); }
    b.onclick = (e) => {
      const g = SIM.GEAR[key], st = stock(), risky = g && g.fuse && SIM.canPay(me(), SIM.recipe(key).cost, st) && SIM.gearUses(me(), SIM.recipe(key).cost, st).filter((u) => u.e.length);
      if (risky && risky.length && sure !== "make:" + key) { sure = "make:" + key; toast(`エンチャント付きの${risky.map((u) => SIM.nameOf(u.k)).join("・")}がなくなる。もう一度クリックで作る`, 4000); b.blur(); return; }
      sure = "";
      for (let i = e.shiftKey && SIM.MAKE[key] ? 5 : 1; i > 0; i--) act("craft", key); b.blur(); redo();
    };
    return b;
  }
  // あけた宝箱の残り時間（宝箱は人ごと。時間がたっても、近くにいる間は戻らない）
  const lootLine = (x, y) => { const f = SIM.lootWait(s, me(), x, y); return f > 0 ? `あけた宝箱。あと${Math.ceil(f / 3600)}分で戻る` : "あけた宝箱。少し離れると戻る"; };
  let sure = "";   // 取り返しのつかない操作の「もう一度押すと確定」。何を押したかを覚える
  // 合成で、どの装備がなくなるか
  const usesHtml = (key) => {
    const r = SIM.recipe(key), list = SIM.gearUses(me(), r.cost, stock());
    if (!list.length) return "";
    return `<div class="do">なくなる装備${list.map((u) => `<br>・${SIM.nameOf(u.k)}${u.ref[0] === "w" ? "（身につけている物）" : u.ref[0] === "b" ? "（チェストの中）" : ""}${u.e.length ? `<span class="down">（${u.e.map((k) => SIM.ENCH[k].name).join("・")} 付き）</span>` : ""}`).join("")}</div>`;
  };
  const SPEC = {
    weapon: [["強さ", "atk"], ["速さ", "interval", (v) => (60 / v).toFixed(1) + "回/秒", true], ["範囲", "range"], ["いちどに当たる数", "targets"]],
    pick: [["掘る速さ", "dig", (v) => v + "倍"]], armor: [["体力", "hp"]],
    boots: [["走る速さ", "run", (v) => v + "倍"], ["ジャンプ力", "jump", (v) => v + "倍"], ["空中ジャンプ", "airJumps", (v) => v + "回"]], charm: [], acc: [],
  };
  // 装備の性能。いま着ている物と比べて、上がるなら▲、下がるなら▼
  function specHtml(key) {
    const d = SIM.GEAR[key], now = SIM.GEAR[me().gear[d.slot]] || d;
    return SPEC[d.slot].map(([label, k, f, low]) => {
      const diff = (d[k] - now[k]) * (low ? -1 : 1), show = f || String;
      return `${label} ${show(d[k])}${diff ? ` <span class="${diff > 0 ? "up" : "down"}">${diff > 0 ? "▲" : "▼"} いま ${show(now[k])}</span>` : ""}`;
    }).join("<br>");
  }
  function tipHtml(key) {
    const p = me(), g = SIM.GEAR[key], m = SIM.MATERIALS[key], r = SIM.recipe(key), head = (name, right, tier) => `<span class="kind">${right}</span><span class="t${tier || 0}">${name}</span><br>`;
    const st = stock(), act = !SIM.canPay(p, r.cost, st) ? "素材が足りない" : !r.hand && !SIM.nearBench(s, p) ? "作業台の近くで作れる" : g ? "クリックで作る" : `クリックで${r.n || 1}こ作る（Shift で5回）`;
    if (!SIM.known(p, key)) return head("???", g ? SIM.slotName(g) : "道具") + (r.late ? "まだ作り方が分からない。もっと深くに手がかりがあるらしい。" : g && g.fuse ? "材料の装備をそろえると、作り方が分かる。" : g ? "新しい素材を見つけると、作り方が分かる。" : "この時代のボスを呼び出す物らしい。新しい土地の敵の素材に手がかりがある。");
    return head(g ? g.name : m.name, g ? SIM.slotName(g) : `持っている数 ${SIM.count(p, key)}`, g && g.tier) + (g ? (g.desc ? g.desc + "<br>" : "") + specHtml(key) : m.desc)
      + `<div class="do">必要な素材${g && g.fuse ? "（材料の装備と、付いていたエンチャントはなくなる。エンチャントのない物から先に使う）" : ""}<div class="cost">${Object.entries(r.cost).map(([k, n]) => costSpan(k, n, st)).join("")}</div></div>${g && g.fuse ? usesHtml(key) : ""}<div class="do">${act}</div>`;
  }
  function refTip(ref) {
    const c = SIM.at(s, ME, ref);
    if (!c) return ref.startsWith("w-acc") ? `<span class="kind">空き</span>アクセサリー枠<br>地下の光る宝箱から出るアクセサリーを、4つまで付けられる。` : "";
    const g = SIM.GEAR[c.k], open = !$("window").hidden, worn = ref.startsWith("w"), head = `<span class="kind">${g ? SIM.slotName(g) : c.n + "こ"}</span><span class="t${g ? g.tier : 0}">${SIM.nameOf(c.k)}</span><br>`;
    const how = worn ? (g.slot === "acc" ? "付けている。右クリックではずす" : "身につけている。別の装備と入れ替えられる") : ref.startsWith("c") ? "Shift+クリックで持ち物へ" : g ? "右クリックで身につける" : SIM.USE[c.k] && !open ? "右クリックで使う" : ref.startsWith("b") ? "Shift+クリックで持ち物へ" : open ? "ドラッグで移動・Shift+クリックで" + (boxAt !== null ? "チェストへ" : Number(ref.slice(1)) < HANDS ? "持ち物へ" : "手持ちへ") : SIM.ITEMS[c.k] ? "右クリックで置く" : "素材（置けない）";
    return head + (g ? (g.desc ? g.desc + "<br>" : "") + specHtml(c.k) + enchHtml(c.e) : SIM.MATERIALS[c.k].desc) + `<div class="do">${how}</div>`;
  }
  let point2 = null;
  function showTip() {   // パネルを作りなおしても説明が消えないよう、毎回マウスの下を調べる
    const el = point2 && document.elementFromPoint(point2.x, point2.y), c = el && el.closest("[data-tip]"), tip = $("tip");
    tip.hidden = !c || !playing || !!hold;
    if (tip.hidden) return;
    const [kind, key] = c.dataset.tip.split(":"), html = kind === "ref" ? refTip(key) : tipHtml(key);
    if (!html) { tip.hidden = true; return; }
    if (showTip.html !== html) { showTip.html = html; tip.innerHTML = html; }
    const w = tip.offsetWidth, h = tip.offsetHeight;
    const r = c.getBoundingClientRect(), below = r.bottom + 8 + h < innerHeight;   // 枠の下か上に出す（横に出すと、見比べたい隣の絵が隠れる）
    tip.style.left = Math.max(4, Math.min(innerWidth - w - 4, r.left)) + "px";
    tip.style.top = Math.max(4, below ? r.bottom + 8 : r.top - h - 8) + "px";
  }
  addEventListener("pointermove", (e) => { point2 = { x: e.clientX, y: e.clientY }; showTip(); drawGhost(); });
  // ---- 持ち物と、作る画面（TAB）----
  let bagKey = "", tab = "tool";
  const TABS = [["tool", "道具", "冒険と放置部屋の道具"], ["gear", "装備", ""], ["fuse", "合成", "装備と装備を合わせる"], ["ench", "エンチャント", ""], ["boss", "ボス", "ボスの呼び出し（決まった土地で、手に持って右クリック）"], ["build", "建築", "建物のブロック・かべ・ドア"], ["home", "家具", "チェスト・ベッド・かざり"]];
  function bagPanel() {
    const p = me(), near = SIM.nearBench(s, p), pool = near ? SIM.benchStock(s, ME) : null, can = (k) => SIM.canCraft(p, k, pool) && (SIM.recipe(k).hand || near), gearKeys = Object.keys(SIM.GEAR), has = (k) => p.gear[SIM.GEAR[k].slot] === k || SIM.count(p, k) > 0;
    const better = (k) => SIM.GEAR[k].slot !== "acc" && !SIM.GEAR[k].fuse && SIM.GEAR[k].tier > SIM.GEAR[p.gear[SIM.GEAR[k].slot]].tier;
    $("bagOpen").classList.toggle("ready", gearKeys.some((k) => SIM.canCraft(p, k, pool) && better(k)) || (!p.did["make:bench"] && SIM.canCraft(p, "bench")));
    if ($("window").hidden) return;
    if (boxAt !== null && (!isBox(s.tiles[boxAt]) || !SIM.inReach(p, boxAt % W, Math.floor(boxAt / W)))) closeBox();   // 離れたら閉じる
    const mine = boxAt === null, box = mine ? SIM.chestNear(s, ME) : SIM.boxNear(s, ME, boxAt), table = SIM.nearTable(s, p), key = JSON.stringify([p.gear, p.ench, p.xp, p.slots, p.found, p.unlocked, near, table, box, boxAt, tab, hold, ench, sure, pool && pool.count]);
    if (key === bagKey) return;   // 変わったときだけ描きなおす
    bagKey = key;
    const f = $("face").getContext("2d"); f.imageSmoothingEnabled = false; f.clearRect(0, 0, 64, 64); f.drawImage(HWSprites.get("idle", { suit: SIM.GEAR[p.gear.armor].tier }), 0, -2, 64, 64);
    const st = SIM.stats(p); $("stats").innerHTML = `強さ ${st.atk}　体力 ${st.hp}<br>掘る ${st.dig}倍<br>EXP ${p.xp || 0}`;
    // 枠は使い回して中身だけ変える（ドラッグ中に枠が消えないように）
    const fill = (el, refs, cls) => { if (el.children.length !== refs.length) el.replaceChildren(...refs.map((q) => slotCell(q, cls))); else [...el.children].forEach((b) => fillCell(b, cls)); };
    const names = (c, from, n) => Array.from({ length: n }, (_, i) => c + (from + i));
    fill($("worn"), Object.keys(SIM.SLOTS).map((k) => "w-" + k), "worn");
    fill($("acc"), SIM.ACC.map((k) => "w-" + k), "worn acc");
    fill($("bag"), names("s", HANDS, SIM.TUNE.bag)); fill($("hand"), names("s", 0, HANDS));
    $("chestBox").hidden = !box; if (box) { if (bagPanel.box !== boxAt) { bagPanel.box = boxAt; $("chest").replaceChildren(); } fill($("chest"), names(mine ? "c" : `b${boxAt}-`, 0, box.length)); }
    set($("boxName"), mine ? "湧き石の箱" : s.tiles[boxAt] === T.ICHEST ? "鉄のチェスト" : "木のチェスト"); $("stash").hidden = mine; $("chestBox").className = mine ? "" : "wood";
    set($("makeTitle"), tab === "ench" ? (table ? "エンチャント台" : "エンチャント（エンチャント台の近くで使える）") : near ? (pool && pool.chests.length ? `作業台で作る（まわり${SIM.TUNE.benchChests}マスのチェスト${pool.chests.length}つの中身も使う）` : "作業台で作る") : "手で作る（点線の物は、作業台の近くで作れる）");
    const make = JSON.stringify([tab, near, table, p.found, p.unlocked, gearKeys.map(has), [...Object.keys(SIM.MAKE), ...gearKeys].map(can), tab === "ench" && [p.slots, p.gear, p.ench, p.xp, ench, sure]]);
    if (make === bagPanel.make) return;
    bagPanel.make = make;
    $("make").replaceChildren();
    const kinds = (g) => Object.keys(SIM.MAKE).filter((k) => (SIM.MAKE[k].group || "tool") === g);
    const wear = gearKeys.some((k) => can(k) && better(k)), fuse = gearKeys.some((k) => SIM.GEAR[k].fuse && can(k) && !has(k));
    $("tabs").replaceChildren(...TABS.map(([id, name]) => { const b = document.createElement("button"); b.textContent = name; b.className = (id === tab ? "on" : "") + ((id === "gear" && wear) || (id === "fuse" && fuse) ? " ready" : ""); b.setAttribute("aria-pressed", id === tab); b.onclick = () => { tab = id; bagKey = ""; bagPanel(); }; return b; }));
    if (tab === "ench") { enchPanel(p, table); return; }
    const groups = tab === "gear" ? Object.keys(SIM.SLOTS).map((q) => [SIM.SLOTS[q], gearKeys.filter((k) => SIM.GEAR[k].slot === q && SIM.GEAR[k].cost && !SIM.GEAR[k].fuse)])
      : tab === "fuse" ? [[TABS.find((q) => q[0] === tab)[2], gearKeys.filter((k) => SIM.GEAR[k].fuse)]] : [[TABS.find((q) => q[0] === tab)[2], kinds(tab)]];
    for (const [name, list] of groups) {
      const group = document.createElement("div"), h = document.createElement("h3"), grid = document.createElement("div");
      h.textContent = name; grid.className = "grid";
      for (const k of list) { const ok = SIM.known(p, k); grid.append(makeCell(k, { shadow: !ok, mark: SIM.GEAR[k] && has(k), cls: !ok ? "shadow" : can(k) ? "can" : "dim" + (near || SIM.recipe(k).hand ? "" : " far") })); }
      group.append(h, grid); $("make").append(group);
    }
  }
  // ---- エンチャント台 ----
  // エンチャント台。はじめにモードをえらぶ（random ランダム／move 付け替え）。
  // ench.ref はエンチャント先の枠、ench.from はエンチャント元の枠（3つまで）、ench.picks は付け替えたあとの一覧（[枠, エンチャント]）、
  // ench.sig は選んだときの中身（変わったら選びなおす）、ench.slot は次に装備を入れる所（"to" か "from"）
  const ENCH0 = () => ({ mode: null, ref: null, from: [], picks: [], sig: "", slot: "to" });
  let ench = ENCH0();
  const GEAR_REFS = () => [...Object.keys(SIM.SLOTS), ...SIM.ACC].map((k) => "w-" + k).concat(me().slots.map((_, i) => "s" + i));
  const gearIn = (ref) => { const c = SIM.at(s, ME, ref); return c && SIM.GEAR[c.k] ? c : null; };
  function enchPanel(p, table) {
    const box = $("make"), el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
    const icon = (ref, c, cls, onclick) => { const b = el("button", "cell " + (cls || "") + (c ? (c.e ? (c.e.some((k) => SIM.ENCH[k].rare) ? " ench rare" : " ench") : "") : " empty")); if (c) { const img = el("img"); img.src = HWItems.url(c.k); img.alt = SIM.nameOf(c.k); b.append(img); b.dataset.tip = "ref:" + ref; } b.onclick = () => { onclick(); b.blur(); redo(); }; return b; };
    const names = (e) => { const d = el("div", "enchs"); for (const k of e || []) d.append(el("span", SIM.ENCH[k].rare ? "rare" : "", SIM.ENCH[k].name)); if (!(e || []).length) d.append(el("span", "none", "なし")); return d; };
    box.replaceChildren();
    // モードをえらぶ
    const modes = el("div", "enchBox enchModes");
    modes.append(el("h3", "", `モードをえらぶ　EXP ${p.xp || 0}`));
    for (const [id, name, what] of [["random", "ランダムエンチャント", "1つの装備のエンチャントを、全部ランダムに入れかえる"], ["move", "付け替えエンチャント", "ほかの装備のエンチャントをえらんで付ける。エンチャント元の装備はなくなる"]]) {
      const b = el("button", "mode" + (ench.mode === id ? " on" : "")); b.append(el("b", "", name), el("span", "note", what)); b.setAttribute("aria-pressed", ench.mode === id);
      b.onclick = () => { ench = { ...ENCH0(), mode: id }; sure = ""; b.blur(); redo(); };
      modes.append(b);
    }
    box.append(modes);
    if (!ench.mode) return;
    // 選んだ装備がなくなった・中身が変わったら、選びなおす
    const t = ench.ref && gearIn(ench.ref), sig = JSON.stringify(t);
    if (!t) ench.ref = null;
    ench.from = ench.from.filter((r) => r !== ench.ref && gearIn(r) && t && (gearIn(r).e || []).some((k) => SIM.ENCH[k].on.includes(SIM.enchSlot(t.k))));
    if (sig !== ench.sig) { ench.picks = t ? (t.e || []).map((k) => [ench.ref, k]) : []; ench.sig = sig; }   // エンチャント先が変わったら、いまのエンチャントから始める
    ench.picks = ench.picks.filter(([r, k]) => (r === ench.ref || ench.from.includes(r)) && gearIn(r) && (gearIn(r).e || []).includes(k));
    const pickList = el("div", "enchBox");
    if (ench.mode === "random") {
      pickList.append(el("h3", "", "エンチャントする装備をえらぶ"));
      const grid = el("div", "grid");
      for (const ref of GEAR_REFS()) { const c = gearIn(ref); if (c) grid.append(icon(ref, c, ref === ench.ref ? "on" : "", () => { ench.ref = ref; ench.sig = ""; sure = ""; })); }
      pickList.append(grid); box.append(pickList);
      if (!t) return;
      const mine = el("div", "enchBox"), cost = SIM.rerollCost(t.k), rare = (t.e || []).some((k) => SIM.ENCH[k].rare), key = "reroll:" + ench.ref;
      mine.append(el("h3", "", `${SIM.nameOf(t.k)} のエンチャント`), names(t.e));
      const rb = el("button", "wide" + (sure === key ? " sure" : ""), sure === key ? `もう一度押すと入れかえる（${cost} EXP）` : `ランダムエンチャント（${cost} EXP）`); rb.disabled = !table || (p.xp || 0) < cost;
      rb.onclick = () => { if (rare && sure !== key) { sure = key; rb.blur(); redo(); return; } sure = ""; if (act("enchant", ench.ref)) events(); ench.sig = ""; rb.blur(); redo(); };
      mine.append(rb, el("p", "note", rare ? "いまのエンチャントは全部入れかわる。レアのエンチャントも消えるので、2回押して決める。" : "いまのエンチャントは全部入れかわる。"));
      box.append(mine);
      return;
    }
    // 付け替え：エンチャント先とエンチャント元の枠
    const slots = el("div", "enchBox enchSlots"), to = el("div", "enchSide" + (ench.slot === "to" ? " on" : "")), from = el("div", "enchSide" + (ench.slot === "from" ? " on" : ""));
    to.append(el("h3", "", "エンチャント先"), icon(ench.ref, t, "", () => { ench.slot = "to"; }));
    if (t) { const x = el("button", "small", "はずす"); x.onclick = () => { ench = { ...ENCH0(), mode: "move" }; sure = ""; x.blur(); redo(); }; to.append(x); }
    from.append(el("h3", "", `エンチャント元（${SIM.TUNE.ench.max}つまで）`));
    const row = el("div", "grid");
    for (let i = 0; i < SIM.TUNE.ench.max; i++) {
      const r = ench.from[i], c = r && gearIn(r), used = c && ench.picks.some((q) => q[0] === r);
      const cell = el("div", "fromCell"); cell.append(icon(r, c, "", () => { if (r) ench.from = ench.from.filter((q) => q !== r); ench.slot = "from"; sure = ""; }));
      if (c) cell.append(el("span", used ? "gone" : "note", used ? "なくなる" : "使わない"));
      row.append(cell);
    }
    from.append(row);
    slots.append(to, from); box.append(slots);
    // 枠に入れる装備をえらぶ
    const want = ench.slot === "from" && t ? "from" : "to", grid = el("div", "grid");
    pickList.append(el("h3", "", want === "to" ? "エンチャント先にする装備をえらぶ" : "エンチャント元にする装備をえらぶ（身につけている物は使えない）"));
    for (const ref of GEAR_REFS()) {
      const c = gearIn(ref); if (!c || ref === ench.ref || ench.from.includes(ref)) continue;
      if (want === "from" && (ref[0] === "w" || !(c.e || []).some((k) => SIM.ENCH[k].on.includes(SIM.enchSlot(t.k))))) continue;
      grid.append(icon(ref, c, "", () => {
        if (want === "to") { ench = { ...ENCH0(), mode: "move", ref, slot: "from" }; }
        else if (ench.from.length >= SIM.TUNE.ench.max) toast(`エンチャント元は${SIM.TUNE.ench.max}つまで`);
        else ench.from.push(ref);
        sure = "";
      }));
    }
    if (!grid.children.length) pickList.append(el("p", "note", want === "to" ? "装備を持っていない。" : "この装備に付けられるエンチャントの付いた装備が、持ち物にない。ダンジョンの宝箱から見つけよう。"));
    pickList.append(grid); box.append(pickList);
    if (!t) return;
    // 付けたあとのエンチャントをえらぶ
    const slot = SIM.enchSlot(t.k), list = el("div", "enchBox"), on = (r, k) => ench.picks.some((q) => q[0] === r && q[1] === k);
    list.append(el("h3", "", `付けるエンチャントをえらぶ（${SIM.TUNE.ench.max}つまで）`));
    const toggle = (r, k) => {
      if (on(r, k)) ench.picks = ench.picks.filter((q) => !(q[0] === r && q[1] === k));
      else { const fam = SIM.ENCH[k].fam, rest = ench.picks.filter((q) => SIM.ENCH[q[1]].fam !== fam); if (rest.length >= SIM.TUNE.ench.max) { toast(`エンチャントは${SIM.TUNE.ench.max}つまで`); return; } ench.picks = [...rest, [r, k]]; }
      sure = ""; redo();
    };
    for (const ref of [ench.ref, ...ench.from]) {
      const c = gearIn(ref), ks = (c.e || []).filter((k) => SIM.ENCH[k].on.includes(slot)), line = el("div", "enchRow"), img = el("img");
      img.src = HWItems.url(c.k); img.alt = ""; img.dataset.tip = "ref:" + ref;
      line.append(img, el("span", "who", ref === ench.ref ? "いまの" : SIM.nameOf(c.k)));
      for (const k of ks) { const b = el("button", (on(ref, k) ? "pick" : "") + (SIM.ENCH[k].rare ? " rare" : ""), SIM.ENCH[k].name + (ref === ench.ref ? "" : ` ${SIM.ENCH[k].cost}`)); b.setAttribute("aria-pressed", on(ref, k)); b.onclick = () => { toggle(ref, k); b.blur(); }; line.append(b); }
      if (!ks.length) line.append(el("span", "none", "なし"));
      list.append(line);
    }
    const after = el("div", "enchAfter"); after.append(el("span", "who", "付けたあと"), names(ench.picks.map((q) => q[1]))); list.append(after);
    const cost = SIM.transferCost(s, ME, ench.ref, ench.picks), gone = ench.from.filter((r) => ench.picks.some((q) => q[0] === r)), key = "move:" + JSON.stringify(ench.picks);
    const tb = el("button", "wide" + (sure === key ? " sure" : ""), cost < 0 ? "付け替える" : sure === key ? `もう一度押すと付け替える（${cost} EXP）` : `付け替える（${cost} EXP）`); tb.disabled = !table || cost < 0 || (p.xp || 0) < cost;
    tb.onclick = () => { if (sure !== key) { sure = key; tb.blur(); redo(); return; } sure = ""; if (act("transfer", ench.ref, ench.picks)) { events(); ench = { ...ENCH0(), mode: "move", ref: ench.ref }; } tb.blur(); redo(); };
    list.append(tb, el("p", "note", gone.length ? `${gone.map((r) => SIM.nameOf(gearIn(r).k)).join("・")}は、なくなる。2回押して決める。` : "エンチャント元の装備から、付けたいエンチャントをえらぶ。"));
    box.append(list);
  }

  function advice() {
    const l = lair(), v = l.view, p = me();
    if (l.chest.every((c) => c && c.n >= SIM.chestMax(c.k))) return "箱がいっぱい! 受け取らないと、もうたまらない。";
    if (!v.floor) return "立てる床がない。湧き石のまわりを掘ろう。";
    if (!v.traps) return "トゲ玉を置くと、いない間も勝手に倒してくれる。";
    const r = SIM.income(s, ME);
    if (r.ready && v.perMin >= 15 && r.kills < v.perMin * 0.4 && !SIM.lairAt(s, SIM.tileX(p), SIM.tileY(p))) return "湧きに対して倒せていない。敵がたまる下の床や、通り道にトゲ玉を置こう。";
    if (v.dan < 2) return "足場で段を増やすと、湧きが一気に伸びる。段の間は3マスが得。";
    if (v.traps * 2 > v.floor) return "トゲ玉が多すぎるかも。置いたマスには湧かなくなる。";
    if (!v.moss.length) return "水ごけを置くと、しずくクラゲも湧く。";
    if (!v.stand.some((c) => SIM.ROCKY.has(get(s.tiles, c.x, c.y + 1)))) return "岩や石のブロックの床には、いわころも湧く（石が手に入る）。";
    return l.level < 3 ? "いい部屋! 湧き石を強くすると、もっと広く使える。" : "深い所に作りなおすと、敵が強くなって稼ぎも増える。";
  }
  const crafted = (tier) => Object.keys(SIM.GEAR).some((k) => SIM.GEAR[k].tier >= tier && me().did["make:" + k]);
  const need = (k, n) => `（${SIM.MATERIALS[k].name} ${Math.min(n, SIM.count(me(), k))}/${n}）`;
  const beat = (k) => (me().beat[k] || 0) > 0, tier = (k) => SIM.GEAR[me().gear[k]].tier;
  const GOALS = [
    [() => `敵を5体たおす（${Math.min(5, me().kills)}/5）`, () => me().kills >= 5],
    [() => "TABを開いて、手で作業台を作る" + need("soil", 10) + need("neba", 5), () => me().did["make:bench"] || crafted(1)],
    [() => "作業台を下の「手持ち」の枠へドラッグして、右クリックで地面に置く", () => me().did["place:bench"] || crafted(1)],
    [() => "地上の木を左クリック長押しでたおして、作業台でチェストを作って置く" + need("wood", 10), () => me().did["place:chest"] || me().did["place:ichest"]],
    [() => "洞窟でオレンジ色に光る銅を掘る" + need("copper", 6), () => me().found.copper && (SIM.count(me(), "copper") >= 6 || crafted(1))],
    [() => "作業台の近くで、銅のつるはしを作る" + need("copper", 6) + need("neba", 6), () => SIM.GEAR[me().gear.pick].tier >= 1],
    [() => "銅の武器を作る" + need("copper", 8), () => SIM.GEAR[me().gear.weapon].tier >= 1],
    [() => "地下のダンジョンに入口から入り、宝箱を右クリックであける（鉱石・装備・アクセサリーが出る）", () => me().did.loot],
    [() => "左へ歩いて「かわきの砂漠」に行き、敵から かたいトゲを集める" + need("toge", 30), () => SIM.count(me(), "toge") >= 30 || beat("nakamoto")],
    [() => "銅のつるはしで、灰色の鉄を掘る（地下の深いほう）" + need("iron", 16), () => SIM.count(me(), "iron") >= 16 || beat("nakamoto")],
    [() => "作業台の「ボス」で、野菜抜きの食券を作る" + need("copper", 20), () => me().did["make:ticket"] || beat("nakamoto")],
    [() => "【銅の時代のボス】砂漠の地上で食券を使い、蒙古タンメン中本野菜抜き を倒す（よろいも作っておこう）", () => beat("nakamoto")],
    [() => `「しめった洞窟」（深さ${LAYERS[1].top - s.home.y}m）で、黄色く光る ひかり石を掘る` + need("hikari", SIM.UNLOCK.hikari), () => me().unlocked],
    [() => "ひかりのつるはしを作る" + need("kara", 1) + need("hikari", 24) + need("stone", 60), () => tier("pick") >= 2],
    [() => "作業台で湧き石を作って、好きな場所に置く" + need("neba", 30), () => !!lair()],
    [() => "放置部屋を掘り広げて、トゲ玉を2つ置く", () => lair() && lair().view.traps >= 2],
    [() => "部屋の外で待ってから、湧き石を右クリックして、箱の中身を受け取る", () => me().collected >= 10],
    [() => `エンチャント台を作って置き、経験値で装備にエンチャントを付ける（EXP ${me().xp || 0}）`, () => me().did.ench],
    [() => "ひかりの武器を作る（核が足りなければ、もう一度 中本に挑む）" + need("kara", 2) + need("hikari", 28), () => tier("weapon") >= 2],
    [() => "草原から右へ進んだ「しずかな雪原」で、とけない氷を集める" + need("koori", 50), () => SIM.count(me(), "koori") >= 50 || beat("hanabishi")],
    [() => "【ひかりの時代のボス】特大の花火玉を作り、雪原の地上で 花火師 を倒す", () => beat("hanabishi")],
    [() => `「ふかい闇」（深さ${LAYERS[2].top - s.home.y}m）で やみ水晶を掘って、やみの武器かつるはしを作る` + need("tane", 1) + need("yami", 30), () => tier("weapon") >= 3 || tier("pick") >= 3],
    [() => "放置の稼ぎを30体/分にする（やみの装備は、ねばとしずくをたくさん使う）", () => SIM.income(s, ME).kills >= 30],
    [() => "砂漠のさらに左「火の山」で、ほのおの芯を集める" + need("honoo", 80) + need("hane", 16), () => SIM.count(me(), "honoo") >= 80 || beat("tamori")],
    [() => "【やみの時代のボス】運負けのコントローラーを作り、火の山の地上で タモリくらぶ を倒す", () => beat("tamori")],
    [() => `いちばん底（深さ${STAR_TOP - s.home.y}m〜）で ほしのかけらを掘って、ほしの装備を作る` + need("ikari", 1) + need("hoshi", 32), () => crafted(4)],
    [() => "【ほしの時代】ふかい闇で あそびのおさそいを使い、いこあん を倒す" + need("hoshi", 20) + need("nasu", 40), () => beat("ikoan")],
    [() => "【ほしの時代】雪原のさらに右「ナス畑」の地上で 金のバナナを使い、さるにき を倒す" + need("nasu", 80), () => beat("saruniki")],
    [() => "【最後のボス】巨大化のバンドを作り、ナス畑の地上で ドラパイシヘンジン を倒す" + need("megane", 3) + need("gameki", 3), () => beat("dorapa")],
    [() => "ナス畑のあかしを作って、身につける" + need("scarf", 3) + need("hoshi", 60) + need("nasu", 120), () => me().did["make:m4d"]],
  ];

  function panel() {
    const p = me(), l = lair(), st = SIM.stats(p), y = SIM.tileY(p), lay = layerAt(y);
    if (lay !== layer) { if (playing && layer >= 0) toast(`${LAYERS[lay].name}${lay > layer ? "　敵が強くなる…!" : ""}`); layer = lay; }
    const here = biomeAt(SIM.tileX(p), y);
    if (here !== land) { if (playing && land >= 0) toast(`${BIOMES[here].name}${BIOMES[here].danger > BIOMES[land].danger ? "　見なれない敵がいる…!" : ""}`); land = here; }
    if (playing && !lands[here]) { lands[here] = 1; }
    p.lands = lands;
    set($("layer"), `${BIOMES[here].name}・${LAYERS[lay].name}`); set($("danger"), "敵のつよさ " + "★".repeat(HWWorld.lvAt(SIM.tileX(p), y))); set($("depth"), SIM.depth(s, p) + "m");
    if (p.wave) bar(".bar.wave", p.wave / SIM.TUNE.waveFrames, "大湧き中! 素材2倍"); else bar(".bar.wave", p.gauge / st.waveKills, `${p.gauge} / ${st.waveKills}体`);
    bar(".bar.hp", p.hp / st.hp, `体力 ${Math.max(0, p.hp)}/${st.hp}`); set($("xp"), `EXP ${p.xp || 0}`);
    slots.forEach((b, i) => fillCell(b, i === sel ? "on" : ""));
    showTip();
    if (NET && HWNet.live) {
      set($("ping"), HWNet.ping ? `応答 ${HWNet.ping}ms` : ""); $("ping").classList.toggle("slow", HWNet.ping > 250);
      const list = Object.entries(s.players).map(([id, q]) => [id === ME ? 0 : 1, q.name || "", LAYERS[layerAt(SIM.tileY(q))].name]).sort((a, b) => a[0] - b[0]), str = JSON.stringify(list);
      if (panel.names !== str) {   // 名前は人が入れた文字なので、必ず文字として入れる（HTMLとして扱わない）
        panel.names = str;
        $("names").replaceChildren(...list.map(([, name, where]) => { const li = document.createElement("li"), b = document.createElement("small"); b.textContent = where; li.append(name, b); return li; }));
      }
    }
    $("lair").hidden = !l;
    if (l) {
      const v = l.view, r = SIM.income(s, ME), up = SIM.CORE_UP[l.level + 1];
      set($("coreLv"), "Lv " + l.level); set($("perMin"), String(v.perMin)); set($("floor"), `${v.floor}マス / ${v.dan}段`); set($("moss"), `${v.traps} / ${v.moss.length}`);
      set($("actual"), r.ready ? `${Math.round(r.kills)}体/分` : "計測中…"); set($("stock"), `${l.chest.filter(Boolean).length} / ${l.chest.length}枠`); set($("advice"), advice());
      const cost = up ? Object.entries(up).map(([k, n]) => costSpan(k, n)).join("") : "さいごまで強くした!";
      if (panel.cost !== cost) { panel.cost = cost; $("coreCost").innerHTML = cost; }
      const can = !!up && SIM.canPay(p, up);
      $("upgrade").hidden = !up; $("upgrade").disabled = !can; $("upgrade").classList.toggle("ready", can); set($("upgrade"), "[E] 部屋の範囲を広げる");
    }
    GOALS.forEach(([, ok], i) => { if (!done.has(i) && ok()) { done.add(i); if (i === goal && playing) toast("目標達成!"); } });
    goal = GOALS.findIndex((_, i) => !done.has(i));
    { const now = Math.max(SIM.GEAR[p.gear.weapon].tier, SIM.GEAR[p.gear.pick].tier), el = $("era"); if (panel.era !== now) { panel.era = now; el.replaceChildren(...["木", "銅", "ひかり", "やみ", "ほし"].map((q, i) => { const b = document.createElement("b"); b.textContent = q; b.className = i === now ? "on t" + i : i < now ? "past" : ""; return b; })); } }
    set($("goalText"), goal < 0 ? "ぜんぶ達成! 最高の放置部屋を目指そう" : GOALS[goal][0]());
    bagPanel();
    if (frame % 30 === 1) {   // frame は panel を呼ぶ直前に1つ進んでいる
      const { cam, VW, VH } = HWRender, x0 = Math.max(0, Math.floor(cam.x / TILE)), y0 = Math.max(0, Math.floor(cam.y / TILE));
      for (let my = y0; my < Math.min(H, y0 + VH / TILE); my++) seen.fill(1, my * W + x0, my * W + Math.min(W, x0 + VW / TILE));
      HWRender.minimap($("map"), s, p, seen);
      if (!$("mapWindow").hidden) HWRender.bigmap($("bigmap"), s, p);
    }
  }

  const SFX = { chip: "chip", dug: "dug", place: "place", jump: "jump", hit: "hit", kill: "kill", ouch: "ouch", pick: "pick", wave: "wave", coreUp: "up", craft: "craft", boom: "boom", use: "up", loot: "level", zap: "zap", collect: "up", unlock: "level", warp: "up" };
  let diffFrom = null, diffTimer = 0;
  function events() {
    for (const e of s.events) {
      const mine = !e.who || e.who === ME;
      HWRender.onEvent(e, s.players[e.who] || me(), mine);
      if (e.type === "bossCome") { toast(`${SIM.BOSSES[e.kind].name}　${SIM.BOSSES[e.kind].come}`, 4200); HWSound.play("wave"); }
      if (e.type === "bossDown") { toast(`${SIM.BOSSES[e.kind].name}をたおした！　${SIM.BOSSES[e.kind].down}`, 5200); HWSound.play("craft"); }
      if (e.type === "bossGone") toast(`${e.wiped ? "全員やられてしまった…　" : ""}${SIM.BOSSES[e.kind].name}は帰っていった。もう一度いどむには、呼び出しの道具を作ろう`, 5200);
      if (e.type === "slam" || e.type === "burst") HWSound.play("boom");
      if (!mine && e.type !== "lair") continue;   // 音と知らせは自分の分だけ
      if (SFX[e.type]) HWSound.play(SFX[e.type]);
      if (e.type === "loot") toast(e.k ? `宝箱から「${SIM.nameOf(e.k)}」${e.n > 1 ? `ほか${e.n - 1}こ` : ""}を見つけた!` : "宝箱をあけた! 鉱石を手に入れた", e.k ? 5200 : 2600);
      if (e.type === "enchant") toast(e.moved ? `${SIM.nameOf(e.k)}にエンチャントを付け替えた` : `${SIM.nameOf(e.k)}のエンチャントが変わった`);
      if (e.type === "wave") toast("大湧き! 10秒間、敵がどんどん湧く");
      if (e.type === "waveEnd") toast("大湧きおわり。おつかれ!");
      if (e.type === "coreUp") toast(`湧き石が Lv${e.level} になった! 部屋をもっと広げられる`);
      if (e.type === "craft") toast(SIM.GEAR[e.key] ? `${SIM.GEAR[e.key].name}を作った!` : `${SIM.nameOf(e.key)}を作った`);
      if (e.type === "full") toast("持ち物がいっぱい! いらない物を画面の外へ捨てよう");
      if (e.type === "tooHard") toast(`かたくて掘れない… ${SIM.GEAR["p" + SIM.TUNE.pickNeed[e.tile]].name}が必要`);
      if (e.type === "found" && (Object.values(SIM.GEAR).some((q) => q.main === e.k) || Object.values(SIM.MAKE).some((q) => q.main === e.k))) toast(`${SIM.MATERIALS[e.k].name}を見つけた! 新しい作り方が分かった`);
      if (e.type === "notEmpty") toast("中身が入っているチェストは壊せない。先に中を空にしよう");
      if (e.type === "place" && e.item === "cot") toast("ここが帰る場所になった（倒れたときと、帰り道の羅針盤で戻る）");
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
    const { x, y } = mouse, t = get(s.tiles, x, y), empty = t === T.AIR || (t === T.DBACK && SIM.IN_DUNGEON.has(item()) && !held.l) || (HWWorld.isWall(t) && !!item() && !HWWorld.isWall(SIM.ITEMS[item()].tile) && !held.l);
    const ok = empty ? !(!item() || SIM.canPlace(s, ME, x, y, item())) : ![T.BED, T.DWALL, T.DBACK, T.DPLAT].includes(t) && SIM.inReach(me(), x, y);
    if (!ok) return { x, y, ok, hint: null };
    const v0 = lair() && lair().view, key = [x, y, t, item(), v0 && [v0.perMin, v0.floor, v0.moss.length]].join();
    if (cursor.key !== key) {
      cursor.key = key;
      const v = SIM.preview(s, ME, x, y, empty ? SIM.ITEMS[item()].tile : T.AIR), verb = empty ? "置く" : "掘る";
      cursor.hint = !v || (!v.perMin && !v.water) ? null
        : v.perMin ? { str: `${verb}と湧き${v.perMin > 0 ? "+" : ""}${v.perMin}`, color: v.perMin > 0 ? "#8fff9a" : "#ff9a8a" }
          : { str: `${verb}としずく${v.water > 0 ? "+" : ""}${v.water}%`, color: "#8fe3f0" };
    }
    if (t === T.TREASURE) return { x, y, ok, hint: SIM.lootWait(s, me(), x, y) >= 0 ? { str: lootLine(x, y), color: "#b9a8c9" } : { str: "右クリックであける", color: "#ffd257" } };
    if (isBox(t)) return { x, y, ok, hint: { str: "右クリックで開く", color: "#ffd257" } };
    if (t === T.BENCH || t === T.ETABLE) return { x, y, ok, hint: { str: "右クリックで開く", color: "#ffd257" } };
    if (t === T.CORE && SIM.chestNear(s, ME)) return { x, y, ok, hint: { str: "右クリックで箱を開く", color: "#ffd257" } };
    return { x, y, ok, hint: cursor.hint };
  }

  function tick() {
    const input = { jumpPressed, dig: held.l && mouse && get(s.tiles, mouse.x, mouse.y) !== T.AIR ? mouse : null };
    for (const c of keys) input[KEY[c]] = true;
    jumpPressed = false;
    if (NET) { if (!HWNet.live) return; HWNet.tick(input); } else SIM.step(s, { [ME]: input });
    HWRender.follow(me()); aim();   // 必ず人が動いたあとに。先に動かすと1コマ遅れて画面が揺れる
    // 置く処理はstepのあと。ここで起きたことも同じフレームの events に入る
    if (held.r) putDown();
    events();
  }
  // 作業台にふれている間（作業台の近くで作る画面を開いている・カーソルを作業台に合わせている）は、まわりのチェストを使える範囲を見せる
  function benchView() {
    if (!playing) return null;
    if (!$("window").hidden && tab !== "ench" && SIM.nearBench(s, me())) { const st = SIM.benchStock(s, ME); if (st) return st; }
    if (mouse && get(s.tiles, mouse.x, mouse.y) === T.BENCH) return { x: mouse.x, y: mouse.y, chests: [] };
    return null;
  }
  let last = performance.now(), acc = 0, frame = 0;
  function loop(now) {
    requestAnimationFrame(loop);   // 先に次を予約する。途中で1回失敗しても、画面が止まったままにならない
    acc = Math.min(100, acc + now - last); last = now;
    while (acc >= 1000 / 60) { acc -= 1000 / 60; if (playing) tick(); }
    if (!playing) HWRender.follow(me());
    HWRender.bench = benchView();
    HWRender.draw(s, me(), cursor());
    if (frame++ % 6 === 0) panel();
  }
  setInterval(() => playing && save(), 5000);
  addEventListener("pagehide", () => playing && save());
  requestAnimationFrame(loop);
  window.HWDebug = { get s() { return s; }, tick, panel };   // 開発中の確認用
})();
