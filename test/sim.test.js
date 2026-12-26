// 実行: node --test test/sim.test.js
const test = require("node:test"), assert = require("node:assert");
const WD = require("../shared/world.js"), SIM = require("../shared/sim.js"), { LAIRS, run } = require("../tools/balance.js");
const { T, idx, TILE } = WD;
const start = (seed = 1) => { const s = SIM.create(seed); return { s, p: SIM.join(s, "a") }; };
const count = (s) => { const n = { soil: 0, neba: 0 }; for (const t of s.tiles) { if (t === T.SOIL || t === T.PLAT) n.soil++; if (t === T.MOSS) n.neba += 6; } const b = s.players.a.bag; return { soil: n.soil + b.soil, neba: n.neba + b.neba }; };
const dig = (s, x, y) => { for (let i = 0; i < 60 && s.tiles[idx(x, y)] !== T.AIR; i++) SIM.step(s, { a: { dig: { x, y } } }); };

test("同じ種なら同じ世界になり、最初から湧く", () => {
  assert.deepStrictEqual(SIM.create(5).tiles, SIM.create(5).tiles);
  for (let i = 0; i < 50; i++) { const s = SIM.create(i); assert.ok(s.lair.perMin >= 10); assert.strictEqual(s.lair.dan, 1); }
});
test("広げる・段を増やすと湧きが増える", () => {
  const rate = (n) => { const { s } = start(); LAIRS[n](s); SIM.refresh(s); return s.lair.perMin; };
  assert.ok(rate("横に広げただけ") > rate("最初の小部屋"));
  assert.ok(rate("広い＋足場2段") > rate("横に広げただけ") * 2);
});
test("足場を詰めこんでも段は水増しできない", () => {
  const make = (gap) => { const { s } = start(); LAIRS["広い1部屋（足場なし）"](s); for (let y = 16 - gap + 1; y > 6; y -= gap) for (let x = 11; x < 30; x++) if (s.tiles[idx(x, y)] !== T.CORE) s.tiles[idx(x, y)] = T.PLAT; SIM.refresh(s); return s.lair.perMin; };
  assert.ok(make(1) < make(3)); assert.ok(make(2) < make(3));
});
test("掘ると素材が増え、置くと減り、壊すと全部戻る", () => {
  const { s, p } = start();
  for (let i = 0; i < 30; i++) SIM.step(s, {});
  const before = count(s);
  dig(s, 17, 12); assert.strictEqual(s.tiles[idx(17, 12)], T.AIR); assert.strictEqual(p.bag.soil, 1);
  assert.ok(SIM.place(s, "a", 17, 12, "plat")); assert.strictEqual(p.bag.soil, 0);
  dig(s, 17, 12); assert.strictEqual(p.bag.soil, 1);
  assert.strictEqual(count(s).soil, before.soil);
});
test("置けない場合：素材なし・遠い・ふさがり・自分の上・範囲外・変な値", () => {
  const { s, p } = start();
  assert.ok(!SIM.place(s, "a", 17, 9, "plat"));
  p.bag.soil = 9;
  const tx = Math.floor((p.x + 6) / TILE), ty = Math.floor((p.y + 7) / TILE);
  assert.ok(!SIM.place(s, "a", tx, ty, "soil")); assert.ok(!SIM.place(s, "a", 1, 1, "plat")); assert.ok(!SIM.place(s, "a", 20, 11, "plat"));
  for (const v of [-1, 1.5, NaN, "3", undefined]) assert.ok(!SIM.place(s, "a", v, 10, "plat"));
  assert.ok(!SIM.place(s, "a", 17, 9, "nothing"));
  assert.strictEqual(p.bag.soil, 9);
});
test("外わくの岩盤は掘れない", () => {
  const { s, p } = start(); p.x = 20; p.y = 20; dig(s, 0, 1); assert.strictEqual(s.tiles[idx(0, 1)], T.BED);
});
test("湧き石は持ち運べて、2つ目は置けない", () => {
  const { s, p } = start();
  dig(s, 20, 11); assert.strictEqual(s.core, null); assert.strictEqual(s.lair.perMin, 0); assert.strictEqual(p.bag.core, 1);
  assert.ok(SIM.place(s, "a", 17, 11, "core")); assert.ok(s.lair.perMin > 0); assert.ok(!SIM.place(s, "a", 18, 11, "core"));
});
test("25体で大湧きが始まり、10秒で終わる", () => {
  const { s, p } = start(); LAIRS["広い＋足場2段"](s); SIM.refresh(s); p.level = 10;
  s.gauge = 24; let f = 0;
  while (!s.wave && f++ < 6000) SIM.step(s, {});
  assert.ok(s.wave > 0); for (let i = 0; i < 601; i++) SIM.step(s, {});
  assert.strictEqual(s.wave, 0); assert.strictEqual(s.waves, 1);
});
test("強化は素材が足りるときだけ、2段階まで", () => {
  const { s, p } = start(); assert.ok(!SIM.upgradeCore(s, "a"));
  Object.assign(p.bag, { stone: 99, neba: 999, shizuku: 99 });
  assert.ok(SIM.upgradeCore(s, "a")); assert.ok(SIM.upgradeCore(s, "a")); assert.ok(!SIM.upgradeCore(s, "a")); assert.strictEqual(p.bag.stone, 59);
});
test("セーブして読むと続きが同じになる。壊れたデータは断る", () => {
  const { s } = start(3); for (let i = 0; i < 900; i++) SIM.step(s, { a: { right: true } });
  const t = SIM.load(SIM.save(s)); for (let i = 0; i < 900; i++) { SIM.step(s, {}); SIM.step(t, {}); }
  assert.strictEqual(SIM.save(s), SIM.save(t));
  for (const bad of ["", "null", "{}", '{"version":1,"tiles":[]}']) assert.throws(() => SIM.load(bad));
});
test("でたらめ操作を続けても、壁に埋まらず数字も壊れない", () => {
  for (let seed = 1; seed <= 6; seed++) {
    const { s, p } = start(seed), r = { seed: seed * 99 }, R = (n) => Math.floor(WD.rng(r) * n); let inp = {};
    for (let f = 0; f < 12000; f++) {
      if (f % 20 === 0) inp = { left: R(3) === 0, right: R(3) === 0, down: R(5) === 0, jump: R(2) === 0, jumpPressed: true, dig: { x: R(40), y: R(22) } };
      SIM.step(s, { a: inp });
      if (f % 7 === 0) SIM.place(s, "a", R(40), R(22), ["plat", "soil", "moss", "core"][R(4)]);
      if (p.offers.length) SIM.choosePerk(s, "a", R(3));
      for (const b of [p, ...s.mobs]) {
        assert.ok(Number.isFinite(b.x + b.y + b.vx + b.vy));
        for (const [x, y] of [[b.x + .1, b.y + .1], [b.x + b.w - .1, b.y + b.h - .1]]) assert.ok(!WD.isSolid(WD.get(s.tiles, Math.floor(x / TILE), Math.floor(y / TILE))), `seed${seed} f${f} 埋まった`);
      }
      for (const k in p.bag) assert.ok(p.bag[k] >= 0);
    }
  }
});
test("企画の芯：作りこんだ狩場は最初の部屋の3倍以上かせげる", () => {
  assert.ok(run(LAIRS["足場2段＋水ごけ5"], 3, 1).xp > run(LAIRS["最初の小部屋"], 3, 1).xp * 3);
});
