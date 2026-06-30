// game.js: Phaser 3 renderer — a hand-illustrated storybook village.
// The whole world is always in view (Scale.FIT, no zoom). Citizens, buildings,
// trees, paths and a rippling pond are drawn procedurally. Speech & thought
// bubbles appear over talkers; dynamic houses citizens build pop in live.
// Listens to "v:*" window events dispatched by ui.js.

const WORLD_W = 1408;
const WORLD_H = 1024;

const C = {
  grassA: 0x4a7a47,
  grassB: 0x446e41,
  tuft: 0x3a5e39,
  path: 0xb09a6a,
  pathDark: 0x9c885c,
  water: 0x3b7fa0,
  waterHi: 0x6fa8c8,
  bark: 0x6b4a2b,
  leaf1: 0x3f6f3a,
  leaf2: 0x4f8347,
  leaf3: 0x5b9350,
  wall: 0xead7b0,
  wallEdge: 0xb89a6a,
  roof: 0x8a3a22,
  roofDark: 0x6e2e1a,
  door: 0x5a3a22,
  window: 0xf2d97a,
  houseWall: 0xd9b98a,
  houseRoof: 0x7a3a24,
  shadow: 0x000000,
};

class VillageScene extends Phaser.Scene {
  constructor() {
    super("village");
    this.rens = new Map();
    this.animals = new Map();
    this.fishSprites = null;
    this.built = false;
    this.renderedBuildings = new Set();
    this.ripples = [];
  }

  create() {
    const cam = this.cameras.main;
    cam.setBackgroundColor("#2c3a28");

    // click only — no pan, no zoom (whole world is always in view)
    // allow small mouse movement during a click (threshold in screen px)
    this.input.on("pointerdown", (p) => { this.downX = p.x; this.downY = p.y; this.maybeClick = true; });
    this.input.on("pointermove", (p) => {
      if (this.maybeClick && Math.hypot(p.x - this.downX, p.y - this.downY) > 8) this.maybeClick = false;
    });
    this.input.on("pointerup", (p) => { if (this.maybeClick) this.handleClick(p); this.maybeClick = false; });

    this.makeTextures();

    window.addEventListener("v:snapshot", (e) => this.onSnapshot(e.detail));
    window.addEventListener("v:speech", (e) => this.onSpeech(e.detail));
    window.addEventListener("v:reflect", (e) => this.onReflect(e.detail));
    window.addEventListener("v:select", (e) => this.onSelect(e.detail));
    window.addEventListener("v:build", (e) => this.onBuild(e.detail));

    const existing = window.Village && window.Village.state.snapshot;
    if (existing) this.onSnapshot(existing);
  }

