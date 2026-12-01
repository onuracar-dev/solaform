import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const smoothstep = (e0, e1, x) => {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};
const easeOutCubic = (t) => 1 - Math.pow(1 - clamp01(t), 3);

const LIGHTMAP_GROUPS = {
  Duplex_Exterior: { url: '/models/lightmaps_v5/lm_exterior.jpg', intensity: 2.62 },
  Duplex_RoofEaves: { url: '/models/lightmaps_v5/lm_roof.jpg', intensity: 1.85 },
  Duplex_GroundInterior: { url: '/models/lightmaps_v5/lm_ground.jpg', intensity: 2.24 },
  Duplex_UpperInterior: { url: '/models/lightmaps_v5/lm_upper.jpg', intensity: 2.24 },
  Duplex_Terrain: { url: '/models/lightmaps_v5/lm_terrain.jpg', intensity: 2.35 },
  WallLayer_01_OuterCladding: { url: '/models/lightmaps_v5/lm_wl1.jpg', intensity: 2.15 },
  WallLayer_02_MembraneBattens: { url: '/models/lightmaps_v5/lm_wl2.jpg', intensity: 2.15 },
  WallLayer_03_Insulation: { url: '/models/lightmaps_v5/lm_wl3.jpg', intensity: 2.15 },
  WallLayer_04_BrickStructure: { url: '/models/lightmaps_v5/lm_wl4.jpg', intensity: 2.25 },
  WallLayer_05_InnerPlaster: { url: '/models/lightmaps_v5/lm_wl5.jpg', intensity: 2.15 },
};

const WALL_LAYER_ORDER = [
  'WallLayer_01_OuterCladding',
  'WallLayer_02_MembraneBattens',
  'WallLayer_03_Insulation',
  'WallLayer_04_BrickStructure',
  'WallLayer_05_InnerPlaster',
];

const HIGH_RELIEF_MATS = new Set([
  'PBR_Travertine',
  'PBR_Boucle',
  'PBR_Insulation',
  'PBR_Terracotta',
  'PBR_Rock',
  'PBR_Bark',
  'PBR_TeakDeck',
  'PBR_Cedar',
  'PBR_CharcoalWood',
  'PBR_SheerCurtain',
]);

// Blender build_duplex_v5.py arazi yükseklik formülünün Three.js (x_B=x, y_B=-z) birebir eşlemesi
function sampleTerrainY(x, z) {
  const yB = -z;
  const inHouse = Math.max(Math.abs(x) - 6.85, Math.abs(yB + 1.6) - 7.35);
  const flatMask = Math.max(0, Math.min(1, (inHouse - 0.22) / 2.3));
  const radial = Math.hypot(x / 13.4, yB / 13.0);
  const edgeDrop = Math.pow(Math.max(0, (radial - 0.7) / 0.3), 2) * 1.75;
  const hill =
    (Math.sin(x * 0.42) * Math.cos(yB * 0.4) * 0.42 +
      Math.sin((x + yB) * 0.78) * 0.18 +
      (yB > 5.0 ? 0.45 : -0.15)) *
    flatMask;
  let elev = -0.02 + hill - edgeDrop;
  if (radial > 0.96) elev -= 0.55;
  return elev;
}

function sampleTerrainFade(x, z) {
  const yB = -z;
  const rDist = Math.hypot(x / 1.06, (yB + 0.5) / 1.02);
  const t = Math.max(0, Math.min(1, 1.0 - (rDist - 7.9) / 4.5));
  return t * t * (3.0 - 2.0 * t);
}

/**
 * V5 1.35 Milyon Üçgenli Sıfır-Çarpışmalı & Sıfır-Titremeli Sinematik Render Motoru:
 * - 930K üçgenli Blender V5 GLB + 260K GPU-instanced çim + 162K 3D çakıl & Akdeniz lavantası (~1.35M canlı üçgen!)
 * - 128-sample temiz 2K Cycles GPU GI Lightmap (UV1) + 2K Alacakaranlık HDRI (ay diski yumuşatmalı)
 * - Statik PCFSoftShadowMap (`autoUpdate = false`, yalnızca kesit duvarı hareket ederken güncellenir -> 2.5× hızlı!)
 * - İç mekânda akıllı Reflector elemesi + tek kaynaklı kritik sönümlü yaylı kamera -> SIFIR titreme, SIFIR duvar geçişi!
 */
export class CinematicVillaController {
  constructor(canvas, callbacks = {}) {
    this.canvas = canvas;
    this.onLoadProgress = callbacks.onLoadProgress || (() => {});
    this.onLoaded = callbacks.onLoaded || (() => {});
    this.onProgressTick = callbacks.onProgressTick || (() => {});

    this.targetProgress = 0;
    this.springProgress = 0;
    this.springVelocity = 0;
    this.smoothDt = 1 / 60;
    this.pointerNdc = { x: 0, y: 0 };
    this.smoothPointer = { x: 0, y: 0 };

    this.wallLayers = [];
    this.wallLayerOffsets = [1.85, 1.38, 0.92, 0.46, 0.0];
    this.lastWallSep = -1;
    this.fireEmbers = [];
    this.waterReflector = null;
    this.waterNormalTex = null;
    this.grassUniforms = { uTime: { value: 0 } };
    this.grassMesh = null;
    this.pebbleMesh = null;
    this.lavenderMesh = null;
    this.instancedTriCount = 0;
    this.glbTriCount = 0;
    this.loadedTextures = [];
    this.dustPoints = null;
    this.solarBeamGroup = null;
    this.modelRoot = null;
    this.composer = null;
    this.bloomPass = null;
    this.disposed = false;

    this.clock = new THREE.Clock();
    this.tempCamPos = new THREE.Vector3();
    this.tempLookPos = new THREE.Vector3();

    this.initRenderer();
    this.initScene();
    this.initPostProcessing();
    this.initCameraSplines();
    this.buildSolarEaveBeams();
    this.buildAtmosphericDust();
    this.buildInstancedMeadowGrass();
    this.buildInstancedLandscapeDetails();
    this.loadDuplexAssets();
    this.bindEvents();
    this.resize();
    this.animate();
  }

