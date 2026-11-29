import * as THREE from 'three';

/**
 * Deterministik sözde-rastgele sayı üreteci — her yüklemede tutarlı PBR dokular üretir.
 */
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(size = 512) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  return { canvas, ctx: canvas.getContext('2d') };
}

function toTexture(canvas, repeatX = 2, repeatY = 2, isColor = true) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 8;
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.needsUpdate = true;
  return tex;
}

/**
 * Prosedürel Sedir Ahşap (Timber Cladding) PBR Seti: Albedo + Bump + Roughness
 */
export function createWoodPBR(repeatX = 2.5, repeatY = 2.5) {
  const size = 512;
  const rand = mulberry32(101);
  const colorC = makeCanvas(size);
  const bumpC = makeCanvas(size);
  const roughC = makeCanvas(size);

  const plankCount = 12;
  const plankH = size / plankCount;

  for (let i = 0; i < plankCount; i++) {
    const y = i * plankH;
    const toneShift = (rand() - 0.5) * 26;
    const r = Math.min(255, Math.max(0, 168 + toneShift));
    const g = Math.min(255, Math.max(0, 114 + toneShift * 0.72));
    const b = Math.min(255, Math.max(0, 68 + toneShift * 0.48));

    colorC.ctx.fillStyle = `rgb(${r | 0}, ${g | 0}, ${b | 0})`;
    colorC.ctx.fillRect(0, y, size, plankH);

    const baseBump = 155 + (rand() - 0.5) * 30;
    bumpC.ctx.fillStyle = `rgb(${baseBump | 0}, ${baseBump | 0}, ${baseBump | 0})`;
    bumpC.ctx.fillRect(0, y, size, plankH);

    const baseRough = 150 + (rand() - 0.5) * 35;
    roughC.ctx.fillStyle = `rgb(${baseRough | 0}, ${baseRough | 0}, ${baseRough | 0})`;
    roughC.ctx.fillRect(0, y, size, plankH);

    // İnce ahşap damar çizgileri
    for (let s = 0; s < 36; s++) {
      const sy = y + rand() * plankH;
      const alpha = 0.06 + rand() * 0.14;
      const dark = rand() > 0.35;
      colorC.ctx.strokeStyle = dark
        ? `rgba(68, 38, 18, ${alpha})`
        : `rgba(225, 180, 128, ${alpha * 0.7})`;
      colorC.ctx.lineWidth = 0.8 + rand() * 1.8;
      colorC.ctx.beginPath();
      colorC.ctx.moveTo(0, sy);
      colorC.ctx.bezierCurveTo(
        size * 0.33,
        sy + (rand() - 0.5) * 6,
        size * 0.66,
        sy + (rand() - 0.5) * 6,
        size,
        sy
      );
      colorC.ctx.stroke();

      bumpC.ctx.strokeStyle = dark ? 'rgba(90,90,90,0.25)' : 'rgba(215,215,215,0.22)';
      bumpC.ctx.lineWidth = 1.2;
      bumpC.ctx.beginPath();
      bumpC.ctx.moveTo(0, sy);
      bumpC.ctx.lineTo(size, sy);
      bumpC.ctx.stroke();
    }

    // Derz / lamba-zıvana gölgesi
    colorC.ctx.fillStyle = 'rgba(35, 20, 10, 0.78)';
    colorC.ctx.fillRect(0, y, size, 2.5);
    bumpC.ctx.fillStyle = 'rgb(20, 20, 20)';
    bumpC.ctx.fillRect(0, y, size, 3);
    roughC.ctx.fillStyle = 'rgb(240, 240, 240)';
    roughC.ctx.fillRect(0, y, size, 3);
  }

  return {
    map: toTexture(colorC.canvas, repeatX, repeatY, true),
    bumpMap: toTexture(bumpC.canvas, repeatX, repeatY, false),
    roughnessMap: toTexture(roughC.canvas, repeatX, repeatY, false),
  };
}

/**
 * Prosedürel Doğal Kesme Taş (Architectural Limestone / Travertine) PBR Seti
 */
