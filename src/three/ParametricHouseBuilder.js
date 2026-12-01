import * as THREE from 'three';

/**
 * SolaForm Hibrit Parametrik 3B Mimari Ev Motoru
 * - Gerçek 1K kalibreli Poly Haven PBR dokuları (Albedo + Normal + Roughness)
 * - 3 kütle tipolojisi (compact_cube, courtyard_l, hillside_terrace)
 * - 4 çatı sistemi (hipped_standing_seam, steep_alpine, flat_parapet, modern_monopitch)
 * - Gerçek trigonometrik saçak uzunluğu (eave_m), K/G/D/B pencere-duvar oranları (WWR)
 * - Ayrı dış & iç duvar PBR malzeme ataması (Çatı Kesiti modunda canlı görülür!)
 * - Gerçek arazi eğimi, bazalt bodrum/istinat, yaz/kış güneş gölgesi ve rüzgâr akışı!
 */

const TEX_LOADER = new THREE.TextureLoader();
const PBR_CACHE = new Map();

function loadPbrTriplet(key, repeatX = 2, repeatY = 2, opts = {}) {
  const cacheKey = `${key}:${repeatX}:${repeatY}:${opts.tint || ''}:${opts.roughScale || 1}`;
  if (PBR_CACHE.has(cacheKey)) {
    return PBR_CACHE.get(cacheKey);
  }

  const base = `/textures/studio_pbr/${key}`;
  const prep = (url, isColor) => {
    const tex = TEX_LOADER.load(url);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.anisotropy = 4;
    if (isColor) {
      tex.colorSpace = THREE.SRGBColorSpace;
    }
    return tex;
  };

  const mat = new THREE.MeshStandardMaterial({
    map: prep(`${base}_diff.jpg`, true),
    normalMap: prep(`${base}_nor.jpg`, false),
    normalScale: new THREE.Vector2(opts.normalScale ?? 0.85, opts.normalScale ?? 0.85),
    roughnessMap: prep(`${base}_rough.jpg`, false),
    roughness: opts.roughScale ?? 0.92,
    metalness: opts.metalness ?? 0.04,
    color: opts.tint ? new THREE.Color(opts.tint) : new THREE.Color(0xffffff),
  });

  PBR_CACHE.set(cacheKey, mat);
  return mat;
}

function getPalette() {
  return {
    cedar: loadPbrTriplet('cedar', 2.4, 1.8, { normalScale: 1.0, roughScale: 0.85 }),
    travertine: loadPbrTriplet('travertine', 2.2, 1.4, { normalScale: 0.85, roughScale: 0.88 }),
    brick: loadPbrTriplet('terracotta', 2.6, 1.7, { normalScale: 1.15, roughScale: 0.94 }),
    plaster: loadPbrTriplet('plaster', 2.2, 1.8, { normalScale: 0.45, roughScale: 0.92, tint: '#f3efe7' }),
    oak: loadPbrTriplet('oak_floor', 3.4, 3.0, { normalScale: 0.55, roughScale: 0.62 }),
    teak: loadPbrTriplet('teak_deck', 3.0, 2.2, { normalScale: 0.72, roughScale: 0.78 }),
    basalt: loadPbrTriplet('rock', 3.0, 1.4, { normalScale: 1.05, roughScale: 0.92, tint: '#6f737c' }),
    zinc: loadPbrTriplet('zinc_roof', 3.2, 2.4, { normalScale: 0.78, roughScale: 0.56, metalness: 0.38, tint: '#434853' }),
    terrain: loadPbrTriplet('terrain', 5.0, 5.0, { normalScale: 0.8, roughScale: 0.96, tint: '#9aa48c' }),
    frame: new THREE.MeshStandardMaterial({
      color: 0x16181e,
      roughness: 0.36,
      metalness: 0.65,
    }),
    glass: new THREE.MeshPhysicalMaterial({
      color: 0x9fd0f5,
      roughness: 0.08,
      metalness: 0.1,
      transmission: 0.48,
      transparent: true,
      opacity: 0.52,
      reflectivity: 0.85,
      ior: 1.5,
      side: THREE.DoubleSide,
    }),
    railingGlass: new THREE.MeshPhysicalMaterial({
      color: 0xc2e2fa,
      roughness: 0.06,
      metalness: 0.08,
      transparent: true,
      opacity: 0.32,
      side: THREE.DoubleSide,
    }),
    water: new THREE.MeshPhysicalMaterial({
      color: 0x2f7ea6,
      roughness: 0.09,
      metalness: 0.08,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      transparent: true,
      opacity: 0.88,
    }),
    warmGlow: new THREE.MeshStandardMaterial({
      color: 0xffdfab,
      emissive: 0xffbe66,
      emissiveIntensity: 1.45,
      roughness: 0.4,
    }),
    sofa: new THREE.MeshStandardMaterial({ color: 0xe4ddd0, roughness: 0.92 }),
    walnut: new THREE.MeshStandardMaterial({ color: 0x4c3120, roughness: 0.62 }),
    foliageDark: new THREE.MeshStandardMaterial({ color: 0x3b533b, roughness: 0.88 }),
    foliageLight: new THREE.MeshStandardMaterial({ color: 0x557150, roughness: 0.86 }),
    trunk: new THREE.MeshStandardMaterial({ color: 0x543f2d, roughness: 0.92 }),
    neighbor: new THREE.MeshStandardMaterial({
      color: 0x9aa0ae,
      roughness: 0.78,
      transparent: true,
      opacity: 0.38,
    }),
    earthSkirt: new THREE.MeshStandardMaterial({ color: 0x1e1d1c, roughness: 0.96 }),
  };
}