  // ---- procedural textures (generated once) ----
  // All drawing uses POSITIVE coordinates within the texture bounds, so nothing
  // gets clipped. Origins are set when the sprites are placed (feet/base at the
  // position point for person/tree/bush; center for flower).
  makeTextures() {
    // VILLAGER — 24x30, feet at the bottom (origin 0.5,1)
    if (!this.textures.exists("person")) {
      const g = this.make.graphics({ add: false });
      g.fillStyle(0xffffff, 1);
      g.fillCircle(12, 7, 6);            // head: spans y 1..13
      g.fillRoundedRect(6, 12, 12, 16, 5); // body: spans y 12..28
      g.lineStyle(1.5, 0x2a1a0c, 0.4);
      g.strokeCircle(12, 7, 6);
      g.strokeRoundedRect(6, 12, 12, 16, 5);
      g.generateTexture("person", 24, 30);
      g.destroy();
    }
    // TREE — 60x64, trunk base at the bottom (origin 0.5,1)
    if (!this.textures.exists("tree")) {
      const g = this.make.graphics({ add: false });
      g.fillStyle(C.bark, 1);
      g.fillRect(27, 44, 6, 18);          // trunk: y 44..62
      g.fillStyle(C.leaf1, 1).fillCircle(30, 24, 20); // canopy: y 4..44
      g.fillStyle(C.leaf2, 1).fillCircle(18, 30, 13).fillCircle(42, 30, 13);
      g.fillStyle(C.leaf3, 1).fillCircle(24, 16, 10).fillCircle(36, 18, 9);
      g.generateTexture("tree", 60, 64);
      g.destroy();
    }
    // BUSH — 28x28, base at the bottom (origin 0.5,1)
    if (!this.textures.exists("bush")) {
      const g = this.make.graphics({ add: false });
      g.fillStyle(C.leaf2, 1).fillCircle(14, 16, 11);
      g.fillStyle(C.leaf3, 1).fillCircle(10, 12, 7).fillCircle(18, 13, 6);
      g.generateTexture("bush", 28, 28);
      g.destroy();
    }
    // FLOWER — 12x12, centered (origin 0.5,0.5)
    if (!this.textures.exists("flower")) {
      const g = this.make.graphics({ add: false });
      g.fillStyle(0xf2d97a, 1).fillCircle(6, 6, 4);
      g.fillStyle(0xffffff, 1).fillCircle(6, 6, 1.8);
      g.generateTexture("flower", 12, 12);
      g.destroy();
    }
    // SHEEP — 20x16, feet at bottom (origin 0.5,1)
    if (!this.textures.exists("sheep")) {
      const g = this.make.graphics({ add: false });
      g.fillStyle(0xf2eee2, 1).fillCircle(10, 9, 7);
      g.fillStyle(0xe8e2d0, 1).fillCircle(5, 10, 4).fillCircle(15, 10, 4);
      g.fillStyle(0x3a2a1a, 1).fillCircle(16, 8, 2.5);
      g.fillStyle(0x3a2a1a, 1).fillRect(7, 13, 2, 3).fillRect(12, 13, 2, 3);
      g.generateTexture("sheep", 20, 16);
      g.destroy();
    }
    // DEER — 22x26, feet at bottom (origin 0.5,1)
    if (!this.textures.exists("deer")) {
      const g = this.make.graphics({ add: false });
      g.fillStyle(0x9a6a3a, 1).fillRoundedRect(3, 12, 16, 8, 4);
      g.fillStyle(0x9a6a3a, 1).fillCircle(17, 10, 3);
      g.lineStyle(1.5, 0x6b4a2b, 1);
      g.lineBetween(16, 8, 14, 3); g.lineBetween(16, 8, 18, 3);
      g.lineBetween(14, 3, 12, 1); g.lineBetween(18, 3, 20, 1);
      g.fillStyle(0x6b4a2b, 1).fillRect(5, 19, 2, 5).fillRect(15, 19, 2, 5);
      g.fillStyle(0xf2eee2, 1).fillCircle(18, 9, 1);
      g.generateTexture("deer", 22, 26);
      g.destroy();
    }
    // WOLF — 22x16, feet at bottom (origin 0.5,1)
    if (!this.textures.exists("wolf")) {
      const g = this.make.graphics({ add: false });
      g.fillStyle(0x5a5a5a, 1).fillRoundedRect(2, 6, 15, 8, 4);
      g.fillStyle(0x5a5a5a, 1).fillTriangle(15, 7, 15, 13, 21, 10);
      g.fillStyle(0x3a3a3a, 1).fillTriangle(14, 6, 16, 6, 15, 3);
      g.fillStyle(0x3a3a3a, 1).fillRect(4, 13, 2, 3).fillRect(12, 13, 2, 3);
      g.fillStyle(0x5a5a5a, 1).fillTriangle(2, 8, 2, 12, 0, 10);
      g.fillStyle(0xf2d97a, 1).fillCircle(18, 9, 0.8);
      g.generateTexture("wolf", 22, 16);
      g.destroy();
    }
    // FISH (trout) — 10x6, centered (origin 0.5,0.5)
    if (!this.textures.exists("fish")) {
      const g = this.make.graphics({ add: false });
      g.fillStyle(0x6fa8c8, 1).fillEllipse(5, 3, 8, 4);
      g.fillStyle(0x9fc8e0, 1).fillTriangle(2, 3, 0, 1, 0, 5);
      g.generateTexture("fish", 10, 6);
      g.destroy();
    }
  }

