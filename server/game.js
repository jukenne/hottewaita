// みんなで遊ぶ世界。だれが何をしたかを受け取って進め、1人ずつに「いま見える分」を配る。
// 通信のことは知らない（send という関数だけを受け取る）ので、テストからそのまま動かせる
"use strict";
const WD = require("../shared/world.js"), SIM = require("../shared/sim.js");
const { TILE, W, H, idx, blocksPeople, get } = WD;

const SEND_EVERY = 3;                          // 3/60秒ごと＝1秒に20回配る
const VIEW = { x: 27 * TILE, y: 18 * TILE };   // この範囲の敵・落とし物・出来事だけを配る（画面は 40×22 マス）
const MAX_ONLINE = 10, MAX_PEOPLE = 40, IDLE = 90;
const PRIVATE = new Set(["found", "unlock", "wave", "waveEnd", "coreUp", "craft", "tooHard", "wake", "full", "pick", "equip", "notEmpty", "prize", "enchant", "lootLater", "lootBack", "loot"]);   // 本人だけに見せる知らせ
const NEWS = new Set(["bossCome", "bossDown", "bossGone"]);   // どこにいても、全員にとどく知らせ
const GUESSED = new Set(["move", "quick", "takeAll", "equip", "stash", "sort"]);   // 画面側が先に動かしておく操作（知らせも画面側で出ている）
const ROOM = 600;   // 動いてよい距離のたくわえ（ドット）。時間でたまり、動いた分だけ減る。通信が一瞬止まって、位置がまとめて届いても押し戻さない
const r1 = (v) => Math.round(v * 10) / 10;

// 名前：見えない文字や向きを変える文字を除き、1〜10文字。だめなら ""
const BAD = [[0, 0x1f], [0x7f, 0x9f], [0xad, 0xad], [0x200b, 0x200f], [0x2028, 0x202e], [0x2060, 0x206f], [0x3164, 0x3164], [0xd800, 0xdfff], [0xfeff, 0xfeff], [0xfff0, 0xffff]];
function cleanName(raw) {
  if (typeof raw !== "string" || raw.length > 100) return "";
  const s = [...raw.normalize("NFC")].filter((c) => !BAD.some(([a, b]) => c.codePointAt(0) >= a && c.codePointAt(0) <= b)).join("").replace(/\s+/g, " ").trim();
  return [...s].length <= 10 ? s : "";
}
const sameName = (a, b) => String(a).normalize("NFKC").toLowerCase() === String(b).normalize("NFKC").toLowerCase();