function addBox(parent, w, h, d, mat, x, y, z, cast = true, recv = true) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = cast;
  mesh.receiveShadow = recv;
  parent.add(mesh);
  return mesh;
}

/**
 * Tek bir dış duvarı hem DIŞ hem İÇ ayrı PBR katmanlarıyla ve gerçek açık pencere boşluklarıyla kurar!
 * axis = 'x' -> duvar X boyunca uzanır (Güney / Kuzey cephesi)
 * axis = 'z' -> duvar Z boyunca uzanır (Doğu / Batı cephesi)
 */
function buildPerforatedWall(
  parent,
  {
    axis,
    length,
    height,
    posX,
    posY,
    posZ,
    outwardSign,
    wwr,
    extMat,
    intMat,
    pal,
    addLouvers = false,
  }
) {
  const wallT = 0.34;
  const halfT = wallT * 0.5;
  const extT = 0.17;
  const intT = 0.17;

  // WWR'ye göre kaç pencere ve genişliği hesapla
  const clampedWwr = Math.max(0.08, Math.min(0.62, wwr));
  const winCount = length >= 9.5 ? 3 : length >= 5.8 ? 2 : 1;
  const sillH = clampedWwr >= 0.36 ? 0.14 : clampedWwr >= 0.22 ? 0.62 : 1.02;
  const headH = height - 0.34;
  const winH = Math.max(0.85, headH - sillH);
  const targetGlassArea = length * height * clampedWwr;
  const totalWinW = Math.min(length - 0.95 - (winCount - 1) * 0.45, targetGlassArea / winH);
  const eachWinW = Math.max(0.85, totalWinW / winCount);
  const gapSpan = (length - eachWinW * winCount) / (winCount + 1);

  const g = new THREE.Group();
  g.position.set(posX, posY, posZ);
  parent.add(g);

  const makeSegment = (segStart, segEnd, y0, y1) => {
    const segLen = segEnd - segStart;
    const segH = y1 - y0;
    if (segLen < 0.04 || segH < 0.04) return;
    const mid = (segStart + segEnd) * 0.5 - length * 0.5;
    const midY = (y0 + y1) * 0.5;

    if (axis === 'x') {
      addBox(g, segLen, segH, extT, extMat, mid, midY, outwardSign * (halfT - extT * 0.5));
      addBox(g, segLen, segH, intT, intMat, mid, midY, -outwardSign * (halfT - intT * 0.5));
    } else {
      addBox(g, extT, segH, segLen, extMat, outwardSign * (halfT - extT * 0.5), midY, mid);
      addBox(g, intT, segH, segLen, intMat, -outwardSign * (halfT - intT * 0.5), midY, mid);
    }
  };

  let cursor = 0;
  for (let i = 0; i < winCount; i++) {
    const wStart = cursor + gapSpan;
    const wEnd = wStart + eachWinW;

    // Sol dolu kolon
    makeSegment(cursor, wStart, 0, height);
    // Alt parapet (sill) ve üst lento (head)
    makeSegment(wStart, wEnd, 0, sillH);
    makeSegment(wStart, wEnd, headH, height);

    // Gerçek gömme alüminyum doğrama + Low-E cam!
    const winMid = (wStart + wEnd) * 0.5 - length * 0.5;
    const winMidY = (sillH + headH) * 0.5;
    const fT = 0.065;
    const fD = 0.14;

    if (axis === 'x') {
      // Üst/alt/yan doğrama profilleri
      addBox(g, eachWinW, fT, fD, pal.frame, winMid, headH - fT * 0.5, 0);
      addBox(g, eachWinW, fT, fD, pal.frame, winMid, sillH + fT * 0.5, 0);
      addBox(g, fT, winH, fD, pal.frame, winMid - eachWinW * 0.5 + fT * 0.5, winMidY, 0);
      addBox(g, fT, winH, fD, pal.frame, winMid + eachWinW * 0.5 - fT * 0.5, winMidY, 0);
      // Orta dikme (geniş camlarda)
      if (eachWinW > 1.75) {
        addBox(g, 0.045, winH, 0.09, pal.frame, winMid, winMidY, 0);
      }
      // Low-E cam
      addBox(g, eachWinW - fT * 1.6, winH - fT * 1.6, 0.025, pal.glass, winMid, winMidY, 0, false, false);
      // Dış denizlik (sill)
      addBox(g, eachWinW + 0.08, 0.05, wallT + 0.08, pal.travertine, winMid, sillH, outwardSign * 0.04);

      if (addLouvers) {
        const slats = Math.max(3, Math.floor(eachWinW / 0.32));
        for (let s = 0; s < slats; s++) {
          const sx = winMid - eachWinW * 0.44 + (s / Math.max(1, slats - 1)) * (eachWinW * 0.88);
          addBox(g, 0.04, winH - 0.06, 0.16, pal.cedar, sx, winMidY, outwardSign * (halfT + 0.12));
        }
      }
    } else {
      addBox(g, fD, fT, eachWinW, pal.frame, 0, headH - fT * 0.5, winMid);
      addBox(g, fD, fT, eachWinW, pal.frame, 0, sillH + fT * 0.5, winMid);
      addBox(g, fD, winH, fT, pal.frame, 0, winMidY, winMid - eachWinW * 0.5 + fT * 0.5);
      addBox(g, fD, winH, fT, pal.frame, 0, winMidY, winMid + eachWinW * 0.5 - fT * 0.5);
      if (eachWinW > 1.75) {
        addBox(g, 0.09, winH, 0.045, pal.frame, 0, winMidY, winMid);
      }
      addBox(g, 0.025, winH - fT * 1.6, eachWinW - fT * 1.6, pal.glass, 0, winMidY, winMid, false, false);
      addBox(g, wallT + 0.08, 0.05, eachWinW + 0.08, pal.travertine, outwardSign * 0.04, sillH, winMid);

      if (addLouvers) {
        const slats = Math.max(3, Math.floor(eachWinW / 0.34));
        for (let s = 0; s < slats; s++) {
          const sz = winMid - eachWinW * 0.44 + (s / Math.max(1, slats - 1)) * (eachWinW * 0.88);
          addBox(g, 0.16, winH - 0.06, 0.04, pal.cedar, outwardSign * (halfT + 0.12), winMidY, sz);
        }
      }
    }

    cursor = wEnd;
  }

  // Son sağ dolu kolon
  makeSegment(cursor, length, 0, height);
}

