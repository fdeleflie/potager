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
  leafSprigBroadleafMap: THREE.CanvasTexture;
  leafSprigDenseMap: THREE.CanvasTexture;
  leafSprigSilverMap: THREE.CanvasTexture;
  leafSprigNeedleMap: THREE.CanvasTexture;
  blossomSprigMap: THREE.CanvasTexture;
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
  sunShadowMap: THREE.CanvasTexture;
  mulchRingMap: THREE.CanvasTexture;
  grassTuftMap: THREE.CanvasTexture;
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
    // Soft organic meadow tone variation instead of rigid artificial stripes
    const bandW = size / 2;
    for (let i = 0; i < 2; i++) {
      const gx = i * bandW + bandW * 0.5;
      const g = ctx.createLinearGradient(i * bandW, 0, (i + 1) * bandW, size);
      g.addColorStop(0, 'rgba(245, 248, 210, 0.028)');
      g.addColorStop(0.5, 'rgba(30, 60, 20, 0.032)');
      g.addColorStop(1, 'rgba(245, 248, 210, 0.025)');
      ctx.fillStyle = g;
      ctx.fillRect(gx - bandW * 0.5, 0, bandW, size);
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

function createLeafSprigAlphaTexture(
  seed: number,
  variant: 'broadleaf' | 'dense' | 'silver' | 'needle',
  anisotropy: number
): THREE.CanvasTexture {
  const size = 256;
  const rand = mulberry32(seed);
  const [c, ctx] = makeCanvas(size, size);
  ctx.clearRect(0, 0, size, size);

  const cx = size * 0.5;
  const cy = size * 0.52;

  const drawPointedLeaf = (
    x: number,
    y: number,
    ang: number,
    len: number,
    wid: number,
    lum: number,
    isSilver: boolean
  ) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang);

    // Subtle petiole stem
    ctx.strokeStyle = 'rgba(122, 108, 76, 0.9)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-len * 0.14, 0);
    ctx.lineTo(len * 0.08, 0);
    ctx.stroke();

    // Pointed leaf silhouette with slight natural asymmetry
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(len * 0.28, -wid * 0.95, len * 0.72, -wid * 0.78, len, 0);
    ctx.bezierCurveTo(len * 0.72, wid * 0.82, len * 0.28, wid * 0.95, 0, 0);
    ctx.closePath();

    const grad = ctx.createLinearGradient(0, -wid * 0.6, len, wid * 0.5);
    const baseR = isSilver ? Math.min(255, lum + 10) : Math.max(0, lum - 10);
    const baseG = Math.min(255, lum + (isSilver ? 16 : 22));
    const baseB = isSilver ? Math.min(255, lum + 6) : Math.max(0, lum - 26);
    const tipR = Math.min(255, baseR + 26);
    const tipG = Math.min(255, baseG + 28);
    const tipB = Math.min(255, baseB + 14);
    grad.addColorStop(0, `rgb(${Math.max(0, baseR - 20)},${Math.max(0, baseG - 18)},${Math.max(0, baseB - 14)})`);
    grad.addColorStop(0.55, `rgb(${baseR},${baseG},${baseB})`);
    grad.addColorStop(1, `rgb(${tipR},${tipG},${tipB})`);
    ctx.fillStyle = grad;
    ctx.fill();

    // Crisp rim & central midrib vein for natural definition
    ctx.strokeStyle = 'rgba(255, 255, 232, 0.26)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(len * 0.08, 0);
    ctx.lineTo(len * 0.86, 0);
    ctx.stroke();

    ctx.restore();
  };

  if (variant === 'needle') {
    // Branching evergreen twigs with dense feathered pine/spruce needle fans
    const branches = 7;
    for (let b = 0; b < branches; b++) {
      const bAng = (b / branches) * Math.PI * 2 + (rand() - 0.5) * 0.35;
      const bLen = 48 + rand() * 34;
      const bx = cx + Math.cos(bAng) * bLen;
      const by = cy + Math.sin(bAng) * bLen;
      ctx.strokeStyle = '#7b6147';
      ctx.lineWidth = 2.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(bx, by);
      ctx.stroke();

      const needlePairs = 26;
      for (let n = 0; n < needlePairs; n++) {
        const t = 0.16 + (n / needlePairs) * 0.84;
        const sx = cx + (bx - cx) * t;
        const sy = cy + (by - cy) * t;
        const side = n % 2 === 0 ? 1 : -1;
        const nAng = bAng + side * (0.42 + rand() * 0.45);
        const nLen = 14 + rand() * 16;
        const lum = 135 + Math.floor(rand() * 95);
        ctx.strokeStyle = `rgb(${Math.max(0, lum - 20)},${Math.min(255, lum + 18)},${Math.max(0, lum - 16)})`;
        ctx.lineWidth = 2.0 + rand() * 1.1;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + Math.cos(nAng) * nLen, sy + Math.sin(nAng) * nLen);
        ctx.stroke();
      }
    }
    // Dense inner needle burst
    for (let i = 0; i < 110; i++) {
      const ang = rand() * Math.PI * 2;
      const r0 = rand() * 36;
      const len = 14 + rand() * 20;
      const lum = 120 + Math.floor(rand() * 105);
      ctx.strokeStyle = `rgb(${Math.max(0, lum - 18)},${Math.min(255, lum + 16)},${Math.max(0, lum - 16)})`;
      ctx.lineWidth = 2.1;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * r0, cy + Math.sin(ang) * r0);
      ctx.lineTo(cx + Math.cos(ang) * (r0 + len), cy + Math.sin(ang) * (r0 + len));
      ctx.stroke();
    }
  } else {
    // Organic woody twiglets radiating from center
    const twigCount = variant === 'dense' ? 6 : 5;
    const twigTips: Array<{ x: number; y: number; ang: number }> = [];
    for (let t = 0; t < twigCount; t++) {
      const ang = (t / twigCount) * Math.PI * 2 + (rand() - 0.5) * 0.4;
      const tLen = 40 + rand() * 26;
      const tx = cx + Math.cos(ang) * tLen;
      const ty = cy + Math.sin(ang) * tLen;
      ctx.strokeStyle = '#6f5940';
      ctx.lineWidth = 2.8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.quadraticCurveTo(
        cx + Math.cos(ang + 0.16) * tLen * 0.55,
        cy + Math.sin(ang + 0.16) * tLen * 0.55,
        tx,
        ty
      );
      ctx.stroke();
      twigTips.push({ x: tx, y: ty, ang });
    }

    const isSilver = variant === 'silver';
    const leafCount = variant === 'dense' ? 54 : variant === 'silver' ? 48 : 38;
    // Back shadowed layer then front sunlit layer so sprig reads with rich foliage depth
    for (let i = 0; i < leafCount; i++) {
      const isFront = i >= leafCount * 0.42;
      const anchor = twigTips[i % twigTips.length];
      const frac = 0.25 + rand() * 0.78;
      const ox = cx + (anchor.x - cx) * frac + (rand() - 0.5) * 28;
      const oy = cy + (anchor.y - cy) * frac + (rand() - 0.5) * 28;
      const distFromCenter = Math.hypot(ox - cx, oy - cy);
      if (distFromCenter > size * 0.34) continue;

      const ang = anchor.ang + (rand() - 0.5) * 2.1;
      const len =
        variant === 'silver'
          ? 24 + rand() * 16
          : variant === 'dense'
            ? 18 + rand() * 13
            : 25 + rand() * 17;
      const wid =
        variant === 'silver'
          ? len * (0.2 + rand() * 0.08)
          : variant === 'dense'
            ? len * (0.42 + rand() * 0.12)
            : len * (0.46 + rand() * 0.14);

      const lum = isFront
        ? (isSilver ? 196 + Math.floor(rand() * 44) : 178 + Math.floor(rand() * 52))
        : (isSilver ? 152 + Math.floor(rand() * 34) : 122 + Math.floor(rand() * 42));
      drawPointedLeaf(ox, oy, ang, len, wid, lum, isSilver);
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, anisotropy);
  tex.needsUpdate = true;
  return tex;
}