  // ---- build the static world once ----
  buildWorld(snap) {
    if (this.built) return;
    this.built = true;
    const { world, pois } = snap;

    // grass base with subtle checker
    const g = this.add.graphics().setDepth(-100);
    for (let r = 0; r < world.rows; r++) {
      for (let c = 0; c < world.cols; c++) {
        g.fillStyle((r + c) % 2 === 0 ? C.grassA : C.grassB, 1);
        g.fillRect(c * world.tile, r * world.tile, world.tile, world.tile);
      }
    }
    // soft vignette around the edges
    g.fillStyle(0x1c2618, 0.25);
    g.fillRect(0, 0, world.w, 40);
    g.fillRect(0, world.h - 40, world.w, 40);
    g.fillRect(0, 0, 40, world.h);
    g.fillRect(world.w - 40, 0, 40, world.h);

    // grass tufts + scattered bushes + flowers for texture (deterministic-ish)
    const rng = mulberry(1337);
    for (let i = 0; i < 140; i++) {
      const x = rng() * world.w, y = rng() * world.h;
      g.fillStyle(C.tuft, 0.5);
      g.fillRect(x, y, 3, 3);
      g.fillRect(x + 4, y + 1, 2, 2);
    }
    for (let i = 0; i < 26; i++) {
      const x = 60 + rng() * (world.w - 120), y = 60 + rng() * (world.h - 120);
      if (pois.some((p) => Math.hypot(p.x - x, p.y - y) < p.r + 20)) continue;
      this.add.image(x, y, "bush").setOrigin(0.5, 1).setDepth(y).setAlpha(0.92).setScale(0.7 + rng() * 0.5);
    }
    for (let i = 0; i < 40; i++) {
      const x = 40 + rng() * (world.w - 80), y = 40 + rng() * (world.h - 80);
      const img = this.add.image(x, y, "flower").setOrigin(0.5, 0.5).setDepth(y).setScale(0.8 + rng() * 0.6);
      img.setTint([0xf2d97a, 0xf29ac4, 0xe8e8e8, 0xf28060][Math.floor(rng() * 4)]);
    }

    // dirt paths: a cross through center
    const pg = this.add.graphics().setDepth(-90);
    const cx = world.w / 2, pathW = 52;
    pg.fillStyle(C.pathDark, 1);
    pg.fillRect(0, world.h / 2 - pathW / 2, world.w, pathW);
    pg.fillRect(cx - pathW / 2, 0, pathW, world.h);
    pg.fillStyle(C.path, 1);
    pg.fillRect(0, world.h / 2 - pathW / 2 + 4, world.w, pathW - 8);
    pg.fillRect(cx - pathW / 2 + 4, 0, pathW - 8, world.h);
    // little path pebbles
    for (let i = 0; i < 60; i++) {
      const onH = rng() > 0.5;
      const x = onH ? rng() * world.w : cx + (rng() - 0.5) * pathW;
      const y = onH ? world.h / 2 + (rng() - 0.5) * pathW : rng() * world.h;
      pg.fillStyle(0x8a7a52, 0.6);
      pg.fillCircle(x, y, 1.5);
    }

    // river (flows from the eastern edge into the pond)
    const river = snap.river;
    if (river && river.length > 1) {
      const rg = this.add.graphics().setDepth(-86);
      rg.lineStyle(34, 0x274f66, 0.55); strokePoly(rg, river);
      rg.lineStyle(26, C.water, 1); strokePoly(rg, river);
      rg.lineStyle(18, 0x4f8fb0, 1); strokePoly(rg, river);
    }

    // pond
    const pond = pois.find((p) => p.id === "pond");
    if (pond) {
      this.add.graphics().setDepth(-85)
        .fillStyle(0x2a5e7a, 0.4).fillEllipse(pond.x, pond.y, pond.r * 2.2, pond.r * 1.5);
      this.add.graphics().setDepth(-84)
        .fillStyle(C.water, 1).fillEllipse(pond.x, pond.y, pond.r * 2, pond.r * 1.3);
      // animate ripples
      for (let i = 0; i < 3; i++) {
        const ring = this.add.graphics().setDepth(-83);
        this.ripples.push({ g: ring, x: pond.x, y: pond.y, r: pond.r * 0.3, phase: i / 3 });
      }
    }

    // park trees
    const park = pois.find((p) => p.id === "park");
    if (park) {
      this.add.graphics().setDepth(-86).fillStyle(0x356134, 0.85).fillCircle(park.x, park.y, park.r);
      const trng = mulberry(7);
      for (let i = 0; i < 9; i++) {
        const a = trng() * Math.PI * 2;
        const rad = park.r * (0.4 + trng() * 0.5);
        this.add.image(park.x + Math.cos(a) * rad, park.y + Math.sin(a) * rad, "tree")
          .setOrigin(0.5, 1).setDepth(park.y + Math.sin(a) * rad).setScale(0.9 + trng() * 0.5);
      }
    }
    // dense woods
    const woods = pois.find((p) => p.id === "woods");
    if (woods) {
      this.add.graphics().setDepth(-87).fillStyle(0x1a4c24, 0.7).fillCircle(woods.x, woods.y, woods.r);
      const wrng = mulberry(42);
      for (let i = 0; i < 16; i++) {
        const a = wrng() * Math.PI * 2;
        const rad = woods.r * (0.2 + wrng() * 0.7);
        this.add.image(woods.x + Math.cos(a) * rad, woods.y + Math.sin(a) * rad, "tree")
          .setOrigin(0.5, 1).setDepth(woods.y + Math.sin(a) * rad).setScale(0.8 + wrng() * 0.6);
      }
    }
    // scattered boundary trees
    const brng = mulberry(99);
    for (let i = 0; i < 14; i++) {
      const x = 30 + brng() * (world.w - 60);
      const y = brng() < 0.5 ? 24 + brng() * 16 : world.h - 40 + brng() * 16;
      this.add.image(x, y, "tree").setOrigin(0.5, 1).setDepth(y).setScale(0.8 + brng() * 0.5);
    }

    // buildings for non-open POIs
    for (const p of pois) {
      if (p.type === "open") {
        this.add.text(p.x, p.y - p.r - 2, p.name, labelStyle()).setOrigin(0.5).setDepth(-70);
        continue;
      }
      this.drawBuilding(p);
    }
  }