/**
 * İç mekân mobilya & oda bölmeleri (Çatı Kesiti açıldığında hemen canlı görünür!)
 */
function buildInteriorFurniture(parent, w, d, floorY, isUpper, intMat, pal) {
  const g = new THREE.Group();
  g.position.y = floorY;
  parent.add(g);

  // Altın meşe parke döşeme
  addBox(g, w - 0.4, 0.08, d - 0.4, pal.oak, 0, 0.04, 0, false, true);

  // İç bölme duvarı (seçilen iç duvar PBR dokusuyla!)
  addBox(g, 0.16, 2.7, d * 0.52, intMat, -w * 0.12, 1.38, -d * 0.2);

  if (!isUpper) {
    // Zemin kat: Güney salon L-koltuk + ceviz sehpa + şömine + mutfak adası
    addBox(g, 2.8, 0.46, 0.96, pal.sofa, -w * 0.16, 0.31, d * 0.14);
    addBox(g, 2.8, 0.44, 0.22, pal.sofa, -w * 0.16, 0.64, d * 0.14 - 0.38);
    addBox(g, 1.25, 0.34, 0.72, pal.walnut, -w * 0.16, 0.25, d * 0.28);
    // Traverten şömine & kor alev
    addBox(g, 1.15, 2.75, 0.62, pal.travertine, -w * 0.42, 1.42, 0.0);
    addBox(g, 0.56, 0.42, 0.16, pal.warmGlow, -w * 0.42 + 0.32, 0.56, 0.0, false, false);
    // Mutfak adası & yemek masası (sağ yarı)
    addBox(g, 2.2, 0.9, 0.86, pal.walnut, w * 0.22, 0.5, -d * 0.14);
    addBox(g, 2.3, 0.06, 0.94, pal.travertine, w * 0.22, 0.96, -d * 0.14);
    addBox(g, 1.8, 0.08, 0.95, pal.walnut, w * 0.22, 0.78, d * 0.2);
  } else {
    // Üst kat: Ebeveyn yatağı + gardırop + çalışma masası
    addBox(g, 2.1, 0.45, 2.2, pal.sofa, w * 0.18, 0.3, -d * 0.08);
    addBox(g, 2.2, 1.15, 0.16, pal.walnut, w * 0.18, 0.64, -d * 0.08 - 1.05);
    addBox(g, 2.2, 2.35, 0.62, pal.walnut, -w * 0.3, 1.22, -d * 0.32);
    // 2. oda yatağı
    addBox(g, 1.5, 0.44, 2.0, pal.sofa, -w * 0.28, 0.28, d * 0.14);
  }

  // Sıcak 2700K iç tavan ışık bandı (camlardan dışarı sıcak mimari derinlik verir!)
  addBox(g, w * 0.28, 0.05, 0.18, pal.warmGlow, 0, 2.72, d * 0.12, false, false);
}

/**
 * 4 Gerçek Mimari Çatı Tipi + Parametrik Saçak Çıkması (eave_m)
 */
