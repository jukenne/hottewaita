// ゲームの進行。1回の step が 1/60 秒。画面には触らず、起きたことを s.events に積む
(function (root) {
  "use strict";
  const WD = typeof module !== "undefined" ? require("./world.js") : root.HWWorld;
  const { TILE, W, H, T, LAYERS, CORE_RANGE, BIOMES, layerAt, biomeAt, lvAt, rng, idx, inside, get, isSolid, blocksPeople, isWall, isPlat, inDungeon } = WD;

  // ---- 調整する数字はここに集める ----
  const TUNE = {
    gravity: 0.35, jump: 6.4, maxFall: 7, run: 2.1,
    reach: 6 * TILE,
    digFrames: { [T.SOIL]: 13, [T.ROCK]: 32, [T.COPPER]: 36, [T.ORE]: 90, [T.YAMI]: 150, [T.PLAT]: 8, [T.MOSS]: 8, [T.CORE]: 20, [T.TRAP]: 8, [T.BENCH]: 16,
      [T.IRON]: 60, [T.HOSHI]: 260, [T.TRUNK]: 40, [T.LEAF]: 6 },   // ここにない置き物は placed
    placed: 10,
    woodYield: 2,           // 木の幹1マスで採れる数
    regrow: 54000,          // 掘った鉱石が復活するまで（15分）
    oreYield: 2,            // 鉱石1マスで採れる数
    pickNeed: { [T.IRON]: 1, [T.ORE]: 1, [T.YAMI]: 2, [T.HOSHI]: 3 },   // 掘るのに必要なつるはしの段階
    touch: [0, 1, 2, 4, 6, 9],    // 敵のレベルごとの、ふれたときの痛さ
    invincible: 90, regen: 120, down: 90, warp: 60,
    // 自然湧き：人から near〜far 歩の床に湧く。人から lost マス離れたら消える
    field: { perMin: 26, max: 9, near: 9, far: 28, lost: 34, patience: 900, quietInLair: 0.25 },
    // 落ちているアイテム：magnet まで近づくと吸い寄せ、life たつか max を超えると古い順に消える
    drop: { magnet: 46, speed: 4.6, wait: 20, life: 18000, max: 300 },
    stack: 64, hotbar: 9, bag: 30,       // 1枠に重なる数／手持ちの枠／持ち物の枠
    chest: [0, 9, 18, 27], chestStack: 999,   // 湧き石の箱の枠（レベルごと）と、1枠に入る数。64こだと良い部屋が12分で満杯になり、留守の稼ぎが止まる
    box: { chest: 20, ichest: 40 },   // チェストの枠
    climb: 2.2,             // はしごの速さ
    bomb: { wait: 90, dig: 2.6, hit: 3.6, dmg: 60 },   // 火をつけてから爆発まで／掘れる半径／敵に当たる半径（マス）
    potion: 12,             // しずくの薬で治る体力
    bench: 4.5 * TILE,      // 作業台を使える距離
    benchChests: 10,        // 作業台から この半径（マス）にあるチェストの中身も、作るのに使える
    waveKills: 25, waveFrames: 600, waveRate: 5, waveMax: 1.8,
    spawnGrow: 30,          // 湧いてから動き出すまで（この間は無害）
    trap: { dmg: 7, every: 30 },
    // 放置部屋に湧く敵の割合：rock 岩・石のブロックの床の上でいわころ／local その土地の敵／bat ふかい闇でかげコウモリ（どれも当たらなければねばスライム）
    lairMobs: { rock: 0.6, local: 0.35, bat: 0.25 },
    // ダンジョンの宝箱：あけると respawn（30分。2026-12-28 本人の希望で6分から変更）たってから、人が away マス以内にいないときに同じ場所へ戻る（中身はあけるたびに決まる）
    // acc: 深さごとの、アクセサリーが出る割合／gear: 装備が出る割合／home: 帰り道の羅針盤が出る割合。pity こ目までには必ず出る
    // ench: 宝箱の装備にエンチャントが付いている割合／rare: そのうち、ランダムエンチャントでは付かない「レア」が付く割合
    treasure: { respawn: 108000, away: 14, acc: [0.35, 0.45, 0.55, 0.6], gear: [0.45, 0.5, 0.55, 0.6], home: 0.25, pity: 4, ench: 0.65, rare: [0.06, 0.12, 0.2, 0.3] },
    // 経験値：敵を倒すと レベル×1、ボスは era×bossXp。放置部屋のトゲ玉が倒した分も、持ち主に自動で入る
    xp: { boss: 150 },
    // エンチャント台：ランダムは reroll×(段階+1)、付け替えは base ＋ 付ける分の cost の合計。1つの装備に max まで
    ench: { reroll: 300, base: 200, max: 3, table: 4.5 * TILE },
    offlineMax: 480,        // 閉じている間の稼ぎは最大8時間ぶん
    pace: 1,                // 装備と呼び出しの素材の量。1つの時代が長すぎる・短すぎるときは、ここだけ変える
    local: 0.6,             // その土地だけの敵が湧く割合
    boss: { sight: 40, roam: 30, patience: 1800, share: 0.6, core: 3, chaser: { hp: 260, speed: 2.4, turn: 0.12, max: 4, rest: 45 } },   // chaser はタモリくらぶの追いかけてくるコントローラー（体力・速さ・曲がりやすさ・同時に飛ぶ数・当たったあと休む長さ）   // 人を見失う距離(マス)／呼んだ場所から離れる距離(マス)／戦っている人がだれもいなくて帰るまで／1人増えるごとの体力の増え方／1人がもらう核の数
  };
  const MOBS = {
    slime: { name: "ねばスライム", hp: 14, w: 12, h: 10, drop: "neba" },
    jelly: { name: "しずくクラゲ", hp: 20, w: 12, h: 12, drop: "shizuku" },
    roller: { name: "いわころ", hp: 34, w: 13, h: 13, drop: "stone" },
    bat: { name: "かげコウモリ", hp: 16, w: 12, h: 10, drop: "hane" },
    // 土地ごとの敵。ai は動き方（slime はねる / roller ころがる / jelly ただよう / bat 速く飛ぶ）、hop ははねる高さの倍率
    saboten: { name: "とげサボテン", ai: "slime", hop: 1.25, hp: 18, w: 12, h: 13, drop: "toge" },
    sasori: { name: "すなサソリ", ai: "roller", hp: 24, w: 13, h: 9, drop: "toge" },
    yukidama: { name: "ゆきだま", ai: "roller", hp: 26, w: 13, h: 13, drop: "koori" },
    tsurara: { name: "つららバット", ai: "bat", hp: 15, w: 12, h: 10, drop: "koori" },
    magma: { name: "マグマスライム", ai: "slime", hp: 24, w: 12, h: 10, drop: "honoo" },
    hinotama: { name: "ひのたま", ai: "bat", hp: 17, w: 11, h: 11, drop: "honoo" },
    tobinasu: { name: "とびナス", ai: "slime", hop: 1.6, hp: 24, w: 11, h: 13, drop: "nasu" },
    obake: { name: "おばけナス", ai: "jelly", hp: 28, w: 12, h: 13, drop: "nasu" },
  };
  // ボス。biome の土地で call のアイテムを使うと現れ、倒すと戦った全員が drop（核）を手に入れる。核がないと、次の時代の装備は作れない。
  // quick は、技と技の間（歩く・すき）の長さの倍率（小さいほど攻撃の周期が速い。予告の長さは変えない）
  // moves を順番にくり返す。技はボスごとにちがう（同じ技を持つボスはいない）。どの技も「予告 → 技 → すき」の順。体力が半分になると rage（速く、弾が多く）になる
  const BOSSES = {
    nakamoto: { name: "蒙古タンメン中本野菜抜き", era: 1, biome: 1, call: "ticket", drop: "kara", hp: 2100, dmg: 3, w: 38, h: 40, speed: 0.9, moves: ["leap", "splash", "noodle", "leap", "boil"], shot: "soup", come: "「野菜抜き…？ 何もないですよ…？」", down: "どんぶりは空になった。ごちそうさま！" },
    hanabishi: { name: "花火師", era: 2, biome: 2, call: "hanabi", drop: "tane", hp: 6200, dmg: 5, w: 28, h: 48, speed: 1.3, moves: ["fire", "spiral", "rocket", "fire", "fuse"], shot: "spark", come: "「なんか面白いことしようぜ」", down: "「ハハッ、いい花火だったな！」" },
    tamori: { name: "タモリくらぶ", era: 3, biome: 3, call: "pad", drop: "ikari", hp: 15000, dmg: 8, w: 28, h: 48, speed: 1.4, moves: ["combo", "boomerang", "checker", "combo", "boomerang"], shot: "pad", quick: 0.55, come: "「いまの、当たってただろ!!」", down: "「…ふう。まあ、いいよ。また泊まりに来な」" },
    ikoan: { name: "いこあん", era: 4, biome: -1, layer: 2, call: "letter", drop: "megane", hp: 24000, dmg: 10, w: 26, h: 50, speed: 1.2, moves: ["blink", "chatter", "blink", "wordwall", "chatter"], shot: "word", come: "「行けたら行く、って言ったのに…」", down: "「…また誘ってくれてもいいけど」" },
    saruniki: { name: "さるにき", era: 4, biome: 4, call: "banana", drop: "gameki", hp: 27000, dmg: 11, w: 32, h: 46, speed: 1.6, moves: ["bounce", "boulder", "call", "bounce", "barrage"], shot: "rock", come: "「わかってるよな？」", down: "「後輩の同期なら、俺の後輩や！」" },
    dorapa: { name: "ドラパイシヘンジン", era: 5, biome: 4, call: "band", drop: "scarf", hp: 52000, dmg: 13, w: 88, h: 60, size: 128, fly: true, endure: true, speed: 1.6, moves: ["dive", "laser", "ring", "dive", "storm", "laser"], shot: "wave", come: "最高のコンビが、巨大化して現れた！", down: "こらえきれなかった…！" },
  };
  for (const k in BOSSES) MOBS[k] = { ...BOSSES[k], boss: true };
  // エンチャント。on は付けられる場所、fam が同じ物は1つの装備に1つだけ。rare はダンジョンの宝箱の装備にだけ付いている（ランダムエンチャントでは出ない）
  // 効き目の名前は stats と同じ（power 攻撃×／haste 速さ×／rangeUp 範囲×／targets 当たる数＋／hpUp 体力×／regenUp 回復の速さ×／digUp 掘る×／luck 採れる数＋／runUp 走る×／jumpUp ジャンプ×／airJumps 空中ジャンプ＋／magnet 引き寄せ＋／loot 素材×／xpUp 経験値×／boss ボスへの攻撃×）
  const ON = { weapon: ["weapon"], pick: ["pick"], armor: ["armor"], boots: ["boots"], charm: ["charm", "acc"] };
  const ENCH = {
    sharp1: { name: "鋭さ I", on: ON.weapon, power: 1.1, cost: 200 }, sharp2: { name: "鋭さ II", on: ON.weapon, power: 1.2, cost: 600 }, sharp3: { name: "鋭さ III", on: ON.weapon, power: 1.32, cost: 1500 },
    quick1: { name: "速さ I", on: ON.weapon, haste: 1.08, cost: 200 }, quick2: { name: "速さ II", on: ON.weapon, haste: 1.16, cost: 600 }, quick3: { name: "速さ III", on: ON.weapon, haste: 1.26, cost: 1500 },
    reach1: { name: "長さ I", on: ON.weapon, rangeUp: 1.15, cost: 200 }, reach2: { name: "長さ II", on: ON.weapon, rangeUp: 1.3, cost: 600 },
    sweep1: { name: "広さ I", on: ON.weapon, targets: 1, cost: 200 }, sweep2: { name: "広さ II", on: ON.weapon, targets: 2, cost: 600 },
    dig1: { name: "掘り I", on: ON.pick, digUp: 1.2, cost: 200 }, dig2: { name: "掘り II", on: ON.pick, digUp: 1.4, cost: 600 }, dig3: { name: "掘り III", on: ON.pick, digUp: 1.65, cost: 1500 },
    luck1: { name: "幸運 I", on: ON.pick, luck: 1, cost: 600 }, luck2: { name: "幸運 II", on: ON.pick, luck: 2, cost: 1500 },
    guard1: { name: "守り I", on: ON.armor, hpUp: 1.1, cost: 200 }, guard2: { name: "守り II", on: ON.armor, hpUp: 1.2, cost: 600 }, guard3: { name: "守り III", on: ON.armor, hpUp: 1.32, cost: 1500 },
    mend1: { name: "再生 I", on: ON.armor, regenUp: 1.25, cost: 200 }, mend2: { name: "再生 II", on: ON.armor, regenUp: 1.6, cost: 600 },
    swift1: { name: "俊足 I", on: ON.boots, runUp: 1.06, cost: 200 }, swift2: { name: "俊足 II", on: ON.boots, runUp: 1.12, cost: 600 }, swift3: { name: "俊足 III", on: ON.boots, runUp: 1.2, cost: 1500 },
    spring1: { name: "跳躍 I", on: ON.boots, jumpUp: 1.05, cost: 200 }, spring2: { name: "跳躍 II", on: ON.boots, jumpUp: 1.1, cost: 600 },
    pull1: { name: "引き寄せ I", on: ON.charm, magnet: 30, cost: 200 }, pull2: { name: "引き寄せ II", on: ON.charm, magnet: 60, cost: 600 },
    wise1: { name: "学び I", on: ON.charm, xpUp: 1.2, cost: 200 }, wise2: { name: "学び II", on: ON.charm, xpUp: 1.4, cost: 600 },
    // レア
    fury: { name: "烈火", rare: true, on: ON.weapon, power: 1.5, cost: 3000 }, frenzy: { name: "連撃", rare: true, on: ON.weapon, haste: 1.4, cost: 3000 }, slayer: { name: "竜殺し", rare: true, on: ON.weapon, boss: 1.6, cost: 3000 },
    drill: { name: "穿孔", rare: true, on: ON.pick, digUp: 2, cost: 3000 }, titan: { name: "不屈", rare: true, on: ON.armor, hpUp: 1.6, cost: 3000 },
    sky: { name: "天翔", rare: true, on: ON.boots, airJumps: 1, cost: 3000 }, gold: { name: "黄金", rare: true, on: ON.charm, loot: 1.5, cost: 3000 }, sage: { name: "賢者", rare: true, on: ON.charm, xpUp: 2, cost: 3000 },
  };
  for (const k in ENCH) ENCH[k].fam = k.replace(/\d$/, "");
  // 持ち物になるもの全部（装備は GEAR）。desc は画面の説明に出る
  const MATERIALS = {
    soil: { name: "土", desc: "掘ると手に入る。そのまま置けるほか、足場や作業台の材料になる。" },
    plat: { name: "足場", desc: "下から飛び乗れて、S でおりられる床。" },
    stone: { name: "石", desc: "岩を掘ると手に入る。いわころも落とす。そのまま置くこともできる。" },
    neba: { name: "ねば", desc: "ねばスライムが落とす。物をくっつける、いろいろな道具の材料。" },
    shizuku: { name: "しずく", desc: "しずくクラゲが落とす。ひかりの装備や湧き石の強化に使う。" },
    copper: { name: "銅", desc: "浅い土の、オレンジ色に光る鉱石。最初の装備の材料。" },
    hikari: { name: "ひかり石", desc: "しめった洞窟の、黄色く光る鉱石。掘るには銅のつるはしが必要。" },
    yami: { name: "やみ水晶", desc: "ふかい闇の、紫に光る鉱石。掘るには ひかりのつるはしが必要。" },
    wood: { name: "木材", desc: "地上の木をたおすと手に入る。建物や家具、チェストの材料。木は15分でまた生える。" },
    iron: { name: "鉄", desc: "浅い土の下のほうと、しめった洞窟にある灰色の鉱石。掘るには銅のつるはしが必要。" },
    hane: { name: "かげの羽", desc: "ふかい闇のかげコウモリが落とす。軽くて強い装備やおまもりの材料。" },
    hoshi: { name: "ほしのかけら", desc: "ふかい闇のいちばん底で光る鉱石。掘るには やみのつるはしが必要。" },
    toge: { name: "かたいトゲ", desc: "かわきの砂漠の敵が落とす。" },
    koori: { name: "とけない氷", desc: "しずかな雪原の敵が落とす。" },
    honoo: { name: "ほのおの芯", desc: "火の山の敵が落とす。" },
    nasu: { name: "つやつやナス", desc: "ナス畑の敵が落とす。" },
    kara: { name: "からみその核", desc: "砂漠のボス「蒙古タンメン中本野菜抜き」を倒すと手に入る。ひかりの装備に欠かせない。" },
    tane: { name: "花火師の火だね", desc: "雪原のボス「花火師」を倒すと手に入る。やみの装備に欠かせない。" },
    ikari: { name: "いかりの核", desc: "火の山のボス「タモリくらぶ」を倒すと手に入る。ほしの装備に欠かせない。" },
    megane: { name: "早口のメガネ", desc: "ボス「いこあん」を倒すと手に入る。最後のボスを呼ぶのに使う。" },
    gameki: { name: "さるにきのゲーム機", desc: "ナス畑のボス「さるにき」を倒すと手に入る。最後のボスを呼ぶのに使う。" },
    scarf: { name: "こだわりのスカーフ", desc: "最後のボス「ドラパイシヘンジン」を倒した証。" },
    ticket: { name: "野菜抜きの食券", desc: "かわきの砂漠の地上で使うと、ボス「蒙古タンメン中本野菜抜き」が現れる。" },
    hanabi: { name: "特大の花火玉", desc: "しずかな雪原の地上で使うと、ボス「花火師」が現れる。" },
    pad: { name: "運負けのコントローラー", desc: "火の山の地上で使うと、ボス「タモリくらぶ」が現れる。" },
    letter: { name: "あそびのおさそい", desc: "ふかい闇（どの土地でもよい）で使うと、ボス「いこあん」が現れる。" },
    banana: { name: "金のバナナ", desc: "ナス畑の地上で使うと、ボス「さるにき」が現れる。" },
    band: { name: "巨大化のバンド", desc: "ナス畑の地上で使うと、最後のボス「ドラパイシヘンジン」が現れる。" },
    ladder: { name: "はしご", desc: "ジャンプのキーでのぼり、S でおりる。キーをはなすと止まる。" },
    torch: { name: "たいまつ", desc: "まわりを明るく見せる。どこにでも置ける。" },
    bomb: { name: "ばくだん", desc: "置くと1.5秒で爆発し、まわりの土・岩・鉱石をまとめて掘る。敵にも当たる。人と建物は無傷。" },
    potion: { name: "しずくの薬", desc: "体力を12回復する。" },
    horn: { name: "大湧きの笛", desc: "ふくと、すぐに大湧き（10秒間、敵がどんどん湧いて素材2倍）が始まる。" },
    plank: { name: "木の板", desc: "あたたかい色の建築ブロック。" },
    brick: { name: "石レンガ", desc: "きれいに積んだ石の建築ブロック。" },
    clay: { name: "赤レンガ", desc: "土を焼いた建築ブロック。" },
    kawara: { name: "かわら", desc: "屋根に使う青い建築ブロック。" },
    glass: { name: "ガラス", desc: "向こうがすける建築ブロック。" },
    lamp: { name: "ひかりブロック", desc: "ぼんやり光る建築ブロック。" },
    woodwall: { name: "木のかべ", desc: "家の中の背景。通り抜けられ、貼った所には敵が湧かない。上から家具を置ける。" },
    stonewall: { name: "石のかべ", desc: "石づくりの背景。通り抜けられ、貼った所には敵が湧かない。上から家具を置ける。" },
    door: { name: "ドア", desc: "人だけが通れて、敵は通れない。たてに2つ重ねて使う。" },
    chest: { name: "木のチェスト", desc: "20枠の物入れ。みんなで使える。中身があるうちは、だれにも壊せない。" },
    ichest: { name: "鉄のチェスト", desc: "40枠の大きな物入れ。みんなで使える。中身があるうちは、だれにも壊せない。" },
    cot: { name: "ベッド", desc: "置いた人の帰る場所になる。倒れたあとや、帰り道の羅針盤でここへ戻る。" },
    lantern: { name: "ランタン", desc: "やわらかい光のかざり。どこにでも置ける。" },
    table: { name: "テーブル", desc: "へやのかざり。" },
    chair: { name: "いす", desc: "へやのかざり。" },
    flower: { name: "花のはち", desc: "へやのかざり。" },
    bench: { name: "作業台", desc: "地面に置いて近くに立つと、装備や道具を作れる。" },
    etable: { name: "エンチャント台", desc: "経験値を使って、装備にエンチャントを付ける。右クリックで開く。" },
    core: { name: "湧き石", desc: "置いた部屋に敵が湧き続ける。岩や石のブロックの床にはいわころ、砂漠などではその土地の敵、ふかい闇ではかげコウモリも湧く。トゲ玉と組み合わせて放置部屋を作ろう。1人1つまで。" },
    trap: { name: "トゲ玉", desc: "ふれた敵だけを傷つける。倒した分は湧き石の箱にたまる。置いたマスには敵が湧かない。" },
    moss: { name: "水ごけ", desc: "放置部屋に置くと、しずくクラゲが湧くようになる。" },
  };
  // 置けるもの。手に持って右クリックで置き、壊すと同じ物が落ちる
  const ITEMS = {
    soil: { tile: T.SOIL }, stone: { tile: T.ROCK }, plat: { tile: T.PLAT }, bench: { tile: T.BENCH, floor: true }, etable: { tile: T.ETABLE, floor: true },
    core: { tile: T.CORE }, trap: { tile: T.TRAP }, moss: { tile: T.MOSS },
    ladder: { tile: T.LADDER }, torch: { tile: T.TORCH }, bomb: { tile: T.BOMB }, plank: { tile: T.PLANK }, brick: { tile: T.BRICK }, clay: { tile: T.CLAY }, kawara: { tile: T.KAWARA }, glass: { tile: T.GLASS }, lamp: { tile: T.LAMP },
    woodwall: { tile: T.WOODWALL }, stonewall: { tile: T.STONEWALL }, door: { tile: T.DOOR }, chest: { tile: T.CHEST, floor: true }, ichest: { tile: T.ICHEST, floor: true }, cot: { tile: T.COT, floor: true },
    lantern: { tile: T.LANTERN }, table: { tile: T.TABLE, floor: true }, chair: { tile: T.CHAIR, floor: true }, flower: { tile: T.FLOWER, floor: true },
  };
  const USE = { potion: 1, horn: 1 }, CALLS = {};   // CALLS は、呼び出しアイテム → ボス
  for (const k in BOSSES) { CALLS[BOSSES[k].call] = k; USE[BOSSES[k].call] = 1; }
    // 手に持って右クリックで使う物
  // 道具の作り方。hand は手で作れる。それ以外と装備は、作業台の近くでだけ作れる。group は作る画面の分け方（なければ道具）
  const MAKE = {
    plat: { cost: { soil: 4 }, n: 8, hand: true },
    bench: { cost: { soil: 10, neba: 5 }, hand: true },
    core: { cost: { hikari: 5, neba: 30 }, late: true },
    trap: { cost: { stone: 2, neba: 1 }, late: true },
    moss: { cost: { neba: 6 }, late: true },
    etable: { cost: { stone: 30, hikari: 6, shizuku: 12 }, late: true },
    ladder: { cost: { wood: 2 }, n: 6, hand: true },
    torch: { cost: { wood: 1, neba: 1 }, n: 4, hand: true },
    potion: { cost: { shizuku: 4, neba: 6 }, n: 2 },
    bomb: { cost: { iron: 1, neba: 6 }, n: 2 },
    horn: { cost: { neba: 40, shizuku: 10, wood: 2 } },
    // ボスの呼び出し。main はその素材を拾うまで「???」
    ticket: { cost: { copper: 20, iron: 16, toge: 30 }, main: "toge", group: "boss" },
    hanabi: { cost: { hikari: 20, iron: 20, koori: 50 }, main: "koori", group: "boss" },
    pad: { cost: { yami: 24, hane: 16, honoo: 80 }, main: "honoo", group: "boss" },
    letter: { cost: { hoshi: 20, hane: 30, nasu: 40 }, main: "hoshi", group: "boss" },
    banana: { cost: { hoshi: 20, honoo: 40, nasu: 80 }, main: "nasu", group: "boss" },
    band: { cost: { megane: 3, gameki: 3, hoshi: 30, yami: 30 }, main: "megane", group: "boss" },
    plank: { cost: { wood: 1 }, n: 4, hand: true, group: "build" },
    brick: { cost: { stone: 2 }, n: 4, group: "build" },
    clay: { cost: { soil: 4 }, n: 4, group: "build" },
    kawara: { cost: { soil: 3, stone: 1 }, n: 4, group: "build" },
    glass: { cost: { stone: 2, shizuku: 1 }, n: 4, group: "build" },
    lamp: { cost: { hikari: 1, stone: 2 }, n: 4, group: "build" },
    woodwall: { cost: { wood: 1 }, n: 8, hand: true, group: "build" },
    stonewall: { cost: { stone: 1 }, n: 8, group: "build" },
    door: { cost: { wood: 4 }, n: 2, group: "build" },
    chest: { cost: { wood: 10, neba: 4 }, group: "home" },
    ichest: { cost: { iron: 8, wood: 10 }, group: "home" },
    cot: { cost: { wood: 12, neba: 20 }, group: "home" },
    lantern: { cost: { iron: 1, neba: 2 }, n: 2, group: "home" },
    table: { cost: { wood: 3 }, group: "home" },
    chair: { cost: { wood: 2 }, group: "home" },
    flower: { cost: { soil: 1, wood: 1, neba: 1 }, group: "home" },
  };
  const nameOf = (k) => (MATERIALS[k] || GEAR[k]).name;
  const isGear = (k) => Object.hasOwn(GEAR, k);
  const itemOfTile = (t) => Object.keys(ITEMS).find((k) => ITEMS[k].tile === t);
  const UNLOCK = { hikari: 5 };   // これだけ集めると湧き石の作り方をひらめく
  const CORE_UP = { 2: { hikari: 10, neba: 60, shizuku: 20 }, 3: { hikari: 25, neba: 200, shizuku: 80 } };
  const ORES = { [T.COPPER]: "copper", [T.ORE]: "hikari", [T.YAMI]: "yami", [T.IRON]: "iron", [T.HOSHI]: "hoshi" };

  // 装備。main はその装備の主役の素材で、いちど拾うまでは作り方が「???」になる
  const SLOTS = { weapon: "武器", pick: "つるはし", armor: "よろい", boots: "くつ", charm: "おまもり" };
  // アクセサリー：おまもりとは別の4枠。地下の宝箱からだけ出る（作れない）。同じ物は2つ付けられない
  const ACC = ["acc1", "acc2", "acc3", "acc4"], isAcc = (k) => ACC.includes(k);
  const slotName = (g) => SLOTS[g.slot] || "アクセサリー";
  const GEAR = {
    w0: { slot: "weapon", tier: 0, name: "木のスコップ", atk: 9, range: 30, interval: 32, targets: 2 },
    w1a: { slot: "weapon", tier: 1, main: "copper", name: "銅のつるぎ", desc: "強くて素直", atk: 17, range: 34, interval: 28, targets: 2, cost: { copper: 20, neba: 20 } },
    w1b: { slot: "weapon", tier: 1, main: "copper", name: "銅のやり", desc: "遠くまで届き、まとめて突く", atk: 14, range: 54, interval: 34, targets: 4, cost: { copper: 20, stone: 24 } },
    w2a: { slot: "weapon", tier: 2, main: "hikari", name: "ひかりの剣", desc: "すばやく斬る", atk: 27, range: 40, interval: 20, targets: 3, cost: { kara: 2, hikari: 28, shizuku: 30, neba: 80 } },
    w2b: { slot: "weapon", tier: 2, main: "hikari", name: "ひかりのハンマー", desc: "おそいけど、群れをまとめてたたく", atk: 48, range: 48, interval: 42, targets: 7, cost: { kara: 2, hikari: 28, stone: 90, neba: 80 } },
    w3a: { slot: "weapon", tier: 3, main: "yami", name: "やみの双剣", desc: "目にもとまらぬ連続斬り", atk: 38, range: 44, interval: 11, targets: 3, cost: { tane: 2, yami: 36, koori: 40, shizuku: 160 } },
    w3b: { slot: "weapon", tier: 3, main: "yami", name: "やみの大鎌", desc: "まわりを広くなぎはらう", atk: 72, range: 66, interval: 32, targets: 9, cost: { tane: 2, yami: 36, koori: 40, neba: 320 } },
    w2c: { slot: "weapon", tier: 2, main: "iron", name: "鉄のランス", desc: "とても遠くまで届く", atk: 34, range: 74, interval: 34, targets: 5, cost: { kara: 1, iron: 36, wood: 30, toge: 30 } },
    w4a: { slot: "weapon", tier: 4, main: "hoshi", name: "ほしの剣", desc: "流れ星のような連続斬り", atk: 62, range: 56, interval: 11, targets: 4, cost: { ikari: 2, hoshi: 40, hane: 60, shizuku: 300 } },
    w4b: { slot: "weapon", tier: 4, main: "hoshi", name: "ほしの大槌", desc: "画面の敵をまとめてふきとばす", atk: 150, range: 84, interval: 32, targets: 14, cost: { ikari: 2, hoshi: 40, iron: 60, honoo: 80 } },
    p0: { slot: "pick", tier: 0, name: "木のつるはし", dig: 1 },
    p1: { slot: "pick", tier: 1, main: "copper", name: "銅のつるはし", desc: "ひかり石が掘れる", dig: 1.6, cost: { copper: 14, neba: 15 } },
    p2: { slot: "pick", tier: 2, main: "hikari", name: "ひかりのつるはし", desc: "やみ水晶が掘れる", dig: 2.7, cost: { kara: 1, hikari: 24, stone: 60 } },
    p3: { slot: "pick", tier: 3, main: "yami", name: "やみのつるはし", desc: "なんでもサクサク", dig: 4.5, cost: { tane: 1, yami: 30, stone: 150 } },
    p4: { slot: "pick", tier: 4, main: "hoshi", name: "ほしのつるはし", desc: "ふれたそばから掘れていく", dig: 8, cost: { ikari: 1, hoshi: 32, iron: 50 } },
    a0: { slot: "armor", tier: 0, name: "ぬのの服", hp: 8 },
    a1: { slot: "armor", tier: 1, main: "copper", name: "銅のよろい", desc: "", hp: 12, cost: { copper: 24, neba: 30 } },
    a2: { slot: "armor", tier: 2, main: "hikari", name: "ひかりのよろい", desc: "", hp: 18, cost: { kara: 1, hikari: 34, neba: 150 } },
    a3: { slot: "armor", tier: 3, main: "yami", name: "やみのよろい", desc: "", hp: 28, cost: { tane: 1, yami: 44, neba: 400 } },
    a4: { slot: "armor", tier: 4, main: "hoshi", name: "ほしのよろい", desc: "", hp: 44, cost: { ikari: 1, hoshi: 48, neba: 600, iron: 30 } },
    b0: { slot: "boots", tier: 0, name: "ふつうのくつ", run: 1, jump: 1, airJumps: 0 },
    b1: { slot: "boots", tier: 1, main: "copper", name: "銅のくつ", desc: "", run: 1.12, jump: 1.06, airJumps: 0, cost: { copper: 14, neba: 30 } },
    b2: { slot: "boots", tier: 2, main: "hikari", name: "ひかりのくつ", desc: "空中でもう1回ジャンプ", run: 1.2, jump: 1.06, airJumps: 1, cost: { kara: 1, hikari: 24, shizuku: 40 } },
    b3: { slot: "boots", tier: 3, main: "yami", name: "やみのくつ", desc: "空中でもう2回ジャンプ", run: 1.35, jump: 1.12, airJumps: 2, cost: { tane: 1, yami: 32, shizuku: 150 } },
    b4: { slot: "boots", tier: 4, main: "hoshi", name: "ほしのくつ", desc: "空中でもう3回ジャンプ", run: 1.5, jump: 1.18, airJumps: 3, cost: { ikari: 1, hoshi: 32, hane: 50 } },
    // おまもり：付けておくだけで効く。性格のちがう効き目から1つ選ぶ
    m0: { slot: "charm", tier: 0, name: "ただのひも", desc: "気持ちだけ。まだ何も起きない" },
    m1a: { slot: "charm", tier: 1, main: "iron", name: "じしゃくのおまもり", desc: "落ちている物を、2倍以上遠くから引き寄せる", magnet: 110, cost: { iron: 14, neba: 40 } },
    m2a: { slot: "charm", tier: 2, main: "hikari", name: "いやしのおまもり", desc: "体力の回復が3倍はやくなる", regen: 40, cost: { kara: 1, hikari: 16, koori: 30 } },
    m2b: { slot: "charm", tier: 2, main: "iron", name: "ほりだしのおまもり", desc: "鉱石と木材が1マスにつき1こ多く採れる", luck: 1, cost: { kara: 1, iron: 30, hikari: 16 } },
    m3a: { slot: "charm", tier: 3, main: "hane", name: "大湧きのおまもり", desc: "15体たおすだけで大湧きが来る", waveKills: 15, cost: { tane: 1, hane: 40, neba: 300 } },
    m3b: { slot: "charm", tier: 3, main: "hane", name: "たたかいのおまもり", desc: "攻撃の強さが1.3倍になる", power: 1.3, cost: { tane: 1, hane: 40, honoo: 60 } },
    m4a: { slot: "charm", tier: 4, main: "hoshi", name: "ほしのおまもり", desc: "引き寄せ・回復・攻撃1.2倍が、ぜんぶ付く", magnet: 110, regen: 60, power: 1.2, cost: { ikari: 1, hoshi: 32, hane: 60 } },
    m4b: { slot: "charm", tier: 4, main: "megane", name: "早口のおまもり", desc: "攻撃が1.35倍すばやくなる", haste: 1.35, cost: { megane: 2, hoshi: 30, nasu: 60 } },
    m4c: { slot: "charm", tier: 4, main: "gameki", name: "強運のおまもり", desc: "鉱石が1マスにつき2こ多く採れ、敵の素材も1.5倍", luck: 2, loot: 1.5, cost: { gameki: 2, hoshi: 30, nasu: 60 } },
    m4d: { slot: "charm", tier: 4, main: "scarf", name: "ナス畑のあかし", desc: "最後のボスを倒した証。攻撃1.5倍・すばやさ1.2倍・引き寄せ・回復が、ぜんぶ付く", magnet: 130, regen: 40, power: 1.5, haste: 1.2, cost: { scarf: 3, hoshi: 60, nasu: 120 } },
    // auto は自動の攻撃。強さは武器×power、every は間隔(コマ)、range は届く距離(ドット)、n はいちどに当たる数
    xhome: { slot: "acc", tier: 2, name: "帰り道の羅針盤", desc: "付けている間、R長押しで帰れる（ベッド・地上・湧き石）", warp: true },
    xfire: { slot: "acc", tier: 1, name: "ひのこの指輪", desc: "近くの敵へ、勝手に火の玉を飛ばす", auto: { power: 0.6, every: 60, range: 120, n: 1 } },
    xring: { slot: "acc", tier: 2, name: "まわり石の腕輪", desc: "まわりを飛ぶ石が、近づく敵をまとめてたたく", auto: { power: 0.4, every: 36, range: 46, n: 6, ring: true } },
    xbolt: { slot: "acc", tier: 3, name: "いかずちの鈴", desc: "遠くの敵3体に、勝手にかみなりを落とす", auto: { power: 1, every: 100, range: 170, n: 3 } },
    xdig: { slot: "acc", tier: 1, name: "ほりびとの手袋", desc: "掘る速さが1.3倍になる", digUp: 1.3 },
    xwind: { slot: "acc", tier: 1, name: "かぜの羽かざり", desc: "走る速さが1.15倍、ジャンプ力が1.08倍になる", runUp: 1.15, jumpUp: 1.08 },
    xlife: { slot: "acc", tier: 2, name: "いのちの首かざり", desc: "体力が1.3倍になる", hpUp: 1.3 },
    xhunt: { slot: "acc", tier: 3, name: "かりうどの牙", desc: "攻撃の強さが1.2倍になる（自動の攻撃にも効く）", power: 1.2 },
    // 合成：装備と装備を組み合わせて、両方の力を持つ物や、もっと強い物を作る（fuse）。材料の装備は消え、付いていたエンチャントも消える
    xstorm: { slot: "acc", tier: 3, fuse: true, name: "あらしの指輪", desc: "遠くの敵3体へ、勝手に火の玉とかみなりを落とす", auto: { power: 1.1, every: 70, range: 170, n: 3 }, cost: { xfire: 1, xbolt: 1, honoo: 40 } },
    xtrail: { slot: "acc", tier: 2, fuse: true, name: "旅人の手袋", desc: "掘る速さ1.4倍・走る速さ1.2倍・ジャンプ力1.1倍", digUp: 1.4, runUp: 1.2, jumpUp: 1.1, cost: { xdig: 1, xwind: 1, hane: 20 } },
    xhero: { slot: "acc", tier: 3, fuse: true, name: "勇者の首かざり", desc: "体力1.4倍・攻撃の強さ1.3倍", hpUp: 1.4, power: 1.3, cost: { xlife: 1, xhunt: 1, yami: 20 } },
    xgate: { slot: "acc", tier: 3, fuse: true, name: "星の羅針盤", desc: "R長押しで帰れる。走る速さ1.15倍・ジャンプ力1.08倍", warp: true, runUp: 1.15, jumpUp: 1.08, cost: { xhome: 1, xwind: 1, hikari: 20 } },
    w5a: { slot: "weapon", tier: 4, fuse: true, name: "流星の双剣", desc: "やみとほしの剣を合わせた、さらに速い連続斬り", atk: 78, range: 58, interval: 9, targets: 5, cost: { w3a: 1, w4a: 1, hoshi: 30, megane: 1 } },
    w5b: { slot: "weapon", tier: 4, fuse: true, name: "終わりの大槌", desc: "大鎌と大槌を合わせた、いちばん重い一撃", atk: 190, range: 92, interval: 30, targets: 16, cost: { w3b: 1, w4b: 1, hoshi: 30, gameki: 1 } },
    p5: { slot: "pick", tier: 4, fuse: true, name: "ほしのドリル", desc: "掘る速さが手袋の分まで上がる", dig: 11, cost: { p4: 1, xdig: 1, hoshi: 20 } },
    a5: { slot: "armor", tier: 4, fuse: true, name: "星守りのよろい", desc: "首かざりの守りを合わせたよろい", hp: 60, cost: { a4: 1, xlife: 1, hoshi: 30 } },
    b5: { slot: "boots", tier: 4, fuse: true, name: "ほうき星のくつ", desc: "空中でもう4回ジャンプ", run: 1.6, jump: 1.22, airJumps: 4, cost: { b4: 1, xwind: 1, hane: 40 } },
    m2c: { slot: "charm", tier: 2, fuse: true, name: "採掘家のおまもり", desc: "引き寄せと、鉱石・木材が1こ多く採れる", magnet: 110, luck: 1, cost: { m1a: 1, m2b: 1 } },
    m3c: { slot: "charm", tier: 3, fuse: true, name: "戦士のおまもり", desc: "回復3倍と、攻撃の強さ1.3倍", regen: 40, power: 1.3, cost: { m2a: 1, m3b: 1 } },
    m5: { slot: "charm", tier: 4, fuse: true, name: "ほしの宝玉", desc: "引き寄せ・回復・攻撃1.35倍・鉱石2こ増し・敵の素材1.5倍", magnet: 130, regen: 40, power: 1.35, luck: 2, loot: 1.5, cost: { m4a: 1, m4c: 1 } },
  };

  // 素材の量を pace でまとめて増減する（ボスの核の数は変えない）
  const CORES = Object.values(BOSSES).map((b) => b.drop);
  for (const r of [...Object.values(GEAR), ...Object.values(MAKE).filter((m) => m.group === "boss")]) for (const k in r.cost || {}) if (!CORES.includes(k) && !isGear(k)) r.cost[k] = Math.max(1, Math.round(r.cost[k] * TUNE.pace));

  function newPlayer(home) {
    return {
      x: home.x * TILE + 2, y: home.y * TILE + 2, w: 12, h: 14, vx: 0, vy: 0, dir: 1, ground: false, drop: 0,
      hp: GEAR.a0.hp, inv: 0, regen: 0, down: 0, cool: 0, airJumps: 0, swing: 0, dig: null, buffer: 0, coyote: 0, warp: 0,
      slots: new Array(TUNE.hotbar + TUNE.bag).fill(null),   // 0〜8 が手持ち、9〜38 が持ち物。中身は { k: 種類, n: 数 }
      gear: { weapon: "w0", pick: "p0", armor: "a0", boots: "b0", charm: "m0" }, ench: {}, xp: 0, bed: null, found: {}, looted: {},   // looted はあけた宝箱（マスの番号 → その人に戻る時刻）   // found は拾ったことのある素材。ench は身につけている物のエンチャント（場所ごと）、xp は経験値
      beat: {},   // ボスを倒した回数
      did: {},   // 作った・置いたことのある物（目標の判定に使う）
      unlocked: false, deepest: 0, fieldAcc: 0.8, gauge: 0, wave: 0, waves: 0, kills: 0, collected: 0,
    };
  }

  // 放置部屋は「持ち主ごとに1つ」。s.lairs[持ち主ID] に入れる（みんなで遊ぶときもこのまま使える）
  function newLair(owner, x, y) {
    return { owner, x, y, level: 1, acc: 0, born: 0, chest: new Array(TUNE.chest[1]).fill(null), log: [], view: null };
  }

  function create(seed) {
    const g = WD.generate(seed);
    const s = { version: 10, world: seed, seed, time: 0, tiles: g.tiles, ground: g.ground, home: g.home, players: {}, lairs: {}, mobs: [], drops: [], regrow: [], away: {}, chests: {}, bombs: [], shots: [], nextId: 1, events: [] };
    addDungeons(s);
    return s;
  }
  // ダンジョンを置く。前の版の世界を読んだときも、ここで足す（人の建物・放置部屋・人のいる所にはかからない）。世界の乱数を進めないよう、別の種を使う
  function addDungeons(s) {
    const near = [...Object.values(s.players), ...Object.values(s.away)].map((p) => [tileX(p), tileY(p)]);
    s.dungeons = WD.placeDungeons(s.tiles, s.ground, s.world, (i) => { const x = i % W, y = Math.floor(i / W); return !Object.values(s.lairs).some((l) => inRange(l, x, y, 3)) && !near.some(([a, b]) => Math.abs(a - x) < 3 && Math.abs(b - y) < 3); });
    s.treasure = s.dungeons.flatMap((d) => d.spots);
    s.regrow = s.regrow.filter((r) => !s.dungeons.some((d) => r.x >= d.x - 1 && r.x <= d.x + d.w && r.y >= d.y - 1 && r.y <= d.y + d.h));
  }
  // 参加する／抜ける。抜けた人は away に移し、敵に狙われず、まわりに敵も湧かなくなる（放置部屋は動き続ける）
  function join(s, id) {
    if (!s.players[id]) { s.players[id] = s.away[id] || newPlayer(s.home); delete s.away[id]; }
    return s.players[id];
  }
  function leave(s, id) {
    const p = s.players[id];
    if (!p) return;
    s.away[id] = p; delete s.players[id];
    p.dig = null; p.warp = 0; p.wave = 0;
  }
  const viewLair = (s, l) => { l.view = WD.analyze(s.tiles, l, l.level); };
  const refresh = (s) => { for (const id in s.lairs) viewLair(s, s.lairs[id]); };
  const inRange = (l, x, y, pad) => Math.abs(x - l.x) <= CORE_RANGE[l.level].x + (pad || 0) && Math.abs(y - l.y) <= CORE_RANGE[l.level].y + (pad || 0);
  const tileX = (b) => Math.floor((b.x + b.w / 2) / TILE), tileY = (b) => Math.floor((b.y + b.h / 2) / TILE);
  const lairAt = (s, x, y) => Object.values(s.lairs).find((l) => inside(x, y) && l.view.mask[idx(x, y)]) || null;
  // 身につけている物のエンチャントを全部まとめる
  const WORN = ["weapon", "pick", "armor", "boots", "charm", ...ACC];
  const enchOf = (p) => WORN.flatMap((q) => (p.gear[q] && p.ench && p.ench[q]) || []).map((k) => ENCH[k]).filter(Boolean);
  const stats = (p) => {
    const w = GEAR[p.gear.weapon], b = GEAR[p.gear.boots], c = GEAR[p.gear.charm], xs = ACC.map((q) => GEAR[p.gear[q]]).filter(Boolean), es = enchOf(p);
    // 同じ効き目は足し算で重ねる（1.2倍と1.4倍なら1.6倍）。アクセサリーとエンチャントを何か所に付けても、かけ算で増えすぎないように
    const up = (k) => 1 + [...xs, ...es].reduce((a, g) => a + (g[k] ? g[k] - 1 : 0), 0), plus = (k) => es.reduce((a, e) => a + (e[k] || 0), 0);
    return {
      warp: xs.some((g) => g.warp), autos: ACC.map((q) => p.gear[q]).filter((k) => k && GEAR[k].auto),
      atk: Math.round(w.atk * (c.power || 1) * up("power")), magnet: (c.magnet || TUNE.drop.magnet) + plus("magnet"), regen: Math.max(8, Math.round((c.regen || TUNE.regen) / up("regenUp"))), luck: (c.luck || 0) + plus("luck"), waveKills: c.waveKills || TUNE.waveKills, loot: (c.loot || 1) * up("loot"),
      range: Math.round(w.range * up("rangeUp")), tall: 14 + w.range * up("rangeUp") * 0.22, interval: Math.max(1, Math.round(w.interval / (c.haste || 1) / up("haste"))), targets: w.targets + plus("targets"),
      run: TUNE.run * b.run * up("runUp"), jump: TUNE.jump * b.jump * up("jumpUp"), airJumps: b.airJumps + plus("airJumps"), hp: Math.round(GEAR[p.gear.armor].hp * up("hpUp")), dig: Math.round(GEAR[p.gear.pick].dig * up("digUp") * 100) / 100,
      xp: up("xpUp"), boss: up("boss"),
    };
  };

  // ---- 枠（マインクラフト式）。同じ物は64こまで重なり、あふれたら次の枠へ ----
  const maxStack = (k) => (isGear(k) ? 1 : TUNE.stack);
  const chestMax = (k) => (isGear(k) ? 1 : TUNE.chestStack);
  // エンチャントの付いた装備は { k, n: 1, e: [エンチャント…] }。e が空なら付けない
  const withE = (c, e) => (e && e.length ? { ...c, e: [...e] } : c);
  const count = (p, k) => p.slots.reduce((a, c) => a + (c && c.k === k ? c.n : 0), 0);
  // 枠のならびに入れる。order は空きを探す順番。戻り値は入りきらなかった数
  function put(slots, k, n, order, max = maxStack(k)) {
    const list = order || slots.map((_, i) => i);
    for (const c of slots) if (c && c.k === k && c.n < max && n > 0) { const m = Math.min(n, max - c.n); c.n += m; n -= m; }
    for (const i of list) if (!slots[i] && n > 0) { const m = Math.min(n, max); slots[i] = { k, n: m }; n -= m; }
    return n;
  }
  // 拾った物が自動で入るのは持ち物の30枠だけ。手持ちの枠は、すでに同じ物があるときだけ増える（空きは自分で決める場所）
  const BAG_ORDER = Array.from({ length: TUNE.bag }, (_, i) => TUNE.hotbar + i);
  const give = (p, k, n) => put(p.slots, k, n, BAG_ORDER);
  // 1つの物（エンチャント付きの装備もそのまま）を持ち物へ。戻り値は入りきらなかった数
  function giveItem(p, c) {
    if (!c.e) return give(p, c.k, c.n);
    const i = BAG_ORDER.find((q) => !p.slots[q]);
    if (i === undefined) return 1;
    p.slots[i] = withE({ k: c.k, n: 1 }, c.e);
    return 0;
  }
  const room = (p, k) => p.slots.some((c, i) => (c ? c.k === k && c.n < maxStack(k) : i >= TUNE.hotbar));
  // 減らすときは prefer の枠を先に。ほかは持ち物の後ろから使い、手持ちは最後まで残す
  function take(p, k, n, prefer) {
    const order = [...p.slots.keys()].reverse().sort((a, b) => ((p.slots[a] && p.slots[a].e) ? 1 : 0) - ((p.slots[b] && p.slots[b].e) ? 1 : 0));   // エンチャントの付いた物は最後まで残す
    if (Number.isInteger(prefer)) order.unshift(prefer);
    for (const i of order) { const c = p.slots[i]; if (!c || c.k !== k || n <= 0) continue; const m = Math.min(n, c.n); c.n -= m; n -= m; if (!c.n) p.slots[i] = null; }
    return n;
  }
  function gain(s, p, k, n, e) {
    const left = e ? giveItem(p, { k, n: 1, e }) : give(p, k, n);
    if (left < n) noteFound(s, p, k);
    return left;
  }
  function noteFound(s, p, k) {
    if (!p.found[k]) { p.found[k] = 1; s.events.push({ type: "found", k }); }
    if (k === "hikari") checkUnlock(s, p);
  }

  // 枠の呼び名：s0〜s38 手持ちと持ち物 ／ c0〜 湧き石の箱（自分の部屋にいるときだけ） ／ b1234-0〜 チェスト（マスの番号-枠。近くにいるときだけ） ／ w-weapon など 身につけている所
  function spot(s, id, ref) {
    const p = s.players[id], m = /^([sc])(\d{1,2})$/.exec(ref), w = /^w-(\w+)$/.exec(ref), b = /^b(\d{1,6})-(\d{1,2})$/.exec(ref);
    if (!p) return null;
    if (w) return Object.hasOwn(SLOTS, w[1]) || isAcc(w[1]) ? { worn: w[1], get: () => (p.gear[w[1]] ? withE({ k: p.gear[w[1]], n: 1 }, p.ench && p.ench[w[1]]) : null) } : null;
    if (b) { const list = boxNear(s, id, Number(b[1])), i = Number(b[2]); return list && i < list.length ? { list, i, max: maxStack, get: () => list[i], set: (v) => { list[i] = v; } } : null; }
    if (!m) return null;
    const list = m[1] === "s" ? p.slots : chestNear(s, id), i = Number(m[2]);
    return list && i < list.length ? { list, i, chest: m[1] === "c", max: m[1] === "c" ? chestMax : maxStack, get: () => list[i], set: (v) => { list[i] = v; } } : null;
  }
  const at = (s, id, ref) => { const q = spot(s, id, ref); return q ? q.get() : null; };
  function chestNear(s, id) { const l = s.lairs[id], p = s.players[id]; return l && lairAt(s, tileX(p), tileY(p)) === l ? l.chest : null; }

  // チェスト。中身は s.chests[マスの番号]。手がとどく間だけ使える
  const boxNear = (s, id, i) => { const p = s.players[id]; return p && Number.isInteger(i) && s.chests && Object.hasOwn(s.chests, i) && Math.hypot((i % W + 0.5) * TILE - p.x - 6, (Math.floor(i / W) + 0.5) * TILE - p.y - 7) <= TUNE.reach + TILE ? s.chests[i] : null; };

  // from の枠から n こを to の枠へ。同じ物は重ね、ちがう物は入れ替える。戻り値は動いた数。物が増えたり消えたりしないよう、必ず1回で終える
  function move(s, id, from, to, n) {
    const a = spot(s, id, from), p = s.players[id], src = a && a.get();
    if (!src || p.down || from === to || !Number.isInteger(n) || n < 1) return 0;
    n = Math.min(n, src.n);
    if (to === "out") {   // 捨てる：向いているほうへ投げる
      if (a.worn) return 0;
      drop(s, src.k, n, p.x + 6, p.y + 3, p.dir * 3, -2, src.e);
      s.drops[s.drops.length - 1].from = id;
      a.set(n === src.n ? null : { k: src.k, n: src.n - n });
      return n;
    }
    p.ench = p.ench || {};
    const b = spot(s, id, to);
    if (!b) return 0;
    const dst = b.get();
    if (a.worn || b.worn) {   // 身につけている物は、同じ場所用の装備とだけ入れ替えられる
      if (a.worn && b.worn) {   // アクセサリーどうしの場所がえ
        if (!isAcc(a.worn) || !isAcc(b.worn)) return 0;
        setWorn(p, a.worn, dst); setWorn(p, b.worn, src);
        return 1;
      }
      const wear = a.worn ? a : b, other = a.worn ? b : a, item = other.get(), old = p.gear[wear.worn];
      if (!item) {   // はずせるのはアクセサリーだけ（ほかは、何か1つは着ている）
        if (!isAcc(wear.worn) || !old) return 0;
        other.set(wear.get()); setWorn(p, wear.worn, null); p.hp = Math.min(p.hp, stats(p).hp);
        return 1;
      }
      if (!Object.hasOwn(GEAR, item.k) || (isAcc(wear.worn) ? GEAR[item.k].slot !== "acc" || ACC.some((q) => q !== wear.worn && p.gear[q] === item.k) : GEAR[item.k].slot !== wear.worn)) return 0;
      other.set(old ? wear.get() : null);
      wearGear(s, p, item, wear.worn);
      return 1;
    }
    let moved = n;
    if (!dst) {
      moved = n = Math.min(n, b.max(src.k));   // 箱の999こを持ち物へ出すときは、64こずつ
      b.set(n === src.n ? src : { k: src.k, n }); a.set(n === src.n ? null : { k: src.k, n: src.n - n }); }
    else if (dst.k === src.k && b.max(src.k) > 1) {
      moved = Math.min(n, b.max(src.k) - dst.n);
      if (moved < 1) return 0;
      b.set({ k: dst.k, n: dst.n + moved }); a.set(moved === src.n ? null : { k: src.k, n: src.n - moved });
    } else if (n === src.n && src.n <= b.max(src.k) && dst.n <= a.max(dst.k)) { b.set(src); a.set(dst); }
    else return 0;
    if (a.chest && !b.chest) { p.collected += moved; noteFound(s, p, src.k); }
    return moved;
  }
  // まとめて送る：持ち物⇔手持ち、箱→持ち物。box（開いているチェストの番号）があれば、持ち物→チェスト
  function quick(s, id, ref, box) {
    const a = spot(s, id, ref), p = s.players[id], c = a && a.get();
    if (!c || a.worn || p.down) return 0;
    const refs = (from, to, name) => Array.from({ length: to - from }, (_, i) => name + (from + i)), hands = TUNE.hotbar, all = p.slots.length, mine = a.list === p.slots, open = mine && boxNear(s, id, box), start = c.n;
    const to = open ? refs(0, open.length, `b${box}-`) : !mine || a.i < hands ? refs(hands, all, "s") : refs(0, hands, "s");
    for (const same of [true, false]) for (const q of to) { const d = at(s, id, q), now = a.get(); if (now && (same ? d && d.k === now.k : !d)) move(s, id, ref, q, now.n); }
    return start - (a.get() ? a.get().n : 0);
  }
  function takeAll(s, id, box) { const c = box === undefined || box === null ? chestNear(s, id) : boxNear(s, id, box); let n = 0; if (c) for (let i = 0; i < c.length; i++) n += quick(s, id, c === s.chests[box] ? `b${box}-${i}` : "c" + i); return n; }
  // しまう：チェストにすでにある種類の物を、持ち物の30枠からまとめて入れる
  function stash(s, id, box) {
    const c = boxNear(s, id, box), p = s.players[id]; let n = 0;
    if (c) for (let i = TUNE.hotbar; i < p.slots.length; i++) { const q = p.slots[i]; if (q && c.some((d) => d && d.k === q.k)) n += quick(s, id, "s" + i, box); }
    return n;
  }
  // 整理：同じ物をまとめて、種類の順にならべる。box はチェストの番号、"c" は湧き石の箱、なければ持ち物の30枠（手持ちの1〜9は、自分で決めた並びなので動かさない）
  const RANK = (() => { const all = [...Object.keys(GEAR), ...Object.keys(USE), ...Object.keys(MATERIALS).filter((k) => !ITEMS[k] && !USE[k]), ...Object.keys(ITEMS)]; return Object.fromEntries(all.map((k, i) => [k, i])); })();
  function sort(s, id, box) {
    const p = s.players[id];
    if (!p || p.down) return false;
    const list = box === "c" ? chestNear(s, id) : box === undefined || box === null ? p.slots : boxNear(s, id, box), from = list === p.slots ? TUNE.hotbar : 0, max = box === "c" ? chestMax : maxStack;
    if (!list) return false;
    const sum = new Map(), gear = [];
    let next = [];
    for (let i = from; i < list.length; i++) if (list[i]) { if (isGear(list[i].k)) gear.push(list[i]); else sum.set(list[i].k, (sum.get(list[i].k) || 0) + list[i].n); }   // 装備は1つずつ（エンチャントを持ったまま）
    for (const k of sum.keys()) for (let n = sum.get(k); n > 0; n -= max(k)) next.push({ k, n: Math.min(n, max(k)) });
    next = [...gear, ...next].sort((a, b) => RANK[a.k] - RANK[b.k] || (b.e ? b.e.length : 0) - (a.e ? a.e.length : 0));
    if (next.length > list.length - from) return false;
    for (let i = from; i < list.length; i++) list[i] = next[i - from] || null;
    return true;
  }

  // ---- ダンジョンの宝箱 ----
  // 中身：深いほどよい鉱石。鉱石はその場に飛び出し（だれでも拾える）、アクセサリーと装備は開けた人の持ち物に入る。
  // 装備は、その人がいまいる時代までの物だけ（ボスを倒さずに先の時代へ進めないように）。エンチャントが付いていることがあり、まれにレアが付く
  const LOOT = [
    { ores: { copper: [8, 14], iron: [4, 8] }, tier: 1 }, { ores: { iron: [8, 14], hikari: [5, 9] }, tier: 2 },
    { ores: { hikari: [6, 10], yami: [5, 9] }, tier: 3 }, { ores: { yami: [6, 10], hoshi: [4, 7] }, tier: 4 },
  ];
  const eraOf = (p) => 1 + ["nakamoto", "hanabishi", "tamori"].filter((k) => (p.beat[k] || 0) > 0).length;   // 1〜4
  // その場所に付けられるエンチャントを n こ（同じ系統は1つ）。rare があれば1つはレア
  function rollEnch(s, slot, n, rare) {
    const ok = (k) => ENCH[k].on.includes(slot), out = [], take = (pool) => { const free = pool.filter((k) => !out.some((q) => ENCH[q].fam === ENCH[k].fam)); if (free.length) out.push(free[Math.floor(rng(s) * free.length)]); };
    if (rare) take(Object.keys(ENCH).filter((k) => ok(k) && ENCH[k].rare));
    while (out.length < n) { const before = out.length; take(Object.keys(ENCH).filter((k) => ok(k) && !ENCH[k].rare)); if (out.length === before) break; }
    return out;
  }
  function loot(s, id, x, y) {
    const p = s.players[id];
    if (!p || p.down || !Number.isInteger(x) || !Number.isInteger(y) || !inside(x, y) || get(s.tiles, x, y) !== T.TREASURE || !inReach(p, x, y)) return false;
    p.looted = p.looted || {};
    if (p.looted[idx(x, y)]) { s.events.push({ type: "lootLater", who: id, x, y }); return false; }   // 宝箱は人ごと。自分があけた物は、戻るまであけられない
    const R = TUNE.treasure, lay = y >= WD.STAR_TOP - 20 ? 3 : layerAt(y), L = LOOT[lay], roll = ([a, b]) => a + Math.floor(rng(s) * (b - a + 1));
    p.looted[idx(x, y)] = s.time + R.respawn;
    const keep = (k, n) => { const left = gain(s, p, k, n); if (left) dropAtTile(s, k, left, x, y); };   // 中身はぜんぶ、あけた人の持ち物へ（入りきらない分だけ足もとに落ちる）
    for (const k in L.ores) keep(k, roll(L.ores[k]));
    if (rng(s) < 0.4) keep("potion", 2);
    p.opened = (p.opened || 0) + 1; p.did.loot = 1;
    const got = [], hand = (k, e) => { got.push(k); if (gain(s, p, k, 1, e)) dropAtTile(s, k, 1, x, y, e); noteFound(s, p, k); };
    const pool = Object.keys(GEAR).filter((k) => GEAR[k].slot === "acc" && !GEAR[k].warp && !GEAR[k].fuse && GEAR[k].tier <= Math.min(3, L.tier)), fresh = pool.filter((k) => !p.found[k]), luck = rng(s), pick = rng(s);
    const enchanted = (slot, tier) => (rng(s) < R.ench ? rollEnch(s, slot, 1 + (rng(s) < 0.35 + tier * 0.1 ? 1 : 0), rng(s) < R.rare[lay]) : []);
    if (!p.found.xhome && (p.opened >= R.pity || luck < R.home)) hand("xhome");   // 帰り道の羅針盤は、1人1つかならず手に入る
    else if (rng(s) < R.acc[lay]) { const from = fresh.length ? fresh : pool, k = from[Math.floor(pick * from.length)]; hand(k, enchanted("charm", GEAR[k].tier)); }   // まだ持ったことのない物を先に
    if (rng(s) < R.gear[lay]) {
      const top = Math.min(L.tier, eraOf(p)), list = Object.keys(GEAR).filter((k) => GEAR[k].cost && !GEAR[k].fuse && GEAR[k].slot !== "acc" && GEAR[k].tier >= Math.max(1, top - 1) && GEAR[k].tier <= top);
      if (list.length) { const k = list[Math.floor(rng(s) * list.length)], g = GEAR[k]; hand(k, enchanted(g.slot === "charm" ? "charm" : g.slot, g.tier)); }
    }
    s.events.push({ type: "loot", x, y, k: got[0] || null, n: got.length });
    return true;
  }
  // あけた宝箱は、その人にとって、時間がたってその人が近くにいないときに戻る（中身はまたあけたときに決まる）。ほかの人の宝箱には関係しない
  function stepTreasure(s) {
    if (s.time % 60) return;
    for (const [id, p] of [...Object.entries(s.players), ...Object.entries(s.away)]) {
      if (!p.looted) continue;
      for (const i in p.looted) {
        const x = i % W, y = Math.floor(i / W), far = !s.players[id] || Math.hypot(tileX(p) - x, tileY(p) - y) >= TUNE.treasure.away;
        if (p.looted[i] <= s.time && far) { delete p.looted[i]; if (s.players[id]) s.events.push({ type: "lootBack", who: id, x, y }); }
      }
    }
  }
  // その人にとって、宝箱があいているか（戻るまでの残りコマ。0 ならまだ戻っていないが、時間はたった）。あいていなければ -1
  const lootWait = (s, p, x, y) => { const at = p && p.looted && p.looted[idx(x, y)]; return at ? Math.max(0, at - s.time) : -1; };

  // ---- エンチャント台 ----
  // 枠の装備（s0〜 か w-weapon など）を取り出す・書き換える
  const gearAt = (s, id, ref) => { const q = spot(s, id, ref), c = q && q.get(); return c && isGear(c.k) && (q.worn || q.list === s.players[id].slots) ? { q, c } : null; };
  const setGear = (p, q, c, e) => { const next = withE({ k: c.k, n: 1 }, e); if (q.worn) setWorn(p, q.worn, next); else q.set(next); };
  const enchSlot = (k) => (GEAR[k].slot === "acc" ? "charm" : GEAR[k].slot);
  const nearTable = (s, p) => nearTile(s, p, T.ETABLE, TUNE.ench.table);
  const rerollCost = (k) => TUNE.ench.reroll * (GEAR[k].tier + 1);
  // ランダムエンチャント：付いているエンチャントを全部入れかえる（レアは出ない。付いていたレアも消える）
  function enchant(s, id, ref) {
    const p = s.players[id], hit = p && !p.down && typeof ref === "string" && gearAt(s, id, ref);
    if (!hit || !nearTable(s, p)) return false;
    const cost = rerollCost(hit.c.k), tier = GEAR[hit.c.k].tier;
    if (p.xp < cost) return false;
    p.xp -= cost;
    const n = Math.min(TUNE.ench.max, 1 + Math.floor(rng(s) * (tier >= 3 ? 3 : tier >= 1 ? 2 : 1)));
    setGear(p, hit.q, hit.c, rollEnch(s, enchSlot(hit.c.k), n, false));
    if (hit.q.worn) p.hp = Math.min(p.hp, stats(p).hp);
    p.did.ench = 1;
    s.events.push({ type: "enchant", k: hit.c.k, x: p.x, y: p.y });
    return true;
  }
  // 付け替えエンチャント：picks は [枠, エンチャント] のならび。付けたあとの全部を指定する（付けたい物の枠＝ref なら、今のまま残す）。
  // ほかの装備から付けた分だけ経験値がかかり、エンチャントを取った装備はなくなる
  function transferCost(s, id, ref, picks) {
    const p = s.players[id], hit = p && typeof ref === "string" && gearAt(s, id, ref);
    if (!hit || !Array.isArray(picks) || !picks.length || picks.length > TUNE.ench.max) return -1;
    const slot = enchSlot(hit.c.k), fams = new Set(), from = new Set();
    let cost = TUNE.ench.base, moved = 0;
    for (const pk of picks) {
      if (!Array.isArray(pk) || typeof pk[0] !== "string" || typeof pk[1] !== "string" || !Object.hasOwn(ENCH, pk[1])) return -1;
      const [src, k] = pk, e = ENCH[k], own = src === ref, c = own ? hit.c : (gearAt(s, id, src) || {}).c;
      if (!c || !(c.e || []).includes(k) || !e.on.includes(slot) || fams.has(e.fam) || (!own && /^w-/.test(src))) return -1;   // 身につけている物からは取れない
      fams.add(e.fam);
      if (!own) { from.add(src); cost += e.cost; moved++; }
    }
    return moved ? cost : -1;
  }
  function transfer(s, id, ref, picks) {
    const p = s.players[id], cost = transferCost(s, id, ref, picks);
    if (!p || p.down || cost < 0 || p.xp < cost || !nearTable(s, p)) return false;
    const hit = gearAt(s, id, ref);
    p.xp -= cost;
    for (const src of new Set(picks.map((q) => q[0]).filter((q) => q !== ref))) spot(s, id, src).set(null);
    setGear(p, hit.q, hit.c, picks.map((q) => q[1]));
    if (hit.q.worn) p.hp = Math.min(p.hp, stats(p).hp);
    p.did.ench = 1;
    s.events.push({ type: "enchant", k: hit.c.k, x: p.x, y: p.y, moved: true });
    return true;
  }

  // 手に持って使う物。戻り値は使えたか
  function use(s, id, ref) {
    const p = s.players[id], c = at(s, id, ref);
    if (!c || p.down || !/^s\d/.test(ref) || !Object.hasOwn(USE, c.k)) return false;
    if (c.k === "potion") { const max = stats(p).hp; if (p.hp >= max) return false; p.hp = Math.min(max, p.hp + TUNE.potion); }
    else if (CALLS[c.k]) { if (callProblem(s, id, c.k)) return false; callBoss(s, id, CALLS[c.k]); }
    else { if (p.wave) return false; startWave(s, p); }
    take(p, c.k, 1, Number(ref.slice(1)));
    s.events.push({ type: "use", k: c.k, x: p.x, y: p.y });
    return true;
  }
  function startWave(s, p) { p.gauge = 0; p.wave = TUNE.waveFrames; p.waves++; s.events.push({ type: "wave" }); }

  function setWorn(p, slot, c) {
    p.ench = p.ench || {};
    if (c) p.gear[slot] = c.k; else delete p.gear[slot];
    if (c && c.e && c.e.length) p.ench[slot] = [...c.e]; else delete p.ench[slot];
  }
  function wearGear(s, p, c, slot) {
    if (typeof c === "string") c = { k: c, n: 1 };
    const key = c.k, before = stats(p).hp;
    setWorn(p, slot || GEAR[key].slot, c);
    p.hp = Math.max(1, Math.min(stats(p).hp, p.hp + Math.max(0, stats(p).hp - before)));
    s.events.push({ type: "equip", key });
  }
  // 枠に入っている装備を身につける（着ていた物は同じ枠に戻る）
  function equip(s, id, ref) {
    const c = at(s, id, ref), p = s.players[id];
    if (!c || !Object.hasOwn(GEAR, c.k)) return false;
    return !!move(s, id, ref, "w-" + (GEAR[c.k].slot === "acc" ? ACC.find((q) => !p.gear[q]) || ACC[0] : GEAR[c.k].slot), 1);   // アクセサリーは空いている枠へ。いっぱいなら1つ目と入れ替え
  }

  // ---- 落ちているアイテム ----
  function drop(s, k, n, x, y, vx, vy, e) {
    if (!(n > 0)) return;
    s.drops.push(withE({ id: s.nextId++, k, n, x: x - 4, y: y - 4, w: 8, h: 8, vx: vx || 0, vy: vy || 0, t: 0, ground: false }, e));
    if (s.drops.length > TUNE.drop.max) s.drops.shift();
  }
  const dropAtTile = (s, k, n, x, y, e) => drop(s, k, n, (x + 0.5) * TILE, (y + 0.5) * TILE, (rng(s) - 0.5) * 1.2, -1.5, e);

  function stepDrops(s) {
    const D = TUNE.drop, people = Object.entries(s.players).filter(([, p]) => !p.down);
    for (const d of s.drops) {
      d.t++;
      let near = null, best = 1e9;
      if (d.t > D.wait) for (const e of people) {
        const r = Math.hypot(e[1].x + 6 - d.x - 4, e[1].y + 7 - d.y - 4);
        const pull = stats(e[1]).magnet;
        if (d.from === e[0]) { if (r > pull + 8) d.from = ""; continue; }   // 自分で捨てた物は、いちど離れるまで拾わない
        if (r >= best || r >= pull) continue;
        if (!room(e[1], d.k)) { if (s.time % 120 === 0) s.events.push({ type: "full", who: e[0] }); continue; }
        best = r; near = e;
      }
      if (near) {   // 近づいた人へ飛んでいく。このときは壁に引っかからない
        const [id, p] = near;
        if (best < 10) { const from = s.events.length, left = gain(s, p, d.k, d.n, d.e); tag(s, from, id); if (left < d.n) s.events.push({ type: "pick", who: id, k: d.k, n: d.n - left }); d.n = left; continue; }
        d.vx = (p.x + 6 - d.x - 4) / best * D.speed; d.vy = (p.y + 7 - d.y - 4) / best * D.speed;
        d.x += d.vx; d.y += d.vy;
      } else if (hitsSolid(s, d.x, d.y, d.w, d.h)) d.y -= 2;   // 土をかぶせられたら上に出てくる
      else {
        d.vx = Math.abs(d.vx) < 0.05 ? 0 : Math.max(-3, Math.min(3, d.vx * (d.ground ? 0.7 : 0.97)));
        d.vy = Math.min(5, d.vy + 0.25);
        moveBody(s, d, false);
      }
      if (d.t > D.life) d.n = 0;
    }
    if (s.time % 60 === 0) {   // 近くの同じ物はひとまとめに
      for (let i = 0; i < s.drops.length; i++) for (let j = i + 1; j < s.drops.length; j++) {
        const a = s.drops[i], b = s.drops[j];
        if (a.n && b.n && a.k === b.k && !a.e && !b.e && a.ground && b.ground && Math.abs(a.x - b.x) < 14 && Math.abs(a.y - b.y) < 6) { a.n += b.n; a.t = Math.min(a.t, b.t); b.n = 0; }
      }
    }
    s.drops = s.drops.filter((d) => d.n > 0);
  }

  // ---- 作る ----
  function nearTile(s, p, tile, reach) {
    const px = tileX(p), py = tileY(p), r = Math.ceil(reach / TILE);
    for (let y = py - r; y <= py + r; y++) for (let x = px - r; x <= px + r; x++) {
      if (get(s.tiles, x, y) === tile && Math.hypot((x + 0.5) * TILE - p.x - 6, (y + 0.5) * TILE - p.y - 7) <= reach) return true;
    }
    return false;
  }
  const nearBench = (s, p) => nearTile(s, p, T.BENCH, TUNE.bench);
  // いちばん近い、使える作業台の場所
  function benchAt(s, p) {
    if (!p) return null;
    const px = tileX(p), py = tileY(p), r = Math.ceil(TUNE.bench / TILE);
    let best = null, bd = Infinity;
    for (let y = py - r; y <= py + r; y++) for (let x = px - r; x <= px + r; x++) {
      if (get(s.tiles, x, y) !== T.BENCH) continue;
      const d = Math.hypot((x + 0.5) * TILE - p.x - 6, (y + 0.5) * TILE - p.y - 7);
      if (d <= TUNE.bench && d < bd) { bd = d; best = { x, y }; }
    }
    return best;
  }
  // 作業台のまわりのチェストにある物（作るのに使える）。count は種類ごとの数、gear は装備の一覧、chests は近い順のチェストの番号
  // みんなで遊ぶときの画面側はチェストの中身を知らないので、サーバーが数えた値（s.remoteStock）を使う
  function benchStock(s, id) {
    if (s.remoteStock !== undefined) return s.remoteStock;
    const b = benchAt(s, s.players[id]);
    if (!b) return null;
    const out = { x: b.x, y: b.y, count: {}, gear: [], chests: [] };
    const far = (i) => Math.hypot(i % W - b.x, Math.floor(i / W) - b.y);
    const list = Object.keys(s.chests).map(Number).filter((i) => (s.tiles[i] === T.CHEST || s.tiles[i] === T.ICHEST) && far(i) <= TUNE.benchChests).sort((a, c) => far(a) - far(c));
    for (const i of list) {
      out.chests.push(i);
      s.chests[i].forEach((c, j) => { if (!c) return; out.count[c.k] = (out.count[c.k] || 0) + c.n; if (isGear(c.k)) out.gear.push({ ref: `b${i}-${j}`, k: c.k, e: c.e || [] }); });
    }
    return out;
  }
  const recipe = (key) => (Object.hasOwn(MAKE, key) ? MAKE[key] : Object.hasOwn(GEAR, key) && GEAR[key].cost ? GEAR[key] : null);
  // 合成の作り方は、材料の装備をどれも一度は手にしていると分かる
  const known = (p, key) => { const r = recipe(key); return !r ? true : r.late ? p.unlocked : r.fuse ? Object.keys(r.cost).filter(isGear).every((k) => p.found[k] || p.did["make:" + k] || have(p, k)) : !r.main || !!p.found[r.main]; };
  // 素材がそろっているか（作業台の近くかどうかは別）
  // stock は作業台のまわりのチェストの中身（benchStock）。作業台の近くでだけ渡す
  const canCraft = (p, key, stock) => { const r = recipe(key); return !!r && known(p, key) && canPay(p, r.cost, stock); };
  function craft(s, id, key) {
    const p = s.players[id], r = recipe(key), stock = p && nearBench(s, p) ? benchStock(s, id) : null;
    if (!p || !r || p.down || !canCraft(p, key, stock) || (!r.hand && !nearBench(s, p))) return false;
    const boxes = stock ? stock.chests : [], keep = JSON.stringify([p.slots, p.gear, p.ench || {}, p.hp, boxes.map((i) => s.chests[i])]);
    pay(p, r.cost, stock, s);
    if (give(p, key, r.n || 1)) { let back; [p.slots, p.gear, p.ench, p.hp, back] = JSON.parse(keep); boxes.forEach((i, n) => s.chests[i].splice(0, s.chests[i].length, ...back[n])); s.events.push({ type: "full", who: id }); return false; }   // 入る場所がなければ、作らなかったことにする
    p.did["make:" + key] = 1;
    const g = Object.hasOwn(GEAR, key) && GEAR[key];
    const cur = g && g.slot !== "acc" && GEAR[p.gear[g.slot]];
    if (g && (g.slot === "acc" ? ACC.some((q) => !p.gear[q]) : g.tier > cur.tier || (g.fuse && g.tier >= cur.tier))) equip(s, id, "s" + p.slots.findIndex((c) => c && c.k === key && !c.e));   // 上の段階・合成した物なら、そのまま身につける
    s.events.push({ type: "craft", key, x: p.x, y: p.y });
    return true;
  }

  const overlap = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  const hitsSolid = (s, x, y, w, h, mob) => {   // mob: 敵はドアも通れない
    const wall = mob ? isSolid : blocksPeople;
    for (let ty = Math.floor(y / TILE); ty <= Math.floor((y + h - 0.01) / TILE); ty++)
      for (let tx = Math.floor(x / TILE); tx <= Math.floor((x + w - 0.01) / TILE); tx++)
        if (wall(get(s.tiles, tx, ty))) return true;
    return false;
  };
  // 上にだけ乗れる床：足場と、はしごのいちばん上
  const isStep = (s, x, y) => { const t = get(s.tiles, x, y); return isPlat(t) || (t === T.LADDER && get(s.tiles, x, y - 1) !== T.LADDER); };

  // 体を動かす。戻り値は横の壁に当たったか
  function moveBody(s, b, passPlat) {
    const mob = !!b.kind;
    let wall = false;
    if (b.vx) {
      const nx = b.x + b.vx;
      if (hitsSolid(s, nx, b.y, b.w, b.h, mob)) {
        wall = true;
        b.x = b.vx > 0 ? Math.floor((nx + b.w) / TILE) * TILE - b.w : (Math.floor(nx / TILE) + 1) * TILE;
      } else b.x = nx;
    }
    const ny = b.y + b.vy, feet = b.y + b.h;
    b.ground = false;
    if (hitsSolid(s, b.x, ny, b.w, b.h, mob)) {
      if (b.vy > 0) { b.y = Math.floor((ny + b.h) / TILE) * TILE - b.h; b.ground = true; }
      else b.y = (Math.floor(ny / TILE) + 1) * TILE;
      b.vy = 0;
    } else {
      b.y = ny;
      if (b.vy >= 0 && !passPlat) {
        const row = Math.floor((ny + b.h) / TILE), top = row * TILE;
        if (feet <= top + 0.01 && ny + b.h >= top) {
          for (let tx = Math.floor(b.x / TILE); tx <= Math.floor((b.x + b.w - 0.01) / TILE); tx++) {
            if (isStep(s, tx, row)) { b.y = top - b.h; b.vy = 0; b.ground = true; break; }
          }
        }
      }
    }
    return wall;
  }

  const inReach = (p, x, y) => Math.hypot((x + 0.5) * TILE - (p.x + p.w / 2), (y + 0.5) * TILE - (p.y + p.h / 2)) <= TUNE.reach;
  // 装備は、身につけている物も材料にできる（はずした所は、いちばん下の装備に戻る）
  const BASE = { weapon: "w0", pick: "p0", armor: "a0", boots: "b0", charm: "m0" };
  const have = (p, k) => count(p, k) + (isGear(k) ? WORN.filter((q) => p.gear[q] === k).length : 0);
  const canPay = (p, cost, stock) => Object.keys(cost).every((k) => have(p, k) + ((stock && stock.count[k]) || 0) >= cost[k]);
  // 材料にする装備の順番：エンチャントのない物（持ち物 → 身につけている物）を先に、付いている物は最後。合成で、当たりのエンチャント付きが消えないように
  // 戻り値は [{ ref: "s12" か "w-weapon", k, e }]（画面で「なくなる装備」を見せるのにも使う）
  function gearUses(p, cost, stock) {
    const out = [];
    for (const k in cost) {
      if (!isGear(k)) continue;
      const all = [...p.slots.map((c, i) => c && c.k === k && { ref: "s" + i, k, e: c.e || [] }), ...WORN.map((q) => p.gear[q] === k && { ref: "w-" + q, k, e: (p.ench && p.ench[q]) || [] }), ...((stock && stock.gear) || []).filter((g) => g.k === k)].filter(Boolean);   // 作業台のまわりのチェストの装備は、持ち物・身につけている物のあと
      out.push(...all.sort((a, b) => (a.e.length ? 1 : 0) - (b.e.length ? 1 : 0)).slice(0, cost[k]));
    }
    return out;
  }
  // 払う：持ち物（と身につけている物）から先に使い、足りない分を作業台のまわりのチェストから近い順に使う
  const pay = (p, cost, stock, s) => {
    const uses = gearUses(p, cost, stock);
    for (const u of uses) {
      if (u.ref[0] === "s") p.slots[Number(u.ref.slice(1))] = null;
      else if (u.ref[0] === "b") { const [i, j] = u.ref.slice(1).split("-").map(Number); s.chests[i][j] = null; }
      else { const q = u.ref.slice(2); setWorn(p, q, isAcc(q) ? null : { k: BASE[q], n: 1 }); }
    }
    for (const k in cost) {
      if (isGear(k)) continue;
      let left = take(p, k, cost[k]);
      for (const i of (stock && s && stock.chests) || []) for (const [j, c] of s.chests[i].entries()) { if (left <= 0 || !c || c.k !== k) continue; const m = Math.min(left, c.n); c.n -= m; left -= m; if (!c.n) s.chests[i][j] = null; }
    }
    p.hp = Math.max(1, Math.min(p.hp, stats(p).hp));
  };

  // 地形を変えたら、範囲に入っている放置部屋を見立て直し、湧き方が変わったら知らせる
  function setTile(s, x, y, t) {
    s.tiles[idx(x, y)] = t;
    if (s.dirty) s.dirty.push(idx(x, y));   // サーバーが「変わったマス」だけを配るための控え
    for (const id in s.lairs) {
      const l = s.lairs[id];
      if (!inRange(l, x, y, 1)) continue;
      const before = l.view.perMin;
      viewLair(s, l);
      if (before !== l.view.perMin) s.events.push({ type: "lair", owner: id, from: before, to: l.view.perMin, x, y });
    }
  }

  // 届いた地形の変化をそのまま写す（画面側で使う）。list は [マスの番号, 種類] のならび
  function patch(s, list) {
    for (const [i, t] of list) s.tiles[i] = t;
    for (const l of Object.values(s.lairs)) if (list.some(([i]) => inRange(l, i % W, Math.floor(i / W), 1))) viewLair(s, l);
  }

  // ダンジョンの中に置ける物。どちらも人も敵も通り抜けられるので、壁をよけて入る・入口をふさぐことはできない
  const IN_DUNGEON = new Set(["plat", "ladder"]);
  const inDungeonRoom = (s, x, y) => (s.dungeons || []).some((d) => x >= d.x && x < d.x + d.w && y >= d.y && y < d.y + d.h);
  function canPlace(s, id, x, y, item) {
    const p = s.players[id], def = ITEMS[item];
    if (!p || !def || p.down || !Number.isInteger(x) || !Number.isInteger(y) || !inside(x, y)) return "だめ";
    const now = get(s.tiles, x, y);
    if (!(now === T.AIR || (now === T.DBACK && IN_DUNGEON.has(item))) && !(isWall(now) && !isWall(def.tile))) return "ふさがってる";   // かべの上には、家具などを重ねて置ける。ダンジョンの中は、足場とはしごだけ
    if (!inReach(p, x, y)) return "遠い";
    if (!count(p, item)) return "持っていない";
    if (def.floor) { const b = get(s.tiles, x, y + 1); if (!isSolid(b) && !isPlat(b)) return "床の上に置こう"; }
    if (item === "core" && s.lairs[id]) return "もう置いてある";
    if (item === "core" && y < WD.SKY) return "空には置けない";
    if (isSolid(def.tile)) {
      const box = { x: x * TILE, y: y * TILE, w: TILE, h: TILE };
      if (Object.values(s.players).some((q) => overlap(q, box)) || s.mobs.some((m) => overlap(m, box))) return "だれかいる";
    }
    return "";
  }
  function place(s, id, x, y, item, slot) {   // slot は先に減らす枠（手に持っている枠）
    if (canPlace(s, id, x, y, item)) return false;
    const under = get(s.tiles, x, y);
    take(s.players[id], item, 1, slot);
    if (isWall(under)) dropAtTile(s, itemOfTile(under), 1, x, y);
    s.players[id].did["place:" + item] = 1;
    setTile(s, x, y, ITEMS[item].tile);
    if (item === "core") { s.lairs[id] = newLair(id, x, y); s.lairs[id].born = s.time; viewLair(s, s.lairs[id]); }
    if (TUNE.box[item]) s.chests[idx(x, y)] = new Array(TUNE.box[item]).fill(null);
    if (item === "cot") s.players[id].bed = { x, y };
    if (item === "bomb") s.bombs.push({ x, y, at: s.time + TUNE.bomb.wait, by: id });
    s.events.push({ type: "place", x, y, item });
    return true;
  }

  // ひかり石をはじめて必要な数そろえたら、湧き石まわりの道具を解放する
  function checkUnlock(s, p) {
    if (p.unlocked || count(p, "hikari") < UNLOCK.hikari) return;
    p.unlocked = true;
    s.events.push({ type: "unlock" });
  }

  function digStep(s, id, target) {
    const p = s.players[id];
    if (!target || !Number.isInteger(target.x) || !Number.isInteger(target.y) || !inReach(p, target.x, target.y)) { p.dig = null; return; }
    const t = get(s.tiles, target.x, target.y), base = TUNE.digFrames[t] || (itemOfTile(t) && TUNE.placed), box = s.chests[idx(target.x, target.y)];
    const owner = t === T.CORE ? Object.values(s.lairs).find((l) => l.x === target.x && l.y === target.y) : null;
    if (!base || (owner && owner.owner !== id)) { p.dig = null; return; }   // 人の湧き石は壊せない
    if (box && box.some(Boolean)) { p.dig = null; if (s.time % 30 === 0) s.events.push({ type: "notEmpty", x: target.x, y: target.y }); return; }
    const hard = t === T.SOIL || t === T.ROCK ? LAYERS[layerAt(target.y)].hard : 1, need = Math.max(4, Math.round(base * hard / stats(p).dig));
    if ((TUNE.pickNeed[t] || 0) > GEAR[p.gear.pick].tier) { p.dig = null; if (s.time % 30 === 0) s.events.push({ type: "tooHard", x: target.x, y: target.y, tile: t }); return; }
    if (!p.dig || p.dig.x !== target.x || p.dig.y !== target.y) p.dig = { x: target.x, y: target.y, n: 0, need };
    if (++p.dig.n % 8 === 1) s.events.push({ type: "chip", x: target.x, y: target.y, tile: t });
    if (p.dig.n < need) return;
    p.dig = null;
    if (t === T.SOIL) dropAtTile(s, "soil", 1, target.x, target.y);
    else if (t === T.ROCK) dropAtTile(s, "stone", 1, target.x, target.y);
    else if (t === T.TRUNK) { fell(s, p, target.x, target.y); s.events.push({ type: "dug", x: target.x, y: target.y, tile: t }); return; }
    else if (t === T.LEAF) { /* 葉は何も落とさない */ }
    else if (ORES[t]) { dropAtTile(s, ORES[t], TUNE.oreYield + stats(p).luck, target.x, target.y); s.regrow.push({ x: target.x, y: target.y, t, at: s.time + TUNE.regrow }); }
    else dropAtTile(s, itemOfTile(t), 1, target.x, target.y);
    if (owner) {   // しまうときは、箱の中身も強化の素材も落とす
      for (const c of owner.chest) if (c) dropAtTile(s, c.k, c.n, target.x, target.y, c.e);
      for (let lv = owner.level; lv > 1; lv--) for (const k in CORE_UP[lv]) dropAtTile(s, k, CORE_UP[lv][k], target.x, target.y);
      for (const m of s.mobs) if (m.lair === id) m.lair = null;
      delete s.lairs[id];
    }
    if (box) delete s.chests[idx(target.x, target.y)];
    setTile(s, target.x, target.y, inDungeonRoom(s, target.x, target.y) ? T.DBACK : T.AIR);   // ダンジョンの中に置いた物を壊すと、もとの背景に戻る
    s.events.push({ type: "dug", x: target.x, y: target.y, tile: t });
  }

  // 木をたおす：どこを切っても1本まるごと。15分でまた生える
  function fell(s, p, x, y) {
    let top = y, base = y;
    while (get(s.tiles, x, top - 1) === T.TRUNK) top--;
    while (get(s.tiles, x, base + 1) === T.TRUNK) base++;
    const tree = { x, y: base, h: base - top + 1 };
    for (const [a, b, t] of WD.treeTiles(tree)) if (get(s.tiles, a, b) === t) setTile(s, a, b, T.AIR);
    dropAtTile(s, "wood", tree.h * (TUNE.woodYield + stats(p).luck), x, y);
    s.regrow.push({ ...tree, tree: true, at: s.time + TUNE.regrow });
  }

  // ばくだん：自然の土・岩・鉱石だけを掘る。建物・チェスト・人の放置部屋は壊さない
  function stepBombs(s) {
    const B = TUNE.bomb, now = s.bombs.filter((b) => b.at <= s.time);
    if (!now.length) return;
    s.bombs = s.bombs.filter((b) => b.at > s.time);
    for (const b of now) {
      if (get(s.tiles, b.x, b.y) !== T.BOMB) continue;   // 爆発する前に片づけた
      const p = s.players[b.by], from = s.events.length, tier = p ? GEAR[p.gear.pick].tier : 0, got = {};
      setTile(s, b.x, b.y, T.AIR);
      for (let y = b.y - 3; y <= b.y + 3; y++) for (let x = b.x - 3; x <= b.x + 3; x++) {
        const t = get(s.tiles, x, y), k = t === T.SOIL ? "soil" : t === T.ROCK ? "stone" : ORES[t];
        if (!k || Math.hypot(x - b.x, y - b.y) > B.dig || (TUNE.pickNeed[t] || 0) > tier || Object.values(s.lairs).some((l) => l.owner !== b.by && inRange(l, x, y, 1))) continue;
        got[k] = (got[k] || 0) + (ORES[t] ? TUNE.oreYield + (p ? stats(p).luck : 0) : 1);
        if (ORES[t]) s.regrow.push({ x, y, t, at: s.time + TUNE.regrow });
        setTile(s, x, y, T.AIR);
      }
      for (const k in got) dropAtTile(s, k, got[k], b.x, b.y);
      s.events.push({ type: "boom", x: b.x, y: b.y });
      for (const m of s.mobs) {
        if (m.grow || m.hp <= 0 || Math.hypot(m.x + m.w / 2 - (b.x + 0.5) * TILE, m.y + m.h / 2 - (b.y + 0.5) * TILE) > B.hit * TILE) continue;
        strike(s, p, b.by, m, B.dmg);
      }
      tag(s, from, b.by);
    }
  }

  function upgradeCore(s, id) {
    const p = s.players[id], l = s.lairs[id], cost = l && CORE_UP[l.level + 1];
    if (!p || !cost || !canPay(p, cost)) return false;
    pay(p, cost);
    l.level++;
    while (l.chest.length < TUNE.chest[l.level]) l.chest.push(null);
    viewLair(s, l);
    s.events.push({ type: "coreUp", level: l.level });
    return true;
  }

  function kill(s, p, m) {
    const def = MOBS[m.kind], waving = p.wave > 0, n = Math.round((waving ? 2 : 1) * m.lv * stats(p).loot);   // 深い層の敵ほど素材を多く落とす
    drop(s, def.drop, n, m.x + m.w / 2, m.y + m.h / 2, (rng(s) - 0.5) * 2, -2.5);
    p.kills++;
    const xp = Math.max(1, Math.round(m.lv * stats(p).xp)); p.xp = (p.xp || 0) + xp;
    s.events.push({ type: "kill", kind: m.kind, x: m.x + m.w / 2, y: m.y + m.h / 2, drop: def.drop, n, xp });
    if (!waving && ++p.gauge >= stats(p).waveKills) startWave(s, p);
  }
  // トゲ玉が倒した分は、湧き石にためておく
  function trapKill(s, m) {
    const l = s.lairs[m.lair], def = MOBS[m.kind];
    s.events.push({ type: "trapKill", kind: m.kind, x: m.x + m.w / 2, y: m.y + m.h / 2 });
    if (!l) return;
    put(l.chest, def.drop, m.lv, null, chestMax(def.drop));   // 箱がいっぱいなら、あふれた分は消える
    l.log.push({ t: s.time, k: def.drop, n: m.lv });
    const o = s.players[l.owner] || s.away[l.owner];   // 経験値は、留守でも持ち主に自動で入る
    if (o) o.xp = (o.xp || 0) + Math.max(1, Math.round(m.lv * stats(o).xp));
  }

  const depth = (s, p) => Math.max(0, tileY(p) - s.home.y);
  const nearHome = (s, p) => Math.hypot(tileX(p) - s.home.x, tileY(p) - s.home.y) < 10;
  // 帰る場所：ベッド → 地上の出発点 → 自分の湧き石。いまいる所の「次」へ、いなければ最初の場所へ
  const homeOf = (s, p) => (p.bed && get(s.tiles, p.bed.x, p.bed.y) === T.COT ? p.bed : s.home);
  function warpTo(s, id) {
    const p = s.players[id], first = homeOf(s, p), list = first === s.home ? [s.home] : [first, s.home];
    if (s.lairs[id]) list.push(s.lairs[id]);
    const i = list.findLastIndex((q) => Math.hypot(tileX(p) - q.x, tileY(p) - q.y) < (q === s.lairs[id] ? 0 : 10));
    return list[i + 1] || list[0];
  }

  // 瞬間移動。tp を数えておき、つないでいる人の画面に「位置を置きなおす」合図として使う
  function teleport(p, x, y) { Object.assign(p, { x, y, vx: 0, vy: 0, tp: (p.tp || 0) + 1 }); }

  // 歩く・跳ぶ・落ちる だけを進める。みんなで遊ぶときは、操作に遅れが出ないよう各自のPCがこれを計算する
  function walk(s, id, input) {
    const p = s.players[id], st = stats(p), want = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    p.vx += (want * st.run - p.vx) * 0.35;
    if (Math.abs(p.vx) < 0.05) p.vx = 0;
    if (want) p.dir = want;
    // 早押し・踏みはずしの猶予（どちらも6フレーム）
    p.buffer = input.jumpPressed ? 6 : Math.max(0, p.buffer - 1);
    p.coyote = p.ground ? 6 : Math.max(0, p.coyote - 1);
    const hang = (!p.ground || input.jump) && [p.y + 2, p.y + p.h - 1].some((y) => get(s.tiles, tileX(p), Math.floor(y / TILE)) === T.LADDER);
    if (p.buffer && p.coyote && !input.down) { p.vy = -st.jump; p.buffer = 0; p.coyote = 0; s.events.push({ type: "jump" }); }
    else if (input.jumpPressed && !hang && !p.coyote && !input.down && p.airJumps < st.airJumps) {   // 空中ジャンプ（くつの力）
      p.airJumps++; p.vy = -st.jump * 0.92; p.buffer = 0; s.events.push({ type: "jump", air: true, x: p.x, y: p.y });
    }
    if (p.ground) p.airJumps = 0;
    if (!input.jump && p.vy < -2.5) p.vy = -2.5;
    if (input.down && p.ground) p.drop = 8; else if (p.drop) p.drop--;
    // のぼりおり中は、はしごの真ん中へ寄せる（少しずれて立つと、となりの床に引っかかるため）
    if (!want && (hang ? input.down || input.jump : input.down && p.ground && get(s.tiles, tileX(p), Math.floor((p.y + p.h + 1) / TILE)) === T.LADDER)) { p.vx = 0; p.x += Math.max(-1.5, Math.min(1.5, tileX(p) * TILE + 2 - p.x)); }
    if (hang && p.vy >= -TUNE.climb) { p.vy = input.down ? TUNE.climb : input.jump ? -TUNE.climb : 0; p.airJumps = 0; }   // はしご：のぼる・おりる・つかまる
    else p.vy = Math.min(TUNE.maxFall, p.vy + TUNE.gravity);
    moveBody(s, p, p.drop > 0 || (hang && !!input.down));
  }

  // アクセサリーの自動攻撃。武器とは別の間隔で、近い敵から当てる。壁の向こうの敵はねらわない（ボスは壁を抜けるので別）
  function sees(s, x0, y0, x1, y1) {
    const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 8);
    for (let i = 1; i < n; i++) if (isSolid(get(s.tiles, Math.floor((x0 + (x1 - x0) * i / n) / TILE), Math.floor((y0 + (y1 - y0) * i / n) / TILE)))) return false;
    return true;
  }
  function stepAutos(s, id, p, st) {
    const cx = p.x + p.w / 2, cy = p.y + p.h / 2, wait = p.autoCool || (p.autoCool = {});
    for (const k of st.autos) {
      if (wait[k] > 0) { wait[k]--; continue; }
      const A = GEAR[k].auto, mid = (m) => [m.x + m.w / 2, m.y + m.h / 2], far = (m) => Math.max(0, Math.hypot(mid(m)[0] - cx, mid(m)[1] - cy) - (MOBS[m.kind].boss ? m.w / 2 : 0));
      const list = s.mobs.filter((m) => !m.grow && m.hp > 0 && !m.safe && far(m) < A.range && (MOBS[m.kind].boss || sees(s, cx, cy, ...mid(m)))).sort((a, b) => far(a) - far(b)).slice(0, A.n);
      if (!list.length) { wait[k] = 6; continue; }   // 敵がいない間は、たまにだけ探す
      wait[k] = A.every;
      s.events.push({ type: "zap", k, x: cx, y: cy, to: list.map((m) => mid(m).map(Math.round)) });
      for (const m of list) strike(s, p, id, m, Math.max(1, Math.round(st.atk * A.power * (0.85 + rng(s) * 0.3))));
      s.mobs = s.mobs.filter((m) => m.hp > 0);
    }
  }

  function stepPlayer(s, id, input) {
    const p = s.players[id], st = stats(p);
    if (p.down > 0) {
      if (--p.down === 0) {   // 倒れても失うものはない。地上で起き上がる
        const to = homeOf(s, p); teleport(p, to.x * TILE + 2, to.y * TILE + 2);
        p.hp = st.hp; p.inv = 120;
        s.events.push({ type: "wake" });
      }
      return;
    }
    const want = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    if (!p.remote) walk(s, id, input);   // remote の人は自分のPCで動き、位置だけが届く

    digStep(s, id, input.dig);
    p.deepest = Math.max(p.deepest, depth(s, p));

    // 帰る：帰り道の羅針盤を付けて押し続けると地上へ。地上にいて自分の湧き石があれば、そこへ
    if (input.warp && st.warp && p.ground) {
      if (++p.warp >= TUNE.warp) {
        const to = warpTo(s, id);
        s.events.push({ type: "warp", x: p.x, y: p.y });
        teleport(p, to.x * TILE + 2, to.y * TILE + 2);
        Object.assign(p, { warp: 0, inv: Math.max(p.inv, 60), dig: null });
      }
    } else p.warp = 0;
    if (p.wave && --p.wave === 0) s.events.push({ type: "waveEnd" });

    // 攻撃は自動：とどく範囲に敵がいれば振る。近い順に targets 体まで当たる
    if (p.swing) p.swing--;
    if (p.cool > 0) p.cool--;
    else {
      const cx = p.x + p.w / 2, cy = p.y + p.h / 2;
      const near = s.mobs.filter((m) => !m.grow && Math.abs(m.x + m.w / 2 - cx) < st.range + m.w / 2 && Math.abs(m.y + m.h / 2 - cy) < st.tall + (MOBS[m.kind].boss ? m.h / 2 : 0))
        .sort((a, b) => (MOBS[b.kind].boss ? 1 : 0) - (MOBS[a.kind].boss ? 1 : 0) || Math.abs(a.x + a.w / 2 - cx) - Math.abs(b.x + b.w / 2 - cx)).slice(0, st.targets);   // ボスは、必ず当てる中に入れる
      // 体力のある弾（タモリくらぶのコントローラー）も、とどけば攻撃が当たる
      const pads = s.shots.filter((q) => q.hp > 0 && !q.wait && Math.abs(q.x - cx) < st.range + 6 && Math.abs(q.y - cy) < st.tall + 6).slice(0, Math.max(1, st.targets - near.length));
      if (near.length || pads.length) {
        p.cool = st.interval; p.swing = 10;
        if (!want) p.dir = (near.length ? near[0].x + near[0].w / 2 : pads[0].x) >= cx ? 1 : -1;
        s.events.push({ type: "swing", x: cx, y: cy, dir: p.dir, range: st.range, n: near.length + pads.length });
        for (const q of pads) {
          const dmg = Math.max(1, Math.round(st.atk * (0.85 + rng(s) * 0.3)));
          q.hp -= dmg; s.events.push({ type: "hit", x: q.x, y: q.y, dmg });
          if (q.hp <= 0) { q.life = 0; s.events.push({ type: "shotDown", k: q.k, x: q.x, y: q.y }); }
        }
        s.shots = s.shots.filter((q) => q.life > 0);
        for (const m of near) {
          const dmg = Math.max(1, Math.round(st.atk * (0.85 + rng(s) * 0.3)));
          if (!MOBS[m.kind].boss) { m.angry = 240; m.vx = Math.sign(m.x + m.w / 2 - cx || 1) * 1.6; if (aiOf(m) === "slime") m.vy = -1.2; }
          strike(s, p, id, m, dmg);
        }
        s.mobs = s.mobs.filter((m) => m.hp > 0);
      }
    }

    if (st.autos.length) stepAutos(s, id, p, st);

    if (p.inv) p.inv--;
    else {
      const m = s.mobs.find((q) => !q.grow && (MOBS[q.kind].boss ? !q.safe : !q.hurt) && overlap(p, q));
      if (m) {
        hurt(s, p, MOBS[m.kind].dmg || TUNE.touch[m.lv], p.x + p.w / 2 - m.x - m.w / 2);
      }
    }
    if (p.hp < st.hp && ++p.regen >= st.regen) { p.regen = 0; p.hp++; }
  }

  // 人が痛い目にあう。dir はとばされる向き
  function hurt(s, p, dmg, dir) {
    p.hp -= dmg; p.inv = TUNE.invincible; p.regen = 0;
    p.vy = -2.5; p.vx = Math.sign(dir || 1) * 3;
    s.events.push({ type: "ouch", x: p.x, y: p.y, vx: p.vx, vy: p.vy });
    if (p.hp <= 0) { p.down = TUNE.down; p.dig = null; s.events.push({ type: "down" }); }
  }
  // 敵にダメージ。ボスは、だれが戦ったかを覚えておく（核を全員に配るため）
  function strike(s, p, id, m, dmg) {
    const def = MOBS[m.kind];
    if (def.boss) { if (m.safe || m.hp <= 0) return; m.by[id] = 1; if (p) dmg = Math.round(dmg * stats(p).boss); }
    m.hp -= dmg; m.hurt = 10;
    s.events.push({ type: "hit", x: m.x + m.w / 2, y: m.y + (def.boss ? m.h * 0.3 : 0), dmg });
    if (m.hp > 0) return;
    if (def.endure && !m.endured) { m.hp = Math.round(m.maxHp * 0.12); m.endured = true; m.safe = 120; s.events.push({ type: "endure", x: m.x + m.w / 2, y: m.y }); return; }   // 1回だけ「こらえる」
    if (def.boss) bossDown(s, m); else if (p) kill(s, p, m);
  }

  // ---- ボス ----
  // 呼べない理由。呼べるなら ""
  function callProblem(s, id, k) {
    const p = s.players[id], def = BOSSES[CALLS[k]], x = tileX(p), y = tileY(p);
    if (def.layer !== undefined && layerAt(y) !== def.layer) return `「${LAYERS[def.layer].name}」で使おう`;
    if (def.biome >= 0 && (biomeAt(x, y) !== def.biome || y > s.ground[Math.max(0, Math.min(W - 1, x))] + 3)) return `「${BIOMES[def.biome].name}」の地上で使おう`;
    if (s.mobs.some((m) => MOBS[m.kind].boss && (m.kind === CALLS[k] || Math.hypot(m.x - p.x, m.y - p.y) < 60 * TILE))) return "もうボスが来ている";
    return "";
  }
  const alive = (s, m, far) => Object.entries(s.players).filter(([, p]) => !p.down && Math.hypot(p.x - m.x - m.w / 2, p.y - m.y - m.h / 2) < far * TILE);
  function callBoss(s, id, kind) {
    const p = s.players[id], def = BOSSES[kind], x = Math.max(TILE, Math.min((W - 1) * TILE - def.w, p.x + 6 - def.w / 2 + p.dir * 130)), m = { id: s.nextId++, kind, lv: Math.min(5, def.era), lair: null, x, y: p.y + p.h - def.h - 90, w: def.w, h: def.h, vx: 0, vy: 0, dir: -p.dir, grow: 90, hurt: 0, angry: 0, spike: 0, wait: 0, ground: false,
      act: "walk", move: "", t: 0, n: 0, tx: 0, ty: 0, safe: 0, away: 0, by: {}, seen: {}, lost: {}, hx: x };
    m.maxHp = m.hp = Math.round(def.hp * (1 + TUNE.boss.share * Math.max(0, alive(s, m, TUNE.boss.sight).length - 1)));
    s.mobs.push(m);
    s.events.push({ type: "bossCome", kind, x: p.x, y: p.y });
  }
  function bossDown(s, m) {
    const def = BOSSES[m.kind], ids = new Set([...Object.keys(m.by), ...alive(s, m, TUNE.boss.sight).map(([id]) => id)]), names = [];
    for (const id of ids) {
      const p = s.players[id];
      if (!p) continue;
      const from = s.events.length, left = gain(s, p, def.drop, TUNE.boss.core);
      if (left) drop(s, def.drop, left, p.x + 6, p.y);
      p.beat[m.kind] = (p.beat[m.kind] || 0) + 1;
      p.xp = (p.xp || 0) + Math.round(TUNE.xp.boss * def.era * stats(p).xp);
      s.events.push({ type: "prize", k: def.drop, n: TUNE.boss.core, kind: m.kind, x: p.x, y: p.y });
      tag(s, from, id);
      names.push(p.name || "");
    }
    s.shots = [];
    s.events.push({ type: "bossDown", kind: m.kind, x: m.x + m.w / 2, y: m.y + m.h / 2, names });
  }
  const shoot = (s, m, x, y, vx, vy, o) => { if (s.shots.length < 120) s.shots.push({ id: s.nextId++, k: BOSSES[m.kind].shot, x, y, vx, vy, g: 0, wait: 0, life: 200, dmg: Math.max(1, Math.round(BOSSES[m.kind].dmg * 0.7)), ...o }); };
  // 放り投げて、x1 の高さ y1 に落ちる弾（弾は地形を通り抜けるので、落ちる時間を先に計算しておく）
  const lob = (s, m, x0, y0, x1, y1, vy, o) => { const g = 0.2, t = Math.max(12, Math.round((-vy + Math.sqrt(vy * vy + 2 * g * Math.max(0, y1 - y0))) / g)); shoot(s, m, x0, y0, (x1 - x0) / t, vy, { g, life: t, ...o }); };
  const ring = (s, m, x, y, n, v, o) => { const a = rng(s) * 6.28; for (let i = 0; i < n; i++) shoot(s, m, x, y, Math.cos(a + i / n * 6.283) * v, Math.sin(a + i / n * 6.283) * v, o); };
  // ボスの足もと：まわりの地形は通り抜け、近くの床に立つ（せまい穴に引っかかって動けなくなるのを防ぐ）
  function floorAt(s, x, y) {
    const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE);
    for (let k = -4; k <= 9; k++) if (isSolid(get(s.tiles, tx, ty + k)) && !isSolid(get(s.tiles, tx, ty + k - 1))) return (ty + k) * TILE;
    return y;
  }
  function stepBoss(s, m) {
    const def = BOSSES[m.kind], rage = m.hp < m.maxHp / 2, cx = m.x + m.w / 2, cy = m.y + m.h / 2, list = alive(s, m, TUNE.boss.sight);
    if (m.hurt) m.hurt--;
    if (m.safe) m.safe--;
    // 1回でも倒れた人は、この戦いでは負け（戻ってきて手伝うことはできる）。負けていない人が残っていなければ、ボスは消える。呼び出しの道具は返さない
    const seen = m.seen || (m.seen = {}), lost = m.lost || (m.lost = {});
    for (const [id, p] of Object.entries(s.players)) if (p.down && Math.hypot(p.x - cx, p.y - cy) < TUNE.boss.sight * TILE) lost[id] = 1;
    const still = list.filter(([id]) => !lost[id]);
    for (const [id] of still) seen[id] = 1;
    if (still.length) m.away = 0;
    else {
      const wiped = Object.keys(lost).length > 0 && !Object.keys(seen).some((id) => s.players[id] && !lost[id]);
      if (wiped || ++m.away >= TUNE.boss.patience) {   // 全員負けたらすぐ。その場を離れただけの人がいれば、しばらく待つ
        m.hp = 0; s.shots = [];
        s.events.push({ type: "bossGone", kind: m.kind, x: cx, y: cy, wiped });
        return;
      }
    }
    if (!list.length) return;
    const p = list.map(([, q]) => q).sort((a, b) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy))[0], px = p.x + p.w / 2, py = p.y + p.h / 2;
    const stand = (x) => (def.fly ? py - 75 : floorAt(s, x, p.y + p.h) - m.h), ease = (y, v) => { m.y += Math.max(-v, Math.min(v, (y - m.y) * 0.15)); };
    if (m.grow) { m.grow--; ease(stand(cx), 6); return; }
    const next = (act) => { m.act = act; m.t = 0; };
    m.t++; m.vx = 0;
    if (m.act === "walk") {
      m.dir = px > cx ? 1 : -1;
      if (Math.abs(px - cx) > (def.fly ? 60 : 34)) m.vx = m.dir * def.speed * (rage ? 1.35 : 1);
      ease(stand(cx) + (def.fly ? Math.sin(s.time / 25) * 12 : 0), 5);
      if (m.t > (rage ? 45 : 75) * (def.quick || 1)) { m.move = def.moves[m.n++ % def.moves.length]; next("tell"); m.tx = px; m.ty = py; m.dir = px > cx ? 1 : -1; }
    } else if (m.act === "tell") {   // 予告。ねらいはここで決まるので、見てからよけられる
      if (!def.fly) ease(stand(cx), 5);
      if (m.t > (rage ? 34 : 48)) { next("do"); m.sx = m.x; m.sy = m.y; m.ey = def.fly ? m.ty - m.h * 0.6 : floorAt(s, m.tx, p.y + p.h) - m.h; }
    } else if (m.act === "do") {
      let end = 1;
      const R = rage, gy = floorAt(s, m.tx, m.ty);   // ねらった人の足もとの床
      const dash = (v) => { m.vx = m.dir * v; if (def.fly) m.y = m.sy + (m.ey - m.sy) * Math.sin(Math.min(1, m.t / end) * Math.PI); else ease(stand(m.x + m.w / 2), 7); };
      if (m.move === "leap") {   // 中本：どんぶりごと飛びかかり、着地の衝撃波
        end = 46; const k = m.t / end;
        m.vx = (m.tx - m.w / 2 - m.sx) / end; m.dir = m.vx > 0 ? 1 : -1; m.y = m.sy + (m.ey - m.sy) * k - Math.sin(k * Math.PI) * 100;
        if (m.t === end) {
          for (const d of R ? [1, -1, 0.55, -0.55] : [1, -1]) shoot(s, m, m.tx, m.ey + m.h - 6, d * 3.4, 0, { life: 70 });
          s.events.push({ type: "slam", x: m.tx, y: m.ey + m.h });
        }
      } else if (m.move === "splash") {   // 中本：スープをまき散らし、落ちた所にしばらく熱い水たまりが残る
        const n = R ? 5 : 3;
        for (let i = 0; i < n; i++) lob(s, m, cx, m.y + 8, m.tx + (i - (n - 1) / 2) * 52, gy - 5, -5.2, { pool: 110 });
      } else if (m.move === "noodle") {   // 中本：めんが床をはうように伸びる（跳んでよける）
        end = 44;
        if (m.t % 2 === 0) for (const d of R ? [1, -1] : [1]) shoot(s, m, cx + d * m.dir * (20 + m.t * 10), floorAt(s, cx + d * m.dir * (20 + m.t * 10), m.y + m.h) - 6, 0, 0, { life: 24, flat: 1 });
      } else if (m.move === "boil") {   // 中本：床のあちこちから、煮えた泡がふき上がる
        const n = R ? 9 : 6;
        for (const [, q] of list) shoot(s, m, q.x + 6, floorAt(s, q.x + 6, q.y + q.h) - 4, 0, -3.6, { wait: 50, life: 44, warn: "dot" });
        for (let i = 0; i < n; i++) { const x = m.tx + (rng(s) - 0.5) * 420; shoot(s, m, x, floorAt(s, x, gy) - 4, 0, -3.6, { wait: 56 + i * 5, life: 44, warn: "dot" }); }
      } else if (m.move === "fire") for (let i = 0; i < (R ? 4 : 3); i++) shoot(s, m, cx, cy - 10, (m.tx - cx + (i - 1) * 90) / 55, -2.2, { life: 42 + i * 14, boom: 9 });   // 花火師：打ち上げて、空で花開く
      else if (m.move === "spiral") {   // 花火師：ねずみ花火のように、くるくる回りながら火花をまく
        end = R ? 90 : 72;
        if (m.t % 4 === 0) { const arms = R ? 3 : 2; for (let k = 0; k < arms; k++) { const a = m.t * 0.2 + k * 6.283 / arms; shoot(s, m, cx, cy, Math.cos(a) * 2.4, Math.sin(a) * 2.4, { life: 110 }); } }
      } else if (m.move === "rocket") {   // 花火師：真上へ打ち上げ、ねらった所へ降ってきてはじける
        shoot(s, m, cx, m.y, 0, -7, { life: 26 });
        const at = list.map(([, q]) => q.x + 6); if (R) at.push(m.tx - 110, m.tx + 110);
        at.forEach((x, i) => shoot(s, m, x, m.ty - 170, 0, 0, { g: 0.25, wait: 55 + i * 8, life: 50, boom: 8 }));
      } else if (m.move === "fuse") {   // 花火師：床に爆竹を並べ、手前から順にはじける
        const n = R ? 10 : 7;
        for (let i = 0; i < n; i++) { const x = cx + m.dir * (40 + i * 36); shoot(s, m, x, floorAt(s, x, m.y + m.h) - 6, 0, -3, { wait: 30 + i * 8, life: 30, warn: "dot" }); }
      } else if (m.move === "combo") {   // タモリくらぶ：突っこんで、ふり返ってもう一度
        const leg = 40; end = leg * 2 + 8;
        if (m.t === leg + 4) m.dir = -m.dir;
        if (m.t < leg || m.t > leg + 8) dash(R ? 6.8 : 5.6); else m.vx = 0;
      } else if (m.move === "boomerang") {   // タモリくらぶ：体力のあるコントローラーを投げる。攻撃して撃ち落とすまで、追いかけてくる
        const C = TUNE.boss.chaser, n = R ? 3 : 2; end = n * 10;
        if (m.t % 10 === 1 && s.shots.filter((q) => q.home).length < (R ? C.max + 2 : C.max)) { const i = Math.floor(m.t / 10); shoot(s, m, cx, cy - 6, m.dir * 3.2, (i - (n - 1) / 2) * 1.2, { home: R ? C.speed * 1.2 : C.speed, hp: C.hp, maxHp: C.hp, life: 1e9 }); }
      } else if (m.move === "checker") {   // タモリくらぶ：1列おきにコントローラーが降る。すき間に入ればよけられる
        end = R ? 42 : 1;
        if (m.t === 1) m.par = rng(s) < 0.5 ? 0 : 1;
        if (m.t === 1 || m.t === 42) for (let i = -6; i <= 6; i++) if ((i + 6 + m.par + (m.t === 42 ? 1 : 0)) % 2 === 0) shoot(s, m, m.tx + i * 40, m.ty - 170, 0, 0, { g: 0.22, wait: 55, life: 130 });
      } else if (m.move === "blink") { s.events.push({ type: "blink", x: cx, y: cy }); m.x = Math.max(TILE, Math.min((W - 1) * TILE - m.w, px + (rng(s) < 0.5 ? -1 : 1) * 105 - m.w / 2)); m.y = stand(m.x + m.w / 2); m.dir = px > m.x ? 1 : -1; s.events.push({ type: "blink", x: m.x + m.w / 2, y: m.y + m.h / 2 }); }   // いこあん：消えて、となりに現れる
      else if (m.move === "chatter") {   // いこあん：早口のことばが、波打ちながら飛んでくる
        end = R ? 60 : 40;
        if (m.t % 5 === 0) { const d = Math.hypot(m.tx - cx, m.ty - cy) || 1; shoot(s, m, cx, cy - 6, (m.tx - cx) / d * 2.8, (m.ty - cy) / d * 2.8, { life: 160, amp: 18, freq: 0.16 }); }
      } else if (m.move === "wordwall") {   // いこあん：ことばの壁が押し寄せる。あいている高さを通りぬける
        end = R ? 56 : 1;
        if (m.t === 1 || m.t === 56) {
          const gap = rng(s) < 0.5 ? 0 : 3, foot = gy - 7;
          for (let i = 0; i < 9; i++) if (i < gap || i > gap + 2) shoot(s, m, cx + m.dir * 24, foot - i * 16, m.dir * 2.1, 0, { wait: 30, life: 230, warn: "dot" });
        }
      } else if (m.move === "bounce") {   // さるにき：3回はねて近づき、着地のたびに石が飛ぶ
        const hop = 28; end = hop * 3; const k = (m.t % hop || hop) / hop, i = Math.ceil(m.t / hop);
        const x0 = m.sx + (m.tx - m.w / 2 - m.sx) * (i - 1) / 3, x1 = m.sx + (m.tx - m.w / 2 - m.sx) * i / 3, ground = floorAt(s, x1 + m.w / 2, m.y + m.h) - m.h;
        m.vx = (x0 + (x1 - x0) * k) - m.x; m.dir = x1 > x0 ? 1 : -1; m.y = ground - Math.sin(k * Math.PI) * 60;
        if (m.t % hop === 0) { for (const d of [1, -1]) shoot(s, m, x1 + m.w / 2, ground + m.h - 6, d * 3, 0, { life: 40 }); s.events.push({ type: "slam", x: x1 + m.w / 2, y: ground + m.h }); }
      } else if (m.move === "boulder") {   // さるにき：大岩を床にころがす（跳んでよける）
        for (const d of R ? [1, -1] : [1]) shoot(s, m, cx + d * m.dir * 20, m.y + m.h - 13, d * m.dir * 3.4, 0, { life: 200, r: 12 });
      } else if (m.move === "barrage") {   // さるにき：バナナを高く投げ、落ちるとはじける
        const n = R ? 5 : 4;
        for (let i = 0; i < n; i++) lob(s, m, cx, m.y, m.tx + (i - (n - 1) / 2) * 70, gy - 6, -7.5, { boom: 3 });
      } else if (m.move === "call") { const from = reachable(s, tileX(p), tileY(p), 4, 14), own = Object.keys(BIOMES[biomeAt(tileX(p), tileY(p))].mobs); if (from.length && s.mobs.length < 60) for (let i = 0; i < 3; i++) addMob(s, own.length ? own[i % own.length] : "slime", lvAt(tileX(p), tileY(p)), from[Math.floor(rng(s) * from.length)], null); }   // さるにき：仲間を呼ぶ
      else if (m.move === "dive") {   // ドラパイシヘンジン：低く急降下しながら横切り、しずくを落とす
        end = 48; dash(R ? 6.6 : 5.4);
        if (m.t % 8 === 0) shoot(s, m, cx, m.y + m.h, 0, 2.6, { life: 60 });
      } else if (m.move === "laser") {   // ドラパイシヘンジン：横一列の光線（予告の線を見て、跳んでよける）
        end = R ? 32 : 1;
        if (m.t === 1 || m.t === 32) { const y = m.t === 1 ? m.ty : py; for (let x = -320; x <= 320; x += 14) shoot(s, m, cx + x, y, 0, 0, { wait: 40, life: 18, warn: "row" }); }
      } else if (m.move === "ring") ring(s, m, cx, cy, R ? 14 : 10, 2.3, { life: 140 });   // ドラパイシヘンジン：全方向に広がる波
      else if (m.move === "storm") {   // ドラパイシヘンジン：嵐。広く降り注いだあと、まわりに波
        const n = R ? 14 : 9;
        for (let i = 0; i < n; i++) shoot(s, m, m.tx + (i / (n - 1) - 0.5) * 600 + (rng(s) - 0.5) * 30, m.ty - 170, 0, 0, { g: 0.2, wait: 50 + (i % 3) * 14, life: 190 });
        ring(s, m, cx, cy, R ? 10 : 7, 1.8, { life: 150, wait: 70 });
      }
      if (m.t >= end) next("rest");
    } else {   // すき：止まって息をつく。ここが攻めどき
      ease(def.fly ? stand(cx) + 40 : stand(cx), def.fly ? 3 : 6);
      if (m.t > (m.move === "blink" ? 14 : (rage ? 45 : 65) * (def.quick || 1))) next("walk");
    }
    m.x = Math.max(TILE, m.hx - TUNE.boss.roam * TILE, Math.min((W - 1) * TILE - m.w, m.hx + TUNE.boss.roam * TILE, m.x + m.vx));   // 呼んだ場所のまわりで戦う（遠くへ流れていかない）
    m.y = Math.max(0, Math.min((H - 1) * TILE - m.h, m.y));
  }
  // ボスの弾。地形を通り抜ける。wait の間は予告だけで当たらない。boom があれば最後に花火のように広がり、pool があれば水たまりが残る。
  // ax は横の加速（もどってくる弾）、amp/freq は波打つ弾、r は当たりの大きさ
  function stepShots(s) {
    if (!s.shots.length) return;
    const people = Object.entries(s.players), more = [];
    for (const q of s.shots) {
      if (q.wait) { q.wait--; continue; }
      if (q.home) {   // 追いかける弾：いちばん近い人のほうへ曲がる。撃ち落とされるまで消えない
        const C = TUNE.boss.chaser, t = people.map(([, p]) => p).filter((p) => !p.down).sort((a, b) => Math.hypot(a.x - q.x, a.y - q.y) - Math.hypot(b.x - q.x, b.y - q.y))[0];
        if (t) { const dx = t.x + 6 - q.x, dy = t.y + 7 - q.y, d = Math.hypot(dx, dy) || 1; q.vx += dx / d * C.turn; q.vy += dy / d * C.turn; }
        const v = Math.hypot(q.vx, q.vy), top = q.cool ? q.home * 0.6 : q.home; if (v > top) { q.vx *= top / v; q.vy *= top / v; }
        if (q.cool) q.cool--;
      }
      q.vy += q.g; q.vx += q.ax || 0; q.x += q.vx; q.y += q.vy; q.life--;
      if (q.amp) {   // 進む向きと直角に、ゆらす
        const d = Math.hypot(q.vx, q.vy) || 1, a = (q.age = (q.age || 0) + 1) * q.freq, w = q.amp * (Math.sin(a) - Math.sin(a - q.freq));
        q.x += -q.vy / d * w; q.y += q.vx / d * w;
      }
      if (q.life <= 0 && (q.boom || q.pool)) { more.push(q); if (q.boom) s.events.push({ type: "burst", x: q.x, y: q.y }); }
      const r = q.r || 6, hit = !q.cool && people.find(([, p]) => !p.inv && !p.down && Math.abs(p.x + 6 - q.x) < 3 + r && Math.abs(p.y + 7 - q.y) < 4 + r);
      if (hit) { const from = s.events.length; hurt(s, hit[1], q.dmg, hit[1].x + 6 - q.x); tag(s, from, hit[0]); if (q.home) { q.cool = TUNE.boss.chaser.rest; q.vx = -q.vx * 1.5; q.vy = -q.vy * 1.5; } else if (!q.flat) q.life = 0; }   // 追いかける弾は、当たってもはね返って、また来る
    }
    s.shots = s.shots.filter((q) => q.life > 0);
    for (const q of more) {
      if (q.pool) { s.shots.push({ ...q, id: s.nextId++, pool: 0, flat: 1, vx: 0, vy: 0, g: 0, life: q.pool }); continue; }
      const a = rng(s) * 6.28; for (let i = 0; i < q.boom; i++) s.shots.push({ ...q, id: s.nextId++, boom: 0, life: 75, g: 0, vx: Math.cos(a + i / q.boom * 6.283) * 2.1, vy: Math.sin(a + i / q.boom * 6.283) * 2.1 });
    }
  }

  function addMob(s, kind, lv, c, lair) {
    const def = MOBS[kind], x = c.x * TILE + (TILE - def.w) / 2, y = (c.y + 1) * TILE - def.h, hp = Math.round((lair ? MOBS.slime.hp : def.hp) * Math.pow(1.7, lv - 1));   // 放置部屋の敵は、種類がちがっても同じ硬さ（種類で稼ぎの速さが変わらないように）
    s.mobs.push({ id: s.nextId++, kind, lv, lair, x, y, w: def.w, h: def.h, vx: 0, vy: 0, dir: rng(s) < 0.5 ? -1 : 1, hp, maxHp: hp, grow: TUNE.spawnGrow, hurt: 0, angry: 0, spike: 0, wait: Math.floor(rng(s) * 60), ground: false });
    s.events.push({ type: "spawn", x: x + def.w / 2, y: y + def.h / 2, kind });
  }

  // 自然湧き：人のまわりの、少し離れた床に湧く。深い層ほど強い
  function stepField(s, id) {
    const p = s.players[id], F = TUNE.field, px = tileX(p), py = tileY(p), waving = p.wave > 0;
    if (p.down) return;
    const boss = s.mobs.some((m) => MOBS[m.kind].boss && Math.hypot(m.x - p.x, m.y - p.y) < 45 * TILE), quiet = (boss || lairAt(s, px, py) ? F.quietInLair : 1) * (inDungeon(s.tiles, px, py) ? 1.6 : 1);   // ダンジョンの中は多め   // 放置部屋の中と、ボスとの戦いの間は、ふつうの敵は控えめ
    let near = 0;
    for (const m of s.mobs) if (!m.lair && !MOBS[m.kind].boss && Math.hypot(tileX(m) - px, tileY(m) - py) < F.lost) near++;
    if (near >= F.max * (waving ? TUNE.waveMax : 1)) return;
    p.fieldAcc = Math.min(2, p.fieldAcc + F.perMin / 3600 * quiet * (waving ? TUNE.waveRate : 1));
    if (p.fieldAcc < 1) return;
    const spots = reachable(s, px, py, waving ? 5 : F.near, F.far).filter((c) => !lairAt(s, c.x, c.y)
      && !Object.values(s.players).some((q) => Math.hypot(tileX(q) - c.x, tileY(q) - c.y) < (waving ? 4 : 7)));
    p.fieldAcc -= 1;
    if (!spots.length) return;   // 密室の中は安全
    const c = spots[Math.floor(rng(s) * spots.length)], own = BIOMES[biomeAt(c.x, c.y)].mobs, mix = Object.keys(own).length && rng(s) < TUNE.local ? own : LAYERS[layerAt(c.y)].mobs;
    let roll = rng(s), kind = "slime";
    for (const k in mix) { if (roll < mix[k]) { kind = k; break; } roll -= mix[k]; }
    addMob(s, kind, Math.min(5, lvAt(c.x, c.y) + (inDungeon(s.tiles, c.x, c.y) ? 1 : 0)), c, null);   // ダンジョンの敵は1つ強い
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
    const wet = v.moss.length > 0 && rng(s) < v.waterRatio, from = wet ? v.moss : v.stand, c = from[Math.floor(rng(s) * from.length)];
    addMob(s, wet ? "jelly" : lairKind(s, l, c), lvAt(l.x, l.y), c, l.owner);
  }
  // 放置部屋に湧く敵の種類（水ごけの上はしずくクラゲ）。部屋の作りと、湧き石を置いた場所で決まる
  //  ・岩や石のブロックの床の上 → いわころ（石）
  //  ・その土地の敵（砂漠・雪原・火の山・ナス畑）→ 土地の素材。危ない土地ほど敵も強い
  //  ・ふかい闇 → かげコウモリ（かげの羽）
  //  ・それ以外 → ねばスライム
  const ROCKY = new Set([T.ROCK, T.BRICK]);
  function lairKind(s, l, c) {
    const L = TUNE.lairMobs, r = rng(s);
    if (ROCKY.has(get(s.tiles, c.x, c.y + 1)) && r < L.rock) return "roller";
    const local = BIOMES[biomeAt(l.x, l.y)].mobs, kinds = Object.keys(local), deep = layerAt(l.y) === 2;
    const r2 = rng(s);
    if (kinds.length && r2 < L.local) { let q = rng(s); for (const k of kinds) { q -= local[k]; if (q <= 0) return k; } return kinds[0]; }
    if (deep && r2 < L.local + L.bat) return "bat";
    return "slime";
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

  const aiOf = (m) => MOBS[m.kind].ai || m.kind;
  function stepMob(s, m) {
    if (MOBS[m.kind].boss) return stepBoss(s, m);
    const ai = aiOf(m), hop = MOBS[m.kind].hop || 1;
    if (m.grow) { m.grow--; return; }
    if (m.hurt) m.hurt--;
    if (m.angry) m.angry--;
    stepSpike(s, m);
    let target = null, best = m.angry ? 400 : m.lair ? 110 : 230;   // 近くの人に気づく（野生のほうが目ざとい）。殴られると遠くからでも来る
    for (const p of Object.values(s.players)) {
      const d = Math.hypot(p.x - m.x, p.y - m.y);
      if (!p.down && d < best) { best = d; target = p; }
    }
    if (ai === "slime") {
      m.vy = Math.min(TUNE.maxFall, m.vy + TUNE.gravity);
      if (m.ground && !m.hurt) {
        m.vx *= 0.7;
        if (--m.wait <= 0) {
          if (target) m.dir = target.x > m.x ? 1 : -1; else if (rng(s) < 0.3) m.dir = -m.dir;
          m.vx = m.dir * 1.1; m.wait = 35 + Math.floor(rng(s) * 45);
          m.vy = target && target.y < m.y - 20 && rng(s) < 0.5 ? -6 : m.climb ? -5.4 : -2.8 * hop;   // 壁に当たったあとは高く跳んで段差を越える
          m.climb = false;
          m.fall = !!(target && target.y > m.y + 20);
        }
      }
      if (!m.ground && !m.hurt) m.vx = m.dir * 1.1;   // 空中でも前へ進む（段差の上に乗れる）
      if (moveBody(s, m, m.fall && m.ground)) { if (target) m.climb = true; else if (m.ground) m.dir = -m.dir; }
      if (!m.ground) m.fall = false;
    } else if (ai === "roller") {   // いわころ：ごろごろ転がり、気づくと加速する
      m.vy = Math.min(TUNE.maxFall, m.vy + TUNE.gravity);
      if (!m.hurt) {
        if (target && Math.abs(target.y - m.y) < 40 && --m.wait <= 0) { m.dir = target.x > m.x ? 1 : -1; m.wait = 50; }
        m.vx += (m.dir * (target ? 1.5 : 0.6) - m.vx) * 0.06;
      }
      if (moveBody(s, m, false)) { m.dir = -m.dir; m.wait = 50; if (m.ground && target) m.vy = -4.5; }
    } else {   // しずくクラゲ・かげコウモリ：ふわふわ飛ぶ。コウモリは速い
      const fast = ai === "bat" ? 2.1 : 1;
      m.wait++;
      const tx = target ? target.x : m.x + m.dir * 20, ty = target ? target.y : m.y + Math.sin(m.wait / 90 + m.id) * 20;
      const d = Math.hypot(tx - m.x, ty - m.y) || 1;
      if (!m.hurt) {
        m.vx += ((tx - m.x) / d * 0.6 * fast - m.vx) * 0.05;
        m.vy += ((ty - m.y) / d * 0.6 * fast + Math.sin(m.wait / 18) * 0.3 - m.vy) * 0.05;
      }
      if (moveBody(s, m, true)) m.dir = -m.dir;
    }
  }

  // from 番目からあとの出来事に「だれの」を付ける（自分だけに見せる知らせを分けるため）
  function tag(s, from, id) { for (let i = from; i < s.events.length; i++) if (!s.events[i].who) s.events[i].who = id; }

  // 掘った鉱石は、近くに人がいない間に復活する（みんなで遊ぶと足りなくなるため）。放置部屋の中には戻さない
  function stepRegrow(s) {
    const people = Object.values(s.players);
    s.regrow = s.regrow.filter((r) => {
      if (r.at > s.time) return true;
      if (r.tree) {   // 根もとの土がなくなった木は、もう生えない
        if (get(s.tiles, r.x, r.y + 1) !== T.SOIL) return false;
        if (people.some((p) => Math.hypot(tileX(p) - r.x, tileY(p) - r.y) < 8)) return true;
        const list = WD.plant(s.tiles, r);
        if (list) for (const [x, y, t] of list) setTile(s, x, y, t);
        return !list;
      }
      if (get(s.tiles, r.x, r.y) !== T.AIR) return true;
      if (people.some((p) => Math.hypot(tileX(p) - r.x, tileY(p) - r.y) < 12)) return true;
      if (Object.values(s.lairs).some((l) => inRange(l, r.x, r.y, 1))) return true;
      if (![[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => isSolid(get(s.tiles, r.x + dx, r.y + dy)))) return true;
      const box = { x: r.x * TILE, y: r.y * TILE, w: TILE, h: TILE };
      if (s.mobs.some((m) => overlap(m, box))) return true;
      setTile(s, r.x, r.y, r.t);
      return false;
    });
  }

  function step(s, inputs) {
    s.events.length = 0;
    s.time++;
    for (const id in s.players) { const from = s.events.length; stepPlayer(s, id, (inputs && inputs[id]) || {}); tag(s, from, id); stepField(s, id); }
    for (const id in s.lairs) stepLair(s, s.lairs[id]);
    for (const m of s.mobs) stepMob(s, m);
    stepShots(s);
    stepBombs(s);
    stepDrops(s);
    if (s.time % 60 === 0) stepRegrow(s);
    stepTreasure(s);
    if (s.time % 30 === 0) {
      const people = Object.values(s.players);
      for (const m of s.mobs) {
        if (m.lair && (!s.lairs[m.lair] || !inRange(s.lairs[m.lair], tileX(m), tileY(m), 3))) m.lair = null;   // 部屋から出たら野生に戻る
        if (m.lair || MOBS[m.kind].boss) continue;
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
    const l = s.lairs[id], out = { kills: 0, neba: 0, shizuku: 0, stone: 0, ready: false };   // 素材は、湧いた敵の落とし物の分だけ欄が増える
    if (!l) return out;
    if (l.rate) return l.rate;   // みんなで遊ぶときは、サーバーが数えた値が届く
    const span = Math.min(18000, s.time - l.born) / 3600;
    if (span < 0.5) return out;   // 置いてすぐは、まだ測れない
    for (const e of l.log) { out.kills++; out[e.k] = (out[e.k] || 0) + e.n; }
    for (const k in out) if (k !== "ready") out[k] /= span;
    out.ready = true;
    return out;
  }

  // 閉じていた間の稼ぎ：最後の実績がそのまま続いたとして、湧き石にためる
  function offline(s, id, minutes) {
    const l = s.lairs[id], r = income(s, id), min = Math.min(TUNE.offlineMax, minutes);
    if (!l || !r.ready || !(min >= 1)) return null;
    const got = { minutes: Math.floor(min), kills: Math.floor(r.kills * min), lost: 0, xp: 0 };
    if (!got.kills) return null;
    for (const k in r) { if (k === "kills" || k === "ready" || !Object.hasOwn(MATERIALS, k)) continue; got.lost += put(l.chest, k, Math.floor(r[k] * min), null, chestMax(k)); got.xp += Math.floor(r[k] * min); }   // 経験値は、倒した敵のレベルの分（落とし物の数と同じ）
    const o = s.players[id] || s.away[id];
    if (o) { got.xp = Math.round(got.xp * stats(o).xp); o.xp = (o.xp || 0) + got.xp; }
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

  // 地形は23万マスあるので、1マス1文字に詰める（数字の並びのまま書くと、保存のたびに画面が一瞬止まる）
  const pack = (tiles) => { let out = ""; for (let i = 0; i < tiles.length; i += 8192) out += String.fromCharCode(...tiles.slice(i, i + 8192).map((t) => 48 + t)); return out; };
  function save(s) { return JSON.stringify({ ...s, tiles: pack(s.tiles) }, (k, v) => (k === "events" || k === "view" || k === "dirty" ? undefined : v)); }
  function load(text) {
    const s = JSON.parse(text);
    if (!s || ![8, 9, 10].includes(s.version) || typeof s.tiles !== "string" || s.tiles.length !== W * H) throw new Error("セーブの形がちがう");
    s.tiles = Array.from(s.tiles, (c) => c.charCodeAt(0) - 48);
    s.events = [];
    refresh(s);
    if (s.version === 8) {   // ダンジョンがなかったころの世界：あちこちの宝箱を消して、ダンジョンを足す
      for (let i = 0; i < s.tiles.length; i++) if (s.tiles[i] === T.TREASURE) s.tiles[i] = T.AIR;
      addDungeons(s); refresh(s); s.version = 10;
    }
    if (s.version === 9) {   // 宝箱がみんなで1つずつだったころ：あいていた宝箱を全部戻し、人ごとの形にする
      for (const q of s.empty || []) if (s.tiles[q.i] === T.DBACK) s.tiles[q.i] = T.TREASURE;
      s.treasure = s.dungeons.flatMap((d) => d.spots); delete s.empty; s.version = 10;
    }
    for (const p of [...Object.values(s.players), ...Object.values(s.away)]) { p.ench = p.ench || {}; p.xp = p.xp || 0; p.looted = p.looted || {}; }
    return s;
  }

  const api = { benchAt, benchStock, ROCKY, IN_DUNGEON, gearUses, lootWait, ENCH, enchant, transfer, transferCost, rerollCost, nearTable, enchSlot, giveItem, have, eraOf, isGear, ACC, slotName, sort, loot, USE, CALLS, BOSSES, CORES, callProblem, callBoss, use, stash, boxNear, TUNE, MOBS, ITEMS, MATERIALS, CORE_UP, create, join, leave, step, walk, tag, patch, teleport, stats, place, canPlace, canPay, inReach, upgradeCore, GEAR, SLOTS, ORES, craft, equip, known, canCraft, recipe, nearBench, drop, MAKE, count, give, take, room, nameOf, at, move, quick, takeAll, chestNear, maxStack, chestMax, income, offline, preview, inRange, lairAt, tileX, tileY, depth, nearHome, reachable, UNLOCK, save, load, refresh };
  if (typeof module !== "undefined") module.exports = api;
  else root.HWSim = api;
})(typeof window !== "undefined" ? window : globalThis);
