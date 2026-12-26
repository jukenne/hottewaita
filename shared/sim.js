// ゲームの進行。1回の step が 1/60 秒。画面には触らず、起きたことを s.events に積む
(function (root) {
  "use strict";
  const WD = typeof module !== "undefined" ? require("./world.js") : root.HWWorld;
  const { TILE, W, H, T, LAYERS, CORE_RANGE, layerAt, rng, idx, inside, get, isSolid } = WD;

  // ---- 調整する数字はここに集める ----
  const TUNE = {
    gravity: 0.35, jump: 6.4, maxFall: 7, run: 2.1,
    reach: 6 * TILE,
    digFrames: { [T.SOIL]: 13, [T.ROCK]: 32, [T.ORE]: 60, [T.PLAT]: 8, [T.MOSS]: 8, [T.CORE]: 20, [T.TRAP]: 8 },
    playerHp: 8, invincible: 90, regen: 120, down: 90, warp: 60,
    // 自然湧き：人から near〜far 歩の床に湧く。人から lost マス離れたら消える
    field: { perMin: 26, max: 9, near: 9, far: 28, lost: 34, patience: 900, quietInLair: 0.25 },
    waveKills: 25, waveFrames: 600, waveRate: 5, waveMax: 1.8,
    spawnGrow: 30,          // 湧いてから動き出すまで（この間は無害）
    trap: { dmg: 7, every: 30, xp: 0.5 },   // トゲ玉で倒した分の経験値は半分（自分で狩るほうが得な場面を残す）
    offlineMax: 480,        // 閉じている間の稼ぎは最大8時間ぶん
  };
  const MOBS = {
    slime: { name: "ねばスライム", hp: 14, xp: 4, w: 12, h: 10, drop: "neba" },
    jelly: { name: "しずくクラゲ", hp: 20, xp: 8, w: 12, h: 12, drop: "shizuku" },
    roller: { name: "いわころ", hp: 34, xp: 11, w: 13, h: 13, drop: "stone" },
  };
  // 置けるもの。壊すと同じ素材がまるごと戻る（気軽に作り直せるように）。late は湧き石の解放後に使える
  const ITEMS = {
    plat: { name: "足場", tile: T.PLAT, cost: { soil: 1 } },
    soil: { name: "土", tile: T.SOIL, cost: { soil: 1 } },
    core: { name: "湧き石", tile: T.CORE, cost: { hikari: 5, neba: 30 }, late: true },
    trap: { name: "トゲ玉", tile: T.TRAP, cost: { stone: 2, neba: 1 }, late: true },
    moss: { name: "水ごけ", tile: T.MOSS, cost: { neba: 6 }, late: true },
  };
  const MATERIALS = { soil: "土", stone: "石", neba: "ねば", shizuku: "しずく", hikari: "ひかり石" };
  const UNLOCK = { hikari: 5 };   // これだけ集めると湧き石の作り方をひらめく
  const CORE_UP = { 2: { hikari: 10, neba: 60, shizuku: 20 }, 3: { hikari: 25, neba: 200, shizuku: 80 } };
  const PERKS = {
    range: { name: "ひろいスコップ", desc: "攻撃の範囲 +20%" },
    power: { name: "ばか力", desc: "攻撃力 +25%" },
    speed: { name: "せっかち", desc: "攻撃の速さ +15%" },
    multi: { name: "まとめ打ち", desc: "いちどに当たる数 +1" },
    legs: { name: "かるい足", desc: "走る速さ +10%・体力 +1" },
    dig: { name: "ほり名人", desc: "掘る速さ +30%" },
  };

  const xpNeed = (level) => Math.round(18 * Math.pow(1.32, level - 1));

  function newPlayer(home) {
    return {
      x: home.x * TILE + 2, y: home.y * TILE + 2, w: 12, h: 14, vx: 0, vy: 0, dir: 1, ground: false, drop: 0,
      hp: TUNE.playerHp, inv: 0, regen: 0, down: 0, level: 1, xp: 0, cool: 0, swing: 0, dig: null, buffer: 0, coyote: 0, warp: 0,
      perks: { range: 0, power: 0, speed: 0, multi: 0, legs: 0, dig: 0 }, offers: [],
      bag: { soil: 0, stone: 0, neba: 0, shizuku: 0, hikari: 0 },
      unlocked: false, deepest: 0, fieldAcc: 0.8, gauge: 0, wave: 0, waves: 0, kills: 0, collected: 0,
    };
  }

  // 放置部屋は「持ち主ごとに1つ」。s.lairs[持ち主ID] に入れる（みんなで遊ぶときもこのまま使える）
  function newLair(owner, x, y) {
    return { owner, x, y, level: 1, acc: 0, born: 0, chest: { neba: 0, shizuku: 0, stone: 0, xp: 0, kills: 0 }, log: [], view: null };
  }

  function create(seed) {
    const g = WD.generate(seed);
    return { version: 2, seed, time: 0, tiles: g.tiles, ground: g.ground, home: g.home, players: {}, lairs: {}, mobs: [], nextId: 1, events: [] };
  }
  function join(s, id) { return (s.players[id] = s.players[id] || newPlayer(s.home)); }
  const viewLair = (s, l) => { l.view = WD.analyze(s.tiles, l, l.level); };
  const refresh = (s) => { for (const id in s.lairs) viewLair(s, s.lairs[id]); };
  const inRange = (l, x, y, pad) => Math.abs(x - l.x) <= CORE_RANGE[l.level].x + (pad || 0) && Math.abs(y - l.y) <= CORE_RANGE[l.level].y + (pad || 0);
  const tileX = (b) => Math.floor((b.x + b.w / 2) / TILE), tileY = (b) => Math.floor((b.y + b.h / 2) / TILE);
  const lairAt = (s, x, y) => Object.values(s.lairs).find((l) => inside(x, y) && l.view.mask[idx(x, y)]) || null;
  const stats = (p) => ({
    atk: (7 + p.level * 1.5) * (1 + 0.25 * p.perks.power),
    range: 30 * (1 + 0.2 * p.perks.range), tall: 20 * (1 + 0.2 * p.perks.range),
    interval: Math.max(8, Math.round(32 / (1 + 0.15 * p.perks.speed))),
    targets: 2 + p.perks.multi, run: TUNE.run * (1 + 0.1 * p.perks.legs), hp: TUNE.playerHp + p.perks.legs + Math.floor(p.level / 3),
    dig: (1 + 0.05 * (p.level - 1)) * (1 + 0.3 * p.perks.dig),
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

  // 地形を変えたら、範囲に入っている放置部屋を見立て直し、湧き方が変わったら知らせる
  function setTile(s, x, y, t) {
    s.tiles[idx(x, y)] = t;
    for (const id in s.lairs) {
      const l = s.lairs[id];
      if (!inRange(l, x, y, 1)) continue;
      const before = l.view.perMin;
      viewLair(s, l);
      if (before !== l.view.perMin) s.events.push({ type: "lair", owner: id, from: before, to: l.view.perMin, x, y });
    }
  }

  function canPlace(s, id, x, y, item) {
    const p = s.players[id], def = ITEMS[item];
    if (!p || !def || p.down || (def.late && !p.unlocked) || !Number.isInteger(x) || !Number.isInteger(y) || !inside(x, y)) return "だめ";
    if (get(s.tiles, x, y) !== T.AIR) return "ふさがってる";
    if (!inReach(p, x, y)) return "遠い";
    if (!canPay(p, def.cost)) return "素材が足りない";
    if (item === "core" && s.lairs[id]) return "もう置いてある";
    if (item === "core" && y < WD.SKY) return "空には置けない";
    if (def.tile === T.SOIL) {
      const box = { x: x * TILE, y: y * TILE, w: TILE, h: TILE };
      if (Object.values(s.players).some((q) => overlap(q, box)) || s.mobs.some((m) => overlap(m, box))) return "だれかいる";
    }
    return "";
  }
  function place(s, id, x, y, item) {
    if (canPlace(s, id, x, y, item)) return false;
    pay(s.players[id], ITEMS[item].cost, -1);
    setTile(s, x, y, ITEMS[item].tile);
    if (item === "core") { s.lairs[id] = newLair(id, x, y); s.lairs[id].born = s.time; viewLair(s, s.lairs[id]); }
    s.events.push({ type: "place", x, y, item });
    return true;
  }

  // ひかり石をはじめて必要な数そろえたら、湧き石まわりの道具を解放する
  function checkUnlock(s, p) {
    if (p.unlocked || p.bag.hikari < UNLOCK.hikari) return;
    p.unlocked = true;
    s.events.push({ type: "unlock" });
  }

  function digStep(s, id, target) {
    const p = s.players[id];
    if (!target || !Number.isInteger(target.x) || !Number.isInteger(target.y) || !inReach(p, target.x, target.y)) { p.dig = null; return; }
    const t = get(s.tiles, target.x, target.y), base = TUNE.digFrames[t];
    const owner = t === T.CORE ? Object.values(s.lairs).find((l) => l.x === target.x && l.y === target.y) : null;
    if (!base || (owner && owner.owner !== id)) { p.dig = null; return; }   // 人の湧き石は壊せない
    const hard = t === T.SOIL || t === T.ROCK ? LAYERS[layerAt(target.y)].hard : 1, need = Math.max(4, Math.round(base * hard / stats(p).dig));
    if (!p.dig || p.dig.x !== target.x || p.dig.y !== target.y) p.dig = { x: target.x, y: target.y, n: 0, need };
    if (++p.dig.n % 8 === 1) s.events.push({ type: "chip", x: target.x, y: target.y, tile: t });
    if (p.dig.n < need) return;
    p.dig = null;
    if (t === T.SOIL) p.bag.soil++;
    else if (t === T.ROCK) p.bag.stone++;
    else if (t === T.ORE) { p.bag.hikari++; checkUnlock(s, p); }
    else pay(p, Object.values(ITEMS).find((i) => i.tile === t).cost, 1);
    if (owner) {   // しまうときは、たまった分も強化の素材も返す
      collect(s, owner);
      for (let lv = owner.level; lv > 1; lv--) pay(p, CORE_UP[lv], 1);
      for (const m of s.mobs) if (m.lair === id) m.lair = null;
      delete s.lairs[id];
    }
    setTile(s, target.x, target.y, T.AIR);
    s.events.push({ type: "dug", x: target.x, y: target.y, tile: t });
  }

  // たまった分を持ち主に渡す
  function collect(s, l) {
    const p = s.players[l.owner], c = l.chest;
    if (!p || !c.kills) return;
    for (const k of ["neba", "shizuku", "stone"]) p.bag[k] += c[k];
    p.collected += c.kills;
    s.events.push({ type: "collect", ...c, x: l.x, y: l.y });
    const xp = Math.floor(c.xp);
    l.chest = { neba: 0, shizuku: 0, stone: 0, xp: 0, kills: 0 };
    gainXp(s, p, xp);
  }

  function upgradeCore(s, id) {
    const p = s.players[id], l = s.lairs[id], cost = l && CORE_UP[l.level + 1];
    if (!p || !cost || !canPay(p, cost)) return false;
    pay(p, cost, -1);
    l.level++;
    viewLair(s, l);
    s.events.push({ type: "coreUp", level: l.level });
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

  const mobXp = (m) => MOBS[m.kind].xp * Math.pow(1.8, m.lv - 1);
  function kill(s, p, m) {
    const def = MOBS[m.kind], waving = p.wave > 0, n = waving ? 2 : 1, xp = Math.round(mobXp(m));
    p.bag[def.drop] += n;
    p.kills++;
    s.events.push({ type: "kill", kind: m.kind, x: m.x + m.w / 2, y: m.y + m.h / 2, drop: def.drop, n, xp });
    gainXp(s, p, xp);
    if (!waving && ++p.gauge >= TUNE.waveKills) {
      p.gauge = 0; p.wave = TUNE.waveFrames; p.waves++;
      s.events.push({ type: "wave" });
    }
  }
  // トゲ玉が倒した分は、湧き石にためておく
  function trapKill(s, m) {
    const l = s.lairs[m.lair], def = MOBS[m.kind];
    s.events.push({ type: "trapKill", kind: m.kind, x: m.x + m.w / 2, y: m.y + m.h / 2 });
    if (!l) return;
    const xp = mobXp(m) * TUNE.trap.xp;
    l.chest[def.drop]++; l.chest.xp += xp; l.chest.kills++;
    l.log.push({ t: s.time, k: def.drop, xp });
  }

  const depth = (s, p) => Math.max(0, tileY(p) - s.home.y);
  const nearHome = (s, p) => Math.hypot(tileX(p) - s.home.x, tileY(p) - s.home.y) < 10;
  const warpTo = (s, id) => (s.lairs[id] && nearHome(s, s.players[id]) ? s.lairs[id] : s.home);

  function stepPlayer(s, id, input) {
    const p = s.players[id], st = stats(p);
    if (p.down > 0) {
      if (--p.down === 0) {   // 倒れても失うものはない。地上で起き上がる
        Object.assign(p, { x: s.home.x * TILE + 2, y: s.home.y * TILE + 2, vx: 0, vy: 0, hp: st.hp, inv: 120 });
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

    digStep(s, id, input.dig);
    p.deepest = Math.max(p.deepest, depth(s, p));

    // 帰る：押し続けると地上へ。地上にいて自分の湧き石があれば、そこへ
    if (input.warp && p.ground) {
      if (++p.warp >= TUNE.warp) {
        const to = warpTo(s, id);
        s.events.push({ type: "warp", x: p.x, y: p.y });
        Object.assign(p, { x: to.x * TILE + 2, y: to.y * TILE + 2, vx: 0, vy: 0, warp: 0, inv: Math.max(p.inv, 60), dig: null });
      }
    } else p.warp = 0;
    const mine = s.lairs[id];
    if (mine && s.time % 30 === 0 && lairAt(s, tileX(p), tileY(p)) === mine) collect(s, mine);   // 自分の部屋に入ると、たまった分を受け取る
    if (p.wave && --p.wave === 0) s.events.push({ type: "waveEnd" });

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
        p.hp -= m.lv; p.inv = TUNE.invincible; p.regen = 0;
        p.vy = -2.5; p.vx = Math.sign(p.x - m.x || 1) * 3;
        s.events.push({ type: "ouch", x: p.x, y: p.y });
        if (p.hp <= 0) { p.down = TUNE.down; p.dig = null; s.events.push({ type: "down" }); }
      }
    }
    if (p.hp < st.hp && ++p.regen >= TUNE.regen) { p.regen = 0; p.hp++; }
  }

  function addMob(s, kind, lv, c, lair) {
    const def = MOBS[kind], x = c.x * TILE + (TILE - def.w) / 2, y = (c.y + 1) * TILE - def.h, hp = Math.round(def.hp * Math.pow(1.7, lv - 1));
    s.mobs.push({ id: s.nextId++, kind, lv, lair, x, y, w: def.w, h: def.h, vx: 0, vy: 0, dir: rng(s) < 0.5 ? -1 : 1, hp, maxHp: hp, grow: TUNE.spawnGrow, hurt: 0, angry: 0, spike: 0, wait: Math.floor(rng(s) * 60), ground: false });
    s.events.push({ type: "spawn", x: x + def.w / 2, y: y + def.h / 2, kind });
  }

  // 自然湧き：人のまわりの、少し離れた床に湧く。深い層ほど強い
  function stepField(s, id) {
    const p = s.players[id], F = TUNE.field, px = tileX(p), py = tileY(p), waving = p.wave > 0;
    if (p.down) return;
    const quiet = lairAt(s, px, py) ? F.quietInLair : 1;   // 放置部屋の中では外の敵は控えめ
    let near = 0;
    for (const m of s.mobs) if (!m.lair && Math.hypot(tileX(m) - px, tileY(m) - py) < F.lost) near++;
    if (near >= F.max * (waving ? TUNE.waveMax : 1)) return;
    p.fieldAcc = Math.min(2, p.fieldAcc + F.perMin / 3600 * quiet * (waving ? TUNE.waveRate : 1));
    if (p.fieldAcc < 1) return;
    const spots = reachable(s, px, py, waving ? 5 : F.near, F.far).filter((c) => !lairAt(s, c.x, c.y)
      && !Object.values(s.players).some((q) => Math.hypot(tileX(q) - c.x, tileY(q) - c.y) < (waving ? 4 : 7)));
    p.fieldAcc -= 1;
    if (!spots.length) return;   // 密室の中は安全
    const c = spots[Math.floor(rng(s) * spots.length)], L = LAYERS[layerAt(c.y)];
    let roll = rng(s), kind = "slime";
    for (const k in L.mobs) { if (roll < L.mobs[k]) { kind = k; break; } roll -= L.mobs[k]; }
    addMob(s, kind, L.lv, c, null);
  }

  // 人から空間づたいに near〜far 歩でたどり着ける床を集める（壁の向こうの行けない洞窟には湧かせない）
  function reachable(s, px, py, near, far) {
    const seen = new Set([idx(px, py)]), out = [];
    let edge = [{ x: px, y: py }];
    for (let d = 0; d <= far && edge.length; d++) {
      const next = [];
      for (const c of edge) {
        if (d >= near && WD.standable(s.tiles, c.x, c.y)) out.push(c);
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const x = c.x + dx, y = c.y + dy;
          if (!inside(x, y) || seen.has(idx(x, y)) || isSolid(s.tiles[idx(x, y)])) continue;
          seen.add(idx(x, y));
          next.push({ x, y });
        }
      }
      edge = next;
    }
    return out;
  }

  // 放置部屋の湧き：人がいなくても湧き続ける。持ち主が大湧き中に中にいると一緒に増える
  function stepLair(s, l) {
    const v = l.view, p = s.players[l.owner], waving = p && p.wave > 0 && v.mask[idx(Math.max(0, tileX(p)), Math.max(0, tileY(p)))];
    let n = 0;
    for (const m of s.mobs) if (m.lair === l.owner) n++;
    if (n >= Math.round(v.max * (waving ? TUNE.waveMax : 1))) { l.acc = Math.min(l.acc, 0.99); return; }
    l.acc += v.perMin / 3600 * (waving ? TUNE.waveRate : 1);
    if (l.acc < 1) return;
    l.acc -= 1;
    const wet = v.moss.length > 0 && rng(s) < v.waterRatio, from = wet ? v.moss : v.stand;
    addMob(s, wet ? "jelly" : "slime", LAYERS[layerAt(l.y)].lv, from[Math.floor(rng(s) * from.length)], l.owner);
  }

  // トゲ玉：ふれている敵だけを一定間隔で傷つける（人には無害）
  function stepSpike(s, m) {
    if (m.spike) { m.spike--; return; }
    for (let ty = Math.floor(m.y / TILE); ty <= Math.floor((m.y + m.h - 0.01) / TILE); ty++)
      for (let tx = Math.floor(m.x / TILE); tx <= Math.floor((m.x + m.w - 0.01) / TILE); tx++) {
        if (get(s.tiles, tx, ty) !== T.TRAP) continue;
        m.hp -= TUNE.trap.dmg; m.spike = TUNE.trap.every; m.hurt = 8;
        s.events.push({ type: "spike", x: m.x + m.w / 2, y: m.y, dmg: TUNE.trap.dmg });
        if (m.hp <= 0) trapKill(s, m);
        return;
      }
  }

  function stepMob(s, m) {
    if (m.grow) { m.grow--; return; }
    if (m.hurt) m.hurt--;
    if (m.angry) m.angry--;
    stepSpike(s, m);
    let target = null, best = m.angry ? 400 : m.lair ? 110 : 230;   // 近くの人に気づく（野生のほうが目ざとい）。殴られると遠くからでも来る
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
          m.vy = target && target.y < m.y - 20 && rng(s) < 0.5 ? -6 : m.climb ? -5.4 : -2.8;   // 壁に当たったあとは高く跳んで段差を越える
          m.climb = false;
          m.fall = !!(target && target.y > m.y + 20);
        }
      }
      if (!m.ground && !m.hurt) m.vx = m.dir * 1.1;   // 空中でも前へ進む（段差の上に乗れる）
      if (moveBody(s, m, m.fall && m.ground)) { if (target) m.climb = true; else if (m.ground) m.dir = -m.dir; }
      if (!m.ground) m.fall = false;
    } else if (m.kind === "roller") {   // いわころ：ごろごろ転がり、気づくと加速する
      m.vy = Math.min(TUNE.maxFall, m.vy + TUNE.gravity);
      if (!m.hurt) {
        if (target && Math.abs(target.y - m.y) < 40 && --m.wait <= 0) { m.dir = target.x > m.x ? 1 : -1; m.wait = 50; }
        m.vx += (m.dir * (target ? 1.5 : 0.6) - m.vx) * 0.06;
      }
      if (moveBody(s, m, false)) { m.dir = -m.dir; m.wait = 50; if (m.ground && target) m.vy = -4.5; }
    } else {
      m.wait++;
      const tx = target ? target.x : m.x + m.dir * 20, ty = target ? target.y : m.y + Math.sin(m.wait / 90 + m.id) * 20;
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
    for (const id in s.players) { stepPlayer(s, id, (inputs && inputs[id]) || {}); stepField(s, id); }
    for (const id in s.lairs) stepLair(s, s.lairs[id]);
    for (const m of s.mobs) stepMob(s, m);
    if (s.time % 30 === 0) {
      const people = Object.values(s.players);
      for (const m of s.mobs) {
        if (m.lair && (!s.lairs[m.lair] || !inRange(s.lairs[m.lair], tileX(m), tileY(m), 3))) m.lair = null;   // 部屋から出たら野生に戻る
        if (m.lair) continue;
        const d = Math.min(...people.map((p) => Math.hypot(tileX(p) - tileX(m), tileY(p) - tileY(m))));
        // 遠い敵と、段差などで詰まって人のそばへ来られない敵は片づけ、湧く枠をあける
        m.lonely = d < 6 || m.angry ? 0 : (m.lonely || 0) + 30;
        if (!(d < TUNE.field.lost) || m.lonely > TUNE.field.patience) m.hp = 0;
      }
      for (const id in s.lairs) { const g = s.lairs[id].log; while (g.length && g[0].t < s.time - 18000) g.shift(); }
    }
    s.mobs = s.mobs.filter((m) => m.hp > 0);
  }

  // 放置の実績（直近5分から、1分あたりに直す）
  function income(s, id) {
    const l = s.lairs[id], out = { kills: 0, neba: 0, shizuku: 0, stone: 0, xp: 0, ready: false };
    if (!l) return out;
    const span = Math.min(18000, s.time - l.born) / 3600;
    if (span < 0.5) return out;   // 置いてすぐは、まだ測れない
    for (const e of l.log) { out.kills++; out[e.k]++; out.xp += e.xp; }
    for (const k of ["kills", "neba", "shizuku", "stone", "xp"]) out[k] /= span;
    out.ready = true;
    return out;
  }

  // 閉じていた間の稼ぎ：最後の実績がそのまま続いたとして、湧き石にためる
  function offline(s, id, minutes) {
    const l = s.lairs[id], r = income(s, id), min = Math.min(TUNE.offlineMax, minutes);
    if (!l || !r.ready || !(min >= 1)) return null;
    const got = { minutes: Math.floor(min), kills: Math.floor(r.kills * min) };
    if (!got.kills) return null;
    for (const k of ["neba", "shizuku", "stone"]) l.chest[k] += got[k] = Math.floor(r[k] * min);
    l.chest.xp += got.xp = Math.floor(r.xp * min);
    l.chest.kills += got.kills;
    return got;
  }

  // もしここを掘ったら／置いたら、放置部屋の湧きがどう変わるか（置く前の下見に使う）
  function preview(s, id, x, y, tile) {
    const l = s.lairs[id];
    if (!l || !inside(x, y) || !inRange(l, x, y, 1)) return null;
    const old = s.tiles[idx(x, y)];
    if (old === T.BED || old === T.CORE || tile === T.CORE) return null;
    s.tiles[idx(x, y)] = tile;
    const next = WD.analyze(s.tiles, l, l.level);
    s.tiles[idx(x, y)] = old;
    return { perMin: next.perMin - l.view.perMin, water: Math.round((next.waterRatio - l.view.waterRatio) * 100) };
  }

  function save(s) { return JSON.stringify(s, (k, v) => (k === "events" || k === "view" ? undefined : v)); }
  function load(text) {
    const s = JSON.parse(text);
    if (!s || s.version !== 2 || !Array.isArray(s.tiles) || s.tiles.length !== W * H) throw new Error("セーブの形がちがう");
    s.events = [];
    refresh(s);
    return s;
  }

  const api = { TUNE, MOBS, ITEMS, MATERIALS, CORE_UP, PERKS, xpNeed, create, join, step, stats, place, canPlace, canPay, inReach, upgradeCore, choosePerk, income, offline, preview, inRange, lairAt, tileX, tileY, depth, nearHome, reachable, UNLOCK, save, load, refresh };
  if (typeof module !== "undefined") module.exports = api;
  else root.HWSim = api;
})(typeof window !== "undefined" ? window : globalThis);