function buildRoof(roofGroup, { roofType, pitchDeg, eaveM, w, d, topY, hasChimney, pal }) {
  const totalW = w + eaveM * 2;
  const totalD = d + eaveM * 2;
  const pitchRad = THREE.MathUtils.degToRad(Math.max(2, pitchDeg));

  // Saçak altı sıcak füme sedir lambri + gömme 2700K spotlar
  addBox(roofGroup, totalW, 0.14, totalD, pal.cedar, 0, topY + 0.07, 0);
  const spotCount = 4;
  for (let i = 0; i < spotCount; i++) {
    const sx = -totalW * 0.38 + (i / (spotCount - 1)) * (totalW * 0.76);
    addBox(roofGroup, 0.16, 0.03, 0.16, pal.warmGlow, sx, topY - 0.01, d * 0.5 + eaveM * 0.52, false, false);
  }

  if (roofType === 'flat_parapet') {
    // Modern düz çakıllı teras çatı + parapet duvar + konsol güney saçak
    addBox(roofGroup, totalW + 0.08, 0.24, totalD + 0.08, pal.zinc, 0, topY + 0.26, 0);
    // Üst parapet çerçevesi
    const ph = 0.52;
    const pt = 0.26;
    addBox(roofGroup, w + 0.1, ph, pt, pal.travertine, 0, topY + 0.38 + ph * 0.5, d * 0.5);
    addBox(roofGroup, w + 0.1, ph, pt, pal.travertine, 0, topY + 0.38 + ph * 0.5, -d * 0.5);
    addBox(roofGroup, pt, ph, d + 0.1, pal.travertine, w * 0.5, topY + 0.38 + ph * 0.5, 0);
    addBox(roofGroup, pt, ph, d + 0.1, pal.travertine, -w * 0.5, topY + 0.38 + ph * 0.5, 0);
    // Çakıl balast yüzeyi
    addBox(roofGroup, w - 0.3, 0.1, d - 0.3, pal.basalt, 0, topY + 0.42, 0);
  } else if (roofType === 'modern_monopitch') {
    // Güneye (manzaraya) yükselen tek eğimli modern çatı + yüksek clerestory cam şeridi!
    const rise = Math.min(2.4, Math.tan(pitchRad) * d * 0.72);
    // Üst kat yüksek clerestory duvar üçgenleri + güney üst havalandırma şerit camı
    addBox(roofGroup, w - 0.3, rise * 0.62, 0.06, pal.glass, 0, topY + rise * 0.38, d * 0.5 - 0.14, false, false);
    addBox(roofGroup, w, 0.1, 0.16, pal.frame, 0, topY + rise * 0.72, d * 0.5 - 0.12);
    // Yan üçgen duvarlar (sol & sağ)
    const triShape = new THREE.Shape();
    triShape.moveTo(-d * 0.5, 0);
    triShape.lineTo(d * 0.5, 0);
    triShape.lineTo(d * 0.5, rise);
    triShape.closePath();
    const triGeo = new THREE.ExtrudeGeometry(triShape, { depth: 0.28, bevelEnabled: false });
    const leftGable = new THREE.Mesh(triGeo, pal.cedar);
    leftGable.rotation.y = -Math.PI * 0.5;
    leftGable.position.set(-w * 0.5 + 0.28, topY + 0.14, 0);
    leftGable.castShadow = true;
    roofGroup.add(leftGable);

    const rightGable = new THREE.Mesh(triGeo, pal.cedar);
    rightGable.rotation.y = -Math.PI * 0.5;
    rightGable.position.set(w * 0.5, topY + 0.14, 0);
    rightGable.castShadow = true;
    roofGroup.add(rightGable);

    // Eğimli kenet çatı plağı
    const slopeLen = Math.hypot(totalD, rise * (totalD / d));
    const tiltAngle = Math.atan2(rise, d);
    const roofPlate = new THREE.Group();
    roofPlate.position.set(0, topY + 0.22 + rise * 0.5, 0);
    roofPlate.rotation.x = -tiltAngle;
    addBox(roofPlate, totalW, 0.22, slopeLen, pal.zinc, 0, 0, 0);
    // Kenet kaburgaları
    const ribCount = Math.floor(totalW / 0.85);
    for (let r = 0; r <= ribCount; r++) {
      const rx = -totalW * 0.48 + (r / Math.max(1, ribCount)) * (totalW * 0.96);
      addBox(roofPlate, 0.045, 0.07, slopeLen, pal.frame, rx, 0.14, 0, false, false);
    }
    roofGroup.add(roofPlate);
  } else {
    // Kırma Kenet Çatı (hipped_standing_seam) veya Dik Kar Çatısı (steep_alpine)
    const ridgeH = Math.min(roofType === 'steep_alpine' ? 3.8 : 2.7, Math.tan(pitchRad) * (totalD * 0.5));
    const ridgeLen = Math.max(1.2, totalW - totalD * 0.72);
    const hw = totalW * 0.5;
    const hd = totalD * 0.5;
    const hr = ridgeLen * 0.5;
    const y0 = topY + 0.14;
    const y1 = y0 + ridgeH;

    // 4-yüzlü hassas kırma çatı geometrisi (BufferGeometry)
    const verts = new Float32Array([
      // Güney eğimi (+Z)
      -hw, y0, hd, hw, y0, hd, hr, y1, 0,
      -hw, y0, hd, hr, y1, 0, -hr, y1, 0,
      // Kuzey eğimi (-Z)
      hw, y0, -hd, -hw, y0, -hd, -hr, y1, 0,
      hw, y0, -hd, -hr, y1, 0, hr, y1, 0,
      // Doğu eğimi (+X)
      hw, y0, hd, hw, y0, -hd, hr, y1, 0,
      // Batı eğimi (-X)
      -hw, y0, -hd, -hw, y0, hd, -hr, y1, 0,
    ]);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    geo.computeVertexNormals();
    // Basit planar UV ataması (zinc PBR normal/roughness için!)
    const posAttr = geo.attributes.position;
    const uvs = new Float32Array(posAttr.count * 2);
    for (let i = 0; i < posAttr.count; i++) {
      uvs[i * 2] = posAttr.getX(i) * 0.25;
      uvs[i * 2 + 1] = (posAttr.getZ(i) + posAttr.getY(i)) * 0.25;
    }
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));

    const roofMesh = new THREE.Mesh(geo, pal.zinc);
    roofMesh.castShadow = true;
    roofMesh.receiveShadow = true;
    roofGroup.add(roofMesh);

    // Çevre siyah yağmur oluğu & alınlık (fascia)
    addBox(roofGroup, totalW + 0.08, 0.16, 0.12, pal.frame, 0, y0, hd + 0.02);
    addBox(roofGroup, totalW + 0.08, 0.16, 0.12, pal.frame, 0, y0, -hd - 0.02);
    addBox(roofGroup, 0.12, 0.16, totalD + 0.08, pal.frame, hw + 0.02, y0, 0);
    addBox(roofGroup, 0.12, 0.16, totalD + 0.08, pal.frame, -hw - 0.02, y0, 0);

    // Mahya kapağı
    addBox(roofGroup, ridgeLen + 0.12, 0.1, 0.16, pal.frame, 0, y1 + 0.02, 0);
  }

  // Klinker tuğla baca (soğuk / kırma çatılarda)
  if (hasChimney) {
    const chH = roofType === 'flat_parapet' ? 1.55 : 2.75;
    addBox(roofGroup, 0.92, chH, 0.78, pal.brick, -w * 0.26, topY + chH * 0.5, -d * 0.14);
    addBox(roofGroup, 1.08, 0.1, 0.94, pal.frame, -w * 0.26, topY + chH + 0.05, -d * 0.14);
  }
}

