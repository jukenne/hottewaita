// 実行: node --test test/sim.test.js
const test = require("node:test"), assert = require("node:assert");
const WD = require("../shared/world.js"), SIM = require("../shared/sim.js"), { LAIRS, lab, idle, CX, CY } = require("../tools/balance.js");
const { T, W, H, idx, TILE } = WD;
const start = (seed = 1) => { const s = SIM.create(seed); return { s, p: SIM.join(s, "a") }; };
const wait = (s, n, i) => { for (let k = 0; k < n; k++) SIM.step(s, { a: i || {} }); };
const dig = (s, x, y) => { for (let i = 0; i < 300 && s.tiles[idx(x, y)] !== T.AIR; i++) SIM.step(s, { a: { dig: { x, y } } }); };
// 持ち物と、落ちている物の合計
const total = (s, k) => s.players.a.bag[k] + s.drops.filter((d) => d.k === k).reduce((a, d) => a + d.n, 0);
const rich = (p) => { p.unlocked = true; for (const k in p.bag) p.bag[k] = 9999; };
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
  for (const [y, lv] of [[25, 1], [50, 2], [80, 3]]) {
    const { s, p } = start(); for (let x = 60; x < 100; x++) for (let k = 0; k < 4; k++) s.tiles[idx(x, y - k)] = T.AIR; for (let x = 60; x < 100; x++) s.tiles[idx(x, y + 1)] = T.SOIL;
    p.x = 80 * TILE; p.y = y * TILE; const got = new Set(); for (let i = 0; i < 1500; i++) { p.hp = 9; SIM.step(s, {}); s.mobs.forEach((m) => { if (Math.abs(m.y / TILE - y) < 4) got.add(m.lv); }); }
    assert.deepStrictEqual([...got], [lv]);
  }
});
test("遠くの野生の敵は片づけられ、増え続けない", () => {
  const { s, p } = start(); wait(s, 1200); p.x = 10 * TILE; p.y = 2 * TILE; wait(s, 60);
  assert.ok(s.mobs.every((m) => Math.hypot(m.x - p.x, m.y - p.y) < 36 * TILE)); assert.ok(s.mobs.length <= 20);
});
test("ひかり石5こで解放される。それまで湧き石・トゲ玉・水ごけは置けない", () => {
  const { s, p } = inLab("小部屋・トゲ玉なし"); delete s.lairs.a; s.tiles[idx(CX, CY)] = T.AIR;
  Object.assign(p.bag, { hikari: 3, core: 2, trap: 1, moss: 1 }); p.gear.pick = "p1";
  for (const k of ["core", "trap", "moss"]) assert.ok(!SIM.place(s, "a", CX, CY, k));
  s.tiles[idx(CX - 2, CY + 1)] = T.ORE; dig(s, CX - 2, CY + 1);
  assert.ok(!p.unlocked); wait(s, 90, { right: true }); wait(s, 90, { left: true });   // 落ちた物を拾いに行くと解放
  assert.ok(p.unlocked); p.x = (CX - 2) * TILE; assert.ok(SIM.place(s, "a", CX, CY, "core")); assert.ok(s.lairs.a.view.perMin > 0);
  assert.ok(!SIM.place(s, "a", CX + 1, CY, "core"));
});
test("放置：人が遠くにいてもトゲ玉が倒し、湧き石にたまり、部屋に入ると受け取れる", () => {
  const { s } = idle("3段・トゲ玉5マスおき", 3, 1), p = s.players.a, c = { ...s.lairs.a.chest }, neba = p.bag.neba;
  assert.ok(c.kills > 60); p.x = (CX - 8) * TILE; p.y = (CY + 5) * TILE; wait(s, 31);   // 部屋のすみでも受け取れる
  assert.ok(p.bag.neba >= neba + c.neba); assert.ok(p.collected >= c.kills);
});
test("トゲ玉なしでは稼げず、敷き詰めても稼げない（ほどよい間隔が得）", () => {
  const r = (n) => idle(n, 3, 2).kills; const good = r("3段・トゲ玉5マスおき");
  assert.strictEqual(r("3段・トゲ玉なし"), 0); assert.strictEqual(r("3段・床ぜんぶトゲ玉"), 0);
  assert.ok(good > r("3段・トゲ玉2マスおき")); assert.ok(good > r("小部屋・トゲ玉2") * 2.5);
});
test("閉じている間の稼ぎ：実績どおり、上限8時間、時計が戻っても増えない", () => {
  const { s } = idle("3段・トゲ玉5マスおき", 3, 1), rate = SIM.income(s, "a").kills, k = s.lairs.a.chest.kills;
  assert.strictEqual(SIM.offline(s, "a", 10).kills, Math.floor(rate * 10)); assert.strictEqual(s.lairs.a.chest.kills, k + Math.floor(rate * 10));
  assert.strictEqual(SIM.offline(s, "a", 1e9).minutes, 480);
  for (const m of [-50, 0, 0.5, NaN]) assert.strictEqual(SIM.offline(s, "a", m), null);
});
test("湧き石をしまうと、払った素材とたまった分が全部戻る", () => {
  const { s, p } = inLab("小部屋・トゲ玉なし"); rich(p); s.lairs.a.chest = { neba: 3, shizuku: 2, stone: 0, kills: 5 };
  const b = { ...p.bag }; assert.ok(SIM.upgradeCore(s, "a")); assert.ok(SIM.upgradeCore(s, "a")); assert.ok(!SIM.upgradeCore(s, "a"));
  dig(s, CX, CY); assert.deepStrictEqual(s.lairs, {}); for (const k of ["hikari", "shizuku"]) assert.ok(total(s, k) >= b[k]); assert.ok(total(s, "neba") >= b.neba + 3); assert.strictEqual(total(s, "core"), b.core + 1);
});
test("ほかの人の湧き石は壊せない。たまった分も取れない", () => {
  const { s, p } = inLab("小部屋・トゲ玉2"); const q = SIM.join(s, "b"); q.x = p.x; q.y = p.y; p.x = 100 * TILE; p.y = 2 * TILE; s.lairs.a.chest.kills = 5; s.lairs.a.chest.neba = 5;
  for (let i = 0; i < 200; i++) SIM.step(s, { b: { dig: { x: CX, y: CY } } });
  assert.ok(s.lairs.a.chest.kills >= 5); assert.strictEqual(s.tiles[idx(CX, CY)], T.CORE);
});
test("帰る：1秒押し続けると地上へ、地上からは湧き石へ", () => {
  const { s, p } = inLab("小部屋・トゲ玉なし"); wait(s, 30); p.inv = 9999; wait(s, 90, { warp: true }); assert.ok(SIM.nearHome(s, p)); wait(s, 30); p.inv = 9999; wait(s, 75, { warp: true }); assert.ok(Math.abs(SIM.tileX(p) - CX) < 3);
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
  for (const bad of ["", "null", "{}", '{"version":1,"tiles":[]}', '{"version":2,"tiles":[]}', '{"version":3,"tiles":[]}']) assert.throws(() => SIM.load(bad));
});
test("でたらめ操作を続けても、壁に埋まらず数字も壊れない", () => {
  for (let seed = 1; seed <= 6; seed++) {
    const { s, p } = start(seed), r = { seed: seed * 99 }, R = (n) => Math.floor(WD.rng(r) * n); let inp = {}; if (seed % 2) rich(p);
    if (seed > 3) { p.y = 60 * TILE; p.x = 50 * TILE; for (let y = 58; y < 63; y++) for (let x = 47; x < 55; x++) s.tiles[idx(x, y)] = T.AIR; }
    for (let f = 0; f < 9000; f++) {
      const X = () => SIM.tileX(p) + R(13) - 6, Y = () => SIM.tileY(p) + R(13) - 6;
      if (f % 20 === 0) inp = { left: R(3) === 0, right: R(3) === 0, down: R(5) === 0, jump: R(2) === 0, jumpPressed: true, warp: R(8) === 0, dig: { x: X(), y: Y() } };
      SIM.step(s, { a: inp });
      if (f % 7 === 0) SIM.place(s, "a", X(), Y(), Object.keys(SIM.ITEMS)[R(6)]);
      if (f % 500 === 0) { const k = [...Object.keys(SIM.GEAR), ...Object.keys(SIM.MAKE)]; SIM.craft(s, "a", k[R(k.length)]); }
      for (const b of [p, ...s.mobs]) {
        assert.ok(Number.isFinite(b.x + b.y + b.vx + b.vy));
        for (const [x, y] of [[b.x + .1, b.y + .1], [b.x + b.w - .1, b.y + b.h - .1]]) assert.ok(!WD.isSolid(WD.get(s.tiles, Math.floor(x / TILE), Math.floor(y / TILE))), `seed${seed} f${f} ${b.kind || "人"} 埋まった`);
      }
      assert.ok(s.drops.length <= SIM.TUNE.drop.max); for (const d of s.drops) assert.ok(Number.isFinite(d.x + d.y) && d.n > 0);
      for (const k in p.bag) assert.ok(p.bag[k] >= 0);
    }
  }
});
test("つるはしの段階が足りない鉱石は掘れず、足りれば2こ採れる", () => {
  for (const [tile, k, pick, weak] of [[T.COPPER, "copper", "p0", null], [T.ORE, "hikari", "p1", "p0"], [T.YAMI, "yami", "p2", "p1"]]) {
    const { s, p } = inLab("小部屋・トゲ玉なし"); s.tiles[idx(CX - 2, CY + 1)] = tile;
    if (weak) { p.gear.pick = weak; dig(s, CX - 2, CY + 1); assert.strictEqual(total(s, k), 0); assert.strictEqual(s.tiles[idx(CX - 2, CY + 1)], tile); }
    p.gear.pick = pick; dig(s, CX - 2, CY + 1); assert.strictEqual(total(s, k), 2);
  }
});
test("クラフト：素材を見つけるまで作れず、作ると素材が減って身につき、2つ目は作れない", () => {
  const { s, p } = start(); Object.assign(p.bag, { copper: 50, neba: 50 }); s.tiles[idx(SIM.tileX(p) + 2, SIM.tileY(p))] = T.BENCH;
  assert.ok(!SIM.craft(s, "a", "w1a")); p.found.copper = 1; const old = SIM.stats(p).atk;
  assert.ok(SIM.craft(s, "a", "w1a")); assert.strictEqual(p.bag.copper, 42); assert.ok(SIM.stats(p).atk > old); assert.ok(!SIM.craft(s, "a", "w1a"));
  assert.ok(SIM.equip(s, "a", "w0")); assert.ok(!SIM.equip(s, "a", "w3a")); for (const k of ["zzz", "constructor", undefined]) { assert.ok(!SIM.craft(s, "a", k)); assert.ok(!SIM.equip(s, "a", k)); }
  p.bag.copper = 1; assert.ok(!SIM.craft(s, "a", "a1"));
});
test("上の段階の装備ほど強い。世界の鉱石は1人が全部作っても足りる", () => {
  const G = Object.values(SIM.GEAR), sum = {}; for (const g of G) for (const k in g.cost || {}) sum[k] = (sum[k] || 0) + g.cost[k];
  const power = (g) => g.atk / g.interval * g.targets; for (const a of G) for (const b of G) if (a.slot === b.slot && a.tier < b.tier) { if (a.slot === "weapon") assert.ok(power(a) < power(b), a.name + b.name); if (a.dig) assert.ok(a.dig < b.dig); if (a.hp) assert.ok(a.hp < b.hp); if (a.run) assert.ok(a.run < b.run); }
  const up = SIM.CORE_UP[2].hikari + SIM.CORE_UP[3].hikari + 5; const t = WD.generate(1).tiles, n = (x) => t.filter((q) => q === x).length * 2;
  assert.ok(n(T.COPPER) > sum.copper * 2); assert.ok(n(T.ORE) > (sum.hikari + up) * 1.5); assert.ok(n(T.YAMI) > sum.yami * 1.5);
});
test("ひかりのくつで空中ジャンプが1回できる", () => {
  const top = (boots) => { const { s, p } = start(); p.gear.boots = boots; wait(s, 40); const y = p.y; let min = y; for (let f = 0; f < 60; f++) { SIM.step(s, { a: { jump: true, jumpPressed: f === 0 || f === 18 || f === 30 } }); min = Math.min(min, p.y); } return y - min; };
  assert.ok(top("b2") > top("b1") * 1.4); assert.ok(top("b3") > top("b2") * 1.1);
});
test("掘った物・敵の落とし物はその場に落ち、近づくまで増えない。近づくと拾える", () => {
  const { s, p } = inLab("小部屋・トゲ玉なし"); p.x = (CX - 4) * TILE + 2; wait(s, 20);
  dig(s, CX + 1, CY + 1); assert.strictEqual(p.bag.soil, 0); assert.strictEqual(total(s, "soil"), 1);
  wait(s, 120); assert.strictEqual(p.bag.soil, 0); const d = s.drops.find((q) => q.k === "soil"); assert.ok(d.ground);
  p.x = d.x; p.y = CY * TILE; wait(s, 60); assert.strictEqual(p.bag.soil, 1); assert.ok(!s.drops.some((q) => q.k === "soil"));
  const q = start(2); let killed = false; for (let i = 0; i < 9000 && !killed; i++) { SIM.step(q.s, {}); killed = q.s.events.some((e) => e.type === "kill"); }
  assert.ok(killed); assert.strictEqual(q.p.bag.neba, 0); assert.strictEqual(q.s.drops.filter((x) => x.k === "neba").length, 1);
});
test("落ちている物：土をかぶせても埋もれず、古い物は消え、数に上限がある", () => {
  const { s, p } = inLab("小部屋・トゲ玉なし"); p.x = (CX - 4) * TILE + 2; p.bag.soil = 5; SIM.drop(s, "copper", 3, (CX + 1.5) * TILE, CY * TILE + 8); wait(s, 60);
  assert.ok(SIM.place(s, "a", CX + 1, CY, "soil")); wait(s, 60); const d = s.drops.find((q) => q.k === "copper"); assert.ok(!WD.isSolid(WD.get(s.tiles, Math.floor((d.x + 4) / TILE), Math.floor((d.y + 4) / TILE))));
  d.t = SIM.TUNE.drop.life; wait(s, 2); assert.strictEqual(total(s, "copper"), 0);
  for (let i = 0; i < 500; i++) SIM.drop(s, "soil", 1, 900, 40); assert.strictEqual(s.drops.length, SIM.TUNE.drop.max);
});
test("作業台：手で作れて、近くにいる間だけ装備と道具が作れる", () => {
  const { s, p } = inLab("小部屋・トゲ玉なし"); p.unlocked = true; p.found.copper = 1; Object.assign(p.bag, { soil: 10, neba: 60, copper: 30, stone: 9 });
  for (const k of ["w1a", "p1", "trap", "moss"]) assert.ok(!SIM.craft(s, "a", k), k);
  assert.ok(SIM.craft(s, "a", "bench")); assert.strictEqual(p.bag.soil, 0); assert.strictEqual(p.bag.bench, 1);
  assert.ok(!SIM.craft(s, "a", "w1a")); assert.ok(!SIM.place(s, "a", CX - 1, CY - 1, "bench"));   // 宙には置けない
  assert.ok(SIM.place(s, "a", CX - 1, CY, "bench")); assert.ok(SIM.craft(s, "a", "w1a")); assert.ok(SIM.craft(s, "a", "trap")); assert.strictEqual(p.bag.trap, 1);
  p.x = 100 * TILE; p.y = 2 * TILE; assert.ok(!SIM.craft(s, "a", "p1"));
});
test("壊した置き物は、同じ物が1つ落ちる", () => {
  for (const [item, k] of [["plat", "soil"], ["bench", "bench"], ["trap", "trap"], ["moss", "moss"]]) {
    const { s, p } = inLab("小部屋・トゲ玉なし"); p.unlocked = true; p.bag[k] = 1; assert.ok(SIM.place(s, "a", CX - 1, CY, item), item); assert.strictEqual(p.bag[k], 0); dig(s, CX - 1, CY); assert.strictEqual(total(s, k), 1);
  }
});
test("前の版のセーブを引き継げる", () => {
  const { s, p } = start(4); p.bag.neba = 77; p.owned.w1a = 1; p.gear.weapon = "w1a"; const o = JSON.parse(SIM.save(s)); o.version = 3; delete o.drops;
  for (const k of ["bench", "core", "trap", "moss"]) delete o.players.a.bag[k]; delete o.players.a.did;
  const n = SIM.load(JSON.stringify(o)); wait(n, 600); assert.ok(n.players.a.bag.neba >= 77); assert.strictEqual(n.players.a.gear.weapon, "w1a"); assert.strictEqual(n.players.a.bag.bench, 0);
});
test("すべてのアイテムと装備に、くずれていないドット絵がある", () => {
  assert.deepStrictEqual(require("../js/items.js").check([...Object.keys(SIM.MATERIALS), ...Object.keys(SIM.ITEMS), ...Object.keys(SIM.GEAR)]), []);
});
