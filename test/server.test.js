const test = require("node:test"), assert = require("node:assert"), fs = require("fs"), os = require("os"), path = require("path"), http = require("http");
const WD = require("../shared/world.js"), SIM = require("../shared/sim.js"), { start, readFriends } = require("../server/index.js"), { cleanName } = require("../server/game.js");
const { TILE, T, idx } = WD, PASS = "TESTPASS", wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, what) { for (let i = 0; i < 300; i++) { const v = fn(); if (v) return v; await wait(10); } throw new Error("待っても起きなかった: " + (what || fn)); }
const tmp = (t) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), "hw-")); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; };
async function up(t, dir, seed = 1) { const srv = await start({ dir: dir || tmp(t), pass: PASS, seed }); let off = false; srv.end = async () => { if (!off) { off = true; await srv.stop(); } }; t.after(srv.end); return srv; }
// 本物の通信でつなぐ、画面なしの遊び手
function client(srv, name, o = {}) {
  const url = srv.url.replace("http", "ws") + (o.path || "ws"), c = { all: [], own: null, last: null, ev: [], closed: false, n: 0 };
  c.ws = new WebSocket(url, { headers: { origin: o.origin || srv.url.slice(0, -1) } });
  c.send = (m) => c.ws.send(typeof m === "string" ? m : JSON.stringify(m));
  c.act = (k, ...a) => c.send({ t: "a", n: ++c.n, k, a });
  c.at = (m = {}) => { const p = srv.game.s.players[c.id]; c.send({ t: "i", tp: p.tp, x: p.x, y: p.y, vx: 0, vy: 0, g: 1, k: 0, w: 0, d: 0, ...m }); };
  c.ws.onopen = () => { if (!o.silent) c.send({ t: "hello", build: o.build || srv.build, key: o.key || "k-" + name, name, pass: o.pass || PASS }); };
  c.ws.onclose = c.ws.onerror = () => { c.closed = true; };
  c.ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.t === "welcome") { c.hi = m; c.id = m.id; } if (m.t === "bye") c.bye = m.reason; if (m.t === "s") { c.last = m; if (m.own) c.own = m.own; if (m.ev) c.ev.push(...m.ev); if (m.tl) c.all.push(...m.tl); } };
  return c;
}
const joined = async (srv, name, o) => { const c = client(srv, name, o); await until(() => c.last && c.own, name + " の参加"); return c; };

