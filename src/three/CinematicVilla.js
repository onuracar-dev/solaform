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
  Duplex_Exterior: { url: '/models/lightmaps_v4/lm_exterior.jpg', intensity: 2.65 },
  Duplex_RoofEaves: { url: '/models/lightmaps_v4/lm_roof.jpg', intensity: 1.85 },
  Duplex_GroundInterior: { url: '/models/lightmaps_v4/lm_ground.jpg', intensity: 2.45 },
  Duplex_UpperInterior: { url: '/models/lightmaps_v4/lm_upper.jpg', intensity: 2.45 },
  Duplex_Terrain: { url: '/models/lightmaps_v4/lm_terrain.jpg', intensity: 2.35 },
  WallLayer_01_OuterCladding: { url: '/models/lightmaps_v4/lm_wl1.jpg', intensity: 2.15 },
  WallLayer_02_MembraneBattens: { url: '/models/lightmaps_v4/lm_wl2.jpg', intensity: 2.15 },
  WallLayer_03_Insulation: { url: '/models/lightmaps_v4/lm_wl3.jpg', intensity: 2.15 },
  WallLayer_04_BrickStructure: { url: '/models/lightmaps_v4/lm_wl4.jpg', intensity: 2.25 },
  WallLayer_05_InnerPlaster: { url: '/models/lightmaps_v4/lm_wl5.jpg', intensity: 2.15 },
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
]);

