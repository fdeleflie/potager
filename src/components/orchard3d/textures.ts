import * as THREE from 'three';

export interface OrchardTextureSet {
  lawnMap: THREE.CanvasTexture;
  lawnBump: THREE.CanvasTexture;
  countrysideMap: THREE.CanvasTexture;
  barkMap: THREE.CanvasTexture;
  barkBump: THREE.CanvasTexture;
  barkSmoothMap: THREE.CanvasTexture;
  barkBirchMap: THREE.CanvasTexture;
  foliageMap: THREE.CanvasTexture;
  foliageBump: THREE.CanvasTexture;
  foliageDenseMap: THREE.CanvasTexture;
  foliageDenseBump: THREE.CanvasTexture;
  foliageSilverMap: THREE.CanvasTexture;
  foliageSilverBump: THREE.CanvasTexture;
  foliageNeedleMap: THREE.CanvasTexture;
  foliageNeedleBump: THREE.CanvasTexture;
  stoneMap: THREE.CanvasTexture;
  stoneBump: THREE.CanvasTexture;
  woodMap: THREE.CanvasTexture;
  woodBump: THREE.CanvasTexture;
  gravelMap: THREE.CanvasTexture;
  gravelBump: THREE.CanvasTexture;
  roofTileMap: THREE.CanvasTexture;
  roofTileBump: THREE.CanvasTexture;
  soilMap: THREE.CanvasTexture;
  soilBump: THREE.CanvasTexture;
  contactAoMap: THREE.CanvasTexture;
  skyMap: THREE.CanvasTexture;
  dispose: () => void;
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = Math.max(1, anisotropy);
  tex.needsUpdate = true;
  return tex;
}

