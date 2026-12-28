// 実行: node --test test/sim.test.js
const test = require("node:test"), assert = require("node:assert");
const WD = require("../shared/world.js"), SIM = require("../shared/sim.js"), { LAIRS, lab, idle, CX, CY } = require("../tools/balance.js");
const { T, W, H, idx, TILE } = WD;
{ const make = WD.generate, keep = {}; WD.generate = (k) => { const g = keep[k] || (keep[k] = make(k)); return { tiles: g.tiles.slice(), ground: g.ground.slice(), home: { ...g.home }, trees: g.trees }; }; }   // 同じ種の世界は使い回して、テストを速くする
const start = (seed = 1) => { const s = SIM.create(seed); return { s, p: SIM.join(s, "a") }; };
const wait = (s, n, i) => { for (let k = 0; k < n; k++) SIM.step(s, { a: i || {} }); };
const dig = (s, x, y) => { for (let i = 0; i < 300 && s.tiles[idx(x, y)] !== T.AIR; i++) SIM.step(s, { a: { dig: { x, y } } }); };
// 持ち物と、落ちている物の合計
const have = (p, k) => SIM.count(p, k), box = (c, k) => c.reduce((a, q) => a + (q && q.k === k ? q.n : 0), 0);
const bag = (p, o) => { for (const k in o) assert.strictEqual(SIM.give(p, k, o[k]), 0); };   // 持ち物に足す
const total = (s, k) => have(s.players.a, k) + s.drops.filter((d) => d.k === k).reduce((a, d) => a + d.n, 0);
const rich = (p) => { p.unlocked = true; bag(p, { soil: 64, stone: 128, plat: 64, neba: 512, shizuku: 256, copper: 128, hikari: 128, yami: 64, bench: 1, core: 2, trap: 9, moss: 9 }); };
// 人を実験場の部屋に立たせる
const inLab = (name, seed = 1) => { const s = lab(seed, LAIRS[name]), p = s.players.a; p.x = (CX - 3) * TILE; p.y = CY * TILE; return { s, p }; };

