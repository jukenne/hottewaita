// アイテムのドット絵（16x16）。文字1つが1ドット、[はじめの行, 絵…] で書き、まわりに黒いふちを自動でつける
// 1 2 3 は明・中・暗。装備は同じ形を段階ごとの色で塗り分ける
(function () {
  "use strict";
  const C = {
    f: "#c78d56", e: "#9c6a45", E: "#744a33", t: "#d5dae6", s: "#9aa3b5", S: "#6b7388", g: "#8fd45a", G: "#5fa53f", w: "#fff6e0",
    c: "#8fe3f0", C: "#4aa8d8", h: "#c08a5c", H: "#7a5038", D: "#e6d8ff", v: "#a877ff", V: "#6b43c4", B: "#5b4a78", q: "#d8fbff", m: "#5fd0d6", M: "#2f7fa8",
    r: "#e2574c", R: "#8a3434", o: "#f08a3c", y: "#ffd257", k: "#2b2433", K: "#453a52", p: "#ff9fc4",
  };
  const METAL = [["#e0b07a", "#b07a48", "#74492c"], ["#ffc9a0", "#e57f45", "#9f4c24"], ["#fffbe0", "#f9d650", "#bd8a2c"], ["#dcc6ff", "#955ff5", "#512cab"], ["#ffffff", "#8df0e6", "#2f8fa6"]];
  const IRON = ["#f0f3fa", "#a9b4c8", "#5e6a82"], HANE = ["#c7b2f2", "#7a62b8", "#413066"];
  const CLOTH = ["#f08a7c", "#c9544c", "#8a3434"];
  const ART = {
    soil: [4, ".....ffee.......", "...ffeeeeee.....", "..feeeEeeeee....", "..eeeeeeeeEeE...", ".feEeeeeeeeeEE..", ".eeeeeeEeeeeEE..", ".eeeEeeeeeEeEE..", "..EeeeeeeeeEE...", "...EEEEEEEEE...."],
    stone: [4, ".....ttss.......", "...ttsssSS......", "..ttssssSSS.....", "..tssssssSSS....", ".ttsssSssssSS...", ".tsssSSssssSS...", ".sssssssssSSS...", "..SsssssSSSS....", "...SSSSSSSS....."],
    neba: [3, ".......gg.......", "......gwgg......", ".....ggwggg.....", "....ggggggg.....", "...gwwgggggg....", "..gwwgggggggg...", "..gwggggggggG...", "..gggggggggGG...", "..GggggggGGGG...", "...GGGGGGGGG...."],
    shizuku: [2, ".......cc.......", ".......cc.......", "......cccc......", "......cccc......", ".....cccccc.....", "....ccwcccCC....", "....cwwccccC....", "....cwccccCC....", "....cccccccC....", ".....ccccCC.....", "......CCCC......"],
    nugget: [4, "......1111......", "....11112222....", "...1111222222...", "...1122221122...", "..11222211223...", "..122222222233..", "..222112222333..", "...2222223333...", ".....333333....."],
    crystal: [1, ".......1........", "......112.......", "......1122......", ".....11122......", ".....11223..1...", ".....11223.112..", "..1..11223.1122.", ".112.11223.1123.", ".1122112231123..", ".1123112231123..", "..12311223123...", "..12311233123...", "...3333333333..."],
    plat: [5, ".ffffffffffffff.", ".eeeeeeeeeeeeee.", ".EEEEEEEEEEEEEE.", "..EE........EE..", "..EE........EE..", "..EE........EE.."],
    bench: [3, "...tS.....hh....", "...tS....hh.....", ".ffffffffffffff.", ".ffeeeeeeeeeeee.", ".EEEEEEEEEEEEEE.", "..eE........eE..", "..eE.eeeeee.eE..", "..eE.EEEEEE.eE..", "..eE........eE..", "..eE........eE..", "..eE........eE.."],
    core: [1, ".......DD.......", "......DDvv......", "......Dvvv......", ".....DDvvvV.....", ".....DDvvvV.....", ".....DvvvvV.....", ".....DvvvvV.....", ".....DvvvVV.....", ".....DvvvVV.....", ".....DvvvVV.....", "....BBvvVVBB....", "...BBBBBBBBBB...", "...BBBBBBBBBB..."],
    trap: [1, ".......t........", "..t....t....t...", "...t..sss..t....", "....tsssSst.....", "....sttsssS.....", "...sttssssSS....", ".tttstsssSSSttt.", "...ssssssSSS....", "....ssssSSS.....", "....tsSSSSt.....", "...t..SSS..t....", "..t....t....t...", ".......t........"],
    moss: [5, "....q...........", "..........q.....", "......mm........", "......mm.mm.....", "..mm..mm.mm.....", "..mmm.mmmmm.mm..", "..mmmmmmmmmmmm..", ".MmmmMmmMmmmmmM.", ".MMMMMMMMMMMMMM."],
    shovel: [1, "..........122...", ".........11222..", "........1112223.", "........1122233.", ".........12233..", "........hH33....", ".......hH.......", "......hH........", ".....hH.........", "....hH..........", "...hH...........", "..hH............", ".hhH............", ".HH............."],
    sword: [1, "............112.", "...........1122.", "..........1122..", ".........1122...", "........1122....", ".......1122.....", "..3...1122......", "..33.1122.......", "...33122........", "....333.........", "...hH333........", "..hH..33........", ".hH.............", ".H.............."],
    spear: [1, "............111.", "..........11122.", ".........111223.", ".........12223..", ".........2233...", "........hH......", ".......hH.......", "......hH........", ".....hH.........", "....hH..........", "...hH...........", "..hH............", ".hH.............", ".H.............."],
    hammer: [1, ".....1111.......", "....111122......", "....1112222.....", "....11222223....", ".....12222233...", "......2222233...", ".......hH2333...", "......hH..33....", ".....hH.........", "....hH..........", "...hH...........", "..hH............", ".hH.............", ".H.............."],
    dual: [1, ".11..........11.", ".112........211.", "..112......211..", "...112....211...", "....112..211....", ".....112211.....", "......1221......", "......2112......", ".....211112.....", "..3.211..112.3..", "...331....133...", "...h33....33h...", "..hH..3..3..Hh..", ".hH..........Hh."],
    scythe: [1, "....1111111.....", "..11122222211...", ".112233..2221hH.", ".1233......2hH..", ".13........hH...", ".3........hH....", ".........hH.....", "........hH......", ".......hH.......", "......hH........", ".....hH.........", "....hH..........", "...hH...........", "...H............"],
    pick: [1, "....11111.......", "...1122222......", ".......22222h...", ".........22hH...", ".........hH22...", "........hH.222..", ".......hH...22..", "......hH....223.", ".....hH.....233.", "....hH.......3..", "...hH...........", "..hH............", ".hH.............", ".H.............."],
    armor: [2, "..111......222..", ".11122....22223.", ".11122211222223.", ".11122222222223.", ".122.222222.233.", ".12..122222..33.", ".....122222.....", ".....333333.....", ".....122222.....", ".....122222.....", ".....122223.....", ".....233333....."],
    boots: [3, "..1112...1112...", "..1122...1122...", "..1122...1122...", "..1122...1122...", "..1122...1122...", "..11222..11222..", "..112222.112222.", "..112222.112222.", "..333333.333333."],
  };
  // あとから足した絵。右側の空きは自動でうめる
  Object.assign(ART, {
    wood: [4, "....eeeeeeee", "...eEeeeeEeff", "..eeeeEeeeefhhf", "..eEeeeeeeefhEf", "..eeeeeEeeefhhf", "...eEeeeeeEeff", "....EEEEEEEE"],
    star: [2, ".......1", ".......11", "......112", "......1122", ".11111112222222", "..111112222222", "...1111222223", ".....11222233", ".....11222233", "....1112222233", "....112233.2233", "...1123.....233", "...13.........3"],
    feather: [2, "...........11", ".........11122", "........111222", ".......1111223", "......11112223", ".....111122233", ".....11122223", "....11122233", "....1122223", "...31222233", "...3322233", "..33.333", "..3", ".3"],
    potion: [2, "......hhhh", "......hhhh", "......qqqq", ".......qq", "......q..q", ".....q....q", "....qccccccq", "...qcwcccccCq", "...qcwcccccCq", "...qccccccCCq", "....qccccCCq", ".....qqqqqq"],
    bomb: [1, "...........oy", "..........hyw", ".........h.o", "........hh", "......ssss", "....kkkkkkkk", "...kkwwkkkkkk", "..kkwwkkkkkkkk", "..kkwkkkkkkkkk", "..kkkkkkkkkkkK", "..kkkkkkkkkkKK", "...kkkkkkkkKK", "....kkkkkKKK", "......KKKK"],
    horn: [3, ".............ww", "...........wwww", ".........wwffww", ".......wwffffw", ".hh..wwfffffe", ".hhwwffffffee", "..hwffffffee", "...effffeee", "....eeeee"],
    torch: [1, ".......r", "......ro", "......ooo", ".....ooyo", ".....oyyoo", ".....oywyo", "......oyo", "......HHH", ".......hH", ".......hH", ".......hH", ".......hH", ".......hH", ".......hH"],
    lantern: [1, "......SSSS", ".....S....S", ".....S....S", "....SSSSSSSS", "...SSSSSSSSSS", "....SyyyyyyS", "....SywwyyoS", "....SywwyyoS", "....SyyyyooS", "....SyyyoooS", "...SSSSSSSSSS", "....SSSSSSSS"],
    chest: [3, "..ffffffffffff", ".feeeeeeeeeeeeE", ".feeeeeeeeeeeeE", ".feeeeeeeeeeeeE", ".EEEEEEyyEEEEEE", ".feeeeeyyeeeeeE", ".feeeeeEEeeeeeE", ".feeeeeeeeeeeeE", ".feeeeeeeeeeeeE", ".feeeeeeeeeeeeE", ".EEEEEEEEEEEEEE"],
    ichest: [3, "..tttttttttttt", ".tssssssssssssS", ".tssSssssssSssS", ".tssssssssssssS", ".SSSSSSyySSSSSS", ".tsssssyysssssS", ".tsssssSSsssssS", ".tssSssssssSssS", ".tssssssssssssS", ".tssssssssssssS", ".SSSSSSSSSSSSSS"],
    cot: [6, "E", "Ewwww", "Ewwwwrrrrrrrrr", "Ewwwrrrrrrrrrrr", "ERRRRRRRRRRRRRRE", "EeeeeeeeeeeeeeeE", "EEEEEEEEEEEEEEEE", "EE............EE", "EE............EE"],
    table: [6, ".ffffffffffffff", "eeeeeeeeeeeeeeee", "EEEEEEEEEEEEEEEE", "...eE......eE", "...eE......eE", "...eE......eE", "...eE......eE", "...eE......eE", "...eE......eE"],
    chair: [2, "...fe", "...fe", "...fe", "...fe", "...fe", "...fe", "...ffffffffe", "...eeeeeeeeE", "...EEEEEEEEE", "...eE....eE", "...eE....eE", "...eE....eE", "...eE....eE"],
    flower: [2, "......pp", ".....pppp.pp", "....ppyyppyyp", ".....pppp.pp", "......pp..G", ".......G.GG", "....gg.GGG", ".....ggGG.gg", ".......Ggg", "....oooooooo", "....ooooooorr", ".....ooooor", ".....oooorr", "......rrrr"],
    charm: [1, "......hhhh", ".....h....h", "....h......h", "....h......h", ".....h....h", "......hhhh", "......3223", ".....311223", "....31122223", "....31222223", "....32222233", ".....322233", "......3333"],
  });
  Object.assign(ART, {
    thorn: [2, "...........1", "..........12", ".........112", "........1122", ".......11223", "......112233", ".....1122233", "....11222333", "...112223333", "..1122233333", "..1222333333", "...333333333"],
    flame: [1, ".......3", "......33", "......323..3", "...3.3223.33", "...333223323", "...322222223", "..3322122223", "..3221112223", "..3211w11223", "..3211ww1223", "..32211w1223", "...32211223", "....3222233", ".....33333"],
    eggplant: [1, ".........GG", "........GG", "......GGGGG", ".....GGgGGGG", ".....G22G22G", "....11222222", "...112222222", "...112222223", "..1122222223", "..1122222223", "..1222222233", "..222222223", "...3222233", "....33333"],
    orb: [2, ".....222222", "...2211111222", "..221111112223", "..211ww1112223", ".2211w111122233", ".2111111112223 3", ".2111111122223 3", ".2221111222223 3", "..22222222223 3", "..32222222233", "...3322223 33", ".....333333"],
    ticket: [4, ".wwwwwwwwwwwwww", ".wrrrrrrrrrrrrw", ".wrwwwwwwwwwwrw", "..rwkkwkkkwkkr", "..rwwwwwwwwwwr", ".wrwkkkkwkkwwrw", ".wrwwwwwwwwwwrw", ".wrrrrrrrrrrrrw", ".wwwwwwwwwwwwww"],
    firework: [1, "..........yy", ".........h.oy", ".........h", "........hh", ".....rrrrrr", "....rrwrrrrrr", "...rwwrryyrrrr", "...rwrryrryrrR", "...yyyyrryyyyy", "...oooyrryoooo", "...rrrryyrrrRR", "....rrrrrrrRR", ".....rrrrRRR", "......RRRR"],
    pad: [4, "...ss......ss", "..SkkkkkkkkkkS", ".SkkkkkkkkkkkkS", ".SkkwkkkkkkrkkS", ".SkwwwkkkkykGkS", ".SkkwkkSSkkCkkS", ".SkkkkkkkkkkkkS", ".SkkkSSSSSSkkkS", ".SkkS......SkkS", "..SS........SS"],
    letter: [4, ".wwwwwwwwwwwwww", ".wtwwwwwwwwwwtw", ".wwtwwwwwwwwtww", ".wwwttwwwwttwww", ".wwwwwtrrtwwwww", ".wwwwwwrrwwwwww", ".wwwwtwwwwtwwww", ".wwttwwwwwwttww", ".wtwwwwwwwwwwtw", ".tttttttttttttt"],
    banana: [2, "............hh", "...........hh", "...........yy", "..........wyy", ".........wyyo", "........wyyyo", ".......wyyyyo", "......wyyyyo", "...wwwyyyyyo", ".hwyyyyyyyo", ".hyyyyyyoo", "..ooooooo"],
    band: [2, "....ssssssss", "...srrrrrrrrs", "..srr......rrs", "..srr......rrs", "..srrssssssrrs", "..ssrpppppprss", "..srrpwwpp rrs", "..srrppppp rrs", "..ssssssssssss", "...srrrrrrrrs", "....ssssssss"],
    glasses: [5, ".kkkkkk..kkkkkk", ".kqqqck..kqqqck", "kkqwccck kqwcckk", ".kqcccKkkkqccck", ".kccccK..kcccck", ".kkkkkk..kkkkkk"],
    handheld: [4, ".SSSSSSSSSSSSSS", ".SrkkkkkkkkkkCS", ".Srkgggggggg kCS", ".SrkgwggggggkCS", ".SrkggggggggkCS", ".SrkGGGGGGGGkCS", ".SrkkkkkkkkkkCS", ".SSSSSSSSSSSSSS"],
    scarf: [3, "...pppppppp", "..pwpppppppp", ".ppppppppppRp", ".pppRRRRRRppp", "..ppppppppppp", "...ppppppppp", "........pppR", "........pwpR", ".......pppR", ".......pppR", "......p.pp.p"],
  });
  // 地下の宝箱と、そこから出るアクセサリー
  Object.assign(ART, {
    treasure: [3, "...yyyyyyyyyy", "..yRrrrrrrrrRy", ".yRrrrrrrrrrrRy", ".yRrrrrrrrrrrRy", ".yyyyyywwyyyyyy", ".yRRRRywwyRRRRy", ".yRrrrryyrrrrRy", ".yRrrrrrrrrrrRy", ".yRrrrrrrrrrrRy", ".yRRRRRRRRRRRRy", ".yyyyyyyyyyyyyy", "..oo........oo"],
    compass: [1, "......yyyy", "......y..y", ".....yyyyyy", "...yyqqqqqqyy", "..yyqqqrrqqqyy", "..yqqqqrrqqqqy", ".yyqqqrrrrqqqyy", ".yyqqqrrrrqqqyy", ".yyqqqCCCCqqqyy", ".yyqqqCCCCqqqyy", "..yqqqqCCqqqqy", "..yyqqqCCqqqyy", "...yyqqqqqqyy", ".....yyyyyy"],
    ring: [1, "......rrr", ".....rwyor", ".....ryyor", "......ror", "....11222233", "...112....233", "..112......233", "..12........23", "..12........23", "..12........23", "..122......223", "...122....223", "....22222233", "......3333"],
    bracelet: [2, ".....sss", "....sttsS", "....stsSS", ".....SSS.222", "...11.....2223", "..11........23", ".11..........3", ".1............", ".12..........sss", ".12.........sttS", "..sss.......stsS", ".sttsS.....2.SSS", ".stsSS22222233", "..SSS.333333"],
    bell: [1, ".......33", "......3..3", "......1223", "....11222233", "...1122222233", "...1w22222233", "...1w22222233", "..11w222222233", "..11w222222233", "..112222222233", ".11222222222233", ".33333333333333", "......kyk", ".......k"],
    glove: [1, ".....11.11", "....1121121", "....1121121.11", "....1121121122", ".1..1121121122", "111.1222222122", "1121122222222", ".11222222222", "..1222222223", "..1222222233", "...22222233", "...33333333", "...fffffff", "...eeeeeee"],
    necklace: [1, "..yy........yy", ".y............y", ".y............y", ".y............y", "..y..........y", "..yy........yy", "....yy....yy", "......yyyy", ".....11.22", "....1w122223", "....11222223", ".....122223", "......2233", ".......33"],
    fang: [1, "..yy........yy", ".y............y", ".y............y", "..y..........y", "...yy......yy", ".....hhhhhh", ".....HHHHHH", ".....111222", ".....111222", "......11223", "......1123", "......1123", ".......13", ".......1"],
  });
  // エンチャント台
  Object.assign(ART, {
    etable: [2, "...q........q...", "....wwww.wwww...", "...wDDDDwDDDDw..", "...wDvvDwDvvDw..", "...wwwwwwwwwww..", ".rRRRRRRRRRRRRr.", ".rrrrrrrrrrrrrr.", "..RkkkkkkkkkkR..", "...k........k...", "...k........k...", "..kkk......kkk.."],
  });
  for (const k in ART) for (let i = 1; i < ART[k].length; i++) ART[k][i] = ART[k][i].replace(/ /g, ".").slice(0, 16);
  for (const a of Object.values(ART)) for (let i = 1; i < a.length; i++) a[i] = a[i].padEnd(16, ".");
  // 1マスを埋めるブロックの模様。世界に置いた絵とアイテムの絵の両方に使う。r(色, x, y, 幅, 高さ)
  const boards = (a, b, c) => (r) => { r(a, 0, 0, 16, 16); for (let y = 0; y < 16; y += 4) { r(b, 0, y, 16, 1); r(c, 0, y + 3, 16, 1); r(c, y % 8 ? 4 : 11, y, 1, 4); } };
  const bricks = (a, b, c) => (r) => { r(c, 0, 0, 16, 16); for (let y = 0; y < 4; y++) for (let x = -1; x < 2; x++) { const px = x * 8 + (y % 2 ? 4 : 0), x0 = Math.max(0, px), x1 = Math.min(16, px + 7); if (x1 > x0) { r(a, x0, y * 4, x1 - x0, 3); r(b, x0, y * 4, x1 - x0, 1); } } };
  const TEX = {
    plank: boards("#c08a5c", "#d9a876", "#8d5f3d"), brick: bricks("#959db3", "#b5bccd", "#5d6478"), clay: bricks("#b9573f", "#d67a5c", "#6f3026"),
    kawara: (r) => { r("#35507e", 0, 0, 16, 16); for (let y = 0; y < 16; y += 8) for (let x = 0; x < 16; x += 8) { r("#4d70a8", x + 1, y, 6, 5); r("#7a9fd2", x + 2, y, 2, 4); r("#22365a", x, y + 6, 8, 2); r("#4d70a8", x + 2, y + 5, 4, 1); } },
    glass: (r) => { r("#bff2ff44", 0, 0, 16, 16); r("#d8f8ff", 0, 0, 16, 1); r("#d8f8ff", 0, 0, 1, 16); r("#7fb8cc", 0, 15, 16, 1); r("#7fb8cc", 15, 0, 1, 16); for (let i = 0; i < 6; i++) r("#ffffffbb", 9 - i, 3 + i, 2, 1); },
    lamp: (r) => { r("#c98f2e", 0, 0, 16, 16); r("#ffd95e", 1, 1, 14, 14); r("#fff3b0", 3, 3, 10, 10); r("#fffef0", 5, 5, 4, 4); r("#c98f2e", 7, 0, 2, 2); r("#c98f2e", 7, 14, 2, 2); },
    woodwall: boards("#6a4a38", "#75543f", "#523829"), stonewall: bricks("#4d5265", "#575d72", "#393d4d"),
    door: (r) => { r("#6b432c", 1, 0, 14, 16); r("#a8734a", 2, 0, 12, 16); r("#8d5f3d", 7, 0, 2, 16); r("#c9956a", 3, 2, 3, 12); r("#c9956a", 10, 2, 3, 12); r("#ffd257", 11, 7, 2, 2); },
    ladder: (r) => { r("#a56d3b", 2, 0, 2, 16); r("#a56d3b", 12, 0, 2, 16); for (const y of [2, 7, 12]) { r("#d9a876", 3, y, 10, 2); r("#7a4f2c", 3, y + 2, 10, 1); } },
  };
  const paint = (g, key, x, y) => TEX[key]((c, a, b, w, h) => { g.fillStyle = c; g.fillRect(x + a, y + b, w, h); });
  // どのアイテムが、どの形・どの色か
  const LOOK = {
    copper: ["nugget", METAL[1]], hikari: ["crystal", METAL[2]], yami: ["crystal", METAL[3]],
    w0: ["shovel", METAL[0]], w1a: ["sword", METAL[1]], w1b: ["spear", METAL[1]], w2a: ["sword", METAL[2]], w2b: ["hammer", METAL[2]], w3a: ["dual", METAL[3]], w3b: ["scythe", METAL[3]],
    a0: ["armor", CLOTH], b0: ["boots", CLOTH], p0: ["pick", METAL[0]],
  };
  Object.assign(LOOK, { toge: ["thorn", ["#fff0c0", "#d9a85c", "#8a5c34"]], koori: ["crystal", ["#ffffff", "#a8e0f8", "#4f8fc4"]], honoo: ["flame", ["#fff0a0", "#ff9a3c", "#c9402f"]], nasu: ["eggplant", ["#b89af8", "#6a3fb0", "#40246e"]],
    kara: ["orb", ["#ffb45a", "#e2552c", "#8a2a20"]], tane: ["orb", ["#fff0a0", "#ffb52e", "#c9402f"]], ikari: ["orb", ["#ff9a8a", "#d62f3c", "#6e1830"]], megane: ["glasses"], gameki: ["handheld"], hanabi: ["firework"],
    m4b: ["charm", ["#ffffff", "#7fa8f0", "#34488c"]], m4c: ["charm", ["#fff0a0", "#f0a02c", "#94401c"]], m4d: ["charm", ["#e0c8ff", "#8a4fd6", "#40246e"]] });
  for (const k of ["megane", "gameki", "hanabi"]) LOOK[k][1] = METAL[0];
  Object.assign(LOOK, { iron: ["nugget", IRON], hoshi: ["star", METAL[4]], hane: ["feather", HANE], w2c: ["spear", IRON], w4a: ["sword", METAL[4]], w4b: ["hammer", METAL[4]],
    m0: ["charm", ["#c9b9a0", "#94836c", "#5f5242"]], m1a: ["charm", ["#ffb0a8", "#e2574c", "#7c2a2a"]], m2a: ["charm", ["#ddffff", "#69cfe6", "#2c7596"]], m2b: ["charm", METAL[2]], m3a: ["charm", HANE], m3b: ["charm", ["#ffd2a0", "#f08a3c", "#94401c"]], m4a: ["charm", METAL[4]] });
  for (const i of [1, 2, 3, 4]) { LOOK["p" + i] = ["pick", METAL[i]]; LOOK["a" + i] = ["armor", METAL[i]]; LOOK["b" + i] = ["boots", METAL[i]]; }

  Object.assign(LOOK, { xhome: ["compass", METAL[2]], xfire: ["ring", METAL[2]], xring: ["bracelet", METAL[1]], xbolt: ["bell", METAL[2]], xdig: ["glove", ["#e8c088", "#b98350", "#74492c"]], xwind: ["feather", ["#ffffff", "#a8e8c8", "#4a9a80"]], xlife: ["necklace", ["#ffb0b8", "#e23c50", "#7c1a30"]], xhunt: ["fang", ["#ffffff", "#e8dcc0", "#a89470"]] });

  // 合成した装備：虹色がかった色
  const FUSE = ["#ffffff", "#ff8fd8", "#7a3fb0"];
  Object.assign(LOOK, { xstorm: ["ring", ["#fff0a0", "#ff7a3c", "#8a2a20"]], xtrail: ["glove", ["#d8fff0", "#5fd0a8", "#2a7a5a"]], xhero: ["necklace", ["#fff6b0", "#ffb52e", "#8a5a10"]], xgate: ["compass", METAL[4]],
    w5a: ["dual", FUSE], w5b: ["hammer", FUSE], p5: ["pick", FUSE], a5: ["armor", FUSE], b5: ["boots", FUSE], m2c: ["charm", ["#fff0c0", "#c5cede", "#5e6a82"]], m3c: ["charm", ["#ffe0c0", "#e2574c", "#8a3434"]], m5: ["charm", FUSE] });

  const cache = {}, urls = {};
  // shadow: 作り方をまだ知らない物は、形だけの影で見せる
  function icon(key, shadow) {
    const id = key + (shadow ? "?" : "");
    if (cache[id]) return cache[id];
    if (TEX[key]) {   // ブロックは、ひとまわり小さくしてふちを付ける
      const c = document.createElement("canvas"), g = c.getContext("2d"), t = document.createElement("canvas");
      c.width = c.height = t.width = t.height = 16; paint(t.getContext("2d"), key, 0, 0);
      g.fillStyle = "#1d1424"; if (key !== "ladder") g.fillRect(1, 1, 14, 14);
      g.drawImage(t, 0, 0, 12, 12, 2, 2, 12, 12);
      return (cache[id] = c);
    }
    const [shape, metal] = LOOK[key] || [key, METAL[0]], art = ART[shape], c = document.createElement("canvas"), g = c.getContext("2d");
    c.width = c.height = 16;
    const at = (x, y) => { const row = art[y - art[0] + 1]; return y >= art[0] && row && row[x] !== "." ? row[x] : ""; };
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const ch = at(x, y), edge = !ch && (at(x - 1, y) || at(x + 1, y) || at(x, y - 1) || at(x, y + 1));
      if (!ch && !edge) continue;
      g.fillStyle = shadow ? "#0d090f" : edge ? "#1d1424" : "123".includes(ch) ? metal[ch - 1] : C[ch];
      g.fillRect(x, y, 1, 1);
    }
    return (cache[id] = c);
  }
  const url = (key, shadow) => urls[key + (shadow ? "?" : "")] || (urls[key + (shadow ? "?" : "")] = icon(key, shadow).toDataURL());
  // 絵がそろっているか・形がくずれていないかの点検（テストから呼ぶ）
  function check(keys) {
    const bad = [];
    for (const [k, a] of Object.entries(ART)) { if (a[0] + a.length - 1 > 16) bad.push(k + ": 行が多い"); a.slice(1).forEach((r, i) => { if (r.length !== 16) bad.push(`${k} ${i + 1}行目: ${r.length}文字`); for (const ch of r) if (ch !== "." && !"123".includes(ch) && !C[ch]) bad.push(k + ": 色のない文字 " + ch); }); }
    for (const k of keys) if (!TEX[k] && !ART[(LOOK[k] || [k])[0]]) bad.push(k + ": 絵がない");
    return bad;
  }
  const api = { icon, url, check, paint, TEX };
  if (typeof module !== "undefined") module.exports = api; else window.HWItems = api;
})();
