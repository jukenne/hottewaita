// みんなで遊ぶときの通信。サーバーから届いた世界を、1人用と同じ形の s に組み立てる（だから画面のコードは1人用と同じで動く）
// 自分の移動だけはこのPCで計算してすぐ動かし、位置を送る。敵・地形・持ち物はサーバーが正しい
(function () {
  "use strict";
  const SIM = HWSim, build = document.body.dataset.online || "", EASE = 4, EASE_FRIEND = 8, SEND = 3;   // 友達の姿は、届く間隔がゆらいでもカクつかないよう長めに寄せる（敵は、当たる位置とずれないよう短め）
  let sock = null, s = null, me = "", key = "", want = null, seq = 0, frame = 0, hooks = null, retry = 0, ping = 0;
  try { key = localStorage.getItem("hw.key") || ""; } catch (e) { /* 保存できなくても遊べる */ }
  if (!key) { key = Array.from(crypto.getRandomValues(new Uint8Array(16)), (v) => v.toString(16).padStart(2, "0")).join(""); try { localStorage.setItem("hw.key", key); } catch (e) { /* 同上 */ } }

  const send = (m) => { if (sock && sock.readyState === 1) sock.send(JSON.stringify(m)); };
  // h: { welcome(s, id), lost(), refused(理由) }
  function join(name, pass, h) { hooks = h; want = { name, pass }; open(); }
  function open() {
    clearTimeout(retry);
    const ws = sock = new WebSocket(`ws://${location.host}/ws`);
    let ended = false;
    ws.onopen = () => ws.send(JSON.stringify({ t: "hello", build, key, ...want }));
    ws.onmessage = (e) => {
      if (ws !== sock) return;
      const m = JSON.parse(e.data);
      if (m.t === "s") { if (s) snapshot(m); }
      else if (m.t === "welcome") welcome(m);
      else if (m.t === "p") ping = Math.round(performance.now() - m.c);
      else if (m.t === "bye" && m.reason !== "stop") { ended = true; s = null; hooks.refused(m.reason); }
    };
    ws.onclose = () => { if (ws !== sock || ended) return; s = null; hooks.lost(); retry = setTimeout(open, 2000); };   // 切れたら、つながるまで試す
  }

  function welcome(m) {
    me = m.id; seq = 0;
    s = { world: m.world, seed: m.world, time: m.time, tiles: [...m.tiles].map((c) => c.charCodeAt(0) - 48), ground: m.ground, home: m.home, players: {}, away: {}, lairs: {}, mobs: [], drops: [], regrow: [], chests: {}, bombs: [], shots: [], nextId: 1e9, events: [] };
    SIM.join(s, me).tp = -1;   // 最初の1通で、必ずサーバーの位置に合わせる
    setLairs(m.lairs);
    s.waiting = true;
  }
  function setLairs(list) {
    const old = s.lairs; s.lairs = {};
    for (const l of list) s.lairs[l.owner] = { ...l, chest: l.owner !== me ? [] : (old[me] && old[me].chest) || new Array(SIM.TUNE.chest[l.level]).fill(null), rate: old[l.owner] && old[l.owner].rate };
    SIM.refresh(s);
  }
  // 届いた位置へ、数コマかけてなめらかに寄せる（1秒に20回しか届かないため）。大きく飛んだときはそのまま移す
  function aim(e, x, y) {
    if (e.tx === undefined || Math.hypot(x - e.x, y - e.y) > 80) { e.x = x; e.y = y; }
    e.fx = e.x; e.fy = e.y; e.tx = x; e.ty = y; e.part = 0;   // part は寄せた割合。k は落とし物の種類なので使わない
  }
  function merge(old, rows, make) {
    const by = new Map(old.map((e) => [e.id, e]));
    return rows.map((r) => { const v = make(r), e = by.get(v.id) || {}, { x, y } = v; delete v.x; delete v.y; Object.assign(e, v); aim(e, x, y); return e; });
  }

  function snapshot(m) {
    const first = s.waiting;
    if (Math.abs(m.time - s.time) > 30) s.time = m.time;
    if (m.ls) setLairs(m.ls);
    if (m.tl) SIM.patch(s, m.tl);
    const p = s.players[me], kinds = SIM.MOBS;
    Object.assign(p, m.me);
    if (m.tp !== p.tp) { Object.assign(p, { tp: m.tp, x: m.at[0], y: m.at[1], vx: 0, vy: 0 }); HWRender.cam.ready = false; }
    const here = new Set();
    for (const [id, name, x, y, dir, vx, ground, down, inv, swing, dig, gear, wave] of m.ps) {
      here.add(id);
      if (id === me) { p.name = name; continue; }
      const q = s.players[id] || (s.players[id] = { id, w: 12, h: 14 });
      Object.assign(q, { name, dir, vx, ground, down, inv, swing, gear, wave, dig: dig && { x: dig[0], y: dig[1], n: dig[2], need: dig[3] } });
      aim(q, x, y);
    }
    for (const id in s.players) if (!here.has(id)) delete s.players[id];
    s.mobs = merge(s.mobs, m.ms, ([id, kind, lv, x, y, dir, vx, hp, maxHp, grow, hurt, ground, act, move, tx, ty, safe]) => ({ ...(act && { act, move, mx: tx, my: ty, safe }), id, kind, lv, x, y, dir, vx, hp, maxHp, grow, hurt, ground, w: kinds[kind].w, h: kinds[kind].h }));
    s.shots = merge(s.shots, m.ss, ([id, k, x, y, vx, vy, wait, warn, r, flat, life]) => ({ id, k, x, y, vx, vy, wait, warn, r, flat, ...(life && { hp: life, maxHp: 100 }) }));
    s.drops = merge(s.drops, m.ds, ([id, k, n, x, y, ground, t]) => ({ id, k, n, x, y, ground, t, w: 8, h: 8 }));
    // 持ち物：自分の操作がまだ全部とどいていない間の返事は古いので、使わない（置いた物が一瞬もどって見えるのを防ぐ）
    if (m.own && m.own.ack >= seq) {
      const { stock, slots, gear, ench, xp, looted, found, did, beat, unlocked, collected, waves, chest, rate, box } = m.own;
      s.chests = box ? { [box.i]: box.slots } : {};
      s.remoteStock = stock || null;   // 作業台のまわりのチェストの中身（サーバーが数えた分）
      Object.assign(p, { slots, gear, ench, xp, looted, found, did, beat, unlocked, collected, waves });
      if (s.lairs[me]) { if (chest) s.lairs[me].chest = chest; s.lairs[me].rate = rate; }
    }
    for (const e of m.ev || []) {
      if (e.type === "ouch" && e.who === me) { p.vx = e.vx; p.vy = e.vy; }   // はね飛ばされる
      if (e.type === "swing" && e.who === me) p.dir = e.dir;
      s.events.push(e);
    }
    if (first) { s.waiting = false; hooks.welcome(s, me); }
  }

  // 1/60秒ぶん進める
  function tick(input) {
    if (!s) return;
    const p = s.players[me];
    s.time++;
    if (!p.down) SIM.walk(s, me, input);
    for (const list of [s.mobs, s.drops, s.shots, Object.values(s.players)]) for (const e of list) {
      if (e.tx === undefined) continue;
      e.part = Math.min(1, e.part + 1 / (list === s.mobs || list === s.drops || list === s.shots ? EASE : EASE_FRIEND)); e.x = e.fx + (e.tx - e.fx) * e.part; e.y = e.fy + (e.ty - e.fy) * e.part;
    }
    if (frame % 120 === 0) send({ t: "p", c: performance.now() });
    if (++frame % SEND === 0) {
      const r = (v) => Math.round(v * 100) / 100;
      send({ t: "i", tp: p.tp, x: r(p.x), y: r(p.y), vx: r(p.vx), vy: r(p.vy), g: p.ground ? 1 : 0, k: (input.right ? 1 : 0) - (input.left ? 1 : 0), w: input.warp ? 1 : 0, d: input.dig ? [input.dig.x, input.dig.y] : 0 });
    }
  }
  const act = (k, a) => send({ t: "a", n: ++seq, k, a });
  window.HWNet = { on: !!build, join, tick, act, get ping() { return ping; }, get live() { return !!s && !s.waiting; } };
})();
