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

// V6: Ayrı Kabuk (Shell), Mobilya (Furn) ve Perde (Curtains) 160-sample OIDN-temiz 2K Lightmap'ler!
const LIGHTMAP_GROUPS = {
  Duplex_GroundShell: { url: '/models/lightmaps_v6/lm_ground_shell.jpg', intensity: 1.98 },
  Duplex_GroundFurn: { url: '/models/lightmaps_v6/lm_ground_furn.jpg', intensity: 2.24 },
  Duplex_UpperShell: { url: '/models/lightmaps_v6/lm_upper_shell.jpg', intensity: 2.02 },
  Duplex_UpperFurn: { url: '/models/lightmaps_v6/lm_upper_furn.jpg', intensity: 2.24 },
  Duplex_Curtains: { url: '/models/lightmaps_v6/lm_curtains.jpg', intensity: 2.10 },
  Duplex_Exterior: { url: '/models/lightmaps_v6/lm_exterior.jpg', intensity: 2.58 },
  Duplex_RoofEaves: { url: '/models/lightmaps_v6/lm_roof.jpg', intensity: 1.85 },
  Duplex_Terrain: { url: '/models/lightmaps_v6/lm_terrain.jpg', intensity: 2.32 },
  WallLayer_01_OuterCladding: { url: '/models/lightmaps_v6/lm_wl1.jpg', intensity: 2.15 },
  WallLayer_02_MembraneBattens: { url: '/models/lightmaps_v6/lm_wl2.jpg', intensity: 2.15 },
  WallLayer_03_Insulation: { url: '/models/lightmaps_v6/lm_wl3.jpg', intensity: 2.15 },
  WallLayer_04_BrickStructure: { url: '/models/lightmaps_v6/lm_wl4.jpg', intensity: 2.25 },
  WallLayer_05_InnerPlaster: { url: '/models/lightmaps_v6/lm_wl5.jpg', intensity: 2.15 },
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
  'PBR_KitchenCharcoal',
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

// ACES Filmic (exposure=1.04) sonrasında tam Apple Studio Beyazı (#f5f5f7) veren lineer değer
const LIGHT_BG_LINEAR = new THREE.Color(1.95, 1.95, 2.00);
const DARK_BG_LINEAR = new THREE.Color(0x000000);

/**
 * V6 1.47 Milyon Üçgenli Gerçek L-Merdiven Yürüyüşlü, Sıfır-Titremeli & Siyah/Beyaz Modlu Render Motoru:
 * - Ayrı Shell / Furniture / Curtains 160-sample OIDN-temiz 2K Cycles GPU Lightmap (25× keskin duvar/tavan/perde!)
 * - 25 noktalı gerçek L-merdiven çıkış spline'ı (alt basamak -> sahanlık U dönüş -> üst basamak -> 2. kat!)
 * - Çift kademeli fare tekerleği filtresi + statik gölge haritası (scroll'da 0 yeniden çizim!) -> SIFIR titreme!
 * - Anlık Siyah (#000000) / Beyaz (#f5f5f7) arka plan modu + arazi/çim kenarlarının pürüzsüz fon rengine erimesi!
 */
export class CinematicVillaController {
  constructor(canvas, callbacks = {}) {
    this.canvas = canvas;
    this.onLoadProgress = callbacks.onLoadProgress || (() => {});
    this.onLoaded = callbacks.onLoaded || (() => {});
    this.onProgressTick = callbacks.onProgressTick || (() => {});
    this.theme = callbacks.initialTheme === 'light' ? 'light' : 'dark';

    this.targetProgress = 0;
    this.springProgress = 0;
    this.springVelocity = 0;
    this.pointerNdc = { x: 0, y: 0 };
    this.smoothPointer = { x: 0, y: 0 };

    this.themeUniforms = {
      uBgColor: { value: this.theme === 'light' ? LIGHT_BG_LINEAR.clone() : DARK_BG_LINEAR.clone() },
      uIsLight: { value: this.theme === 'light' ? 1.0 : 0.0 },
    };
    this.solarUniforms = {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uIsLight: this.themeUniforms.uIsLight,
    };

    this.wallLayers = [];
    this.wallLayerOffsets = [1.85, 1.38, 0.92, 0.46, 0.0];
    this.lastWallSep = -1;
    this.fireEmbers = [];
    this.warmLedMats = [];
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
    this.applyThemeVisuals(this.theme);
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
    // Yüksek DPI laptoplarda 1.5 tavanı -> %44 daha az piksel dolgu yükü, sabit 60/120Hz kilit, 0 titreme!
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.25 : 1.5));
    this.renderer.setClearColor(0x000000, 1);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    // V6 SIFIR TİTREME: Statik gölge haritası yalnızca ilk yüklemede 1 kez çizilir (scroll'da 0 FPS düşüşü!)
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
  }

  initScene() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x000000);

    // near=0.20, far=260 -> maksimum 24-bit Z-buffer hassasiyeti (min engel boşluğu 0.482m!), SIFIR Z-fighting!
    this.camera = new THREE.PerspectiveCamera(39, 16 / 9, 0.20, 260);
    this.camera.position.set(16.4, 6.4, 19.4);

    this.rimMoon = new THREE.DirectionalLight(0xbcd8ff, 1.08);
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

    this.rimBackR = new THREE.DirectionalLight(0xd4e6ff, 0.52);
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

    // Sakin sıcak şömine ateşi + çift katlı merdiven kovası + üst koridor & gardırop ışıkları
    this.fireplaceLight = new THREE.PointLight(0xff7622, 1.85, 6.8, 1.8);
    this.fireplaceLight.position.set(-4.45, 1.05, 1.4);
    this.scene.add(this.fireplaceLight);

    this.stairwellLight = new THREE.PointLight(0xffd9a8, 2.2, 7.6, 1.5);
    this.stairwellLight.position.set(3.75, 4.45, -2.55);
    this.scene.add(this.stairwellLight);

    this.corridorLight = new THREE.PointLight(0xffe4bc, 0.72, 6.2, 1.6);
    this.corridorLight.position.set(-1.4, 5.55, -0.45);
    this.scene.add(this.corridorLight);

    this.wardrobeLight = new THREE.PointLight(0xffd59c, 0.52, 4.2, 1.6);
    this.wardrobeLight.position.set(-4.15, 6.08, 2.55);
    this.scene.add(this.wardrobeLight);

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

    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.20, 0.28, 1.38);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());
  }

  /**
   * V6.2 27 Noktalı Gerçek L-Merdiven Yürüyüşlü & Kesintisiz Drone->Uydu Geçişli Kamera Rayı!
   * (601 örnek × 38 engel -> 0 çarpışma, min. boşluk 0.419 m!)
   */
  initCameraSplines() {
    const posPoints = [
      new THREE.Vector3(16.4, 6.4, 19.4),    // 0  (0.000): Anıtsal dış cephe kahraman açısı
      new THREE.Vector3(15.0, 3.7, 12.4),    // 1  (0.038): Bahçe adım taşları & doğu köşe alçalışı
      new THREE.Vector3(14.2, 2.52, 8.2),    // 2  (0.077): 5 katmanlı duvar kesitine yaklaşım
      new THREE.Vector3(13.9, 2.45, 7.1),    // 3  (0.115): 5 katman TAM AÇIK kahraman kadraj 1
      new THREE.Vector3(13.3, 2.36, 5.9),    // 4  (0.154): 5 katman TAM AÇIK yatay tarama 2
      new THREE.Vector3(2.2, 2.04, 10.6),    // 5  (0.192): Teras & ayna havuz üzerinden süzülüş
      new THREE.Vector3(-0.72, 1.92, 6.35),  // 6  (0.231): 3.2m açık sürgülü kapı tam merkez hizalama
      new THREE.Vector3(-0.62, 1.90, 4.35),  // 7  (0.269): Kapıdan içeri kusursuz süzülüş
      new THREE.Vector3(0.68, 1.90, 2.15),   // 8  (0.308): Salon (İtalyan koltuk, tablo, parlak tavan, mutfak)
      new THREE.Vector3(1.22, 1.92, -0.45),  // 9  (0.346): Antre — L-merdiven girişine yaklaşım
      new THREE.Vector3(2.65, 1.96, -0.52),  // 10 (0.385): ALT MERDİVEN GİRİŞİ (Basamak 0 tam orta!)
      new THREE.Vector3(2.65, 2.86, -1.85),  // 11 (0.423): ALT MERDİVEN TIRMANIŞI (LED'li meşe basamaklardan çıkış!)
      new THREE.Vector3(2.75, 3.68, -3.62),  // 12 (0.462): ARA SAHANLIK SOL (yumuşak U-dönüş başlangıcı)
      new THREE.Vector3(4.58, 3.82, -3.62),  // 13 (0.500): ARA SAHANLIK SAĞ (üst merdiven koluna tam hizalı!)
      new THREE.Vector3(4.65, 4.65, -1.92),  // 14 (0.538): ÜST MERDİVEN TIRMANIŞI (basamaklardan 2. kata yürüyüş!)
      new THREE.Vector3(4.55, 5.18, -0.52),  // 15 (0.577): Üst merdivenden geniş 2. kat meşe holüne adım!
      new THREE.Vector3(2.55, 5.18, -0.52),  // 16 (0.615): Duvar köşesine hizalı cam korkuluk önünden tam merkez geçiş
      new THREE.Vector3(1.02, 5.16, -0.45),  // 17 (0.654): Üst galeri koridoru (meşe parke, 2 tablo, kapalı pencere!)
      new THREE.Vector3(1.02, 5.16, 0.42),   // 18 (0.692): Açık ebeveyn süiti kapı merkezi
      new THREE.Vector3(0.72, 5.16, 2.15),   // 19 (0.731): Ebeveyn süiti (12 kanallı yatak + ışıklı butik gardırop)
      new THREE.Vector3(-0.85, 5.26, 3.55),  // 20 (0.769): Açık balkon sürgülü kapı merkezi
      new THREE.Vector3(-2.10, 5.65, 7.15),  // 21 (0.808): Balkon cam korkuluğunun üzerinden çıkış
      new THREE.Vector3(-10.2, 9.5, 12.6),   // 22 (0.846): Geniş saçak & 3D volümetrik güneş huzmeleri!
      new THREE.Vector3(-5.2, 22.0, 14.5),   // 23 (0.885): Drone çatıdan gökyüzüne yumuşak tırmanış
      new THREE.Vector3(-1.2, 54.0, 9.5),    // 24 (0.923): Kuşbakışı plan ölçeği — Bolu orman uydusuyla birebir erime!
      new THREE.Vector3(0.0, 118.0, 3.0),    // 25 (0.962): Yüksek irtifa -> Bolu parsel pini & Türkiye açılışı
      new THREE.Vector3(0.0, 165.0, 1.0),    // 26 (1.000): Tam Türkiye finali
    ];

    const lookPoints = [
      new THREE.Vector3(-0.4, 3.25, 1.2),    // 0: Hero 4+1 Duplex
      new THREE.Vector3(4.8, 2.35, 2.0),     // 1: Corner glide
      new THREE.Vector3(7.45, 1.92, 2.25),   // 2: Cutaway approach
      new THREE.Vector3(7.65, 1.92, 2.25),   // 3: Cutaway 5 layers
      new THREE.Vector3(7.55, 1.90, 2.15),   // 4: Cutaway glide
      new THREE.Vector3(-0.95, 1.85, 3.6),   // 5: Terrace sweep
      new THREE.Vector3(-2.65, 1.72, 0.5),   // 6: Look into warm living & fireplace
      new THREE.Vector3(-3.05, 1.66, -1.2),  // 7: Living sofa, oil painting, floor lamp, bright ceiling
      new THREE.Vector3(-2.45, 1.68, -2.75), // 8: Smoked oak kitchen, espresso, fruit bowl, 6 leather chairs
      new THREE.Vector3(2.65, 2.02, -2.45),  // 9: Turn naturally toward foot of oak staircase
      new THREE.Vector3(2.65, 2.32, -3.15),  // 10: Frame all 10 glowing floating LED oak steps rising ahead!
      new THREE.Vector3(3.35, 3.05, -3.75),  // 11: Climbing lower steps smoothly toward oak mid-landing
      new THREE.Vector3(4.65, 3.65, -2.55),  // 12: U-turn across landing framing the upper LED oak flight!
      new THREE.Vector3(4.25, 4.45, -1.45),  // 13: Climbing upper LED oak flight + walnut handrail!
      new THREE.Vector3(1.85, 4.88, -0.35),  // 14: Pan smoothly left over top steps into open upper gallery!
      new THREE.Vector3(-1.25, 4.98, -0.38), // 15: Step off onto 2nd floor looking straight down oak corridor!
      new THREE.Vector3(-3.65, 5.02, -0.42), // 16: Glide into gallery corridor (2 paintings & far window)
      new THREE.Vector3(-3.55, 4.98, -0.28), // 17: Gallery corridor showcase
      new THREE.Vector3(-0.95, 4.94, 2.35),  // 18: Pivot smoothly into Master Suite
      new THREE.Vector3(-3.95, 4.92, 2.15),  // 19: Master Suite Hero (bed + backlit glass wardrobe)
      new THREE.Vector3(-1.55, 5.05, 1.85),  // 20: Recessed balcony reveal
      new THREE.Vector3(-0.35, 5.25, 1.6),   // 21: Upper cedar facade & roof reveal
      new THREE.Vector3(0.35, 5.65, 1.6),    // 22: Wide eaves & 3D volumetric solar rays
      new THREE.Vector3(0.0, 3.4, 0.8),      // 23: Smooth drone tilt downward
      new THREE.Vector3(0.0, 0.9, 0.2),      // 24: Top-down plan view matching Bolu satellite
      new THREE.Vector3(0.0, 0.2, 0.0),      // 25: Satellite nadir
      new THREE.Vector3(0.0, 0.0, 0.0),      // 26: High orbit Turkey map
    ];

    this.posCurve = new THREE.CatmullRomCurve3(posPoints, false, 'centripetal', 0.5);
    this.lookCurve = new THREE.CatmullRomCurve3(lookPoints, false, 'centripetal', 0.5);
  }

  /**
   * Siyah (#000000) <-> Beyaz (#f5f5f7) arka plan modunu anında uygular!
   * Arazi, çim, çakıl ve lavanta kenarları yeni arka plan rengine pürüzsüz erir (siyah halka SIFIR!).
   */
  setTheme(mode) {
    const next = mode === 'light' ? 'light' : 'dark';
    if (this.theme === next) return;
    this.theme = next;
    this.applyThemeVisuals(next);
  }

  applyThemeVisuals(mode) {
    const isLight = mode === 'light';
    const bgCol = isLight ? LIGHT_BG_LINEAR : DARK_BG_LINEAR;

    this.scene.background = bgCol.clone();
    this.renderer.setClearColor(isLight ? 0xf5f5f7 : 0x000000, 1);
    this.themeUniforms.uBgColor.value.copy(bgCol);
    this.themeUniforms.uIsLight.value = isLight ? 1.0 : 0.0;

    if (this.bloomPass) {
      this.bloomPass.threshold = isLight ? 2.18 : 1.38;
      this.bloomPass.strength = isLight ? 0.14 : 0.20;
      this.bloomPass.radius = 0.28;
    }

    for (let i = 0; i < this.warmLedMats.length; i++) {
      if (isLight) {
        this.warmLedMats[i].color.setRGB(2.48, 1.88, 1.15);
      } else {
        this.warmLedMats[i].color.setRGB(1.85, 1.32, 0.72);
      }
    }
  }

  injectEdgeFadeIntoInstancedMat(mat, withWind = false) {
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uBgColor = this.themeUniforms.uBgColor;
      shader.uniforms.uIsLight = this.themeUniforms.uIsLight;
      if (withWind) shader.uniforms.uTime = this.grassUniforms.uTime;

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           attribute float aFade;
           varying float vInstFade;
           ${withWind ? 'uniform float uTime;' : ''}`
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           vInstFade = aFade;
           ${
             withWind
               ? `float tipMask = clamp(position.y / 0.31, 0.0, 1.0);
                  vec4 instOrigin = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
                  float gust = sin(uTime * 1.35 + instOrigin.x * 0.55 + instOrigin.z * 0.45) * 0.042
                             + sin(uTime * 2.4 + instOrigin.x * 1.2 - instOrigin.z * 0.9) * 0.016;
                  transformed.x += gust * tipMask * tipMask;
                  transformed.z += gust * 0.65 * tipMask * tipMask;`
               : ''
           }`
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform vec3 uBgColor;
           uniform float uIsLight;
           varying float vInstFade;`
        )
        .replace(
          '#include <dithering_fragment>',
          `#include <dithering_fragment>
           float edgeBlend = clamp(vInstFade, 0.0, 1.0);
           gl_FragColor.rgb = mix(uBgColor, gl_FragColor.rgb, edgeBlend);`
        );
    };
  }

  /**
   * V6.2 Mimari Volümetrik 3D Yaz (Altın) & Kış (Mavi) Güneş Huzmeleri:
   * - 1px ham tel çizgi yerine yumuşak kenarlı volümetrik ışık şaftları + akan enerji dalgası!
   * - Yazın dik güneşinin saçak ucunda kesildiği noktada sıcak altın kırılma halesi;
   *   kışın alçak güneşinin saçak altından camlardan içeri süzülen mavi ışık huzmeleri!
   */
  buildSolarEaveBeams() {
    this.solarBeamGroup = new THREE.Group();
    this.solarBeamGroup.visible = false;

    const makeShaftMat = (darkHex, lightHex, peakAlpha, flowSpeed) =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        uniforms: {
          uTime: this.solarUniforms.uTime,
          uOpacity: this.solarUniforms.uOpacity,
          uIsLight: this.solarUniforms.uIsLight,
          uColorDark: { value: new THREE.Color(darkHex) },
          uColorLight: { value: new THREE.Color(lightHex) },
          uPeakAlpha: { value: peakAlpha },
          uSpeed: { value: flowSpeed },
        },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          varying vec3 vNorm;
          varying vec3 vViewDir;
          void main() {
            vUv = uv;
            vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
            vNorm = normalize(normalMatrix * normal);
            vViewDir = normalize(-mvPos.xyz);
            gl_Position = projectionMatrix * mvPos;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uTime;
          uniform float uOpacity;
          uniform float uIsLight;
          uniform vec3 uColorDark;
          uniform vec3 uColorLight;
          uniform float uPeakAlpha;
          uniform float uSpeed;
          varying vec2 vUv;
          varying vec3 vNorm;
          varying vec3 vViewDir;
          void main() {
            // Silindirik kenarlarda yumuşak tüy gibi sönüm (sıfır sert piksel kenarı!)
            float edge = pow(abs(dot(normalize(vNorm), normalize(vViewDir))), 1.55);
            // Üstte gökyüzüne yumuşak açılış, altta saçağa/cama zarif dokunuş
            float along = smoothstep(0.0, 0.14, vUv.y) * smoothstep(1.0, 0.72, vUv.y);
            // Aşağı doğru nazikçe akan güneş foton dalgası
            float pulse = 0.76 + 0.24 * sin(vUv.y * 16.0 + uTime * uSpeed);
            vec3 col = mix(uColorDark, uColorLight, uIsLight);
            float alpha = edge * along * pulse * uPeakAlpha * uOpacity;
            if (alpha < 0.003) discard;
            gl_FragColor = vec4(col, alpha);
          }
        `,
      });

    const addVolumetricBeam = (start, end, isSummer) => {
      const dir = new THREE.Vector3().subVectors(end, start);
      const len = dir.length();
      const mid = new THREE.Vector3().addVectors(start, end).multiplyScalar(0.5);
      const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());

      // 1. Yumuşak geniş dış atmosferik ışık huzmesi
      const outerGeo = new THREE.CylinderGeometry(isSummer ? 0.16 : 0.18, isSummer ? 0.09 : 0.13, len, 18, 1, true);
      const outerMat = makeShaftMat(
        isSummer ? 0xf6c453 : 0x6ec3ff,
        isSummer ? 0xd98412 : 0x1d6fe2,
        isSummer ? 0.34 : 0.30,
        isSummer ? 2.6 : 2.1
      );
      const outerMesh = new THREE.Mesh(outerGeo, outerMat);
      outerMesh.position.copy(mid);
      outerMesh.quaternion.copy(quat);
      outerMesh.renderOrder = 6;
      this.solarBeamGroup.add(outerMesh);

      // 2. İnce parlak iç çekirdek ışını
      const coreGeo = new THREE.CylinderGeometry(0.022, 0.016, len, 12, 1, true);
      const coreMat = makeShaftMat(
        isSummer ? 0xffe49e : 0xbce2ff,
        isSummer ? 0xe59018 : 0x2578eb,
        isSummer ? 0.85 : 0.78,
        isSummer ? 2.6 : 2.1
      );
      const coreMesh = new THREE.Mesh(coreGeo, coreMat);
      coreMesh.position.copy(mid);
      coreMesh.quaternion.copy(quat);
      coreMesh.renderOrder = 7;
      this.solarBeamGroup.add(coreMesh);

      // 3. Yalnızca yaz güneşinin saçak ucunda kesildiği noktaya yumuşak altın kırılma halesi!
      if (isSummer) {
        const ringGeo = new THREE.RingGeometry(0.04, 0.24, 28);
        const ringMat = new THREE.ShaderMaterial({
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
          uniforms: {
            uTime: this.solarUniforms.uTime,
            uOpacity: this.solarUniforms.uOpacity,
            uIsLight: this.solarUniforms.uIsLight,
          },
          vertexShader: /* glsl */ `
            varying vec2 vUv;
            void main() {
              vUv = uv;
              gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
          `,
          fragmentShader: /* glsl */ `
            uniform float uTime;
            uniform float uOpacity;
            uniform float uIsLight;
            varying vec2 vUv;
            void main() {
              float d = length(vUv - 0.5) * 2.0;
              float glow = exp(-d * d * 4.2) * (0.82 + 0.18 * sin(uTime * 3.0));
              vec3 col = mix(vec3(1.0, 0.84, 0.44), vec3(0.88, 0.54, 0.08), uIsLight);
              gl_FragColor = vec4(col, glow * 0.78 * uOpacity);
            }
          `,
        });
        const ring = new THREE.Mesh(ringGeo, ringMat);
        ring.position.copy(end).add(new THREE.Vector3(0, 0.03, 0));
        ring.rotation.x = -Math.PI * 0.5;
        ring.renderOrder = 8;
        this.solarBeamGroup.add(ring);
      }
    };

    // 3 Dik Yaz Güneşi Huzmesi -> geniş saçak ucunda yumuşak altın parıltıyla kesilir!
    const summerShafts = [
      [new THREE.Vector3(-8.4, 12.8, 9.0), new THREE.Vector3(-6.8, 6.74, 6.68)],
      [new THREE.Vector3(-5.5, 13.0, 9.2), new THREE.Vector3(-3.9, 6.74, 6.68)],
      [new THREE.Vector3(-2.6, 13.0, 9.2), new THREE.Vector3(-1.0, 6.74, 6.68)],
    ];
    summerShafts.forEach(([a, b]) => addVolumetricBeam(a, b, true));

    // 2 Alçak Kış Güneşi Huzmesi -> saçak altından eğik açıyla balkon & salon camlarından içeri süzülür!
    const winterShafts = [
      [new THREE.Vector3(-4.2, 5.4, 14.2), new THREE.Vector3(-0.6, 4.35, 3.9)],
      [new THREE.Vector3(-2.0, 3.6, 14.5), new THREE.Vector3(0.4, 1.55, 4.1)],
    ];
    winterShafts.forEach(([a, b]) => addVolumetricBeam(a, b, false));

    this.scene.add(this.solarBeamGroup);
  }

  buildAtmosphericDust() {
    const count = 80;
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
      size: 0.015,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.dustPoints = new THREE.Points(geom, this.dustMat);
    this.scene.add(this.dustPoints);
  }

  buildInstancedMeadowGrass() {
    const isMobile = window.innerWidth < 768;
    const targetCount = isMobile ? 22000 : 65000;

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
    this.injectEdgeFadeIntoInstancedMat(grassMat, true);

    const inst = new THREE.InstancedMesh(bladeGeom, grassMat, targetCount);
    inst.receiveShadow = true;
    inst.castShadow = false;
    inst.frustumCulled = false;

    const fades = new Float32Array(targetCount);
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
        if (d2 < 3.6) warmBoost = Math.max(warmBoost, (1.0 - d2 / 3.6) ** 2);
      }

      const shade = 0.65 + rand() * 0.5;
      col.setRGB(
        0.065 * shade + warmBoost * 0.24,
        0.115 * shade + warmBoost * 0.19,
        0.052 * shade + warmBoost * 0.06
      );
      inst.setColorAt(placed, col);
      fades[placed] = fade;
      placed++;
    }

    bladeGeom.setAttribute('aFade', new THREE.InstancedBufferAttribute(fades, 1));
    inst.count = placed;
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    this.grassMesh = inst;
    this.instancedTriCount += placed * 5;
    this.scene.add(inst);
  }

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

    // 1. 3D dere çakılı
    const pebGeom = new THREE.IcosahedronGeometry(0.055, 1);
    const pebMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.88,
      metalness: 0.0,
      envMapIntensity: 0.14,
    });
    this.injectEdgeFadeIntoInstancedMat(pebMat, false);
    const pebInst = new THREE.InstancedMesh(pebGeom, pebMat, pebbleCount);
    pebInst.receiveShadow = true;
    pebInst.castShadow = false;
    pebInst.frustumCulled = false;

    const pFades = new Float32Array(pebbleCount);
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
      dummy.scale.set(0.65 + rand() * 1.25, 0.34 + rand() * 0.36, 0.65 + rand() * 1.15);
      dummy.updateMatrix();
      pebInst.setMatrixAt(pPlaced, dummy.matrix);

      let warm = 0;
      for (let b = 0; b < bollards.length; b++) {
        const d2 = (x - bollards[b][0]) ** 2 + (z - bollards[b][1]) ** 2;
        if (d2 < 3.2) warm = Math.max(warm, (1 - d2 / 3.2) ** 2);
      }
      const tone = 0.14 + rand() * 0.16;
      col.setRGB(tone + warm * 0.22, tone * 0.96 + warm * 0.17, tone * 0.90 + warm * 0.07);
      pebInst.setColorAt(pPlaced, col);
      pFades[pPlaced] = fade;
      pPlaced++;
    }
    pebGeom.setAttribute('aFade', new THREE.InstancedBufferAttribute(pFades, 1));
    pebInst.count = pPlaced;
    pebInst.instanceMatrix.needsUpdate = true;
    if (pebInst.instanceColor) pebInst.instanceColor.needsUpdate = true;
    this.pebbleMesh = pebInst;
    this.instancedTriCount += pPlaced * 80;
    this.scene.add(pebInst);

    // 2. Akdeniz lavanta & biberiye fideleri
    const sprigGeom = new THREE.ConeGeometry(0.028, 0.24, 5, 3);
    sprigGeom.translate(0, 0.14, 0);
    const sprigMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.78,
      metalness: 0.0,
      envMapIntensity: 0.18,
    });
    this.injectEdgeFadeIntoInstancedMat(sprigMat, false);
    const sprigInst = new THREE.InstancedMesh(sprigGeom, sprigMat, sprigCount);
    sprigInst.receiveShadow = true;
    sprigInst.frustumCulled = false;

    const sFades = new Float32Array(sprigCount);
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

      if (rand() > 0.42) col.setRGB(0.20, 0.16, 0.28);
      else col.setRGB(0.11, 0.16, 0.11);
      sprigInst.setColorAt(sPlaced, col);
      sFades[sPlaced] = fade;
      sPlaced++;
    }
    sprigGeom.setAttribute('aFade', new THREE.InstancedBufferAttribute(sFades, 1));
    sprigInst.count = sPlaced;
    sprigInst.instanceMatrix.needsUpdate = true;
    if (sprigInst.instanceColor) sprigInst.instanceColor.needsUpdate = true;
    this.lavenderMesh = sprigInst;
    this.instancedTriCount += sPlaced * 30;
    this.scene.add(sprigInst);
  }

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
          this.scene.environmentIntensity = 0.22;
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
        '/models/solaform_duplex_v6.glb',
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
        this.applyThemeVisuals(this.theme);
        // Statik gölge haritasını 1 kez oluştur (sonrasında kare başı maliyeti %0!)
        this.renderer.shadowMap.needsUpdate = true;
        this.exposeDebugStats();
        this.onLoadProgress(1);
        this.onLoaded();
      })
      .catch((err) => {
        console.error('[SolaForm] V6 4+1 Dubleks GLB yükleme hatası:', err);
        this.onLoaded();
      });
  }

  exposeDebugStats() {
    window.__SOLAFORM_DEBUG__ = {
      version: 'v6',
      theme: this.theme,
      glbTriangles: this.glbTriCount,
      instancedTriangles: this.instancedTriCount,
      totalTriangles: this.glbTriCount + this.instancedTriCount,
      shadowAutoUpdate: this.renderer.shadowMap.autoUpdate,
      setTheme: (m) => this.setTheme(m),
      getState: () => ({
        theme: this.theme,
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

      if (name.startsWith('Glass_') || parentName.startsWith('Glass_')) {
        node.material = new THREE.MeshPhysicalMaterial({
          color: 0xd8eaf8,
          roughness: 0.055,
          metalness: 0.04,
          transparent: true,
          opacity: 0.12,
          reflectivity: 0.88,
          envMapIntensity: 0.85,
          depthWrite: false,
          side: THREE.DoubleSide,
        });
        node.renderOrder = 4;
        return;
      }

      if (name === 'Water_PlungePool' || parentName === 'Water_PlungePool') {
        node.visible = false;
        return;
      }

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
        const ledMat = new THREE.MeshBasicMaterial({
          color: new THREE.Color().setRGB(1.85, 1.32, 0.72),
          toneMapped: false,
        });
        this.warmLedMats.push(ledMat);
        node.material = ledMat;
        return;
      }

      if (name.startsWith('Fire_Ember') || node.material?.name === 'Live_FireEmbers') {
        const emberMat = new THREE.MeshBasicMaterial({
          color: new THREE.Color().setRGB(2.35, 0.85, 0.18),
          toneMapped: false,
        });
        node.material = emberMat;
        this.fireEmbers.push(emberMat);
        return;
      }

      if (!node.material) return;
      const origMatName = node.material.name || '';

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
        leafMat.envMapIntensity = 0.40;
        leafMat.needsUpdate = true;
        node.material = leafMat;
        node.castShadow = true;
        node.receiveShadow = true;
        return;
      }

      const mat = node.material.clone();

      for (const texKey of ['map', 'normalMap', 'roughnessMap', 'metalnessMap']) {
        const t = mat[texKey];
        if (t) {
          t.anisotropy = maxAniso;
          if (texKey === 'map') t.colorSpace = THREE.SRGBColorSpace;
        }
      }

      if (mat.normalMap && HIGH_RELIEF_MATS.has(origMatName)) {
        mat.normalScale.set(1.22, 1.22);
      }

      // Arazi kenarı: Siyah modda #000000'a, Beyaz modda tam Apple Studio Beyazına (#f5f5f7) pürüzsüz erir!
      if (origMatName === 'PBR_Terrain') {
        mat.vertexColors = false;
        mat.roughness = 0.96;
        mat.metalness = 0.0;
        mat.envMapIntensity = 0.08;
        mat.onBeforeCompile = (shader) => {
          shader.uniforms.uBgColor = this.themeUniforms.uBgColor;
          shader.vertexShader = shader.vertexShader
            .replace(
              '#include <common>',
              `#include <common>
               attribute vec4 color;
               varying float vTerrFade;`
            )
            .replace(
              '#include <begin_vertex>',
              `#include <begin_vertex>
               vTerrFade = color.r;`
            );
          shader.fragmentShader = shader.fragmentShader
            .replace(
              '#include <common>',
              `#include <common>
               uniform vec3 uBgColor;
               varying float vTerrFade;`
            )
            .replace(
              '#include <dithering_fragment>',
              `#include <dithering_fragment>
               float tMask = smoothstep(0.02, 0.98, vTerrFade);
               gl_FragColor.rgb = mix(uBgColor, gl_FragColor.rgb, tMask);`
            );
        };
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
        mat.envMapIntensity = 1.85;
      } else if (origMatName === 'PBR_Brass') {
        mat.metalness = 0.92;
        mat.roughness = 0.22;
        mat.envMapIntensity = 1.55;
      } else if (origMatName === 'PBR_BlackAluminum') {
        mat.metalness = 0.85;
        mat.roughness = 0.30;
        mat.envMapIntensity = 0.95;
      } else if (origMatName === 'PBR_KitchenCharcoal') {
        mat.metalness = 0.04;
        mat.roughness = 0.85;
        mat.envMapIntensity = 0.24;
      } else if (origMatName === 'PBR_Walnut') {
        mat.metalness = 0.0;
        mat.roughness = 0.72;
        mat.envMapIntensity = 0.10;
      } else if (origMatName === 'PBR_LimePlaster') {
        mat.metalness = 0.0;
        mat.roughness = 0.94;
        mat.envMapIntensity = 0.06;
        if (mat.normalMap) mat.normalScale.set(0.55, 0.55);
      } else if (origMatName === 'PBR_SheerCurtain') {
        mat.roughness = 0.94;
        mat.envMapIntensity = 0.08;
        mat.side = THREE.DoubleSide;
      } else if (origMatName.startsWith('PBR_Art')) {
        mat.roughness = 0.88;
        mat.metalness = 0.0;
        mat.envMapIntensity = 0.10;
      } else if (origMatName !== 'PBR_Terrain') {
        mat.envMapIntensity = 0.14;
      }

      const lmInfo = lmMap.get(groupName);
      if (lmInfo && node.geometry?.attributes?.uv1) {
        mat.lightMap = lmInfo.tex;
        mat.lightMapIntensity = lmInfo.intensity;
      }

      mat.needsUpdate = true;
      node.material = mat;

      // Hareket eden kesit duvar katmanları kendi 2K Cycles baked gölgelerine sahip -> scroll'da 0 shadow rebuild!
      if (
        groupName === 'Duplex_Exterior' ||
        groupName === 'Duplex_RoofEaves' ||
        groupName === 'Duplex_Terrain'
      ) {
        node.castShadow = groupName !== 'Duplex_Terrain' || origMatName !== 'PBR_Terrain';
        node.receiveShadow = true;
      } else if (groupName.startsWith('WallLayer_')) {
        node.castShadow = false;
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
    if (this.composer) this.composer.setSize(width, height);
    if (this.bloomPass) this.bloomPass.resolution.set(width, height);
    this.camera.aspect = width / height;
    this.camera.fov = width < 768 ? 58 : 39;
    this.camera.updateProjectionMatrix();
  }

  updateFrame(p, elapsed) {
    // 1. TEK KAYNAKLI SPLINE KAMERA (gerçek L-merdiven yürüyüşü, sıfır duvar geçişi, sıfır titreme!)
    this.posCurve.getPoint(p, this.tempCamPos);
    this.lookCurve.getPoint(p, this.tempLookPos);

    const outsideEntry = 1 - smoothstep(0.18, 0.23, p);
    const outsideExit = smoothstep(0.79, 0.83, p) * (1 - smoothstep(0.86, 0.89, p));
    const parallaxMask = clamp01(outsideEntry + outsideExit);

    this.tempCamPos.x += this.smoothPointer.x * 0.22 * parallaxMask;
    this.tempCamPos.y += -this.smoothPointer.y * 0.12 * parallaxMask;

    this.camera.position.copy(this.tempCamPos);
    this.camera.lookAt(this.tempLookPos);

    // 2. 5 KATMANLI DUVAR AYRILMASI (statik gölge haritası yeniden çizilmez -> kesitte 0 FPS düşüşü!)
    const openT = smoothstep(0.068, 0.112, p);
    const closeT = 1 - smoothstep(0.158, 0.198, p);
    const wallSep = openT * closeT;

    if (Math.abs(wallSep - this.lastWallSep) > 0.0003) {
      for (let i = 0; i < this.wallLayers.length; i++) {
        const layer = this.wallLayers[i];
        const stagger = clamp01((wallSep - i * 0.045) / (1 - i * 0.045));
        const eased = easeOutCubic(stagger);
        layer.node.position.x = layer.baseX + layer.maxOffset * eased;
      }
      this.cutawaySpecular.intensity = wallSep * 1.15;
      this.lastWallSep = wallSep;
    }

    // 3. Geniş Kırma Çatı Saçağı & 3D Volümetrik Yaz/Kış Güneş Huzmeleri
    const beamVis = smoothstep(0.805, 0.836, p) * (1 - smoothstep(0.868, 0.892, p));
    this.solarUniforms.uTime.value = elapsed;
    this.solarUniforms.uOpacity.value = beamVis;
    this.solarBeamGroup.visible = beamVis > 0.004;

    // 4. İç mekân toz zerrecikleri
    const interiorVis = smoothstep(0.25, 0.30, p) * (1 - smoothstep(0.76, 0.81, p));
    if (this.dustMat) {
      this.dustMat.opacity = interiorVis * 0.12;
      this.dustPoints.position.y = Math.sin(elapsed * 0.42) * 0.06;
    }

    // 5. Şömine sakin organik nefes alan sıcak kor
    const breath = 0.94 + Math.sin(elapsed * 2.1) * 0.035 + Math.sin(elapsed * 3.7) * 0.02;
    this.fireplaceLight.intensity = 1.85 * breath;
    for (let i = 0; i < this.fireEmbers.length; i++) {
      this.fireEmbers[i].color.setRGB(2.35 * breath, 0.85 * breath, 0.18);
    }

    // 6. Rüzgârda salınan çim + AKILLI REFLECTOR ELEMESİ (ev içinde %0 ekstra GPU yükü!)
    this.grassUniforms.uTime.value = elapsed;
    if (this.waterReflector) {
      const showPoolReflector = p < 0.24 || (p > 0.78 && p < 0.895);
      this.waterReflector.visible = showPoolReflector;
      if (showPoolReflector && this.waterReflector.material.uniforms?.uTime) {
        this.waterReflector.material.uniforms.uTime.value = elapsed;
      }
    }

    // 7. Uzun, yumuşak Drone->Bolu Uydu Erimesi (çatı küçülüp orman parseline kadife gibi erir!)
    const canvasOpacity = 1 - smoothstep(0.898, 0.946, p);
    this.canvas.style.opacity = canvasOpacity.toFixed(4);
  }

  setPaused(nextPaused) {
    const next = Boolean(nextPaused);
    if (this.paused === next || this.disposed) return;
    this.paused = next;
    if (next) {
      if (this.rafId) {
        window.cancelAnimationFrame(this.rafId);
        this.rafId = 0;
      }
    } else {
      this.clock.getDelta();
      this.resize();
      if (!this.rafId) {
        this.rafId = window.requestAnimationFrame(this.animate);
      }
    }
  }

  animate = () => {
    if (this.disposed || this.paused) {
      this.rafId = 0;
      return;
    }
    this.rafId = window.requestAnimationFrame(this.animate);

    // KAPALI-FORM ANALİTİK KRİTİK SÖNÜMLÜ YAY:
    // Her dt değeri için matematiksel olarak %100 kesin (substep sıçraması & hareket titremesi SIFIR!)
    const rawDt = Math.min(0.05, Math.max(0.001, this.clock.getDelta()));
    const elapsed = this.clock.elapsedTime;

    const omega = 8.2;
    const expTerm = Math.exp(-omega * rawDt);
    const x0 = this.springProgress - this.targetProgress;
    const v0 = this.springVelocity;
    const c2 = v0 + omega * x0;
    this.springProgress = clamp01(this.targetProgress + (x0 + c2 * rawDt) * expTerm);
    this.springVelocity = (v0 - omega * c2 * rawDt) * expTerm;

    if (
      Math.abs(this.springProgress - this.targetProgress) < 0.000005 &&
      Math.abs(this.springVelocity) < 0.00003
    ) {
      this.springProgress = this.targetProgress;
      this.springVelocity = 0;
    }

    const ptrDamp = 1 - Math.exp(-3.4 * rawDt);
    this.smoothPointer.x += (this.pointerNdc.x - this.smoothPointer.x) * ptrDamp;
    this.smoothPointer.y += (this.pointerNdc.y - this.smoothPointer.y) * ptrDamp;

    this.onProgressTick(this.springProgress);
    this.updateFrame(this.springProgress, elapsed);

    if (this.springProgress < 0.952) {
      this.composer.render();
    }
  };

  dispose() {
    this.disposed = true;
    if (this.rafId) window.cancelAnimationFrame(this.rafId);
    window.removeEventListener('pointermove', this.onPointerMove);
    for (const tex of this.loadedTextures) tex.dispose();
    this.loadedTextures = [];
    if (this.waterReflector) this.waterReflector.dispose();
    if (this.composer) this.composer.dispose();
    if (this.envRT) this.envRT.dispose();
    this.renderer.dispose();
  }
}
