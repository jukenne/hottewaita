// ゲームの進行。1回の step が 1/60 秒。画面には触らず、起きたことを s.events に積む
(function (root) {
  "use strict";
  const WD = typeof module !== "undefined" ? require("./world.js") : root.HWWorld;
  const { TILE, W, H, T, rng, idx, inside, get, isSolid } = WD;

  // ---- 調整する数字はここに集める ----
  const TUNE = {
    gravity: 0.35, jump: 6.4, maxFall: 7, run: 1.9,
    reach: 6 * TILE,
    digFrames: { [T.SOIL]: 12, [T.ROCK]: 34, [T.PLAT]: 8, [T.MOSS]: 8, [T.CORE]: 20 },
    playerHp: 8, invincible: 90, regen: 120, down: 90,
    waveKills: 25, waveFrames: 600, waveRate: 5, waveMax: 1.6,
    spawnGrow: 30,          // 湧いてから動き出すまで（この間は無害）
  };
  const MOBS = {
    slime: { name: "ねばスライム", hp: 14, xp: 4, w: 12, h: 10, drop: "neba" },
    jelly: { name: "しずくクラゲ", hp: 24, xp: 10, w: 12, h: 12, drop: "shizuku" },
  };
  // 置けるもの。壊すと同じ素材がまるごと戻る（気軽に作り直せるように）
  const ITEMS = {
    plat: { name: "足場", tile: T.PLAT, cost: { soil: 1 } },
    soil: { name: "土", tile: T.SOIL, cost: { soil: 1 } },
    moss: { name: "水ごけ", tile: T.MOSS, cost: { neba: 6 } },
    core: { name: "湧き石", tile: T.CORE, cost: { core: 1 } },
  };
  const MATERIALS = { soil: "土", stone: "石", neba: "ねば", shizuku: "しずく", core: "湧き石" };
  const CORE_UP = { 2: { stone: 10, neba: 30, shizuku: 8 }, 3: { stone: 30, neba: 80, shizuku: 40 } };
  const PERKS = {
    range: { name: "ひろいスコップ", desc: "攻撃の範囲 +20%" },
    power: { name: "ばか力", desc: "攻撃力 +25%" },
    speed: { name: "せっかち", desc: "攻撃の速さ +15%" },
    multi: { name: "まとめ打ち", desc: "いちどに当たる数 +1" },
    legs: { name: "かるい足", desc: "走る速さ +10%・体力 +1" },
  };

  const xpNeed = (level) => Math.round(18 * Math.pow(1.32, level - 1));

  function newPlayer(core) {
    return {
      x: core.x * TILE + 2 - TILE * 2, y: core.y * TILE + 2, w: 12, h: 14, vx: 0, vy: 0, dir: 1, ground: false, drop: 0,
      hp: TUNE.playerHp, inv: 0, regen: 0, down: 0, level: 1, xp: 0, cool: 0, swing: 0, dig: null, buffer: 0, coyote: 0,
      perks: { range: 0, power: 0, speed: 0, multi: 0, legs: 0 }, offers: [],
      bag: { soil: 0, stone: 0, neba: 0, shizuku: 0, core: 0 },
    };
  }

  function create(seed) {
    const g = WD.generate(seed);
    const s = {
      version: 1, seed, time: 0, tiles: g.tiles, core: g.core, coreLevel: 1, home: { ...g.core },
      players: {}, mobs: [], nextId: 1, spawnAcc: 0.8, gauge: 0, wave: 0, waves: 0, kills: 0, log: [], events: [], lair: null,
    };
    refresh(s);
    return s;
  }
  function join(s, id) { return (s.players[id] = s.players[id] || newPlayer(s.core || s.home)); }
  const refresh = (s) => { s.lair = WD.analyze(s.tiles, s.core, s.coreLevel); };
  const stats = (p) => ({
    atk: (7 + p.level * 1.5) * (1 + 0.25 * p.perks.power),
    range: 30 * (1 + 0.2 * p.perks.range), tall: 20 * (1 + 0.2 * p.perks.range),
    interval: Math.max(8, Math.round(32 / (1 + 0.15 * p.perks.speed))),
    targets: 2 + p.perks.multi, run: TUNE.run * (1 + 0.1 * p.perks.legs), hp: TUNE.playerHp + p.perks.legs,
  });

  const overlap = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  const hitsSolid = (s, x, y, w, h) => {
    for (let ty = Math.floor(y / TILE); ty <= Math.floor((y + h - 0.01) / TILE); ty++)
      for (let tx = Math.floor(x / TILE); tx <= Math.floor((x + w - 0.01) / TILE); tx++)
        if (isSolid(get(s.tiles, tx, ty))) return true;
    return false;
  };

  // 体を動かす。戻り値は横の壁に当たったか
  function moveBody(s, b, passPlat) {
    let wall = false;
    if (b.vx) {
      const nx = b.x + b.vx;
      if (hitsSolid(s, nx, b.y, b.w, b.h)) {
        wall = true;
        b.x = b.vx > 0 ? Math.floor((nx + b.w) / TILE) * TILE - b.w : (Math.floor(nx / TILE) + 1) * TILE;
      } else b.x = nx;
    }
    const ny = b.y + b.vy, feet = b.y + b.h;
    b.ground = false;
    if (hitsSolid(s, b.x, ny, b.w, b.h)) {
      if (b.vy > 0) { b.y = Math.floor((ny + b.h) / TILE) * TILE - b.h; b.ground = true; }
      else b.y = (Math.floor(ny / TILE) + 1) * TILE;
      b.vy = 0;
    } else {
      b.y = ny;
      if (b.vy >= 0 && !passPlat) {
        const row = Math.floor((ny + b.h) / TILE), top = row * TILE;
        if (feet <= top + 0.01 && ny + b.h >= top) {
          for (let tx = Math.floor(b.x / TILE); tx <= Math.floor((b.x + b.w - 0.01) / TILE); tx++) {
            if (get(s.tiles, tx, row) === T.PLAT) { b.y = top - b.h; b.vy = 0; b.ground = true; break; }
          }
        }
      }
    }
    return wall;
  }

  const inReach = (p, x, y) => Math.hypot((x + 0.5) * TILE - (p.x + p.w / 2), (y + 0.5) * TILE - (p.y + p.h / 2)) <= TUNE.reach;
  const canPay = (p, cost) => Object.keys(cost).every((k) => p.bag[k] >= cost[k]);
  const pay = (p, cost, sign) => { for (const k in cost) p.bag[k] += cost[k] * sign; };

  // 掘る・置くで地形を変えたら狩場を見立て直し、湧き方が変わったら知らせる
  function setTile(s, x, y, t) {
    const before = s.lair.perMin;
    s.tiles[idx(x, y)] = t;
    refresh(s);
    if (before !== s.lair.perMin) s.events.push({ type: "lair", from: before, to: s.lair.perMin, x, y });
  }

  function canPlace(s, id, x, y, item) {
    const p = s.players[id], def = ITEMS[item];
    if (!p || !def || p.down || !Number.isInteger(x) || !Number.isInteger(y) || !inside(x, y)) return "だめ";
    if (get(s.tiles, x, y) !== T.AIR) return "ふさがってる";
    if (!inReach(p, x, y)) return "遠い";
    if (!canPay(p, def.cost)) return "素材が足りない";
    if (item === "core" && s.core) return "もう置いてある";
    if (def.tile === T.SOIL) {
      const box = { x: x * TILE, y: y * TILE, w: TILE, h: TILE };
      if (Object.values(s.players).some((q) => overlap(q, box)) || s.mobs.some((m) => overlap(m, box))) return "だれかいる";
    }
    return "";
  }
  function place(s, id, x, y, item) {
    if (canPlace(s, id, x, y, item)) return false;
    pay(s.players[id], ITEMS[item].cost, -1);
    if (item === "core") s.core = { x, y };
    setTile(s, x, y, ITEMS[item].tile);
    s.events.push({ type: "place", x, y, item });
    return true;
  }

  function digStep(s, p, target) {
    if (!target || !Number.isInteger(target.x) || !Number.isInteger(target.y) || !inReach(p, target.x, target.y)) { p.dig = null; return; }
    const t = get(s.tiles, target.x, target.y), need = TUNE.digFrames[t];
    if (!need) { p.dig = null; return; }
    if (!p.dig || p.dig.x !== target.x || p.dig.y !== target.y) p.dig = { x: target.x, y: target.y, n: 0, need };
    if (++p.dig.n % 8 === 1) s.events.push({ type: "chip", x: target.x, y: target.y, tile: t });
    if (p.dig.n < need) return;
    p.dig = null;
    if (t === T.SOIL) p.bag.soil++;
    else if (t === T.ROCK) p.bag.stone++;
    else pay(p, Object.values(ITEMS).find((i) => i.tile === t).cost, 1);
    if (t === T.CORE) s.core = null;
    setTile(s, target.x, target.y, T.AIR);
    s.events.push({ type: "dug", x: target.x, y: target.y, tile: t });
  }

  function upgradeCore(s, id) {
    const p = s.players[id], cost = CORE_UP[s.coreLevel + 1];
    if (!p || !s.core || !cost || !canPay(p, cost)) return false;
    pay(p, cost, -1);
    s.coreLevel++;
    refresh(s);
    s.events.push({ type: "coreUp", level: s.coreLevel });
    return true;
  }

  function choosePerk(s, id, i) {
    const p = s.players[id], offer = p && p.offers[0];
    if (!offer || !offer[i]) return false;
    p.perks[offer[i]]++;
    p.offers.shift();
    p.hp = Math.min(stats(p).hp, p.hp + 1);
    s.events.push({ type: "perk", perk: offer[i] });
    return true;
  }

  function gainXp(s, p, xp) {
    p.xp += xp;
    while (p.xp >= xpNeed(p.level)) {
      p.xp -= xpNeed(p.level);
      p.level++;
      p.hp = stats(p).hp;
      const pool = Object.keys(PERKS), offer = [];
      while (offer.length < 3) offer.push(pool.splice(Math.floor(rng(s) * pool.length), 1)[0]);
      p.offers.push(offer);
      s.events.push({ type: "level", level: p.level, x: p.x, y: p.y });
    }
  }

  function kill(s, p, m) {
    const def = MOBS[m.kind], waving = s.wave > 0, n = waving ? 2 : 1;
    const xp = Math.round(def.xp * Math.pow(1.8, m.lv - 1));
    p.bag[def.drop] += n;
    s.kills++;
    s.log.push({ t: s.time, xp });
    s.events.push({ type: "kill", kind: m.kind, x: m.x + m.w / 2, y: m.y + m.h / 2, drop: def.drop, n, xp });
    gainXp(s, p, xp);
    if (!waving && ++s.gauge >= TUNE.waveKills) {
      s.gauge = 0; s.wave = TUNE.waveFrames; s.waves++;
      s.events.push({ type: "wave" });
    }
  }

  function stepPlayer(s, id, input) {
    const p = s.players[id], st = stats(p);
    if (p.down > 0) {
      if (--p.down === 0) {   // 倒れても失うものはない。湧き石のそばで起き上がる
        const c = s.core || s.home;
        Object.assign(p, { x: c.x * TILE + 2, y: c.y * TILE + 2, vx: 0, vy: 0, hp: st.hp, inv: 120 });
        s.events.push({ type: "wake" });
      }
      return;
    }
    const want = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    p.vx += (want * st.run - p.vx) * 0.35;
    if (Math.abs(p.vx) < 0.05) p.vx = 0;
    if (want) p.dir = want;
    // 早押し・踏みはずしの猶予（どちらも6フレーム）
    p.buffer = input.jumpPressed ? 6 : Math.max(0, p.buffer - 1);
    p.coyote = p.ground ? 6 : Math.max(0, p.coyote - 1);
    if (p.buffer && p.coyote && !input.down) { p.vy = -TUNE.jump; p.buffer = 0; p.coyote = 0; s.events.push({ type: "jump" }); }
    if (!input.jump && p.vy < -2.5) p.vy = -2.5;
    if (input.down && p.ground) p.drop = 8; else if (p.drop) p.drop--;
    p.vy = Math.min(TUNE.maxFall, p.vy + TUNE.gravity);
    moveBody(s, p, p.drop > 0);

    digStep(s, p, input.dig);

    // 攻撃は自動：とどく範囲に敵がいれば振る。近い順に targets 体まで当たる
    if (p.swing) p.swing--;
    if (p.cool > 0) p.cool--;
    else {
      const cx = p.x + p.w / 2, cy = p.y + p.h / 2;
      const near = s.mobs.filter((m) => !m.grow && Math.abs(m.x + m.w / 2 - cx) < st.range + m.w / 2 && Math.abs(m.y + m.h / 2 - cy) < st.tall)
        .sort((a, b) => Math.abs(a.x + a.w / 2 - cx) - Math.abs(b.x + b.w / 2 - cx)).slice(0, st.targets);
      if (near.length) {
        p.cool = st.interval; p.swing = 10;
        if (!want) p.dir = near[0].x + near[0].w / 2 >= cx ? 1 : -1;
        s.events.push({ type: "swing", x: cx, y: cy, dir: p.dir, range: st.range, n: near.length });
        for (const m of near) {
          const dmg = Math.max(1, Math.round(st.atk * (0.85 + rng(s) * 0.3)));
          m.hp -= dmg; m.hurt = 10; m.angry = 240;
          m.vx = Math.sign(m.x + m.w / 2 - cx || 1) * 1.6; if (m.kind === "slime") m.vy = -1.2;
          s.events.push({ type: "hit", x: m.x + m.w / 2, y: m.y, dmg });
          if (m.hp <= 0) kill(s, p, m);
        }
        s.mobs = s.mobs.filter((m) => m.hp > 0);
      }
    }

    if (p.inv) p.inv--;
    else {
      const m = s.mobs.find((q) => !q.grow && !q.hurt && overlap(p, q));
      if (m) {
        p.hp--; p.inv = TUNE.invincible; p.regen = 0;
        p.vy = -2.5; p.vx = Math.sign(p.x - m.x || 1) * 3;
        s.events.push({ type: "ouch", x: p.x, y: p.y });
        if (p.hp <= 0) { p.down = TUNE.down; p.dig = null; s.events.push({ type: "down" }); }
      }
    }
    if (p.hp < st.hp && ++p.regen >= TUNE.regen) { p.regen = 0; p.hp++; }
  }

  function spawn(s) {
    const players = Object.values(s.players), L = s.lair;
    const wet = L.moss.length > 0 && rng(s) < L.waterRatio, kind = wet ? "jelly" : "slime", def = MOBS[kind];
    const from = wet ? L.moss : L.stand;
    for (let i = 0; i < 8; i++) {   // 人の真上には湧かせない
      const c = from[Math.floor(rng(s) * from.length)];
      const x = c.x * TILE + (TILE - def.w) / 2, y = (c.y + 1) * TILE - def.h;
      if (players.some((p) => Math.hypot(p.x - x, p.y - y) < 40) && i < 7) continue;
      const lv = s.coreLevel, hp = Math.round(def.hp * Math.pow(1.7, lv - 1));
      s.mobs.push({ id: s.nextId++, kind, lv, x, y, w: def.w, h: def.h, vx: 0, vy: 0, dir: rng(s) < 0.5 ? -1 : 1, hp, maxHp: hp, grow: TUNE.spawnGrow, hurt: 0, angry: 0, wait: Math.floor(rng(s) * 60), ground: false });
      s.events.push({ type: "spawn", x: x + def.w / 2, y: y + def.h / 2, kind });
      return;
    }
  }

  function stepMob(s, m) {
    if (m.grow) { m.grow--; return; }
    if (m.hurt) m.hurt--;
    if (m.angry) m.angry--;
    let target = null, best = m.angry ? 400 : 110;   // 近くの人に気づく。殴られると遠くからでも来る
    for (const p of Object.values(s.players)) {
      const d = Math.hypot(p.x - m.x, p.y - m.y);
      if (!p.down && d < best) { best = d; target = p; }
    }
    if (m.kind === "slime") {
      m.vy = Math.min(TUNE.maxFall, m.vy + TUNE.gravity);
      if (m.ground && !m.hurt) {
        m.vx *= 0.7;
        if (--m.wait <= 0) {
          if (target) m.dir = target.x > m.x ? 1 : -1; else if (rng(s) < 0.3) m.dir = -m.dir;
          m.vx = m.dir * 1.1; m.wait = 35 + Math.floor(rng(s) * 45);
          m.vy = target && target.y < m.y - 20 && rng(s) < 0.5 ? -6 : -2.8;
          m.fall = !!(target && target.y > m.y + 20);
        }
      }
      if (moveBody(s, m, m.fall && m.ground)) m.dir = -m.dir;
      if (!m.ground) m.fall = false;
    } else {
      m.wait++;
      const tx = target ? target.x : m.x + m.dir * 20, ty = target ? target.y : m.y;
      const d = Math.hypot(tx - m.x, ty - m.y) || 1;
      if (!m.hurt) {
        m.vx += ((tx - m.x) / d * 0.6 - m.vx) * 0.05;
        m.vy += ((ty - m.y) / d * 0.6 + Math.sin(m.wait / 18) * 0.3 - m.vy) * 0.05;
      }
      if (moveBody(s, m, true)) m.dir = -m.dir;
    }
  }

  function step(s, inputs) {
    s.events.length = 0;
    s.time++;
    for (const id in s.players) stepPlayer(s, id, (inputs && inputs[id]) || {});
    for (const m of s.mobs) stepMob(s, m);
    const L = s.lair, waving = s.wave > 0;
    if (waving && --s.wave === 0) s.events.push({ type: "waveEnd" });
    const max = Math.round(L.max * (waving ? TUNE.waveMax : 1));
    if (s.mobs.length < max) {
      s.spawnAcc += (L.perMin / 3600) * (waving ? TUNE.waveRate : 1);
      if (s.spawnAcc >= 1) { s.spawnAcc -= 1; spawn(s); }
    } else s.spawnAcc = Math.min(s.spawnAcc, 0.99);
    while (s.log.length && s.log[0].t < s.time - 3600) s.log.shift();
  }

  // 直近1分の実績（始めたばかりのときは経過時間で割りもどす）
  function recent(s) {
    const span = Math.max(600, Math.min(3600, s.time));
    return { kills: Math.round(s.log.length * 3600 / span), xp: Math.round(s.log.reduce((a, e) => a + e.xp, 0) * 3600 / span) };
  }

  // もしここを掘ったら／置いたら、湧きがどう変わるか（置く前の下見に使う）
  function preview(s, x, y, tile) {
    if (!s.core || !inside(x, y) || get(s.tiles, x, y) === T.BED || get(s.tiles, x, y) === T.CORE || tile === T.CORE) return null;
    const tiles = s.tiles.slice();
    tiles[idx(x, y)] = tile;
    const next = WD.analyze(tiles, s.core, s.coreLevel);
    return { perMin: next.perMin - s.lair.perMin, water: Math.round((next.waterRatio - s.lair.waterRatio) * 100) };
  }

  function save(s) { return JSON.stringify({ ...s, events: [], lair: null }); }
  function load(text) {
    const s = JSON.parse(text);
    if (s.version !== 1 || !Array.isArray(s.tiles) || s.tiles.length !== W * H) throw new Error("セーブの形がちがう");
    s.events = [];
    refresh(s);
    return s;
  }

  const api = { TUNE, MOBS, ITEMS, MATERIALS, CORE_UP, PERKS, xpNeed, create, join, step, stats, place, canPlace, canPay, inReach, upgradeCore, choosePerk, recent, preview, save, load, refresh };
  if (typeof module !== "undefined") module.exports = api;
  else root.HWSim = api;
})(typeof window !== "undefined" ? window : globalThis);