function createGrassTextures(
  seed: number,
  baseHex: string,
  darkHex: string,
  lightHex: string,
  dryHex: string,
  hasMowStripes: boolean,
  anisotropy: number
): [THREE.CanvasTexture, THREE.CanvasTexture] {
  const size = 512;
  const rand = mulberry32(seed);
  const [c, ctx] = makeCanvas(size, size);
  const [bc, bctx] = makeCanvas(size, size);

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);

  if (hasMowStripes) {
    const stripeW = size / 4;
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,220,0.045)' : 'rgba(20,50,15,0.04)';
      ctx.fillRect(i * stripeW, 0, stripeW, size);
    }
  }

  // Soft mossy patches
  for (let i = 0; i < 90; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 18 + rand() * 54;
    const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
    const tone = rand() < 0.45 ? 'rgba(54,83,34,0.14)' : rand() < 0.8 ? 'rgba(130,164,74,0.14)' : 'rgba(155,134,82,0.10)';
    grad.addColorStop(0, tone);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Individual blades
  const palette = [baseHex, darkHex, lightHex, dryHex];
  for (let i = 0; i < 5200; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 4 + rand() * 10;
    const ang = -Math.PI / 2 + (rand() - 0.5) * 1.1;
    const col = palette[Math.floor(rand() * palette.length)];
    ctx.strokeStyle = col;
    ctx.globalAlpha = 0.25 + rand() * 0.45;
    ctx.lineWidth = 1 + rand() * 1.2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    ctx.stroke();

    const g = 90 + Math.floor(rand() * 110);
    bctx.strokeStyle = `rgb(${g},${g},${g})`;
    bctx.globalAlpha = 0.35;
    bctx.lineWidth = 1.2;
    bctx.beginPath();
    bctx.moveTo(x, y);
    bctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    bctx.stroke();
  }
  ctx.globalAlpha = 1;
  bctx.globalAlpha = 1;

  // Tiny wild clover / daisy specks on lawn
  if (hasMowStripes) {
    for (let i = 0; i < 55; i++) {
      const x = rand() * size;
      const y = rand() * size;
      ctx.fillStyle = rand() < 0.7 ? 'rgba(245,244,225,0.65)' : 'rgba(240,210,90,0.55)';
      ctx.beginPath();
      ctx.arc(x, y, 1 + rand() * 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  return [
    finalizeTexture(c, true, anisotropy),
    finalizeTexture(bc, false, anisotropy),
  ];
}

function createBarkTextures(seed: number, dark: boolean, anisotropy: number): [THREE.CanvasTexture, THREE.CanvasTexture] {
  const size = 256;
  const rand = mulberry32(seed);
  const [c, ctx] = makeCanvas(size, size);
  const [bc, bctx] = makeCanvas(size, size);

  ctx.fillStyle = dark ? '#5b4636' : '#736255';
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);

  const stripes = dark ? 220 : 120;
  for (let i = 0; i < stripes; i++) {
    const x = rand() * size;
    const w = 1.5 + rand() * (dark ? 6 : 3);
    const tone = dark
      ? (rand() < 0.5 ? 'rgba(42,30,22,0.42)' : 'rgba(128,105,84,0.28)')
      : (rand() < 0.5 ? 'rgba(84,71,60,0.25)' : 'rgba(165,148,132,0.24)');
    ctx.fillStyle = tone;
    ctx.fillRect(x, 0, w, size);

    const b = rand() < 0.5 ? 55 + Math.floor(rand() * 55) : 140 + Math.floor(rand() * 75);
    bctx.fillStyle = `rgb(${b},${b},${b})`;
    bctx.globalAlpha = 0.45;
    bctx.fillRect(x, 0, w, size);
  }
  bctx.globalAlpha = 1;

  // Horizontal lenticels / fissures
  for (let i = 0; i < (dark ? 110 : 160); i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 6 + rand() * (dark ? 22 : 34);
    ctx.strokeStyle = dark ? 'rgba(35,24,16,0.35)' : 'rgba(58,47,38,0.28)';
    ctx.lineWidth = dark ? 1.5 + rand() * 1.5 : 1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + len, y + (rand() - 0.5) * 4);
    ctx.stroke();
  }

  // Subtle green lichen spots
  for (let i = 0; i < 18; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 4 + rand() * 11;
    ctx.fillStyle = 'rgba(116,134,88,0.18)';
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * 0.7, rand() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }

  return [
    finalizeTexture(c, true, anisotropy),
    finalizeTexture(bc, false, anisotropy),
  ];
}

function createBirchBarkTexture(seed: number, anisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const rand = mulberry32(seed);
  const [c, ctx] = makeCanvas(size, size);
  ctx.fillStyle = '#ddd7cb';
  ctx.fillRect(0, 0, size, size);

  // Subtle vertical peeling variation
  for (let i = 0; i < 65; i++) {
    const x = rand() * size;
    const w = 4 + rand() * 14;
    ctx.fillStyle = rand() < 0.5 ? 'rgba(195,188,175,0.28)' : 'rgba(246,242,235,0.34)';
    ctx.fillRect(x, 0, w, size);
  }
  // Characteristic dark horizontal lenticels & diamond knots
  for (let i = 0; i < 95; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const w = 10 + rand() * 38;
    const h = 1.5 + rand() * 3.5;
    ctx.fillStyle = rand() < 0.65 ? 'rgba(54,48,42,0.72)' : 'rgba(88,78,66,0.52)';
    ctx.beginPath();
    ctx.ellipse(x, y, w * 0.5, h * 0.5, (rand() - 0.5) * 0.08, 0, Math.PI * 2);
    ctx.fill();
  }
  return finalizeTexture(c, true, anisotropy);
}

function createFoliageTextures(
  seed: number,
  variant: 'broadleaf' | 'dense' | 'silver' | 'needle',
  anisotropy: number
): [THREE.CanvasTexture, THREE.CanvasTexture] {
  const size = 256;
  const rand = mulberry32(seed);
  const [c, ctx] = makeCanvas(size, size);
  const [bc, bctx] = makeCanvas(size, size);

  // Neutral-bright bases so material.color tints each species faithfully without muddy shift
  ctx.fillStyle =
    variant === 'silver'
      ? '#b8bfb3'
      : variant === 'needle'
        ? '#7d8a7a'
        : variant === 'dense'
          ? '#829478'
          : '#93a684';
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#555555';
  bctx.fillRect(0, 0, size, size);

  if (variant === 'needle') {
    for (let i = 0; i < 3200; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const len = 6 + rand() * 11;
      const ang = rand() * Math.PI * 2;
      const lum = 92 + Math.floor(rand() * 135);
      ctx.strokeStyle = `rgb(${Math.max(0, lum - 16)},${Math.min(255, lum + 10)},${Math.max(0, lum - 14)})`;
      ctx.lineWidth = 1.2 + rand() * 1.1;
      ctx.globalAlpha = 0.78;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
      ctx.stroke();

      const bv = 75 + Math.floor(rand() * 165);
      bctx.strokeStyle = `rgb(${bv},${bv},${bv})`;
      bctx.lineWidth = 1.4;
      bctx.globalAlpha = 0.55;
      bctx.beginPath();
      bctx.moveTo(x, y);
      bctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
      bctx.stroke();
    }
  } else {
    const count = variant === 'dense' ? 2300 : variant === 'silver' ? 2000 : 1900;
    for (let i = 0; i < count; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const rx =
        variant === 'silver'
          ? 6 + rand() * 9
          : variant === 'dense'
            ? 3.2 + rand() * 5.2
            : 4 + rand() * 6.5;
      const ry =
        variant === 'silver'
          ? 1.5 + rand() * 2.2
          : variant === 'dense'
            ? 2.2 + rand() * 3.6
            : 2.3 + rand() * 4;
      const ang = rand() * Math.PI * 2;
      const baseLum =
        variant === 'silver'
          ? 148 + Math.floor(rand() * 100)
          : variant === 'dense'
            ? 98 + Math.floor(rand() * 130)
            : 112 + Math.floor(rand() * 128);
      const r = variant === 'silver' ? Math.min(255, baseLum + 4) : Math.max(0, baseLum - 6);
      const g = Math.min(255, baseLum + (variant === 'silver' ? 10 : 14));
      const b = variant === 'silver' ? Math.min(255, baseLum + 2) : Math.max(0, baseLum - 22);

      // Subtle dark inner pocket on some leaves gives rich natural 3D depth without harsh blotches
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(ang);
      if (i % 5 === 0) {
        ctx.fillStyle = 'rgba(28, 42, 22, 0.32)';
        ctx.beginPath();
        ctx.ellipse(1.1, 1.2, rx * 1.05, ry * 1.05, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.globalAlpha = 0.88;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      // Crisp tiny central vein highlight on larger leaves
      if (rx > 5.5) {
        ctx.strokeStyle = 'rgba(255,255,235,0.22)';
        ctx.lineWidth = 0.7;
        ctx.beginPath();
        ctx.moveTo(-rx * 0.65, 0);
        ctx.lineTo(rx * 0.65, 0);
        ctx.stroke();
      }
      ctx.restore();

      const bv = 75 + Math.floor(rand() * 165);
      bctx.save();
      bctx.translate(x, y);
      bctx.rotate(ang);
      bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bctx.globalAlpha = 0.6;
      bctx.beginPath();
      bctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      bctx.fill();
      bctx.restore();
    }
  }

  ctx.globalAlpha = 1;
  bctx.globalAlpha = 1;

  const rep = variant === 'broadleaf' ? 2.5 : variant === 'needle' ? 2.2 : 2.8;
  return [
    finalizeTexture(c, true, anisotropy, rep, rep),
    finalizeTexture(bc, false, anisotropy, rep, rep),
  ];
}

function createStoneTextures(seed: number, anisotropy: number): [THREE.CanvasTexture, THREE.CanvasTexture] {
  const size = 256;
  const rand = mulberry32(seed);
  const [c, ctx] = makeCanvas(size, size);
  const [bc, bctx] = makeCanvas(size, size);

  ctx.fillStyle = '#aba59a';
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#484848';
  bctx.fillRect(0, 0, size, size);

  const rows = 6;
  const rowH = size / rows;
  for (let r = 0; r < rows; r++) {
    let x = (r % 2 === 0 ? 0 : -28);
    while (x < size + 32) {
      const w = 36 + rand() * 34;
      const lum = 158 + Math.floor(rand() * 52);
      const warm = Math.floor(rand() * 16);
      ctx.fillStyle = `rgb(${Math.min(255, lum + warm)},${lum + 4},${Math.max(0, lum - 10)})`;
      ctx.fillRect(x + 2, r * rowH + 2, w - 4, rowH - 4);

      const b = 155 + Math.floor(rand() * 80);
      bctx.fillStyle = `rgb(${b},${b},${b})`;
      bctx.fillRect(x + 2, r * rowH + 2, w - 4, rowH - 4);

      // Subtle stone speck
      for (let s = 0; s < 14; s++) {
        ctx.fillStyle = rand() < 0.5 ? 'rgba(60,55,48,0.12)' : 'rgba(255,250,235,0.12)';
        ctx.fillRect(x + 3 + rand() * (w - 6), r * rowH + 3 + rand() * (rowH - 6), 2, 2);
      }
      x += w;
    }
  }

  return [
    finalizeTexture(c, true, anisotropy),
    finalizeTexture(bc, false, anisotropy),
  ];
}

function createWoodTextures(seed: number, anisotropy: number): [THREE.CanvasTexture, THREE.CanvasTexture] {
  const size = 256;
  const rand = mulberry32(seed);
  const [c, ctx] = makeCanvas(size, size);
  const [bc, bctx] = makeCanvas(size, size);

  ctx.fillStyle = '#a0764a';
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 160; i++) {
    const y = rand() * size;
    const h = 1 + rand() * 3;
    ctx.fillStyle = rand() < 0.5 ? 'rgba(82,53,28,0.22)' : 'rgba(198,158,108,0.20)';
    ctx.fillRect(0, y, size, h);
    const bv = rand() < 0.5 ? 95 : 155;
    bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bctx.globalAlpha = 0.3;
    bctx.fillRect(0, y, size, h);
  }
  bctx.globalAlpha = 1;

  // Plank seams
  for (let p = 1; p < 4; p++) {
    const py = (size / 4) * p;
    ctx.fillStyle = 'rgba(50,32,16,0.45)';
    ctx.fillRect(0, py - 1, size, 2);
    bctx.fillStyle = '#252525';
    bctx.fillRect(0, py - 1, size, 2);
  }

  return [
    finalizeTexture(c, true, anisotropy),
    finalizeTexture(bc, false, anisotropy),
  ];
}

function createGravelTextures(seed: number, anisotropy: number): [THREE.CanvasTexture, THREE.CanvasTexture] {
  const size = 256;
  const rand = mulberry32(seed);
  const [c, ctx] = makeCanvas(size, size);
  const [bc, bctx] = makeCanvas(size, size);

  ctx.fillStyle = '#c8bea8';
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#707070';
  bctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 2400; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 1.2 + rand() * 3.4;
    const l = 150 + Math.floor(rand() * 82);
    ctx.fillStyle = `rgb(${l},${l - 8},${l - 22})`;
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * (0.65 + rand() * 0.4), rand() * Math.PI, 0, Math.PI * 2);
    ctx.fill();

    const bv = 80 + Math.floor(rand() * 155);
    bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bctx.beginPath();
    bctx.ellipse(x, y, r, r * 0.8, rand() * Math.PI, 0, Math.PI * 2);
    bctx.fill();
  }

  return [
    finalizeTexture(c, true, anisotropy),
    finalizeTexture(bc, false, anisotropy),
  ];
}