function createGame(s) {
  const conns = new Map();   // 世界での呼び名(p1 など) → { send, input, ... }
  for (const id of Object.keys(s.players)) { delete s.players[id].remote; SIM.leave(s, id); }   // 起動した時点では、だれもいない
  s.dirty = [];
  let lairs = "";

  // 同じ名前なら同じキャラの続き（ブラウザやPC、接続先が変わっても続けられるように。合言葉を知る身内だけの前提）
  function join(name, key, send) {
    name = cleanName(name);
    if (!name) return { error: "name" };
    const all = [...Object.entries(s.players), ...Object.entries(s.away)], hit = all.find(([, p]) => sameName(p.name, name));
    let pid = hit && hit[0], old = pid && conns.get(pid);
    if (old && old.key !== key) return { error: "taken" };   // いま遊んでいる人の名前では入れない
    if (!old && conns.size >= MAX_ONLINE) return { error: "full" };
    if (!pid) {
      if (all.length >= MAX_PEOPLE) return { error: "full" };
      let n = 1; while (s.players["p" + n] || s.away["p" + n]) n++;
      pid = "p" + n;
    }
    const p = SIM.join(s, pid);
    p.name = name; p.remote = true; p.tp = (p.tp || 0) + 1;
    const c = { pid, key, send, input: {}, last: s.time, ack: 0, ev: [], me: "", posAt: s.time, room: ROOM };
    conns.set(pid, c);
    send({ t: "welcome", id: pid, world: s.world, time: s.time, tiles: s.tiles.map((t) => String.fromCharCode(48 + t)).join(""), ground: s.ground, home: s.home, lairs: lairList() });
    return { pid, old };
  }
  function leave(pid, send) {
    const c = conns.get(pid);
    if (!c || (send && c.send !== send)) return false;   // 入り直したあとの、古い接続の片づけ
    conns.delete(pid);
    delete s.players[pid].remote;
    SIM.leave(s, pid);
    return true;
  }

  const lairList = () => Object.values(s.lairs).map((l) => ({ owner: l.owner, name: (s.players[l.owner] || s.away[l.owner] || {}).name || "", x: l.x, y: l.y, level: l.level }));

  // 操作の状態（1秒に20回届く）。位置は本人のPCの計算を信じるが、壁の中と速すぎる移動だけは押し戻す
  function input(pid, m) {
    const c = conns.get(pid), p = s.players[pid];
    if (!c || !p) return;
    const d = Array.isArray(m.d) && Number.isInteger(m.d[0]) && Number.isInteger(m.d[1]) ? { x: m.d[0], y: m.d[1] } : null;
    c.input = { left: m.k === -1, right: m.k === 1, warp: m.w === 1, dig: d }; c.last = s.time;
    if (m.tp !== p.tp || p.down) return;   // 瞬間移動の前に送られた、古い位置
    if (![m.x, m.y, m.vx, m.vy].every(Number.isFinite)) return;
    const way = Math.hypot(m.x - p.x, m.y - p.y);
    c.room = Math.min(ROOM, c.room + (s.time - c.posAt) * 10); c.posAt = s.time;
    const far = way > c.room;
    if (far || m.x < 0 || m.y < 0 || m.x > W * TILE - p.w || m.y > H * TILE - p.h || blocksPeople(get(s.tiles, Math.floor((m.x + 6) / TILE), Math.floor((m.y + 7) / TILE)))) { p.tp++; return; }
    c.room -= way;
    p.x = m.x; p.y = m.y; p.vx = Math.max(-8, Math.min(8, m.vx)); p.vy = Math.max(-10, Math.min(10, m.vy)); p.ground = m.g === 1;
    if (m.k === 1 || m.k === -1) p.dir = m.k;
  }

  // 1回きりの操作。n は通し番号で、返事に付けて返す（画面側が「どこまで反映されたか」を知るため）
  const isStr = (...a) => a.every((v) => typeof v === "string" && v.length < 16);
  const ACTS = {
    move: (id, a) => isStr(a[0], a[1]) && SIM.move(s, id, a[0], a[1], a[2]),
    quick: (id, a) => isStr(a[0]) && SIM.quick(s, id, a[0], a[1]),
    equip: (id, a) => isStr(a[0]) && SIM.equip(s, id, a[0]),
    takeAll: (id, a) => SIM.takeAll(s, id, a[0]),
    stash: (id, a) => SIM.stash(s, id, a[0]),
    sort: (id, a) => SIM.sort(s, id, a[0]),
    loot: (id, a) => SIM.loot(s, id, a[0], a[1]),
    use: (id, a) => isStr(a[0]) && SIM.use(s, id, a[0]),
    open: (id, a) => { conns.get(id).box = Number.isInteger(a[0]) ? a[0] : null; },   // どのチェストを開いているか。中身は開いている人にだけ配る
    craft: (id, a) => isStr(a[0]) && SIM.craft(s, id, a[0]),
    upgrade: (id) => SIM.upgradeCore(s, id),
    enchant: (id, a) => isStr(a[0]) && SIM.enchant(s, id, a[0]),
    transfer: (id, a) => isStr(a[0]) && Array.isArray(a[1]) && a[1].length <= SIM.TUNE.ench.max && a[1].every((q) => Array.isArray(q) && q.length === 2 && isStr(q[0], q[1])) && SIM.transfer(s, id, a[0], a[1]),
    place: (id, a) => isStr(a[2]) && SIM.place(s, id, a[0], a[1], a[2], a[3]),
  };
  function act(pid, m) {
    const c = conns.get(pid);
    if (!c || !s.players[pid] || !Object.hasOwn(ACTS, m.k) || !Array.isArray(m.a) || !Number.isInteger(m.n)) return;
    const from = s.events.length;
    ACTS[m.k](pid, m.a);
    SIM.tag(s, from, pid);
    spread(s.events.splice(from).filter((e) => !(GUESSED.has(m.k) && PRIVATE.has(e.type))));
    c.ack = m.n;
  }

  // 出来事を、見せる相手の封筒に入れる
  function spread(list) {
    for (const e of list) {
      if (e.type === "jump") continue;
      const tile = ["chip", "dug", "place", "tooHard", "lair", "boom", "notEmpty", "loot"].includes(e.type), src = s.players[e.who];
      const x = e.x === undefined ? src && src.x : tile ? e.x * TILE : e.x, y = e.y === undefined ? src && src.y : tile ? e.y * TILE : e.y;
      for (const c of conns.values()) {
        const p = s.players[c.pid];
        if (!NEWS.has(e.type) && (PRIVATE.has(e.type) ? e.who !== c.pid : e.who !== c.pid && e.owner !== c.pid && !(Math.abs(x - p.x) < VIEW.x && Math.abs(y - p.y) < VIEW.y))) continue;
        if (c.ev.length < 200) c.ev.push(e);
      }
    }
  }

  function step() {
    const inputs = {};
    for (const c of conns.values()) inputs[c.pid] = s.time - c.last > IDLE ? {} : c.input;   // 音沙汰がなければ、手を離したことにする
    SIM.step(s, inputs);
    spread(s.events);
    s.events.length = 0;
    if (s.time % SEND_EVERY === 0) flush();
  }

  function flush() {
    const tiles = [...new Set(s.dirty)].map((i) => [i, s.tiles[i]]);
    s.dirty.length = 0;
    const now = lairList(), key = JSON.stringify(now), lairsNew = key !== lairs;
    lairs = key;
    const people = Object.entries(s.players).map(([id, p]) => [id, p.name, r1(p.x), r1(p.y), p.dir, r1(p.vx), p.ground ? 1 : 0, p.down, p.inv, p.swing, p.dig ? [p.dig.x, p.dig.y, p.dig.n, p.dig.need] : 0, p.gear, p.wave ? 1 : 0]);
    for (const c of conns.values()) {
      const p = s.players[c.pid], l = s.lairs[c.pid], sees = (b) => Math.abs(b.x - p.x) < VIEW.x + (b.act ? 160 : 0) && Math.abs(b.y - p.y) < VIEW.y;
      const msg = {
        t: "s", time: s.time, tp: p.tp, at: [r1(p.x), r1(p.y)],
        me: { hp: p.hp, inv: p.inv, down: p.down, gauge: p.gauge, wave: p.wave, kills: p.kills, warp: p.warp, swing: p.swing, dig: p.dig, deepest: p.deepest },
        ps: people,
        ms: s.mobs.filter(sees).map((m) => [m.id, m.kind, m.lv, r1(m.x), r1(m.y), m.dir, r1(m.vx), m.hp, m.maxHp, m.grow, m.hurt, m.ground ? 1 : 0, ...(m.act ? [m.act, m.move, Math.round(m.tx), Math.round(m.ty), m.safe] : [])]),
        ss: s.shots.filter(sees).map((q) => [q.id, q.k, r1(q.x), r1(q.y), r1(q.vx), r1(q.vy), q.wait, q.warn || 0, q.r || 0, q.flat || 0, q.maxHp ? Math.max(1, Math.round(q.hp / q.maxHp * 100)) : 0]),   // 最後は体力のある弾の残り（%）
        ds: s.drops.filter(sees).map((d) => [d.id, d.k, d.n, r1(d.x), r1(d.y), d.ground ? 1 : 0, d.t > SIM.TUNE.drop.life - 600 ? d.t : 0]),
      };
      if (tiles.length) msg.tl = tiles;
      if (lairsNew) msg.ls = now;
      if (c.ev.length) { msg.ev = c.ev; c.ev = []; }
      // 持ち物などは、変わったときだけ
      if (!c.rate || s.time - c.rateAt > 120) { c.rate = l ? SIM.income(s, c.pid) : null; c.rateAt = s.time; }
      const own = { ack: c.ack, stock: SIM.nearBench(s, p) ? SIM.benchStock(s, c.pid) : null, slots: p.slots, gear: p.gear, ench: p.ench, xp: p.xp, looted: p.looted, found: p.found, did: p.did, beat: p.beat, unlocked: p.unlocked, collected: p.collected, waves: p.waves, chest: l ? l.chest : null, rate: l ? c.rate : null, box: SIM.boxNear(s, c.pid, c.box) ? { i: c.box, slots: s.chests[c.box] } : null };
      const str = JSON.stringify(own);
      if (str !== c.me) { c.me = str; msg.own = own; }
      c.send(msg);
    }
  }

  return { s, join, leave, input, act, step, online: () => conns.size, names: () => [...conns.keys()].map((id) => s.players[id].name) };
}

module.exports = { createGame, cleanName };
