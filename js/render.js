// 世界のうち、カメラに映る 40x22 マスを描く。論理サイズ 640x352 を2倍のキャンバスに描く（数字の文字をくっきりさせるため）
(function () {
  "use strict";
  const { TILE, W, H, T, LAYERS, CORE_RANGE, BIOMES, ZONES, layerAt, biomeAt, get, isSolid, isWall } = HWWorld, SCALE = 2, VW = 40 * TILE, VH = 22 * TILE;
  const canvas = document.getElementById("game"), g = canvas.getContext("2d");
  canvas.width = VW * SCALE; canvas.height = VH * SCALE;
  const cam = { x: 0, y: 0, ready: false };
  const parts = [], texts = [], swings = [], zaps = [];
  let shake = 0;
  const noise = (x, y, n) => { const v = Math.sin(x * 127.1 + y * 311.7 + n * 74.7) * 43758.5453; return v - Math.floor(v); };
  // 層ごとに色を変えて、深く来たことが見て分かるように
  const SOIL = [["#8a5b3c", "#9c6a45", "#744a33", "#c78d56"], ["#4f6b63", "#5d7d72", "#3f5650", "#86b39c"], ["#5c4270", "#6d5085", "#48325a", "#a27cc4"]];
  const ROCK = [["#6d7186", "#83889e", "#565a6e", "#9aa0b5"], ["#5b6b80", "#6f8198", "#48566a", "#93a7bd"], ["#4a4560", "#5b5575", "#39354c", "#7d76a0"]];
  const BED = ["#2c2436", "#372d44", "#211a2a", "#372d44"];
  const GEM = { [T.COPPER]: ["#b5562b", "#f0935a", "#ffd2ae"], [T.ORE]: ["#f2b938", "#ffe98a", "#fffbe0"], [T.YAMI]: ["#6a2fd6", "#b48aff", "#efe2ff"], [T.IRON]: ["#7b879e", "#c5cede", "#f4f7ff"], [T.HOSHI]: ["#2f9fb0", "#9ff5ea", "#ffffff"] };
  const TIER = ["#ffe9a8", "#ffb27d", "#fff6b0", "#c79bff", "#b8fff5"];   // 武器の段階ごとの、振ったときの色
  const BACK = [["#33253a", "#3b2c43"], ["#1f2f36", "#263a41"], ["#231733", "#2b1d3f"]];

  // 土地ごとの色：層の色に、その土地の色を混ぜる（深いほど薄く混ぜ、層のちがいも残す）
  const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)), mix = (a, b, k) => { const p = hex(a), q = hex(b); return "#" + p.map((v, i) => Math.round(v + (q[i] - v) * k).toString(16).padStart(2, "0")).join(""); };
  const LAND = [   // tint 混ぜる色と濃さ、grass 地表、sky 空、leaf 葉（暗・中・明）
    { tint: null, grass: "#7cc05a", sky: ["#4b6cb7", "#f0b48a"], leaf: ["#3f7d3a", "#5fa53f", "#79c152"] },
    { tint: "#dcb264", k: 0.62, grass: "#f2d690", sky: ["#5a9bd0", "#ffe0a0"], leaf: ["#6f7d3a", "#94a53f", "#b8c152"] },
    { tint: "#a9cdf0", k: 0.85, grass: "#ffffff", sky: ["#5a78b0", "#dcecf8"], leaf: ["#a8c4d8", "#dcecf8", "#ffffff"] },
    { tint: "#7a2a22", k: 0.6, grass: "#6e5a5a", sky: ["#3a1c30", "#e8683c"], leaf: ["#4a3a3a", "#6e4c44", "#a8503c"] },
    { tint: "#5a4a8c", k: 0.5, grass: "#4fa86a", sky: ["#33306e", "#c79af0"], leaf: ["#4a2f86", "#6a47b0", "#8f68d6"] },
  ];
  const dye = (table) => LAND.map((b) => table.map((row, l) => (b.tint ? row.map((c, i) => mix(c, mix(b.tint, i === 2 ? "#000000" : "#ffffff", [0, 0.12, 0.3, 0.35][i] || 0), b.k * [1, 0.75, 0.6][l])) : row)));
  const SOILS = dye(SOIL), ROCKS = LAND.map((b) => ROCK.map((row) => (b.tint ? row.map((c) => mix(c, b.tint, 0.22)) : row))), BACKS = LAND.map((b) => BACK.map((row) => (b.tint ? row.map((c) => mix(c, b.tint, 0.13)) : row)));
  const sky = [...LAND[0].sky];

  // ボスの絵（64×64 のポーズが 12列×2段）
  const POSE = ["idle", "run", "jump", "fall", "slash", "spin", "dash", "hurt", "cast", "dig", "carry", "chop", "climb", "up", "front", "front_run", "back", "back_run", "back34", "left", "left_run", "left_slash", "arts", "eat"];
  const FACE = {}; for (const k in HWSim.BOSSES) { FACE[k] = new Image(); FACE[k].src = `assets/boss/${k}.png`; }
  const MOVE_POSE = { leap: "jump", splash: "slash", noodle: "dash", boil: "cast", fire: "up", spiral: "spin", rocket: "up", fuse: "cast", combo: "dash", boomerang: "slash", checker: "cast", blink: "spin", chatter: "arts", wordwall: "arts", bounce: "jump", boulder: "carry", barrage: "up", call: "arts", dive: "dash", laser: "cast", ring: "arts", storm: "arts" };
  const SHOT = { soup: ["#e2552c", "#ffc25a", 6], spark: ["#ffd257", "#ffffff", 5], pad: ["#2b2433", "#e2574c", 6], word: ["#fff6e0", "#34488c", 6], rock: ["#8a7a6e", "#c9b9a8", 7], wave: ["#4aa8d8", "#d8fbff", 7] }, WORDS = "いや要するにつまり実は";

  // 置いた物 → 模様か絵の名前
  const PUT = Object.fromEntries(Object.entries(HWSim.ITEMS).map(([k, d]) => [d.tile, k]));
  const glow = (x, y, r, color, a) => { const v = g.createRadialGradient(x, y, 1, x, y, r); v.addColorStop(0, color); v.addColorStop(1, color.slice(0, 7) + "00"); g.globalAlpha = a; g.fillStyle = v; g.fillRect(x - r, y - r, r * 2, r * 2); g.globalAlpha = 1; };
  const LIGHTS = { [T.TORCH]: [42, "#ffb04a", 0.42], [T.LANTERN]: [58, "#ffd98a", 0.4], [T.LAMP]: [40, "#ffe9a0", 0.34], [T.TREASURE]: [34, "#ffd257", 0.4] };   // 宝箱は、暗い洞窟でも気づけるように光る
  // 家具の後ろに見せるかべ：左右に並んだ家具をたどって探し、なければ真上
  function wallNear(s, x, y) {
    for (const d of [-1, 1]) for (let k = 1; k < 16; k++) { const t = get(s.tiles, x + d * k, y); if (isWall(t)) return t; if (t === T.AIR || isSolid(t) || t === T.TRUNK || t === T.LEAF) break; }
    const up = get(s.tiles, x, y - 1);
    return isWall(up) ? up : 0;
  }
  let lights = [];
  // ダンジョン：層ごとに少し色を変えた、壊せない石組み。中の背景は暗いレンガ
  const DUN = [["#5b4a63", "#76628a", "#3a2e42", "#9c86b0"], ["#3f5a66", "#56788a", "#283b44", "#86aabb"], ["#4a3a6e", "#644f94", "#2c2244", "#9a82d0"]];
  const DBG = [["#2b2131", "#33283b"], ["#182630", "#1f303b"], ["#1d1530", "#251c3b"]];
  function dungeonBack(x, y, px, py) {
    const c = DBG[layerAt(y)]; g.fillStyle = c[0]; g.fillRect(px, py, TILE, TILE); g.fillStyle = c[1];
    const off = y % 2 ? 4 : 0; g.fillRect(px, py + 7, TILE, 1); g.fillRect(px + ((off + 12) % 16), py, 1, 7); g.fillRect(px + ((off + 4) % 16), py + 8, 1, 8);
    if ((x * 7 + y * 13) % 53 === 0) lights.push([px + 8, py + 6, 26, "#c08bff", 0.22]);   // ところどころの淡い光
  }
  function tileAt(s, x, y, time) {
    const t = get(s.tiles, x, y), px = x * TILE, py = y * TILE, tex = HWItems.TEX[PUT[t]];
    if (LIGHTS[t] && !(t === T.TREASURE && opened(x, y))) lights.push([px + 8, py + (t === T.TORCH ? 4 : 8), ...LIGHTS[t]]);
    if (t === T.DWALL) {
      const c = DUN[layerAt(y)]; g.fillStyle = c[2]; g.fillRect(px, py, TILE, TILE);
      for (let k = 0; k < 2; k++) for (let bx = -((y * 2 + k) % 2) * 4; bx < 16; bx += 8) { const a = Math.max(0, bx + 1), b = Math.min(16, bx + 8); if (b > a) { g.fillStyle = c[0]; g.fillRect(px + a, py + k * 8 + 1, b - a, 6); g.fillStyle = c[1]; g.fillRect(px + a, py + k * 8 + 1, b - a, 1); } }
      if (!isSolid(get(s.tiles, x, y - 1))) { g.fillStyle = c[3]; g.fillRect(px, py, TILE, 2); }
      return;
    }
    const placedIn = (t === T.PLAT || t === T.LADDER) && [[1, 0], [-1, 0], [0, -1], [0, 1]].some(([a, b]) => get(s.tiles, x + a, y + b) === T.DBACK);   // ダンジョンの中に置いた足場・はしご
    if (t === T.DBACK || t === T.DPLAT || t === T.TREASURE || placedIn) dungeonBack(x, y, px, py);
    if (isSolid(t) && !tex) {
      const lay = layerAt(y), land = biomeAt(x, y), c = t === T.BED ? BED : t === T.ROCK ? ROCKS[land][lay] : SOILS[land][lay];
      g.fillStyle = c[0]; g.fillRect(px, py, TILE, TILE);
      for (let i = 0; i < 6; i++) {
        g.fillStyle = noise(x, y, i) > 0.5 ? c[1] : c[2];
        g.fillRect(px + Math.floor(noise(x, y, i + 10) * 13), py + Math.floor(noise(x, y, i + 20) * 13), t === T.ROCK ? 4 : 2, 2);
      }
      // 空間に面したふちを明るく／暗くして、部屋の形を読みやすく
      if (!isSolid(get(s.tiles, x, y - 1))) { g.fillStyle = t === T.SOIL && y === s.ground[x] ? LAND[land].grass : c[3]; g.fillRect(px, py, TILE, y === s.ground[x] ? 4 : 3); }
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
    if (y >= s.ground[x] && t !== T.DBACK && t !== T.DPLAT && t !== T.TREASURE && !placedIn) {
    const back = BACKS[biomeAt(x, y)][layerAt(y)];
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
      const on = (a, b) => { const q = get(s.tiles, x + a, y + b); return q === T.LEAF || q === T.TRUNK; }, l = on(-1, 0) ? 0 : 2, r = on(1, 0) ? 0 : 2, u = on(0, -1) ? 0 : 2, leaf = LAND[biomeAt(x)].leaf;
      g.fillStyle = leaf[0]; g.fillRect(px + l, py + u, 16 - l - r, 16 - u);
      for (let i = 0; i < 7; i++) { g.fillStyle = noise(x, y, i) > 0.5 ? leaf[1] : leaf[2]; g.fillRect(px + 2 + Math.floor(noise(x, y, i + 9) * 10), py + 2 + Math.floor(noise(x, y, i + 3) * 10), 3, 2); }
    } else if (t === T.BOMB) { const b = Math.floor(time / 6) % 2; g.drawImage(HWItems.icon("bomb"), px, py + 1, TILE, TILE); if (b) { g.globalAlpha = 0.45; g.fillStyle = "#ff5a3c"; g.beginPath(); g.arc(px + 8, py + 10, 7, 0, 7); g.fill(); g.globalAlpha = 1; } }
    else if ([T.TORCH, T.LANTERN, T.CHEST, T.ICHEST, T.COT, T.TABLE, T.CHAIR, T.FLOWER].includes(t)) g.drawImage(HWItems.icon(PUT[t]), px, py + (t === T.TORCH || t === T.LANTERN ? 0 : t === T.CHEST || t === T.ICHEST ? 2 : 1), TILE, TILE);
    else if (t === T.TREASURE) {
      if (opened(x, y)) { g.globalAlpha = 0.35; g.drawImage(HWItems.icon("treasure"), px, py + 1, TILE, TILE); g.globalAlpha = 1; return; }   // 自分があけた宝箱は、戻るまで暗く見せる
      g.drawImage(HWItems.icon("treasure"), px, py + 1, TILE, TILE);
      const k = (time + x * 37) % 90; if (k < 20) { g.fillStyle = "#fffbe0"; const a = px + 3 + x % 3 * 4, b = py + 4 + y % 2 * 4, z = k < 10 ? k / 4 : (20 - k) / 4; g.fillRect(a - z, b, z * 2 + 1, 1); g.fillRect(a, b - z, 1, z * 2 + 1); }
    }
    else if (t === T.DPLAT) { const c = DUN[layerAt(y)]; g.fillStyle = c[1]; g.fillRect(px, py, TILE, 3); g.fillStyle = c[2]; g.fillRect(px, py + 3, TILE, 2); g.fillRect(px + 3, py + 5, 2, 3); g.fillRect(px + 11, py + 5, 2, 3); }
    else if (t === T.ETABLE) { g.drawImage(HWItems.icon("etable"), px, py + 1, TILE, TILE); const k = (time + x * 11) % 60; if (k < 30) { g.fillStyle = "#e6d8ff"; g.globalAlpha = 1 - k / 30; g.fillRect(px + 4 + (k % 7), py + 2 - k / 6, 1, 1); g.globalAlpha = 1; } }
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
  const MOB_COLOR = { slime: "#8fd45a", jelly: "#8fe3f0", roller: "#9aa3b5", bat: "#b58cff", saboten: "#6fae4a", sasori: "#c9783f", yukidama: "#dcecf8", tsurara: "#9fd8f2", magma: "#ff9a3c", hinotama: "#ffc83c", tobinasu: "#8a5fd0", obake: "#a98af0" }, DROP = { neba: "#c9ff8a", shizuku: "#d8fbff", stone: "#c3c9d8", copper: "#f0935a", hikari: "#ffe98a", yami: "#b48aff", soil: "#c78d56", wood: "#d9a876", iron: "#c5cede", hoshi: "#9ff5ea", hane: "#b89cf0", toge: "#f0d090", koori: "#a8e0f8", honoo: "#ff9a3c", nasu: "#a98af0", kara: "#ffb45a", tane: "#ffd257", ikari: "#ff7a6b", megane: "#bfe6ff", gameki: "#c9ff8a", scarf: "#ff9fc4" };
  function onEvent(e, me, mine) {   // me は、その出来事を起こした人
    if (e.type === "hit") { text(e.x, e.y - 2, String(e.dmg), "#fff6e0"); burst(e.x, e.y + 4, "#fff6e0", 3, 1.2); }
    else if (e.type === "kill") {
      burst(e.x, e.y, MOB_COLOR[e.kind], 10, 1.8);
    } else if (e.type === "chip") burst(e.x * TILE + 8, e.y * TILE + 8, TILE_COLOR[e.tile] || "#c08a5c", 2, 1);
    else if (e.type === "dug") burst(e.x * TILE + 8, e.y * TILE + 8, TILE_COLOR[e.tile] || "#c08a5c", 9, 1.6);
    else if (e.type === "boom") { const x = e.x * TILE + 8, y = e.y * TILE + 8; burst(x, y, "#ffd257", 24, 4); burst(x, y, "#f08a3c", 24, 3); burst(x, y, "#6d7186", 16, 2); if (mine) shake = 4; }
    else if (e.type === "use") burst(e.x + 6, e.y + 6, e.k === "potion" ? "#8fe3f0" : "#ffd257", 16, 1.8);
    else if (e.type === "swing") swings.push({ ...e, life: 9, color: TIER[HWSim.GEAR[me.gear.weapon].tier], tall: HWSim.stats(me).tall });
    else if (e.type === "zap") { zaps.push({ ...e, life: 12 }); for (const [x, y] of e.to) burst(x, y, ZAP[e.k], 5, 1.8); }
    else if (e.type === "loot") { const x = e.x * TILE + 8, y = e.y * TILE + 8; for (const c of ["#ffd257", "#fffbe0", "#ff9fc4"]) burst(x, y, c, 18, 3.2); if (e.k) text(x, y - 16, HWSim.nameOf(e.k) + (e.n > 1 ? ` ほか${e.n - 1}` : ""), "#ffd257", 14); if (mine) shake = 3; }
    else if (e.type === "enchant") { for (const c of ["#c3a4ff", "#e6d8ff", "#8fe3f0"]) burst(e.x + 6, e.y + 4, c, 16, 2.4); }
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
    else if (e.type === "shotDown") { burst(e.x, e.y, "#ff7a6b", 14, 2.4); burst(e.x, e.y, "#fff6e0", 8, 1.6); }   // 追いかけてくるコントローラーを撃ち落とした
    else if (e.type === "slam") { shake = Math.max(shake, 3); burst(e.x, e.y, "#d9c5a8", 18, 2.6); }
    else if (e.type === "burst") burst(e.x, e.y, "#ffd257", 16, 2.4);
    else if (e.type === "blink") burst(e.x, e.y, "#bfe6ff", 24, 2.2);
    else if (e.type === "endure") { shake = 5; text(e.x, e.y - 8, "こらえた！", "#ffd257", 18); }
    else if (e.type === "bossDown") { shake = 6; for (const c of ["#ffd257", "#ff9fc4", "#8fe3f0", "#ffffff"]) burst(e.x, e.y, c, 40, 5); }
    else if (e.type === "prize") text(e.x + 6, e.y - 22, `${HWSim.nameOf(e.k)} +${e.n}`, DROP[e.k] || "#ffd257", 14);
    else if (e.type === "lair") { const d = e.to - e.from, old = texts.findIndex((q) => q.lair); if (old >= 0) texts.splice(old, 1); text(e.x * TILE + 8, e.y * TILE - 2, `湧き ${d > 0 ? "+" : ""}${d}`, d > 0 ? "#8fff9a" : "#ff9a8a", 12); texts[texts.length - 1].lair = true; }
  }

  // アクセサリーの自動攻撃：指輪は火の玉の筋、腕輪は広がる輪、鈴は上から落ちるいなずま
  const ZAP = { xfire: "#ff9a3c", xring: "#d5dae6", xbolt: "#ffe98a" };
  function drawZap(e) {
    const k = 1 - e.life / 12; g.strokeStyle = g.fillStyle = ZAP[e.k]; g.globalAlpha = Math.min(1, e.life / 6);
    if (e.k === "xring") { g.lineWidth = 2; g.beginPath(); g.arc(e.x, e.y, 16 + k * 30, 0, 7); g.stroke(); }
    else for (const [x, y] of e.to) {
      if (e.k === "xfire") { const q = Math.min(1, k * 1.8); for (let i = 0; i < 4; i++) { const r = Math.max(0, q - i * 0.1), z = 6 - i; g.fillRect(e.x + (x - e.x) * r - z / 2, e.y + (y - e.y) * r - z / 2, z, z); } }
      else { g.lineWidth = 2; g.beginPath(); g.moveTo(x, y - 70); for (let i = 1; i < 5; i++) g.lineTo(x + (i % 2 ? 7 : -7), y - 70 + i * 14); g.lineTo(x, y); g.stroke(); }
    }
    g.globalAlpha = 1; e.life--;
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

  function drawBoss(m, time) {
    const def = HWSim.BOSSES[m.kind], img = FACE[m.kind], size = def.size || 64, cx = m.x + m.w / 2, foot = m.y + m.h, tell = m.act === "tell", tx = m.mx === undefined ? m.tx : m.mx, rage = m.hp < m.maxHp / 2;
    if (tell) {   // 予告：どこが危ないかを、技の前に床や線で見せる
      g.globalAlpha = 0.25 + 0.25 * (Math.floor(time / 5) % 2); g.fillStyle = "#ff5a3c";
      const band = (dir, len, h) => g.fillRect(dir > 0 ? cx : cx - len, foot - h, len, h);
      if (m.move === "dive") band(m.dir, 290, m.h);
      if (m.move === "combo") { band(m.dir, 240, m.h); g.globalAlpha /= 2; band(-m.dir, 240, m.h); }
      if (m.move === "noodle") { band(m.dir, 460, 12); if (rage) band(-m.dir, 460, 12); }
      if (m.move === "boulder") { band(m.dir, 400, 26); if (rage) band(-m.dir, 400, 26); }
      if (m.move === "leap" || m.move === "bounce") { g.beginPath(); g.ellipse(tx, foot - 2, m.w * 0.8, 7, 0, 0, 7); g.fill(); if (m.move === "leap") g.fillRect(tx - m.w / 2, foot - 120, m.w, 120); }
      g.globalAlpha = 1;
    }
    const pose = m.grow ? "front" : m.safe ? "hurt" : tell || m.act === "do" ? MOVE_POSE[m.move] : m.act === "rest" ? "idle" : Math.floor(time / 9) % 2 ? "run" : "idle", i = Math.max(0, POSE.indexOf(pose));
    if (rage && !m.grow) { g.globalAlpha = 0.18 + 0.1 * Math.sin(time / 5); g.fillStyle = "#ff3c2c"; g.beginPath(); g.arc(cx, m.y + m.h / 2, size * 0.55, 0, 7); g.fill(); g.globalAlpha = 1; }
    if (img.complete && img.naturalWidth) {
      g.save(); g.translate(snap(cx), snap(foot + size * 0.06 + (def.fly ? size * 0.18 : 0))); g.scale((m.dir < 0 ? -1 : 1) * (tell ? 1.05 : 1), tell ? 0.95 + 0.04 * Math.sin(time / 2) : 1);
      g.globalAlpha = m.grow ? 1 - m.grow / 100 : 1;
      if (m.hurt > 7 || (m.safe && Math.floor(time / 4) % 2)) g.filter = "brightness(1.7)";
      g.drawImage(img, i % 12 * 64, Math.floor(i / 12) * 64, 64, 64, -size / 2, -size, size, size);
      g.restore();
    }
    if (tell) outlined("！", cx, m.y - 12, "#ff7a6b", 24);   // 技のあとのすき（rest）には、文字を出さない（2026-12-28 本人の希望）
  }
  function drawShot(q, time) {
    const [a, b, r0] = SHOT[q.k], r = q.r || r0, on = Math.floor(time / 5) % 2;
    if (q.wait) {   // 予告：落ちてくる列／横に走る線／ここから出る、の3種類
      g.globalAlpha = 0.18 + 0.16 * on; g.fillStyle = a;
      if (q.warn === "row") g.fillRect(q.x - 7, q.y - 3, 14, 6);
      else if (q.warn === "dot") { g.beginPath(); g.arc(q.x, q.y, r + 3, 0, 7); g.fill(); }
      else { g.fillRect(q.x - 5, q.y, 10, 210); g.globalAlpha = 1; outlined("!", q.x, q.y + 172, "#ff7a6b", 14); }
      g.globalAlpha = 1; return;
    }
    if (q.flat) {   // 床に残る水たまり・はう めん
      g.globalAlpha = 0.55 + 0.2 * Math.sin(time / 6 + q.id); g.fillStyle = a; g.beginPath(); g.ellipse(q.x, q.y + 3, r + 4, 3, 0, 0, 7); g.fill();
      g.fillStyle = b; g.fillRect(q.x - 2, q.y + 1 - (time + q.id * 7) % 8, 2, 2); g.globalAlpha = 1; return;
    }
    g.globalAlpha = 0.35; g.fillStyle = b; g.beginPath(); g.arc(q.x, q.y, r + 3 + Math.sin(time / 4) * 1, 0, 7); g.fill(); g.globalAlpha = 1;
    if (q.k === "word") { outlined(WORDS[q.id % WORDS.length], q.x, q.y + 5, a, 14); return; }
    if (q.k === "pad") {
      g.save(); g.translate(q.x, q.y); g.rotate(time / 6 + q.id); g.drawImage(HWItems.icon("pad"), -7, -7, 14, 14); g.restore();
      if (q.maxHp && q.hp < q.maxHp) { g.fillStyle = "#1a1220"; g.fillRect(q.x - 8, q.y - 13, 16, 3); g.fillStyle = "#ff7a6b"; g.fillRect(q.x - 7, q.y - 12, 14 * Math.max(0, q.hp) / q.maxHp, 1); }   // 追いかけてくるコントローラーの残りの体力
      return;
    }
    g.fillStyle = a; g.beginPath(); g.arc(q.x, q.y, r, 0, 7); g.fill(); g.fillStyle = b; g.beginPath(); g.arc(q.x - r * 0.15, q.y - r * 0.15, r * 0.5, 0, 7); g.fill();
  }

  let viewer = null;   // 画面を見ている人（宝箱は人ごとなので、その人があけたかで見え方が変わる）
  const opened = (x, y) => !!(viewer && viewer.looted && viewer.looted[y * W + x]);
  function draw(s, me, cursor) {
    const time = s.time;
    viewer = me;
    g.setTransform(SCALE, 0, 0, SCALE, 0, 0);
    g.imageSmoothingEnabled = false;
    const land = LAND[biomeAt(Math.floor((cam.x + VW / 2) / TILE))], air = g.createLinearGradient(0, -cam.y, 0, -cam.y + 40 * TILE);
    for (const i of [0, 1]) sky[i] = Math.abs(hex(sky[i])[0] - hex(land.sky[i])[0]) + Math.abs(hex(sky[i])[2] - hex(land.sky[i])[2]) < 24 ? land.sky[i] : mix(sky[i], land.sky[i], 0.06);   // 土地が変わると、空の色もゆっくり変わる
    air.addColorStop(0, sky[0]); air.addColorStop(0.75, sky[1]); air.addColorStop(1, "#33253a");
    g.fillStyle = air; g.fillRect(0, 0, VW, VH);
    if (shake > 0) { const q = () => Math.round((Math.random() - 0.5) * shake) / 2; g.translate(q(), q()); shake--; }   // 0.5刻みにしないとマスの間に線が出る
    g.translate(-snap(cam.x), -snap(cam.y));
    const x0 = Math.max(0, Math.floor(cam.x / TILE)), y0 = Math.max(0, Math.floor(cam.y / TILE)), x1 = Math.min(W - 1, x0 + 41), y1 = Math.min(H - 1, y0 + 23);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) tileAt(s, x, y, time);
    for (const [x, y, r, c, a] of lights) glow(x, y, r + Math.sin(time / 11 + x) * 2, c, a);
    lights = [];

    if (api.bench) {   // 作業台：まわりのチェストを使える範囲を円で見せ、範囲に入っているチェストを光らせる
      const b = api.bench, r = HWSim.TUNE.benchChests * TILE;
      g.globalAlpha = 0.5 + 0.15 * Math.sin(time / 15); g.strokeStyle = "#ffd257"; g.lineWidth = 1; g.setLineDash([4, 6]);
      g.beginPath(); g.arc((b.x + 0.5) * TILE, (b.y + 0.5) * TILE, r, 0, Math.PI * 2); g.stroke(); g.setLineDash([]);
      g.globalAlpha = 0.08; g.fillStyle = "#ffd257"; g.fill(); g.globalAlpha = 1;
      for (const i of b.chests || []) { const x = i % W, y = Math.floor(i / W); g.strokeStyle = "#ffd257"; g.lineWidth = 1; g.strokeRect(x * TILE + 0.5, y * TILE + 0.5, TILE - 1, TILE - 1); }
    }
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
      if (HWSim.MOBS[m.kind].boss) continue;
      if (m.x < cam.x - 20 || m.x > cam.x + VW + 20 || m.y < cam.y - 20 || m.y > cam.y + VH + 20) continue;
      const img = HWSprites.get(m.kind, { flip: m.vx < 0 || (!m.vx && m.dir < 0), lv: m.lv, white: m.hurt > 6 });
      const k = m.grow ? 1 - m.grow / HWSim.TUNE.spawnGrow : 1, soft = (HWSim.MOBS[m.kind].ai || m.kind) === "slime", squash = soft && m.ground ? Math.sin(time / 9 + m.id) * 0.06 : 0;
      const w = 16 * (k + squash * k), h = 16 * (k - squash * k);
      g.globalAlpha = m.grow ? 0.6 : 1;
      g.drawImage(img, m.x + m.w / 2 - w / 2, m.y + m.h + (soft ? 1 : 2) - h, w, h);
      g.globalAlpha = 1;
      if (m.hp < m.maxHp) { g.fillStyle = "#1a1220"; g.fillRect(m.x - 1, m.y - 6, 14, 3); g.fillStyle = "#ff7a6b"; g.fillRect(m.x, m.y - 5, 12 * m.hp / m.maxHp, 1); }
    }

    for (const m of s.mobs) if (HWSim.MOBS[m.kind].boss) drawBoss(m, time);
    for (const q of s.shots) drawShot(q, time);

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

    for (const id in s.players) {   // まわり石の腕輪：石がまわりを飛んで見える
      const p = s.players[id]; if (p.down || !HWSim.ACC.some((q) => p.gear[q] === "xring")) continue;
      for (let i = 0; i < 3; i++) { const a = time / 14 + i * 2.094, x = p.x + 6 + Math.cos(a) * 22, y = p.y + 7 + Math.sin(a) * 14; g.fillStyle = "#1d1424"; g.fillRect(x - 3, y - 3, 6, 6); g.fillStyle = "#9aa3b5"; g.fillRect(x - 2, y - 2, 4, 4); g.fillStyle = "#d5dae6"; g.fillRect(x - 2, y - 2, 2, 2); }
    }
    for (const e of zaps) drawZap(e);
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
    for (const list of [parts, texts, swings, zaps]) for (let i = list.length - 1; i >= 0; i--) if (list[i].life <= 0) list.splice(i, 1);

    if (me.dig) { g.fillStyle = "#1a1220"; g.fillRect(me.dig.x * TILE, me.dig.y * TILE + 6, 16, 4); g.fillStyle = "#ffd257"; g.fillRect(me.dig.x * TILE + 1, me.dig.y * TILE + 7, 14 * me.dig.n / me.dig.need, 2); }
    if (cursor) {
      const x = cursor.x * TILE, y = cursor.y * TILE;
      g.strokeStyle = cursor.ok ? "#fff6e0" : "#e2574c"; g.globalAlpha = cursor.ok ? 1 : 0.6; g.lineWidth = 1; g.strokeRect(x + 0.5, y + 0.5, 15, 15); g.globalAlpha = 1;
      if (cursor.hint) outlined(cursor.hint.str, x + 8, y < cam.y + VH - 32 ? y + 27 : y - 5, cursor.hint.color, 10);
    }
    if (me.warp) { const k = me.warp / HWSim.TUNE.warp; g.strokeStyle = "#c3a4ff"; g.lineWidth = 3; g.beginPath(); g.arc(me.x + 6, me.y + 7, 16, -Math.PI / 2, -Math.PI / 2 + k * 6.28); g.stroke(); }
    g.setTransform(SCALE, 0, 0, SCALE, 0, 0);   // ここから下は画面に固定
    const boss = s.mobs.filter((m) => HWSim.MOBS[m.kind].boss).sort((a, b) => Math.abs(a.x - me.x) - Math.abs(b.x - me.x))[0];
    if (boss) {   // ボスの体力は、画面の上に大きく
      const w = 360, x = VW / 2 - w / 2, k = Math.max(0, boss.hp / boss.maxHp);
      outlined(HWSim.BOSSES[boss.kind].name, VW / 2, 18, "#fff6e0", 14);
      g.fillStyle = "#1a1220"; g.fillRect(x - 2, 23, w + 4, 11); g.fillStyle = "#4a2430"; g.fillRect(x, 25, w, 7); g.fillStyle = k < 0.5 ? "#ff5a3c" : "#ffb52e"; g.fillRect(x, 25, w * k, 7); g.fillStyle = "#1a1220"; g.fillRect(VW / 2 - 1, 25, 2, 7);
    }
    if (me.wave) {
      g.globalAlpha = 0.10 + 0.05 * Math.sin(time / 5); g.fillStyle = "#ffb000"; g.fillRect(0, 0, VW, VH); g.globalAlpha = 1;
      outlined("大湧き!", VW / 2, 66, "#ffd257", 28);
    }
  }

  // 地図：画面に入ったことのある所だけ描かれる
  const MINI = { [T.SOIL]: "#6b4a36", [T.ROCK]: "#5d6173", [T.BED]: "#211a2a", [T.PLAT]: "#e0a95f", [T.MOSS]: "#5fd0d6", [T.CORE]: "#d9c5ff", [T.ORE]: "#ffe98a", [T.COPPER]: "#f0935a", [T.YAMI]: "#b48aff", [T.TRAP]: "#c9c1db", [T.BENCH]: "#ffb27d",
    [T.IRON]: "#c5cede", [T.HOSHI]: "#9ff5ea", [T.TRUNK]: "#6b4630", [T.LEAF]: "#4f9440", [T.PLANK]: "#c08a5c", [T.BRICK]: "#959db3", [T.CLAY]: "#b9573f", [T.KAWARA]: "#4d70a8", [T.GLASS]: "#bff2ff", [T.LAMP]: "#ffd95e", [T.WOODWALL]: "#6a4a38", [T.STONEWALL]: "#4d5265", [T.DOOR]: "#a8734a", [T.LADDER]: "#a56d3b", [T.CHEST]: "#ffd257", [T.ICHEST]: "#ffd257", [T.TREASURE]: "#ff6fd0", [T.COT]: "#e2574c", [T.DWALL]: "#8a74a8", [T.DBACK]: "#3a2c48", [T.DPLAT]: "#8a74a8", [T.ETABLE]: "#c3a4ff" };
  // 世界が広いので、1マス1ドットの地図を裏で1枚作り、そこから切り出して見せる
  const whole = document.createElement("canvas"), wc = whole.getContext("2d"), dots = wc.createImageData(W, H), paper = new Uint32Array(dots.data.buffer);
  whole.width = W; whole.height = H;
  const rgb = (c) => { const [r, q, b] = hex(c); return (255 << 24 | b << 16 | q << 8 | r) >>> 0; };
  const INK = Object.fromEntries(Object.entries(MINI).map(([k, c]) => [k, rgb(c)])), DARK = rgb("#0d090f"), CAVE = rgb("#2b2033");
  const GROUND = LAND.map((b) => [0, 1, 2].map((l) => rgb(b.tint ? mix(["#6b4a36", "#46605a", "#4f3a62"][l], b.tint, b.k * 0.8) : ["#6b4a36", "#46605a", "#4f3a62"][l]))), AIR = LAND.map((b) => rgb(mix(b.sky[0], b.sky[1], 0.35)));
  function survey(s, seen) {
    for (let y = 0, i = 0; y < H; y++) { const l = layerAt(y); for (let x = 0; x < W; x++, i++) { const t = s.tiles[i]; paper[i] = !seen[i] ? DARK : t === T.SOIL ? GROUND[biomeAt(x, y)][l] : INK[t] || (y < s.ground[x] ? AIR[biomeAt(x)] : CAVE); } }
    wc.putImageData(dots, 0, 0);
  }
  function marks(c, s, me, ox, oy, k, z) {
    const dot = (x, y, color) => { c.fillStyle = color; c.fillRect((x - ox) * k - z / 2, (y - oy) * k - z / 2, z, z); };
    for (const id in s.lairs) dot(s.lairs[id].x, s.lairs[id].y, "#c08bff");
    if (me.bed) dot(me.bed.x, me.bed.y, "#ffd257");
    for (const m of s.mobs) if (HWSim.MOBS[m.kind].boss) dot((m.x + m.w / 2) / TILE, m.y / TILE, "#ff9a3c");
    for (const id in s.players) if (s.players[id] !== me) dot(HWSim.tileX(s.players[id]), HWSim.tileY(s.players[id]), "#6fd0ff");
    dot(HWSim.tileX(me), HWSim.tileY(me), "#ff5a4d");
  }
  function minimap(cv, s, me, seen) {   // 右の小さい地図：自分のまわりだけ
    const c = cv.getContext("2d"), w = 160, h = 100, ox = Math.max(0, Math.min(W - w, HWSim.tileX(me) - w / 2)), oy = Math.max(0, Math.min(H - h, HWSim.tileY(me) - h / 2));
    if (cv.width !== w) { cv.width = w; cv.height = h; }
    survey(s, seen); c.drawImage(whole, ox, oy, w, h, 0, 0, w, h); marks(c, s, me, ox, oy, 1, 3);
  }
  function bigmap(cv, s, me) {   // [M] の大きい地図：全体
    const c = cv.getContext("2d"), top = 34;
    if (cv.width !== W) { cv.width = W; cv.height = H + top; }
    c.fillStyle = "#1a1220"; c.fillRect(0, 0, W, top); c.drawImage(whole, 0, top);
    c.font = "16px DotGothic16, sans-serif"; c.textAlign = "center";
    let from = 0;
    for (const z of ZONES) { const been = me.lands && me.lands[z.b]; c.fillStyle = LAND[z.b].grass; c.fillRect(from + 1, top - 5, z.to - from - 2, 4); c.fillStyle = "#fff6e0"; c.fillText(been ? BIOMES[z.b].name : "？？？", (from + z.to) / 2, 20); from = z.to; }
    c.textAlign = "left"; c.font = "11px DotGothic16, sans-serif";
    LAYERS.forEach((l, i) => { if (!i) return; c.strokeStyle = "#ffffff55"; c.setLineDash([3, 5]); c.beginPath(); c.moveTo(0, l.top + top); c.lineTo(W, l.top + top); c.stroke(); c.setLineDash([]); c.fillStyle = "#ffffffaa"; c.fillText(l.name, 6, l.top + top + 12); });
    marks(c, s, me, 0, -top, 1, 6);
  }
  // bench は画面側が決める「いま範囲を見せる作業台」（{ x, y, chests }。なければ null）
  const api = { draw, follow, minimap, bigmap, cam, VW, VH, onEvent, canvas, bench: null };
  window.HWRender = api;
})();