test("2人が同じ世界に入り、片方が掘った穴・動いた位置・名前がもう片方にとどく", async (t) => {
  const srv = await up(t), a = await joined(srv, "あき"), b = await joined(srv, "ぼぶ"), s = srv.game.s;
  assert.strictEqual(a.hi.tiles, b.hi.tiles); assert.strictEqual(a.hi.tiles.length, WD.W * WD.H); assert.notStrictEqual(a.id, b.id);
  assert.deepStrictEqual(b.last.ps.map((p) => p[1]).sort(), ["あき", "ぼぶ"]);
  const p = s.players[a.id], x = SIM.tileX(p) + 1; let y = SIM.tileY(p); while (s.tiles[idx(x, y)] === T.AIR) y++;
  const dig = setInterval(() => a.at({ d: [x, y] }), 50); await until(() => b.all.some(([i, k]) => i === idx(x, y) && k === T.AIR), "穴"); clearInterval(dig);
  await wait(300); const to = p.x + 20; a.at({ x: to, k: 1 }); await until(() => { const q = b.last.ps.find((r) => r[0] === a.id); return Math.abs(q[2] - to) < 1 && q[4] === 1; }, "位置");
  assert.ok(!JSON.stringify(b.last).includes("k-あき") && !JSON.stringify([b.hi, b.last]).includes('"slots"'));   // 人の秘密の鍵や持ち物は配らない
});
test("持ち物・作る・置くはサーバーが決め、返事に通し番号が付く。だめな操作も返事は来る", async (t) => {
  const srv = await up(t), a = await joined(srv, "あき"), s = srv.game.s, p = s.players[a.id]; SIM.give(p, "soil", 30); SIM.give(p, "neba", 10);
  a.act("craft", "bench"); await until(() => a.own.ack === 1 && a.own.slots.some((c) => c && c.k === "bench"));
  a.act("move", "s9", "s0", 5); await until(() => a.own.ack === 2); assert.deepStrictEqual(a.own.slots[0], { k: "soil", n: 5 });
  a.act("move", "s30", "s0", 5); await until(() => a.own.ack === 3); a.act("craft", "w3a"); await until(() => a.own.ack === 4); assert.strictEqual(SIM.count(p, "w3a"), 0);
  let x = SIM.tileX(p) + 1, y = SIM.tileY(p); while (WD.isSolid(s.tiles[idx(x, y)])) y--; while (s.tiles[idx(x, y + 1)] === T.AIR) y++;
  a.act("place", x, y, "bench", 1); await until(() => a.all.some(([i, k]) => i === idx(x, y) && k === T.BENCH));
});
test("守り：合言葉・別サイト・古い画面・黙ったままの接続・知らない場所は断る", async (t) => {
  const srv = await up(t);
  const no = async (o, why) => { const c = client(srv, "だれか", o); await until(() => c.closed); assert.strictEqual(c.bye, why); assert.ok(!c.hi); };
  await no({ pass: "WRONG" }, "pass"); await no({ build: "old" }, "update"); await no({ origin: "http://evil.example" }); await no({ path: "admin" });
  const get = (p, host) => new Promise((ok) => http.get(srv.url + p, { headers: host ? { host } : {} }, (r) => { r.resume(); ok([r.statusCode, r.headers]); }).on("error", () => ok([0])));
  assert.strictEqual((await get(""))[0], 200); assert.match((await get(""))[1]["content-security-policy"], /default-src 'self'/); assert.strictEqual((await get("js/main.js"))[0], 200); assert.strictEqual((await get("assets/boss/hanabishi.png"))[1]["content-type"], "image/png");
  for (const p of ["server/index.js", "data/config.json", "data/world.json", "../CLAUDE.md", "js/%2e%2e/CLAUDE.md", "js/", "CLAUDE.md", ".git/config"]) assert.strictEqual((await get(p))[0], 404, p);
  assert.strictEqual((await get("", "evil.example"))[0], 0);
  for (let i = 0; i < 4; i++) await no({ pass: "WRONG" }, "pass");
  await no({});   // 5回まちがえたので、正しい合言葉でもしばらく入れない
});
test("変なデータを送った人だけが切れ、ほかの人と世界は動き続ける", async (t) => {
  const srv = await up(t), ok = await joined(srv, "ふつう"), s = srv.game.s;
  for (const [i, bad] of ["{", "null", "x".repeat(5000)].entries()) { const c = await joined(srv, "変" + i); c.send(bad); await until(() => c.closed, "切断"); }
  const c = await joined(srv, "いろいろ"), p = s.players[c.id], before = { x: p.x, y: p.y };
  for (const m of [{ x: "1" }, { x: null }, { x: -5 }, { y: 1e9 }, { vx: "a" }, { d: ["a", {}] }, { d: [1e9, -1] }, { x: 500 * TILE }]) c.at(m);
  for (const a of [["move"], ["move", ["s9"], "s1", 1], ["move", "s9", "s1", 1e99], ["craft", ["plat"]], ["craft", "constructor"], ["place", 1.5, 2, "soil", 0], ["place", 1, 2, "__proto__", "x"], ["nazo"], ["constructor"], ["takeAll"], ["upgrade"], ["equip", {}]]) c.act(...a);
  c.send({ t: "a", n: "x", k: "move", a: 3 }); c.send({ t: "nazo" }); c.send("5".length ? "[]" : ""); await wait(300);
  assert.ok(!c.closed); assert.ok(Math.abs(p.x - before.x) < 2); assert.strictEqual(p.slots.filter(Boolean).length, 0);
  const at = ok.last.time; await wait(200); assert.ok(ok.last.time > at); for (let i = 0; i < 400; i++) c.at(); await until(() => c.closed, "送りすぎで切断"); assert.ok(!ok.closed);
});
test("名前：同じ名前はいま遊んでいたら断り、いなければ続き。同じブラウザなら入れかわる", async (t) => {
  const srv = await up(t), a = await joined(srv, "Aki"), s = srv.game.s; SIM.give(s.players[a.id], "copper", 7); s.players[a.id].hp = 3;
  const x = client(srv, "ＡＫＩ", { key: "べつの人" }); await until(() => x.bye); assert.strictEqual(x.bye, "taken");
  const again = await joined(srv, "Aki"); await until(() => a.bye); assert.strictEqual(a.bye, "elsewhere"); assert.strictEqual(again.id, a.id); await wait(100); assert.ok(s.players[a.id]);   // 古い接続の片づけで消えない
  again.ws.close(); await until(() => !s.players[a.id]); assert.ok(s.away[a.id]);
  const other = await joined(srv, "aki", { key: "べつのPC" }); assert.strictEqual(other.id, a.id); assert.ok(other.own.slots.some((c) => c && c.k === "copper" && c.n === 7));
  assert.strictEqual(cleanName("  a\u202eb\u200b \n c "), "ab c"); for (const v of ["", "   ", "12345678901", 5, null, "\u0000"]) assert.strictEqual(cleanName(v), "");
  assert.strictEqual(cleanName("<b>x</b>"), "<b>x</b>");
});
test("止めても世界が残り、止まっていた間も放置部屋が稼ぐ。壊れたセーブは上書きしない", async (t) => {
  const dir = tmp(t), one = await up(t, dir), a = await joined(one, "あき"), s = one.game.s; SIM.give(s.players[a.id], "yami", 5); s.tiles[idx(3, 40)] = T.PLAT;
  s.tiles[idx(40, 40)] = T.CORE; s.lairs[a.id] = { owner: a.id, x: 40, y: 40, level: 1, acc: 0, born: s.time - 18000, chest: new Array(9).fill(null), log: Array.from({ length: 100 }, () => ({ t: s.time, k: "neba", n: 1 })), view: null }; SIM.refresh(s);
  await one.end(); const f = path.join(dir, "world2.json"), box = JSON.parse(fs.readFileSync(f)); box.at -= 3600000; fs.writeFileSync(f, JSON.stringify(box));
  const two = await up(t, dir), b = await joined(two, "あき"); assert.strictEqual(b.id, a.id); assert.strictEqual(two.game.s.tiles[idx(3, 40)], T.PLAT); assert.ok(b.own.slots.some((c) => c && c.k === "yami"));
  assert.ok(b.own.chest[0].n > 1000 || b.own.chest[1], "1時間で約1200こ"); await two.end();
  fs.writeFileSync(f, "{こわれた"); await assert.rejects(start({ dir, pass: PASS })); assert.strictEqual(fs.readFileSync(f, "utf8"), "{こわれた"); assert.ok(fs.existsSync(path.join(dir, "world2-backup-1.json")));
});
test("鉱石は15分後、近くに人がいなければ復活する", () => {
  const s = SIM.create(1), p = SIM.join(s, "a"), i = s.tiles.indexOf(T.COPPER), x = i % WD.W, y = Math.floor(i / WD.W); s.tiles[i] = T.AIR; p.inv = 1e9;
  s.regrow.push({ x, y, t: T.COPPER, at: SIM.TUNE.regrow }); s.time = SIM.TUNE.regrow; p.x = x * TILE + 2; p.y = y * TILE; for (let k = 0; k < 120; k++) SIM.step(s, {}); assert.strictEqual(s.tiles[i], T.AIR);
  SIM.leave(s, "a"); for (let k = 0; k < 120; k++) SIM.step(s, {}); assert.strictEqual(s.tiles[i], T.COPPER); assert.strictEqual(s.regrow.length, 0);
});
test("画面側：届いた世界が1人用と同じ形に組み上がり、移動は手もとで進み、操作の途中に届いた古い持ち物では戻らない", async (t) => {
  const srv = await up(t), vm = require("vm"), sent = [], store = {}; let world = null, id = "";
  class Sock extends WebSocket { constructor(u) { super(u, { headers: { origin: srv.url.slice(0, -1) } }); } send(d) { sent.push(JSON.parse(d)); super.send(d); } }
  const box = { document: { body: { dataset: { online: srv.build } } }, location: { host: new URL(srv.url).host }, localStorage: { getItem: (k) => store[k] || null, setItem: (k, v) => { store[k] = v; } }, WebSocket: Sock, crypto: globalThis.crypto, performance, setTimeout: () => 0, clearTimeout() {}, HWRender: { cam: {} } }; box.window = box; vm.createContext(box);
  for (const f of ["shared/world.js", "shared/sim.js", "js/net.js"]) vm.runInContext(fs.readFileSync(path.join(__dirname, "..", f), "utf8"), box, f);
  box.HWNet.join("あき", PASS, { welcome: (s, i) => { world = s; id = i; }, lost() {}, refused(r) { throw new Error(r); } }); await until(() => box.HWNet.live);
  const s = srv.game.s, p = s.players[id], mine = world.players[id]; p.inv = 1e9; for (const k of ["soil", "copper"]) SIM.drop(s, k, 2, p.x + 90, p.y); SIM.give(p, "soil", 40);
  await until(() => world.drops.length === 2 && mine.slots[9]); for (let i = 0; i < 40; i++) { box.HWNet.tick({}); await wait(5); }
  assert.deepStrictEqual([...world.drops].map((d) => d.k).sort(), ["copper", "soil"]);   // 種類が動きの計算で壊れない
  for (const m of [...world.mobs, ...world.drops]) assert.ok(Number.isFinite(m.x + m.y) && m.w && m.h); assert.strictEqual(mine.name, "あき");
  const x = mine.x; for (let i = 0; i < 40; i++) { box.HWNet.tick({ left: true }); await wait(10); } assert.ok(mine.x < x - 20, "手もとで動く"); await until(() => Math.abs(p.x - mine.x) < 8, "サーバーに届く"); assert.strictEqual(p.tp, mine.tp);
  for (let i = 0; i < 6; i++) { const [a, b] = i % 2 ? ["s0", "s9"] : ["s9", "s0"]; box.HWNet.act("move", [a, b, 40]); box.HWSim.move(world, id, a, b, 40); assert.ok(mine.slots[i % 2 ? 9 : 0]); await wait(15); assert.ok(mine.slots[i % 2 ? 9 : 0], "一瞬もどった"); }
  await wait(150); assert.deepStrictEqual(JSON.parse(JSON.stringify(mine.slots)), JSON.parse(JSON.stringify(p.slots)));
  SIM.teleport(p, 100, 100); await until(() => mine.tp === p.tp); assert.strictEqual(mine.x, 100);
});
test("名簿：載っていない相手は何も返さず切る。名簿は動かしたまま変えられ、外した人はすぐ切れる。読めない行は無視", async (t) => {
  const dir = tmp(t), srv = await start({ dir, pass: PASS, seed: 1, allow: new Map() }), at = new URL(srv.url); t.after(() => srv.stop());
  // 127.0.0.2 も自分のPCなので、「別の相手」のかわりに使える
  const get = (localAddress) => new Promise((ok) => http.get({ host: at.hostname, port: at.port, localAddress, agent: false }, (r) => { r.resume(); ok(r.statusCode); }).on("error", () => ok("切れた")));
  assert.strictEqual(await get("127.0.0.1"), 200); assert.strictEqual(await get("127.0.0.2"), "切れた");
  srv.setAllow(new Map([["127.0.0.2", "たろう"]])); assert.strictEqual(await get("127.0.0.2"), 200); assert.strictEqual(await get("127.0.0.3"), "切れた");
  const sock = require("net").connect({ host: at.hostname, port: at.port, localAddress: "127.0.0.2" }); let shut = false; sock.on("close", () => { shut = true; }).on("error", () => {}).resume();
  sock.write(`GET /ws HTTP/1.1\r\nHost: ${at.host}\r\nOrigin: ${at.origin}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: ${Buffer.alloc(16).toString("base64")}\r\n\r\n`);
  await until(() => srv.conns.size === 1); srv.setAllow(new Map()); await until(() => shut, "外したら切れる");
  assert.strictEqual(readFriends(dir).ips.size, 0);   // 最初に作る見本の行は、# が付いているので入らない
  fs.writeFileSync(path.join(dir, "friends.txt"), "\ufeff25.1.2.3 たろう\r\n# 25.9.9.9\r\n 25.4.5.6\t# メモ\r\n192.168.0.5 LAN\r\n25.1.2 だめ\r\n0.0.0.0\r\n");
  const f = readFriends(dir); assert.deepStrictEqual([...f.ips], [["25.1.2.3", "たろう"], ["25.4.5.6", ""]]); assert.strictEqual(f.bad.length, 3);
});
test("同じ世界のサーバーは2つ同時に動かせない。止めれば、また動かせる", async (t) => {
  const dir = tmp(t), one = await up(t, dir); await assert.rejects(start({ dir, pass: PASS }), /もう動いています/); await one.end(); const two = await up(t, dir); await two.end();
});
test("位置：一瞬とまってまとめて届いた移動は通し、速すぎる移動は押し戻す", async (t) => {
  const srv = await up(t), a = await joined(srv, "あき"), s = srv.game.s, p = s.players[a.id]; p.inv = 1e9; const tp = p.tp, y = p.y - 40, x = p.x;
  a.at({ y }); for (let i = 1; i <= 8; i++) a.at({ x: x + (i % 2) * 28, y }); await until(() => p.x === x && p.y === y && srv.game.s.time > 0); await wait(100); assert.strictEqual(p.tp, tp);
  for (let i = 0; i < 40; i++) a.at({ x: x + (i % 2 ? 0 : 60), y }); await until(() => p.tp > tp, "速すぎ");
});
test("チェスト：開いた人にだけ中身が届き、片方が入れた物をもう片方が取れる。同時に取っても増えない", async (t) => {
  const srv = await up(t), a = await joined(srv, "あき"), b = await joined(srv, "ぼぶ"), s = srv.game.s, p = s.players[a.id], q = s.players[b.id]; p.inv = q.inv = 1e9; SIM.give(p, "chest", 1); SIM.give(p, "neba", 30);
  let x = SIM.tileX(p) + 1, y = SIM.tileY(p); while (WD.isSolid(s.tiles[idx(x, y)])) y--; while (s.tiles[idx(x, y + 1)] === T.AIR) y++; const i = idx(x, y);
  a.act("place", x, y, "chest", 9); await until(() => s.chests[i]); a.act("open", i); a.act("quick", "s10", i); await until(() => a.own.box && a.own.box.slots[0]); assert.strictEqual(a.own.box.slots[0].n, 30); assert.ok(!b.own.box);
  b.act("open", i); await until(() => b.own.box && b.own.box.slots[0]); a.act("takeAll", i); b.act("takeAll", i); await until(() => !a.own.box.slots[0] && !b.own.box.slots[0]); assert.strictEqual(SIM.count(p, "neba") + SIM.count(q, "neba"), 30);
  b.act("open", null); await until(() => b.own.box === null); for (const v of ["x", -1, 1e9, {}, 1.5]) { b.act("open", v); b.act("stash", v); b.act("takeAll", v); b.act("use", v); } await until(() => b.own.ack === b.n); assert.ok(!b.closed);
});
test("宝箱と整理：宝箱は人ごと。あけた人にだけ中身と「あけた」印が届き、ほかの人は同じ宝箱をあけられる。整理もサーバーに残る", async (t) => {
  const srv = await up(t, tmp(t)), a = await joined(srv, "あき"), b = await joined(srv, "ぼぶ"), s = srv.game.s, p = s.players[a.id], i = s.treasure[0], x = i % WD.W, y = Math.floor(i / WD.W); p.inv = 1e9; p.opened = 3; SIM.teleport(p, x * 16 + 2, y * 16 + 1); await until(() => a.last.tp === p.tp);
  for (const v of ["x", -1, {}, null]) a.act("loot", v, y); a.act("loot", x, y); await until(() => a.own.slots.some((c) => c && c.k === "xhome")); assert.strictEqual(s.tiles[i], T.TREASURE); await until(() => a.own.looted && a.own.looted[i]); await until(() => a.ev.some((e) => e.type === "loot" && e.k === "xhome")); assert.ok(!b.ev.some((e) => e.type === "loot"));
  const q = s.players[b.id]; q.inv = 1e9; SIM.teleport(q, x * 16 + 2, y * 16 + 1); await until(() => b.last.tp === q.tp); b.act("loot", x, y); await until(() => b.own.looted && b.own.looted[i]); assert.ok(q.did.loot);
  a.act("equip", "s" + p.slots.findIndex((c) => c && c.k === "xhome")); await until(() => a.own.gear.acc1 === "xhome"); p.slots[30] = { k: "soil", n: 3 }; p.slots[20] = { k: "soil", n: 4 }; a.act("sort", null); await until(() => a.own.ack === a.n); assert.ok(p.slots.slice(9).some((c) => c && c.k === "soil" && c.n >= 7)); assert.ok(!p.slots[30]);
});
test("ボス：来た・たおした は遠くの人にも届き、弾と動きは近くの人にだけ。前の広さの世界には触らない", async (t) => {
  const dir = tmp(t), old = path.join(dir, "world.json"); fs.writeFileSync(old, "前の世界"); const srv = await up(t, dir), a = await joined(srv, "あき"), b = await joined(srv, "ぼぶ"), s = srv.game.s, p = s.players[a.id], q = s.players[b.id]; p.inv = q.inv = 1e9;
  require("../tools/boss.js").put(s, p, "hanabishi"); SIM.give(p, "hanabi", 1); await until(() => a.last.tp === p.tp); a.act("use", "s9"); await until(() => [a, b].every((c) => c.ev.some((e) => e.type === "bossCome")));
  await until(() => a.last.ms.some((m) => m[1] === "hanabishi" && m[12] === "tell") && a.last.ss.length >= 0, "予告"); await until(() => a.last.ss.length > 0, "弾"); assert.strictEqual(b.last.ss.length, 0);
  const m = s.mobs.find((x) => x.kind === "hanabishi"); m.hp = 1; p.x = m.x; await until(() => { p.x = m.x; p.y = m.y; return !s.mobs.includes(m); }); await until(() => [a, b].every((c) => c.ev.some((e) => e.type === "bossDown"))); await until(() => a.own.beat.hanabishi === 1);
  assert.ok(!b.ev.some((e) => e.type === "prize")); await srv.end(); assert.strictEqual(fs.readFileSync(old, "utf8"), "前の世界"); assert.ok(fs.existsSync(path.join(dir, "world2.json")));
});
test("エンチャント：台の近くでの付け替えはサーバーが決め、経験値とエンチャントが本人に届く。変な指示は何もしない", async (t) => {
  const srv = await up(t), a = await joined(srv, "あき"), s = srv.game.s, p = s.players[a.id]; p.unlocked = true; p.xp = 9999;
  SIM.giveItem(p, { k: "w1a", n: 1 }); SIM.giveItem(p, { k: "w1b", n: 1, e: ["sharp2"] }); SIM.give(p, "etable", 1);
  let x = SIM.tileX(p) + 1, y = SIM.tileY(p); while (WD.isSolid(s.tiles[idx(x, y)])) y--; while (s.tiles[idx(x, y + 1)] === T.AIR) y++;
  a.act("place", x, y, "etable", 9); await until(() => a.all.some(([i, k]) => i === idx(x, y) && k === T.ETABLE));
  const A = "s" + p.slots.findIndex((c) => c && c.k === "w1a"), B = "s" + p.slots.findIndex((c) => c && c.k === "w1b");
  for (const bad of [[A, "nope"], [A, [[B, 5]]], [A, [[B, "sharp2"], [B, "sharp2"], [B, "sharp2"], [B, "sharp2"]]], [A, "x".repeat(99)]]) a.act("transfer", ...bad);
  a.act("transfer", A, [[B, "sharp2"]]); await until(() => a.own.ack === 6 && a.own.slots.some((c) => c && c.k === "w1a" && c.e && c.e[0] === "sharp2"), "付け替え");
  assert.strictEqual(a.own.xp, 9999 - SIM.TUNE.ench.base - SIM.ENCH.sharp2.cost); assert.ok(!a.own.slots.some((c) => c && c.k === "w1b"));
});
test("作業台：みんなで遊ぶときも、まわりのチェストの中身で作れる。中身の数は本人に届き、二重に使われない", async (t) => {
  const srv = await up(t, tmp(t)), a = await joined(srv, "あき"), b = await joined(srv, "ぼぶ"), s = srv.game.s, p = s.players[a.id], q = s.players[b.id]; p.inv = q.inv = 1e9;
  let x = SIM.tileX(p), y = SIM.tileY(p); while (s.tiles[idx(x, y + 1)] === T.AIR) y++;
  s.tiles[idx(x + 1, y)] = T.BENCH; const ci = idx(x + 4, y); s.tiles[ci] = T.CHEST; s.chests[ci] = [{ k: "plank", n: 5 }, ...new Array(19).fill(null)];
  SIM.teleport(q, p.x, p.y); await until(() => a.own && a.own.stock && a.own.stock.count.plank === 5); await until(() => b.own && b.own.stock && b.own.stock.count.plank === 5);
  for (let i = 0; i < 3; i++) { a.act("craft", "chair"); b.act("craft", "chair"); }   // いす＝木材2。チェストの5こで2つまで
  await until(() => a.own.ack === a.n && b.own.ack === b.n);
  assert.strictEqual(SIM.count(p, "chair") + SIM.count(q, "chair"), 0, "いすは木材から作る");
  s.chests[ci][0] = { k: "wood", n: 5 }; await until(() => a.own.stock.count.wood === 5);
  for (let i = 0; i < 3; i++) { a.act("craft", "chair"); b.act("craft", "chair"); }
  await until(() => a.own.ack === a.n && b.own.ack === b.n); await until(() => SIM.count(p, "chair") + SIM.count(q, "chair") === 2);
  await wait(200); assert.strictEqual(SIM.count(p, "chair") + SIM.count(q, "chair"), 2); assert.strictEqual(s.chests[ci][0].n, 1);
});