test("世界：同じ種なら同じ。地上に立てて、鉱石は決まった層だけにある", () => {
  assert.deepStrictEqual(SIM.create(5).tiles, SIM.create(5).tiles);
  for (let i = 0; i < 20; i++) {
    const g = WD.generate(i); assert.ok(WD.standable(g.tiles, g.home.x, g.home.y));
    const rows = (tile) => g.tiles.map((t, k) => (t === tile ? Math.floor(k / W) : -1)).filter((y) => y >= 0);
    assert.ok(rows(T.COPPER).length > 60 && Math.max(...rows(T.COPPER)) < WD.LAYERS[1].top);
    assert.ok(rows(T.ORE).length > 60 && Math.min(...rows(T.ORE)) >= WD.LAYERS[1].top); assert.ok(rows(T.YAMI).length > 40 && Math.min(...rows(T.YAMI)) >= WD.LAYERS[2].top);
  }
});
test("湧き石がなくても、地上に立っているだけで敵が来て狩れる", () => {
  for (let seed = 1; seed <= 6; seed++) { const { s, p } = start(seed); wait(s, 10800); assert.deepStrictEqual(s.lairs, {}); assert.ok(p.kills >= 15, `seed${seed}: 3分で${p.kills}体`); }
});
test("自然湧きは近すぎず、たどり着ける場所だけ。密室には湧かない", () => {
  const { s, p } = start(3); let seen = 0;
  for (let i = 0; i < 6000; i++) { SIM.step(s, {}); for (const e of s.events) if (e.type === "spawn" && !p.wave) { seen++; assert.ok(Math.hypot(e.x - p.x, e.y - p.y) > 5 * TILE); } }
  assert.ok(seen > 5);
  const q = start(3); for (let x = 1; x < 60; x++) for (let y = 30; y < 60; y++) q.s.tiles[idx(x, y)] = T.SOIL;
  q.s.tiles[idx(30, 45)] = q.s.tiles[idx(31, 45)] = T.AIR; q.p.x = 30 * TILE + 2; q.p.y = 45 * TILE + 2; wait(q.s, 2000); assert.strictEqual(q.s.mobs.length, 0);
});
test("深い層ほど強い敵が湧く", () => {
  for (const [y, lv] of [[60, 1], [120, 2], [200, 3]]) {
    const { s, p } = start(); for (let x = 500; x < 540; x++) for (let k = 0; k < 4; k++) s.tiles[idx(x, y - k)] = T.AIR; for (let x = 500; x < 540; x++) s.tiles[idx(x, y + 1)] = T.SOIL;   // ダンジョン（敵が1つ強い）のない所
    p.x = 520 * TILE; p.y = y * TILE; const got = new Set(); for (let i = 0; i < 1500; i++) { p.hp = 9; SIM.step(s, {}); s.mobs.forEach((m) => { if (Math.abs(m.y / TILE - y) < 4) got.add(m.lv); }); }
    assert.deepStrictEqual([...got], [lv]);
  }
});
test("遠くの野生の敵は片づけられ、増え続けない", () => {
  const { s, p } = start(); wait(s, 1200); p.x = 10 * TILE; p.y = 2 * TILE; wait(s, 60);
  assert.ok(s.mobs.every((m) => Math.hypot(m.x - p.x, m.y - p.y) < 36 * TILE)); assert.ok(s.mobs.length <= 20);
});
test("ひかり石5こで解放される。それまで湧き石・トゲ玉・水ごけは作れない", () => {
  const { s, p } = inLab("小部屋・トゲ玉なし"); delete s.lairs.a; s.tiles[idx(CX, CY)] = T.AIR;
  bag(p, { hikari: 4, neba: 99, stone: 99 }); p.gear.pick = "p1"; s.tiles[idx(CX - 4, CY)] = T.BENCH;
  for (const k of ["core", "trap", "moss"]) assert.ok(!SIM.craft(s, "a", k));
  s.tiles[idx(CX - 2, CY + 1)] = T.ORE; dig(s, CX - 2, CY + 1);
  assert.ok(!p.unlocked); wait(s, 90, { right: true }); wait(s, 90, { left: true });   // 落ちた物を拾いに行くと解放
  assert.ok(p.unlocked); p.x = (CX - 2) * TILE; assert.ok(SIM.craft(s, "a", "core")); assert.ok(SIM.place(s, "a", CX, CY, "core")); assert.ok(s.lairs.a.view.perMin > 0);
  assert.ok(!SIM.place(s, "a", CX + 1, CY, "core"));
});
test("放置：人が遠くにいてもトゲ玉が倒し、湧き石の箱にたまり、部屋に入ると取り出せる", () => {
  const { s, kills } = idle("3段・トゲ玉5マスおき", 3, 1), p = s.players.a, n = box(s.lairs.a.chest, "neba"), had = have(p, "neba");
  assert.ok(kills > 20 && n > 60); assert.strictEqual(SIM.takeAll(s, "a"), 0); assert.strictEqual(SIM.move(s, "a", "c0", "s9", 1), 0);   // 部屋の外からは取れない
  p.x = (CX - 8) * TILE; p.y = (CY + 5) * TILE; assert.ok(SIM.takeAll(s, "a") >= n); assert.strictEqual(have(p, "neba"), had + n); assert.strictEqual(box(s.lairs.a.chest, "neba"), 0); assert.ok(p.collected >= n);
});
test("トゲ玉なしでは稼げず、敷き詰めても稼げない（ほどよい間隔が得）", () => {
  const r = (n) => idle(n, 3, 2).kills; const good = r("3段・トゲ玉5マスおき");
  assert.strictEqual(r("3段・トゲ玉なし"), 0); assert.strictEqual(r("3段・床ぜんぶトゲ玉"), 0);
  assert.ok(good > r("3段・トゲ玉2マスおき")); assert.ok(good > r("小部屋・トゲ玉2") * 2.5);
});
test("閉じている間の稼ぎ：実績どおり、上限8時間、時計が戻っても増えない", () => {
  const { s } = idle("3段・トゲ玉5マスおき", 3, 1), r = SIM.income(s, "a"), rate = r.kills, k = box(s.lairs.a.chest, "neba");
  assert.strictEqual(SIM.offline(s, "a", 10).kills, Math.floor(rate * 10)); assert.ok(box(s.lairs.a.chest, "neba") > k); assert.ok(box(s.lairs.a.chest, "neba") <= k + Math.floor(r.neba * 10));
  assert.strictEqual(SIM.offline(s, "a", 1e9).minutes, 480); assert.ok(s.lairs.a.chest.every((c) => c && c.n === 999));   // 箱がいっぱいになったら、それ以上はたまらない
  assert.ok(SIM.offline(s, "a", 60).lost > 0);
  for (const m of [-50, 0, 0.5, NaN]) assert.strictEqual(SIM.offline(s, "a", m), null);
});
test("湧き石をしまうと、払った素材とたまった分が全部戻る", () => {
  const { s, p } = inLab("小部屋・トゲ玉なし"); rich(p); s.lairs.a.chest[0] = { k: "neba", n: 3 }; s.lairs.a.chest[4] = { k: "shizuku", n: 2 };
  const b = {}; for (const k of ["hikari", "shizuku", "neba", "core"]) b[k] = have(p, k); assert.ok(SIM.upgradeCore(s, "a")); assert.ok(SIM.upgradeCore(s, "a")); assert.ok(!SIM.upgradeCore(s, "a"));
  dig(s, CX, CY); assert.deepStrictEqual(s.lairs, {}); for (const k of ["hikari", "shizuku"]) assert.ok(total(s, k) >= b[k]); assert.ok(total(s, "neba") >= b.neba + 3); assert.strictEqual(total(s, "core"), b.core + 1);
});
test("ほかの人の湧き石は壊せない。たまった分も取れない", () => {
  const { s, p } = inLab("小部屋・トゲ玉2"); const q = SIM.join(s, "b"); q.x = p.x; q.y = p.y; p.x = 100 * TILE; p.y = 2 * TILE; s.lairs.a.chest[0] = { k: "neba", n: 5 };
  for (let i = 0; i < 200; i++) SIM.step(s, { b: { dig: { x: CX, y: CY } } });
  assert.strictEqual(SIM.takeAll(s, "b"), 0); assert.ok(box(s.lairs.a.chest, "neba") >= 5); assert.strictEqual(s.tiles[idx(CX, CY)], T.CORE);
});
test("帰る：帰り道の羅針盤を付けている間だけ、1秒押し続けると地上へ、地上からは湧き石へ", () => {
  const { s, p } = inLab("小部屋・トゲ玉なし"); wait(s, 30); p.inv = 9999; wait(s, 90, { warp: true }); assert.ok(!SIM.nearHome(s, p)); assert.strictEqual(p.warp, 0); p.gear.acc3 = "xhome"; p.inv = 9999; wait(s, 90, { warp: true }); assert.ok(SIM.nearHome(s, p)); wait(s, 30); p.inv = 9999; wait(s, 75, { warp: true }); assert.ok(Math.abs(SIM.tileX(p) - CX) < 3);
});
test("置けない場合：素材なし・遠い・ふさがり・自分の上・変な値。岩盤は掘れない", () => {
  const { s, p } = inLab("小部屋・トゲ玉なし"); assert.ok(!SIM.place(s, "a", CX - 1, CY - 1, "plat")); rich(p);
  assert.ok(!SIM.place(s, "a", SIM.tileX(p), SIM.tileY(p), "soil")); assert.ok(!SIM.place(s, "a", 1, 1, "plat")); assert.ok(!SIM.place(s, "a", CX, CY, "plat"));
  for (const v of [-1, 1.5, NaN, "3", undefined]) assert.ok(!SIM.place(s, "a", v, CY, "plat"));
  p.x = 20; p.y = 40; dig(s, 0, 3); assert.strictEqual(s.tiles[idx(0, 3)], T.BED);
});
test("25体で大湧き。10秒で終わる", () => {
  const { s, p } = start(); p.gauge = 24; let f = 0; while (!p.wave && f++ < 9000) SIM.step(s, {});
  assert.ok(p.wave); wait(s, 601); assert.strictEqual(p.wave, 0); assert.strictEqual(p.waves, 1);
});
test("セーブして読むと続きが同じになる。壊れた・古いデータは断る", () => {
  const { s } = inLab("3段・トゲ玉5マスおき"); wait(s, 900, { right: true });
  const t = SIM.load(SIM.save(s)); wait(s, 900); wait(t, 900); assert.strictEqual(SIM.save(s), SIM.save(t));
  for (const bad of ["", "null", "{}", '{"version":1,"tiles":[]}', '{"version":2,"tiles":[]}', '{"version":3,"tiles":[]}', '{"version":7,"tiles":[]}']) assert.throws(() => SIM.load(bad));
});
test("でたらめ操作を続けても、壁に埋まらず数字も壊れない", () => {
  for (let seed = 1; seed <= 6; seed++) {
    const { s, p } = start(seed), r = { seed: seed * 99 }, R = (n) => Math.floor(WD.rng(r) * n); let inp = {}; if (seed % 2) { rich(p); for (const k of ["ladder", "bomb", "plank", "door", "woodwall", "chest", "torch"]) SIM.give(p, k, 5); }
    if (seed > 3) { p.y = 60 * TILE; p.x = 50 * TILE; for (let y = 58; y < 63; y++) for (let x = 47; x < 55; x++) s.tiles[idx(x, y)] = T.AIR; }
    for (let f = 0; f < 9000; f++) {
      const X = () => SIM.tileX(p) + R(13) - 6, Y = () => SIM.tileY(p) + R(13) - 6;
      if (f % 20 === 0) inp = { left: R(3) === 0, right: R(3) === 0, down: R(5) === 0, jump: R(2) === 0, jumpPressed: true, warp: R(8) === 0, dig: { x: X(), y: Y() } };
      SIM.step(s, { a: inp });
      if (f % 7 === 0) SIM.place(s, "a", X(), Y(), Object.keys(SIM.ITEMS)[R(Object.keys(SIM.ITEMS).length)], R(39));
      if (f % 11 === 0) SIM.move(s, "a", "s" + R(39), R(9) ? "s" + R(39) : "out", 1 + R(64));
      if (f % 500 === 0) { const k = [...Object.keys(SIM.GEAR), ...Object.keys(SIM.MAKE)]; SIM.craft(s, "a", k[R(k.length)]); }
      for (const b of [p, ...s.mobs]) {
        assert.ok(Number.isFinite(b.x + b.y + b.vx + b.vy));
        for (const [x, y] of [[b.x + .1, b.y + .1], [b.x + b.w - .1, b.y + b.h - .1]]) assert.ok(!(b.kind ? WD.isSolid : WD.blocksPeople)(WD.get(s.tiles, Math.floor(x / TILE), Math.floor(y / TILE))), `seed${seed} f${f} ${b.kind || "人"} 埋まった`);
      }
      assert.ok(s.drops.length <= SIM.TUNE.drop.max); for (const d of s.drops) assert.ok(Number.isFinite(d.x + d.y) && d.n > 0);
      assert.strictEqual(p.slots.length, 39); for (const c of p.slots) assert.ok(!c || (Number.isInteger(c.n) && c.n >= 1 && c.n <= SIM.maxStack(c.k)));
    }
  }
});
test("つるはしの段階が足りない鉱石は掘れず、足りれば2こ採れる", () => {
  for (const [tile, k, pick, weak] of [[T.COPPER, "copper", "p0", null], [T.ORE, "hikari", "p1", "p0"], [T.YAMI, "yami", "p2", "p1"], [T.IRON, "iron", "p1", "p0"], [T.HOSHI, "hoshi", "p4", "p2"]]) {
    const { s, p } = inLab("小部屋・トゲ玉なし"); s.tiles[idx(CX - 2, CY + 1)] = tile;
    if (weak) { p.gear.pick = weak; dig(s, CX - 2, CY + 1); assert.strictEqual(total(s, k), 0); assert.strictEqual(s.tiles[idx(CX - 2, CY + 1)], tile); }
    p.gear.pick = pick; dig(s, CX - 2, CY + 1); assert.strictEqual(total(s, k), 2);
  }
});
test("クラフト：素材を見つけるまで作れず、作ると素材が減って身につき、2つ目は作れない", () => {
  const { s, p } = start(); bag(p, { copper: 50, neba: 50 }); s.tiles[idx(SIM.tileX(p) + 2, SIM.tileY(p))] = T.BENCH;
  assert.ok(!SIM.craft(s, "a", "w1a")); p.found.copper = 1; const old = SIM.stats(p).atk;
  assert.ok(SIM.craft(s, "a", "w1a")); assert.strictEqual(have(p, "copper"), 30); assert.ok(SIM.stats(p).atk > old); assert.strictEqual(have(p, "w0"), 1);   // 着ていた物は持ち物へ
  for (const k of ["zzz", "constructor", undefined]) { assert.ok(!SIM.craft(s, "a", k)); assert.ok(!SIM.equip(s, "a", k)); }
  assert.ok(SIM.equip(s, "a", "s" + p.slots.findIndex((c) => c && c.k === "w0"))); assert.strictEqual(p.gear.weapon, "w0"); assert.strictEqual(have(p, "w1a"), 1); assert.strictEqual(have(p, "w0"), 0);
  SIM.take(p, "copper", 29); assert.ok(!SIM.craft(s, "a", "a1"));
});
test("上の段階の装備ほど強い。世界の鉱石は1人が全部作っても足りる", () => {
  const G = Object.values(SIM.GEAR), sum = {}; for (const g of G) for (const k in g.cost || {}) sum[k] = (sum[k] || 0) + g.cost[k];
  const power = (g) => g.atk / g.interval * g.targets; for (const a of G) for (const b of G) if (a.slot === b.slot && a.tier < b.tier) { if (a.slot === "weapon") assert.ok(power(a) < power(b), a.name + b.name); if (a.dig) assert.ok(a.dig < b.dig); if (a.hp) assert.ok(a.hp < b.hp); if (a.run) assert.ok(a.run < b.run); }
  const up = SIM.CORE_UP[2].hikari + SIM.CORE_UP[3].hikari + 5; const t = WD.generate(1).tiles, n = (x) => t.filter((q) => q === x).length * 2;
  assert.ok(n(T.COPPER) > sum.copper * 2); assert.ok(n(T.ORE) > (sum.hikari + up) * 1.5); assert.ok(n(T.YAMI) > sum.yami * 1.5); assert.ok(n(T.IRON) > sum.iron * 2); assert.ok(n(T.HOSHI) > sum.hoshi * 1.5, String(sum.hoshi));
});
test("ひかりのくつで空中ジャンプが1回できる", () => {
  const top = (boots) => { const { s, p } = start(); p.gear.boots = boots; wait(s, 40); const y = p.y; let min = y; for (let f = 0; f < 60; f++) { SIM.step(s, { a: { jump: true, jumpPressed: f === 0 || f === 18 || f === 30 } }); min = Math.min(min, p.y); } return y - min; };
  assert.ok(top("b2") > top("b1") * 1.4); assert.ok(top("b3") > top("b2") * 1.1);
});
test("掘った物・敵の落とし物はその場に落ち、近づくまで増えない。近づくと拾える", () => {
  const { s, p } = inLab("小部屋・トゲ玉なし"); p.x = (CX - 4) * TILE + 2; wait(s, 20);
  dig(s, CX + 1, CY + 1); assert.strictEqual(have(p, "soil"), 0); assert.strictEqual(total(s, "soil"), 1);
  wait(s, 120); assert.strictEqual(have(p, "soil"), 0); const d = s.drops.find((q) => q.k === "soil"); assert.ok(d.ground);
  p.x = d.x; p.y = CY * TILE; wait(s, 60); assert.strictEqual(have(p, "soil"), 1); assert.ok(!s.drops.some((q) => q.k === "soil"));
  const q = start(2); let killed = false; for (let i = 0; i < 9000 && !killed; i++) { SIM.step(q.s, {}); killed = q.s.events.some((e) => e.type === "kill"); }
  assert.ok(killed); assert.strictEqual(have(q.p, "neba"), 0); assert.strictEqual(q.s.drops.filter((x) => x.k === "neba").length, 1);
});
test("落ちている物：土をかぶせても埋もれず、古い物は消え、数に上限がある", () => {
  const { s, p } = inLab("小部屋・トゲ玉なし"); p.x = (CX - 4) * TILE + 2; bag(p, { soil: 5 }); SIM.drop(s, "copper", 3, (CX + 1.5) * TILE, CY * TILE + 8); wait(s, 60);
  assert.ok(SIM.place(s, "a", CX + 1, CY, "soil")); wait(s, 60); const d = s.drops.find((q) => q.k === "copper"); assert.ok(!WD.isSolid(WD.get(s.tiles, Math.floor((d.x + 4) / TILE), Math.floor((d.y + 4) / TILE))));
  d.t = SIM.TUNE.drop.life; wait(s, 2); assert.strictEqual(total(s, "copper"), 0);
  for (let i = 0; i < 500; i++) SIM.drop(s, "soil", 1, 900, 40); assert.strictEqual(s.drops.length, SIM.TUNE.drop.max);
});
test("作業台：手で作れて、近くにいる間だけ装備と道具が作れる", () => {
  const { s, p } = inLab("小部屋・トゲ玉なし"); p.unlocked = true; p.found.copper = 1; bag(p, { soil: 10, neba: 60, copper: 30, stone: 9 });
  for (const k of ["w1a", "p1", "trap", "moss"]) assert.ok(!SIM.craft(s, "a", k), k);
  assert.ok(SIM.craft(s, "a", "bench")); assert.strictEqual(have(p, "soil"), 0); assert.strictEqual(have(p, "bench"), 1);
  assert.ok(!SIM.craft(s, "a", "w1a")); assert.ok(!SIM.place(s, "a", CX - 1, CY - 1, "bench"));   // 宙には置けない
  assert.ok(SIM.place(s, "a", CX - 1, CY, "bench")); assert.ok(SIM.craft(s, "a", "w1a")); assert.ok(SIM.craft(s, "a", "trap")); assert.strictEqual(have(p, "trap"), 1);
  p.x = 100 * TILE; p.y = 2 * TILE; assert.ok(!SIM.craft(s, "a", "p1"));
});
test("壊した置き物は、同じ物が1つ落ちる", () => {
  for (const [item, k] of [["plat", "plat"], ["stone", "stone"], ["bench", "bench"], ["trap", "trap"], ["moss", "moss"]]) {
    const { s, p } = inLab("小部屋・トゲ玉なし"); p.unlocked = true; bag(p, { [k]: 1 }); assert.ok(SIM.place(s, "a", CX - 1, CY, item), item); assert.strictEqual(have(p, k), 0); dig(s, CX - 1, CY); assert.strictEqual(total(s, k), 1);
  }
});
test("すべてのアイテムと装備に、くずれていないドット絵がある", () => {
  assert.deepStrictEqual(require("../js/items.js").check([...Object.keys(SIM.MATERIALS), ...Object.keys(SIM.ITEMS), ...Object.keys(SIM.GEAR)]), []);
});
test("枠：64こで次の枠へ。拾った物は持ち物の30枠に入り、手持ちには同じ物があるときだけ重なる", () => {
  const { p } = start(); assert.strictEqual(SIM.give(p, "soil", 65), 0);
  assert.deepStrictEqual(p.slots[9], { k: "soil", n: 64 }); assert.deepStrictEqual(p.slots[10], { k: "soil", n: 1 }); assert.ok(p.slots.slice(0, 9).every((c) => !c));
  p.slots[2] = { k: "neba", n: 60 }; SIM.give(p, "neba", 10); assert.strictEqual(p.slots[2].n, 64); assert.deepStrictEqual(p.slots[11], { k: "neba", n: 6 });
  SIM.give(p, "w1a", 2); assert.deepStrictEqual([p.slots[12], p.slots[13]], [{ k: "w1a", n: 1 }, { k: "w1a", n: 1 }]);
  assert.strictEqual(SIM.give(p, "stone", 9999), 9999 - 25 * 64); assert.ok(!SIM.room(p, "copper")); assert.ok(p.slots.slice(0, 9).filter(Boolean).length === 1);
});
test("持ち物がいっぱいだと拾えず、地面に残る。作っても素材は減らない", () => {
  const { s, p } = inLab("小部屋・トゲ玉なし"); bag(p, { soil: 64, stone: 64 * 29 }); SIM.drop(s, "copper", 3, p.x, p.y); wait(s, 120);
  assert.strictEqual(have(p, "copper"), 0); assert.strictEqual(total(s, "copper"), 3);
  p.slots[9] = { k: "soil", n: 64 }; assert.ok(!SIM.craft(s, "a", "plat")); assert.strictEqual(have(p, "soil"), 64);
  p.slots[38] = null; wait(s, 120); assert.strictEqual(have(p, "copper"), 3);
});
test("移す：重ねる・分ける・入れ替え・着替え・捨てる。変な指示では何も起きない", () => {
  const { s, p } = inLab("小部屋・トゲ玉なし"), at = (i) => p.slots[i] && [p.slots[i].k, p.slots[i].n], mv = (a, b, n) => SIM.move(s, "a", a, b, n);
  p.slots[9] = { k: "soil", n: 50 }; p.slots[10] = { k: "soil", n: 30 }; p.slots[11] = { k: "stone", n: 5 }; p.slots[12] = { k: "a1", n: 1 };
  assert.strictEqual(mv("s9", "s0", 20), 20); assert.deepStrictEqual([at(0), at(9)], [["soil", 20], ["soil", 30]]);
  assert.strictEqual(mv("s10", "s0", 30), 30); assert.strictEqual(mv("s9", "s0", 30), 14); assert.deepStrictEqual([at(0), at(9), at(10)], [["soil", 64], ["soil", 16], null]);
  assert.strictEqual(mv("s11", "s0", 5), 5); assert.deepStrictEqual([at(0), at(11)], [["stone", 5], ["soil", 64]]); assert.strictEqual(mv("s0", "s11", 2), 0);
  assert.strictEqual(mv("s12", "w-weapon", 1), 0); assert.strictEqual(mv("s11", "w-armor", 64), 0); assert.strictEqual(mv("s12", "w-armor", 1), 1); assert.strictEqual(p.gear.armor, "a1"); assert.deepStrictEqual(at(12), ["a0", 1]);
  assert.strictEqual(mv("w-armor", "s20", 1), 0); assert.strictEqual(mv("w-armor", "out", 1), 0);   // はだかにはならない
  for (const a of ["s39", "s-1", "x1", "", null, undefined, "w-constructor", "c99"]) { assert.strictEqual(mv(a, "s20", 1), 0); assert.strictEqual(mv("s0", a, 1), 0); }
  for (const n of [0, -1, 1.5, NaN, "3"]) assert.strictEqual(mv("s0", "s20", n), 0);
  assert.strictEqual(mv("s0", "out", 5), 5); assert.strictEqual(at(0), null); wait(s, 60); assert.strictEqual(have(p, "stone"), 0); assert.strictEqual(total(s, "stone"), 5);   // 捨てた物をすぐ拾いなおさない
  const d = s.drops.find((q) => q.k === "stone"); p.x = (CX - 4) * TILE + 2; if (Math.abs(d.x - p.x) < 60) p.x = 100 * TILE; wait(s, 20); p.x = d.x; p.y = CY * TILE; wait(s, 60); assert.strictEqual(have(p, "stone"), 5);
});
test("どう並べ替えても、物の数は増えも減りもしない", () => {
  const { s, p } = inLab("小部屋・トゲ玉なし"), r = { seed: 5 }, R = (n) => Math.floor(WD.rng(r) * n); bag(p, { soil: 200, neba: 100, copper: 30, w1a: 1, a1: 1, w2b: 1 }); s.lairs.a.chest[0] = { k: "neba", n: 700 };
  const all = () => { const o = {}; for (const c of [...p.slots, ...s.lairs.a.chest, ...Object.values(p.gear).map((k) => ({ k, n: 1 })), ...s.drops]) if (c) o[c.k] = (o[c.k] || 0) + c.n; return Object.entries(o).sort().join(); };
  const refs = [...Array(39).keys()].map((i) => "s" + i).concat([...Array(9).keys()].map((i) => "c" + i), ["w-weapon", "w-pick", "w-armor", "w-boots", "out"]), first = all();
  for (let i = 0; i < 20000; i++) { const a = refs[R(refs.length)]; if (R(5)) SIM.move(s, "a", a, refs[R(refs.length)], 1 + R(64)); else SIM.quick(s, "a", a); if (i % 200 === 0) assert.strictEqual(all(), first); }
  assert.strictEqual(all(), first);
});

