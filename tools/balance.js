// 稼ぎを測る道具。使い方: node tools/balance.js [分]
//  1) 放置部屋の形ごとに、だれもいないときの稼ぎ  2) 層ごとに、歩いて狩るときの稼ぎ
const WD = require("../shared/world.js"), SIM = require("../shared/sim.js");
const { T, idx, TILE, W } = WD;
const CX = 440, CY = 64;

// 草原の浅い層に、土で埋めた実験場を作って湧き石を置く
function lab(seed, build, level) {
  const s = SIM.create(seed); SIM.join(s, "a");
  for (let y = CY - 12; y <= CY + 12; y++) for (let x = CX - 20; x <= CX + 20; x++) s.tiles[idx(x, y)] = T.SOIL;
  s.tiles[idx(CX, CY)] = T.CORE;
  s.lairs.a = { owner: "a", x: CX, y: CY, level: level || 1, acc: 0, born: 0, chest: new Array(SIM.TUNE.chest[level || 1]).fill(null), log: [], view: null };
  build(s); SIM.refresh(s);
  return s;
}
const fill = (s, x0, y0, x1, y1, t) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (s.tiles[idx(x, y)] !== T.CORE) s.tiles[idx(x, y)] = t; };
const L = CX - 9, R = CX + 9, FLOOR = CY + 5;   // 湧き石Lv1の範囲いっぱい
const every = (s, y, x0, x1, n) => { for (let x = x0; x <= x1; x += n) if (s.tiles[idx(x, y)] !== T.CORE) s.tiles[idx(x, y)] = T.TRAP; };
const LAIRS = {
  "小部屋・トゲ玉なし": (s) => fill(s, CX - 4, CY - 2, CX + 3, CY, T.AIR),
  "小部屋・トゲ玉2": (s) => { LAIRS["小部屋・トゲ玉なし"](s); every(s, CY, CX - 3, CX + 3, 5); },
  "広い1段・トゲ玉4": (s) => { fill(s, L, CY - 2, R, CY, T.AIR); every(s, CY, L + 2, R, 5); },
  "3段・トゲ玉なし": (s) => { fill(s, L, CY - 5, R, FLOOR, T.AIR); fill(s, L + 2, CY - 1, R - 2, CY - 1, T.PLAT); fill(s, L + 2, CY + 2, R - 2, CY + 2, T.PLAT); },
  "3段・トゲ玉5マスおき": (s) => { LAIRS["3段・トゲ玉なし"](s); for (const y of [CY - 2, CY + 1, FLOOR]) every(s, y, L + 2, R, 5); },
  "3段・トゲ玉3マスおき": (s) => { LAIRS["3段・トゲ玉なし"](s); for (const y of [CY - 2, CY + 1, FLOOR]) every(s, y, L + 2, R, 3); },
  "3段・トゲ玉2マスおき": (s) => { LAIRS["3段・トゲ玉なし"](s); for (const y of [CY - 2, CY + 1, FLOOR]) every(s, y, L + 2, R, 2); },
  "3段・床ぜんぶトゲ玉": (s) => { LAIRS["3段・トゲ玉なし"](s); for (const y of [CY - 2, CY + 1, FLOOR]) every(s, y, L, R, 1); },
};
function idle(name, minutes, seed) {
  const s = lab(seed, LAIRS[name]); 
  const seen = new Set();
  for (let f = 0; f < minutes * 3600; f++) { SIM.step(s, {}); const e = s.lairs.a.log; for (let i = e.length - 1; i >= 0 && !seen.has(e[i]); i--) seen.add(e[i]); }
  return { kills: seen.size / minutes, view: s.lairs.a.view, s };
}

// 近い敵に向かい、いなければ歩き回るだけの自動プレイヤー
const SETS = [["w0", "a0", "b0"], ["w1a", "a1", "b1"], ["w2a", "a2", "b2"], ["w3a", "a3", "b3"]];
function hunt(layer, tier, minutes, seed, fromHome) {
  const s = SIM.create(seed), p = SIM.join(s, "a"), r = { seed: seed * 7 };
  const top = layer ? WD.LAYERS[layer].top + 4 : 40, bottom = layer === 2 ? WD.H - 4 : WD.LAYERS[layer + 1].top - 4;
  let c; do c = { x: 360 + Math.floor(WD.rng(r) * 240), y: top + Math.floor(WD.rng(r) * (bottom - top)) }; while (!WD.standable(s.tiles, c.x, c.y) || SIM.reachable(s, c.x, c.y, 9, 28).length < 25);   // せまい密室からは始めない
  if (fromHome) c = s.home;
  s.home = c; p.x = c.x * TILE + 2; p.y = c.y * TILE;
  [p.gear.weapon, p.gear.armor, p.gear.boots] = SETS[tier]; p.hp = SIM.stats(p).hp;
  let mats = 0, downs = 0, kills = 0, dir = 1;
  for (let f = 0; f < minutes * 3600; f++) {
    let m = null, best = 260; for (const q of s.mobs) { const d = Math.hypot(q.x - p.x, q.y - p.y); if (d < best) { best = d; m = q; } }
    if (f % 90 === 0 && WD.rng(r) < 0.3) dir = -dir;
    const dx = m ? m.x - p.x : dir * 99, i = { right: dx > 20, left: dx < -20, down: m && m.y > p.y + 20, jump: true, jumpPressed: f % 40 === 0 };
    SIM.step(s, { a: i });
    for (const e of s.events) { if (e.type === "kill") { mats += e.n; kills++; } if (e.type === "down") downs++; }
  }
  return { kills: kills / minutes, mats: mats / minutes, downs: downs / minutes };
}
module.exports = { LAIRS, lab, idle, hunt, CX, CY };

if (require.main === module) {
  const min = Number(process.argv[2]) || 5, seeds = [1, 2, 3, 4, 5, 6], avg = (rs, k) => (rs.reduce((a, r) => a + r[k], 0) / rs.length).toFixed(1);
  console.log("【放置】形 | 見込みの湧き/分 | 倒した/分");
  for (const n in LAIRS) { const rs = seeds.map((x) => idle(n, min, x)); console.log([n, rs[0].view.perMin, avg(rs, "kills")].join(" | ")); }
  { const rs = seeds.map((x) => hunt(0, 0, 3, x, true)); console.log("【開始3分】地上から | 倒した/分 " + avg(rs, "kills") + " | 倒れた/分 " + avg(rs, "downs") + " | 種ごと " + rs.map((r) => r.kills.toFixed(0))); }
  console.log("【歩いて狩る】層・装備 | 倒した/分 | 素材/分 | 倒れた/分");
  for (const [l, lv] of [[0, 0], [0, 1], [1, 0], [1, 1], [1, 2], [2, 0], [2, 1], [2, 2], [2, 3]]) { const rs = seeds.map((x) => hunt(l, lv, min, x)); console.log([WD.LAYERS[l].name + " ×" + ["木", "銅", "ひかり", "やみ"][lv], avg(rs, "kills"), avg(rs, "mats"), avg(rs, "downs")].join(" | ")); }
}
