// 時代ごとに、装備ひとそろい（武器1・つるはし・よろい・くつ・おまもり1）とボスの呼び出しに要る素材と、1人でかかる時間の見積もりを出す。使い方: node tools/pace.js
// 実際に遊んだ時間ではなく、下の RATE（1分に集まる数。狩りは balance.js の実測、採掘は目安）からの計算
const SIM = require("../shared/sim.js"), RATE = { ore: 7, stone: 25, wood: 20, mob: 15, local: 8 }, BOSS_MIN = 4, TRAVEL = 4;
const G = SIM.GEAR, B = Object.values(SIM.BOSSES), pick = (t, slot) => Object.values(G).find((g) => g.tier === t && g.slot === slot && g.cost);
const LV = { 1: 1, 2: 2, 3: 3, 4: 4 };
let total = 0;
for (const t of [1, 2, 3, 4]) {
  const need = {}, add = (c, n = 1) => { for (const k in c) need[k] = (need[k] || 0) + c[k] * n; };
  for (const slot of ["weapon", "pick", "armor", "boots", "charm"]) { const g = pick(t, slot); if (g) add(g.cost); }
  let fights = 0;
  for (const b of B.filter((q) => q.era === t || (t === 4 && q.era === 5))) {   // 次の時代に要る核の数だけ戦う
    let cores = 1; if (t < 4) { cores = 0; for (const slot of ["weapon", "pick", "armor", "boots", "charm"]) { const g = pick(t + 1, slot); if (g) cores += g.cost[b.drop] || 0; } }
    const n = Math.ceil(cores / SIM.TUNE.boss.core); fights += n; add(SIM.MAKE[b.call].cost, n);
  }
  let min = 0; const sum = (ks) => ks.reduce((a, k) => a + (need[k] || 0), 0);
  const ores = sum(["copper", "iron", "hikari", "yami", "hoshi"]) / RATE.ore, stone = sum(["stone"]) / RATE.stone + sum(["wood"]) / RATE.wood, common = sum(["neba", "shizuku", "hane"]) / (RATE.mob * LV[t]), local = sum(["toge", "koori", "honoo", "nasu"]) / (RATE.local * Math.min(3, LV[t]));
  min = ores + stone + common + local + fights * BOSS_MIN + TRAVEL * (fights + 1); total += min;
  console.log(`${["", "銅", "ひかり", "やみ", "ほし"][t]}の時代 約${Math.round(min)}分（採掘${Math.round(ores + stone)} 狩り${Math.round(common + local)} ボス${fights}回${fights * BOSS_MIN} 移動${TRAVEL * (fights + 1)}） ${Object.entries(need).map(([k, n]) => SIM.nameOf(k) + n).join(" ")}`);
}
console.log(`合計 約${(total / 60).toFixed(1)}時間`);