  drawBuilding(p) {
    const w = p.r * 1.05, h = p.r * 0.78, top = p.y - h / 2;
    // shadow
    this.add.graphics().setDepth(p.y - 1)
      .fillStyle(C.shadow, 0.22).fillRoundedRect(p.x - w / 2 + 6, top + 8, w, h, 7);
    // walls
    this.add.graphics().setDepth(p.y)
      .fillStyle(C.wall, 1).fillRoundedRect(p.x - w / 2, top, w, h, 7)
      .lineStyle(2.5, C.wallEdge, 1).strokeRoundedRect(p.x - w / 2, top, w, h, 7);
    // roof (pitched triangle)
    this.add.graphics().setDepth(p.y + 1)
      .fillStyle(C.roofDark, 1).fillTriangle(p.x - w / 2 - 4, top + 2, p.x + w / 2 + 4, top + 2, p.x, top - h * 0.42)
      .fillStyle(C.roof, 1).fillTriangle(p.x - w / 2 - 2, top + 2, p.x + w / 2 + 2, top + 2, p.x, top - h * 0.38);
    // door
    this.add.graphics().setDepth(p.y + 2)
      .fillStyle(C.door, 1).fillRoundedRect(p.x - 7, top + h - 18, 14, 18, 3)
      .fillCircle(p.x + 4, top + h - 9, 1.2);
    // windows
    this.add.graphics().setDepth(p.y + 2)
      .fillStyle(C.window, 1).fillRect(p.x - w / 2 + 10, top + 12, 12, 10)
      .fillRect(p.x + w / 2 - 22, top + 12, 12, 10)
      .lineStyle(1.5, C.wallEdge, 1)
      .strokeRect(p.x - w / 2 + 10, top + 12, 12, 10)
      .strokeRect(p.x + w / 2 - 22, top + 12, 12, 10);
    // plaque
    this.add.text(p.x, top - h * 0.5, p.name, labelStyle(true)).setOrigin(0.5).setDepth(p.y + 3);
  }