export function createStonePBR(repeatX = 2.4, repeatY = 1.6) {
  const size = 512;
  const rand = mulberry32(207);
  const colorC = makeCanvas(size);
  const bumpC = makeCanvas(size);
  const roughC = makeCanvas(size);

  // Harç tabanı
  colorC.ctx.fillStyle = '#5c5852';
  colorC.ctx.fillRect(0, 0, size, size);
  bumpC.ctx.fillStyle = '#1e1e1e';
  bumpC.ctx.fillRect(0, 0, size, size);
  roughC.ctx.fillStyle = '#efefef';
  roughC.ctx.fillRect(0, 0, size, size);

  const rows = 8;
  const rowH = size / rows;

  for (let r = 0; r < rows; r++) {
    const y = r * rowH;
    let x = (r % 2) * -46;
    while (x < size) {
      const w = 78 + rand() * 78;
      const shade = 150 + (rand() - 0.5) * 44;
      const warm = (rand() - 0.3) * 14;
      colorC.ctx.fillStyle = `rgb(${(shade + warm) | 0}, ${(shade + warm * 0.5) | 0}, ${(shade - warm * 0.4) | 0})`;
      colorC.ctx.fillRect(x + 3, y + 3, w - 6, rowH - 6);

      const bVal = 165 + (rand() - 0.5) * 55;
      bumpC.ctx.fillStyle = `rgb(${bVal | 0}, ${bVal | 0}, ${bVal | 0})`;
      bumpC.ctx.fillRect(x + 3, y + 3, w - 6, rowH - 6);

      const rVal = 180 + (rand() - 0.5) * 45;
      roughC.ctx.fillStyle = `rgb(${rVal | 0}, ${rVal | 0}, ${rVal | 0})`;
      roughC.ctx.fillRect(x + 3, y + 3, w - 6, rowH - 6);

      // Taş yüzeyi mineral gözenekleri
      for (let d = 0; d < 28; d++) {
        const px = x + 4 + rand() * Math.max(4, w - 10);
        const py = y + 4 + rand() * (rowH - 10);
        const rad = 1 + rand() * 2.4;
        colorC.ctx.fillStyle = rand() > 0.5 ? 'rgba(42,38,34,0.16)' : 'rgba(245,238,225,0.16)';
        colorC.ctx.fillRect(px, py, rad, rad);
        bumpC.ctx.fillStyle = rand() > 0.5 ? 'rgba(65,65,65,0.35)' : 'rgba(235,235,235,0.28)';
        bumpC.ctx.fillRect(px, py, rad, rad);
      }
      x += w;
    }
  }

  return {
    map: toTexture(colorC.canvas, repeatX, repeatY, true),
    bumpMap: toTexture(bumpC.canvas, repeatX, repeatY, false),
    roughnessMap: toTexture(roughC.canvas, repeatX, repeatY, false),
  };
}

/**
 * Prosedürel El Yapımı Tuğla (Terracotta Brick) PBR Seti
 */
export function createBrickPBR(repeatX = 3, repeatY = 2) {
  const size = 512;
  const rand = mulberry32(319);
  const colorC = makeCanvas(size);
  const bumpC = makeCanvas(size);
  const roughC = makeCanvas(size);

  colorC.ctx.fillStyle = '#9b9388';
  colorC.ctx.fillRect(0, 0, size, size);
  bumpC.ctx.fillStyle = '#242424';
  bumpC.ctx.fillRect(0, 0, size, size);
  roughC.ctx.fillStyle = '#f2f2f2';
  roughC.ctx.fillRect(0, 0, size, size);

  const rows = 14;
  const cols = 6;
  const rowH = size / rows;
  const colW = size / cols;

  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (colW * 0.5);
    for (let c = -1; c <= cols; c++) {
      const x = c * colW + offset;
      const y = r * rowH;
      const shift = (rand() - 0.5) * 34;
      const red = Math.min(255, Math.max(90, 174 + shift));
      const grn = Math.min(255, Math.max(40, 88 + shift * 0.55));
      const blu = Math.min(255, Math.max(30, 62 + shift * 0.42));

      colorC.ctx.fillStyle = `rgb(${red | 0}, ${grn | 0}, ${blu | 0})`;
      colorC.ctx.fillRect(x + 3, y + 3, colW - 6, rowH - 6);

      const bv = 175 + (rand() - 0.5) * 45;
      bumpC.ctx.fillStyle = `rgb(${bv | 0}, ${bv | 0}, ${bv | 0})`;
      bumpC.ctx.fillRect(x + 3, y + 3, colW - 6, rowH - 6);

      const rv = 195 + (rand() - 0.5) * 35;
      roughC.ctx.fillStyle = `rgb(${rv | 0}, ${rv | 0}, ${rv | 0})`;
      roughC.ctx.fillRect(x + 3, y + 3, colW - 6, rowH - 6);
    }
  }

  return {
    map: toTexture(colorC.canvas, repeatX, repeatY, true),
    bumpMap: toTexture(bumpC.canvas, repeatX, repeatY, false),
    roughnessMap: toTexture(roughC.canvas, repeatX, repeatY, false),
  };
}

/**
 * Prosedürel Brüt Beton (Temel / Subasman) PBR Seti
 */
export function createConcretePBR(repeatX = 3, repeatY = 1.5) {
  const size = 512;
  const rand = mulberry32(411);
  const colorC = makeCanvas(size);
  const bumpC = makeCanvas(size);

  colorC.ctx.fillStyle = '#8b8f94';
  colorC.ctx.fillRect(0, 0, size, size);
  bumpC.ctx.fillStyle = '#888888';
  bumpC.ctx.fillRect(0, 0, size, size);

  // Kalıp izleri ve agrega dokusu
  for (let i = 0; i < 4500; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const v = 105 + rand() * 65;
    colorC.ctx.fillStyle = `rgba(${v | 0},${v | 0},${v | 0},0.16)`;
    colorC.ctx.fillRect(x, y, 2, 2);
    bumpC.ctx.fillStyle = `rgba(${v | 0},${v | 0},${v | 0},0.25)`;
    bumpC.ctx.fillRect(x, y, 2, 2);
  }

  colorC.ctx.strokeStyle = 'rgba(55, 58, 62, 0.35)';
  colorC.ctx.lineWidth = 2;
  for (let y = 0; y < size; y += 128) {
    colorC.ctx.beginPath();
    colorC.ctx.moveTo(0, y);
    colorC.ctx.lineTo(size, y);
    colorC.ctx.stroke();
  }

  return {
    map: toTexture(colorC.canvas, repeatX, repeatY, true),
    bumpMap: toTexture(bumpC.canvas, repeatX, repeatY, false),
  };
}

