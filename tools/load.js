// サーバーの余裕を測る。10人が動き回りながら掘ったときの、処理時間と通信量。使い方: node tools/load.js [人数] [秒]
const fs = require("fs"), os = require("os"), path = require("path"), { start } = require("../server/index.js");
const N = Number(process.argv[2] || 10), SEC = Number(process.argv[3] || 20);
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hw-load-")), srv = await start({ dir, pass: "LOADTEST", seed: 1 }), s = srv.game.s, SIM = require("../shared/sim.js");
  const list = Array.from({ length: N }, (_, i) => { const w = new WebSocket(srv.url.replace("http", "ws") + "ws", { headers: { origin: srv.url.slice(0, -1) } }); w.onopen = () => w.send(JSON.stringify({ t: "hello", build: srv.build, key: "k" + i, name: "人" + i, pass: "LOADTEST" })); return w; });
  while (srv.game.online() < N) await new Promise((r) => setTimeout(r, 20));
  // 半分は同じ場所に集まり、半分は別々の深さへ
  Object.values(s.players).forEach((p, i) => { p.inv = 1e9; if (i % 2) { const c = SIM.reachable(s, s.home.x, s.home.y, 0, 60 + i * 8).pop(); SIM.teleport(p, c.x * 16 + 2, c.y * 16); } });
  srv.load.ms = srv.load.worst = srv.load.late = 0; for (const c of srv.conns) c.sent = 0;
  const t0 = s.time, ids = Object.keys(s.players), f = setInterval(() => ids.forEach((id, i) => { const p = s.players[id]; list[i].send(JSON.stringify({ t: "i", tp: p.tp, x: p.x, y: p.y, vx: 0, vy: 0, g: 1, k: 1, w: 0, d: [SIM.tileX(p) + (s.time % 3) - 1, SIM.tileY(p) + 1] })); }), 50);
  await new Promise((r) => setTimeout(r, SEC * 1000)); clearInterval(f);
  const sent = [...srv.conns].map((c) => c.sent / SEC / 1024);
  console.log(`${N}人 ${SEC}秒 | 進み ${((s.time - t0) / SEC).toFixed(1)}コマ/秒（60が理想） | 処理 1秒あたり${(srv.load.ms / SEC).toFixed(1)}ms 最悪${srv.load.worst.toFixed(1)}ms | 送信 1人${(sent.reduce((a, b) => a + b, 0) / N).toFixed(1)}KB/秒 最大${Math.max(...sent).toFixed(1)} 合計${(sent.reduce((a, b) => a + b, 0) * 8 / 1024).toFixed(2)}Mbps | 敵${s.mobs.length}`);
  await srv.stop(); fs.rmSync(dir, { recursive: true, force: true }); process.exit(0);
})();
