// 効果音。ファイルを持たず、その場で合成する
(function () {
  "use strict";
  let ctx = null, on = localStorage.getItem("hw.sound") !== "0", last = {};
  function tone(freq, to, len, type, vol, delay) {
    const t = ctx.currentTime + (delay || 0), o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(to, t + len);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + len);
  }
  const S = {
    chip: () => tone(180, 90, 0.05, "square", 0.03),
    dug: () => tone(140, 50, 0.12, "triangle", 0.16),
    place: () => tone(260, 390, 0.08, "square", 0.04),
    pick: () => tone(700, 1050, 0.06, "triangle", 0.06),
    jump: () => tone(240, 420, 0.1, "square", 0.025),
    hit: () => tone(420, 180, 0.07, "square", 0.045),
    kill: () => { tone(520, 1040, 0.09, "triangle", 0.1); },
    ouch: () => tone(200, 70, 0.2, "sawtooth", 0.07),
    up: () => [523, 659, 784].forEach((f, i) => tone(f, f, 0.14, "triangle", 0.11, i * 0.06)),
    craft: () => [330, 330, 440, 660, 880].forEach((f, i) => tone(f, f, 0.16, i < 2 ? "square" : "triangle", i < 2 ? 0.05 : 0.12, i * 0.09)),
    level: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.2, "square", 0.05, i * 0.08)),
    zap: () => tone(900, 300, 0.06, "square", 0.018),
    boom: () => { tone(120, 30, 0.4, "sawtooth", 0.16); tone(70, 25, 0.5, "square", 0.1); },
    wave: () => [196, 262, 330, 392, 523].forEach((f, i) => tone(f, f * 1.5, 0.28, "sawtooth", 0.045, i * 0.07)),
  };
  window.HWSound = {
    unlock() { try { ctx = ctx || new AudioContext(); if (ctx.state === "suspended") ctx.resume(); } catch (e) { /* 音なしで遊べる */ } },
    play(name) {
      if (!ctx || !on) return;
      if (ctx.currentTime - (last[name] || -1) < 0.04) return;   // 同時に鳴りすぎない
      last[name] = ctx.currentTime; S[name]();
    },
    toggle() { on = !on; localStorage.setItem("hw.sound", on ? "1" : "0"); return on; },
    get on() { return on; },
  };
})();
