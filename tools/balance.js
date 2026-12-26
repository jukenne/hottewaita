// 狩場の形で効率がどれだけ変わるかを測る。使い方: node tools/balance.js [分]
// 同じ強さの自動プレイヤー（近い敵へ向かうだけ）を、形のちがう狩場で遊ばせて比べる
const WD = require("../shared/world.js"), SIM = require("../shared/sim.js");
const { T, idx, TILE } = WD;

const carve = (s, x0, y0, x1, y1) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (s.tiles[idx(x, y)] !== T.CORE) s.tiles[idx(x, y)] = T.AIR; };
const plat = (s, y, x0, x1) => { for (let x = x0; x <= x1; x++) s.tiles[idx(x, y)] = T.PLAT; };
const moss = (s, list) => { for (const [x, y] of list) s.tiles[idx(x, y)] = T.MOSS; };
const LAIRS = {
  "最初の小部屋": () => {},
  "横に広げただけ": (s) => carve(s, 11, 9, 29, 11),
  "広い1部屋（足場なし）": (s) => carve(s, 11, 6, 29, 16),
  "広い＋足場2段": (s) => { carve(s, 11, 6, 29, 16); plat(s, 11, 13, 19); plat(s, 11, 21, 27); plat(s, 14, 13, 27); },
  "足場2段＋水ごけ5": (s) => { LAIRS["広い＋足場2段"](s); moss(s, [[13, 16], [16, 16], [20, 16], [24, 16], [27, 16]]); },
};

function bot(s) {
  const p = s.players.a, i = {};
  let m = null, best = 1e9;
  for (const q of s.mobs) { const d = Math.abs(q.x - p.x) + Math.abs(q.y - p.y) * 2; if (d < best) { best = d; m = q; } }
  if (m) {
    const dx = m.x - p.x, dy = m.y - p.y;
    if (Math.abs(dx) > 22) i[dx > 0 ? "right" : "left"] = true;
    if (dy < -20) { i.jump = true; i.jumpPressed = s.time % 20 === 0; }
    if (dy > 20) i.down = true;
  }
  return { a: i };
}

function run(build, minutes, seed, grow) {
  const s = SIM.create(seed), p = SIM.join(s, "a");
  build(s); SIM.refresh(s);
  let hits = 0, downs = 0, xp = 0;
  for (let f = 0; f < minutes * 3600; f++) {
    SIM.step(s, bot(s));
    for (const e of s.events) { if (e.type === "ouch") hits++; if (e.type === "down") downs++; if (e.type === "kill") xp += e.xp; }
    if (grow) while (p.offers.length) SIM.choosePerk(s, "a", 0); else { p.level = 3; p.xp = 0; p.offers = []; }
  }
  return { s, xp: xp / minutes, kills: s.kills / minutes, hits: hits / minutes, downs, level: p.level };
}
module.exports = { LAIRS, run };

if (require.main === module) {
  const min = Number(process.argv[2]) || 5, seeds = [1, 2, 3, 4];
  const avg = (rs, k) => rs.reduce((a, r) => a + r[k], 0) / rs.length;
  console.log("狩場 | 見込み/分 | 撃破/分 | 経験値/分 | 被弾/分 | 倒れた回数 || 成長あり: 到達Lv | 倒れた回数");
  for (const [name, b] of Object.entries(LAIRS)) {
    const rs = seeds.map((n) => run(b, min, n)), gs = seeds.map((n) => run(b, min, n, true));
    console.log([name, rs[0].s.lair.perMin, avg(rs, "kills").toFixed(1), avg(rs, "xp").toFixed(0), avg(rs, "hits").toFixed(1), avg(rs, "downs").toFixed(1) + " || " + avg(gs, "level").toFixed(1), avg(gs, "downs").toFixed(1)].join(" | "));
  }
}
