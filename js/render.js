// 世界のうち、カメラに映る 40x22 マスを描く。論理サイズ 640x352 を2倍のキャンバスに描く（数字の文字をくっきりさせるため）
(function () {
  "use strict";
  const { TILE, W, H, T, LAYERS, CORE_RANGE, layerAt, get, isSolid, isWall } = HWWorld, SCALE = 2, VW = 40 * TILE, VH = 22 * TILE;
  const canvas = document.getElementById("game"), g = canvas.getContext("2d");
  canvas.width = VW * SCALE; canvas.height = VH * SCALE;
  const cam = { x: 0, y: 0, ready: false };
  const parts = [], texts = [], swings = [];
  let shake = 0;
  const noise = (x, y, n) => { const v = Math.sin(x * 127.1 + y * 311.7 + n * 74.7) * 43758.5453; return v - Math.floor(v); };
  // 層ごとに色を変えて、深く来たことが見て分かるように
  const SOIL = [["#8a5b3c", "#9c6a45", "#744a33", "#c78d56"], ["#4f6b63", "#5d7d72", "#3f5650", "#86b39c"], ["#5c4270", "#6d5085", "#48325a", "#a27cc4"]];
  const ROCK = [["#6d7186", "#83889e", "#565a6e", "#9aa0b5"], ["#5b6b80", "#6f8198", "#48566a", "#93a7bd"], ["#4a4560", "#5b5575", "#39354c", "#7d76a0"]];
  const BED = ["#2c2436", "#372d44", "#211a2a", "#372d44"];
  const GEM = { [T.COPPER]: ["#b5562b", "#f0935a", "#ffd2ae"], [T.ORE]: ["#f2b938", "#ffe98a", "#fffbe0"], [T.YAMI]: ["#6a2fd6", "#b48aff", "#efe2ff"], [T.IRON]: ["#7b879e", "#c5cede", "#f4f7ff"], [T.HOSHI]: ["#2f9fb0", "#9ff5ea", "#ffffff"] };
  const TIER = ["#ffe9a8", "#ffb27d", "#fff6b0", "#c79bff", "#b8fff5"];   // 武器の段階ごとの、振ったときの色
  const BACK = [["#33253a", "#3b2c43"], ["#1f2f36", "#263a41"], ["#231733", "#2b1d3f"]];

  // 置いた物 → 模様か絵の名前
  const PUT = Object.fromEntries(Object.entries(HWSim.ITEMS).map(([k, d]) => [d.tile, k]));
  const glow = (x, y, r, color, a) => { const v = g.createRadialGradient(x, y, 1, x, y, r); v.addColorStop(0, color); v.addColorStop(1, color.slice(0, 7) + "00"); g.globalAlpha = a; g.fillStyle = v; g.fillRect(x - r, y - r, r * 2, r * 2); g.globalAlpha = 1; };
  const LIGHTS = { [T.TORCH]: [42, "#ffb04a", 0.42], [T.LANTERN]: [58, "#ffd98a", 0.4], [T.LAMP]: [40, "#ffe9a0", 0.34] };
  // 家具の後ろに見せるかべ：左右に並んだ家具をたどって探し、なければ真上
  function wallNear(s, x, y) {
    for (const d of [-1, 1]) for (let k = 1; k < 16; k++) { const t = get(s.tiles, x + d * k, y); if (isWall(t)) return t; if (t === T.AIR || isSolid(t) || t === T.TRUNK || t === T.LEAF) break; }
    const up = get(s.tiles, x, y - 1);
    return isWall(up) ? up : 0;
  }
  let lights = [];
  function tileAt(s, x, y, time) {
    const t = get(s.tiles, x, y), px = x * TILE, py = y * TILE, tex = HWItems.TEX[PUT[t]];
    if (LIGHTS[t]) lights.push([px + 8, py + (t === T.TORCH ? 4 : 8), ...LIGHTS[t]]);
    if (isSolid(t) && !tex) {
      const lay = layerAt(y), c = t === T.BED ? BED : t === T.ROCK ? ROCK[lay] : SOIL[lay];
      g.fillStyle = c[0]; g.fillRect(px, py, TILE, TILE);
      for (let i = 0; i < 6; i++) {
        g.fillStyle = noise(x, y, i) > 0.5 ? c[1] : c[2];
        g.fillRect(px + Math.floor(noise(x, y, i + 10) * 13), py + Math.floor(noise(x, y, i + 20) * 13), t === T.ROCK ? 4 : 2, 2);
      }
      // 空間に面したふちを明るく／暗くして、部屋の形を読みやすく
      if (!isSolid(get(s.tiles, x, y - 1))) { g.fillStyle = t === T.SOIL && y === s.ground[x] ? "#7cc05a" : c[3]; g.fillRect(px, py, TILE, y === s.ground[x] ? 4 : 3); }
      const gem = GEM[t];
      if (gem) {   // 鉱石：またたいて、遠くからでも見つかる
        const b = 0.5 + 0.5 * Math.sin(time / 18 + x * 2 + y);
        g.globalAlpha = 0.15 + b * 0.2; g.fillStyle = gem[1]; g.fillRect(px - 2, py - 2, 20, 20); g.globalAlpha = 1;
        g.fillStyle = gem[0]; g.fillRect(px + 3, py + 4, 4, 7); g.fillRect(px + 9, py + 6, 4, 6);
        g.fillStyle = b > 0.5 ? gem[2] : gem[1]; g.fillRect(px + 4, py + 4, 2, 4); g.fillRect(px + 10, py + 6, 2, 3);
      }
      g.fillStyle = c[2];
      if (!isSolid(get(s.tiles, x, y + 1))) g.fillRect(px, py + 13, TILE, 3);
      if (!isSolid(get(s.tiles, x - 1, y))) g.fillRect(px, py, 2, TILE);
      if (!isSolid(get(s.tiles, x + 1, y))) g.fillRect(px + 14, py, 2, TILE);
      return;
    }
    if (tex && t !== T.GLASS && t !== T.LADDER && t !== T.DOOR) { HWItems.paint(g, PUT[t], px, py); return; }
    if (y >= s.ground[x]) {
    const back = BACK[layerAt(y)];
    g.fillStyle = back[0]; g.fillRect(px, py, TILE, TILE);
    g.fillStyle = back[1];
    for (let i = 0; i < 3; i++) g.fillRect(px + Math.floor(noise(x, y, i) * 12), py + Math.floor(noise(x, y, i + 5) * 14), 4, 2);
    }
    if (t !== T.AIR && !isSolid(t)) { const n = wallNear(s, x, y); if (n) HWItems.paint(g, PUT[n], px, py); }   // かべに重ねて置いた家具の後ろも、かべに見せる
    if (t === T.DOOR) {   // 人が通っている間は開いて見える
      const near = Object.values(s.players).some((p) => Math.abs(p.x + 6 - px - 8) < 18 && Math.abs(p.y + 7 - py - 8) < 24);
      if (near) { g.fillStyle = "#6b432c"; g.fillRect(px + 1, py, 3, TILE); g.fillStyle = "#c9956a"; g.fillRect(px + 2, py, 1, TILE); } else HWItems.paint(g, "door", px, py);
    } else if (tex) HWItems.paint(g, PUT[t], px, py);
    else if (t === T.TRUNK) {
      g.fillStyle = "#6b4630"; g.fillRect(px + 4, py, 8, TILE); g.fillStyle = "#8a5f42"; g.fillRect(px + 5, py, 3, TILE);
      g.fillStyle = "#533423"; g.fillRect(px + 9, py + Math.floor(noise(x, y, 1) * 10), 2, 4); if (get(s.tiles, x, y + 1) !== T.TRUNK) { g.fillStyle = "#6b4630"; g.fillRect(px + 2, py + 12, 12, 4); }
    } else if (t === T.LEAF) {
      const on = (a, b) => { const q = get(s.tiles, x + a, y + b); return q === T.LEAF || q === T.TRUNK; }, l = on(-1, 0) ? 0 : 2, r = on(1, 0) ? 0 : 2, u = on(0, -1) ? 0 : 2;
      g.fillStyle = "#3f7d3a"; g.fillRect(px + l, py + u, 16 - l - r, 16 - u);
      for (let i = 0; i < 7; i++) { g.fillStyle = noise(x, y, i) > 0.5 ? "#5fa53f" : "#79c152"; g.fillRect(px + 2 + Math.floor(noise(x, y, i + 9) * 10), py + 2 + Math.floor(noise(x, y, i + 3) * 10), 3, 2); }
    } else if (t === T.BOMB) { const b = Math.floor(time / 6) % 2; g.drawImage(HWItems.icon("bomb"), px, py + 1, TILE, TILE); if (b) { g.globalAlpha = 0.45; g.fillStyle = "#ff5a3c"; g.beginPath(); g.arc(px + 8, py + 10, 7, 0, 7); g.fill(); g.globalAlpha = 1; } }
    else if ([T.TORCH, T.LANTERN, T.CHEST, T.ICHEST, T.COT, T.TABLE, T.CHAIR, T.FLOWER].includes(t)) g.drawImage(HWItems.icon(PUT[t]), px, py + (t === T.TORCH || t === T.LANTERN ? 0 : t === T.CHEST || t === T.ICHEST ? 2 : 1), TILE, TILE);
    else if (t === T.PLAT) {
      g.fillStyle = "#e0a95f"; g.fillRect(px, py, TILE, 3);
      g.fillStyle = "#a56d3b"; g.fillRect(px, py + 3, TILE, 2); g.fillRect(px + 2, py + 5, 2, 4); g.fillRect(px + 12, py + 5, 2, 4);
    } else if (t === T.MOSS) {
      const lift = Math.sin(time / 25 + x) > 0 ? 1 : 0;
      g.fillStyle = "#2f7fa8"; g.fillRect(px + 1, py + 10, 14, 6);
      g.fillStyle = "#5fd0d6"; g.fillRect(px + 2, py + 9 - lift, 4, 5); g.fillRect(px + 7, py + 7 + lift, 3, 7); g.fillRect(px + 11, py + 9, 3, 5);
      g.fillStyle = "#d8fbff"; g.fillRect(px + 4, py + 5 - lift * 2, 1, 1); g.fillRect(px + 12, py + 4 + lift * 2, 1, 1);
    } else if (t === T.BENCH) g.drawImage(HWItems.icon("bench"), px, py + 2, TILE, TILE);
    else if (t === T.TRAP) {
      const r = time / 12, cx = px + 8, cy = py + 8;
      g.strokeStyle = "#e8e2f2"; g.lineWidth = 2; g.beginPath();
      for (let i = 0; i < 4; i++) { const a = r + i * Math.PI / 4, dx = Math.cos(a) * 7, dy = Math.sin(a) * 7; g.moveTo(cx - dx, cy - dy); g.lineTo(cx + dx, cy + dy); }
      g.stroke();
      g.fillStyle = "#8f86a3"; g.beginPath(); g.arc(cx, cy, 4.5, 0, 7); g.fill(); g.fillStyle = "#c9c1db"; g.fillRect(cx - 2, cy - 3, 2, 2);
    }
  }

  // 湧き石は光が隣のマスにはみ出すので、地形を全部描いたあとに描く
  function drawCore(l, time, hot) {
    const px = l.x * TILE, py = l.y * TILE;
    const b = Math.sin(time / (hot ? 4 : 20)) * 0.5 + 0.5;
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

  const TILE_COLOR = { [T.SOIL]: "#9c6a45", [T.ROCK]: "#83889e", [T.PLAT]: "#e0a95f", [T.MOSS]: "#5fd0d6", [T.CORE]: "#b58cff", [T.ORE]: "#ffe98a", [T.COPPER]: "#f0935a", [T.YAMI]: "#b48aff", [T.TRAP]: "#c9c1db", [T.BENCH]: "#9c6a45",
    [T.IRON]: "#c5cede", [T.HOSHI]: "#9ff5ea", [T.TRUNK]: "#8a5f42", [T.LEAF]: "#5fa53f", [T.BRICK]: "#959db3", [T.CLAY]: "#b9573f", [T.KAWARA]: "#4d70a8", [T.GLASS]: "#d8f8ff", [T.LAMP]: "#ffd95e", [T.STONEWALL]: "#575d72", [T.ICHEST]: "#9aa3b5" };
  const MOB_COLOR = { slime: "#8fd45a", jelly: "#8fe3f0", roller: "#9aa3b5", bat: "#b58cff" }, DROP = { neba: "#c9ff8a", shizuku: "#d8fbff", stone: "#c3c9d8", copper: "#f0935a", hikari: "#ffe98a", yami: "#b48aff", soil: "#c78d56", wood: "#d9a876", iron: "#c5cede", hoshi: "#9ff5ea", hane: "#b89cf0" };
  function onEvent(e, me, mine) {   // me は、その出来事を起こした人
    if (e.type === "hit") { text(e.x, e.y - 2, String(e.dmg), "#fff6e0"); burst(e.x, e.y + 4, "#fff6e0", 3, 1.2); }
    else if (e.type === "kill") {
      burst(e.x, e.y, MOB_COLOR[e.kind], 10, 1.8);
    } else if (e.type === "chip") burst(e.x * TILE + 8, e.y * TILE + 8, TILE_COLOR[e.tile] || "#c08a5c", 2, 1);
    else if (e.type === "dug") burst(e.x * TILE + 8, e.y * TILE + 8, TILE_COLOR[e.tile] || "#c08a5c", 9, 1.6);
    else if (e.type === "boom") { const x = e.x * TILE + 8, y = e.y * TILE + 8; burst(x, y, "#ffd257", 24, 4); burst(x, y, "#f08a3c", 24, 3); burst(x, y, "#6d7186", 16, 2); if (mine) shake = 4; }
    else if (e.type === "use") burst(e.x + 6, e.y + 6, e.k === "potion" ? "#8fe3f0" : "#ffd257", 16, 1.8);
    else if (e.type === "swing") swings.push({ ...e, life: 9, color: TIER[HWSim.GEAR[me.gear.weapon].tier], tall: HWSim.stats(me).tall });
    else if (e.type === "spawn") burst(e.x, e.y, "#b58cff", 5, 0.8);
    else if (e.type === "spike") { text(e.x, e.y - 2, String(e.dmg), "#d9c5ff"); burst(e.x, e.y + 4, "#c9c1db", 2, 1); }
    else if (e.type === "trapKill") burst(e.x, e.y, MOB_COLOR[e.kind], 8, 1.5);
    else if (e.type === "warp") { burst(e.x + 6, e.y + 7, "#c3a4ff", 20, 2); if (mine) cam.ready = false; }
    else if (e.type === "unlock") { shake = 4; burst(me.x + 6, me.y, "#ffe98a", 40, 3); }
    else if (e.type === "ouch") { if (mine) shake = 2; burst(e.x + 6, e.y + 6, "#e2574c", 6, 1.4); }
    else if (e.type === "pick") {   // 続けて拾った同じ物は、1つの表示に足していく
      const old = texts.find((q) => q.pick === e.k && q.life > 12), str = (n) => `${HWSim.nameOf(e.k)} +${n}`;
      if (old) { old.n += e.n; old.str = str(old.n); old.life = 48; }
      else { text(me.x + 6, me.y - 6 - 11 * texts.filter((q) => q.pick).length, str(e.n), DROP[e.k] || "#fff6e0", 10); Object.assign(texts[texts.length - 1], { pick: e.k, n: e.n }); }
    }
    else if (e.type === "craft") burst(e.x + 6, e.y + 4, HWSim.GEAR[e.key] ? TIER[HWSim.GEAR[e.key].tier] : "#ffd257", HWSim.GEAR[e.key] ? 30 : 10, 2.6);
    else if (e.type === "jump" && e.air) burst(e.x + 6, e.y + 14, "#d8fbff", 8, 1.2);
    else if (e.type === "wave") shake = 5;
    else if (e.type === "lair") { const d = e.to - e.from, old = texts.findIndex((q) => q.lair); if (old >= 0) texts.splice(old, 1); text(e.x * TILE + 8, e.y * TILE - 2, `湧き ${d > 0 ? "+" : ""}${d}`, d > 0 ? "#8fff9a" : "#ff9a8a", 12); texts[texts.length - 1].lair = true; }
  }

  function outlined(str, x, y, color, size) {
    g.font = `${size}px DotGothic16, sans-serif`; g.textAlign = "center";
    g.lineWidth = 3; g.strokeStyle = "#1a1220"; g.lineJoin = "round"; g.strokeText(str, x, y); g.fillStyle = color; g.fillText(str, x, y);
  }

  // カメラ：横は人を真ん中に完全に固定（遅れて追う・向きでずらす、は細かく動くと画面が揺れて酔うのでやらない）。
  // 縦だけは、小さなジャンプで画面が跳ねないように少しなめらかに追う
  const snap = (v) => Math.round(v * SCALE) / SCALE;   // 画面の1ドットにそろえる。人とカメラを同じ丸め方にして、ぶれを防ぐ
  function follow(me) {
    const tx = Math.max(0, Math.min(W * TILE - VW, snap(me.x) + 6 - VW / 2)), ty = Math.max(0, Math.min(H * TILE - VH, me.y + 7 - VH / 2));
    if (!cam.ready) { cam.x = tx; cam.y = ty; cam.ready = true; }
    cam.x = tx; cam.y += (ty - cam.y) * 0.14;
  }

  function draw(s, me, cursor) {
    const time = s.time;
    g.setTransform(SCALE, 0, 0, SCALE, 0, 0);
    g.imageSmoothingEnabled = false;
    const sky = g.createLinearGradient(0, -cam.y, 0, -cam.y + 22 * TILE);
    sky.addColorStop(0, "#4b6cb7"); sky.addColorStop(0.7, "#f0b48a"); sky.addColorStop(1, "#33253a");
    g.fillStyle = sky; g.fillRect(0, 0, VW, VH);
    if (shake > 0) { const q = () => Math.round((Math.random() - 0.5) * shake) / 2; g.translate(q(), q()); shake--; }   // 0.5刻みにしないとマスの間に線が出る
    g.translate(-snap(cam.x), -snap(cam.y));
    const x0 = Math.max(0, Math.floor(cam.x / TILE)), y0 = Math.max(0, Math.floor(cam.y / TILE)), x1 = Math.min(W - 1, x0 + 41), y1 = Math.min(H - 1, y0 + 23);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) tileAt(s, x, y, time);
    for (const [x, y, r, c, a] of lights) glow(x, y, r + Math.sin(time / 11 + x) * 2, c, a);
    lights = [];

    for (const id in s.lairs) {   // 放置部屋：湧く床を光らせ、とどく範囲をわくで見せる
      const l = s.lairs[id], hot = !!(s.players[id] && s.players[id].wave), r = CORE_RANGE[l.level];
      if (Math.abs(l.x * TILE - cam.x - VW / 2) > VW || Math.abs(l.y * TILE - cam.y - VH / 2) > VH) continue;
      drawCore(l, time, hot);
      g.fillStyle = hot ? "#ffd257" : "#c3a4ff";
      for (const c of l.view.stand) { g.globalAlpha = 0.35 + 0.25 * Math.sin(time / 22 + c.x * 0.7); g.fillRect(c.x * TILE + 1, (c.y + 1) * TILE - 2, TILE - 2, 2); }
      g.globalAlpha = 0.45; g.strokeStyle = "#c3a4ff"; g.lineWidth = 1; g.setLineDash([4, 6]);
      g.strokeRect((l.x - r.x) * TILE + 0.5, (l.y - r.y) * TILE + 0.5, (r.x * 2 + 1) * TILE - 1, (r.y * 2 + 1) * TILE - 1);
      g.setLineDash([]); g.globalAlpha = 1;
      const full = l.chest.every((c) => c && c.n >= HWSim.chestMax(c.k)), stock = l.chest.reduce((a, c) => a + (c ? c.n : 0), 0);
      if (l.name && s.players[id] !== me) outlined(`${l.name}の部屋`, l.x * TILE + 8, l.y * TILE - 4, "#d9c5ff", 10);
      if (stock) outlined(full ? "箱がいっぱい!" : `たまり ${stock}こ`, l.x * TILE + 8, l.y * TILE - 4 + Math.sin(time / 20) * 2, "#ffd257", 10);
    }

    for (const m of s.mobs) {
      if (m.x < cam.x - 20 || m.x > cam.x + VW + 20 || m.y < cam.y - 20 || m.y > cam.y + VH + 20) continue;
      const img = HWSprites.get(m.kind, { flip: m.vx < 0 || (!m.vx && m.dir < 0), lv: m.lv, white: m.hurt > 6 });
      const k = m.grow ? 1 - m.grow / HWSim.TUNE.spawnGrow : 1, squash = m.kind === "slime" && m.ground ? Math.sin(time / 9 + m.id) * 0.06 : 0;
      const w = 16 * (k + squash * k), h = 16 * (k - squash * k);
      g.globalAlpha = m.grow ? 0.6 : 1;
      g.drawImage(img, m.x + m.w / 2 - w / 2, m.y + m.h + (m.kind === "slime" ? 1 : 2) - h, w, h);
      g.globalAlpha = 1;
      if (m.hp < m.maxHp) { g.fillStyle = "#1a1220"; g.fillRect(m.x - 1, m.y - 6, 14, 3); g.fillStyle = "#ff7a6b"; g.fillRect(m.x, m.y - 5, 12 * m.hp / m.maxHp, 1); }
    }

    for (const d of s.drops) {   // 落ちている物：半分の大きさで、ふわふわ浮かせて目立たせる
      if (d.x < cam.x - 20 || d.x > cam.x + VW + 20 || d.y < cam.y - 20 || d.y > cam.y + VH + 20) continue;
      if (d.t > HWSim.TUNE.drop.life - 600 && Math.floor(time / 8) % 2) continue;   // 消える10秒前から点滅
      const y = d.y - 2 + (d.ground ? Math.sin(time / 14 + d.id) * 1.5 : 0);
      g.globalAlpha = 0.25; g.fillStyle = DROP[d.k] || "#fff6e0"; g.beginPath(); g.arc(d.x + 4, y + 5, 7, 0, 7); g.fill(); g.globalAlpha = 1;
      g.drawImage(HWItems.icon(d.k), snap(d.x - 1), snap(y), 10, 10);
      if (d.n > 1) outlined(String(d.n), d.x + 11, y + 11, "#fff6e0", 8);
    }

    for (const id in s.players) {
      const p = s.players[id];
      if (p.down) { outlined("ばたんきゅー…", p.x + 6, p.y - 4, "#fff6e0", 10); g.save(); g.translate(p.x + 6, p.y + 8); g.rotate(Math.PI / 2); g.drawImage(HWSprites.get("idle"), -8, -8); g.restore(); continue; }
      if (p.name && p !== me) outlined(p.name, p.x + 6, p.y - 5, "#bfe6ff", 10);
      if (p.inv && Math.floor(p.inv / 4) % 2) continue;
      const moving = Math.abs(p.vx) > 0.3 && Math.floor(time / 7) % 2;
      g.drawImage(HWSprites.get(moving || !p.ground ? "walk" : "idle", { flip: p.dir < 0, suit: HWSim.GEAR[p.gear.armor].tier }), snap(p.x) - 2, snap(p.y) - 2);
    }

    // 手に持った道具：攻撃中は武器、掘っているときはつるはしを振って見せる
    for (const id in s.players) {
      const p = s.players[id], hold = p.swing ? p.gear.weapon : p.dig ? p.gear.pick : "";
      if (!hold || p.down) continue;
      const dir = hold === p.gear.pick && p.dig ? Math.sign(p.dig.x * TILE + 8 - p.x - 6) || p.dir : p.dir, k = p.swing ? 1 - p.swing / 10 : (time % 14) / 14;
      g.save(); g.translate(snap(p.x) + 6 + dir * 4, snap(p.y) + 9); g.scale(dir, 1); g.rotate(-0.9 + k * 1.9); g.drawImage(HWItems.icon(hold), -1, -15); g.restore();
    }

    for (const e of swings) {   // 振った範囲をそのまま弧で見せる
      g.globalAlpha = e.life / 9; g.strokeStyle = e.color; g.lineWidth = 3;
      for (const d of [1, -1]) { g.beginPath(); const a = d > 0 ? 0 : Math.PI, sweep = (1 - e.life / 9) * 0.9 + 0.3; g.ellipse(e.x, e.y, e.range, e.tall * 0.8, 0, a - sweep, a + sweep); g.globalAlpha = e.life / 9 * (d === e.dir ? 1 : 0.35); g.stroke(); }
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
      if (cursor.hint) outlined(cursor.hint.str, x + 8, y < cam.y + VH - 32 ? y + 27 : y - 5, cursor.hint.color, 10);
    }
    if (me.warp) { const k = me.warp / HWSim.TUNE.warp; g.strokeStyle = "#c3a4ff"; g.lineWidth = 3; g.beginPath(); g.arc(me.x + 6, me.y + 7, 16, -Math.PI / 2, -Math.PI / 2 + k * 6.28); g.stroke(); }
    g.setTransform(SCALE, 0, 0, SCALE, 0, 0);   // ここから下は画面に固定
    if (me.wave) {
      g.globalAlpha = 0.10 + 0.05 * Math.sin(time / 5); g.fillStyle = "#ffb000"; g.fillRect(0, 0, VW, VH); g.globalAlpha = 1;
      outlined("大湧き!", VW / 2, 58, "#ffd257", 28);
    }
  }

  // 地図：画面に入ったことのある所だけ描かれる
  const MINI = { [T.SOIL]: "#6b4a36", [T.ROCK]: "#5d6173", [T.BED]: "#211a2a", [T.PLAT]: "#e0a95f", [T.MOSS]: "#5fd0d6", [T.CORE]: "#d9c5ff", [T.ORE]: "#ffe98a", [T.COPPER]: "#f0935a", [T.YAMI]: "#b48aff", [T.TRAP]: "#c9c1db", [T.BENCH]: "#ffb27d",
    [T.IRON]: "#c5cede", [T.HOSHI]: "#9ff5ea", [T.TRUNK]: "#6b4630", [T.LEAF]: "#4f9440", [T.PLANK]: "#c08a5c", [T.BRICK]: "#959db3", [T.CLAY]: "#b9573f", [T.KAWARA]: "#4d70a8", [T.GLASS]: "#bff2ff", [T.LAMP]: "#ffd95e", [T.WOODWALL]: "#6a4a38", [T.STONEWALL]: "#4d5265", [T.DOOR]: "#a8734a", [T.LADDER]: "#a56d3b", [T.CHEST]: "#ffd257", [T.ICHEST]: "#ffd257", [T.COT]: "#e2574c" };
  function minimap(cv, s, me, seen) {
    const c = cv.getContext("2d");
    if (cv.width !== W) { cv.width = W; cv.height = H; }
    c.fillStyle = "#0d090f"; c.fillRect(0, 0, W, H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (!seen[y * W + x]) continue;
      c.fillStyle = MINI[s.tiles[y * W + x]] || (y < s.ground[x] ? "#6f86bd" : "#2b2033"); c.fillRect(x, y, 1, 1);
    }
    for (const id in s.lairs) { c.fillStyle = "#c08bff"; c.fillRect(s.lairs[id].x - 1, s.lairs[id].y - 1, 3, 3); }
    for (const id in s.players) if (s.players[id] !== me) { c.fillStyle = "#6fd0ff"; c.fillRect(HWSim.tileX(s.players[id]) - 1, HWSim.tileY(s.players[id]) - 1, 3, 3); }
    c.fillStyle = "#ff5a4d"; c.fillRect(HWSim.tileX(me) - 1, HWSim.tileY(me) - 1, 3, 3);
  }
  window.HWRender = { draw, follow, minimap, cam, VW, VH, onEvent, canvas };
})();
