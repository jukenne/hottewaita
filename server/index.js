// みんなで遊ぶためのサーバー。外部パッケージは使わない。
//   node server/index.js            … data/config.json の設定で起動（なければ作る）
// 守り: 名簿の友達だけ（Hamachi のとき）／配るのは一覧のファイルだけ／合言葉／別サイトからの接続を断る（Origin・Host）／大きさ・回数・人数の上限
"use strict";
const http = require("http"), net = require("net"), fs = require("fs"), os = require("os"), path = require("path"), crypto = require("crypto");
const ws = require("./ws.js"), SIM = require("../shared/sim.js");
const { createGame } = require("./game.js"), { createStore } = require("./store.js");

const ROOT = path.join(__dirname, "..");
const LIMIT = { bytes: 1024, perSec: 150, conns: 24, hello: 30000, idle: 20000, fails: 5, block: 600000, backlog: 1 << 20 };
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".ttf": "font/ttf", ".png": "image/png", ".txt": "text/plain; charset=utf-8" };

// 配るファイルは起動時に読み、アドレスの完全一致で引く（server/ data/ docs/ などは一覧に無いので届かない）
function readFiles() {
  const map = new Map(), hash = crypto.createHash("sha256");
  for (const dir of ["shared", "js", "css", "assets/fonts", "assets/boss"]) for (const f of fs.readdirSync(path.join(ROOT, dir)).sort()) {
    const type = MIME[path.extname(f)];
    if (!type) continue;
    const data = fs.readFileSync(path.join(ROOT, dir, f));
    hash.update(data); map.set(`/${dir}/${f}`, { type, data });
  }
  const page = fs.readFileSync(path.join(ROOT, "index.html"), "utf8"), build = hash.update(page).digest("hex").slice(0, 12);
  map.set("/", { type: MIME[".html"], data: Buffer.from(page.replace("<body>", `<body data-online="${build}">`)) });   // この印があると、画面側が「みんなで遊ぶ」形になる
  return { map, build };
}

const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";   // 見間違えやすい 0 O 1 I を除く
const makePass = () => Array.from({ length: 8 }, () => LETTERS[crypto.randomInt(LETTERS.length)]).join("");
const digest = (v) => crypto.createHash("sha256").update(v).digest();
const passOk = (v, pass) => typeof v === "string" && v.length <= 40 && crypto.timingSafeEqual(digest(v.trim().toUpperCase()), digest(pass.toUpperCase()));

// 設定。環境変数があればそちらを優先（クラウドへ移すときに、コードを変えずに済むように）
function loadConfig(dir) {
  const file = path.join(dir, "config.json"), base = { bind: "local", port: 8821, pass: makePass() };
  fs.mkdirSync(dir, { recursive: true });
  if (!fs.existsSync(file)) fs.writeFileSync(file, JSON.stringify(base, null, 2));
  const c = { ...base, ...JSON.parse(fs.readFileSync(file, "utf8")) }, env = process.env;
  if (env.HW_BIND) c.bind = env.HW_BIND;
  if (env.HW_PORT) c.port = Number(env.HW_PORT);
  if (env.HW_PASS) c.pass = env.HW_PASS;
  if (typeof c.pass !== "string" || c.pass.length < 6) throw new Error("合言葉（pass）は6文字以上にしてください");
  if (!Number.isInteger(c.port) || c.port < 0 || c.port > 65535) throw new Error("ポート（port）が正しくありません");
  return c;
}
// local = このPCだけ ／ hamachi = Hamachi の相手だけ。家の LAN やインターネット全部に向けて開く設定は作らない
function hostOf(bind) {
  if (bind === "local") return "127.0.0.1";
  if (bind !== "hamachi") throw new Error('bind は "local" か "hamachi" にしてください');
  for (const list of Object.values(os.networkInterfaces())) for (const a of list) if (a.family === "IPv4" && !a.internal && a.address.startsWith("25.")) return a.address;
  throw new Error("Hamachi の IP（25.x.x.x）が見つかりません。Hamachi を起動して接続してから、もう一度");
}

