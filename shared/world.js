// 世界（地形）と「放置部屋の見立て」。画面には一切触らない：ブラウザ・サーバー・テストで同じものを使う
(function (root) {
  "use strict";
  const TILE = 16, W = 960, H = 240, SKY = 22;   // SKY より上はずっと空
  // SOIL〜BED と鉱石（COPPER 銅・IRON 鉄・ORE ひかり石・YAMI やみ水晶・HOSHI ほしのかけら）、建築ブロック（PLANK〜LAMP）は壁。DOOR は敵にだけ壁。
  // PLAT は上にだけ乗れる足場。MOSS（水ごけ）・CORE（湧き石）・TRAP（トゲ玉）・BENCH（作業台）・TREASURE（地下の宝箱）はすり抜ける
  const T = { AIR: 0, SOIL: 1, ROCK: 2, BED: 3, PLAT: 4, MOSS: 5, CORE: 6, ORE: 7, TRAP: 8, COPPER: 9, YAMI: 10, BENCH: 11,
    IRON: 12, HOSHI: 13, TRUNK: 14, LEAF: 15, PLANK: 16, BRICK: 17, CLAY: 18, GLASS: 19, KAWARA: 20, LAMP: 21, WOODWALL: 22, STONEWALL: 23, DOOR: 24, LADDER: 25,
    TORCH: 26, LANTERN: 27, CHEST: 28, ICHEST: 29, COT: 30, TABLE: 31, CHAIR: 32, FLOWER: 33, BOMB: 34, TREASURE: 35,
    DWALL: 36, DBACK: 37, DPLAT: 38, ETABLE: 39 };
  // ダンジョン：DWALL（壊せない壁）・DBACK（中の背景。通れて、敵が湧き、物は置けない）・DPLAT（壊せない足場）。ETABLE はエンチャント台
  const SOLID = new Uint8Array(64);
  for (const k of ["SOIL", "ROCK", "BED", "ORE", "COPPER", "YAMI", "IRON", "HOSHI", "PLANK", "BRICK", "CLAY", "GLASS", "KAWARA", "LAMP", "DOOR", "DWALL"]) SOLID[T[k]] = 1;
  // 横の土地（バイオーム）。to はその土地の右はし。danger の分だけ、同じ深さでも敵のレベルが上がる。mobs はその土地だけの敵
  const BIOMES = [
    { name: "草原", danger: 0, mobs: {} },
    { name: "かわきの砂漠", danger: 1, mobs: { saboten: 0.6, sasori: 0.4 } },
    { name: "しずかな雪原", danger: 1, mobs: { yukidama: 0.55, tsurara: 0.45 } },
    { name: "火の山", danger: 2, mobs: { magma: 0.6, hinotama: 0.4 } },
    { name: "ナス畑", danger: 2, mobs: { tobinasu: 0.6, obake: 0.4 } },
  ];
  const ZONES = [{ to: 170, b: 3 }, { to: 330, b: 1 }, { to: 630, b: 0 }, { to: 790, b: 2 }, { to: W, b: 4 }];   // 左から順に
  // 境目は深さで少しゆれる（まっすぐな線だと作り物に見えるため）
  const biomeAt = (x, y = 0) => { const q = x + Math.round(Math.sin(y / 7) * 2 + Math.sin(y / 19) * 4); return ZONES.find((z) => q < z.to || z.to === W).b; };
  // 深さの層。top はその層が始まる行。hard は土や岩の硬さの倍率。mobs は自然に湧く敵の割合
  const LAYERS = [
    { name: "地上と浅い土", top: 0, lv: 1, hard: 1, mobs: { slime: 1 } },
    { name: "しめった洞窟", top: 92, lv: 2, hard: 1.8, mobs: { slime: 0.45, jelly: 0.35, roller: 0.2 } },
    { name: "ふかい闇", top: 160, lv: 3, hard: 3, mobs: { slime: 0.2, jelly: 0.3, roller: 0.28, bat: 0.22 } },
  ];
  const layerAt = (y) => (y >= LAYERS[2].top ? 2 : y >= LAYERS[1].top ? 1 : 0);
  const lvAt = (x, y) => LAYERS[layerAt(y)].lv + BIOMES[biomeAt(x, y)].danger;   // その場所の敵のレベル（1〜5）
  // 湧き石のレベルごとの届く範囲（中心から何マスか）
  const CORE_RANGE = [null, { x: 9, y: 5 }, { x: 12, y: 7 }, { x: 16, y: 9 }];
  const MIN_FLOOR = 4;   // 同じ高さに立てる床がこれだけあれば「1段」と数える

  function rng(state) {   // 種つき乱数。同じ種なら同じ結果になるのでテストできる
    state.seed = (state.seed + 0x6D2B79F5) | 0;
    let t = state.seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  const idx = (x, y) => y * W + x;
  const inside = (x, y) => x >= 0 && y >= 0 && x < W && y < H;
  const get = (tiles, x, y) => (inside(x, y) ? tiles[idx(x, y)] : T.BED);
  const isSolid = (t) => SOLID[t] === 1;
  const blocksPeople = (t) => SOLID[t] === 1 && t !== T.DOOR;   // ドアは、人と落とし物だけ通れる
  const isWall = (t) => t === T.WOODWALL || t === T.STONEWALL;   // 背景のかべ。通り抜けられ、敵が湧かない
  // 立てる場所：足もとが床で、頭の上までの2マスが空いている（足場を詰めこんだり、トゲ玉を置いたマスは数えない）
  const isPlat = (t) => t === T.PLAT || t === T.DPLAT;   // 上にだけ乗れる床
  const open = (tiles, x, y) => { const t = get(tiles, x, y); return !isSolid(t) && !isPlat(t) && t !== T.TRAP && !isWall(t); };
  const standable = (tiles, x, y) => {
    const below = get(tiles, x, y + 1);
    return (isSolid(below) || isPlat(below)) && open(tiles, x, y) && open(tiles, x, y - 1);
  };
  const inDungeon = (tiles, x, y) => { const t = get(tiles, x, y); return t === T.DBACK || t === T.DPLAT || t === T.TREASURE; };

  // 木：幹 h マスと葉。まわりが空いていて、根もとが土のときだけ植わる。戻り値は変えたマス（植えられなければ null）
  const treeTiles = (t) => {
    const out = [];
    for (let k = 0; k < t.h; k++) out.push([t.x, t.y - k, T.TRUNK]);
    for (let dy = 0; dy < 3; dy++) for (let dx = -2; dx <= 2; dx++) if (Math.abs(dx) + (dy === 2 ? 1 : 0) + (dy === 0 && dx ? 1 : 0) < 3 && !(dy === 0 && !dx)) out.push([t.x + dx, t.y - t.h + 1 - dy, T.LEAF]);
    return out;
  };
  function plant(tiles, t) {
    const list = treeTiles(t);
    if (get(tiles, t.x, t.y + 1) !== T.SOIL || list.some(([x, y]) => get(tiles, x, y) !== T.AIR)) return null;
    for (const [x, y, k] of list) tiles[idx(x, y)] = k;
    return list;
  }

  const STAR_TOP = 208;   // ほしのかけらが出る、いちばん深いところ
  // 鉱石：層ごとに採れる物がちがう。2〜4こかたまりで、洞窟の壁ぎわに多い
  function addVein(tiles, ground, R, tile, count, top, bottom, ok) {
    let left = count;
    for (let n = 0; n < 600000 && left > 0; n++) {
      let x = 1 + Math.floor(R() * (W - 2)), y = top + Math.floor(R() * (bottom - top));
      const soil = (a, b) => b >= top && b < bottom && b > ground[a] + 2 && (get(tiles, a, b) === T.SOIL || get(tiles, a, b) === T.ROCK) && (!ok || ok(a, b));
      if (!soil(x, y)) continue;
      const near = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => get(tiles, x + dx, y + dy) === T.AIR);
      if (!near && R() > 0.05) continue;
      for (let k = 1 + Math.floor(R() * 4); k > 0 && left > 0; k--) {
        if (soil(x, y)) { tiles[idx(x, y)] = tile; left--; }
        if (R() < 0.5) x = Math.max(1, Math.min(W - 2, x + (R() < 0.5 ? 1 : -1))); else y += R() < 0.5 ? 1 : -1;
      }
    }
  }
  function generate(seed) {
    const r = { seed }, R = () => rng(r);
    let tiles = new Array(W * H).fill(T.AIR);
    // 地面の起伏。出発点のまわりは平ら。土地ごとにちがう：砂漠はなだらかな砂丘、雪原は大きな丘、火の山は高い山
    const home = { x: W / 2, y: 0 }, ground = [], a = R() * 9, b = R() * 9, WAVE = [2, 2.5, 4, 3, 1.5];
    let wave = 2;
    for (let x = 0; x < W; x++) {
      const flat = Math.min(1, Math.max(0, (Math.abs(x - home.x) - 6) / 12));
      wave += (WAVE[biomeAt(x)] - wave) * 0.05;   // 境目に崖ができないよう、少しずつ変える
      ground.push(Math.round(SKY + 12 + flat * (Math.sin(x / 9 + a) * wave + Math.sin(x / 23 + b) * wave * 0.7) - 7 * Math.exp(-(((x - 85) / 35) ** 2))));
    }
    home.y = ground[home.x] - 1;
    // 洞窟：ばらばらの穴を、まわりにならして丸くつなげる
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (y < ground[x]) continue;
      tiles[idx(x, y)] = y - ground[x] > 7 && R() < 0.455 ? T.AIR : T.SOIL;
    }
    for (let n = 0; n < 4; n++) {
      const next = tiles.slice();
      for (let y = SKY; y < H; y++) for (let x = 0; x < W; x++) {
        if (y < ground[x] + 6) continue;
        let walls = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (isSolid(get(tiles, x + dx, y + dy))) walls++;
        next[idx(x, y)] = walls >= 5 ? T.SOIL : T.AIR;
      }
      tiles = next;
    }
    // 岩のかたまり。深いほど多い
    for (let i = 0; i < 2200; i++) {
      const cx = Math.floor(R() * W), cy = SKY + 20 + Math.floor(Math.sqrt(R()) * (H - SKY - 20)), size = 1 + R() * 2.6;
      for (let y = Math.max(0, cy - 4); y < Math.min(H, cy + 5); y++) for (let x = Math.max(0, cx - 4); x < Math.min(W, cx + 5); x++) {
        if (Math.hypot(x - cx, y - cy) < size && tiles[idx(x, y)] === T.SOIL) tiles[idx(x, y)] = T.ROCK;
      }
    }
    // 入口：地上から最初の洞窟まで、下り坂を掘っておく（どこへ行けばいいか見て分かるように）。どの土地にもある
    const ramp = (x0, dir) => { for (let i = 0; i < 30; i++) { const x = x0 + dir * i, y = ground[x0] + Math.floor(i * 0.75) - 1; for (let k = -2; k <= 1; k++) if (inside(x, y + k)) tiles[idx(x, y + k)] = T.AIR; } };
    ramp(home.x + 7, 1);
    for (const [x, dir] of [[390, -1], [575, 1], [280, 1], [215, -1], [120, 1], [45, 1], [680, -1], [740, 1], [840, 1], [910, -1]]) ramp(x, dir);
    const vein = (...q) => addVein(tiles, ground, R, ...q);
    vein(T.COPPER, 820, SKY + 14, LAYERS[1].top);
    vein(T.IRON, 1050, 62, LAYERS[2].top);
    vein(T.ORE, 980, LAYERS[1].top + 2, H - 1);
    vein(T.YAMI, 840, LAYERS[2].top + 2, H - 1);
    vein(T.HOSHI, 520, STAR_TOP, H - 1);
    // 自然の水ごけ
    for (let y = LAYERS[1].top; y < H - 1; y++) for (let x = 1; x < W - 1; x++) if (tiles[idx(x, y)] === T.AIR && standable(tiles, x, y) && R() < 0.06) tiles[idx(x, y)] = T.MOSS;
    const trees = [], WOODS = [0.45, 0.1, 0.5, 0.12, 0.35];
    for (let x = 3; x < W - 3; x++) {
      if (Math.abs(x - home.x) < 5 || (x > home.x + 5 && x < home.x + 31) || R() > WOODS[biomeAt(x)]) continue;
      const tree = { x, y: ground[x] - 1, h: 3 + Math.floor(R() * 3) };
      if (plant(tiles, tree)) { trees.push(tree); x += 4; }
    }
    for (let y = 0; y < H; y++) { tiles[idx(0, y)] = T.BED; tiles[idx(W - 1, y)] = T.BED; }
    for (let x = 0; x < W; x++) tiles[idx(x, H - 1)] = T.BED;
    return { tiles, ground, home, trees };
  }

  // ---- 地下のダンジョン ----
  // 2階建て・1階に3部屋。外の壁は壊せず、出入りは左下と右上の入口だけ。上の階へは真ん中の部屋の足場でのぼる。
  // 宝箱を置く場所（spots）は決まっていて、あけると時間をおいて同じ場所に戻る（中身はあけるたびに決まる）
  const DW = 46, DH = 25;
  const SLOTS_X = [[110, 300, 700], [60, 250, 450, 650, 860], [160, 380, 600, 820]];   // 層ごとの、ダンジョンの真ん中のおよその列
  const NATURAL = new Set([T.AIR, T.SOIL, T.ROCK, T.COPPER, T.IRON, T.ORE, T.YAMI, T.HOSHI, T.MOSS, T.TREASURE]);
  function stampDungeon(tiles, x0, y0, R) {
    const set = (x, y, t) => { if (inside(x, y)) tiles[idx(x, y)] = t; };
    for (let y = y0; y < y0 + DH; y++) for (let x = x0; x < x0 + DW; x++) set(x, y, x < x0 + 2 || x >= x0 + DW - 2 || y < y0 + 2 || y >= y0 + DH - 2 ? T.DWALL : T.DBACK);
    const slab = y0 + 12, left = x0 + 2, right = x0 + DW - 3, cols = [left + 14, left + 28];
    for (let x = left; x <= right; x++) set(x, slab, T.DWALL);
    for (const c of cols) for (const [top, bottom] of [[y0 + 2, slab - 1], [slab + 1, y0 + DH - 3]]) for (let y = top; y <= bottom - 4; y++) set(c, y, T.DWALL);   // 部屋の仕切り（床から4マスは通れる）
    const mid = left + 21;
    for (let x = mid - 1; x <= mid + 1; x++) set(x, slab, T.DPLAT);   // 上の階への穴（足場なので、下から通れて上に立てる）
    [[y0 + 21, -4], [y0 + 18, 1], [y0 + 15, -4]].forEach(([y, dx]) => { for (let k = 0; k < 4; k++) set(mid + dx + k, y, T.DPLAT); });
    for (let y = y0 + 19; y <= y0 + 22; y++) for (const x of [x0, x0 + 1]) set(x, y, T.DBACK);   // 入口：左下
    for (let y = y0 + 8; y <= y0 + 11; y++) for (const x of [x0 + DW - 2, x0 + DW - 1]) set(x, y, T.DBACK);   // 入口：右上
    const tunnel = (x, y, dir) => {   // 入口から、外の洞窟までつなぐ
      for (let i = 0; i < 40; i++, x += dir) {
        let air = 0;
        for (let k = 0; k < 4; k++) { const q = get(tiles, x, y - k); if (q === T.AIR) air++; else if (NATURAL.has(q)) set(x, y - k, T.AIR); }
        if (air >= 3 && i > 1) break;
      }
    };
    tunnel(x0 - 1, y0 + 22, -1); tunnel(x0 + DW, y0 + 11, 1);
    const rooms = [];
    for (const [floor] of [[slab - 1], [y0 + DH - 3]]) for (let r = 0; r < 3; r++) rooms.push({ floor, a: [left, cols[0] + 1, cols[1] + 1][r] + 1, b: [cols[0] - 1, cols[1] - 1, right][r] - 1, r });
    const spots = [];
    for (const room of rooms) {
      if (room.floor > slab && room.r === 1) continue;   // 下の真ん中は、のぼる足場の部屋
      let x = room.a + 1 + Math.floor(R() * (room.b - room.a - 2)), y = room.floor;
      if (R() < 0.45) { const lx = Math.max(room.a, Math.min(room.b - 4, x - 2)); for (let k = 0; k < 5; k++) set(lx + k, room.floor - 2, T.DPLAT); x = lx + 2; y = room.floor - 3; }   // 少し高い棚の上（ふつうのくつのジャンプでも乗れる高さ。4マス上だと届かなかった）
      set(x, y, T.TREASURE); spots.push(idx(x, y));
    }
    return { x: x0, y: y0, w: DW, h: DH, spots };
  }
  // ok(i) が false のマス（人の建物・放置部屋のまわり）にはかからないように置く。前の版の世界に足すときにも使う
  function placeDungeons(tiles, ground, seed, ok = () => true) {
    const r = { seed: (seed ^ 0x2c1b3c6d) | 0 }, R = () => rng(r), out = [];
    const bands = [[0, 52, LAYERS[1].top - DH - 2], [1, LAYERS[1].top + 4, LAYERS[2].top - DH - 2], [2, LAYERS[2].top + 4, H - DH - 3]];
    for (const [layer, top, bottom] of bands) for (const cx of SLOTS_X[layer]) {
      for (let tryN = 0; tryN < 10; tryN++) {
        const x0 = Math.max(4, Math.min(W - DW - 4, cx - DW / 2 + Math.round((R() - 0.5) * (tryN ? 90 : 50)))), hill = Math.max(...ground.slice(x0 - 4, x0 + DW + 4));
        const y0 = Math.max(top, hill + 16) + Math.floor(R() * Math.max(1, bottom - Math.max(top, hill + 16)));
        if (y0 > bottom || y0 + DH > H - 2) continue;
        let fine = true;
        for (let y = y0 - 5; y < y0 + DH + 5 && fine; y++) for (let x = x0 - 8; x < x0 + DW + 8; x++) { const i = idx(x, y); if (!inside(x, y) || (!NATURAL.has(tiles[i]) && tiles[i] !== T.BED) || !ok(i)) { fine = false; break; } }
        if (!fine || out.some((d) => Math.abs(d.x - x0) < DW + 14 && Math.abs(d.y - y0) < DH + 8)) continue;
        out.push(stampDungeon(tiles, x0, y0, R));
        break;
      }
    }
    return out;
  }

  // 放置部屋の見立て：湧き石からつながっている空間を調べ、広さ・段数・水ごけ・トゲ玉から湧き方を決める
  function analyze(tiles, core, coreLevel) {
    const range = CORE_RANGE[coreLevel], mask = new Uint8Array(W * H), queue = [[core.x, core.y]];
    const stand = [], moss = [], rows = new Map();
    let traps = 0, size = 0;
    mask[idx(core.x, core.y)] = 1;
    while (queue.length) {
      const [x, y] = queue.pop(), t = tiles[idx(x, y)];
      size++;
      if (t === T.MOSS) moss.push({ x, y });
      if (t === T.TRAP) traps++;
      if (standable(tiles, x, y)) { stand.push({ x, y }); rows.set(y, (rows.get(y) || 0) + 1); }
      for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
        if (!inside(nx, ny) || mask[idx(nx, ny)] || isSolid(tiles[idx(nx, ny)])) continue;
        if (Math.abs(nx - core.x) > range.x || Math.abs(ny - core.y) > range.y) continue;
        mask[idx(nx, ny)] = 1;
        queue.push([nx, ny]);
      }
    }
    let dan = 0;
    for (const n of rows.values()) if (n >= MIN_FLOOR) dan++;
    const floor = stand.length;
    return {
      mask, stand, moss, traps, floor, dan, size,
      perMin: floor ? Math.round((10 + floor * 0.55) * (1 + 0.3 * Math.max(0, dan - 1))) : 0,
      max: floor ? Math.min(28, 2 + Math.floor(floor / 5)) : 0,
      waterRatio: floor ? Math.min(0.7, moss.length * 0.1) : 0,
    };
  }

  const api = { TILE, W, H, SKY, T, LAYERS, BIOMES, ZONES, STAR_TOP, CORE_RANGE, layerAt, biomeAt, lvAt, rng, idx, inside, get, isSolid, blocksPeople, isWall, isPlat, inDungeon, standable, treeTiles, plant, generate, analyze, placeDungeons, DW, DH };
  if (typeof module !== "undefined") module.exports = api;
  else root.HWWorld = api;
})(typeof window !== "undefined" ? window : globalThis);