/**
 * Prosedürel Kenet Metal Çatı PBR Seti
 */
export function createRoofPBR(repeatX = 4, repeatY = 2) {
  const size = 512;
  const colorC = makeCanvas(size);
  const bumpC = makeCanvas(size);

  colorC.ctx.fillStyle = '#2a3038';
  colorC.ctx.fillRect(0, 0, size, size);
  bumpC.ctx.fillStyle = '#606060';
  bumpC.ctx.fillRect(0, 0, size, size);

  const seams = 8;
  const step = size / seams;
  for (let i = 0; i < seams; i++) {
    const x = i * step;
    const grad = colorC.ctx.createLinearGradient(x, 0, x + step, 0);
    grad.addColorStop(0, '#3e4652');
    grad.addColorStop(0.08, '#262c34');
    grad.addColorStop(0.92, '#2d343e');
    grad.addColorStop(1, '#1c2026');
    colorC.ctx.fillStyle = grad;
    colorC.ctx.fillRect(x, 0, step, size);

    bumpC.ctx.fillStyle = '#e5e5e5';
    bumpC.ctx.fillRect(x, 0, 5, size);
  }

  return {
    map: toTexture(colorC.canvas, repeatX, repeatY, true),
    bumpMap: toTexture(bumpC.canvas, repeatX, repeatY, false),
  };
}

/**
 * Prosedürel Topografik Arazi PBR Dokusu (Eş Yükselti Eğrileri + Doğa Tonları)
 */
export function createTerrainTextures() {
  const size = 1024;
  const rand = mulberry32(509);
  const clayC = makeCanvas(size);
  const pbrC = makeCanvas(size);

  // Ham mimari maket / topografik pafta versiyonu
  clayC.ctx.fillStyle = '#1b2029';
  clayC.ctx.fillRect(0, 0, size, size);

  // Zengin PBR doğa & topografi versiyonu
  const grad = pbrC.ctx.createRadialGradient(size * 0.5, size * 0.5, 40, size * 0.5, size * 0.5, size * 0.72);
  grad.addColorStop(0, '#5a6b47');
  grad.addColorStop(0.45, '#46583a');
  grad.addColorStop(0.85, '#33422c');
  grad.addColorStop(1, '#263122');
  pbrC.ctx.fillStyle = grad;
  pbrC.ctx.fillRect(0, 0, size, size);

  // Toprak/çim organik varyasyonu
  for (let i = 0; i < 6000; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const s = 2 + rand() * 6;
    pbrC.ctx.fillStyle = rand() > 0.5 ? 'rgba(130, 148, 92, 0.1)' : 'rgba(32, 42, 26, 0.14)';
    pbrC.ctx.fillRect(x, y, s, s);
  }

  // Eş yükselti kontur çizgileri (hem ham hem PBR dokuda mimari okuma sağlar)
  const drawContours = (ctx, stroke) => {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1.5;
    for (let ring = 1; ring <= 14; ring++) {
      const rx = ring * 44;
      const ry = ring * 38;
      ctx.beginPath();
      for (let a = 0; a <= Math.PI * 2 + 0.1; a += 0.12) {
        const wobble = Math.sin(a * 3 + ring * 0.6) * 16 + Math.cos(a * 2 - ring * 0.4) * 12;
        const px = size * 0.44 + Math.cos(a) * (rx + wobble);
        const py = size * 0.46 + Math.sin(a) * (ry + wobble * 0.8);
        if (a === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }

    // İnce koordinat ızgarası
    ctx.strokeStyle = 'rgba(232, 168, 56, 0.08)';
    ctx.lineWidth = 1;
    for (let g = 0; g <= size; g += 64) {
      ctx.beginPath();
      ctx.moveTo(g, 0);
      ctx.lineTo(g, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, g);
      ctx.lineTo(size, g);
      ctx.stroke();
    }
  };

  drawContours(clayC.ctx, 'rgba(232, 168, 56, 0.28)');
  drawContours(pbrC.ctx, 'rgba(235, 224, 195, 0.18)');

  const clayTex = toTexture(clayC.canvas, 1, 1, true);
  const pbrTex = toTexture(pbrC.canvas, 1, 1, true);
  clayTex.wrapS = clayTex.wrapT = THREE.ClampToEdgeWrapping;
  pbrTex.wrapS = pbrTex.wrapT = THREE.ClampToEdgeWrapping;

  return { clayTex, pbrTex };
}