// ---- 建築・チェスト・使う物・おまもり ----
const roomy = (k, n = 1) => { const q = inLab("3段・トゲ玉なし"); for (let y = CY - 5; y <= CY + 5; y++) for (let x = CX - 9; x <= CX + 9; x++) if (q.s.tiles[idx(x, y)] === T.PLAT) q.s.tiles[idx(x, y)] = T.AIR; q.p.x = CX * TILE + 2; q.p.y = (CY + 5) * TILE + 2; q.p.inv = 1e9; delete q.s.lairs.a; q.s.tiles[idx(CX, CY)] = T.AIR; if (k) bag(q.p, { [k]: n }); wait(q.s, 5); return q; };
const F = CY + 5;
test("置き物は全部、置けて、壊すと同じ物が1つ戻る。床のいる物は宙に置けない", () => {
  for (const k of Object.keys(SIM.ITEMS)) { if (k === "core") continue; const { s, p } = roomy(k); assert.strictEqual(SIM.place(s, "a", CX + 2, F - 3, k), !SIM.ITEMS[k].floor, k); if (!SIM.ITEMS[k].floor) continue; assert.ok(SIM.place(s, "a", CX + 2, F, k), k); dig(s, CX + 2, F); assert.strictEqual(total(s, k), 1, k); }
  for (const k of ["plank", "ladder", "door", "lamp", "woodwall", "torch"]) { const { s } = roomy(k); assert.ok(SIM.place(s, "a", CX + 2, F, k)); dig(s, CX + 2, F); assert.strictEqual(total(s, k), 1, k); }
});
test("木：どこを切っても1本まるごと倒れて木材になり、15分後に人がいなければ生える", () => {
  const { s, p } = start(1), g = WD.generate(1), tr = g.trees[0], n = () => WD.treeTiles(tr).filter(([x, y, t]) => s.tiles[idx(x, y)] === t).length, all = n(); assert.ok(g.trees.length > 8 && all > 8);
  p.x = (tr.x + 1) * TILE; p.y = (tr.y - 1) * TILE; p.inv = 1e9; dig(s, tr.x, tr.y - 1); assert.strictEqual(n(), 0); assert.strictEqual(total(s, "wood"), tr.h * 2);
  for (const r of s.regrow) r.at = 0; wait(s, 60); assert.strictEqual(n(), 0); SIM.teleport(p, 100, 20); p.x = (tr.x + 60) * TILE; for (const r of s.regrow) r.at = 0; wait(s, 130); assert.strictEqual(n(), all);
});
test("チェスト：しまえて、だれでも取り出せる。中身があると壊せず、遠くからは使えない", () => {
  const { s, p } = roomy("chest"); bag(p, { soil: 70, neba: 5 }); assert.ok(SIM.place(s, "a", CX + 1, F, "chest")); const i = idx(CX + 1, F), b = (n) => `b${i}-${n}`; assert.strictEqual(s.chests[i].length, 20);
  assert.strictEqual(SIM.move(s, "a", "s" + p.slots.findIndex((c) => c && c.k === "soil"), b(3), 10), 10); assert.strictEqual(SIM.stash(s, "a", i), 60); assert.strictEqual(have(p, "neba"), 5); assert.strictEqual(have(p, "soil"), 0);
  assert.strictEqual(SIM.quick(s, "a", "s" + p.slots.findIndex((c) => c && c.k === "neba"), i), 5); dig(s, CX + 1, F); assert.strictEqual(s.tiles[i], T.CHEST);
  const q = SIM.join(s, "b"); q.x = p.x; q.y = p.y; assert.strictEqual(SIM.takeAll(s, "b", i), 75); assert.strictEqual(have(q, "soil"), 70);
  SIM.quick(s, "b", "s9", i); q.x = 5 * TILE; assert.strictEqual(SIM.takeAll(s, "b", i), 0); assert.strictEqual(SIM.move(s, "b", b(3), "s20", 1), 0);
  for (const bad of ["b1-0", "b99999-0", `b${i}-20`, `b${i}-`, "b-1"]) assert.strictEqual(SIM.move(s, "a", bad, "s20", 1), 0); for (const bad of [null, "x", {}, -1, 1.5, "constructor"]) assert.strictEqual(SIM.takeAll(s, "a", bad === null ? -5 : bad), 0);
  const t = SIM.load(SIM.save(s)); assert.deepStrictEqual(t.chests, s.chests); SIM.takeAll(s, "a", i); dig(s, CX + 1, F); assert.deepStrictEqual(s.chests, {}); assert.strictEqual(total(s, "chest"), 1);
});
test("はしご：のぼる・止まる・おりる・上に立てる", () => {
  const { s, p } = roomy(); for (let y = F - 5; y <= F; y++) s.tiles[idx(CX, y)] = T.LADDER; wait(s, 1, { jump: true, jumpPressed: true }); wait(s, 25, { jump: true });
  wait(s, 20); const y = p.y; wait(s, 60); assert.strictEqual(p.y, y); assert.ok(y < F * TILE - 20, "とちゅうで止まる"); wait(s, 120, { jump: true }); wait(s, 60); assert.ok(p.ground); assert.ok(Math.abs(p.y + 14 - (F - 5) * TILE) < 1, "上に立つ");
  wait(s, 120, { down: true }); assert.ok(p.y > (F - 1) * TILE, "おりる");
  for (const off of [-5, -3, 6, 7]) {   // 地面にほった縦穴。体の真ん中がはしごの上なら、ふちに立っていても、おりて、のぼれる
    const q = roomy(); for (let y = F + 1; y <= F + 5; y++) q.s.tiles[idx(CX, y)] = T.LADDER; q.p.x = CX * TILE + 2 + off; q.p.y = F * TILE + 2; wait(q.s, 5); const top = q.p.y;
    wait(q.s, 90, { down: true }); assert.ok(q.p.y > top + 40, `ずれ${off} おりる`); wait(q.s, 120, { jump: true }); wait(q.s, 40); assert.ok(q.p.ground && Math.abs(q.p.y - top) < 1, `ずれ${off} のぼる`);
  }
});
test("ドア：人は通れて、敵は通れない", () => {
  const { s, p } = roomy(); for (const y of [F, F - 1]) s.tiles[idx(CX + 3, y)] = T.DOOR; for (let y = CY - 5; y < F - 1; y++) s.tiles[idx(CX + 3, y)] = T.PLANK;
  wait(s, 60, { right: true }); assert.ok(p.x > (CX + 4) * TILE); s.mobs.length = 0; SIM.stats(p); p.gear.weapon = "w0"; p.cool = 1e9;
  s.mobs.push({ id: 9e5, kind: "slime", lv: 1, lair: null, x: (CX - 2) * TILE, y: F * TILE + 4, w: 12, h: 10, vx: 0, vy: 0, dir: 1, hp: 99, maxHp: 99, grow: 0, hurt: 0, angry: 1e6, spike: 0, wait: 0, ground: true }); p.x = (CX + 7) * TILE;
  for (let f = 0; f < 900; f++) { SIM.step(s, {}); const m = s.mobs.find((q) => q.id === 9e5); assert.ok(m.x + m.w <= (CX + 3) * TILE + 0.1); }
});
test("ばくだん：土と鉱石だけを掘る。建物・チェスト・人の放置部屋・固い鉱石は残る", () => {
  const { s, p } = roomy("bomb", 2), put = (x, y, t) => { s.tiles[idx(x, y)] = t; }; put(CX + 1, F + 1, T.COPPER); put(CX + 3, F + 1, T.HOSHI); put(CX + 4, F, T.PLANK); put(CX, F + 1, T.BRICK);
  assert.ok(SIM.place(s, "a", CX + 2, F, "bomb")); const hp = p.hp; wait(s, 95); const at = (x, y) => s.tiles[idx(x, y)]; assert.strictEqual(at(CX + 2, F), T.AIR); assert.strictEqual(at(CX + 2, F + 1), T.AIR); assert.strictEqual(at(CX + 1, F + 1), T.AIR); assert.strictEqual(at(CX + 3, F + 1), T.HOSHI); assert.strictEqual(at(CX + 4, F), T.PLANK); assert.strictEqual(at(CX, F + 1), T.BRICK); assert.strictEqual(p.hp, hp); assert.strictEqual(total(s, "copper"), 2);
  s.lairs.b = { owner: "b", x: CX - 3, y: F, level: 1, acc: 0, born: 0, chest: [], log: [], view: null }; put(CX - 3, F, T.CORE); SIM.refresh(s); const n = s.tiles.filter((q) => q === T.SOIL).length; p.x = (CX - 1) * TILE + 2; p.y = F * TILE; assert.ok(SIM.place(s, "a", CX - 2, F, "bomb")); wait(s, 95); assert.strictEqual(s.tiles.filter((q) => q === T.SOIL).length, n);
  bag(p, { bomb: 1 }); SIM.place(s, "a", CX - 2, F - 1, "bomb"); dig(s, CX - 2, F - 1); wait(s, 120); assert.strictEqual(s.bombs.length, 0);
});
test("薬と笛：使うと減る。いらないときは減らない", () => {
  const { s, p } = roomy("potion", 2); bag(p, { horn: 2 }); const f = (k) => "s" + p.slots.findIndex((c) => c && c.k === k); assert.ok(!SIM.use(s, "a", f("potion"))); p.gear.armor = "a4"; p.hp = 5; assert.ok(SIM.use(s, "a", f("potion"))); assert.strictEqual(p.hp, 17); assert.strictEqual(have(p, "potion"), 1);
  assert.ok(SIM.use(s, "a", f("horn"))); assert.ok(p.wave > 0); assert.ok(!SIM.use(s, "a", f("horn"))); assert.strictEqual(have(p, "horn"), 1); for (const b of ["s0", "w-weapon", "zz", undefined, null]) assert.ok(!SIM.use(s, "a", b));
});
test("おまもり：付けるだけで、引き寄せ・回復・採れる数・大湧き・強さが変わる", () => {
  const { s, p } = roomy(), st = (m) => { p.gear.charm = m; return SIM.stats(p); }, base = st("m0"); assert.ok(st("m1a").magnet > base.magnet * 2); assert.ok(st("m2a").regen < base.regen); assert.strictEqual(st("m3a").waveKills, 15); assert.ok(st("m3b").atk > base.atk * 1.2);
  st("m2b"); s.tiles[idx(CX + 1, F + 1)] = T.COPPER; dig(s, CX + 1, F + 1); assert.strictEqual(total(s, "copper"), 3);
  st("m0"); SIM.drop(s, "yami", 1, p.x + 90, p.y); wait(s, 90); assert.strictEqual(have(p, "yami"), 0); st("m1a"); wait(s, 90); assert.strictEqual(have(p, "yami"), 1);
});
test("ベッド：帰る場所になり、そこから地上・湧き石へも行ける。壊れたら地上に戻る", () => {
  const { s, p } = roomy("cot"); p.gear.acc1 = "xhome"; s.lairs.a = { owner: "a", x: 20, y: 60, level: 1, acc: 0, born: 0, chest: [], log: [], view: null }; s.tiles[idx(20, 60)] = T.CORE; SIM.refresh(s); assert.ok(SIM.place(s, "a", CX + 2, F, "cot"));
  const go = () => { wait(s, 30); p.inv = 1e9; wait(s, 70, { warp: true }); return [SIM.tileX(p), SIM.tileY(p)]; }; s.tiles[idx(20, 61)] = T.SOIL;
  assert.ok(Math.abs(go()[0] - s.home.x) < 3); assert.deepStrictEqual(go()[0], 20); p.x = 100 * TILE; p.y = (s.ground[100] - 1) * TILE; assert.strictEqual(go()[0], CX + 2); p.hp = 0; p.down = 2; wait(s, 5); assert.strictEqual(SIM.tileX(p), CX + 2);
  s.tiles[idx(CX + 2, F)] = T.AIR; p.down = 2; wait(s, 5); assert.strictEqual(SIM.tileX(p), s.home.x);
});
test("かべ：敵が湧かず、上に家具を重ねると、かべは手もとに戻る", () => {
  const { s, p } = roomy("woodwall", 2); bag(p, { lantern: 1 }); assert.ok(WD.standable(s.tiles, CX + 2, F)); assert.ok(SIM.place(s, "a", CX + 2, F, "woodwall")); assert.ok(!WD.standable(s.tiles, CX + 2, F)); assert.ok(!SIM.place(s, "a", CX + 2, F, "woodwall")); assert.ok(SIM.place(s, "a", CX + 2, F, "lantern")); assert.strictEqual(total(s, "woodwall"), 2);
});

