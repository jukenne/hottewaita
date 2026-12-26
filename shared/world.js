// 世界（地形）と「狩場の見立て」。画面には一切触らない：ブラウザ・サーバー・テストで同じものを使う
(function (root) {
  "use strict";
  const TILE = 16, W = 40, H = 22;
  // SOIL〜BED は壁。PLAT は上にだけ乗れる足場。MOSS（水ごけ）と CORE（湧き石）はすり抜ける置き物
  const T = { AIR: 0, SOIL: 1, ROCK: 2, BED: 3, PLAT: 4, MOSS: 5, CORE: 6 };
  // 湧き石のレベルごとの届く範囲（中心から何マスか）
  const CORE_RANGE = [null, { x: 9, y: 5 }, { x: 12, y: 7 }, { x: 16, y: 9 }];
  const MIN_FLOOR = 4;   // これ以上つながった床を「1段」と数える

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
  const isSolid = (t) => t === T.SOIL || t === T.ROCK || t === T.BED;

  function generate(seed) {
    const r = { seed };
    const tiles = new Array(W * H).fill(T.SOIL);
    // 岩のかたまり。下へ行くほど多い
    for (let i = 0; i < 34; i++) {
      const cx = Math.floor(rng(r) * W), cy = Math.floor(Math.sqrt(rng(r)) * H), size = 1 + rng(r) * 1.8;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        if (Math.hypot(x - cx, y - cy) < size) tiles[idx(x, y)] = T.ROCK;
      }
    }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (x === 0 || y === 0 || x === W - 1 || y === H - 1) tiles[idx(x, y)] = T.BED;
    }
    // 最初の小部屋（せまい。ここから広げる）
    for (let y = 9; y <= 11; y++) for (let x = 16; x <= 23; x++) tiles[idx(x, y)] = T.AIR;
    for (let x = 15; x <= 24; x++) if (tiles[idx(x, 12)] === T.ROCK) tiles[idx(x, 12)] = T.SOIL;
    const core = { x: 20, y: 11 };
    tiles[idx(core.x, core.y)] = T.CORE;
    return { tiles, core };
  }

  // 狩場の見立て：湧き石からつながっている空間を調べ、広さ・段数・水ごけから湧き方を決める
  function analyze(tiles, core, coreLevel) {
    const none = { cells: [], stand: [], moss: [], floor: 0, dan: 0, max: 0, perMin: 0, waterRatio: 0 };
    if (!core) return none;
    const range = CORE_RANGE[coreLevel];
    const seen = new Uint8Array(W * H), cells = [], queue = [[core.x, core.y]];
    seen[idx(core.x, core.y)] = 1;
    while (queue.length) {
      const [x, y] = queue.pop();
      cells.push({ x, y });
      for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
        if (!inside(nx, ny) || seen[idx(nx, ny)] || isSolid(tiles[idx(nx, ny)])) continue;
        if (Math.abs(nx - core.x) > range.x || Math.abs(ny - core.y) > range.y) continue;
        seen[idx(nx, ny)] = 1;
        queue.push([nx, ny]);
      }
    }
    // 立てる場所：足もとが床で、頭の上までの2マスが空いている（＝足場を詰めこみすぎると数えない）
    const open = (x, y) => { const t = get(tiles, x, y); return !isSolid(t) && t !== T.PLAT; };
    const stand = [], moss = [], rows = new Map();
    for (const c of cells) {
      if (get(tiles, c.x, c.y) === T.MOSS) moss.push(c);
      const below = get(tiles, c.x, c.y + 1);
      if (open(c.x, c.y) && open(c.x, c.y - 1) && (isSolid(below) || below === T.PLAT)) {
        stand.push(c);
        if (!rows.has(c.y)) rows.set(c.y, []);
        rows.get(c.y).push(c.x);
      }
    }
    let dan = 0;
    for (const xs of rows.values()) {
      xs.sort((a, b) => a - b);
      let run = 1, best = 1;
      for (let i = 1; i < xs.length; i++) { run = xs[i] === xs[i - 1] + 1 ? run + 1 : 1; best = Math.max(best, run); }
      if (best >= MIN_FLOOR) dan++;
    }
    const floor = stand.length;
    const perMin = floor ? Math.round((10 + floor * 0.55) * (1 + 0.3 * Math.max(0, dan - 1))) : 0;
    const max = floor ? Math.min(28, 2 + Math.floor(floor / 5)) : 0;
    return { cells, stand, moss, floor, dan, max, perMin, waterRatio: Math.min(0.7, moss.length * 0.1) };
  }

  const api = { TILE, W, H, T, CORE_RANGE, rng, idx, inside, get, isSolid, generate, analyze };
  if (typeof module !== "undefined") module.exports = api;
  else root.HWWorld = api;
})(typeof window !== "undefined" ? window : globalThis);
