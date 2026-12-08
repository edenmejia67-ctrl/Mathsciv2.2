/* Controller layouts: one per game, built from the shared game config. The phone never renders game visuals. */
(function () {
  const L = {
    lr: () => ({ cls: "lr", buttons: [{ a: "left", t: "◀" }, { a: "right", t: "▶" }], hold: true }),
    holes: () => ({ cls: "holes", buttons: [0, 1, 2, 3, 4, 5].map(i => ({ a: "hole" + i, t: String(i + 1), c: "hole" })), hold: false }),
    lrs: () => ({ cls: "lrs", buttons: [{ a: "left", t: "◀" }, { a: "right", t: "▶" }, { a: "shoot", t: "🔥 SHOOT", c: "fire" }], hold: true }),
    js: () => ({ cls: "js", buttons: [{ a: "slide", t: "⬇ SLIDE", c: "slide" }, { a: "jump", t: "⬆ JUMP", c: "jump" }], hold: false }),
    colors: layout => ({ cls: "colors", buttons: ((layout && layout.buttons) || ["red", "blue", "green", "yellow"]).map(c => ({ a: c, t: c.toUpperCase(), c })), hold: false }),
    tap: () => ({ cls: "tap", buttons: [{ a: "tap", t: "TAP!", c: "tapbig" }], hold: false })
  };
  window.ControllerLayouts = { build(kind, dyn) { return (L[kind] || L.tap)(dyn); } };
})();