  drawCottage(x, y, label, isNew) {
    const w = 30, h = 22, top = y - h / 2;
    this.add.graphics().setDepth(y - 1)
      .fillStyle(C.shadow, 0.2).fillRoundedRect(x - w / 2 + 4, top + 6, w, h, 5);
    this.add.graphics().setDepth(y)
      .fillStyle(C.houseWall, 1).fillRoundedRect(x - w / 2, top, w, h, 5)
      .lineStyle(2, C.wallEdge, 1).strokeRoundedRect(x - w / 2, top, w, h, 5);
    this.add.graphics().setDepth(y + 1)
      .fillStyle(C.roofDark, 1).fillTriangle(x - w / 2 - 3, top + 1, x + w / 2 + 3, top + 1, x, top - 14)
      .fillStyle(C.houseRoof, 1).fillTriangle(x - w / 2 - 1, top + 1, x + w / 2 + 1, top + 1, x, top - 12);
    this.add.graphics().setDepth(y + 2)
      .fillStyle(C.door, 1).fillRoundedRect(x - 4, top + h - 11, 8, 11, 2)
      .fillStyle(C.window, 1).fillRect(x - w / 2 + 5, top + 5, 7, 6).fillRect(x + w / 2 - 12, top + 5, 7, 6);
    if (isNew) {
      // little "new" sparkle pop
      const pop = this.add.graphics().setDepth(y + 4)
        .fillStyle(0xf2d97a, 0.9).fillCircle(x, top - 18, 4);
      this.tweens.add({ targets: pop, alpha: 0, scale: 2, duration: 900, onComplete: () => pop.destroy() });
    }
    if (label) {
      this.add.text(x, top - 20, label, labelStyle()).setOrigin(0.5).setDepth(y + 3);
    }
  }

  // ---- live updates ----
  onSnapshot(snap) {
    this.buildWorld(snap);
    // render dynamic buildings that citizens have built
    for (const b of snap.buildings || []) {
      if (!this.renderedBuildings.has(b.id)) {
        this.drawCottage(b.x, b.y, b.label, true);
        this.renderedBuildings.add(b.id);
      }
    }
    for (const c of snap.citizens) {
      let ren = this.rens.get(c.id);
      if (!ren) {
        ren = this.makeCitizen(c);
        this.rens.set(c.id, ren);
      }
      ren.tx = c.x;
      ren.ty = c.y;
      ren.moving = c.moving;
      ren.facing = c.facing;
      ren.busy = c.busy;
      ren.nameLabel.setText(c.name);
      ren.profLabel.setText(c.profession ? c.profession : "");
      ren.profLabel.setVisible(!!c.profession);
      ren.color = c.color;
      ren.container.setAlpha(c.personaReady ? 1 : 0.5);
    }
    // animals + fish (ecosystem)
    const eco = snap.ecosystem;
    if (eco) {
      const seen = new Set();
      for (const a of eco.animals) {
        seen.add(a.id);
        let ren = this.animals.get(a.id);
        if (!ren) { ren = this.makeAnimal(a); this.animals.set(a.id, ren); }
        ren.tx = a.x; ren.ty = a.y;
      }
      for (const [id, ren] of this.animals) {
        if (!seen.has(id)) { ren.container.destroy(); this.animals.delete(id); }
      }
      this.updateFish(eco.fish, snap);
    }
  }

  makeAnimal(a) {
    const container = this.add.container(a.x, a.y);
    const shadow = this.add.ellipse(0, 2, 16, 7, 0x000000, 0.22).setDepth(0);
    const sprite = this.add.sprite(0, 0, a.species).setOrigin(0.5, 1).setDepth(2);
    sprite.setScale(a.species === "deer" ? 0.9 : a.species === "wolf" ? 0.95 : 1.0);
    container.add([shadow, sprite]);
    container.setDepth(a.y);
    return { id: a.id, species: a.species, container, sprite, tx: a.x, ty: a.y, bob: Math.random() * 10 };
  }

  updateFish(count, snap) {
    if (!this.fishSprites) {
      this.fishSprites = [];
      const pond = snap.pois.find((p) => p.id === "pond");
      const river = snap.river;
      const spots = [];
      if (pond) {
        spots.push({ x: pond.x - 25, y: pond.y - 8 });
        spots.push({ x: pond.x + 20, y: pond.y + 6 });
        spots.push({ x: pond.x - 5, y: pond.y + 14 });
        spots.push({ x: pond.x + 32, y: pond.y - 10 });
      }
      if (river && river.length > 3) {
        spots.push({ x: (river[0].x + river[1].x) / 2, y: (river[0].y + river[1].y) / 2 });
        spots.push({ x: (river[2].x + river[3].x) / 2, y: (river[2].y + river[3].y) / 2 });
      }
      for (const s of spots) {
        const sp = this.add.sprite(s.x, s.y, "fish").setOrigin(0.5, 0.5).setDepth(-82).setAlpha(0.85).setScale(0.8 + Math.random() * 0.5);
        this.fishSprites.push({ sprite: sp, x: s.x, y: s.y, phase: Math.random() * Math.PI * 2 });
      }
    }
    const show = Math.min(this.fishSprites.length, count);
    for (let i = 0; i < this.fishSprites.length; i++) {
      this.fishSprites[i].sprite.setVisible(i < show);
    }
  }

