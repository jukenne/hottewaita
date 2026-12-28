// ボスの強さを測る。その時代の装備を着た、かんたんな動きの人（予告を見たら離れる・はねる）が戦う。使い方: node tools/boss.js
// 「一発勝負」は本番と同じ（全員倒れたら終わり）。「練習」は倒れる寸前に全回復して最後まで戦い、かかる時間と、倒れたはずの回数を見る
const WD = require("../shared/world.js"), SIM = require("../shared/sim.js"), { TILE, T, W } = WD;
const SETS = { 1: ["w1a", "p1", "a1", "b1", "m0"], 2: ["w2a", "p2", "a2", "b2", "m0"], 3: ["w3a", "p3", "a3", "b3", "m0"], 4: ["w4a", "p4", "a4", "b4", "m4a"], 5: ["w4a", "p4", "a4", "b4", "m4a"] };
const JUMP = new Set(["combo", "dive", "noodle", "boulder", "laser"]), STAY = new Set(["chatter", "boomerang", "checker"]);   // 跳んでよける技／その場でよける技
const START = { 0: 480, 1: 250, 2: 720, 3: 120, 4: 880 };
function put(s, p, kind) {   // そのボスを呼べる場所に立たせる
  const def = SIM.BOSSES[kind], x = START[Math.max(0, def.biome)];
  if (def.layer) { const y = WD.LAYERS[def.layer].top + 20; for (let a = x - 30; a <= x + 30; a++) { for (let b = y - 9; b <= y; b++) s.tiles[WD.idx(a, b)] = T.AIR; s.tiles[WD.idx(a, y + 1)] = T.ROCK; } SIM.teleport(p, x * TILE + 2, y * TILE + 2); } else SIM.teleport(p, x * TILE + 2, (s.ground[x] - 1) * TILE + 2);
}
function fight(kind, seed, set, people = 1, limit = 6, practice = false) {
  const def = SIM.BOSSES[kind], s = SIM.create(seed), ids = Array.from({ length: people }, (_, i) => "p" + i); let downs = 0, f = 0, hits = 0;
  for (const id of ids) { const p = SIM.join(s, id); [p.gear.weapon, p.gear.pick, p.gear.armor, p.gear.boots, p.gear.charm] = SETS[set || def.era]; p.hp = SIM.stats(p).hp; put(s, p, kind); }
  SIM.give(s.players.p0, def.call, 1); for (let i = 0; i < 20; i++) SIM.step(s, {});
  const ok = SIM.use(s, "p0", "s9"), spot = ids.map((id) => ({ x: s.players[id].x, y: s.players[id].y }));
  for (; f < limit * 3600; f++) {
    const m = s.mobs.find((q) => q.kind === kind), inputs = {};
    if (!m) break;
    ids.forEach((id, i) => {
      const p = s.players[id], dx = m.x + m.w / 2 - p.x - 6, near = SIM.stats(p).range + m.w / 2 - 14, danger = m.act === "tell" || m.act === "do", hop = JUMP.has(m.move), side = hop ? 0 : -Math.sign(dx || 1), want = danger && !STAY.has(m.move) ? side : Math.abs(dx) > near ? Math.sign(dx) : 0;
      const jump = f % 50 < 25 && (s.shots.some((q) => !q.wait && Math.abs(q.x - p.x) < 40 && Math.abs(q.y - p.y) < 30) || (danger && hop) || want || def.fly);
      inputs[id] = { left: want < 0, right: want > 0, jump, jumpPressed: jump && f % 25 === 0 };
    });
    if (practice) for (const id of ids) { const p = s.players[id]; if (p.hp <= def.dmg + 2) { p.hp = SIM.stats(p).hp; downs++; } }
    SIM.step(s, inputs);
    for (const e of s.events) { if (e.type === "ouch") hits++; if (e.type === "down") downs++; if (e.type === "wake") { const i = ids.indexOf(e.who); SIM.teleport(s.players[e.who], spot[i].x, spot[i].y); } }   // 倒れたら、近くのベッドから戻ったことにする
  }
  return { ok, s, won: ids.some((id) => s.players[id].beat[kind] > 0), sec: f / 60, downs, hits };
}
module.exports = { fight, put, SETS };
if (require.main === module) {
  console.log("ボス | 装備 | 勝ち | 秒 | 倒れた回数 | 当たった回数");
  const row = (k, set, n, name) => { for (const pr of [false, true]) one(k, set, n, name + (pr ? "・練習" : "・一発勝負"), pr); };
  const one = (k, set, n, name, pr) => { const rs = [1, 2, 3, 4].map((x) => fight(k, x, set, n, 6, pr)), avg = (q) => (rs.reduce((a, r) => a + r[q], 0) / rs.length).toFixed(1); console.log([SIM.BOSSES[k].name, name, rs.filter((r) => r.won).length + "/4", avg("sec"), avg("downs"), avg("hits")].join(" | ")); };
  for (const k in SIM.BOSSES) { row(k, 0, 1, "その時代"); if (SIM.BOSSES[k].era > 1 && SIM.BOSSES[k].era < 5) row(k, SIM.BOSSES[k].era - 1, 1, "1つ前"); }
  row("nakamoto", 0, 4, "4人");
}