function createRoofTileTextures(seed: number, anisotropy: number): [THREE.CanvasTexture, THREE.CanvasTexture] {
  const size = 256;
  const rand = mulberry32(seed);
  const [c, ctx] = makeCanvas(size, size);
  const [bc, bctx] = makeCanvas(size, size);

  ctx.fillStyle = '#a44d32';
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#505050';
  bctx.fillRect(0, 0, size, size);

  const cols = 8;
  const rows = 8;
  const cw = size / cols;
  const rh = size / rows;
  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < cols; col++) {
      const x = col * cw;
      const y = r * rh;
      const lum = Math.floor((rand() - 0.5) * 32);
      ctx.fillStyle = `rgb(${Math.min(255, Math.max(0, 174 + lum))},${Math.max(0, 82 + Math.floor(lum * 0.5))},${Math.max(0, 52 + Math.floor(lum * 0.4))})`;
      ctx.fillRect(x + 1, y + 1, cw - 2, rh - 2);
      ctx.fillStyle = 'rgba(255,220,190,0.16)';
      ctx.fillRect(x + 4, y + 2, cw * 0.35, rh - 4);
      ctx.fillStyle = 'rgba(40,18,12,0.28)';
      ctx.fillRect(x, y + rh - 3, cw, 3);

      const grad = bctx.createLinearGradient(x, y, x + cw, y);
      grad.addColorStop(0, '#444444');
      grad.addColorStop(0.5, '#efefef');
      grad.addColorStop(1, '#444444');
      bctx.fillStyle = grad;
      bctx.fillRect(x, y + 1, cw, rh - 2);
    }
  }

  return [
    finalizeTexture(c, true, anisotropy),
    finalizeTexture(bc, false, anisotropy),
  ];
}

