// 世界を描く。論理サイズ 640x352 を2倍のキャンバスに描く（数字の文字をくっきりさせるため）
(function () {
  "use strict";
  const { TILE, W, H, T, get, isSolid } = HWWorld, SCALE = 2;
  const canvas = document.getElementById("game"), g = canvas.getContext("2d");
  canvas.width = W * TILE * SCALE; canvas.height = H * TILE * SCALE;
  const parts = [], texts = [], swings = [];
  let shake = 0;
  const noise = (x, y, n) => { const v = Math.sin(x * 127.1 + y * 311.7 + n * 74.7) * 43758.5453; return v - Math.floor(v); };
  const BASE = { [T.SOIL]: ["#8a5b3c", "#9c6a45", "#744a33"], [T.ROCK]: ["#6d7186", "#83889e", "#565a6e"], [T.BED]: ["#2c2436", "#372d44", "#211a2a"] };

  function tileAt(s, x, y, time) {
    const t = get(s.tiles, x, y), px = x * TILE, py = y * TILE;
    if (isSolid(t)) {
      const c = BASE[t];
      g.fillStyle = c[0]; g.fillRect(px, py, TILE, TILE);
      for (let i = 0; i < 6; i++) {
        g.fillStyle = noise(x, y, i) > 0.5 ? c[1] : c[2];
        g.fillRect(px + Math.floor(noise(x, y, i + 10) * 13), py + Math.floor(noise(x, y, i + 20) * 13), t === T.ROCK ? 4 : 2, 2);
      }
      // 空間に面したふちを明るく／暗くして、部屋の形を読みやすく
      if (!isSolid(get(s.tiles, x, y - 1))) { g.fillStyle = t === T.SOIL ? "#c78d56" : c[1]; g.fillRect(px, py, TILE, 3); }
      g.fillStyle = c[2];
      if (!isSolid(get(s.tiles, x, y + 1))) g.fillRect(px, py + 13, TILE, 3);
      if (!isSolid(get(s.tiles, x - 1, y))) g.fillRect(px, py, 2, TILE);
      if (!isSolid(get(s.tiles, x + 1, y))) g.fillRect(px + 14, py, 2, TILE);
      return;
    }
    g.fillStyle = "#33253a"; g.fillRect(px, py, TILE, TILE);
    g.fillStyle = "#3b2c43";
    for (let i = 0; i < 3; i++) g.fillRect(px + Math.floor(noise(x, y, i) * 12), py + Math.floor(noise(x, y, i + 5) * 14), 4, 2);
    if (t === T.PLAT) {
      g.fillStyle = "#e0a95f"; g.fillRect(px, py, TILE, 3);
      g.fillStyle = "#a56d3b"; g.fillRect(px, py + 3, TILE, 2); g.fillRect(px + 2, py + 5, 2, 4); g.fillRect(px + 12, py + 5, 2, 4);
    } else if (t === T.MOSS) {
      const lift = Math.sin(time / 25 + x) > 0 ? 1 : 0;
      g.fillStyle = "#2f7fa8"; g.fillRect(px + 1, py + 10, 14, 6);
      g.fillStyle = "#5fd0d6"; g.fillRect(px + 2, py + 9 - lift, 4, 5); g.fillRect(px + 7, py + 7 + lift, 3, 7); g.fillRect(px + 11, py + 9, 3, 5);
      g.fillStyle = "#d8fbff"; g.fillRect(px + 4, py + 5 - lift * 2, 1, 1); g.fillRect(px + 12, py + 4 + lift * 2, 1, 1);
    }
  }

  // 湧き石は光が隣のマスにはみ出すので、地形を全部描いたあとに描く
  function drawCore(s, time) {
    const px = s.core.x * TILE, py = s.core.y * TILE;
    const hot = s.wave > 0, b = Math.sin(time / (hot ? 4 : 20)) * 0.5 + 0.5;
    g.globalAlpha = 0.18 + b * 0.18; g.fillStyle = hot ? "#ffd257" : "#b58cff";
    g.beginPath(); g.arc(px + 8, py + 8, 15 + b * 3, 0, 7); g.fill(); g.globalAlpha = 1;
    g.fillStyle = "#4a3a63"; g.fillRect(px + 2, py + 13, 12, 3);
    g.fillStyle = hot ? "#f08a3c" : "#7a55d6"; g.fillRect(px + 4, py + 4, 8, 9); g.fillRect(px + 6, py + 1, 4, 3);
    g.fillStyle = hot ? "#fff0a8" : "#d9c5ff"; g.fillRect(px + 5, py + 5, 2, 6); g.fillRect(px + 7, py + 2, 1, 3);
  }

  function burst(x, y, color, n, speed) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28, v = (0.4 + Math.random()) * speed;
      parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 1, life: 20 + Math.random() * 16, color });
    }
    if (parts.length > 400) parts.splice(0, parts.length - 400);
  }
  const text = (x, y, str, color, size) => { texts.push({ x, y, str, color, size: size || 8, life: 48 }); if (texts.length > 60) texts.shift(); };

  const TILE_COLOR = { [T.SOIL]: "#9c6a45", [T.ROCK]: "#83889e", [T.PLAT]: "#e0a95f", [T.MOSS]: "#5fd0d6", [T.CORE]: "#b58cff" };
  function onEvent(e, me) {
    if (e.type === "hit") { text(e.x, e.y - 2, String(e.dmg), "#fff6e0"); burst(e.x, e.y + 4, "#fff6e0", 3, 1.2); }
    else if (e.type === "kill") {
      burst(e.x, e.y, e.kind === "slime" ? "#8fd45a" : "#8fe3f0", 10, 1.8);
      // 落とし物は自動で手もとに飛んでくる（見た目だけ。素材はもう増えている）
      for (let i = 0; i < e.n; i++) parts.push({ x: e.x, y: e.y, vx: (Math.random() - 0.5) * 3, vy: -2.5, life: 60, home: me, color: e.drop === "neba" ? "#c9ff8a" : "#d8fbff", big: true });
    } else if (e.type === "chip") burst(e.x * TILE + 8, e.y * TILE + 8, TILE_COLOR[e.tile], 2, 1);
    else if (e.type === "dug") burst(e.x * TILE + 8, e.y * TILE + 8, TILE_COLOR[e.tile], 9, 1.6);
    else if (e.type === "swing") swings.push({ ...e, life: 9 });
    else if (e.type === "spawn") burst(e.x, e.y, "#b58cff", 5, 0.8);
    else if (e.type === "ouch") { shake = 5; burst(e.x + 6, e.y + 6, "#e2574c", 6, 1.4); }
    else if (e.type === "level") { burst(e.x + 6, e.y, "#ffd257", 24, 2.6); text(e.x + 6, e.y - 8, "レベルアップ!", "#ffd257", 12); }
    else if (e.type === "wave") shake = 14;
    else if (e.type === "lair") { const d = e.to - e.from, old = texts.findIndex((q) => q.lair); if (old >= 0) texts.splice(old, 1); text(e.x * TILE + 8, e.y * TILE - 2, `湧き ${d > 0 ? "+" : ""}${d}`, d > 0 ? "#8fff9a" : "#ff9a8a", 12); texts[texts.length - 1].lair = true; }
  }

  function outlined(str, x, y, color, size) {
    g.font = `${size}px DotGothic16, sans-serif`; g.textAlign = "center";
    g.lineWidth = 3; g.strokeStyle = "#1a1220"; g.lineJoin = "round"; g.strokeText(str, x, y); g.fillStyle = color; g.fillText(str, x, y);
  }

  function draw(s, me, cursor) {
    const time = s.time;
    g.setTransform(SCALE, 0, 0, SCALE, 0, 0);
    g.imageSmoothingEnabled = false;
    if (shake > 0) { g.translate((Math.random() - 0.5) * shake * 0.5, (Math.random() - 0.5) * shake * 0.5); shake--; }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) tileAt(s, x, y, time);
    if (s.core) drawCore(s, time);

    // 湧き石の力がとどいている床を光らせる＝「ここから湧く」が見て分かる
    g.fillStyle = s.wave ? "#ffd257" : "#c3a4ff";
    for (const c of s.lair.stand) {
      g.globalAlpha = 0.35 + 0.25 * Math.sin(time / 22 + c.x * 0.7);
      g.fillRect(c.x * TILE + 1, (c.y + 1) * TILE - 2, TILE - 2, 2);
    }
    g.globalAlpha = 1;
    if (s.core) {   // とどく範囲のわく
      const r = HWWorld.CORE_RANGE[s.coreLevel], x0 = Math.max(0, s.core.x - r.x), y0 = Math.max(0, s.core.y - r.y);
      const x1 = Math.min(W, s.core.x + r.x + 1), y1 = Math.min(H, s.core.y + r.y + 1);
      g.globalAlpha = 0.4; g.strokeStyle = "#c3a4ff"; g.lineWidth = 1; g.setLineDash([4, 6]);
      g.strokeRect(x0 * TILE + 0.5, y0 * TILE + 0.5, (x1 - x0) * TILE - 1, (y1 - y0) * TILE - 1);
      g.setLineDash([]); g.globalAlpha = 1;
    }

    for (const m of s.mobs) {
      const img = HWSprites.get(m.kind, { flip: m.vx < 0 || (!m.vx && m.dir < 0), lv: m.lv, white: m.hurt > 6 });
      const k = m.grow ? 1 - m.grow / HWSim.TUNE.spawnGrow : 1, squash = m.kind === "slime" && m.ground ? Math.sin(time / 9 + m.id) * 0.06 : 0;
      const w = 16 * (k + squash * k), h = 16 * (k - squash * k);
      g.globalAlpha = m.grow ? 0.6 : 1;
      g.drawImage(img, m.x + m.w / 2 - w / 2, m.y + m.h + (m.kind === "slime" ? 1 : 2) - h, w, h);
      g.globalAlpha = 1;
      if (m.hp < m.maxHp) { g.fillStyle = "#1a1220"; g.fillRect(m.x - 1, m.y - 6, 14, 3); g.fillStyle = "#ff7a6b"; g.fillRect(m.x, m.y - 5, 12 * m.hp / m.maxHp, 1); }
    }

    for (const id in s.players) {
      const p = s.players[id];
      if (p.down) { outlined("ばたんきゅー…", p.x + 6, p.y - 4, "#fff6e0", 10); g.save(); g.translate(p.x + 6, p.y + 8); g.rotate(Math.PI / 2); g.drawImage(HWSprites.get("idle"), -8, -8); g.restore(); continue; }
      if (p.inv && Math.floor(p.inv / 4) % 2) continue;
      const moving = Math.abs(p.vx) > 0.3 && Math.floor(time / 7) % 2;
      g.drawImage(HWSprites.get(moving || !p.ground ? "walk" : "idle", { flip: p.dir < 0 }), Math.round(p.x) - 2, Math.round(p.y) - 2);
    }

    for (const e of swings) {   // 振った範囲をそのまま弧で見せる
      g.globalAlpha = e.life / 9; g.strokeStyle = "#ffe9a8"; g.lineWidth = 3;
      for (const d of [1, -1]) { g.beginPath(); const a = d > 0 ? 0 : Math.PI, sweep = (1 - e.life / 9) * 0.9 + 0.3; g.ellipse(e.x, e.y, e.range, 16, 0, a - sweep, a + sweep); g.globalAlpha = e.life / 9 * (d === e.dir ? 1 : 0.35); g.stroke(); }
      e.life--;
    }
    g.globalAlpha = 1;
    for (const q of parts) {
      if (q.home && q.life < 45) {
        const p = q.home, dx = p.x + 6 - q.x, dy = p.y + 7 - q.y, d = Math.hypot(dx, dy) || 1;
        q.vx = dx / d * 6; q.vy = dy / d * 6; if (d < 8) q.life = 0;
      } else q.vy += 0.12;
      q.x += q.vx; q.y += q.vy; q.life--;
      g.globalAlpha = Math.min(1, q.life / 10); g.fillStyle = q.color; const z = q.big ? 4 : 2; g.fillRect(q.x - z / 2, q.y - z / 2, z, z);
    }
    g.globalAlpha = 1;
    for (const t of texts) { g.globalAlpha = Math.min(1, t.life / 14); outlined(t.str, t.x, t.y, t.color, t.size); t.y -= 0.35; t.life--; }
    g.globalAlpha = 1;
    for (const list of [parts, texts, swings]) for (let i = list.length - 1; i >= 0; i--) if (list[i].life <= 0) list.splice(i, 1);

    if (me.dig) { g.fillStyle = "#1a1220"; g.fillRect(me.dig.x * TILE, me.dig.y * TILE + 6, 16, 4); g.fillStyle = "#ffd257"; g.fillRect(me.dig.x * TILE + 1, me.dig.y * TILE + 7, 14 * me.dig.n / me.dig.need, 2); }
    if (cursor) {
      const x = cursor.x * TILE, y = cursor.y * TILE;
      g.strokeStyle = cursor.ok ? "#fff6e0" : "#e2574c"; g.globalAlpha = cursor.ok ? 1 : 0.6; g.lineWidth = 1; g.strokeRect(x + 0.5, y + 0.5, 15, 15); g.globalAlpha = 1;
      if (cursor.hint) outlined(cursor.hint.str, Math.min(W * TILE - 60, Math.max(60, x + 8)), y < H * TILE - 32 ? y + 27 : y - 5, cursor.hint.color, 10);
    }
    if (s.wave) {
      g.globalAlpha = 0.10 + 0.05 * Math.sin(time / 5); g.fillStyle = "#ffb000"; g.fillRect(0, 0, W * TILE, H * TILE); g.globalAlpha = 1;
      outlined("大湧き!", W * TILE / 2, 58, "#ffd257", 28);
    }
  }
  window.HWRender = { draw, onEvent, canvas };
})();