/**
 * Eğimli Gerçek Arazi Topografisi + Katmanlı Maket Kesiti
 */
function buildSlopedTerrain(parent, slopePct, aspectDeg, pal) {
  const size = 34;
  const segs = 28;
  const geo = new THREE.PlaneGeometry(size, size, segs, segs);
  geo.rotateX(-Math.PI * 0.5);

  const tanSlope = Math.min(0.32, slopePct / 100.0);
  const aspRad = THREE.MathUtils.degToRad(aspectDeg);
  // Yamaç iniş vektörü (X=Doğu, Z=Güney)
  const dirX = Math.sin(aspRad);
  const dirZ = -Math.cos(aspRad);

  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const dist = Math.hypot(x, z);
    // Evin oturduğu merkezde (r < 6.5m) hafif teras düzleşmesi + dışarıda gerçek arazi eğimi!
    const padBlend = THREE.MathUtils.smoothstep(dist, 4.5, 9.5);
    const proj = x * dirX + z * dirZ;
    let y = -proj * tanSlope * (0.28 + 0.72 * padBlend);
    // Doğal organik topografi dalgası
    y += (Math.sin(x * 0.22) * Math.cos(z * 0.24)) * 0.24 * padBlend;
    // Ev altı minimum düz teras
    if (dist < 5.5) {
      y = Math.min(y, -0.05);
    }
    pos.setY(i, y);
  }
  geo.computeVertexNormals();

  const terrainMesh = new THREE.Mesh(geo, pal.terrain);
  terrainMesh.receiveShadow = true;
  parent.add(terrainMesh);

  // Maket alt kesit kaidesi (koyu mimari kesit!)
  addBox(parent, size, 1.4, size, pal.earthSkirt, 0, -2.55, 0, false, true);
}

/**
 * Orman Ağaçları, Komşu Yapı Siluetleri ve Güney Güneş Engeli
 */
function buildContextEnvironment(parent, params, pal) {
  const { width_m: w, depth_m: d, has_forest, has_nearby_buildings, sun_blocked } = params;

  const addTree = (tx, tz, scale = 1.0) => {
    const tg = new THREE.Group();
    tg.position.set(tx, -0.1, tz);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.11 * scale, 0.16 * scale, 1.8 * scale, 7), pal.trunk);
    trunk.position.y = 0.9 * scale;
    trunk.castShadow = true;
    tg.add(trunk);

    const c1 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.15 * scale, 1), pal.foliageDark);
    c1.position.set(0, 2.35 * scale, 0);
    c1.scale.set(1.0, 0.85, 1.0);
    c1.castShadow = true;
    tg.add(c1);

    const c2 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.82 * scale, 1), pal.foliageLight);
    c2.position.set(0.45 * scale, 3.05 * scale, 0.2 * scale);
    c2.castShadow = true;
    tg.add(c2);
    parent.add(tg);
  };

  // Temel peyzaj (2 zarif ağaç her zaman insan/mimari ölçek verir)
  addTree(w * 0.5 + 4.2, d * 0.5 + 2.6, 0.95);
  addTree(-w * 0.5 - 4.0, -d * 0.5 - 2.4, 1.15);

  if (has_forest) {
    const forestPts = [
      [-w * 0.5 - 5.2, -2.5, 1.25],
      [-w * 0.5 - 6.8, 1.8, 1.05],
      [-w * 0.5 - 3.6, -d * 0.5 - 5.2, 1.35],
      [1.2, -d * 0.5 - 5.8, 1.2],
      [w * 0.5 + 4.8, -d * 0.5 - 4.0, 1.1],
      [w * 0.5 + 6.4, -0.8, 1.28],
      [-2.5, -d * 0.5 - 6.4, 1.15],
    ];
    for (const [fx, fz, sc] of forestPts) addTree(fx, fz, sc);
  }

  if (has_nearby_buildings) {
    // Yarı saydam mimari komşu kütle siluetleri (Doğu ve Batı parsel komşuları)
    addBox(parent, 5.2, 5.8, 6.4, pal.neighbor, w * 0.5 + 6.2, 2.9, -1.2, false, true);
    addBox(parent, 4.8, 5.2, 5.8, pal.neighbor, -w * 0.5 - 6.0, 2.6, 1.0, false, true);
  }

  if (sun_blocked) {
    // Güney ufuk gölge sırtı uyarısı (transparan mimari topografi sırtı)
    const ridge = new THREE.Mesh(
      new THREE.ConeGeometry(7.2, 5.2, 6),
      new THREE.MeshStandardMaterial({
        color: 0x454b58,
        roughness: 0.9,
        transparent: true,
        opacity: 0.34,
      })
    );
    ridge.position.set(0.8, 2.2, 14.2);
    ridge.scale.set(1.9, 1.0, 0.55);
    parent.add(ridge);
  }
}