// 友達の名簿 data/friends.txt。1行に1人「25.x.x.x 名前」。# から後ろはメモ
const FRIENDS = "# 入れてよい友達。1行に1人、Hamachi の IP（25. で始まる番号）と名前を書いて保存する。\r\n# サーバーを動かしたままでも、数秒で反映される。\r\n# 例:  25.0.0.0 たろう\r\n";
function readFriends(dir) {
  const file = path.join(dir, "friends.txt"), ips = new Map(), bad = [];
  if (!fs.existsSync(file)) fs.writeFileSync(file, FRIENDS);
  for (const raw of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const line = raw.replace(/^\ufeff/, "").replace(/#.*/, "").trim(), [ip, ...name] = line.split(/[\s,]+/);
    if (!line) continue;
    if (net.isIPv4(ip) && ip.startsWith("25.")) ips.set(ip, name.join(" ")); else bad.push(line.slice(0, 40));
  }
  return { ips, bad };
}

// 同じ世界を2つのサーバーで開くと、保存が打ち消し合って記録が消える。名前つきの通り道を1つ押さえて防ぐ（落ちても自動で外れる）
function lock(dir) {
  const id = "hottewaita-" + crypto.createHash("sha256").update(path.resolve(dir).toLowerCase()).digest("hex").slice(0, 16), srv = net.createServer((c) => c.destroy());
  return new Promise((ok, no) => {
    srv.once("error", () => no(new Error("この世界のサーバーは、もう動いています。先に、もう1つの黒い画面を Ctrl+C で止めてください")));
    srv.listen(process.platform === "win32" ? "\\\\.\\pipe\\" + id : "\0" + id, () => ok(() => new Promise((r) => srv.close(r))));
  });
}

async function start(o) {
  const free = await lock(o.dir);
  try { return await run(o, free); } catch (e) { await free(); throw e; }
}
// allow: 入れてよい IP の一覧（Set か Map）。null なら調べない（このPCだけのとき）
async function run({ dir, bind = "local", port = 0, pass, seed, allow = null, log = () => {} }, free) {
  const store = createStore(dir), old = store.hasOld(), saved = store.load(), { map, build } = readFiles();
  const s = saved ? saved.s : SIM.create(seed === undefined ? crypto.randomInt(1e9) : seed);
  if (saved) {   // 止まっていた間の、放置部屋の稼ぎ
    const min = (Date.now() - saved.at) / 60000;
    for (const id in s.lairs) SIM.offline(s, id, min);
    store.backup();
  }
  const game = createGame(s), host = hostOf(bind), conns = new Set(), fails = new Map();
  let hosts = new Set();
  const HEAD = {
    "Content-Security-Policy": "default-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
    "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "Cache-Control": "no-store",
  };

  const server = http.createServer({ headersTimeout: 10000, requestTimeout: 10000, keepAliveTimeout: 5000 }, (req, res) => {
    if (!hosts.has(req.headers.host)) return void req.socket.destroy();
    const f = (req.method === "GET" || req.method === "HEAD") && map.get((req.url || "").split("?")[0]);
    if (!f) { res.writeHead(404, HEAD); return void res.end(); }
    // フォントは大きい（2MB）うえに変わらないので、ブラウザに覚えてもらう。ほかは、直したらすぐ届くように毎回送る
    res.writeHead(200, { ...HEAD, ...(f.type === MIME[".ttf"] && { "Cache-Control": "max-age=604800" }), "Content-Type": f.type, "Content-Length": f.data.length });
    res.end(req.method === "HEAD" ? undefined : f.data);
  });
  server.maxConnections = 100;
  // 名簿にない相手は、何も返さずに切る。自分のPCだけはいつも入れる
  const plain = (socket) => String(socket.remoteAddress).replace(/^::ffff:/, ""), mayEnter = (ip) => !allow || ip === host || allow.has(ip), told = new Map();
  server.on("connection", (socket) => {
    const ip = plain(socket);
    if (mayEnter(ip)) return;
    socket.destroy();
    if (Date.now() - (told.get(ip) || 0) > 60000 && told.size < 200) { told.set(ip, Date.now()); log(`名簿にない ${ip} を断った。友達なら data\\friends.txt に書き足して保存`); }
  });

  server.on("upgrade", (req, socket) => {
    const ip = String(socket.remoteAddress), key = req.headers["sec-websocket-key"], blocked = () => { const f = fails.get(ip); return !!f && f.until > Date.now(); };
    socket.on("error", () => {});
    const ok = hosts.has(req.headers.host) && req.headers.origin === "http://" + req.headers.host && req.url === "/ws" && conns.size < LIMIT.conns && !blocked()
      && String(req.headers.upgrade).toLowerCase() === "websocket" && req.headers["sec-websocket-version"] === "13" && /^[A-Za-z0-9+/]{22}==$/.test(key || "");
    if (!ok) { log("接続を断った"); return void socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n"); }
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${ws.acceptKey(key)}\r\n\r\n`);
    socket.setNoDelay(true);
    const parse = ws.createParser(LIMIT.bytes);
    let pid = null, closed = false, windowAt = Date.now(), count = 0, seen = Date.now();
    const conn = { sent: 0, ip: plain(socket), drop: () => close(), kick(reason) { send({ t: "bye", reason }); close(); }, beat() { if (Date.now() - seen > LIMIT.idle) close(); else if (!closed) socket.write(ws.encode(9, Buffer.alloc(0))); } };
    conns.add(conn);
    const hello = setTimeout(() => { if (!pid) close(); }, LIMIT.hello);
    function send(msg) {
      if (closed) return;
      if (socket.writableLength > LIMIT.backlog) return close();   // 受け取れていない相手に、ため込み続けない
      const data = ws.encodeText(JSON.stringify(msg)); conn.sent += data.length; socket.write(data);
    }
    function close() {
      if (closed) return;
      closed = true; clearTimeout(hello); conns.delete(conn);
      if (pid && game.leave(pid, send)) log("退出 " + pid);
      socket.end(ws.encodeClose(1000)); setTimeout(() => socket.destroy(), 300).unref();
    }
    function onHello(m) {
      if (m.build !== build) return conn.kick("update");   // 画面側が古い。読み込みなおしてもらう
      if (!passOk(m.pass, pass)) {
        const f = fails.get(ip) || { n: 0, until: 0 };
        if (++f.n >= LIMIT.fails) { f.n = 0; f.until = Date.now() + LIMIT.block; log("合言葉のまちがいが続いたので10分止める"); }
        fails.set(ip, f);
        return conn.kick("pass");
      }
      fails.delete(ip);
      const r = game.join(m.name, typeof m.key === "string" ? m.key.slice(0, 40) : "", send);
      if (r.error) return conn.kick(r.error);
      pid = r.pid; send.kick = conn.kick; log("参加 " + pid);
      if (r.old && r.old.send.kick) r.old.send.kick("elsewhere");
    }
    socket.on("data", (chunk) => {
      if (closed) return;
      try {
        const r = parse(chunk);
        if (r.error) return close();
        for (const f of r.frames) {
          if (closed) return;
          seen = Date.now();
          if (seen - windowAt >= 1000) { windowAt = seen; count = 0; }
          if (++count > LIMIT.perSec) return close();
          if (f.op === 8) return close();
          if (f.op === 9) socket.write(ws.encode(10, f.data));
          if (f.op !== 1) continue;
          const m = JSON.parse(f.data.toString("utf8"));
          if (!m || typeof m !== "object") return close();
          if (!pid) { if (m.t === "hello") onHello(m); }
          else if (m.t === "i") game.input(pid, m);
          else if (m.t === "a") game.act(pid, m);
          else if (m.t === "p" && Number.isFinite(m.c)) send({ t: "p", c: m.c });   // 応答の速さを測る
        }
      } catch (e) { log("変なデータで切断: " + e.message); close(); }   // 1人の変なデータで全体を止めない
    });
    socket.on("end", close); socket.on("close", close);
  });

  await new Promise((ok, no) => { server.once("error", no); server.listen(port, host, ok); });
  const at = server.address().port;
  hosts = new Set([`${host}:${at}`]); if (host === "127.0.0.1") hosts.add(`localhost:${at}`);

  // 1秒に60回進める。タイマーは正確でないので、たまった時間の分だけ進める
  let last = performance.now(), acc = 0; const load = { ms: 0, steps: 0, worst: 0, late: 0 };
  const loop = setInterval(() => {
    const now = performance.now();
    acc += now - last; last = now;
    if (acc > 500) { load.late++; acc = 500; }
    for (; acc >= 1000 / 60; acc -= 1000 / 60) game.step();
    const used = performance.now() - now; load.ms += used; load.worst = Math.max(load.worst, used);
  }, 8);
  const save = () => { try { store.save(s); } catch (e) { log("保存に失敗: " + e.message); } };
  const timers = [loop, setInterval(save, 30000), setInterval(() => store.backup(), 1800000), setInterval(() => conns.forEach((c) => c.beat()), 5000)];
  save();
  if (old) log("世界が広くなったので、新しい世界で始めた。前の世界は data\\world.json にそのまま残してある");
  return {
    url: `http://${host}:${at}/`, build, game, load, conns, save,
    setAllow(list) { allow = list; for (const c of conns) if (!mayEnter(c.ip)) c.drop(); },
    async stop() { timers.forEach(clearInterval); conns.forEach((c) => c.kick("stop")); save(); server.closeAllConnections(); await new Promise((ok) => server.close(ok)); await free(); },
  };
}

module.exports = { start, loadConfig, readFriends, LIMIT };

if (require.main === module) {
  const dir = process.env.HW_DATA || path.join(ROOT, "data");
  (async () => {
    const c = loadConfig(dir), stamp = () => new Date().toLocaleTimeString("ja-JP");
    const open = c.bind === "hamachi", log = (m) => console.log(stamp(), m), first = open ? readFriends(dir) : null;
    const srv = await start({ dir, ...c, allow: first && first.ips, log });
    const tell = (f) => { log(`入れる友達 ${f.ips.size}人` + (f.ips.size ? "：" + [...f.ips].map(([ip, n]) => n || ip).join("、") : "（data\\friends.txt に友達の IP を書くと入れる）")); for (const b of f.bad) log("friends.txt の読めない行: " + b); };
    console.log(`\n  Strata サーバー\n\n  遊ぶ場所  ${srv.url}   ${c.bind === "local" ? "（このPCだけ）" : "（Hamachi の友達も入れる）"}\n  合言葉    ${c.pass}\n\n  止めるときは Ctrl+C（世界は30秒ごとと、止めるときに保存）\n`);
    if (open) { tell(first); fs.watchFile(path.join(dir, "friends.txt"), { interval: 2000 }, () => { try { const f = readFriends(dir); srv.setAllow(f.ips); tell(f); } catch (e) { log("friends.txt を読めなかった: " + e.message); } }); }
    let ending = false;
    const end = async () => { if (ending) return; ending = true; console.log("保存して止めます"); await srv.stop(); process.exit(0); };
    process.on("SIGINT", end); process.on("SIGTERM", end); process.on("SIGHUP", end); process.on("SIGBREAK", end);
  })().catch((e) => { console.error("\n起動できませんでした: " + e.message + "\n"); process.exitCode = 1; });
}