  makeCitizen(c) {
    const tint = parseInt(c.color.replace("#", ""), 16);
    const container = this.add.container(c.x, c.y);
    // shadow + selection ring sit at the feet (y=0); the sprite rises above
    const shadow = this.add.ellipse(0, 2, 22, 10, 0x000000, 0.28).setDepth(0);
    const selRing = this.add.ellipse(0, 2, 34, 16, 0xffffff, 0).setDepth(1);
    const sprite = this.add.sprite(0, 0, "person").setTint(tint).setDepth(2).setOrigin(0.5, 1);
    const nameLabel = this.add.text(0, 16, c.name, nameStyle()).setOrigin(0.5).setDepth(3);
    const profLabel = this.add.text(0, 29, "", profStyle()).setOrigin(0.5).setDepth(3);
    container.add([shadow, selRing, sprite, nameLabel, profLabel]);
    container.setDepth(c.y);
    return { id: c.id, container, sprite, shadow, selRing, nameLabel, profLabel, tx: c.x, ty: c.y, moving: false, facing: "down", busy: false, color: c.color, tint, bubble: null, bob: 0 };
  }

  onSpeech(p) {
    const ren = this.rens.get(p.from);
    if (ren) this.showBubble(ren, p.content, "speech");
  }
  onReflect(p) {
    const ren = this.rens.get(p.from);
    if (ren) this.showBubble(ren, p.content, "thought");
  }
  onSelect(p) {
    for (const [id, ren] of this.rens) ren.selRing.alpha = id === p.id ? 0.55 : 0;
  }
  onBuild(p) {
    // buildings arrive via snapshot too; this just gives an immediate pop if the
    // snapshot hasn't caught up yet.
    if (!this.renderedBuildings.has(p.id)) {
      this.drawCottage(p.x, p.y, p.label, true);
      this.renderedBuildings.add(p.id);
    }
  }

  showBubble(ren, text, kind) {
    if (ren.bubble) { ren.bubble.destroy(); ren.bubble = null; }
    const t = this.add.text(0, 0, text, {
      fontFamily: '"Spectral", Georgia, serif',
      fontSize: "13px",
      color: kind === "thought" ? "#4a3621" : "#2a1a0c",
      align: "center",
      fontStyle: kind === "thought" ? "italic" : "normal",
      wordWrap: { width: 180 },
    }).setOrigin(0.5);
    const pad = 8;
    const w = t.width + pad * 2, h = t.height + pad * 2;
    const bg = this.add.graphics();
    const fill = kind === "thought" ? 0xf2d97a : 0xfef8e8;
    bg.fillStyle(fill, 0.96).fillRoundedRect(-w / 2, -h / 2, w, h, 9);
    bg.lineStyle(2, 0x6b573a, 0.4).strokeRoundedRect(-w / 2, -h / 2, w, h, 9);
    if (kind !== "thought") {
      bg.fillStyle(fill, 0.96).fillTriangle(-5, h / 2 - 1, 5, h / 2 - 1, 0, h / 2 + 7);
    } else {
      bg.fillStyle(fill, 0.96).fillCircle(-8, h / 2 + 4, 2.5).fillCircle(6, h / 2 + 7, 1.8);
    }
    const bub = this.add.container(0, -30, [bg, t]).setDepth(10000);
    ren.container.add(bub);
    bub.setAlpha(0);
    this.tweens.add({ targets: bub, alpha: 1, duration: 130 });
    ren.bubble = bub;
    const life = kind === "thought" ? 2800 : 3800;
    this.time.delayedCall(life, () => {
      if (!ren.bubble) return;
      this.tweens.add({
        targets: bub, alpha: 0, y: bub.y - 6, duration: 320,
        onComplete: () => { bub.destroy(); if (ren.bubble === bub) ren.bubble = null; },
      });
    });
  }

