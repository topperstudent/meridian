import * as THREE from 'three';

function drawCinemaBackdrop(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  title: string,
  primaryHex: string,
  secondaryHex: string,
  label: string
) {
  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, '#09060d');
  bg.addColorStop(0.5, '#1d0d16');
  bg.addColorStop(1, '#080b14');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  const glow = ctx.createRadialGradient(w * 0.5, h * 0.46, 30, w * 0.5, h * 0.46, w * 0.45);
  glow.addColorStop(0, primaryHex + 'd0');
  glow.addColorStop(0.4, secondaryHex + '55');
  glow.addColorStop(1, 'rgba(7, 10, 18, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);

  const flare = ctx.createLinearGradient(w * 0.08, h * 0.46, w * 0.92, h * 0.46);
  flare.addColorStop(0, 'rgba(255,255,255,0)');
  flare.addColorStop(0.5, 'rgba(255,244,214,0.72)');
  flare.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = flare;
  ctx.fillRect(w * 0.08, h * 0.46 - 2, w * 0.84, 4);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
  ctx.font = `700 ${Math.round(w * 0.068)}px Outfit, system-ui, sans-serif`;
  ctx.fillText(title.toUpperCase(), w * 0.5, h * 0.44);

  ctx.fillStyle = 'rgba(255, 232, 185, 0.88)';
  ctx.font = `600 ${Math.round(w * 0.022)}px "JetBrains Mono", monospace`;
  ctx.fillText(label, w * 0.5, h * 0.58);
}

export function createCinemaScreenTexture(
  title: string,
  primaryHex: string,
  secondaryHex: string,
  label: string,
  maxAnisotropy: number,
  posterUrl?: string,
  onImageLoaded?: () => void
): THREE.CanvasTexture {
  const cw = 1280;
  const ch = 640;
  const w = 2048;
  const h = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(cw / w, ch / h);

  drawCinemaBackdrop(ctx, w, h, title, primaryHex, secondaryHex, label);

  ctx.fillStyle = '#040509';
  ctx.fillRect(0, 0, w, 76);
  ctx.fillRect(0, h - 76, w, 76);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;

  if (posterUrl) {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      ctx.fillStyle = '#05060b';
      ctx.fillRect(0, 0, w, h);

      const innerH = h - 152;
      const scale = Math.max(w / img.width, innerH / img.height);
      const drawW = img.width * scale;
      const drawH = img.height * scale;
      const dx = (w - drawW) * 0.5;
      const dy = 76 + (innerH - drawH) * 0.5;

      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 76, w, innerH);
      ctx.clip();
      ctx.drawImage(img, dx, dy, drawW, drawH);

      const vig = ctx.createLinearGradient(0, 76, 0, h - 76);
      vig.addColorStop(0, 'rgba(5,6,11,0.34)');
      vig.addColorStop(0.55, 'rgba(5,6,11,0.1)');
      vig.addColorStop(1, 'rgba(5,6,11,0.74)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 76, w, innerH);
      ctx.restore();

      ctx.fillStyle = '#040509';
      ctx.fillRect(0, 0, w, 76);
      ctx.fillRect(0, h - 76, w, 76);

      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';
      ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
      ctx.font = '700 68px Outfit, system-ui, sans-serif';
      ctx.fillText(title.toUpperCase(), 72, h - 134);

      ctx.fillStyle = 'rgba(251, 191, 36, 0.92)';
      ctx.font = '600 28px "JetBrains Mono", monospace';
      ctx.fillText(label, 74, h - 98);

      tex.needsUpdate = true;
      onImageLoaded?.();
    };
    img.src = posterUrl;
  }

  return tex;
}

