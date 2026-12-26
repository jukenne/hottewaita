// ドット絵。文字1つが1ドット。右向きで描いて、左向きは反転する
(function () {
  "use strict";
  const COLORS = {
    k: "#2b1d2e", w: "#fff6e0", y: "#ffd257", o: "#f08a3c", b: "#8a5a44", d: "#5e3b36", p: "#f4a7a0",
    g: "#8fd45a", G: "#5fa53f", c: "#8fe3f0", C: "#4aa8d8", s: "#9aa3b5", S: "#6b7388", r: "#e2574c", v: "#b58cff", V: "#7a55d6",
  };
  const ART = {
    // 主人公：ヘルメットにライトをつけたモグラ
    idle: [
      "................", "....yyyyyy......", "...yyyyyyyyww...", "..yyyyyyyyywww..", "..oooooooooow...", "..bbbbbbbbbbb...",
      "..bbbbbbkbbkb...", "..bbbbbbkbbkbpp.", "..bbbbbbbbbbbpp.", "..bbbbwwwwwwb...", "..rrrrrrrrrrr...", "ppbbbwwwwwbbbpp.",
      "ppbbbwwwwwbbbpp.", "..bbbbbbbbbbb...", "...ddd...ddd....", "...ddd...ddd....",
    ],
    walk: [
      "................", "....yyyyyy......", "...yyyyyyyyww...", "..yyyyyyyyywww..", "..oooooooooow...", "..bbbbbbbbbbb...",
      "..bbbbbbkbbkb...", "..bbbbbbkbbkbpp.", "..bbbbbbbbbbbpp.", "..bbbbwwwwwwb...", "..rrrrrrrrrrr...", ".ppbbwwwwwbbpp..",
      ".ppbbwwwwwbbpp..", "..bbbbbbbbbbb...", "..ddd.....ddd...", ".ddd.......dd...",
    ],
    slime: [
      "................", "................", "................", "................", "................", ".....gggggg.....",
      "...ggwwggggggg..", "..ggwwggggggggg.", "..gggggggkggkgg.", ".gggggggGkGgkggg", ".ggggggggggggggg", ".gggggggggkkgggg",
      ".GgggggggggggggG", ".GGGgggggggggGGG", "..GGGGGGGGGGGGG.", "................",
    ],
    jelly: [
      "................", ".....cccccc.....", "...ccwwcccccc...", "..ccwwcccccccc..", "..cccccccccccc..", ".ccccckccckcccc.",
      ".ccccckccckcccc.", ".ccccccccccccc..", ".CCCCCCCCCCCCCC.", "..C..C..C..C.C..", "..c..C..c..C.c..", "..c...c.c...cc..",
      "...c..c..c..c...", "...c.c...c.c....", "................", "................",
    ],
    roller: [
      "................", ".....sssss......", "...sssssssss....", "..sswwsssssss...", "..swwssssSsss...", ".ssswssssssSss..",
      ".ssssssssssssss.", ".ssssskkssskkss.", ".sSsssykssskyss.", ".ssssssssssssss.", ".sSssssskksssSs.", "..ssSsssssssss..",
      "..SsssssssSssS..", "...SSssssssSS...", ".....SSSSSS.....", "................",
    ],
    bat: [
      "................", "................", "...v........v...", "...vv......vv...", "...vvvvvvvvvv...", "VV.vvvvvvvvvv.VV",
      "VVVvvyvvvvyvvVVV", "VVVvvkvvvvkvvVVV", "VVVVvvvvvvvvVVVV", "VV.VvvwvvwvvV.VV", "V...vvvvvvvv...V", "......vvvv......",
      "................", "................", "................", "................",
    ],
  };
  const TINT = { 1: null, 2: { g: "#ffb45a", G: "#cf6d2e", c: "#ff9fc4", C: "#d6528c", s: "#9aa3b5", S: "#6b7388" }, 3: { g: "#b58cff", G: "#7a55d6", c: "#ffe27a", C: "#e09b2d", s: "#8a6f9e", S: "#5c4672" } };
  // よろいの段階で、ヘルメット(y,o)と胴(r)の色が変わる
  const SUIT = [null, { y: "#e8915a", o: "#a8552f", r: "#c96f3e" }, { y: "#fff0a0", o: "#e0b23a", r: "#f2d25c" }, { y: "#9a6bff", o: "#5a34b8", r: "#6b3fd0" }, { y: "#e9fffb", o: "#5cc9c4", r: "#3aa7b8" }];
  const cache = {};
  function get(name, opt) {
    const o = opt || {}, key = [name, o.flip ? 1 : 0, o.lv || 1, o.white ? 1 : 0, o.suit || 0].join();
    if (cache[key]) return cache[key];
    const c = document.createElement("canvas"), g = c.getContext("2d");
    c.width = c.height = 16;
    ART[name].forEach((row, y) => [...row].forEach((ch, x) => {
      if (ch === ".") return;
      const t = o.suit ? SUIT[o.suit] : TINT[o.lv || 1];
      g.fillStyle = o.white ? "#ffffff" : (t && t[ch]) || COLORS[ch];
      g.fillRect(o.flip ? 15 - x : x, y, 1, 1);
    }));
    return (cache[key] = c);
  }
  window.HWSprites = { get };
})();