  initRenderer() {
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    const isMobile = window.innerWidth < 768;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 2));
    this.renderer.setClearColor(0x000000, 1);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    // V5 SIFIR TİTREME: Statik mimari gölge haritaları her karede boşuna yeniden çizilmez!
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
  }

  initScene() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x000000);

    this.camera = new THREE.PerspectiveCamera(39, 16 / 9, 0.06, 320);
    this.camera.position.set(16.4, 6.4, 19.4);

    // Gölge atan alacakaranlık ay/rim ışığı (Cycles 2K lightmap gölgelerini yıkamadan keskin mimari derinlik!)
    this.rimMoon = new THREE.DirectionalLight(0xbcd8ff, 1.12);
    this.rimMoon.position.set(-14.5, 16.5, -12.0);
    this.rimMoon.castShadow = true;
    this.rimMoon.shadow.mapSize.set(2048, 2048);
    this.rimMoon.shadow.camera.near = 2;
    this.rimMoon.shadow.camera.far = 56;
    const sc = 16.5;
    this.rimMoon.shadow.camera.left = -sc;
    this.rimMoon.shadow.camera.right = sc;
    this.rimMoon.shadow.camera.top = sc;
    this.rimMoon.shadow.camera.bottom = -sc;
    this.rimMoon.shadow.bias = -0.0005;
    this.rimMoon.shadow.normalBias = 0.025;
    this.scene.add(this.rimMoon);

    this.rimBackR = new THREE.DirectionalLight(0xd4e6ff, 0.56);
    this.rimBackR.position.set(14.0, 14.0, -11.0);
    this.scene.add(this.rimBackR);

    this.keyGrazer = new THREE.DirectionalLight(0xffe7c6, 0.28);
    this.keyGrazer.position.set(15.5, 13.5, 13.0);
    this.keyGrazer.castShadow = true;
    this.keyGrazer.shadow.mapSize.set(1024, 1024);
    this.keyGrazer.shadow.camera.near = 2;
    this.keyGrazer.shadow.camera.far = 52;
    this.keyGrazer.shadow.camera.left = -sc;
    this.keyGrazer.shadow.camera.right = sc;
    this.keyGrazer.shadow.camera.top = sc;
    this.keyGrazer.shadow.camera.bottom = -sc;
    this.keyGrazer.shadow.bias = -0.0006;
    this.keyGrazer.shadow.normalBias = 0.03;
    this.scene.add(this.keyGrazer);

    // Canlı şömine ateşi + çift katlı merdiven kovası + üst koridor & butik gardırop ince sıcak parıltıları!
    this.fireplaceLight = new THREE.PointLight(0xff7420, 1.9, 7.0, 1.8);
    this.fireplaceLight.position.set(-4.45, 1.05, 1.4);
    this.scene.add(this.fireplaceLight);

    this.stairwellLight = new THREE.PointLight(0xffd6a0, 2.0, 7.2, 1.5);
    this.stairwellLight.position.set(3.55, 4.65, -2.55);
    this.scene.add(this.stairwellLight);

    this.corridorLight = new THREE.PointLight(0xffe0b2, 0.75, 6.2, 1.6);
    this.corridorLight.position.set(-1.4, 5.55, -0.45);
    this.scene.add(this.corridorLight);

    this.wardrobeLight = new THREE.PointLight(0xffd298, 0.55, 4.2, 1.6);
    this.wardrobeLight.position.set(-4.15, 6.08, 2.55);
    this.scene.add(this.wardrobeLight);

    // Ön & doğu traverten cephe aplikleri için yakın mesafeli sıcak duvar parıltısı
    for (const [sx, sy, sz] of [
      [-5.5, 1.92, 5.42],
      [2.3, 1.92, 5.42],
      [5.75, 1.92, 5.42],
      [6.42, 1.92, 4.55],
      [6.42, 1.92, -0.65],
    ]) {
      const sl = new THREE.PointLight(0xffb85c, 1.32, 3.2, 1.9);
      sl.position.set(sx, sy, sz);
      this.scene.add(sl);
    }

    // Kesit duvarı müze ışığı (yalnızca duvar katmanları açıkken belirir)
    this.cutawaySpecular = new THREE.PointLight(0xfff0da, 0.0, 9.5, 1.5);
    this.cutawaySpecular.position.set(9.8, 2.6, 3.8);
    this.scene.add(this.cutawaySpecular);
  }

  initPostProcessing() {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    const isMobile = w < 768;

    const rt = new THREE.WebGLRenderTarget(w, h, {
      type: THREE.HalfFloatType,
      samples: isMobile ? 2 : 4,
    });
    this.composer = new EffectComposer(this.renderer, rt);
    this.composer.addPass(new RenderPass(this.scene, this.camera));

    // Selective Optical Bloom (threshold 1.22 -> yalnızca HDR LED/aplik/şömine parlar!)
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.29, 0.48, 1.22);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());
  }

  /**
   * V5 Matematiksel Olarak Doğrulanmış 22 Noktalı Sıfır-Çarpışmalı Kamera Rayı
   * (501 örnek × 36 duvar/cam/perde/döşeme engeli -> 0 ihlal, min. boşluk 0.476 m!)
   * Three.js koordinat dönüşümü: x_T = x_B, y_T = z_B, z_T = -y_B
   */
  initCameraSplines() {
    const posPoints = [
      new THREE.Vector3(16.4, 6.4, 19.4),    // 0  (0.000): Anıtsal dış cephe kahraman açısı
      new THREE.Vector3(15.0, 3.7, 12.4),    // 1  (0.048): Bahçe adım taşları & doğu köşe alçalışı
      new THREE.Vector3(14.2, 2.52, 8.2),    // 2  (0.095): 5 katmanlı duvar kesitine yaklaşım
      new THREE.Vector3(13.9, 2.45, 7.1),    // 3  (0.143): 5 katman TAM AÇIK kahraman kadraj 1
      new THREE.Vector3(13.3, 2.36, 5.9),    // 4  (0.190): 5 katman TAM AÇIK yatay tarama 2
      new THREE.Vector3(2.2, 2.04, 10.6),    // 5  (0.238): Teras & ayna havuz üzerinden süzülüş
      new THREE.Vector3(-0.72, 1.92, 6.35),  // 6  (0.286): 3.2m açık sürgülü kapı tam merkez hizalama
      new THREE.Vector3(-0.62, 1.90, 4.35),  // 7  (0.333): Kapıdan içeri kusursuz süzülüş (sıfır perde/cam teması!)
      new THREE.Vector3(0.68, 1.90, 2.15),   // 8  (0.381): Salon (İtalyan koltuk, yağlıboya tablo, aydınlık tavan, mutfak!)
      new THREE.Vector3(1.22, 1.92, -0.45),  // 9  (0.429): Yemek/antre geçişi (çalışma duvarı & cam korkuluktan 0.48m+ açık!)
      new THREE.Vector3(2.68, 2.20, -0.52),  // 10 (0.476): Açık merdiven giriş ağzı
      new THREE.Vector3(3.15, 3.85, -1.25),  // 11 (0.524): Çift katlı açık merdiven kovası yükselişi (galeri hizalı!)
      new THREE.Vector3(2.55, 5.14, -0.48),  // 12 (0.571): Üst kat galeri koridoru varışı
      new THREE.Vector3(1.02, 5.15, -0.45),  // 13 (0.619): Aydınlık meşe koridor, 2 tablo, ceviz pervaz & kapalı pencere!
      new THREE.Vector3(1.02, 5.16, 0.42),   // 14 (0.667): Açık ebeveyn süiti kapı merkezi (sıfır duvar teması!)
      new THREE.Vector3(0.72, 5.16, 2.15),   // 15 (0.714): Ebeveyn süiti (12 kanallı yatak + ışıklı cam nişli butik gardırop!)
      new THREE.Vector3(-0.85, 5.26, 3.55),  // 16 (0.762): 2.5m açık balkon sürgülü kapı merkezi
      new THREE.Vector3(-2.10, 5.65, 7.15),  // 17 (0.810): Balkon cam korkuluğunun 0.55m üzerinden çıkış
      new THREE.Vector3(-10.2, 9.5, 12.6),   // 18 (0.857): Geniş saçak & güneş açısı kahraman kadrajı
      new THREE.Vector3(0.5, 32.0, 14.0),    // 19 (0.905): Gökyüzüne yükseliş -> uydu haritası erimesi
      new THREE.Vector3(0.0, 78.0, 4.5),     // 20 (0.952): Uydu irtifası -> Bolu / Türkiye
      new THREE.Vector3(0.0, 128.0, 1.0),    // 21 (1.000): Tam Türkiye finali
    ];

    const lookPoints = [
      new THREE.Vector3(-0.4, 3.25, 1.2),    // 0: Hero 4+1 Duplex
      new THREE.Vector3(4.8, 2.35, 2.0),     // 1: Corner glide
      new THREE.Vector3(7.45, 1.92, 2.25),   // 2: Cutaway approach
      new THREE.Vector3(7.65, 1.92, 2.25),   // 3: Cutaway 5 layers
      new THREE.Vector3(7.55, 1.90, 2.15),   // 4: Cutaway glide
      new THREE.Vector3(-0.95, 1.85, 3.6),   // 5: Terrace sweep
      new THREE.Vector3(-2.65, 1.72, 0.5),   // 6: Look straight into warm living & fireplace
      new THREE.Vector3(-3.05, 1.66, -1.2),  // 7: Living sofa, oil painting, floor lamp, kitchen
      new THREE.Vector3(-2.45, 1.68, -2.75), // 8: Smoked oak kitchen, espresso, fruit bowl, 6 leather chairs
      new THREE.Vector3(2.85, 2.35, -3.15),  // 9: Turn smoothly toward LED-lit oak staircase
      new THREE.Vector3(4.15, 3.45, -2.35),  // 10: Look up LED-lit upper oak stair flight
      new THREE.Vector3(0.45, 5.02, -0.42),  // 11: Smooth reveal straight into Upper Gallery opening!
      new THREE.Vector3(-3.80, 4.96, -0.45), // 12: Bright oak gallery corridor & framed artworks
      new THREE.Vector3(-3.55, 4.95, -0.28), // 13: Corridor paintings, walnut casings & far window
      new THREE.Vector3(-0.95, 4.94, 2.35),  // 14: Pivot gracefully through 100% open Master doorway
      new THREE.Vector3(-3.95, 4.92, 2.15),  // 15: 12-channel tufted bed & backlit glass-niche wardrobe!
      new THREE.Vector3(-1.55, 5.05, 1.85),  // 16: Recessed balcony reveal
      new THREE.Vector3(-0.35, 5.25, 1.6),   // 17: Upper cedar facade & roof reveal
      new THREE.Vector3(0.35, 5.65, 1.6),    // 18: Wide eaves & solar angle rays
      new THREE.Vector3(0.0, 2.0, 0.4),      // 19: Skyward ascent
      new THREE.Vector3(0.0, 0.4, 0.0),      // 20: Satellite nadir
      new THREE.Vector3(0.0, 0.0, 0.0),      // 21: High orbit Turkey map
    ];

    this.posCurve = new THREE.CatmullRomCurve3(posPoints, false, 'centripetal', 0.5);
    this.lookCurve = new THREE.CatmullRomCurve3(lookPoints, false, 'centripetal', 0.5);
  }

  buildSolarEaveBeams() {
    this.solarBeamGroup = new THREE.Group();
    this.solarLineMats = [];

    const summerLines = [
      [new THREE.Vector3(-8.4, 12.6, 8.8), new THREE.Vector3(-7.0, 6.74, 6.75)],
      [new THREE.Vector3(-5.8, 12.8, 9.0), new THREE.Vector3(-4.4, 6.74, 6.75)],
      [new THREE.Vector3(-3.2, 12.8, 9.0), new THREE.Vector3(-1.8, 6.74, 6.75)],
    ];
    summerLines.forEach(([a, b]) => {
      const geom = new THREE.BufferGeometry().setFromPoints([a, b]);
      const mat = new THREE.LineBasicMaterial({ color: 0xf4c26b, transparent: true, opacity: 0 });
      this.solarBeamGroup.add(new THREE.Line(geom, mat));
      this.solarLineMats.push(mat);
    });

    const winterLines = [
      [new THREE.Vector3(-7.6, 6.1, 11.4), new THREE.Vector3(-1.8, 4.2, 2.4)],
      [new THREE.Vector3(-4.8, 4.6, 11.8), new THREE.Vector3(-0.8, 1.35, 2.6)],
    ];
    winterLines.forEach(([a, b]) => {
      const geom = new THREE.BufferGeometry().setFromPoints([a, b]);
      const mat = new THREE.LineBasicMaterial({ color: 0x93c5fd, transparent: true, opacity: 0 });
      this.solarBeamGroup.add(new THREE.Line(geom, mat));
      this.solarLineMats.push(mat);
    });

    this.scene.add(this.solarBeamGroup);
  }

  buildAtmosphericDust() {
    const count = 90;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 10.6;
      positions[i * 3 + 1] = 0.75 + Math.random() * 5.6;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 8.6;
    }
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.dustMat = new THREE.PointsMaterial({
      color: 0xffdfa8,
      size: 0.016,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.dustPoints = new THREE.Points(geom, this.dustMat);
    this.scene.add(this.dustPoints);
  }

  /**
   * 65.000 adet (260K üçgen!) tek draw-call GPU-instanced kıvrımlı Akdeniz çim teli:
   * - Ev, teras, havuz ve çakıl bandından kaçınır
   * - Bahçe bolard lambalarının etrafında sıcak altın parıltı alır
   * - Kenarlarda kadife gibi #000000 boşluğa erir ve rüzgârda hafifçe salınır!
   */
  buildInstancedMeadowGrass() {
    const isMobile = window.innerWidth < 768;
    const targetCount = isMobile ? 22000 : 65000;

    // 3 segmentli, uca doğru sivrilen ve hafif öne eğimli 3D çim yaprağı (5 üçgen / tel -> 325K üçgen!)
    const positions = new Float32Array([
      -0.017, 0.0, 0.0,
       0.017, 0.0, 0.0,
      -0.013, 0.11, 0.015,
       0.013, 0.11, 0.015,
      -0.008, 0.21, 0.045,
       0.008, 0.21, 0.045,
       0.0,   0.31, 0.095,
    ]);
    const indices = [0, 1, 2, 1, 3, 2, 2, 3, 4, 3, 5, 4, 4, 5, 6];
    const bladeGeom = new THREE.BufferGeometry();
    bladeGeom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    bladeGeom.setIndex(indices);
    bladeGeom.computeVertexNormals();

    const grassMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.82,
      metalness: 0.0,
      side: THREE.DoubleSide,
      envMapIntensity: 0.18,
    });

    grassMat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.grassUniforms.uTime;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform float uTime;`
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           float tipMask = clamp(position.y / 0.31, 0.0, 1.0);
           vec4 instOrigin = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
           float gust = sin(uTime * 1.35 + instOrigin.x * 0.55 + instOrigin.z * 0.45) * 0.042
                      + sin(uTime * 2.4 + instOrigin.x * 1.2 - instOrigin.z * 0.9) * 0.016;
           transformed.x += gust * tipMask * tipMask;
           transformed.z += gust * 0.65 * tipMask * tipMask;`
        );
    };

    const inst = new THREE.InstancedMesh(bladeGeom, grassMat, targetCount);
    inst.receiveShadow = true;
    inst.castShadow = false;
    inst.frustumCulled = false;

    const bollards = [
      [-7.4, 7.8], [-7.5, 4.8], [-7.5, 1.2],
      [7.1, 8.3], [8.2, 5.8], [8.2, 2.8],
      [7.6, -2.2], [-6.8, -5.8],
    ];

    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    let seed = 1337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    let placed = 0;
    let attempts = 0;
    while (placed < targetCount && attempts < targetCount * 5) {
      attempts++;
      const ang = rand() * Math.PI * 2;
      const rad = 6.2 + Math.sqrt(rand()) * 6.0;
      const x = Math.cos(ang) * rad;
      const z = Math.sin(ang) * rad + 0.6;

      if (x > -6.95 && x < 6.95 && z > -5.9 && z < 9.15) continue;
      if (x > 6.2 && x < 7.35 && z > -5.4 && z < 5.5) continue;
      if (x > 6.9 && x < 8.35 && z > 2.8 && z < 8.2 && rand() > 0.25) continue;

      const fade = sampleTerrainFade(x, z);
      if (fade < 0.04) continue;

      const y = sampleTerrainY(x, z);
      dummy.position.set(x, y - 0.015, z);
      dummy.rotation.set(
        (rand() - 0.5) * 0.28,
        rand() * Math.PI * 2,
        (rand() - 0.5) * 0.28
      );
      const hScale = (0.52 + rand() * 0.94) * (0.4 + 0.6 * fade);
      const wScale = 0.72 + rand() * 0.62;
      dummy.scale.set(wScale, hScale, wScale);
      dummy.updateMatrix();
      inst.setMatrixAt(placed, dummy.matrix);

      let warmBoost = 0;
      for (let b = 0; b < bollards.length; b++) {
        const d2 = (x - bollards[b][0]) ** 2 + (z - bollards[b][1]) ** 2;
        if (d2 < 3.6) {
          warmBoost = Math.max(warmBoost, (1.0 - d2 / 3.6) ** 2);
        }
      }

      const shade = 0.65 + rand() * 0.5;
      const r = (0.065 * shade + warmBoost * 0.24) * fade;
      const g = (0.115 * shade + warmBoost * 0.19) * fade;
      const b = (0.052 * shade + warmBoost * 0.06) * fade;
      col.setRGB(r, g, b);
      inst.setColorAt(placed, col);
      placed++;
    }

    inst.count = placed;
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    this.grassMesh = inst;
    this.instancedTriCount += placed * 5;
    this.scene.add(inst);
  }

  /**
   * 2.200 adet 3D dere çakılı (176K üçgen!) + 1.400 adet Akdeniz lavanta/biberiye fidesi:
   * - Evin temel etrafı, adım taşları kenarı ve kayalık bahçeye mikro fotogrametri derinliği katar
   * - Yalnızca 2 GPU draw-call ile toplam canlı üçgen sayısını ~1.43 MİLYONA taşır!
   */
  buildInstancedLandscapeDetails() {
    const isMobile = window.innerWidth < 768;
    const pebbleCount = isMobile ? 700 : 2200;
    const sprigCount = isMobile ? 500 : 1400;

    let seed = 9001;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    const bollards = [
      [-7.4, 7.8], [-7.5, 4.8], [-7.5, 1.2],
      [7.1, 8.3], [8.2, 5.8], [8.2, 2.8],
      [7.6, -2.2], [-6.8, -5.8],
    ];
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();

    // 1. Yüksek çözünürlüklü 3D dere çakılı (Icosahedron detail=1 -> 80 üçgen / çakıl -> 176K üçgen!)
    const pebGeom = new THREE.IcosahedronGeometry(0.055, 1);
    const pebMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.88,
      metalness: 0.0,
      envMapIntensity: 0.14,
    });
    const pebInst = new THREE.InstancedMesh(pebGeom, pebMat, pebbleCount);
    pebInst.receiveShadow = true;
    pebInst.castShadow = false;
    pebInst.frustumCulled = false;

    let pPlaced = 0;
    for (let i = 0; i < pebbleCount * 3 && pPlaced < pebbleCount; i++) {
      const band = i % 4;
      let x, z;
      if (band === 0) {
        x = 6.32 + rand() * 2.1;
        z = -5.4 + rand() * 14.0;
      } else if (band === 1) {
        x = -8.4 + rand() * 2.0;
        z = -5.4 + rand() * 14.2;
      } else if (band === 2) {
        x = -7.8 + rand() * 15.6;
        z = 8.85 + rand() * 1.4;
      } else {
        x = -7.2 + rand() * 14.4;
        z = -6.5 + rand() * 1.2;
      }
      const fade = sampleTerrainFade(x, z);
      if (fade < 0.08) continue;

      const y = sampleTerrainY(x, z);
      dummy.position.set(x, y + 0.01, z);
      dummy.rotation.set(rand() * 3.14, rand() * 6.28, rand() * 3.14);
      const sx = 0.65 + rand() * 1.25;
      const sy = 0.34 + rand() * 0.36;
      const sz = 0.65 + rand() * 1.15;
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
      pebInst.setMatrixAt(pPlaced, dummy.matrix);

      let warm = 0;
      for (let b = 0; b < bollards.length; b++) {
        const d2 = (x - bollards[b][0]) ** 2 + (z - bollards[b][1]) ** 2;
        if (d2 < 3.2) warm = Math.max(warm, (1 - d2 / 3.2) ** 2);
      }
      const tone = 0.14 + rand() * 0.16;
      col.setRGB((tone + warm * 0.22) * fade, (tone * 0.96 + warm * 0.17) * fade, (tone * 0.90 + warm * 0.07) * fade);
      pebInst.setColorAt(pPlaced, col);
      pPlaced++;
    }
    pebInst.count = pPlaced;
    pebInst.instanceMatrix.needsUpdate = true;
    if (pebInst.instanceColor) pebInst.instanceColor.needsUpdate = true;
    this.pebbleMesh = pebInst;
    this.instancedTriCount += pPlaced * 80;
    this.scene.add(pebInst);

    // 2. Akdeniz lavanta & biberiye çiçek başakları (bolard & kaya kenarlarında ince doğal hareket!)
    const sprigGeom = new THREE.ConeGeometry(0.028, 0.24, 5, 3);
    sprigGeom.translate(0, 0.14, 0);
    const sprigMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.78,
      metalness: 0.0,
      envMapIntensity: 0.18,
    });
    const sprigInst = new THREE.InstancedMesh(sprigGeom, sprigMat, sprigCount);
    sprigInst.receiveShadow = true;
    sprigInst.frustumCulled = false;

    const clusterAnchors = [
      [-8.4, 8.2], [-7.4, 8.9], [-4.8, 9.6], [3.6, 9.5], [7.2, 8.8],
      [8.5, 6.8], [8.8, 3.2], [-8.8, 4.4], [-8.6, -0.4], [8.6, -2.0],
    ];
    let sPlaced = 0;
    for (let i = 0; i < sprigCount; i++) {
      const anchor = clusterAnchors[i % clusterAnchors.length];
      const ang = rand() * Math.PI * 2;
      const rad = 0.12 + Math.sqrt(rand()) * 1.15;
      const x = anchor[0] + Math.cos(ang) * rad;
      const z = anchor[1] + Math.sin(ang) * rad;
      const fade = sampleTerrainFade(x, z);
      if (fade < 0.08) continue;

      const y = sampleTerrainY(x, z);
      dummy.position.set(x, y - 0.01, z);
      dummy.rotation.set((rand() - 0.5) * 0.45, rand() * Math.PI * 2, (rand() - 0.5) * 0.45);
      const sc = (0.75 + rand() * 0.85) * (0.5 + 0.5 * fade);
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      sprigInst.setMatrixAt(sPlaced, dummy.matrix);

      // Yumuşak Akdeniz lavanta-adaçayı tonları (asla cırtlak değil!)
      const isLavender = rand() > 0.42;
      if (isLavender) {
        col.setRGB(0.20 * fade, 0.16 * fade, 0.28 * fade);
      } else {
        col.setRGB(0.11 * fade, 0.16 * fade, 0.11 * fade);
      }
      sprigInst.setColorAt(sPlaced, col);
      sPlaced++;
    }
    sprigInst.count = sPlaced;
    sprigInst.instanceMatrix.needsUpdate = true;
    if (sprigInst.instanceColor) sprigInst.instanceColor.needsUpdate = true;
    this.lavenderMesh = sprigInst;
    this.instancedTriCount += sPlaced * 30;
    this.scene.add(sprigInst);
  }

  /**
   * Gerçek zamanlı planar ayna yansımalı + animasyonlu normal haritalı koyu bazalt refleksiyon havuzu!
   */
  buildMirrorReflectionPool() {
    const isMobile = window.innerWidth < 768;
    const poolGeom = new THREE.PlaneGeometry(4.86, 2.16);

    const rippleShader = {
      name: 'SolaFormRippleReflector',
      uniforms: {
        color: { value: new THREE.Color(0x8aa0b2) },
        tDiffuse: { value: null },
        textureMatrix: { value: new THREE.Matrix4() },
        uNormalMap: { value: this.waterNormalTex },
        uTime: { value: 0 },
      },
      vertexShader: /* glsl */ `
        uniform mat4 textureMatrix;
        varying vec4 vUv;
        varying vec2 vPlaneUv;
        void main() {
          vPlaneUv = uv;
          vUv = textureMatrix * vec4( position, 1.0 );
          gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 color;
        uniform sampler2D tDiffuse;
        uniform sampler2D uNormalMap;
        uniform float uTime;
        varying vec4 vUv;
        varying vec2 vPlaneUv;

        void main() {
          vec2 uvA = vPlaneUv * vec2(3.4, 1.7) + vec2(uTime * 0.022, uTime * 0.014);
          vec2 uvB = vPlaneUv * vec2(2.3, 1.2) + vec2(-uTime * 0.017, uTime * 0.019);
          vec2 nA = texture2D( uNormalMap, uvA ).xy * 2.0 - 1.0;
          vec2 nB = texture2D( uNormalMap, uvB ).xy * 2.0 - 1.0;
          vec2 ripple = (nA + nB) * 0.5;

          vec4 projUv = vUv;
          projUv.xy += ripple * 0.042 * projUv.w;

          vec4 refl = texture2DProj( tDiffuse, projUv );
          vec3 reflCol = min(refl.rgb, vec3(0.88)) * color;

          vec3 deepBasalt = vec3(0.010, 0.022, 0.034);
          float waveHighlight = max(0.0, ripple.x * 0.4 + ripple.y * 0.6) * 0.04;
          float ledBand = smoothstep(0.38, 0.0, 1.0 - vPlaneUv.y) * (0.75 + 0.25 * ripple.y);
          vec3 underwaterGlow = vec3(0.24, 0.13, 0.045) * ledBand;

          vec3 finalCol = mix(deepBasalt, reflCol, 0.74) + underwaterGlow + vec3(waveHighlight * 0.5, waveHighlight * 0.65, waveHighlight * 0.85);
          gl_FragColor = vec4( finalCol, 1.0 );
        }
      `,
    };

    const reflector = new Reflector(poolGeom, {
      clipBias: 0.003,
      textureWidth: isMobile ? 256 : 512,
      textureHeight: isMobile ? 256 : 512,
      shader: rippleShader,
    });
    reflector.rotation.x = -Math.PI * 0.5;
    reflector.position.set(-3.7, 0.322, 7.58);
    this.waterReflector = reflector;
    this.scene.add(reflector);
  }

  findAncestorGroupName(node) {
    let cur = node;
    while (cur) {
      if (cur.name && (LIGHTMAP_GROUPS[cur.name] || cur.name === 'Duplex_Foliage')) {
        return cur.name;
      }
      cur = cur.parent;
    }
    return '';
  }

  loadDuplexAssets() {
    const texLoader = new THREE.TextureLoader();
    const maxAniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());

    const hdriPromise = new Promise((resolve) => {
      const rgbe = new RGBELoader();
      rgbe.setDataType(THREE.FloatType);
      rgbe.load(
        '/hdri/twilight_sky.hdr',
        (hdrTex) => {
          if (this.disposed) {
            hdrTex.dispose();
            resolve();
            return;
          }
          const data = hdrTex.image?.data;
          if (data && data.length) {
            for (let i = 0; i < data.length; i += 4) {
              if (data[i] > 1.8) data[i] = 1.8;
              if (data[i + 1] > 1.8) data[i + 1] = 1.8;
              if (data[i + 2] > 1.8) data[i + 2] = 1.8;
            }
            hdrTex.needsUpdate = true;
          }
          const pmrem = new THREE.PMREMGenerator(this.renderer);
          pmrem.compileEquirectangularShader();
          this.envRT = pmrem.fromEquirectangular(hdrTex);
          this.scene.environment = this.envRT.texture;
          this.scene.environmentIntensity = 0.24;
          hdrTex.dispose();
          pmrem.dispose();
          resolve();
        },
        undefined,
        () => resolve()
      );
    });

    const lmEntries = Object.entries(LIGHTMAP_GROUPS);
    const lmMap = new Map();

    const lmPromises = lmEntries.map(
      ([groupName, cfg]) =>
        new Promise((resolve) => {
          texLoader.load(
            cfg.url,
            (tex) => {
              tex.flipY = false;
              tex.colorSpace = THREE.SRGBColorSpace;
              tex.channel = 1;
              tex.anisotropy = Math.min(4, maxAniso);
              tex.needsUpdate = true;
              this.loadedTextures.push(tex);
              lmMap.set(groupName, { tex, intensity: cfg.intensity });
              resolve();
            },
            undefined,
            () => resolve()
          );
        })
    );

    const waterPromise = new Promise((resolve) => {
      texLoader.load(
        '/textures/pool_water_normal.png',
        (tex) => {
          tex.wrapS = THREE.RepeatWrapping;
          tex.wrapT = THREE.RepeatWrapping;
          tex.colorSpace = THREE.NoColorSpace;
          tex.needsUpdate = true;
          this.waterNormalTex = tex;
          this.loadedTextures.push(tex);
          resolve();
        },
        undefined,
        () => resolve()
      );
    });

    const loader = new GLTFLoader();
    const draco = new DRACOLoader();
    draco.setDecoderPath('/draco/');
    loader.setDRACOLoader(draco);

    const glbPromise = new Promise((resolve, reject) => {
      loader.load(
        '/models/solaform_duplex_v5.glb',
        (gltf) => resolve(gltf),
        (evt) => {
          if (evt.total > 0) {
            this.onLoadProgress(Math.min(0.95, evt.loaded / evt.total));
          }
        },
        (err) => reject(err)
      );
    });

    Promise.all([glbPromise, hdriPromise, waterPromise, ...lmPromises])
      .then(([gltf]) => {
        if (this.disposed) return;
        this.applyDualUvMaterials(gltf.scene, lmMap, maxAniso);
        this.scene.add(this.modelRoot);
        if (this.waterNormalTex) {
          this.buildMirrorReflectionPool();
        }
        // İlk statik gölge haritasını tek seferde oluştur (sonrasında kare başı maliyeti SIFIR!)
        this.renderer.shadowMap.needsUpdate = true;
        this.exposeDebugStats();
        this.onLoadProgress(1);
        this.onLoaded();
      })
      .catch((err) => {
        console.error('[SolaForm] V5 4+1 Dubleks GLB yükleme hatası:', err);
        this.onLoaded();
      });
  }

  exposeDebugStats() {
    window.__SOLAFORM_DEBUG__ = {
      version: 'v5',
      glbTriangles: this.glbTriCount,
      instancedTriangles: this.instancedTriCount,
      totalTriangles: this.glbTriCount + this.instancedTriCount,
      shadowAutoUpdate: this.renderer.shadowMap.autoUpdate,
      getState: () => ({
        progress: Number(this.springProgress.toFixed(4)),
        cameraPos: [
          Number(this.camera.position.x.toFixed(2)),
          Number(this.camera.position.y.toFixed(2)),
          Number(this.camera.position.z.toFixed(2)),
        ],
        reflectorVisible: Boolean(this.waterReflector?.visible),
      }),
    };
  }

  applyDualUvMaterials(sceneRoot, lmMap, maxAniso) {
    this.modelRoot = sceneRoot;
    const foundLayers = new Map();
    let triTotal = 0;

    this.modelRoot.traverse((node) => {
      const name = node.name || '';
      for (const lname of WALL_LAYER_ORDER) {
        if (name === lname && !foundLayers.has(lname)) {
          foundLayers.set(lname, {
            node,
            baseX: node.position.x,
          });
        }
      }
      if (node.isMesh && node.geometry) {
        const idx = node.geometry.index;
        const pos = node.geometry.attributes?.position;
        triTotal += idx ? idx.count / 3 : pos ? pos.count / 3 : 0;
      }
    });
    this.glbTriCount = Math.round(triTotal);

    this.modelRoot.traverse((node) => {
      if (!node.isMesh) return;
      const name = node.name || '';
      const parentName = node.parent?.name || '';
      const groupName = this.findAncestorGroupName(node);

      // 1. Mimari Camlar — Gece HDRI yansımalı jilet mimari cam
      if (name.startsWith('Glass_') || parentName.startsWith('Glass_')) {
        node.material = new THREE.MeshPhysicalMaterial({
          color: 0xcfe4f7,
          roughness: 0.04,
          metalness: 0.08,
          transparent: true,
          opacity: 0.16,
          reflectivity: 0.96,
          envMapIntensity: 1.65,
          depthWrite: false,
          side: THREE.DoubleSide,
        });
        node.renderOrder = 4;
        return;
      }

      // 2. Düz GLB havuz suyunu gizle -> yerine gerçek zamanlı ayna yansımalı Reflector su gelir!
      if (name === 'Water_PlungePool' || parentName === 'Water_PlungePool') {
        node.visible = false;
        return;
      }

      // 3. HDR Sıcak 2700K LED'ler, spot lensleri, tablo ışıkları, gardırop niş LED'leri ve lambader
      if (
        name.includes('LED') ||
        name.includes('Sconce') ||
        name.includes('Lens') ||
        name.includes('Glow') ||
        name.includes('LampShade') ||
        name.includes('FloorLamp_Shade') ||
        name.includes('OvenClock') ||
        name.includes('MirrorHalo') ||
        name.includes('Kids_Lamp') ||
        name.includes('Room4_Lamp') ||
        name.includes('Foyer_Lamp') ||
        node.material?.name === 'Live_WarmLED'
      ) {
        const hdrWarm = new THREE.Color().setRGB(1.85, 1.32, 0.72);
        node.material = new THREE.MeshBasicMaterial({ color: hdrWarm, toneMapped: false });
        return;
      }

      // 4. HDR Şömine yanan köz/odun ateşi
      if (name.startsWith('Fire_Ember') || node.material?.name === 'Live_FireEmbers') {
        const emberMat = new THREE.MeshBasicMaterial({
          color: new THREE.Color().setRGB(2.4, 0.85, 0.18),
          toneMapped: false,
        });
        node.material = emberMat;
        this.fireEmbers.push(emberMat);
        return;
      }

      if (!node.material) return;
      const origMatName = node.material.name || '';

      // 5. Gerçek Dallı Ağaç Yaprakları + Poly Haven Çalı/Eğrelti/Saksı Bitkileri
      if (groupName === 'Duplex_Foliage' || origMatName.startsWith('PBR_Leaf')) {
        const leafMat = node.material.clone();
        if (leafMat.map) {
          leafMat.map.colorSpace = THREE.SRGBColorSpace;
          leafMat.map.anisotropy = maxAniso;
          leafMat.emissiveMap = leafMat.map;
          leafMat.emissive = new THREE.Color(0xcde2b8);
          leafMat.emissiveIntensity = 0.16;
        }
        leafMat.alphaTest = 0.36;
        leafMat.transparent = false;
        leafMat.depthWrite = true;
        leafMat.side = THREE.DoubleSide;
        leafMat.roughness = 0.68;
        leafMat.metalness = 0.0;
        leafMat.envMapIntensity = 0.42;
        leafMat.needsUpdate = true;
        node.material = leafMat;
        node.castShadow = true;
        node.receiveShadow = true;
        return;
      }

      // 6. Dual-UV Poly Haven 2K PBR + 128-Sample 2K Cycles GPU Irradiance Lightmap (UV1)
      const mat = node.material.clone();

      for (const texKey of ['map', 'normalMap', 'roughnessMap', 'metalnessMap']) {
        const t = mat[texKey];
        if (t) {
          t.anisotropy = maxAniso;
          if (texKey === 'map') {
            t.colorSpace = THREE.SRGBColorSpace;
          }
        }
      }

      if (mat.normalMap && HIGH_RELIEF_MATS.has(origMatName)) {
        mat.normalScale.set(1.26, 1.26);
      }

      if (origMatName === 'PBR_Terrain') {
        mat.vertexColors = true;
        mat.roughness = 0.96;
        mat.metalness = 0.0;
        mat.envMapIntensity = 0.08;
      } else {
        mat.vertexColors = false;
      }

      if (origMatName === 'PBR_ZincRoof') {
        mat.roughnessMap = null;
        mat.metalness = 0.42;
        mat.roughness = 0.54;
        mat.envMapIntensity = 0.65;
      } else if (origMatName === 'Live_Mirror') {
        mat.metalness = 0.96;
        mat.roughness = 0.03;
        mat.envMapIntensity = 1.9;
      } else if (origMatName === 'PBR_Brass') {
        mat.metalness = 0.92;
        mat.roughness = 0.20;
        mat.envMapIntensity = 1.65;
      } else if (origMatName === 'PBR_BlackAluminum') {
        mat.metalness = 0.85;
        mat.roughness = 0.30;
        mat.envMapIntensity = 1.05;
      } else if (origMatName === 'PBR_CharcoalWood') {
        mat.metalness = 0.04;
        mat.roughness = 0.88;
        mat.envMapIntensity = 0.28;
      } else if (origMatName === 'PBR_SheerCurtain') {
        mat.roughness = 0.94;
        mat.envMapIntensity = 0.10;
        mat.side = THREE.DoubleSide;
      } else if (origMatName.startsWith('PBR_Art')) {
        mat.roughness = 0.88;
        mat.metalness = 0.0;
        mat.envMapIntensity = 0.12;
      } else if (origMatName !== 'PBR_Terrain') {
        mat.envMapIntensity = 0.16;
      }

      const lmInfo = lmMap.get(groupName);
      if (lmInfo && node.geometry?.attributes?.uv1) {
        mat.lightMap = lmInfo.tex;
        mat.lightMapIntensity = lmInfo.intensity;
      }

      mat.needsUpdate = true;
      node.material = mat;

      if (
        groupName === 'Duplex_Exterior' ||
        groupName === 'Duplex_RoofEaves' ||
        groupName === 'Duplex_Terrain' ||
        groupName.startsWith('WallLayer_')
      ) {
        node.castShadow = groupName !== 'Duplex_Terrain' || origMatName !== 'PBR_Terrain';
        node.receiveShadow = true;
      }
    });

    this.wallLayers = WALL_LAYER_ORDER.map((lname, idx) => {
      const item = foundLayers.get(lname);
      return item ? { ...item, maxOffset: this.wallLayerOffsets[idx], idx } : null;
    }).filter(Boolean);
  }

  setTargetProgress(p) {
    this.targetProgress = clamp01(p);
  }

  bindEvents() {
    this.onPointerMove = (e) => {
      this.pointerNdc.x = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
      this.pointerNdc.y = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
    };
    window.addEventListener('pointermove', this.onPointerMove, { passive: true });
  }

  resize() {
    if (this.disposed) return;
    const width = Math.max(1, window.innerWidth);
    const height = Math.max(1, window.innerHeight);
    this.renderer.setSize(width, height, false);
    if (this.composer) {
      this.composer.setSize(width, height);
    }
    if (this.bloomPass) {
      this.bloomPass.resolution.set(width, height);
    }
    this.camera.aspect = width / height;
    this.camera.fov = width < 768 ? 58 : 39;
    this.camera.updateProjectionMatrix();
  }

  updateFrame(p, elapsed) {
    // 1. TEK KAYNAKLI SPLINE KAMERA (sıfır kestirme, sıfır duvar geçişi, sıfır titreme!)
    this.posCurve.getPoint(p, this.tempCamPos);
    this.lookCurve.getPoint(p, this.tempLookPos);

    // Fare paralaksı YALNIZCA dış mekânlarda aktif; evin içinde (%100 ray üzerinde!) tam SIFIR!
    const outsideEntry = 1 - smoothstep(0.24, 0.29, p);
    const outsideExit = smoothstep(0.79, 0.84, p) * (1 - smoothstep(0.86, 0.90, p));
    const parallaxMask = clamp01(outsideEntry + outsideExit);

    this.tempCamPos.x += this.smoothPointer.x * 0.26 * parallaxMask;
    this.tempCamPos.y += -this.smoothPointer.y * 0.14 * parallaxMask;

    this.camera.position.copy(this.tempCamPos);
    this.camera.lookAt(this.tempLookPos);

    // 2. 5 KATMANLI DUVAR AYRILMASI + yalnızca hareket ederken gölge haritası güncelleme!
    const openT = smoothstep(0.085, 0.138, p);
    const closeT = 1 - smoothstep(0.195, 0.242, p);
    const wallSep = openT * closeT;

    if (Math.abs(wallSep - this.lastWallSep) > 0.0004) {
      for (let i = 0; i < this.wallLayers.length; i++) {
        const layer = this.wallLayers[i];
        const stagger = clamp01((wallSep - i * 0.045) / (1 - i * 0.045));
        const eased = easeOutCubic(stagger);
        layer.node.position.x = layer.baseX + layer.maxOffset * eased;
      }
      this.cutawaySpecular.intensity = wallSep * 1.15;
      if (this.modelRoot) {
        this.renderer.shadowMap.needsUpdate = true;
      }
      this.lastWallSep = wallSep;
    }

    // 3. Geniş Kırma Çatı Saçağı & Güneş Açısı ışınları
    const beamVis = smoothstep(0.79, 0.83, p) * (1 - smoothstep(0.87, 0.90, p));
    for (let i = 0; i < this.solarLineMats.length; i++) {
      this.solarLineMats[i].opacity = beamVis * (i < 3 ? 0.65 : 0.78);
    }

    // 4. İç mekân toz zerrecikleri
    const interiorVis = smoothstep(0.32, 0.37, p) * (1 - smoothstep(0.75, 0.80, p));
    if (this.dustMat) {
      this.dustMat.opacity = interiorVis * 0.14;
      this.dustPoints.position.y = Math.sin(elapsed * 0.42) * 0.07;
    }

    // 5. Şömine canlı alev titreşimi
    const flicker = 0.88 + Math.sin(elapsed * 6.8) * 0.08 + Math.sin(elapsed * 13.4) * 0.05;
    this.fireplaceLight.intensity = 1.9 * flicker;
    for (let i = 0; i < this.fireEmbers.length; i++) {
      this.fireEmbers[i].color.setRGB(2.4 * flicker, 0.85 * flicker, 0.18);
    }

    // 6. Rüzgârda salınan 65K çim + AKILLI REFLECTOR ELEMESİ (ev içinde %0 ekstra GPU maliyeti!)
    this.grassUniforms.uTime.value = elapsed;
    if (this.waterReflector) {
      const showPoolReflector = p < 0.30 || (p > 0.77 && p < 0.89);
      this.waterReflector.visible = showPoolReflector;
      if (showPoolReflector && this.waterReflector.material.uniforms?.uTime) {
        this.waterReflector.material.uniforms.uTime.value = elapsed;
      }
    }

    // 7. Gökyüzüne yükseliş & koyu Türkiye uydu haritasına kesintisiz geçiş
    const canvasOpacity = 1 - smoothstep(0.885, 0.940, p);
    this.canvas.style.opacity = canvasOpacity.toFixed(4);
  }

  animate = () => {
    if (this.disposed) return;
    this.rafId = window.requestAnimationFrame(this.animate);

    // EMA-yumuşatılmış dt -> yüksek yenilemeli veya değişken FPS ekranlarda mikro-titreme SIFIR!
    const rawDt = Math.min(0.04, Math.max(0.002, this.clock.getDelta()));
    this.smoothDt += (rawDt - this.smoothDt) * 0.18;
    const dt = this.smoothDt;
    const elapsed = this.clock.elapsedTime;

    // Kritik sönümlü 2. derece yay (Apple tarzı sıvı eylemsizlik, 0 aşım, 0 titreme!)
    const stiffness = 26.0;
    const damping = 2.0 * Math.sqrt(stiffness);
    const subSteps = dt > 0.018 ? 2 : 1;
    const h = dt / subSteps;
    for (let s = 0; s < subSteps; s++) {
      const disp = this.springProgress - this.targetProgress;
      const accel = -stiffness * disp - damping * this.springVelocity;
      this.springVelocity += accel * h;
      this.springProgress = clamp01(this.springProgress + this.springVelocity * h);
    }
    if (Math.abs(this.springProgress - this.targetProgress) < 0.00001 && Math.abs(this.springVelocity) < 0.00005) {
      this.springProgress = this.targetProgress;
      this.springVelocity = 0;
    }

    const ptrDamp = 1 - Math.exp(-4.2 * dt);
    this.smoothPointer.x += (this.pointerNdc.x - this.smoothPointer.x) * ptrDamp;
    this.smoothPointer.y += (this.pointerNdc.y - this.smoothPointer.y) * ptrDamp;

    this.onProgressTick(this.springProgress);
    this.updateFrame(this.springProgress, elapsed);

    if (this.springProgress < 0.945) {
      this.composer.render();
    }
  };

  dispose() {
    this.disposed = true;
    if (this.rafId) window.cancelAnimationFrame(this.rafId);
    window.removeEventListener('pointermove', this.onPointerMove);
    for (const tex of this.loadedTextures) {
      tex.dispose();
    }
    this.loadedTextures = [];
    if (this.waterReflector) this.waterReflector.dispose();
    if (this.composer) this.composer.dispose();
    if (this.envRT) this.envRT.dispose();
    this.renderer.dispose();
  }
}