/**
 * 3B Güneş Yörüngesi, Huzmeleri ve Rüzgâr Akış Katmanı (Canlı Sezon Değiştirilebilir!)
 */
export function buildBioclimaticOverlay(params, season = 'summer') {
  const overlay = new THREE.Group();
  overlay.name = 'BioclimaticOverlay';

  const altDeg =
    season === 'summer'
      ? params.summer_sun_deg
      : season === 'winter'
        ? params.winter_sun_deg
        : params.equinox_sun_deg;

  const altRad = THREE.MathUtils.degToRad(altDeg);
  const sunColor = season === 'summer' ? 0xf5bd55 : season === 'winter' ? 0x74c2ff : 0xebb972;

  // 1. Güneş diski & yörünge yayı (Güney +Z ekseninde)
  const orbitR = 14.5;
  const sunY = Math.sin(altRad) * orbitR;
  const sunZ = Math.cos(altRad) * orbitR;
  const sunPos = new THREE.Vector3(1.6, Math.max(3.5, sunY), Math.max(4.0, sunZ));

  const orb = new THREE.Mesh(
    new THREE.SphereGeometry(0.72, 20, 20),
    new THREE.MeshBasicMaterial({ color: sunColor })
  );
  orb.position.copy(sunPos);
  overlay.add(orb);

  const halo = new THREE.Mesh(
    new THREE.SphereGeometry(1.35, 20, 20),
    new THREE.MeshBasicMaterial({ color: sunColor, transparent: true, opacity: 0.22 })
  );
  halo.position.copy(sunPos);
  overlay.add(halo);

  // Güneş ışın çizgileri (3 paralel mimari ışın huzmesi)
  const rayMat = new THREE.LineBasicMaterial({
    color: sunColor,
    transparent: true,
    opacity: 0.72,
  });
  const eaveY = params.stories * params.floor_height_m + 0.5;
  const targetOffsets = [-params.width_m * 0.26, 0, params.width_m * 0.26];
  for (const ox of targetOffsets) {
    const tgt = new THREE.Vector3(
      ox,
      season === 'summer' ? eaveY : 1.1,
      season === 'summer' ? params.depth_m * 0.5 + params.eave_m : params.depth_m * 0.15
    );
    const dir = new THREE.Vector3().subVectors(sunPos, tgt).normalize();
    const start = tgt.clone().addScaledVector(dir, 10.5);
    const pts = [start, tgt];
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), rayMat);
    overlay.add(line);
  }

  // 2. Hâkim Rüzgâr & Doğal Havalandırma Akış Şeritleri (Cyan/Teal 3B eğriler)
  const windRad = THREE.MathUtils.degToRad(params.wind_bearing_deg);
  // Rüzgârın geldiği vektör (Kuzey = -Z, Doğu = +X)
  const wFromX = Math.sin(windRad);
  const wFromZ = -Math.cos(windRad);
  const wMat = new THREE.MeshBasicMaterial({
    color: 0x5ee3d2,
    transparent: true,
    opacity: 0.62,
  });

  for (const lateral of [-2.4, 0, 2.4]) {
    const perpX = -wFromZ * lateral;
    const perpZ = wFromX * lateral;
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(wFromX * 13 + perpX, 2.2, wFromZ * 13 + perpZ),
      new THREE.Vector3(wFromX * 7 + perpX, 2.6, wFromZ * 7 + perpZ),
      new THREE.Vector3(perpX * 0.5, eaveY + 1.8, perpZ * 0.5),
      new THREE.Vector3(-wFromX * 7 + perpX, 3.1, -wFromZ * 7 + perpZ),
    ]);
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.055, 6, false), wMat);
    overlay.add(tube);

    // Ok ucu
    const tip = curve.getPoint(1);
    const tangent = curve.getTangent(1);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.62, 8), wMat);
    cone.position.copy(tip);
    cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tangent);
    overlay.add(cone);
  }

  // 3. Minimal zemin pusula halkası (Güney ok vurgulu!)
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(11.6, 11.78, 64),
    new THREE.MeshBasicMaterial({
      color: 0xe6b873,
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
    })
  );
  ring.rotation.x = -Math.PI * 0.5;
  ring.position.y = 0.06;
  overlay.add(ring);

  // Güney (+Z) altın yön üçgeni
  const southArrow = new THREE.Mesh(
    new THREE.ConeGeometry(0.42, 0.95, 3),
    new THREE.MeshBasicMaterial({ color: 0xe6b873 })
  );
  southArrow.rotation.x = Math.PI * 0.5;
  southArrow.position.set(0, 0.14, 12.25);
  overlay.add(southArrow);

  return { overlay, sunPos, sunColor };
}