function createSoilTextures(seed: number, anisotropy: number): [THREE.CanvasTexture, THREE.CanvasTexture] {
  const size = 256;
  const rand = mulberry32(seed);
  const [c, ctx] = makeCanvas(size, size);
  const [bc, bctx] = makeCanvas(size, size);

  ctx.fillStyle = '#533b2a';
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#707070';
  bctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 1800; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 1 + rand() * 3.5;
    const l = 50 + Math.floor(rand() * 55);
    ctx.fillStyle = `rgb(${l + 18},${l},${Math.max(0, l - 14)})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();

    const bv = 60 + Math.floor(rand() * 140);
    bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bctx.beginPath();
    bctx.arc(x, y, r, 0, Math.PI * 2);
    bctx.fill();
  }

  return [
    finalizeTexture(c, true, anisotropy),
    finalizeTexture(bc, false, anisotropy),
  ];
}

function createContactAoTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 128;
  const [c, ctx] = makeCanvas(size, size);
  const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.04, size / 2, size / 2, size * 0.48);
  grad.addColorStop(0, 'rgba(18, 28, 14, 0.42)');
  grad.addColorStop(0.55, 'rgba(20, 32, 16, 0.18)');
  grad.addColorStop(1, 'rgba(20, 32, 16, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, anisotropy);
  return tex;
}

function createSkyTexture(anisotropy: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 256);
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, '#3e7ec7');
  grad.addColorStop(0.28, '#6da8e4');
  grad.addColorStop(0.49, '#cfe6f7');
  grad.addColorStop(0.54, '#e6f0ee');
  grad.addColorStop(0.62, '#b8cea8');
  grad.addColorStop(1.0, '#789664');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  // Soft wisps of cirrus clouds above the horizon
  const rand = mulberry32(4207);
  for (let i = 0; i < 42; i++) {
    const x = rand() * 512;
    const y = 32 + rand() * 82;
    const rx = 24 + rand() * 68;
    const ry = 5 + rand() * 14;
    const cg = ctx.createRadialGradient(x, y, 2, x, y, rx);
    cg.addColorStop(0, 'rgba(255,255,255,0.28)');
    cg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, ry / rx);
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, anisotropy);
  return tex;
}

export function createOrchardTextureSet(renderer: THREE.WebGLRenderer): OrchardTextureSet {
  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const [lawnMap, lawnBump] = createGrassTextures(101, '#6f9646', '#557b34', '#86ad56', '#9b9659', true, anisotropy);
  const [countrysideMap] = createGrassTextures(202, '#7d9e58', '#688649', '#90af69', '#a59f6a', false, anisotropy);
  const [barkMap, barkBump] = createBarkTextures(303, true, anisotropy);
  const [barkSmoothMap] = createBarkTextures(404, false, anisotropy);
  const barkBirchMap = createBirchBarkTexture(454, anisotropy);
  const [foliageMap, foliageBump] = createFoliageTextures(505, 'broadleaf', anisotropy);
  const [foliageDenseMap, foliageDenseBump] = createFoliageTextures(515, 'dense', anisotropy);
  const [foliageSilverMap, foliageSilverBump] = createFoliageTextures(525, 'silver', anisotropy);
  const [foliageNeedleMap, foliageNeedleBump] = createFoliageTextures(535, 'needle', anisotropy);
  const [stoneMap, stoneBump] = createStoneTextures(606, anisotropy);
  const [woodMap, woodBump] = createWoodTextures(707, anisotropy);
  const [gravelMap, gravelBump] = createGravelTextures(808, anisotropy);
  const [roofTileMap, roofTileBump] = createRoofTileTextures(909, anisotropy);
  const [soilMap, soilBump] = createSoilTextures(1010, anisotropy);
  const contactAoMap = createContactAoTexture(anisotropy);
  const skyMap = createSkyTexture(anisotropy);

  return {
    lawnMap,
    lawnBump,
    countrysideMap,
    barkMap,
    barkBump,
    barkSmoothMap,
    barkBirchMap,
    foliageMap,
    foliageBump,
    foliageDenseMap,
    foliageDenseBump,
    foliageSilverMap,
    foliageSilverBump,
    foliageNeedleMap,
    foliageNeedleBump,
    stoneMap,
    stoneBump,
    woodMap,
    woodBump,
    gravelMap,
    gravelBump,
    roofTileMap,
    roofTileBump,
    soilMap,
    soilBump,
    contactAoMap,
    skyMap,
    dispose: () => {
      [
        lawnMap,
        lawnBump,
        countrysideMap,
        barkMap,
        barkBump,
        barkSmoothMap,
        barkBirchMap,
        foliageMap,
        foliageBump,
        foliageDenseMap,
        foliageDenseBump,
        foliageSilverMap,
        foliageSilverBump,
        foliageNeedleMap,
        foliageNeedleBump,
        stoneMap,
        stoneBump,
        woodMap,
        woodBump,
        gravelMap,
        gravelBump,
        roofTileMap,
        roofTileBump,
        soilMap,
        soilBump,
        contactAoMap,
        skyMap,
      ].forEach((t) => t.dispose());
    },
  };
}

export function createCardinalSprite(label: string, isNorth = false): THREE.Sprite {
  const [canvas, ctx] = makeCanvas(128, 128);
  ctx.fillStyle = isNorth ? 'rgba(185, 28, 28, 0.90)' : 'rgba(41, 37, 36, 0.72)';
  ctx.beginPath();
  ctx.arc(64, 64, 48, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = 'rgba(255,255,255,0.92)';
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 52px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 64, 67);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData.ownedByObject = true;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: true });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(1.8, 1.8, 1);
  return sprite;
}

export function createSpeciesBadgeSprite(label: string, colorHex: string): THREE.Sprite {
  const cleanLabel = (label || 'Arbre').trim();
  const display = cleanLabel.length > 18 ? `${cleanLabel.slice(0, 17)}…` : cleanLabel;
  const w = 320;
  const h = 80;
  const [canvas, ctx] = makeCanvas(w, h);

  ctx.font = 'bold 34px system-ui, -apple-system, sans-serif';
  const textW = Math.min(230, ctx.measureText(display).width);
  const pillW = Math.max(132, textW + 78);
  const pillH = 58;
  const x = (w - pillW) / 2;
  const y = (h - pillH) / 2;
  const r = pillH / 2;

  // Soft shadow backing
  ctx.fillStyle = 'rgba(28, 25, 23, 0.24)';
  ctx.beginPath();
  ctx.roundRect(x, y + 4, pillW, pillH, r);
  ctx.fill();

  // Crisp translucent white badge body
  ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
  ctx.beginPath();
  ctx.roundRect(x, y, pillW, pillH, r);
  ctx.fill();

  ctx.lineWidth = 4.5;
  ctx.strokeStyle = colorHex || '#10b981';
  ctx.stroke();

  // Catalog color dot on left
  ctx.fillStyle = colorHex || '#10b981';
  ctx.beginPath();
  ctx.arc(x + 30, h / 2, 13, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#1c1917';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(display, x + 54, h / 2 + 1, pillW - 72);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData.ownedByObject = true;
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    fog: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(4.0, 1.0, 1);
  sprite.renderOrder = 20;
  return sprite;
}