// ---- 土地・時代・ボス ----
const { fight, put } = require("../tools/boss.js");
test("土地：左右に進むと変わり、外側ほど敵が強い。どの土地も地上から洞窟へ入れて、その土地の敵がいる", () => {
  const row = [100, 250, 480, 720, 880].map((x) => WD.biomeAt(x)); assert.deepStrictEqual(row, [3, 1, 0, 2, 4]); assert.deepStrictEqual([100, 250, 480, 720, 880].map((x) => WD.lvAt(x, 60)), [3, 2, 1, 2, 3]); assert.strictEqual(WD.lvAt(880, 230), 5);
  for (const [x, own] of [[250, ["saboten", "sasori"]], [720, ["yukidama", "tsurara"]], [100, ["magma", "hinotama"]], [880, ["tobinasu", "obake"]]]) {
    const { s, p } = start(2); p.x = x * TILE; p.y = (s.ground[x] - 2) * TILE; const got = new Set(); for (let i = 0; i < 5400; i++) { p.hp = 9; SIM.step(s, {}); s.mobs.forEach((m) => got.add(m.kind)); }
    for (const k of own) assert.ok(got.has(k), k); assert.ok(!Object.keys(SIM.BOSSES).some((k) => got.has(k)));
  }
});
test("時代：核がないと次の装備は作れない。4つの時代のボスの核が、順番につながっている", () => {
  const G = SIM.GEAR, need = { 2: "kara", 3: "tane", 4: "ikari" };
  for (const [k, g] of Object.entries(G)) if (g.tier > 1 && g.cost && g.slot !== "charm" && !g.fuse) assert.ok(g.cost[need[g.tier]] > 0, k);
  for (const b of Object.values(SIM.BOSSES)) { assert.ok(SIM.MAKE[b.call]); for (const k in SIM.MAKE[b.call].cost) { const src = Object.values(SIM.BOSSES).find((q) => q.drop === k); assert.ok(!src || src.era < b.era, b.name + k); } }
  const { s, p } = roomy("bench"); p.unlocked = true; SIM.place(s, "a", CX + 1, F, "bench"); bag(p, { hikari: 64, stone: 64 }); p.found.hikari = 1; assert.ok(!SIM.craft(s, "a", "p2")); bag(p, { kara: 1 }); assert.ok(SIM.craft(s, "a", "p2")); assert.strictEqual(have(p, "kara"), 0);
});
test("呼び出し：決まった土地でだけ使え、使うと減る。2体目は呼べない", () => {
  for (const kind in SIM.BOSSES) {
    const { s, p } = start(1), k = SIM.BOSSES[kind].call; bag(p, { [k]: 2 }); wait(s, 5); assert.ok(!SIM.use(s, "a", "s9"), kind); assert.ok(SIM.callProblem(s, "a", k)); assert.strictEqual(have(p, k), 2);
    put(s, p, kind); wait(s, 20); assert.strictEqual(SIM.callProblem(s, "a", k), ""); assert.ok(SIM.use(s, "a", "s9")); assert.strictEqual(have(p, k), 1); assert.ok(!SIM.use(s, "a", "s9")); assert.strictEqual(have(p, k), 1); assert.strictEqual(s.mobs.filter((m) => m.kind === kind).length, 1);
  }
});
test("ボス：その時代の装備で勝てる。核は戦った全員に3こずつ。動きも数字も壊れない", () => {
  for (const kind in SIM.BOSSES) {
    const { s, won, sec } = fight(kind, 1, 0, 2, 8, true), d = SIM.BOSSES[kind].drop; assert.ok(won && sec > 25, `${kind} ${sec}`);
    for (const id of ["p0", "p1"]) { assert.strictEqual(have(s.players[id], d), 3, kind + id); assert.strictEqual(s.players[id].beat[kind], 1); } assert.strictEqual(s.shots.length, 0);
  }
  const { s, p } = start(3); put(s, p, "saruniki"); p.inv = 1e9; bag(p, { banana: 1 }); wait(s, 20); assert.ok(SIM.use(s, "a", "s9")); const seen = new Set();
  for (let i = 0; i < 4000; i++) { wait(s, 1, { right: i % 400 < 200, left: i % 400 >= 200 }); for (const m of s.mobs) assert.ok(Number.isFinite(m.x + m.y + m.vx) && m.x >= 0 && m.y >= 0 && m.x + m.w <= W * TILE && m.y + m.h <= H * TILE); for (const q of s.shots) assert.ok(Number.isFinite(q.x + q.y)); assert.ok(s.shots.length < 300); const b = s.mobs.find((m) => m.kind === "saruniki"); if (b) seen.add(b.move); }
  assert.ok(seen.size > 3); const t = SIM.load(SIM.save(s)); wait(s, 300); wait(t, 300); assert.strictEqual(SIM.save(s), SIM.save(t));
});
test("ボス：だれもいなくなると帰り、呼び出しの道具は戻らない。最後のボスは1回だけこらえる", () => {
  const { s, p } = start(1); put(s, p, "nakamoto"); bag(p, { ticket: 1 }); wait(s, 20); assert.ok(SIM.use(s, "a", "s9")); assert.strictEqual(have(p, "ticket"), 0); SIM.teleport(p, s.home.x * TILE, s.home.y * TILE); p.inv = 1e9; wait(s, 1900); assert.ok(!s.mobs.some((m) => m.kind === "nakamoto")); assert.strictEqual(have(p, "ticket"), 0);
  const q = start(1); put(q.s, q.p, "dorapa"); bag(q.p, { band: 1 }); q.p.inv = 1e9; wait(q.s, 20); SIM.use(q.s, "a", "s9"); const m = q.s.mobs.find((b) => b.kind === "dorapa"); let n = 0;
  for (let i = 0; i < 9000 && q.s.mobs.includes(m); i++) { if (!m.safe) m.hp = 1; SIM.step(q.s, { a: { right: m.x > q.p.x, left: m.x < q.p.x, jump: i % 40 < 20, jumpPressed: i % 40 === 0 } }); n += q.s.events.filter((e) => e.type === "endure").length; } assert.strictEqual(n, 1); assert.strictEqual(q.p.beat.dorapa, 1);
});
test("ボス：全員が1回ずつ倒れたら、すぐ消える。呼び出しの道具は戻らない", () => {
  const boss = (s) => s.mobs.find((m) => m.kind === "nakamoto"), ko = (s, p) => { p.inv = 0; p.hp = 0; p.down = 90; SIM.step(s, {}); };
  const setup = (n) => { const s = SIM.create(1), ps = Array.from({ length: n }, (_, i) => SIM.join(s, "p" + i)); for (const p of ps) { put(s, p, "nakamoto"); p.inv = 1e9; } bag(ps[0], { ticket: 1 }); wait(s, 20); assert.ok(SIM.use(s, "p0", "s9")); wait(s, 5); return { s, ps }; };
  const over = (s, wiped) => { const e = s.events.find((x) => x.type === "bossGone"); assert.ok(e && e.wiped === wiped && !boss(s)); assert.strictEqual(s.shots.length, 0); assert.ok(!s.drops.some((d) => d.k === "ticket")); };
  { const { s, ps } = setup(1); ko(s, ps[0]); over(s, true); assert.strictEqual(have(ps[0], "ticket"), 0); }   // 1人なら、倒れたら終わり
  { const { s, ps: [a, b] } = setup(2), x = a.x, y = a.y; ko(s, a); assert.ok(boss(s)); wait(s, 100); assert.strictEqual(a.down, 0); SIM.teleport(a, x, y); a.inv = 1e9; wait(s, 5); assert.ok(boss(s)); ko(s, b); over(s, true); assert.strictEqual(have(a, "ticket"), 0); }   // 戻ってきても、負けは負け
  { const { s, ps: [a, b] } = setup(2); SIM.leave(s, "p1"); ko(s, a); over(s, true); }   // 抜けた人は待たない
  { const { s, ps: [a, b] } = setup(2); SIM.teleport(b, s.home.x * TILE, s.home.y * TILE); wait(s, 5); ko(s, a); assert.ok(boss(s)); let n = 0; while (boss(s) && n++ < 2000) SIM.step(s, {}); assert.ok(n > 1700 && n < 1900); over(s, false); }   // 離れただけの人は30秒待つ
  { const { s, ps } = setup(2); ko(s, ps[0]); const t = SIM.load(SIM.save(s)); assert.ok(boss(t)); ko(t, t.players.p1); over(t, true); }   // 途中で保存しても、だれが倒れたかを覚えている
});
test("ボス：技はボスごとにちがい、どの技も弾の数字が壊れずに出る", () => {
  const owner = {};
  for (const [k, b] of Object.entries(SIM.BOSSES)) for (const mv of new Set(b.moves)) { assert.ok(!owner[mv] || owner[mv] === k, `${mv} を ${owner[mv]} と ${k} が使っている`); owner[mv] = k; }
  for (const kind in SIM.BOSSES) {
    const { s, p } = start(2); put(s, p, kind); p.inv = 1e9; bag(p, { [SIM.BOSSES[kind].call]: 1 }); wait(s, 20); assert.ok(SIM.use(s, "a", "s9"), kind);
    const did = new Set(), m = s.mobs.find((q) => q.kind === kind);
    for (let i = 0; i < 6000 && did.size < new Set(SIM.BOSSES[kind].moves).size; i++) { if (i === 3000) m.hp = m.maxHp * 0.4; wait(s, 1); if (m.act === "do") did.add(m.move); for (const q of s.shots) assert.ok(Number.isFinite(q.x + q.y + q.vx + q.vy), kind + m.move); }
    assert.strictEqual(did.size, new Set(SIM.BOSSES[kind].moves).size, kind);
  }
});
// ---- 宝箱・アクセサリー・整理 ----
const GOLD = T.TREASURE, spotOf = (s, ok = () => true) => { const i = s.treasure.find((q) => ok(Math.floor(q / W))); return [i % W, Math.floor(i / W)]; };
const goTo = (s, p, [x, y]) => { SIM.teleport(p, x * TILE + 2, y * TILE + 1); p.inv = 1e9; };
test("ダンジョン：同じ種なら同じ。宝箱はダンジョンの中だけで、外の壁は壊せず、入口から全部の宝箱へ行ける", () => {
  for (const seed of [1, 7, 42]) {
    const s = SIM.create(seed); assert.ok(s.dungeons.length >= 10, seed); assert.deepStrictEqual(SIM.create(seed).treasure, s.treasure); assert.strictEqual(s.tiles.filter((t) => t === GOLD).length, s.treasure.length);
    for (const L of [0, 1, 2]) assert.ok(s.dungeons.some((d) => WD.layerAt(d.y + 12) === L), "どの層にもある");
    for (const i of s.treasure) { const x = i % W, y = Math.floor(i / W); assert.ok(s.dungeons.some((d) => x > d.x && x < d.x + d.w && y > d.y && y < d.y + d.h)); assert.ok(WD.isSolid(s.tiles[idx(x, y + 1)]) || s.tiles[idx(x, y + 1)] === T.DPLAT); }
    for (const d of s.dungeons) {   // 外から歩いて入れる：入口の外のマスから、壁を通らずに宝箱まで行ける
      const seen = new Set([idx(d.x - 3, d.y + 22)]), todo = [[d.x - 3, d.y + 22]];
      while (todo.length) { const [x, y] = todo.pop(); for (const [a, b] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) { const i = idx(a, b); if (a < d.x - 4 || a > d.x + d.w + 4 || b < d.y - 2 || b > d.y + d.h + 2 || seen.has(i) || WD.isSolid(s.tiles[i])) continue; seen.add(i); todo.push([a, b]); } }
      for (const i of d.spots) assert.ok(seen.has(i), "宝箱に届く");
      let wall = 0; for (let x = d.x; x < d.x + d.w; x++) if (s.tiles[idx(x, d.y)] === T.DWALL) wall++; assert.strictEqual(wall, d.w);
    }
  }
  const { s, p } = start(1), d = s.dungeons[0]; SIM.teleport(p, (d.x - 2) * TILE, (d.y + 22) * TILE); p.inv = 1e9; dig(s, d.x, d.y + 18); dig(s, d.x + 1, d.y + 3); assert.strictEqual(s.tiles[idx(d.x, d.y + 18)], T.DWALL); assert.strictEqual(s.tiles[idx(d.x + 1, d.y + 3)], T.DWALL);   // 外の壁は掘れない
  assert.strictEqual(SIM.canPlace(s, "a", d.x + 4, d.y + 22, "soil"), "ふさがってる");   // 中には物を置けない（作り変えられない）
});
test("ダンジョン：前の版の世界を読むと、あちこちの宝箱が消えてダンジョンが足される。建物や放置部屋にはかからない", () => {
  const { s } = start(5), old = JSON.parse(SIM.save(s)), d = s.dungeons[3], plain = (c) => c.charCodeAt(0) - 48 >= T.DWALL && c.charCodeAt(0) - 48 <= T.DPLAT ? "2" : c;
  old.version = 8; delete old.dungeons; delete old.empty; old.tiles = [...old.tiles].map(plain).join(""); const loose = idx(d.x - 30, d.y + 5); old.tiles = old.tiles.slice(0, loose) + String.fromCharCode(48 + GOLD) + old.tiles.slice(loose + 1);
  const house = idx(d.x + 10, d.y + 10); old.tiles = old.tiles.slice(0, house) + String.fromCharCode(48 + T.PLANK) + old.tiles.slice(house + 1);
  const t = SIM.load(JSON.stringify(old)); assert.strictEqual(t.version, 10); assert.ok(t.dungeons.length >= 10); assert.strictEqual(t.tiles[house], T.PLANK); assert.notStrictEqual(t.tiles[loose], GOLD);
  for (const q of t.dungeons) assert.ok(Math.abs(q.x + 10 - (d.x + 10)) > 30 || Math.abs(q.y - d.y) > 20 || house % W < q.x - 8 || house % W > q.x + q.w + 8, "家にかからない");
  assert.strictEqual(t.tiles.filter((x) => x === GOLD).length, t.treasure.length); wait(t, 60); assert.deepStrictEqual(SIM.load(SIM.save(t)).treasure, t.treasure);
});
test("宝箱：近くでだけ1回あけられ、深さに合った鉱石が持ち物に入る。羅針盤は4こ目までに必ず出る。時間がたつと、その人にまた戻る", () => {
  const { s, p } = start(3), [x, y] = spotOf(s), n0 = s.treasure.length; assert.ok(!SIM.loot(s, "a", x, y)); for (const v of [-1, 1.5, NaN, "3", undefined]) assert.ok(!SIM.loot(s, "a", v, y));
  const opened = [];
  for (const [lo, hi, k] of [[0, 92, "copper"], [92, 160, "hikari"], [160, 188, "yami"], [188, 240, "hoshi"]]) { const c = spotOf(s, (q) => q >= lo && q < hi), before = have(p, k); goTo(s, p, c); assert.ok(SIM.loot(s, "a", ...c)); assert.ok(!SIM.loot(s, "a", ...c)); assert.ok(have(p, k) - before >= 4, k); assert.strictEqual(s.tiles[idx(...c)], GOLD, "宝箱は人ごとなので、地形からは消えない"); assert.ok(SIM.lootWait(s, p, ...c) > 0); opened.push(idx(...c)); }
  assert.strictEqual(have(p, "xhome"), 1); assert.strictEqual(s.treasure.length, n0); assert.strictEqual(p.did.loot, 1);
  const q = start(9); for (const c of q.p.slots.keys()) q.p.slots[c] = { k: "soil", n: 64 }; for (let i = 0; i < 4; i++) { const j = q.s.treasure.find((k) => !q.p.looted[k]), c = [j % W, Math.floor(j / W)]; goTo(q.s, q.p, c); SIM.loot(q.s, "a", ...c); } assert.strictEqual(q.s.drops.filter((d) => d.k === "xhome").length, 1);   // 持ち物がいっぱいなら足もとに落ちる
  goTo(s, p, [opened[0] % W, Math.floor(opened[0] / W)]); wait(s, SIM.TUNE.treasure.respawn + 60); assert.ok(p.looted[opened[0]], "その人がそばにいる間は戻らない"); assert.strictEqual(SIM.lootWait(s, p, opened[0] % W, Math.floor(opened[0] / W)), 0); assert.ok(!SIM.loot(s, "a", opened[0] % W, Math.floor(opened[0] / W)));
  SIM.teleport(p, s.home.x * TILE, s.home.y * TILE); wait(s, 120); for (const i of opened) assert.ok(!p.looted[i]);
});
test("宝箱は人ごと：だれかがあけても、ほかの人は同じ宝箱をあけられ、中身も別に決まる", () => {
  const { s, p } = start(3), b = SIM.join(s, "b"), [x, y] = spotOf(s, (q) => q >= 160);
  goTo(s, p, [x, y]); assert.ok(SIM.loot(s, "a", x, y)); assert.ok(!SIM.loot(s, "a", x, y));
  SIM.teleport(b, p.x, p.y); assert.strictEqual(SIM.lootWait(s, b, x, y), -1); assert.ok(SIM.loot(s, "b", x, y)); assert.ok(!SIM.loot(s, "b", x, y)); assert.ok(b.did.loot);
  const t = SIM.load(SIM.save(s)); assert.ok(t.players.a.looted[idx(x, y)] && t.players.b.looted[idx(x, y)]);   // 保存しても残る
});
test("宝箱：みんなで1つずつだったころ（version 9）の世界を読むと、あいていた宝箱が戻り、人ごとの形になる", () => {
  const { s } = start(3), old = JSON.parse(SIM.save(s)), i = s.treasure[0];
  old.version = 9; old.tiles = old.tiles.slice(0, i) + String.fromCharCode(48 + T.DBACK) + old.tiles.slice(i + 1); old.treasure = s.treasure.slice(1); old.empty = [{ i, at: 999 }]; delete old.players.a.looted;
  const t = SIM.load(JSON.stringify(old)); assert.strictEqual(t.version, 10); assert.strictEqual(t.tiles[i], GOLD); assert.strictEqual(t.treasure.length, s.treasure.length); assert.ok(!("empty" in t)); assert.deepStrictEqual(t.players.a.looted, {});
});
test("宝箱の装備：いまの時代までの物だけ。エンチャントが付いていることがあり、レアはランダムエンチャントでは出ない", () => {
  const { s, p } = start(4), deep = s.treasure.filter((i) => Math.floor(i / W) >= 160), tiers = new Set(); let ench = 0, rare = 0, gear = 0;
  p.found.xhome = 1;
  for (let n = 0; n < 400; n++) {
    const i = deep[n % deep.length], x = i % W, y = Math.floor(i / W); p.looted = {}; goTo(s, p, [x, y]); for (const c of p.slots.keys()) p.slots[c] = null; assert.ok(SIM.loot(s, "a", x, y));
    for (const c of p.slots) if (c && SIM.GEAR[c.k] && SIM.GEAR[c.k].slot !== "acc") { gear++; tiers.add(SIM.GEAR[c.k].tier); if (c.e) { ench++; if (c.e.some((k) => SIM.ENCH[k].rare)) rare++; for (const k of c.e) assert.ok(SIM.ENCH[k].on.includes(SIM.enchSlot(c.k))); assert.strictEqual(new Set(c.e.map((k) => SIM.ENCH[k].fam)).size, c.e.length); } }
  }
  assert.deepStrictEqual([...tiers].sort(), [1]); assert.ok(gear > 100 && ench > 40 && rare > 2, `${gear} ${ench} ${rare}`);   // ボスを倒す前は、深くても銅の時代の装備だけ
  p.beat.nakamoto = p.beat.hanabishi = 1; tiers.clear();
  for (let n = 0; n < 200; n++) { const i = deep[n % deep.length], x = i % W, y = Math.floor(i / W); p.looted = {}; goTo(s, p, [x, y]); for (const c of p.slots.keys()) p.slots[c] = null; SIM.loot(s, "a", x, y); for (const c of p.slots) if (c && SIM.GEAR[c.k] && SIM.GEAR[c.k].slot !== "acc") tiers.add(SIM.GEAR[c.k].tier); }
  assert.ok(tiers.has(3) && !tiers.has(4));
});
test("アクセサリー：4枠。はずせる・場所がえできる・同じ物は2つ付かない。物は増えも減りもしない", () => {
  const { s, p } = start(2), keys = Object.keys(SIM.GEAR).filter((k) => SIM.GEAR[k].slot === "acc" && !SIM.GEAR[k].fuse), at = (k) => "s" + p.slots.findIndex((c) => c && c.k === k); assert.strictEqual(keys.length, 8);
  for (const k of keys.slice(0, 5)) bag(p, { [k]: 1 }); bag(p, { [keys[0]]: 1, copper: 3 });
  for (const k of keys.slice(0, 4)) assert.ok(SIM.equip(s, "a", at(k))); assert.deepStrictEqual(SIM.ACC.map((q) => p.gear[q]), keys.slice(0, 4)); assert.ok(!SIM.move(s, "a", at(keys[0]), "w-acc2", 1));
  assert.ok(SIM.equip(s, "a", at(keys[4]))); assert.strictEqual(p.gear.acc1, keys[4]); assert.strictEqual(have(p, keys[0]), 2);
  assert.strictEqual(SIM.move(s, "a", "w-acc1", "w-acc2", 1), 1); assert.strictEqual(p.gear.acc2, keys[4]); assert.strictEqual(SIM.move(s, "a", "w-acc1", "s0", 1), 1); assert.strictEqual(p.gear.acc1, undefined); assert.strictEqual(p.slots[0].k, keys[1]);
  assert.strictEqual(SIM.move(s, "a", "w-acc2", "w-acc1", 1), 1); assert.strictEqual(p.gear.acc2, undefined); assert.strictEqual(SIM.move(s, "a", at("copper"), "w-acc2", 1), 0); assert.strictEqual(SIM.move(s, "a", at(keys[0]), "w-weapon", 1), 0); assert.strictEqual(SIM.move(s, "a", "w-acc1", "w-armor", 1), 0); assert.strictEqual(SIM.move(s, "a", "w-armor", "s5", 1), 0); assert.strictEqual(SIM.move(s, "a", "w-acc1", "out", 1), 0);
  for (const k of keys.slice(0, 5)) assert.strictEqual(have(p, k) + SIM.ACC.filter((q) => p.gear[q] === k).length, k === keys[0] ? 2 : 1, k);
  p.gear = { ...p.gear, acc1: "xlife", acc2: "xdig", acc3: "xwind", acc4: "xhunt" }; const st = SIM.stats(p); p.gear.acc1 = p.gear.acc2 = p.gear.acc3 = p.gear.acc4 = undefined; const b = SIM.stats(p); for (const k of ["hp", "dig", "run", "jump", "atk"]) assert.ok(st[k] > b[k], k);
});
test("自動攻撃のアクセサリー：武器がとどかない敵にも当たり、素材も落ちる。壁の向こうはねらわない", () => {
  for (const [k, far] of [["xfire", 6], ["xring", 2], ["xbolt", 6]]) for (const wall of [false, true]) {
    const { s, p } = inLab("広い1段・トゲ玉4"); s.tiles = s.tiles.map((t) => (t === T.TRAP ? T.AIR : t)); s.lairs = {}; s.tiles[idx(CX, CY)] = T.AIR; p.x = (CX - 4) * TILE; p.y = CY * TILE + 2; p.gear.acc1 = k; p.inv = 1e9;
    if (wall) for (let y = CY - 2; y <= CY; y++) s.tiles[idx(CX - 3, y)] = T.SOIL; let zaps = 0, kills = 0;
    for (let i = 0; i < 600; i++) { p.cool = 99; if (!s.mobs.length) s.mobs.push({ id: 9e6 + i, kind: "slime", lv: 1, lair: null, x: 0, y: 0, w: 12, h: 10, vx: 0, vy: 0, dir: 1, hp: 14, maxHp: 14, grow: 0, hurt: 0, angry: 0, spike: 0, wait: 99, ground: true }); Object.assign(s.mobs[0], { x: (CX - 4 + far) * TILE, y: CY * TILE + 5 }); s.mobs.length = 1; SIM.step(s, {}); for (const e of s.events) { zaps += e.type === "zap"; kills += e.type === "kill"; } }
    if (wall) assert.strictEqual(zaps, 0, k); else assert.ok(zaps >= 5 && kills >= 1, k + zaps + "/" + kills);
  }
});
test("整理：同じ物をまとめて種類の順に。数は変わらず、手持ちは動かない。チェストと湧き石の箱も", () => {
  const { s, p } = start(4), sum = (l) => JSON.stringify(Object.entries(l.reduce((o, c) => { if (c) o[c.k] = (o[c.k] || 0) + c.n; return o; }, {})).sort());
  p.slots[0] = { k: "soil", n: 5 }; for (const [i, k, n] of [[9, "soil", 40], [12, "copper", 3], [15, "soil", 40], [20, "w1a", 1], [22, "copper", 63], [30, "w1a", 1], [38, "potion", 2]]) p.slots[i] = { k, n };
  const was = sum(p.slots); assert.ok(SIM.sort(s, "a", null)); assert.strictEqual(sum(p.slots), was); assert.deepStrictEqual(p.slots[0], { k: "soil", n: 5 }); assert.deepStrictEqual(p.slots.slice(9, 17).map((c) => c && [c.k, c.n]), [["w1a", 1], ["w1a", 1], ["potion", 2], ["copper", 64], ["copper", 2], ["soil", 64], ["soil", 16], null]);
  const i = idx(SIM.tileX(p) + 1, SIM.tileY(p)); s.chests[i] = new Array(20).fill(null); s.chests[i][19] = { k: "neba", n: 60 }; s.chests[i][3] = { k: "neba", n: 10 }; assert.ok(SIM.sort(s, "a", i)); assert.deepStrictEqual(s.chests[i].slice(0, 3), [{ k: "neba", n: 64 }, { k: "neba", n: 6 }, null]); assert.strictEqual(s.chests[i].length, 20);
  for (const v of ["x", -1, 1e9, {}, 1.5, "c"]) assert.ok(!SIM.sort(s, "a", v)); p.x = 5000; assert.ok(!SIM.sort(s, "a", i));
  const q = inLab("小部屋・トゲ玉なし"), c = q.s.lairs.a.chest; c[8] = { k: "neba", n: 900 }; c[2] = { k: "neba", n: 300 }; assert.ok(SIM.sort(q.s, "a", "c")); assert.deepStrictEqual(c.slice(0, 3), [{ k: "neba", n: 999 }, { k: "neba", n: 201 }, null]);
});
test("世界のいちばん右下に置いたチェストにも、物を出し入れできる（マスの番号が6けた）", () => {
  const { s, p } = start(1), x = W - 6, y = H - 4, i = idx(x, y); for (let a = x - 3; a <= x + 2; a++) { for (let b = y - 2; b <= y; b++) s.tiles[idx(a, b)] = T.AIR; s.tiles[idx(a, y + 1)] = T.ROCK; }
  SIM.teleport(p, (x - 1) * TILE + 2, y * TILE + 1); bag(p, { chest: 1, stone: 10 }); assert.ok(SIM.place(s, "a", x, y, "chest")); assert.ok(i > 99999); const from = "s" + p.slots.findIndex((c) => c && c.k === "stone");
  assert.ok(SIM.move(s, "a", from, `b${i}-0`, 10)); assert.strictEqual(have(p, "stone"), 0); assert.ok(SIM.move(s, "a", `b${i}-0`, from, 10)); assert.strictEqual(have(p, "stone"), 10);
});
// ---- 経験値・エンチャント・合成 ----
const table = () => { const q = roomy("etable"); q.p.unlocked = true; assert.ok(SIM.place(q.s, "a", CX + 1, F, "etable")); return q; };
const slotOf = (p, k) => "s" + p.slots.findIndex((c) => c && c.k === k);
test("経験値：敵を倒すとレベルの分、放置部屋のトゲ玉の分は留守でも持ち主に入り、閉じていた間の分も入る", () => {
  const { s, p } = inLab("3段・トゲ玉5マスおき"); p.inv = 1e9; const xp0 = p.xp;
  for (let i = 0; i < 3600; i++) SIM.step(s, { a: {} }); assert.ok(p.xp > xp0, "部屋の中で増える");
  SIM.leave(s, "a"); const away = s.away.a.xp; for (let i = 0; i < 3600; i++) SIM.step(s, {}); assert.ok(s.away.a.xp > away, "抜けていても増える");
  const before = s.away.a.xp, got = SIM.offline(s, "a", 60); assert.ok(got && got.xp > 0 && s.away.a.xp === before + got.xp);
  const t = start(1); t.p.inv = 1e9; let sum = 0, kills = 0; const x1 = t.p.xp;
  for (let i = 0; i < 3000 && kills < 5; i++) { SIM.step(t.s, { a: {} }); for (const e of t.s.events) if (e.type === "kill") { kills++; sum += e.xp; assert.ok(e.xp >= 1); } }
  assert.ok(kills >= 5); assert.strictEqual(t.p.xp - x1, sum);   // 地上の敵はレベル1なので1ずつ
});
test("エンチャント：台の近くで経験値を払う。ランダムはその場所用の物だけでレアは出ない。足りない・遠い・変な値では何も起きない", () => {
  const { s, p } = table(); bag(p, { w1a: 1, a1: 1 }); const w = slotOf(p, "w1a"), cost = SIM.rerollCost("w1a");
  assert.ok(!SIM.enchant(s, "a", w)); p.xp = cost * 300;
  for (const v of ["s0", "w-x", "s99", "", 3, null, ["s9"]]) assert.ok(!SIM.enchant(s, "a", v));
  const seen = new Set();
  for (let i = 0; i < 300; i++) { assert.ok(SIM.enchant(s, "a", w)); const e = p.slots[Number(w.slice(1))].e || []; assert.ok(e.length >= 1 && e.length <= 2); for (const k of e) { assert.ok(SIM.ENCH[k].on.includes("weapon") && !SIM.ENCH[k].rare, k); seen.add(k); } }
  assert.ok(seen.size >= 8); assert.strictEqual(p.xp, 0);
  p.xp = 10000; assert.ok(SIM.enchant(s, "a", "w-armor")); assert.ok(p.ench.armor.every((k) => SIM.ENCH[k].on.includes("armor")));
  SIM.teleport(p, s.home.x * TILE, s.home.y * TILE); assert.ok(!SIM.enchant(s, "a", w), "遠いと使えない");
});
test("付け替えエンチャント：ほかの装備から選んで付け、付けた分の経験値がかかり、取った装備はなくなる。おかしな組み合わせは断る", () => {
  const { s, p } = table(); p.xp = 1e6;
  for (const c of [{ k: "w1a", n: 1 }, { k: "w1b", n: 1, e: ["sharp3", "fury"] }, { k: "w2a", n: 1, e: ["quick2"] }, { k: "a1", n: 1, e: ["guard2"] }, { k: "w2b", n: 1, e: ["sharp1", "reach1"] }]) assert.strictEqual(SIM.giveItem(p, c), 0);
  const [T1, A, B, C, D] = ["w1a", "w1b", "w2a", "a1", "w2b"].map((k) => slotOf(p, k));
  for (const bad of [[[A, "guard2"]], [[C, "guard2"]], [[A, "sharp3"], [D, "sharp1"]], [[A, "sharp3"], [A, "fury"], [B, "quick2"], [D, "reach1"]], [[A, "quick2"]], [[T1, "sharp1"]], [], "x", [["w-weapon", "sharp1"]]]) assert.strictEqual(SIM.transferCost(s, "a", T1, bad), -1, JSON.stringify(bad));
  const picks = [[A, "fury"], [B, "quick2"], [D, "reach1"]], cost = SIM.transferCost(s, "a", T1, picks);
  assert.strictEqual(cost, SIM.TUNE.ench.base + SIM.ENCH.fury.cost + SIM.ENCH.quick2.cost + SIM.ENCH.reach1.cost);
  const xp = p.xp; assert.ok(SIM.transfer(s, "a", T1, picks)); assert.strictEqual(p.xp, xp - cost);
  assert.deepStrictEqual(p.slots[Number(T1.slice(1))].e, ["fury", "quick2", "reach1"]); for (const r of [A, B, D]) assert.strictEqual(p.slots[Number(r.slice(1))], null); assert.ok(p.slots[Number(C.slice(1))]);   // 取らなかった装備は残る
  bag(p, { w1a: 1 }); const E = p.slots.findIndex((c) => c && c.k === "w1a" && !c.e); const keepCost = SIM.transferCost(s, "a", T1, [[T1, "fury"], ["s" + E, "fury"]]); assert.strictEqual(keepCost, -1);   // 同じ系統は2つ付かない
  assert.ok(SIM.equip(s, "a", T1)); const atk0 = SIM.stats(p).atk; p.ench.weapon = []; assert.ok(atk0 > SIM.stats(p).atk * 1.4);   // 身につけると効く
});
test("エンチャントの付いた装備は、移す・入れ替え・着替え・整理・捨てる・拾う・チェスト・保存のどこでもなくならない", () => {
  const { s, p } = roomy("chest"); p.unlocked = true; SIM.place(s, "a", CX + 1, F, "chest"); const box = idx(CX + 1, F);
  SIM.giveItem(p, { k: "w1a", n: 1, e: ["sharp2"] }); SIM.giveItem(p, { k: "w1a", n: 1, e: ["quick1"] }); bag(p, { soil: 30 });
  const all = () => [...p.slots, ...(s.chests[box] || []), ...s.drops, { k: p.gear.weapon, e: p.ench.weapon }].filter((c) => c && c.k === "w1a").map((c) => (c.e || []).join()).sort();
  const want = ["quick1", "sharp2"];
  assert.deepStrictEqual(all(), want); assert.ok(SIM.sort(s, "a")); assert.deepStrictEqual(all(), want);
  const a = slotOf(p, "w1a"), b = "s" + p.slots.findLastIndex((c) => c && c.k === "w1a"); assert.ok(SIM.move(s, "a", a, b, 1)); assert.deepStrictEqual(all(), want);   // 同じ種類どうしは入れ替わる
  assert.ok(SIM.equip(s, "a", a)); assert.deepStrictEqual(all(), want); assert.ok(SIM.equip(s, "a", b)); assert.deepStrictEqual(all(), want);
  assert.ok(SIM.move(s, "a", slotOf(p, "w1a"), `b${box}-3`, 1)); assert.deepStrictEqual(all(), want); assert.ok(SIM.quick(s, "a", `b${box}-3`)); assert.deepStrictEqual(all(), want);
  const t = SIM.load(SIM.save(s)); assert.deepStrictEqual(JSON.stringify(t.players.a.slots), JSON.stringify(p.slots)); assert.deepStrictEqual(t.players.a.ench, p.ench);
  assert.ok(SIM.move(s, "a", slotOf(p, "w1a"), "out", 1)); assert.deepStrictEqual(all(), want); s.drops[0].from = ""; wait(s, 200); assert.ok(!s.drops.length); assert.deepStrictEqual(all(), want);   // 投げて拾いなおす
});
test("合成：材料の装備（身につけている物も使える）を合わせて作る。材料を手にするまで作り方は分からない", () => {
  const { s, p } = roomy("bench"); SIM.place(s, "a", CX + 1, F, "bench"); bag(p, { hane: 64 });
  assert.ok(!SIM.known(p, "xtrail")); bag(p, { xdig: 1, xwind: 1 }); assert.ok(SIM.known(p, "xtrail"));
  assert.ok(SIM.equip(s, "a", slotOf(p, "xdig"))); assert.strictEqual(p.gear.acc1, "xdig");
  assert.ok(SIM.craft(s, "a", "xtrail")); assert.strictEqual(have(p, "xdig") + have(p, "xwind"), 0); assert.ok(SIM.ACC.some((q) => p.gear[q] === "xtrail")); assert.strictEqual(have(p, "hane"), 44);
  const st = SIM.stats(p); assert.ok(st.dig >= 1.39 && st.run > SIM.TUNE.run * 1.19);
  bag(p, { hoshi: 64, megane: 2, w3a: 1, w4a: 1 }); assert.ok(SIM.equip(s, "a", slotOf(p, "w4a"))); assert.ok(SIM.craft(s, "a", "w5a")); assert.strictEqual(p.gear.weapon, "w5a"); assert.strictEqual(have(p, "w4a") + have(p, "w3a"), 0);
  assert.ok(!SIM.craft(s, "a", "w5a"), "材料がもうない");
  for (const [k, g] of Object.entries(SIM.GEAR)) if (g.fuse) { assert.ok(Object.keys(g.cost).some((q) => SIM.GEAR[q]), k); assert.ok(SIM.stats({ ...p, gear: { ...p.gear, [g.slot === "acc" ? "acc4" : g.slot]: k } }), k); }
});
test("同じ効き目は足し算で重なる：おまもりとアクセサリー5か所に学びIIを付けても、経験値は3倍まで", () => {
  const { p } = start(1);
  Object.assign(p.gear, { charm: "m4a", acc1: "xfire", acc2: "xdig", acc3: "xwind", acc4: "xlife" });
  p.ench = { charm: ["wise2"], acc1: ["wise2"], acc2: ["wise2"], acc3: ["wise2"], acc4: ["wise2"] };
  assert.ok(Math.abs(SIM.stats(p).xp - 3) < 1e-9);
  p.ench = {}; p.gear.acc1 = "xhunt"; p.gear.acc2 = "xhero"; p.ench.weapon = ["sharp2"]; const base = SIM.GEAR[p.gear.weapon].atk * 1.2;   // ほしのおまもり（1.2倍）はそのまま、かりうど0.2＋首かざり0.3＋鋭さII 0.2 を足す
  assert.strictEqual(SIM.stats(p).atk, Math.round(base * 1.7));
});
test("合成：材料の装備は、エンチャントのない物から先に使う（身につけている物も含めて）", () => {
  const { s, p } = start(1); p.found.w3a = p.found.w4a = 1; p.gear.weapon = "w4a";
  p.slots[9] = { k: "w4a", n: 1, e: ["fury"] }; p.slots[10] = { k: "w3a", n: 1 }; p.slots[11] = { k: "hoshi", n: 30 }; p.slots[12] = { k: "megane", n: 1 };
  const uses = SIM.gearUses(p, SIM.recipe("w5a").cost); assert.deepStrictEqual(uses.map((u) => u.ref).sort(), ["s10", "w-weapon"]);
  s.tiles[idx(SIM.tileX(p) + 1, SIM.tileY(p))] = T.BENCH; assert.ok(SIM.craft(s, "a", "w5a"));
  assert.strictEqual(p.gear.weapon, "w5a"); assert.ok(p.slots.some((c) => c && c.k === "w4a" && c.e && c.e.includes("fury")), "烈火付きは残る");
  p.slots[9] = null; p.slots[13] = { k: "w4a", n: 1, e: ["sharp1"] }; assert.deepStrictEqual(SIM.gearUses(p, { w4a: 1 }).map((u) => u.e), [["sharp1"]]);   // 素の物がなければ、付いている物を使う（画面で「なくなる」と見せる）
});
test("ダンジョン：中には足場とはしごだけ置ける。壊すと、もとの背景に戻る。外の壁は掘れないまま", () => {
  const { s, p } = start(1), d = s.dungeons[0], x = d.x + 6, y = d.y + 19; p.inv = 1e9; SIM.teleport(p, (d.x + 5) * TILE, (d.y + 21) * TILE);
  assert.strictEqual(s.tiles[idx(x, y)], T.DBACK);
  SIM.give(p, "plat", 8); SIM.give(p, "ladder", 6); SIM.give(p, "soil", 10); SIM.give(p, "torch", 4);
  for (const k of ["soil", "torch"]) assert.strictEqual(SIM.canPlace(s, "a", x, y, k), "ふさがってる", k);
  assert.ok(SIM.place(s, "a", x, y, "plat")); assert.strictEqual(s.tiles[idx(x, y)], T.PLAT);
  assert.ok(SIM.place(s, "a", x + 1, y, "ladder")); assert.strictEqual(s.tiles[idx(x + 1, y)], T.LADDER);
  assert.ok(!WD.isSolid(T.PLAT) && !WD.isSolid(T.LADDER), "人も敵も通り抜けられる物だけ");
  dig(s, x, y); dig(s, x + 1, y); assert.strictEqual(s.tiles[idx(x, y)], T.DBACK); assert.strictEqual(s.tiles[idx(x + 1, y)], T.DBACK);
  assert.strictEqual(SIM.canPlace(s, "a", d.x, d.y + 10, "plat"), "ふさがってる", "外の壁の上には置けない");
});
test("ダンジョン：棚の上の宝箱も、ふつうのくつのジャンプで乗れる高さにある", () => {
  for (const seed of [1, 2, 3, 42]) {
    const s = SIM.create(seed);
    for (const d of s.dungeons) for (const i of d.spots) {
      const x = i % W, y = Math.floor(i / W), slab = d.y + 12, floor = y < slab ? slab - 1 : d.y + d.h - 3;
      assert.ok(floor - y <= 3, `${seed} ${x},${y}`);   // 床から3マスまで（ジャンプは約3.5マス）
    }
  }
});
test("作業台：半径10マスのチェストの中身も作るのに使える。持ち物から先に使い、入りきらなければ元に戻る", () => {
  const { s, p } = roomy(), bx = CX + 1, by = F; s.tiles[idx(bx, by)] = T.BENCH;
  const chestAt = (x, y, slots) => { s.tiles[idx(x, y)] = T.CHEST; s.chests[idx(x, y)] = [...slots, ...new Array(20 - slots.length).fill(null)]; return s.chests[idx(x, y)]; };
  const near = chestAt(CX + 8, F, [{ k: "copper", n: 15 }, { k: "neba", n: 10 }]), away = idx(bx + 11, by); chestAt(bx + 11, by, [{ k: "copper", n: 50 }]);   // 11マス先は範囲の外
  bag(p, { copper: 10, neba: 15 }); p.found.copper = 1;
  const st = SIM.benchStock(s, "a"); assert.deepStrictEqual(st.chests, [idx(CX + 8, F)]); assert.strictEqual(st.count.copper, 15);
  assert.ok(!SIM.canCraft(p, "w1a"), "持ち物だけでは足りない"); assert.ok(SIM.canCraft(p, "w1a", st));
  assert.ok(SIM.craft(s, "a", "w1a"));   // 銅20・ねば20：持ち物の銅10・ねば15を使い切り、残りをチェストから
  assert.strictEqual(have(p, "copper"), 0); assert.strictEqual(have(p, "neba"), 0); assert.strictEqual(near[0].n, 5); assert.strictEqual(near[1].n, 5); assert.strictEqual(s.chests[away][0].n, 50);
  for (const c of p.slots.keys()) p.slots[c] = { k: "soil", n: 64 }; near[0].n = 30; near[1].n = 30; const before = JSON.stringify(near);
  assert.ok(!SIM.craft(s, "a", "p1")); assert.strictEqual(JSON.stringify(s.chests[idx(CX + 8, F)]), before, "持ち物がいっぱいで作れなかったら、チェストの中身も元のまま");
});
test("作業台：合成の材料の装備も、まわりのチェストから使える（持ち物と身につけている物が先）", () => {
  const { s, p } = roomy(); s.tiles[idx(CX + 1, F)] = T.BENCH; s.tiles[idx(CX + 5, F)] = T.CHEST; s.chests[idx(CX + 5, F)] = [{ k: "w3a", n: 1 }, { k: "hoshi", n: 30 }, ...new Array(18).fill(null)];
  p.found.w3a = p.found.w4a = 1; p.gear.weapon = "w4a"; bag(p, { megane: 1 });
  const st = SIM.benchStock(s, "a"); assert.deepStrictEqual(SIM.gearUses(p, SIM.recipe("w5a").cost, st).map((u) => u.ref).sort(), [`b${idx(CX + 5, F)}-0`, "w-weapon"]);
  assert.ok(SIM.craft(s, "a", "w5a")); assert.strictEqual(p.gear.weapon, "w5a"); assert.ok(s.chests[idx(CX + 5, F)].every((c) => !c));
});
test("放置部屋の敵の種類：岩の床ではいわころ、その土地の敵、ふかい闇ではかげコウモリも湧き、どれも同じ硬さ。留守の稼ぎにも入る", () => {
  const room = (CX, CY, floor) => {
    const s = SIM.create(1); SIM.join(s, "a"); s.players.a.x = 10; s.players.a.y = 10; SIM.leave(s, "a");
    for (let y = CY - 12; y <= CY + 12; y++) for (let x = CX - 20; x <= CX + 20; x++) s.tiles[idx(x, y)] = floor;
    for (let y = CY - 3; y <= CY; y++) for (let x = CX - 9; x <= CX + 9; x++) s.tiles[idx(x, y)] = T.AIR;
    for (let x = CX - 7; x <= CX + 9; x += 4) s.tiles[idx(x, CY)] = T.TRAP;
    s.tiles[idx(CX, CY)] = T.CORE; s.lairs.a = { owner: "a", x: CX, y: CY, level: 1, acc: 0, born: 0, chest: new Array(9).fill(null), log: [], view: null }; SIM.refresh(s);
    const kinds = new Set(), hp = new Set(); for (let f = 0; f < 3 * 3600; f++) { SIM.step(s, {}); for (const m of s.mobs) if (m.lair === "a") { kinds.add(m.kind); hp.add(m.maxHp); } }
    return { s, kinds, hp };
  };
  const rock = room(440, 64, T.ROCK); assert.ok(rock.kinds.has("roller") && rock.kinds.has("slime")); assert.strictEqual(rock.hp.size, 1, "同じ硬さ");
  assert.ok(SIM.income(rock.s, "a").stone > 0); const before = rock.s.lairs.a.chest.filter(Boolean).find((c) => c.k === "stone").n; SIM.offline(rock.s, "a", 30); assert.ok(rock.s.lairs.a.chest.find((c) => c && c.k === "stone").n > before, "留守の稼ぎにも石が入る");
  assert.deepStrictEqual([...room(440, 64, T.SOIL).kinds], ["slime"]);
  const desert = room(250, 64, T.SOIL); assert.ok(desert.kinds.has("saboten") || desert.kinds.has("sasori"));
  const deep = room(440, 200, T.SOIL); assert.ok(deep.kinds.has("bat"));
});
test("タモリくらぶ：投げるコントローラーは体力があり、撃ち落とすまで追いかけてくる。技と技の間も短い", () => {
  const { put } = require("../tools/boss.js"), s = SIM.create(2), p = SIM.join(s, "a"); [p.gear.weapon, p.gear.armor] = ["w3a", "a3"]; p.hp = SIM.stats(p).hp; p.inv = 1e9; put(s, p, "tamori");
  assert.ok(SIM.BOSSES.tamori.quick < 1);
  SIM.give(p, "pad", 1); for (let i = 0; i < 20; i++) SIM.step(s, {}); assert.ok(SIM.use(s, "a", "s9"));
  const m = s.mobs.find((q) => q.kind === "tamori"); m.n = 1; m.hp = m.maxHp = 1e9;   // 次の技を、コントローラー投げに
  let pad = null; for (let f = 0; f < 1200 && !pad; f++) { p.cool = 1e9; SIM.step(s, {}); pad = s.shots.find((q) => q.home); }
  assert.ok(pad && pad.hp > 0, "体力のあるコントローラーが飛んでくる");
  SIM.teleport(p, p.x + 200, p.y); p.cool = 1e9; const d0 = Math.hypot(pad.x - p.x, pad.y - p.y); for (let f = 0; f < 60; f++) { p.cool = 1e9; SIM.step(s, {}); }
  assert.ok(s.shots.includes(pad) && Math.hypot(pad.x - p.x, pad.y - p.y) < d0, "攻撃しないと消えず、近づいてくる");
  p.cool = 0; m.x = p.x + 3000; for (let f = 0; f < 600 && s.shots.includes(pad); f++) { SIM.teleport(p, pad.x - 6, pad.y - 7); SIM.step(s, {}); }
  assert.ok(!s.shots.includes(pad), "攻撃すると撃ち落とせる");
});