/**
 * Ana Parametrik 3B Ev Kurucu — Tek çağrıda tüm mimari modeli, araziyi ve çatı kesit grubunu üretir!
 */
export function buildParametricHouseScene(params) {
  const pal = getPalette();
  const root = new THREE.Group();
  root.name = 'ParametricVillaRoot';

  const {
    massing_type,
    stories,
    width_m: w,
    depth_m: d,
    floor_height_m: fh,
    roof_type,
    roof_pitch_deg,
    eave_m,
    foundation_type,
    slope_pct,
    aspect_deg,
    exterior_material,
    interior_material,
    wwr_south,
    wwr_north,
    wwr_east,
    wwr_west,
    has_louvers,
    has_pool,
    has_pergola,
    has_chimney,
  } = params;

  // 1. Eğimli Gerçek Arazi Topografisi
  buildSlopedTerrain(root, slope_pct, aspect_deg, pal);

  // 2. Temel / Bazalt Kaide / Yamaç Bodrumu
  const baseElevation =
    foundation_type === 'stepped_basalt_basement'
      ? 1.55
      : foundation_type === 'elevated_deck'
        ? 0.85
        : 0.42;

  const houseGroup = new THREE.Group();
  houseGroup.position.y = baseElevation;
  root.add(houseGroup);

  // Bazalt su basmanı / yamaç istinat kütlesi
  addBox(
    root,
    w + 0.5,
    baseElevation + 0.9,
    d + 0.5,
    pal.basalt,
    0,
    (baseElevation - 0.9) * 0.5,
    0
  );

  // Yamaç bodrumu ise bodrum cam kapısı + taş duvar detayı
  if (foundation_type === 'stepped_basalt_basement') {
    addBox(root, w * 0.34, 1.15, 0.12, pal.glass, 0, 0.82, d * 0.5 + 0.24, false, false);
    addBox(root, w * 0.36, 0.08, 0.18, pal.frame, 0, 1.42, d * 0.5 + 0.25);
  }

  // Güney Tik Ahşap Teras Güvertesi + Cam Korkuluk
  const deckD = massing_type === 'courtyard_l' ? 4.4 : 3.2;
  const deckW = w + 1.6;
  addBox(houseGroup, deckW, 0.18, deckD, pal.teak, 0, -0.09, d * 0.5 + deckD * 0.5);
  // Teras cam korkulukları
  addBox(houseGroup, deckW - 0.2, 0.92, 0.04, pal.railingGlass, 0, 0.46, d * 0.5 + deckD - 0.08, false, false);
  addBox(houseGroup, deckW - 0.12, 0.05, 0.07, pal.frame, 0, 0.94, d * 0.5 + deckD - 0.08);

  // Yansıma havuzu (Akdeniz / Avlu / 4+1)
  if (has_pool) {
    const poolW = Math.min(w * 0.62, 6.2);
    const poolD = 2.65;
    const poolZ = d * 0.5 + deckD + poolD * 0.5 - 0.1;
    addBox(houseGroup, poolW + 0.48, 0.48, poolD + 0.48, pal.basalt, 0.4, -0.24, poolZ);
    addBox(houseGroup, poolW, 0.12, poolD, pal.water, 0.4, -0.05, poolZ, false, true);
  }

  // Gölgeli ahşap pergola (Akdeniz / Avlu / Sıcak iklim)
  if (has_pergola) {
    const pgW = w * 0.58;
    const pgD = 3.0;
    const pgZ = d * 0.5 + pgD * 0.5;
    const pgY = fh - 0.12;
    addBox(houseGroup, 0.16, fh, 0.16, pal.frame, -pgW * 0.5, fh * 0.5, d * 0.5 + pgD - 0.12);
    addBox(houseGroup, 0.16, fh, 0.16, pal.frame, pgW * 0.5, fh * 0.5, d * 0.5 + pgD - 0.12);
    addBox(houseGroup, pgW + 0.2, 0.16, 0.16, pal.frame, 0, pgY, d * 0.5 + pgD - 0.12);
    const beams = 9;
    for (let b = 0; b < beams; b++) {
      const bx = -pgW * 0.48 + (b / (beams - 1)) * (pgW * 0.96);
      addBox(houseGroup, 0.08, 0.14, pgD, pal.cedar, bx, pgY + 0.08, pgZ);
    }
  }

  // Dış ve İç Duvar Malzemelerini Çöz
  const matByKey = {
    cedar: pal.cedar,
    travertine: pal.travertine,
    brick: pal.brick,
    plaster: pal.plaster,
  };
  const intMat = matByKey[interior_material] || pal.plaster;
  const groundExtMat =
    exterior_material === 'cedar_stone'
      ? pal.travertine
      : matByKey[exterior_material] || pal.travertine;
  const upperExtMat =
    exterior_material === 'cedar_stone'
      ? pal.cedar
      : matByKey[exterior_material] || pal.cedar;

  // 3. Zemin Kat ve (varsa) Üst Kat Duvarları + İç Mekânlar
  const buildFloorShell = (floorIdx, fw, fd, offsetX = 0, offsetZ = 0) => {
    const floorY = floorIdx * fh;
    const extMat = floorIdx === 0 ? groundExtMat : upperExtMat;
    const fg = new THREE.Group();
    fg.position.set(offsetX, floorY, offsetZ);
    houseGroup.add(fg);

    // Güney (+Z)
    buildPerforatedWall(fg, {
      axis: 'x',
      length: fw,
      height: fh,
      posX: 0,
      posY: 0,
      posZ: fd * 0.5 - 0.17,
      outwardSign: 1,
      wwr: wwr_south,
      extMat,
      intMat,
      pal,
      addLouvers: false,
    });
    // Kuzey (-Z)
    buildPerforatedWall(fg, {
      axis: 'x',
      length: fw,
      height: fh,
      posX: 0,
      posY: 0,
      posZ: -fd * 0.5 + 0.17,
      outwardSign: -1,
      wwr: wwr_north,
      extMat,
      intMat,
      pal,
      addLouvers: false,
    });
    // Doğu (+X)
    buildPerforatedWall(fg, {
      axis: 'z',
      length: fd - 0.68,
      height: fh,
      posX: fw * 0.5 - 0.17,
      posY: 0,
      posZ: 0,
      outwardSign: 1,
      wwr: wwr_east,
      extMat,
      intMat,
      pal,
      addLouvers: false,
    });
    // Batı (-X) — yüksek yaz sıcağında otomatik füme sedir güneş kırıcılı!
    buildPerforatedWall(fg, {
      axis: 'z',
      length: fd - 0.68,
      height: fh,
      posX: -fw * 0.5 + 0.17,
      posY: 0,
      posZ: 0,
      outwardSign: -1,
      wwr: wwr_west,
      extMat,
      intMat,
      pal,
      addLouvers: has_louvers,
    });

    // İç parke + mobilya + iç bölme duvarları
    buildInteriorFurniture(fg, fw, fd, 0, floorIdx > 0, intMat, pal);

    // Ara kat betonarme döşeme + 55 cm traverten konsol silme (2 katlı yapılarda)
    if (floorIdx === 0 && stories === 2) {
      const corniceOut = massing_type === 'hillside_terrace' ? 1.15 : 0.58;
      addBox(houseGroup, fw + 0.36, 0.24, fd + corniceOut, pal.travertine, offsetX, fh, offsetZ + corniceOut * 0.35);
      // Üst balkon cam korkuluk
      addBox(
        houseGroup,
        fw * 0.62,
        0.92,
        0.04,
        pal.railingGlass,
        offsetX,
        fh + 0.58,
        offsetZ + fd * 0.5 + corniceOut * 0.72,
        false,
        false
      );
      addBox(
        houseGroup,
        fw * 0.64,
        0.05,
        0.07,
        pal.frame,
        offsetX,
        fh + 1.05,
        offsetZ + fd * 0.5 + corniceOut * 0.72
      );
    }
  };

  // Ana kütle
  buildFloorShell(0, w, d, 0, 0);

  // L-Avlu kanadı (courtyard_l seçildiyse sol güneye uzanan gölgeli kanat!)
  const lWingGroup = new THREE.Group();
  houseGroup.add(lWingGroup);
  if (massing_type === 'courtyard_l') {
    const lw = Math.max(3.4, w * 0.34);
    const ld = 3.8;
    const lx = -w * 0.5 + lw * 0.5;
    const lz = d * 0.5 + ld * 0.5 - 0.2;
    addBox(lWingGroup, lw, fh, ld, groundExtMat, lx, fh * 0.5, lz);
    addBox(lWingGroup, 0.06, fh * 0.74, ld * 0.58, pal.glass, lx + lw * 0.5 + 0.02, fh * 0.45, lz, false, false);
    addBox(lWingGroup, lw + 0.7, 0.22, ld + 0.7, pal.zinc, lx, fh + 0.11, lz);
  }

  // Üst kat (eğimli yamaç tipinde güneye 1.1m konsol uzanır!)
  const upperOffsetZ = massing_type === 'hillside_terrace' ? 0.85 : 0;
  if (stories === 2) {
    buildFloorShell(1, w, d, 0, upperOffsetZ);
  }

  // 4. Çatı Grubu (Cutaway modunda pürüzsüz yukarı kalkıp kaybolur!)
  const roofGroup = new THREE.Group();
  roofGroup.name = 'RoofCutawayGroup';
  roofGroup.position.z = stories === 2 ? upperOffsetZ : 0;
  houseGroup.add(roofGroup);

  const roofTopY = stories * fh;
  buildRoof(roofGroup, {
    roofType: roof_type,
    pitchDeg: roof_pitch_deg,
    eaveM: eave_m,
    w,
    d,
    topY: roofTopY,
    hasChimney: has_chimney,
    pal,
  });

  // 5. Çevre Bağlamı (Orman, Komşu Binalar, Güney Güneş Engeli)
  buildContextEnvironment(root, params, pal);

  // 6. Güneş & Rüzgâr 3B Analiz Katmanı
  const { overlay, sunPos, sunColor } = buildBioclimaticOverlay(params, 'summer');
  root.add(overlay);

  return {
    root,
    roofGroup,
    overlayGroup: overlay,
    sunPos,
    sunColor,
    centerY: baseElevation + roofTopY * 0.45,
  };
}