export function createCinemaCarpetTexture(
  maxAnisotropy: number,
  baseHex = '#160d14',
  weaveRgba = 'rgba(190, 18, 60, 0.16)'
): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = weaveRgba;
  ctx.lineWidth = 2;
  const step = 32;
  for (let y = -size; y < size * 2; y += step) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y + size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(size, y);
    ctx.lineTo(0, y + size);
    ctx.stroke();
  }

  ctx.fillStyle = 'rgba(245, 158, 11, 0.09)';
  for (let y = 16; y < size; y += 32) {
    for (let x = 16; x < size; x += 32) {
      ctx.fillRect(x - 1, y - 1, 3, 3);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 8);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createExitSignTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 96;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#052e16';
  ctx.fillRect(0, 0, 256, 96);
  ctx.strokeStyle = '#4ade80';
  ctx.lineWidth = 6;
  ctx.strokeRect(4, 4, 248, 88);

  ctx.fillStyle = '#86efac';
  ctx.font = '700 44px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('EXIT', 128, 50);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createCricketOutfieldTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const cx = size / 2;
  const cy = size / 2;

  ctx.fillStyle = '#15803d';
  ctx.fillRect(0, 0, size, size);

  // Crisp alternating radial grass mowing bands
  const slices = 32;
  for (let i = 0; i < slices; i++) {
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, size * 0.52, (i / slices) * Math.PI * 2, ((i + 1) / slices) * Math.PI * 2);
    ctx.closePath();
    ctx.fillStyle = i % 2 === 0 ? '#16a34a' : '#15803d';
    ctx.fill();
  }

  // Concentric circular grass cut sheen
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.04)';
  ctx.lineWidth = 22;
  for (let r = 110; r < 490; r += 44) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Outer boundary rope & 30-yard fielding circle
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.95)';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(cx, cy, 468, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(cx, cy, 224, 0, Math.PI * 2);
  ctx.stroke();

  // Center wicket square (active 22-yard pitch + side practice strips)
  ctx.fillStyle = '#a7b86f';
  ctx.fillRect(cx - 46, cy - 84, 92, 168);
  ctx.fillStyle = '#c8ad7f';
  ctx.fillRect(cx - 26, cy - 84, 52, 168);
  ctx.fillStyle = '#d8c296';
  ctx.fillRect(cx - 12, cy - 84, 24, 168);

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.94)';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(cx - 12, cy - 68, 24, 136);
  // Popping creases top & bottom
  ctx.beginPath();
  ctx.moveTo(cx - 22, cy - 52);
  ctx.lineTo(cx + 22, cy - 52);
  ctx.moveTo(cx - 22, cy + 52);
  ctx.lineTo(cx + 22, cy + 52);
  ctx.stroke();

  // Subtle crease guard lines & sightline wear
  ctx.fillStyle = 'rgba(139, 92, 42, 0.14)';
  ctx.fillRect(cx - 9, cy - 62, 18, 22);
  ctx.fillRect(cx - 9, cy + 40, 18, 22);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createDaylightSkyTexture(): THREE.CanvasTexture {
  const w = 1536;
  const h = 768;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#0a52b8');
  grad.addColorStop(0.28, '#1777de');
  grad.addColorStop(0.58, '#46a8f5');
  grad.addColorStop(0.84, '#95d6ff');
  grad.addColorStop(1, '#d9f2ff');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Crisp cel-shaded anime cumulus cloud clusters with flat bases & cool shadow undersides
  const drawAnimeCloud = (cx: number, cy: number, scale: number) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);

    // Cool periwinkle shadow belly
    ctx.fillStyle = '#c4daf7';
    ctx.beginPath();
    ctx.roundRect(-125, 4, 250, 32, 16);
    ctx.fill();

    // Main bright sunlit white puffs
    ctx.fillStyle = '#ffffff';
    const puffs: Array<[number, number, number, number]> = [
      [-86, 4, 48, 34],
      [-34, -18, 58, 46],
      [24, -28, 66, 54],
      [78, -6, 50, 38],
      [110, 10, 34, 24],
    ];
    for (const [px, py, rx, ry] of puffs) {
      ctx.beginPath();
      ctx.ellipse(px, py, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Sharp flat cloud base cutout
    ctx.fillStyle = '#dbeafe';
    ctx.beginPath();
    ctx.roundRect(-128, 16, 256, 22, 11);
    ctx.fill();

    ctx.restore();
  };

  drawAnimeCloud(190, 290, 1.05);
  drawAnimeCloud(520, 245, 1.25);
  drawAnimeCloud(880, 275, 0.95);
  drawAnimeCloud(1220, 235, 1.32);
  drawAnimeCloud(1460, 300, 0.85);
  drawAnimeCloud(360, 345, 0.72);
  drawAnimeCloud(1030, 335, 0.78);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createNightAnimeSkyTexture(): THREE.CanvasTexture {
  const w = 1536;
  const h = 768;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#050b1c');
  grad.addColorStop(0.32, '#0b1a3b');
  grad.addColorStop(0.65, '#153468');
  grad.addColorStop(0.88, '#235391');
  grad.addColorStop(1, '#316cb2');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Diagonal anime Milky Way glow band
  ctx.save();
  ctx.translate(w * 0.52, h * 0.28);
  ctx.rotate(-0.42);
  const mw = ctx.createLinearGradient(0, -90, 0, 90);
  mw.addColorStop(0, 'rgba(96, 165, 250, 0)');
  mw.addColorStop(0.5, 'rgba(147, 197, 253, 0.2)');
  mw.addColorStop(1, 'rgba(96, 165, 250, 0)');
  ctx.fillStyle = mw;
  ctx.fillRect(-w, -90, w * 2, 180);
  ctx.restore();

  // Crisp deterministic starry field
  let seed = 48271;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 420; i++) {
    const sx = rand() * w;
    const sy = rand() * (h * 0.72);
    const r = rand() < 0.14 ? 2.1 : rand() < 0.4 ? 1.4 : 0.9;
    ctx.fillStyle = rand() < 0.25 ? 'rgba(254, 240, 138, 0.88)' : 'rgba(224, 242, 254, 0.92)';
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Rim-lit dark indigo anime clouds near stadium horizon
  const drawNightCloud = (cx: number, cy: number, scale: number) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);

    ctx.fillStyle = 'rgba(191, 219, 254, 0.36)';
    ctx.beginPath();
    ctx.ellipse(0, -10, 96, 36, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(-55, 2, 58, 26, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(58, 0, 62, 28, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#122243';
    ctx.beginPath();
    ctx.ellipse(0, -4, 92, 34, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(-52, 6, 56, 24, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(56, 4, 60, 26, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  drawNightCloud(240, 320, 1.15);
  drawNightCloud(620, 290, 0.95);
  drawNightCloud(960, 325, 1.2);
  drawNightCloud(1320, 295, 1.05);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createRunningTrackRingTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;

  ctx.fillStyle = '#e05319';
  ctx.fillRect(0, 0, size, size);

  // Subtle concentric terracotta anime track tonal bands + crisp white lanes
  const bands = [
    { r: 500, w: 22, color: '#d64812' },
    { r: 480, w: 20, color: '#e65b1f' },
    { r: 460, w: 20, color: '#dc4e16' },
    { r: 440, w: 20, color: '#e65b1f' },
  ];
  for (const b of bands) {
    ctx.strokeStyle = b.color;
    ctx.lineWidth = b.w;
    ctx.beginPath();
    ctx.arc(cx, cy, b.r, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.94)';
  ctx.lineWidth = 3.5;
  for (const r of [436, 454, 472, 490, 508]) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Subtle lane tick marks around track oval
  ctx.lineWidth = 2.5;
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 436, cy + Math.sin(a) * 436);
    ctx.lineTo(cx + Math.cos(a) * 508, cy + Math.sin(a) * 508);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createCinemaHeaderTexture(
  maxAnisotropy: number,
  brandTitle: string,
  badgeText: string,
  bgColor = '#1e3a5f',
  accentColor = '#38bdf8'
): THREE.CanvasTexture {
  const w = 1024;
  const h = 192;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = 'rgba(255,255,255,0.06)';
  for (let x = 0; x < w; x += 128) {
    ctx.fillRect(x, 0, 2, h);
  }

  ctx.fillStyle = accentColor;
  ctx.fillRect(0, h - 6, w, 6);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f8fafc';
  ctx.font = '800 54px Outfit, system-ui, sans-serif';
  ctx.fillText(brandTitle.toUpperCase().slice(0, 22), 54, h * 0.5);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#fde68a';
  ctx.font = '800 44px "JetBrains Mono", monospace';
  ctx.fillText(badgeText.toUpperCase().slice(0, 14), w - 54, h * 0.5);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}


export function createFootballPitchTexture(
  maxAnisotropy: number,
  stripeDark = '#14532d',
  stripeLight = '#15803d'
): THREE.CanvasTexture {
  const cw = 1280;
  const ch = 850;
  const w = 2048;
  const h = 1360;
  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(cw / w, ch / h);

  const stripeCount = 18;
  const stripeW = w / stripeCount;
  for (let i = 0; i < stripeCount; i++) {
    ctx.fillStyle = i % 2 === 0 ? stripeDark : stripeLight;
    ctx.fillRect(i * stripeW, 0, stripeW + 1, h);
  }

  // Subtle cross-cut turf pattern & wear around goalmouths
  ctx.fillStyle = 'rgba(255, 255, 255, 0.028)';
  for (let j = 0; j < 10; j += 2) {
    ctx.fillRect(0, (j * h) / 10, w, h / 10);
  }

  ctx.fillStyle = 'rgba(0, 0, 0, 0.045)';
  for (let y = 0; y < h; y += 8) {
    ctx.fillRect(0, y, w, 2);
  }

  const padX = 108;
  const padY = 88;
  const fieldW = w - padX * 2;
  const fieldH = h - padY * 2;
  const cx = w / 2;
  const cy = h / 2;

  ctx.strokeStyle = 'rgba(248, 250, 252, 0.96)';
  ctx.fillStyle = 'rgba(248, 250, 252, 0.96)';
  ctx.lineWidth = 7;

  ctx.strokeRect(padX, padY, fieldW, fieldH);

  ctx.beginPath();
  ctx.moveTo(cx, padY);
  ctx.lineTo(cx, padY + fieldH);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, 152, 0, Math.PI * 2);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, 10, 0, Math.PI * 2);
  ctx.fill();

  const penW = 264;
  const penH = 620;
  const goalW = 96;
  const goalH = 296;

  ctx.strokeRect(padX, cy - penH / 2, penW, penH);
  ctx.strokeRect(padX, cy - goalH / 2, goalW, goalH);
  ctx.beginPath();
  ctx.arc(padX + 184, cy, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(padX + 184, cy, 144, -0.64, 0.64);
  ctx.stroke();

  ctx.strokeRect(padX + fieldW - penW, cy - penH / 2, penW, penH);
  ctx.strokeRect(padX + fieldW - goalW, cy - goalH / 2, goalW, goalH);
  ctx.beginPath();
  ctx.arc(padX + fieldW - 184, cy, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(padX + fieldW - 184, cy, 144, Math.PI - 0.64, Math.PI + 0.64);
  ctx.stroke();

  const cr = 36;
  ctx.beginPath();
  ctx.arc(padX, padY, cr, 0, Math.PI / 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(padX + fieldW, padY, cr, Math.PI / 2, Math.PI);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(padX + fieldW, padY + fieldH, cr, Math.PI, Math.PI * 1.5);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(padX, padY + fieldH, cr, Math.PI * 1.5, Math.PI * 2);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createStadiumApronTexture(
  maxAnisotropy: number,
  trackAccent = 'rgba(56, 189, 248, 0.12)'
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0b131e';
  ctx.fillRect(0, 0, 1024, 1024);

  // Subtle athletic synthetic turf perimeter & lane markings
  ctx.strokeStyle = trackAccent;
  ctx.lineWidth = 3;
  for (let i = 0; i < 6; i++) {
    const pad = 210 - i * 18;
    ctx.strokeRect(pad, pad, 1024 - pad * 2, 1024 - pad * 2);
  }

  ctx.fillStyle = 'rgba(255, 255, 255, 0.02)';
  for (let y = 0; y < 1024; y += 12) {
    ctx.fillRect(0, y, 1024, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createGoalNetTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, size, size);
  ctx.strokeStyle = 'rgba(241, 245, 249, 0.65)';
  ctx.lineWidth = 2;
  const step = 16;
  for (let i = 0; i <= size; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 3);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createLedBoardTexture(
  maxAnisotropy: number,
  bannerText: string,
  homeColor = '#0284c7',
  awayColor = '#991b1b'
): THREE.CanvasTexture {
  const w = 1024;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, w, 0);
  grad.addColorStop(0, homeColor);
  grad.addColorStop(0.5, '#0f172a');
  grad.addColorStop(1, awayColor);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(0, 0, w, 8);
  ctx.fillRect(0, h - 8, w, 8);

  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 34px Outfit, system-ui, sans-serif';
  ctx.fillText(bannerText, w / 2, h / 2);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createMatchScoreboardTexture(
  maxAnisotropy: number,
  options: {
    competition: string;
    homeShort: string;
    awayShort: string;
    homeColor: string;
    awayColor: string;
    kickoff: string;
    groundLine: string;
  }
): THREE.CanvasTexture {
  const w = 1024;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, '#090e1a');
  bg.addColorStop(0.5, '#111827');
  bg.addColorStop(1, '#090e1a');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(0, 0, w, 12);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fbbf24';
  ctx.font = '700 28px "JetBrains Mono", monospace';
  ctx.fillText(options.competition, w / 2, 68);

  // Team crest blocks
  ctx.fillStyle = options.homeColor;
  ctx.fillRect(108, 148, 220, 144);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 66px Outfit, system-ui, sans-serif';
  ctx.fillText(options.homeShort, 218, 220);

  ctx.fillStyle = options.awayColor;
  ctx.fillRect(w - 328, 148, 220, 144);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(options.awayShort, w - 218, 220);

  // Center VS & Kickoff block
  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 72px "JetBrains Mono", monospace';
  ctx.fillText('0  -  0', w / 2, 214);

  ctx.fillStyle = '#38bdf8';
  ctx.font = '600 28px "JetBrains Mono", monospace';
  ctx.fillText(options.kickoff, w / 2, 286);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 26px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(options.groundLine, w / 2, 422);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createArenaFloorTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0b101b';
  ctx.fillRect(0, 0, 1024, 1024);

  const cx = 512;
  const cy = 512;
  const grad = ctx.createRadialGradient(cx, cy, 40, cx, cy, 480);
  grad.addColorStop(0, 'rgba(14, 165, 233, 0.2)');
  grad.addColorStop(0.45, 'rgba(30, 58, 138, 0.08)');
  grad.addColorStop(1, 'rgba(7, 10, 18, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 1024);

  ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
  ctx.lineWidth = 2;
  for (let r = 80; r <= 480; r += 64) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 60, cy + Math.sin(a) * 60);
    ctx.lineTo(cx + Math.cos(a) * 500, cy + Math.sin(a) * 500);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createStageScreenTexture(
  maxAnisotropy: number,
  title = 'MERIDIAN PHILHARMONIC',
  subtitle = 'LIVE IN CONCERT'
): THREE.CanvasTexture {
  const cw = 1280;
  const ch = 640;
  const w = 2048;
  const h = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(cw / w, ch / h);

  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, '#090d1a');
  bg.addColorStop(0.5, '#0f1c3d');
  bg.addColorStop(1, '#090d1a');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  const glow = ctx.createRadialGradient(w * 0.5, h * 0.5, 40, w * 0.5, h * 0.5, w * 0.42);
  glow.addColorStop(0, 'rgba(245, 158, 11, 0.78)');
  glow.addColorStop(0.35, 'rgba(14, 165, 233, 0.48)');
  glow.addColorStop(1, 'rgba(9, 13, 26, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);

  for (let i = 0; i < 6; i++) {
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(56, 189, 248, 0.6)' : 'rgba(251, 191, 36, 0.55)';
    ctx.lineWidth = 7 - i * 0.8;
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.52, 140 + i * 95, Math.PI * 0.9, Math.PI * 2.1);
    ctx.stroke();
  }

  for (let x = 140; x < w - 140; x += 38) {
    const dist = Math.abs(x - w * 0.5) / (w * 0.42);
    const barH = (1 - dist * 0.75) * (180 + Math.sin(x * 0.04) * 110);
    ctx.fillStyle = Math.abs(x - w * 0.5) < 300 ? 'rgba(251, 191, 36, 0.72)' : 'rgba(56, 189, 248, 0.52)';
    ctx.fillRect(x, h * 0.82 - barH, 18, barH);
  }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
  ctx.font = '700 70px Outfit, system-ui, sans-serif';
  ctx.fillText(title.toUpperCase(), w * 0.5, h * 0.46);

  ctx.fillStyle = 'rgba(251, 191, 36, 0.9)';
  ctx.font = '600 28px "JetBrains Mono", monospace';
  ctx.fillText(subtitle.toUpperCase(), w * 0.5, h * 0.56);

  ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
  for (let y = 0; y < h; y += 10) {
    ctx.fillRect(0, y, w, 3);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createBasketballCourtTexture(
  maxAnisotropy: number,
  homeColor = '#0284c7',
  awayColor = '#ea580c',
  groundLabel = 'MERIDIAN HOOPS ARENA'
): THREE.CanvasTexture {
  const cw = 1152;
  const ch = 630;
  const w = 2048;
  const h = 1120;
  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(cw / w, ch / h);

  // Dark painted apron border around hardwood
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, w, h);

  const padX = 110;
  const padY = 82;
  const courtW = w - padX * 2;
  const courtH = h - padY * 2;

  // Glossy maple hardwood planks
  const woodPalette = ['#d89d58', '#cf9149', '#dfad6d', '#c98740', '#d59952'];
  const stripH = 38;
  ctx.save();
  ctx.beginPath();
  ctx.rect(padX, padY, courtW, courtH);
  ctx.clip();

  for (let y = padY, row = 0; y < padY + courtH; y += stripH, row++) {
    let x = padX - ((row * 97) % 240);
    let col = row * 3;
    while (x < padX + courtW) {
      const plankW = 210 + ((col * 67) % 130);
      ctx.fillStyle = woodPalette[(row + col) % woodPalette.length];
      ctx.fillRect(x, y, plankW + 1, stripH + 1);
      ctx.strokeStyle = 'rgba(110, 58, 16, 0.22)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x, y, plankW, stripH);
      x += plankW;
      col++;
    }
  }

  // Painted keys (left & right)
  const keyW = 335;
  const keyH = 280;
  const cy = h / 2;
  const cx = w / 2;

  ctx.fillStyle = homeColor + 'cc';
  ctx.fillRect(padX, cy - keyH / 2, keyW, keyH);
  ctx.fillStyle = awayColor + 'cc';
  ctx.fillRect(padX + courtW - keyW, cy - keyH / 2, keyW, keyH);

  // Subtle center hardwood polish sheen
  const sheen = ctx.createRadialGradient(cx, cy, 40, cx, cy, courtW * 0.55);
  sheen.addColorStop(0, 'rgba(255, 248, 225, 0.22)');
  sheen.addColorStop(0.55, 'rgba(255, 244, 214, 0.05)');
  sheen.addColorStop(1, 'rgba(0, 0, 0, 0.14)');
  ctx.fillStyle = sheen;
  ctx.fillRect(padX, padY, courtW, courtH);

  // Center circle emblem
  ctx.fillStyle = homeColor;
  ctx.beginPath();
  ctx.arc(cx, cy, 128, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = awayColor;
  ctx.beginPath();
  ctx.arc(cx, cy, 128, -Math.PI / 2, Math.PI / 2);
  ctx.fill();

  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(cx, cy, 98, 0, Math.PI * 2);
  ctx.fill();

  // Outer painted rim accent
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.94)';
  ctx.lineWidth = 7;
  ctx.strokeRect(padX, padY, courtW, courtH);

  // Half-court line
  ctx.beginPath();
  ctx.moveTo(cx, padY);
  ctx.lineTo(cx, padY + courtH);
  ctx.stroke();

  // Center jump circle rings
  ctx.beginPath();
  ctx.arc(cx, cy, 128, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, 46, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 54px Outfit, system-ui, sans-serif';
  ctx.fillText('M', cx, cy + 2);

  // Left & Right Key outlines, FT circles, & 3-point arcs
  const hoopOffset = 94;
  const threePtR = 395;
  const cornerY = 74;

  // Left side
  ctx.strokeRect(padX, cy - keyH / 2, keyW, keyH);
  ctx.beginPath();
  ctx.arc(padX + keyW, cy, 108, -Math.PI / 2, Math.PI / 2);
  ctx.stroke();
  ctx.save();
  ctx.setLineDash([14, 12]);
  ctx.beginPath();
  ctx.arc(padX + keyW, cy, 108, Math.PI / 2, (Math.PI * 3) / 2);
  ctx.stroke();
  ctx.restore();
  ctx.beginPath();
  ctx.moveTo(padX, padY + cornerY);
  ctx.lineTo(padX + 195, padY + cornerY);
  ctx.arc(padX + hoopOffset, cy, threePtR, -1.16, 1.16);
  ctx.lineTo(padX, padY + courtH - cornerY);
  ctx.stroke();

  // Right side
  ctx.strokeRect(padX + courtW - keyW, cy - keyH / 2, keyW, keyH);
  ctx.beginPath();
  ctx.arc(padX + courtW - keyW, cy, 108, Math.PI / 2, (Math.PI * 3) / 2);
  ctx.stroke();
  ctx.save();
  ctx.setLineDash([14, 12]);
  ctx.beginPath();
  ctx.arc(padX + courtW - keyW, cy, 108, -Math.PI / 2, Math.PI / 2);
  ctx.stroke();
  ctx.restore();
  ctx.beginPath();
  ctx.moveTo(padX + courtW, padY + cornerY);
  ctx.lineTo(padX + courtW - 195, padY + cornerY);
  ctx.arc(padX + courtW - hoopOffset, cy, threePtR, Math.PI - 1.16, Math.PI + 1.16);
  ctx.lineTo(padX + courtW, padY + courtH - cornerY);
  ctx.stroke();

  ctx.restore();

  // Baseline apron branding
  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 28px "JetBrains Mono", monospace';
  ctx.fillText(groundLabel.toUpperCase().slice(0, 38), cx, padY / 2);
  ctx.fillText('PRO HARDWOOD SERIES · 4D COURTSIDE', cx, h - padY / 2);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createTennisCourtTexture(
  maxAnisotropy: number,
  surface: 'hard_blue' | 'clay' | 'grass' = 'hard_blue',
  groundLabel = 'MERIDIAN GRAND SLAM'
): THREE.CanvasTexture {
  const cw = 1280;
  const ch = 700;
  const w = 2048;
  const h = 1120;
  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(cw / w, ch / h);

  const outerColor =
    surface === 'clay' ? '#7c2d12' : surface === 'grass' ? '#14532d' : '#163c6e';
  const innerColor =
    surface === 'clay' ? '#c2410c' : surface === 'grass' ? '#16803c' : '#2563eb';

  ctx.fillStyle = outerColor;
  ctx.fillRect(0, 0, w, h);

  // Subtle surface grain
  ctx.fillStyle = 'rgba(255,255,255,0.025)';
  for (let y = 0; y < h; y += 8) {
    ctx.fillRect(0, y, w, 2);
  }

  const padX = 240;
  const padY = 175;
  const courtW = w - padX * 2;
  const courtH = h - padY * 2;
  const alleyH = 98;
  const svcW = courtW * 0.27;
  const cx = w / 2;
  const cy = h / 2;

  ctx.fillStyle = innerColor;
  ctx.fillRect(padX, padY, courtW, courtH);

  ctx.strokeStyle = 'rgba(248, 250, 252, 0.96)';
  ctx.lineWidth = 7;

  // Outer doubles lines
  ctx.strokeRect(padX, padY, courtW, courtH);
  // Singles lines
  ctx.beginPath();
  ctx.moveTo(padX, padY + alleyH);
  ctx.lineTo(padX + courtW, padY + alleyH);
  ctx.moveTo(padX, padY + courtH - alleyH);
  ctx.lineTo(padX + courtW, padY + courtH - alleyH);
  // Center net line
  ctx.moveTo(cx, padY - 12);
  ctx.lineTo(cx, padY + courtH + 12);
  // Service lines
  ctx.moveTo(cx - svcW, padY + alleyH);
  ctx.lineTo(cx - svcW, padY + courtH - alleyH);
  ctx.moveTo(cx + svcW, padY + alleyH);
  ctx.lineTo(cx + svcW, padY + courtH - alleyH);
  // Center service line
  ctx.moveTo(cx - svcW, cy);
  ctx.lineTo(cx + svcW, cy);
  // Center baseline ticks
  ctx.moveTo(padX, cy);
  ctx.lineTo(padX + 24, cy);
  ctx.moveTo(padX + courtW - 24, cy);
  ctx.lineTo(padX + courtW, cy);
  ctx.stroke();

  ctx.fillStyle = 'rgba(248, 250, 252, 0.85)';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 28px "JetBrains Mono", monospace';
  ctx.fillText(groundLabel.toUpperCase().slice(0, 36), cx, padY * 0.5);
  ctx.fillText('MERIDIAN TENNIS STADIUM · CENTER COURT', cx, h - padY * 0.5);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createBadmintonCourtTexture(
  maxAnisotropy: number,
  groundLabel = 'MERIDIAN SHUTTLE ARENA'
): THREE.CanvasTexture {
  const cw = 1200;
  const ch = 680;
  const w = 1920;
  const h = 1088;
  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(cw / w, ch / h);

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, w, h);

  const padX = 250;
  const padY = 170;
  const courtW = w - padX * 2;
  const courtH = h - padY * 2;
  const cx = w / 2;
  const cy = h / 2;

  // BWF synthetic emerald green court mat
  ctx.fillStyle = '#047857';
  ctx.fillRect(padX - 48, padY - 36, courtW + 96, courtH + 72);
  ctx.fillStyle = '#059669';
  ctx.fillRect(padX, padY, courtW, courtH);

  const sideAlley = 68;
  const backAlley = 106;
  const shortSvc = 212;

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.96)';
  ctx.lineWidth = 6;
  ctx.strokeRect(padX, padY, courtW, courtH);

  ctx.beginPath();
  // Singles sidelines
  ctx.moveTo(padX, padY + sideAlley);
  ctx.lineTo(padX + courtW, padY + sideAlley);
  ctx.moveTo(padX, padY + courtH - sideAlley);
  ctx.lineTo(padX + courtW, padY + courtH - sideAlley);
  // Doubles long service lines
  ctx.moveTo(padX + backAlley, padY);
  ctx.lineTo(padX + backAlley, padY + courtH);
  ctx.moveTo(padX + courtW - backAlley, padY);
  ctx.lineTo(padX + courtW - backAlley, padY + courtH);
  // Short service lines
  ctx.moveTo(cx - shortSvc, padY);
  ctx.lineTo(cx - shortSvc, padY + courtH);
  ctx.moveTo(cx + shortSvc, padY);
  ctx.lineTo(cx + shortSvc, padY + courtH);
  // Center lines (behind short service lines)
  ctx.moveTo(padX, cy);
  ctx.lineTo(cx - shortSvc, cy);
  ctx.moveTo(cx + shortSvc, cy);
  ctx.lineTo(padX + courtW, cy);
  ctx.stroke();

  ctx.fillStyle = 'rgba(248, 250, 252, 0.86)';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 26px "JetBrains Mono", monospace';
  ctx.fillText(groundLabel.toUpperCase().slice(0, 36), cx, padY * 0.48);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createVolleyballCourtTexture(
  maxAnisotropy: number,
  homeColor = '#0284c7',
  awayColor = '#f97316'
): THREE.CanvasTexture {
  const cw = 1200;
  const ch = 680;
  const w = 1920;
  const h = 1088;
  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(cw / w, ch / h);

  // Free zone teal/navy gradient border
  ctx.fillStyle = homeColor;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.42)';
  ctx.fillRect(0, 0, w, h);

  const padX = 240;
  const padY = 175;
  const courtW = w - padX * 2;
  const courtH = h - padY * 2;
  const cx = w / 2;

  // Inner vibrant Taraflex orange/terracotta playing surface
  ctx.fillStyle = awayColor;
  ctx.fillRect(padX, padY, courtW, courtH);

  ctx.fillStyle = 'rgba(255,255,255,0.04)';
  for (let y = padY; y < padY + courtH; y += 26) {
    ctx.fillRect(padX, y, courtW, 10);
  }

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.96)';
  ctx.lineWidth = 7;
  ctx.strokeRect(padX, padY, courtW, courtH);

  const attackOffset = courtW * 0.167;
  ctx.beginPath();
  ctx.moveTo(cx, padY);
  ctx.lineTo(cx, padY + courtH);
  ctx.moveTo(cx - attackOffset, padY);
  ctx.lineTo(cx - attackOffset, padY + courtH);
  ctx.moveTo(cx + attackOffset, padY);
  ctx.lineTo(cx + attackOffset, padY + courtH);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createKabaddiMatTexture(
  maxAnisotropy: number,
  homeColor = '#0284c7',
  awayColor = '#dc2626',
  groundLabel = 'PRO KABADDI MAT ARENA'
): THREE.CanvasTexture {
  const cw = 1200;
  const ch = 680;
  const w = 1920;
  const h = 1088;
  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(cw / w, ch / h);

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, w, h);

  const padX = 240;
  const padY = 175;
  const matW = w - padX * 2;
  const matH = h - padY * 2;
  const lobbyH = 112;
  const cx = w / 2;

  // Center blue competition mat
  ctx.fillStyle = homeColor;
  ctx.fillRect(padX, padY, matW, matH);

  // Side lobbies in vibrant crimson/orange
  ctx.fillStyle = awayColor;
  ctx.fillRect(padX, padY, matW, lobbyH);
  ctx.fillRect(padX, padY + matH - lobbyH, matW, lobbyH);

  // Padded square mat seams
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.lineWidth = 2;
  for (let x = padX; x <= padX + matW; x += 80) {
    ctx.beginPath();
    ctx.moveTo(x, padY);
    ctx.lineTo(x, padY + matH);
    ctx.stroke();
  }
  for (let y = padY; y <= padY + matH; y += 80) {
    ctx.beginPath();
    ctx.moveTo(padX, y);
    ctx.lineTo(padX + matW, y);
    ctx.stroke();
  }

  // Official Kabaddi court lines: boundary, lobby lines, midline, baulk, bonus
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 7;
  ctx.strokeRect(padX, padY, matW, matH);

  ctx.beginPath();
  // Lobby lines
  ctx.moveTo(padX, padY + lobbyH);
  ctx.lineTo(padX + matW, padY + lobbyH);
  ctx.moveTo(padX, padY + matH - lobbyH);
  ctx.lineTo(padX + matW, padY + matH - lobbyH);
  // Midline
  ctx.moveTo(cx, padY);
  ctx.lineTo(cx, padY + matH);
  // Baulk lines
  const baulkOff = matW * 0.285;
  ctx.moveTo(cx - baulkOff, padY + lobbyH);
  ctx.lineTo(cx - baulkOff, padY + matH - lobbyH);
  ctx.moveTo(cx + baulkOff, padY + lobbyH);
  ctx.lineTo(cx + baulkOff, padY + matH - lobbyH);
  // Bonus lines
  const bonusOff = matW * 0.36;
  ctx.moveTo(cx - bonusOff, padY + lobbyH);
  ctx.lineTo(cx - bonusOff, padY + matH - lobbyH);
  ctx.moveTo(cx + bonusOff, padY + lobbyH);
  ctx.lineTo(cx + bonusOff, padY + matH - lobbyH);
  ctx.stroke();

  ctx.fillStyle = '#fde68a';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 32px Outfit, system-ui, sans-serif';
  ctx.fillText(groundLabel.toUpperCase().slice(0, 36), cx, padY * 0.48);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}


