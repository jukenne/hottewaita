// 世界の保存。data フォルダ1つにまとめる（引っ越しは、このフォルダを写すだけ）
"use strict";
const fs = require("fs"), path = require("path");
const SIM = require("../shared/sim.js");
const NAME = "world2", OLD = "world.json";   // 世界の広さが変わったので、前の広さの世界（world.json と backup-*.json）には触らず、別の名前で保存する
const KEEP = 12;  // 控えの数。古い順に使い回す

function createStore(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, NAME + ".json");
  return {
    hasOld: () => !fs.existsSync(file) && fs.existsSync(path.join(dir, OLD)),
    // なければ null。壊れているときは例外（新しい世界で上書きして、みんなの記録を消さないため）
    load() {
      if (!fs.existsSync(file)) return null;
      const box = JSON.parse(fs.readFileSync(file, "utf8"));
      return { s: SIM.load(box.world), at: box.at };
    },
    save(s) {   // 書きかけで止まっても前の分が残るよう、別名で書いてから入れ替える
      fs.writeFileSync(file + ".tmp", JSON.stringify({ at: Date.now(), world: SIM.save(s) }));
      fs.renameSync(file + ".tmp", file);
    },
    backup() {
      if (!fs.existsSync(file)) return;
      const list = Array.from({ length: KEEP }, (_, i) => path.join(dir, `${NAME}-backup-${i + 1}.json`));
      const age = (f) => (fs.existsSync(f) ? fs.statSync(f).mtimeMs : 0);
      fs.copyFileSync(file, list.sort((a, b) => age(a) - age(b))[0]);
      const now = new Date(); fs.utimesSync(list[0], now, now);
    },
  };
}
module.exports = { createStore };