  handleClick(p) {
    const wp = this.cameras.main.getWorldPoint(p.x, p.y);
    // first try clicking a citizen
    let best = null, bd = 32;
    for (const [id, ren] of this.rens) {
      const d = Phaser.Math.Distance.Between(ren.container.x, ren.container.y, wp.x, wp.y);
      if (d < bd) { bd = d; best = id; }
    }
    if (best && window.Village) {
      window.Village.selectCitizen(best);
      return;
    }
    // no citizen clicked — try a place (POI, building, house)
    if (window.Village && window.Village.selectPlace) {
      window.Village.selectPlace(Math.round(wp.x), Math.round(wp.y));
    }
  }

  update(time, delta) {
    const k = 1 - Math.pow(0.0015, delta / 1000);
    for (const ren of this.rens.values()) {
      ren.container.x = Phaser.Math.Linear(ren.container.x, ren.tx, k);
      ren.container.y = Phaser.Math.Linear(ren.container.y, ren.ty, k);
      ren.container.setDepth(ren.container.y);
      if (ren.moving) {
        ren.bob += delta / 1000;
        ren.sprite.y = Math.sin(ren.bob * 9) * 1.8;
        ren.sprite.flipX = ren.facing === "left";
      } else {
        ren.sprite.y = Phaser.Math.Linear(ren.sprite.y, 0, 0.2);
      }
      ren.sprite.alpha = ren.busy ? 0.7 + Math.sin(time / 200) * 0.22 : 1;
    }
    // animals
    for (const ren of this.animals.values()) {
      ren.container.x = Phaser.Math.Linear(ren.container.x, ren.tx, k);
      ren.container.y = Phaser.Math.Linear(ren.container.y, ren.ty, k);
      ren.container.setDepth(ren.container.y);
      ren.bob += delta / 1000;
      ren.sprite.y = Math.sin(ren.bob * 6) * 0.8;
    }
    // fish (trout) wiggle in the pond + river
    if (this.fishSprites) {
      for (const f of this.fishSprites) {
        if (!f.sprite.visible) continue;
        f.phase += delta / 800;
        f.sprite.x = f.x + Math.sin(f.phase) * 3;
        f.sprite.y = f.y + Math.cos(f.phase * 1.3) * 1.5;
        f.sprite.flipX = Math.sin(f.phase) < 0;
      }
    }
    // pond ripples
    for (const r of this.ripples) {
      r.phase += delta / 1400;
      if (r.phase > 1) r.phase -= 1;
      const rad = r.r + r.phase * 40;
      const a = (1 - r.phase) * 0.5;
      r.g.clear();
      r.g.lineStyle(2, C.waterHi, a).strokeEllipse(r.x, r.y, rad * 2, rad * 1.3);
    }
  }
}

function labelStyle(bold) {
  return {
    fontFamily: '"Fraunces", serif',
    fontSize: bold ? "14px" : "13px",
    fontStyle: bold ? "normal" : "italic",
    color: "#fef8e8",
    stroke: "#2a1a0c",
    strokeThickness: 3.5,
  };
}
function nameStyle() {
  return {
    fontFamily: '"Fraunces", serif', fontSize: "12px", fontWeight: "700",
    color: "#fef8e8", stroke: "#2a1a0c", strokeThickness: 3.5,
  };
}
function profStyle() {
  return {
    fontFamily: '"Spectral", serif', fontSize: "10.5px", fontStyle: "italic",
    color: "#f2d97a", stroke: "#2a1a0c", strokeThickness: 3,
  };
}

// tiny seeded PRNG so the scenery is stable across snapshots
function mulberry(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// stroke a polyline path with the graphics object's current lineStyle
function strokePoly(g, pts) {
  g.beginPath();
  g.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) g.lineTo(pts[i].x, pts[i].y);
  g.strokePath();
}

window.addEventListener("DOMContentLoaded", () => {
  if (!window.Phaser) {
    document.getElementById("game").innerHTML =
      '<div style="color:#efe3c8;padding:24px;font-family:serif">Failed to load Phaser. Check your connection and refresh.</div>';
    return;
  }
  new Phaser.Game({
    type: Phaser.AUTO,
    parent: "game",
    backgroundColor: "#2c3a28",
    scale: {
      mode: Phaser.Scale.FIT,
      autoCenter: Phaser.Scale.CENTER_BOTH,
      width: WORLD_W,
      height: WORLD_H,
    },
    scene: VillageScene,
    render: { pixelArt: false, antialias: true },
  });
});