function createBlossomSprigAlphaTexture(seed: number, anisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const rand = mulberry32(seed);
  const [c, ctx] = makeCanvas(size, size);
  ctx.clearRect(0, 0, size, size);

  const cx = size * 0.5;
  const cy = size * 0.52;

  // Delicate dark spring twigs
  const twigCount = 6;
  const twigTips: Array<{ x: number; y: number; ang: number }> = [];
  for (let t = 0; t < twigCount; t++) {
    const ang = (t / twigCount) * Math.PI * 2 + (rand() - 0.5) * 0.42;
    const tLen = 44 + rand() * 28;
    const tx = cx + Math.cos(ang) * tLen;
    const ty = cy + Math.sin(ang) * tLen;
    ctx.strokeStyle = '#5f4936';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.quadraticCurveTo(
      cx + Math.cos(ang + 0.14) * tLen * 0.55,
      cy + Math.sin(ang + 0.14) * tLen * 0.55,
      tx,
      ty
    );
    ctx.stroke();
    twigTips.push({ x: tx, y: ty, ang });
  }

  // Fresh young spring bud leaves mixed behind blossoms
  for (let i = 0; i < 18; i++) {
    const anchor = twigTips[i % twigTips.length];
    const frac = 0.25 + rand() * 0.72;
    const lx = cx + (anchor.x - cx) * frac + (rand() - 0.5) * 26;
    const ly = cy + (anchor.y - cy) * frac + (rand() - 0.5) * 26;
    if (Math.hypot(lx - cx, ly - cy) > size * 0.34) continue;
    const ang = anchor.ang + (rand() - 0.5) * 1.8;
    const len = 14 + rand() * 9;
    const wid = len * 0.42;
    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(ang);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(len * 0.3, -wid, len * 0.75, -wid * 0.8, len, 0);
    ctx.bezierCurveTo(len * 0.75, wid * 0.8, len * 0.3, wid, 0, 0);
    ctx.fillStyle = `rgb(${128 + Math.floor(rand() * 30)},${174 + Math.floor(rand() * 30)},${82 + Math.floor(rand() * 20)})`;
    ctx.fill();
    ctx.restore();
  }

  // Clustered 5-petal orchard blossoms (neutral bright ivory-white so material tint controls white vs. rose)
  const blossomCount = 28;
  for (let b = 0; b < blossomCount; b++) {
    const anchor = twigTips[b % twigTips.length];
    const frac = 0.2 + rand() * 0.84;
    const bx = cx + (anchor.x - cx) * frac + (rand() - 0.5) * 32;
    const by = cy + (anchor.y - cy) * frac + (rand() - 0.5) * 32;
    if (Math.hypot(bx - cx, by - cy) > size * 0.35) continue;

    const petalR = 7.5 + rand() * 5.2;
    const rot = rand() * Math.PI * 2;
    const shade = b < 11 ? 226 : 246;

    ctx.save();
    ctx.translate(bx, by);
    ctx.rotate(rot);

    // 5 rounded overlapping petals
    for (let p = 0; p < 5; p++) {
      const pa = (p / 5) * Math.PI * 2;
      const px = Math.cos(pa) * petalR * 0.62;
      const py = Math.sin(pa) * petalR * 0.62;
      const pg = ctx.createRadialGradient(0, 0, 1, px, py, petalR * 0.85);
      pg.addColorStop(0, `rgb(${Math.min(255, shade + 6)},${Math.max(0, shade - 18)},${Math.max(0, shade - 10)})`);
      pg.addColorStop(1, `rgb(${shade},${shade},${shade})`);
      ctx.fillStyle = pg;
      ctx.beginPath();
      ctx.arc(px, py, petalR * 0.56, 0, Math.PI * 2);
      ctx.fill();
    }

    // Warm golden stamen center
    ctx.fillStyle = b < 11 ? '#d8a648' : '#f2c85b';
    ctx.beginPath();
    ctx.arc(0, 0, petalR * 0.24, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, anisotropy);
  tex.needsUpdate = true;
  return tex;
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

function createSunShadowTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 128;
  const rand = mulberry32(1903);
  const [c, ctx] = makeCanvas(size, size);
  const cx = size / 2;
  const cy = size / 2;
  const grad = ctx.createRadialGradient(cx, cy, size * 0.06, cx, cy, size * 0.48);
  grad.addColorStop(0, 'rgba(14, 28, 22, 0.34)');
  grad.addColorStop(0.58, 'rgba(16, 32, 24, 0.24)');
  grad.addColorStop(0.84, 'rgba(18, 34, 26, 0.10)');
  grad.addColorStop(1, 'rgba(18, 34, 26, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Subtle dappled canopy shadow variation
  for (let i = 0; i < 24; i++) {
    const a = rand() * Math.PI * 2;
    const d = rand() * size * 0.28;
    const r = 6 + rand() * 14;
    const dg = ctx.createRadialGradient(cx + Math.cos(a) * d, cy + Math.sin(a) * d, 0, cx + Math.cos(a) * d, cy + Math.sin(a) * d, r);
    dg.addColorStop(0, rand() < 0.55 ? 'rgba(12, 24, 20, 0.14)' : 'rgba(255, 255, 255, 0.05)');
    dg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = dg;
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, anisotropy);
  return tex;
}

function createMulchRingTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const rand = mulberry32(2307);
  const [c, ctx] = makeCanvas(size, size);
  const cx = size / 2;
  const cy = size / 2;

  const baseGrad = ctx.createRadialGradient(cx, cy, size * 0.06, cx, cy, size * 0.46);
  baseGrad.addColorStop(0, 'rgba(72, 50, 34, 0.94)');
  baseGrad.addColorStop(0.58, 'rgba(84, 58, 39, 0.86)');
  baseGrad.addColorStop(0.82, 'rgba(92, 66, 44, 0.48)');
  baseGrad.addColorStop(1, 'rgba(92, 66, 44, 0)');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, size, size);

  // Fine woodchip / compost bark specks fading smoothly toward edge
  for (let i = 0; i < 620; i++) {
    const ang = rand() * Math.PI * 2;
    const rFrac = Math.pow(rand(), 0.65) * 0.43;
    const x = cx + Math.cos(ang) * rFrac * size;
    const y = cy + Math.sin(ang) * rFrac * size;
    const chipW = 2.5 + rand() * 5.5;
    const chipH = 1.2 + rand() * 2.2;
    const alpha = Math.max(0.08, 1 - rFrac / 0.45) * 0.78;
    const tone = 56 + Math.floor(rand() * 58);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rand() * Math.PI);
    ctx.fillStyle = `rgba(${tone + 26},${tone + 6},${Math.max(0, tone - 12)},${alpha})`;
    ctx.fillRect(-chipW / 2, -chipH / 2, chipW, chipH);
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, anisotropy);
  return tex;
}

function createGrassTuftTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 128;
  const rand = mulberry32(3109);
  const [c, ctx] = makeCanvas(size, size);
  ctx.clearRect(0, 0, size, size);

  const bladeCount = 26;
  for (let i = 0; i < bladeCount; i++) {
    const baseX = size * (0.2 + rand() * 0.6);
    const baseY = size * 0.96;
    const tipX = baseX + (baseX - size * 0.5) * 0.55 + (rand() - 0.5) * 28;
    const tipY = size * (0.14 + rand() * 0.36);
    const ctrlX = (baseX + tipX) * 0.5 + (rand() - 0.5) * 14;
    const ctrlY = (baseY + tipY) * 0.5;
    const wBase = 2.8 + rand() * 2.2;

    const grad = ctx.createLinearGradient(baseX, baseY, tipX, tipY);
    const shade = 92 + Math.floor(rand() * 68);
    grad.addColorStop(0, `rgb(${Math.max(0, shade - 35)},${Math.max(0, shade - 8)},${Math.max(0, shade - 45)})`);
    grad.addColorStop(0.65, `rgb(${shade},${Math.min(255, shade + 34)},${Math.max(0, shade - 28)})`);
    grad.addColorStop(1, `rgb(${Math.min(255, shade + 38)},${Math.min(255, shade + 56)},${Math.max(0, shade - 8)})`);

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(baseX - wBase * 0.5, baseY);
    ctx.quadraticCurveTo(ctrlX - wBase * 0.25, ctrlY, tipX, tipY);
    ctx.quadraticCurveTo(ctrlX + wBase * 0.25, ctrlY, baseX + wBase * 0.5, baseY);
    ctx.closePath();
    ctx.fill();
  }

  // Occasional subtle wildflower dot near tips
  for (let f = 0; f < 3; f++) {
    const fx = size * (0.28 + rand() * 0.44);
    const fy = size * (0.24 + rand() * 0.28);
    ctx.fillStyle = f === 0 ? 'rgba(252, 248, 224, 0.94)' : 'rgba(246, 212, 86, 0.92)';
    ctx.beginPath();
    ctx.arc(fx, fy, 3.2 + rand() * 1.4, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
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
  const leafSprigBroadleafMap = createLeafSprigAlphaTexture(545, 'broadleaf', anisotropy);
  const leafSprigDenseMap = createLeafSprigAlphaTexture(555, 'dense', anisotropy);
  const leafSprigSilverMap = createLeafSprigAlphaTexture(565, 'silver', anisotropy);
  const leafSprigNeedleMap = createLeafSprigAlphaTexture(575, 'needle', anisotropy);
  const blossomSprigMap = createBlossomSprigAlphaTexture(585, anisotropy);
  const [stoneMap, stoneBump] = createStoneTextures(606, anisotropy);
  const [woodMap, woodBump] = createWoodTextures(707, anisotropy);
  const [gravelMap, gravelBump] = createGravelTextures(808, anisotropy);
  const [roofTileMap, roofTileBump] = createRoofTileTextures(909, anisotropy);
  const [soilMap, soilBump] = createSoilTextures(1010, anisotropy);
  const contactAoMap = createContactAoTexture(anisotropy);
  const sunShadowMap = createSunShadowTexture(anisotropy);
  const mulchRingMap = createMulchRingTexture(anisotropy);
  const grassTuftMap = createGrassTuftTexture(anisotropy);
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
    leafSprigBroadleafMap,
    leafSprigDenseMap,
    leafSprigSilverMap,
    leafSprigNeedleMap,
    blossomSprigMap,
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
    sunShadowMap,
    mulchRingMap,
    grassTuftMap,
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
        leafSprigBroadleafMap,
        leafSprigDenseMap,
        leafSprigSilverMap,
        leafSprigNeedleMap,
        blossomSprigMap,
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
        sunShadowMap,
        mulchRingMap,
        grassTuftMap,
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

export function createBadgeVisualMaterial(
  primaryLabel: string,
  colorHex: string,
  secondaryLabel?: string
): { material: THREE.SpriteMaterial; scaleX: number; scaleY: number; normW: number; normH: number } {
  const cleanPrimary = (primaryLabel || 'Arbre').trim();
  const displayPrimary = cleanPrimary.length > 21 ? `${cleanPrimary.slice(0, 20)}…` : cleanPrimary;
  const cleanSecondary = (secondaryLabel || '').trim();
  const displaySecondary =
    cleanSecondary.length > 24 ? `${cleanSecondary.slice(0, 23)}…` : cleanSecondary;
  const hasTwoLines = Boolean(displaySecondary);

  const w = 360;
  const h = hasTwoLines ? 108 : 80;
  const [canvas, ctx] = makeCanvas(w, h);

  ctx.font = 'bold 32px system-ui, -apple-system, sans-serif';
  const w1 = Math.min(270, ctx.measureText(displayPrimary).width);
  let w2 = 0;
  if (hasTwoLines) {
    ctx.font = '600 24px system-ui, -apple-system, sans-serif';
    w2 = Math.min(270, ctx.measureText(displaySecondary).width);
  }
  const textW = Math.max(w1, w2);
  const pillW = Math.max(140, Math.min(w - 16, textW + 78));
  const pillH = hasTwoLines ? 86 : 58;
  const x = (w - pillW) / 2;
  const y = (h - pillH) / 2;
  const r = hasTwoLines ? 26 : pillH / 2;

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

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';

  if (hasTwoLines) {
    ctx.font = 'bold 30px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = '#1c1917';
    ctx.fillText(displayPrimary, x + 54, h / 2 - 15, pillW - 72);

    ctx.font = '600 24px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = '#065f46';
    ctx.fillText(displaySecondary, x + 54, h / 2 + 17, pillW - 72);
  } else {
    ctx.font = 'bold 32px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = '#1c1917';
    ctx.fillText(displayPrimary, x + 54, h / 2 + 1, pillW - 72);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData.ownedByObject = true;
  const material = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    fog: false,
  });

  const baseScaleX = 3.8;
  return {
    material,
    scaleX: baseScaleX,
    scaleY: baseScaleX * (h / w),
    normW: pillW / w,
    normH: pillH / h,
  };
}

export function createSpeciesBadgeSprite(label: string, colorHex: string): THREE.Sprite {
  const { material, scaleX, scaleY, normW, normH } = createBadgeVisualMaterial(label, colorHex);
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(scaleX, scaleY, 1);
  sprite.userData.baseScaleX = scaleX;
  sprite.userData.baseScaleY = scaleY;
  sprite.userData.normW = normW;
  sprite.userData.normH = normH;
  sprite.renderOrder = 20;
  return sprite;
}