// Blender build_duplex_v4.py arazi yükseklik formülünün Three.js (x_B=x, y_B=-z) birebir eşlemesi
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
 * V4 Ultra-Fotogerçekçi 4+1 Dubleks Sinematik Render Motoru:
 * - 563K+ üçgenli Poly Haven CC0 fotogrametri mimari/mobilya/kaya/çalı + 112K GPU-instanced 3D çim (~675K üçgen!)
 * - 2K Poly Haven Alacakaranlık HDRI (`RGBELoader`) — beyaz stüdyo yıkaması SIFIR!
 * - Gerçek zamanlı planar ayna yansımalı dalgalı bazalt havuz (`Reflector` + özel GLSL su dalga shader'ı!)
 * - Gölge atan mimari Rim/Key ışıkları (`PCFSoftShadowMap`) + 2K Cycles GPU GI Lightmap (UV1)
 * - 4× MSAA HDR `EffectComposer` + Selective `UnrealBloomPass` + `OutputPass` (ACES Filmic)!
 */
export class CinematicVillaController {
  constructor(canvas, callbacks = {}) {
    this.canvas = canvas;
    this.onLoadProgress = callbacks.onLoadProgress || (() => {});
    this.onLoaded = callbacks.onLoaded || (() => {});
    this.onProgressTick = callbacks.onProgressTick || (() => {});

    this.targetProgress = 0;
    this.smoothProgress = 0;
    this.cameraProgress = 0;
    this.pointerNdc = { x: 0, y: 0 };
    this.smoothPointer = { x: 0, y: 0 };

    this.wallLayers = [];
    this.wallLayerOffsets = [1.85, 1.38, 0.92, 0.46, 0.0];
    this.fireEmbers = [];
    this.waterReflector = null;
    this.waterNormalTex = null;
    this.grassUniforms = { uTime: { value: 0 } };
    this.grassMesh = null;
    this.loadedTextures = [];
    this.dustPoints = null;
    this.solarBeamGroup = null;
    this.modelRoot = null;
    this.composer = null;
    this.bloomPass = null;
    this.disposed = false;

    this.clock = new THREE.Clock();
    this.tempTargetPos = new THREE.Vector3();
    this.tempCamMat = new THREE.Matrix4();
    this.tempTargetQuat = new THREE.Quaternion();
    this.currentLookAt = new THREE.Vector3(-0.4, 3.25, 1.2);

    this.initRenderer();
    this.initScene();
    this.initPostProcessing();
    this.initCameraSplines();
    this.buildSolarEaveBeams();
    this.buildAtmosphericDust();
    this.buildInstancedMeadowGrass();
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
  }

  initScene() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x000000);

    // Anıtsal mimari fotoğrafçı açısı (maket hissi yerine gerçek 2 katlı bina ölçeği!)
    this.camera = new THREE.PerspectiveCamera(39, 16 / 9, 0.06, 320);
    this.camera.position.set(16.4, 6.4, 19.4);

    // DİKKAT: Gölgesiz HemisphereLight veya geniş ön Fill YOK!
    // Cycles 2K lightmap'teki derin saçak gölgeleri, koltuk temas gölgeleri ve cephe aplik konileri
    // 100% korunur; üstüne sadece gerçek GÖLGE ATAN ay/alacakaranlık rim ve keskin grazer eklenir!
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

    // İkincil ince kenet çatı üst parıltısı (yalnızca yüksekten, saçak altına sızmaz!)
    this.rimBackR = new THREE.DirectionalLight(0xd4e6ff, 0.58);
    this.rimBackR.position.set(14.0, 14.0, -11.0);
    this.scene.add(this.rimBackR);

    // Kontrollü, gölge atan alacakaranlık mimari vurgu (3D taş kabartması & ağaç yapraklarına rölyef!)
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

    // Şömine canlı nefes alan sıcak ateş ışığı
    this.fireplaceLight = new THREE.PointLight(0xff7420, 2.0, 7.2, 1.8);
    this.fireplaceLight.position.set(-4.45, 1.05, 1.4);
    this.scene.add(this.fireplaceLight);

    // Çift katlı merdiven kovası sıcak duvar yıkama ışığı (merdiven çıkışında üst sedir duvarı aydınlatır!)
    this.stairwellLight = new THREE.PointLight(0xffd6a0, 2.2, 7.0, 1.5);
    this.stairwellLight.position.set(3.55, 4.65, -2.55);
    this.scene.add(this.stairwellLight);

    // Ön & doğu traverten cephe aplikleri için yakın mesafeli (3.2m) sıcak duvar parıltısı
    for (const [sx, sy, sz] of [
      [-5.5, 1.92, 5.42],
      [2.3, 1.92, 5.42],
      [5.75, 1.92, 5.42],
      [6.42, 1.92, 4.55],
      [6.42, 1.92, -0.65],
    ]) {
      const sl = new THREE.PointLight(0xffb85c, 1.35, 3.2, 1.9);
      sl.position.set(sx, sy, sz);
      this.scene.add(sl);
    }

    // Kesit duvarı müze ışığı (Yalnızca p = 0.13..0.31 arası dinamik açılır; dış hero gölgelerini bozmaz!)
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

    // Selective Optical Bloom: threshold = 1.22 sayesinde SADECE HDR 2700K LED'ler,
    // şömine korları, duvar aplikleri ve bahçe bolardları sinematik lens halosu yayar (çatı metali patlamaz!)
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.30, 0.48, 1.22);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());
  }

  /**
   * 4+1 Dubleks (Blender Z-up -> Three.js Y-up: x_T=x_B, y_T=z_B, z_T=-y_B)
   * 17 nokta (i / 16 = 0.0625 aralıklarla) tam sıfır-çarpışmalı sinematik uçuş rayı!
   */
  initCameraSplines() {
    const posPoints = [
      // 0/16 = 0.000: Alçak anıtsal mimari fotoğrafçı açısı (ayna havuz + adım taşları + bolardlar + 4 cephe 3D çıta!)
      new THREE.Vector3(16.4, 6.4, 19.4),
      // 1/16 = 0.062: Bahçe adım taşları ve doğu traverten köşesine yumuşak alçalış
      new THREE.Vector3(15.2, 4.1, 13.6),
      // 2/16 = 0.125: Doğu cephe 5 katmanlı duvar kesitine yaklaşım
      new THREE.Vector3(14.3, 2.55, 8.8),
      // 3/16 = 0.188: 5 katman TAMAMEN AÇIK kahraman kadraj 1 (aplik konisi + 5 katman + bolard!)
      new THREE.Vector3(14.1, 2.48, 7.6),
      // 4/16 = 0.250: 5 katman TAMAMEN AÇIK yavaş yatay tarama
      new THREE.Vector3(13.6, 2.38, 6.2),
      // 5/16 = 0.312: Katmanlar kapanırken ahşap teras üzerinden açık 3.2m sürgülü kapıya süzülüş
      new THREE.Vector3(4.6, 1.95, 9.5),
      // 6/16 = 0.375: ZEMİN KAT SALON girişi (bukle koltuk + şömine + Eames lounge + modern sehpa + mutfak!)
      new THREE.Vector3(0.95, 1.90, 4.95),
      // 7/16 = 0.438: Zemin kat panoramik (mutfak adası + 6 kapitoneli sandalye + ışıklı yüzer meşe merdiven!)
      new THREE.Vector3(1.20, 1.90, 3.45),
      // 8/16 = 0.500: AÇIK MERDİVEN KOVASI TABANI (LED'li meşe basamaklardan yukarı bakış!)
      new THREE.Vector3(2.25, 2.15, -0.45),
      // 9/16 = 0.562: ÜST KAT GALERİ KORİDORUNA VARIŞ (sedir kirişli koridor + açık ceviz oda kapıları!)
      new THREE.Vector3(2.55, 5.15, -0.52),
      // 10/16 = 0.625: Açık ebeveyn kapısından ODA 2 EBEVEYN SÜİTİ (pilili perde + sarkan şal + bukle başlık!)
      new THREE.Vector3(0.82, 5.16, 2.35),
      // 11/16 = 0.688: Açık ebeveyn balkon sürgülü kapısından GÖMME BALKONDAN ÇIKIŞ!
      new THREE.Vector3(-0.78, 5.28, 5.75),
      // 12/16 = 0.750: Geniş saçaklı kırma kenet çatı + oluk + güneş ışınları
      new THREE.Vector3(-11.4, 8.8, 13.6),
      // 13/16 = 0.812: Güneş açısı & geniş saçak kahraman kadrajı
      new THREE.Vector3(-8.8, 10.6, 11.4),
      // 14/16 = 0.875: Gökyüzüne dik yükseliş (Türkiye uydu haritasına kusursuz erime!)
      new THREE.Vector3(0.6, 30.0, 14.5),
      // 15/16 = 0.938: Uydu irtifası (ev küçülüp Bolu parsel piniyle birleşir)
      new THREE.Vector3(0.0, 78.0, 4.5),
      // 16/16 = 1.000: Maksimum irtifa (tam Türkiye haritası devralır)
      new THREE.Vector3(0.0, 128.0, 1.0),
    ];

    const lookPoints = [
      new THREE.Vector3(-0.4, 3.25, 1.2), // 0/16 Hero 4+1 Duplex (monumental angle!)
      new THREE.Vector3(4.8, 2.35, 2.0), // 1/16 Corner descent
      new THREE.Vector3(7.45, 1.92, 2.25), // 2/16 Cutaway approach
      new THREE.Vector3(7.65, 1.92, 2.25), // 3/16 Cutaway all 5 layers centered cleanly!
      new THREE.Vector3(7.55, 1.90, 2.15), // 4/16 Cutaway hero glide
      new THREE.Vector3(0.0, 1.88, 2.2), // 5/16 Terrace glide
      new THREE.Vector3(-2.35, 1.62, 0.25), // 6/16 Living sofa + fireplace + kitchen
      new THREE.Vector3(-1.65, 1.68, -1.65), // 7/16 Dining + Kitchen + Foyer + Stairs
      new THREE.Vector3(3.15, 2.85, -3.15), // 8/16 Look straight up LED-lit oak L-staircase!
      new THREE.Vector3(-0.85, 4.95, -0.38), // 9/16 Open cedar-beamed Upper Gallery Hallway!
      new THREE.Vector3(-2.85, 4.82, 1.55), // 10/16 Oda 2 Master Suite hero
      new THREE.Vector3(-1.85, 4.95, 1.75), // 11/16 Recessed Master Balcony exit
      new THREE.Vector3(0.4, 5.4, 2.1), // 12/16 Roof & solar eaves
      new THREE.Vector3(0.3, 5.8, 1.6), // 13/16 Solar eaves hero
      new THREE.Vector3(0.0, 2.2, 0.5), // 14/16 Skyward ascent
      new THREE.Vector3(0.0, 0.5, 0.0), // 15/16 Satellite nadir
      new THREE.Vector3(0.0, 0.0, 0.0), // 16/16 High orbit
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
   * 28.000 adet (112K üçgen!) tek draw-call GPU-instanced kıvrımlı Akdeniz çim teli:
   * - Ev, teras, havuz ve çakıl bandından kaçınır
   * - Bahçe bolard lambalarının etrafında sıcak altın parıltı alır
   * - Kenarlarda kadife gibi #000000 boşluğa erir ve rüzgârda hafifçe salınır!
   */
  buildInstancedMeadowGrass() {
    const isMobile = window.innerWidth < 768;
    const targetCount = isMobile ? 12000 : 28000;

    // 3 segmentli, uca doğru sivrilen ve hafif öne eğimli 3D çim yaprağı (4 üçgen / tel)
    const positions = new Float32Array([
      -0.018, 0.0, 0.0,
       0.018, 0.0, 0.0,
      -0.014, 0.11, 0.015,
       0.014, 0.11, 0.015,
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

    // Rüzgârda hafif salınım + kök-uç renk derinliği için özel GLSL enjeksiyonu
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
           float gust = sin(uTime * 1.35 + instOrigin.x * 0.55 + instOrigin.z * 0.45) * 0.045
                      + sin(uTime * 2.4 + instOrigin.x * 1.2 - instOrigin.z * 0.9) * 0.018;
           transformed.x += gust * tipMask * tipMask;
           transformed.z += gust * 0.65 * tipMask * tipMask;`
        );
    };

    const inst = new THREE.InstancedMesh(bladeGeom, grassMat, targetCount);
    inst.receiveShadow = true;
    inst.castShadow = false;
    inst.frustumCulled = false;

    // 8 bahçe bolard lambasının Three.js koordinatları (x, z = -y_B)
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

      // Ev, temel çakıl bandı, teras ve havuz alanından temizce kaçın!
      if (x > -6.95 && x < 6.95 && z > -5.9 && z < 9.15) continue;
      // Doğu kesit duvarı önünde çok yüksek ot olmasın
      if (x > 6.2 && x < 7.35 && z > -5.4 && z < 5.5) continue;
      // Adım taşları patikası
      if (x > 6.9 && x < 8.35 && z > 2.8 && z < 8.2 && rand() > 0.28) continue;

      const fade = sampleTerrainFade(x, z);
      if (fade < 0.04) continue;

      const y = sampleTerrainY(x, z);
      dummy.position.set(x, y - 0.015, z);
      dummy.rotation.set(
        (rand() - 0.5) * 0.28,
        rand() * Math.PI * 2,
        (rand() - 0.5) * 0.28
      );
      const hScale = (0.55 + rand() * 0.95) * (0.4 + 0.6 * fade);
      const wScale = 0.75 + rand() * 0.65;
      dummy.scale.set(wScale, hScale, wScale);
      dummy.updateMatrix();
      inst.setMatrixAt(placed, dummy.matrix);

      // Bahçe bolard ışığına yakın çimler sıcak altın-zeytin parlar, uzaktakiler koyu gece yeşiline erir!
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
    this.scene.add(inst);
  }

  /**
   * Gerçek zamanlı planar ayna yansımalı + animasyonlu normal haritalı koyu bazalt refleksiyon havuzu!
   * Evin 2 katlı cephesi, sıcak pencereleri, aplik konileri ve zeytin ağaçları suda canlı ters yansır!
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
          // Çift yönlü yumuşak sinüzoidal su yüzeyi dalgası (normal haritası ile)
          vec2 uvA = vPlaneUv * vec2(3.4, 1.7) + vec2(uTime * 0.022, uTime * 0.014);
          vec2 uvB = vPlaneUv * vec2(2.3, 1.2) + vec2(-uTime * 0.017, uTime * 0.019);
          vec2 nA = texture2D( uNormalMap, uvA ).xy * 2.0 - 1.0;
          vec2 nB = texture2D( uNormalMap, uvB ).xy * 2.0 - 1.0;
          vec2 ripple = (nA + nB) * 0.5;

          vec4 projUv = vUv;
          projUv.xy += ripple * 0.042 * projUv.w;

          vec4 refl = texture2DProj( tDiffuse, projUv );
          // Yansımanın Bloom eşiğini patlatmasını önle, derin gece ayna tonu koru
          vec3 reflCol = min(refl.rgb, vec3(0.88)) * color;

          // Koyu bazalt taban suyu + ayna yansıma dengesi
          vec3 deepBasalt = vec3(0.010, 0.022, 0.034);
          float waveHighlight = max(0.0, ripple.x * 0.4 + ripple.y * 0.6) * 0.04;
          // Havuz arka duvarındaki sıcak su altı LED yansıması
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
    // Blender (-3.7, -7.58, 0.31) -> Three.js (-3.7, 0.32, +7.58)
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

    // 1. Gerçek 2K Poly Haven Alacakaranlık / Gece HDRI (RGBELoader — FloatType ile ay diski yumuşatmalı!)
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
          // HDRI'daki aşırı parlak (>2.0) ay diski tepe değerlerini yumuşat -> metal çatıda beyaz patlama SIFIR!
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

    // 2. 10 adet V4 2K Cycles GPU Lightmap (UV1) + su dalga normal haritası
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

    // 3. V4 563K-üçgen Draco + WebP Dual-UV GLB modeli
    const loader = new GLTFLoader();
    const draco = new DRACOLoader();
    draco.setDecoderPath('/draco/');
    loader.setDRACOLoader(draco);

    const glbPromise = new Promise((resolve, reject) => {
      loader.load(
        '/models/solaform_duplex_v4.glb',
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
        this.onLoadProgress(1);
        this.onLoaded();
      })
      .catch((err) => {
        console.error('[SolaForm] V4 4+1 Dubleks GLB yükleme hatası:', err);
        this.onLoaded();
      });
  }

  applyDualUvMaterials(sceneRoot, lmMap, maxAniso) {
    this.modelRoot = sceneRoot;
    const foundLayers = new Map();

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
    });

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

      // 3. HDR Sıcak 2700K LED'ler, cephe aplik lensleri, saçak spotları, bahçe bolardları (Selective Bloom tetikler!)
      if (
        name.includes('LED') ||
        name.includes('Sconce') ||
        name.includes('Lens') ||
        name.includes('Glow') ||
        name.includes('LampShade') ||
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

      // 5. Gerçek Dallı Ağaç Yaprakları + Poly Haven Çalı/Eğrelti/Saksı Bitkileri (Live_Foliage)
      if (groupName === 'Duplex_Foliage' || origMatName.startsWith('PBR_Leaf')) {
        const leafMat = node.material.clone();
        if (leafMat.map) {
          leafMat.map.colorSpace = THREE.SRGBColorSpace;
          leafMat.map.anisotropy = maxAniso;
          // Düşük, olgun gece subsurface ışıltısı (parlak neon yeşil değil!)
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

      // 6. Dual-UV Poly Haven 2K PBR + 2K Cycles GPU Irradiance Lightmap (UV1)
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
        mat.normalScale.set(1.28, 1.28);
      }

      // Yalnızca arazi toprağı kenarlarda Vertex Color (FadeCol) ile #000000 boşluğa erir!
      if (origMatName === 'PBR_Terrain') {
        mat.vertexColors = true;
        mat.roughness = 0.96;
        mat.metalness = 0.0;
        mat.envMapIntensity = 0.08;
      } else {
        mat.vertexColors = false;
      }

      // Gece HDRI yansıma hiyerarşisi: roughnessMap ile çarpıldığı için 0.92 -> gerçek ~0.40 saten kenet çinko!
      if (origMatName === 'PBR_ZincRoof') {
        mat.metalness = 0.65;
        mat.roughness = 0.94;
        mat.envMapIntensity = 0.95;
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
      } else if (origMatName === 'PBR_SheerCurtain') {
        mat.roughness = 0.92;
        mat.envMapIntensity = 0.12;
        mat.side = THREE.DoubleSide;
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

      // Dış kabuk, çatı, arazi ve kesit katmanları gerçek PCFSoftShadowMap gölge atıp alır!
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

  updateFrame(p, dt, elapsed) {
    // 1. İki aşamalı sinematik sönümleme ile 4+1 dubleks spline uçuşu
    const splinePos = this.posCurve.getPoint(p);
    const splineLook = this.lookCurve.getPoint(p);

    const exteriorMask = 1 - smoothstep(0.32, 0.4, p) + smoothstep(0.68, 0.74, p);
    const orbitMask = 1 - smoothstep(0.78, 0.85, p);
    const parallaxMask = clamp01(exteriorMask) * orbitMask;
    const px = this.smoothPointer.x * 0.28 * parallaxMask;
    const py = -this.smoothPointer.y * 0.16 * parallaxMask;

    this.tempTargetPos.copy(splinePos);
    this.tempTargetPos.x += px;
    this.tempTargetPos.y += py + Math.sin(elapsed * 0.7) * 0.028 * parallaxMask;

    const posLerp = 1 - Math.exp(-7.4 * dt);
    this.camera.position.lerp(this.tempTargetPos, posLerp);

    const lookLerp = 1 - Math.exp(-6.8 * dt);
    this.currentLookAt.lerp(splineLook, lookLerp);
    this.tempCamMat.lookAt(this.camera.position, this.currentLookAt, this.camera.up);
    this.tempTargetQuat.setFromRotationMatrix(this.tempCamMat);
    this.camera.quaternion.slerp(this.tempTargetQuat, 1 - Math.exp(-8.6 * dt));

    // 2. 5 KATMANLI DUVAR AYRILMASI + dinamik kesit müze ışığı
    const openT = smoothstep(0.115, 0.185, p);
    const closeT = 1 - smoothstep(0.265, 0.325, p);
    const wallSep = openT * closeT;

    for (let i = 0; i < this.wallLayers.length; i++) {
      const layer = this.wallLayers[i];
      const stagger = clamp01((wallSep - i * 0.045) / (1 - i * 0.045));
      const eased = easeOutCubic(stagger);
      layer.node.position.x = layer.baseX + layer.maxOffset * eased;
    }
    this.cutawaySpecular.intensity = wallSep * 1.15;

    // 3. Geniş Kırma Çatı Saçağı & Güneş Açısı ışınları
    const beamVis = smoothstep(0.71, 0.75, p) * (1 - smoothstep(0.80, 0.835, p));
    for (let i = 0; i < this.solarLineMats.length; i++) {
      this.solarLineMats[i].opacity = beamVis * (i < 3 ? 0.65 : 0.78);
    }

    // 4. İç mekân toz zerrecikleri
    const interiorVis = smoothstep(0.35, 0.41, p) * (1 - smoothstep(0.66, 0.71, p));
    if (this.dustMat) {
      this.dustMat.opacity = interiorVis * 0.15;
      this.dustPoints.position.y = Math.sin(elapsed * 0.45) * 0.08;
    }

    // 5. Şömine canlı alev titreşimi (HDR Bloom ile gerçek kor parıltısı!)
    const flicker = 0.88 + Math.sin(elapsed * 6.8) * 0.08 + Math.sin(elapsed * 13.4) * 0.05;
    this.fireplaceLight.intensity = 2.0 * flicker;
    for (let i = 0; i < this.fireEmbers.length; i++) {
      this.fireEmbers[i].color.setRGB(2.4 * flicker, 0.85 * flicker, 0.18);
    }

    // 6. Ayna yansımalı havuz su dalgaları & rüzgârda salınan 28.000 3D çim!
    this.grassUniforms.uTime.value = elapsed;
    if (this.waterReflector) {
      this.waterReflector.visible = p < 0.84;
      if (this.waterReflector.material.uniforms?.uTime) {
        this.waterReflector.material.uniforms.uTime.value = elapsed;
      }
    }

    // 7. Gökyüzüne yükseliş & koyu Türkiye uydu haritasına kesintisiz geçiş
    const canvasOpacity = 1 - smoothstep(0.835, 0.915, p);
    this.canvas.style.opacity = canvasOpacity.toFixed(4);
  }

  animate = () => {
    if (this.disposed) return;
    this.rafId = window.requestAnimationFrame(this.animate);

    const dt = Math.min(0.05, this.clock.getDelta());
    const elapsed = this.clock.elapsedTime;

    const damp1 = 1 - Math.exp(-5.4 * dt);
    const damp2 = 1 - Math.exp(-7.5 * dt);
    this.smoothProgress += (this.targetProgress - this.smoothProgress) * damp1;
    this.cameraProgress += (this.smoothProgress - this.cameraProgress) * damp2;

    const ptrDamp = 1 - Math.exp(-4.0 * dt);
    this.smoothPointer.x += (this.pointerNdc.x - this.smoothPointer.x) * ptrDamp;
    this.smoothPointer.y += (this.pointerNdc.y - this.smoothPointer.y) * ptrDamp;

    this.onProgressTick(this.cameraProgress);
    this.updateFrame(this.cameraProgress, dt, elapsed);

    if (this.cameraProgress < 0.925) {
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
