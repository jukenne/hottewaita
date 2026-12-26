// 通信の遅れをまねする中継。遠い友達の気分を、自分のPCだけで試すための道具（このPCの中だけで動く）
//   node tools/lag.js [片道ms] [ゆらぎms] [ときどき止まるms] [中継するポート] … http://127.0.0.1:8831/ を開く
const net = require("net");
function lagProxy({ to, port = 0, lag = 40, jitter = 20, stall = 0, every = 5000 }) {
  const srv = net.createServer((a) => {
    const b = net.connect(to, "127.0.0.1"); let dead = false;
    const end = () => { dead = true; a.destroy(); b.destroy(); };
    for (const [src, dst, up] of [[a, b, true], [b, a, false]]) {
      const queue = []; let next = 0, pauseAt = Date.now() + every * (0.5 + Math.random());
      src.setNoDelay(true); src.on("error", end); src.on("close", () => setTimeout(end, lag + jitter));
      src.on("data", (d) => {
        // サーバーは「どのアドレスあてか」を調べるので、本物のポートに書きかえる
        if (up && d.subarray(0, 4).toString("latin1") === "GET ") d = Buffer.from(d.toString("latin1").replaceAll(`127.0.0.1:${srv.address().port}`, `127.0.0.1:${to}`), "latin1");
        const now = Date.now(); let at = now + lag + Math.random() * jitter;
        if (stall && now > pauseAt) { at += stall; pauseAt = now + every * (0.5 + Math.random()); }
        next = Math.max(next, at); queue.push(d);   // 列に並べて前から送る（順番が入れかわると、中身が壊れる）
        setTimeout(() => { const first = queue.shift(); if (!dead) dst.write(first); }, next - now);
      });
    }
  });
  return new Promise((ok) => srv.listen(port, "127.0.0.1", () => ok(srv)));
}
module.exports = { lagProxy };
if (require.main === module) {
  const [lag = 40, jitter = 20, stall = 0, to = 8821] = process.argv.slice(2).map(Number);
  lagProxy({ to, port: 8831, lag, jitter, stall }).then(() => console.log(`片道${lag}〜${lag + jitter}ms、ときどき${stall}ms止まる → http://127.0.0.1:8831/`));
}
