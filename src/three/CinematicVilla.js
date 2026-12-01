import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const smoothstep = (e0, e1, x) => {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};
const easeOutCubic = (t) => 1 - Math.pow(1 - clamp01(t), 3);

const LIGHTMAP_GROUPS = {
  Duplex_Exterior: { url: '/models/lightmaps/lm_exterior.jpg', intensity: 1.75 },
  Duplex_RoofEaves: { url: '/models/lightmaps/lm_roof.jpg', intensity: 1.55 },
  Duplex_GroundInterior: { url: '/models/lightmaps/lm_ground.jpg', intensity: 2.05 },
  Duplex_UpperInterior: { url: '/models/lightmaps/lm_upper.jpg', intensity: 2.1 },
  Duplex_Terrain: { url: '/models/lightmaps/lm_terrain.jpg', intensity: 1.75 },
  WallLayer_01_OuterCladding: { url: '/models/lightmaps/lm_wl1.jpg', intensity: 1.85 },
  WallLayer_02_MembraneBattens: { url: '/models/lightmaps/lm_wl2.jpg', intensity: 1.85 },
  WallLayer_03_Insulation: { url: '/models/lightmaps/lm_wl3.jpg', intensity: 1.85 },
  WallLayer_04_BrickStructure: { url: '/models/lightmaps/lm_wl4.jpg', intensity: 1.95 },
  WallLayer_05_InnerPlaster: { url: '/models/lightmaps/lm_wl5.jpg', intensity: 1.85 },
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
]);

/**
 * 4+1 Modern Türk Dubleksi — Dual-UV (UV0 Poly Haven 2K PBR + UV1 Cycles HIP GPU Lightmap),
 * 5 katmanlı ayrılan duvar kesiti, katlar arası merdivenli oda oda spline uçuş kamerası,
 * canlı dalgalı havuz suyu ve gerçek yapraklı Akdeniz ağaçları sahne denetleyicisi.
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
    this.waterMesh = null;
    this.waterNormalTex = null;
    this.loadedTextures = [];
    this.dustPoints = null;
    this.solarBeamGroup = null;
    this.modelRoot = null;
    this.disposed = false;

    this.clock = new THREE.Clock();
    this.tempTargetPos = new THREE.Vector3();
    this.tempLookAt = new THREE.Vector3();
    this.tempCamMat = new THREE.Matrix4();
    this.tempTargetQuat = new THREE.Quaternion();
    this.currentLookAt = new THREE.Vector3(-0.4, 3.2, 1.2);

    this.initRenderer();
    this.initScene();
    this.initCameraSplines();
    this.buildSolarEaveBeams();
    this.buildAtmosphericDust();
    this.loadDuplexAssets();
    this.bindEvents();
    this.resize();
    this.animate();
  }

  initRenderer() {
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
  }

  initScene() {
    this.scene = new THREE.Scene();

    // Cam, havuz suyu ve koyu kenet metal çatı için dengeli stüdyo yansıma haritası
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envRT = pmrem.fromScene(roomEnv, 0.04);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = 0.26;
    roomEnv.dispose();
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(38, 16 / 9, 0.06, 300);
    this.camera.position.set(16.5, 9.4, 19.8);

    // Dış mimari Rim & Key stüdyo ışıkları:
    // - Koyu kenet çatıyı simsiyah boşluktan jilet gibi ayırır
    // - Poly Haven 2K normal haritalarında gerçek zamanlı rölyef parıltısı verir
    // - Canlı botanik ağaç yapraklarını ve havuz dalgalarını aydınlatır
    this.hemiFill = new THREE.HemisphereLight(0x88b0dc, 0x2e2116, 0.28);
    this.scene.add(this.hemiFill);

    this.rimLight = new THREE.DirectionalLight(0xc2dcff, 1.75);
    this.rimLight.position.set(-14, 15, -12);
    this.scene.add(this.rimLight);

    this.rimLight2 = new THREE.DirectionalLight(0xdbeafe, 0.95);
    this.rimLight2.position.set(14, 12, -10);
    this.scene.add(this.rimLight2);

    this.keyFront = new THREE.DirectionalLight(0xffe8c8, 0.62);
    this.keyFront.position.set(15, 9.5, 14);
    this.scene.add(this.keyFront);

    this.fillFrontL = new THREE.DirectionalLight(0xaac7f0, 0.34);
    this.fillFrontL.position.set(-14, 7.8, 13.5);
    this.scene.add(this.fillFrontL);

    // İç mekân & kesit duvarı mikro-rölyef canlı nokta ışıkları (lightmap GI'ı bozmadan normal map kabartır!)
    this.fireplaceLight = new THREE.PointLight(0xff7824, 2.2, 8.0, 1.8);
    this.fireplaceLight.position.set(-4.45, 1.05, 1.4);
    this.scene.add(this.fireplaceLight);

    this.livingSpecular = new THREE.PointLight(0xffddb0, 0.85, 8.5, 1.6);
    this.livingSpecular.position.set(-1.5, 2.85, 1.4);
    this.scene.add(this.livingSpecular);

    this.masterSpecular = new THREE.PointLight(0xffd7a3, 0.85, 7.5, 1.6);
    this.masterSpecular.position.set(-1.8, 6.0, 2.0);
    this.scene.add(this.masterSpecular);

    this.cutawaySpecular = new THREE.PointLight(0xfff0db, 1.35, 9.0, 1.5);
    this.cutawaySpecular.position.set(9.6, 2.8, 3.6);
    this.scene.add(this.cutawaySpecular);
  }

  /**
   * 4+1 Dubleks (Blender Z-up -> Three.js Y-up: x_T=x_B, y_T=z_B, z_T=-y_B)
   * 17 nokta (i / 16 = 0.0625 aralıklarla) tam sıfır-çarpışmalı sinematik uçuş rayı!
   */
  initCameraSplines() {
    const posPoints = [
      // 0/16 = 0.000: Kahraman 4+1 Dubleks dış görünüm (ağaçlar + dalgalı havuz + kırma kenet çatı!)
      new THREE.Vector3(16.6, 9.5, 20.0),
      // 1/16 = 0.062: Teras & doğu traverten köşesine yumuşak sinematik alçalış
      new THREE.Vector3(15.2, 4.6, 13.8),
      // 2/16 = 0.125: Doğu cephe 5 katmanlı duvar kesitine yaklaşım
      new THREE.Vector3(14.3, 2.62, 8.8),
      // 3/16 = 0.188: 5 katman TAMAMEN AÇIK kahraman kadraj 1 (dış sedirden iç sıvaya tüm 5 katman!)
      new THREE.Vector3(14.1, 2.50, 7.6),
      // 4/16 = 0.250: 5 katman TAMAMEN AÇIK yavaş yatay tarama (0.22 tam ortada 5/5 katman net!)
      new THREE.Vector3(13.6, 2.40, 6.2),
      // 5/16 = 0.312: Katmanlar kapanırken ön ahşap teras üzerinden açık 3.2m sürgülü kapıya süzülüş
      new THREE.Vector3(4.6, 1.95, 9.5),
      // 6/16 = 0.375: ZEMİN KAT SALON girişi (bukle L-koltuk + şömine + yemek + antrasit mutfak!)
      new THREE.Vector3(0.95, 1.90, 4.95),
      // 7/16 = 0.438: Zemin kat panoramik (mutfak adası + 3 pirinç sarkıt + antre & yüzer meşe merdiven!)
      new THREE.Vector3(1.20, 1.90, 3.45),
      // 8/16 = 0.500: AÇIK MERDİVEN KOVASI TABANI (x=2.25, z=-0.45 -> doğrudan yüzer meşe basamaklara bakış!)
      new THREE.Vector3(2.25, 2.15, -0.45),
      // 9/16 = 0.562: ÜST KAT GALERİ KORİDORUNA VARIŞ (tüm bölme duvarlarından net boşluklu, sedir tavanlı koridor!)
      new THREE.Vector3(2.55, 5.15, -0.52),
      // 10/16 = 0.625: Açık ebeveyn kapısından ODA 2 EBEVEYN SÜİTİ kahraman kadrajı!
      new THREE.Vector3(0.82, 5.16, 2.35),
      // 11/16 = 0.688: Açık ebeveyn balkon sürgülü kapısından GÖMME BALKONDAN ÇIKIŞ!
      new THREE.Vector3(-0.78, 5.28, 5.75),
      // 12/16 = 0.750: Geniş saçaklı kırma kenet çatıya tırmanış (sol üst yazı tamamen saf siyah boşlukta!)
      new THREE.Vector3(-11.4, 8.8, 13.6),
      // 13/16 = 0.812: Güneş açısı & geniş saçak kahraman kadrajı (yaz 72° + kış 26° ışınları net!)
      new THREE.Vector3(-8.8, 10.6, 11.4),
      // 14/16 = 0.875: Gökyüzüne dik yükseliş (Türkiye uydu haritasına kusursuz erime!)
      new THREE.Vector3(0.6, 30.0, 14.5),
      // 15/16 = 0.938: Uydu irtifası (ev küçülüp Bolu parsel piniyle birleşir)
      new THREE.Vector3(0.0, 78.0, 4.5),
      // 16/16 = 1.000: Maksimum irtifa (tam Türkiye haritası devralır)
      new THREE.Vector3(0.0, 128.0, 1.0),
    ];

    const lookPoints = [
      new THREE.Vector3(-0.4, 3.15, 1.2), // 0/16 Hero 4+1 Duplex
      new THREE.Vector3(4.8, 2.35, 2.0), // 1/16 Corner descent
      new THREE.Vector3(7.45, 1.92, 2.25), // 2/16 Cutaway approach
      new THREE.Vector3(7.65, 1.92, 2.25), // 3/16 Cutaway all 5 layers centered cleanly!
      new THREE.Vector3(7.55, 1.90, 2.15), // 4/16 Cutaway all 5 layers hero glide!
      new THREE.Vector3(0.0, 1.88, 2.2), // 5/16 Terrace glide
      new THREE.Vector3(-2.35, 1.62, 0.25), // 6/16 Living sofa + fireplace + kitchen
      new THREE.Vector3(-1.65, 1.68, -1.65), // 7/16 Dining + Kitchen + Foyer + Stairs
      new THREE.Vector3(3.15, 2.85, -3.15), // 8/16 Look straight up floating oak L-staircase!
      new THREE.Vector3(-0.85, 4.95, -0.38), // 9/16 Open cedar-beamed Upper Gallery Hallway!
      new THREE.Vector3(-2.85, 4.82, 1.55), // 10/16 Oda 2 Master Suite hero
      new THREE.Vector3(-1.85, 4.95, 1.75), // 11/16 Recessed Master Balcony exit
      new THREE.Vector3(0.4, 5.4, 2.1), // 12/16 Roof & chimney shifted lower-right clear of top-left text!
      new THREE.Vector3(0.3, 5.8, 1.6), // 13/16 Solar eaves hero
      new THREE.Vector3(0.0, 2.2, 0.5), // 14/16 Skyward ascent
      new THREE.Vector3(0.0, 0.5, 0.0), // 15/16 Satellite nadir
      new THREE.Vector3(0.0, 0.0, 0.0), // 16/16 High orbit
    ];

    this.posCurve = new THREE.CatmullRomCurve3(posPoints, false, 'centripetal', 0.5);
    this.lookCurve = new THREE.CatmullRomCurve3(lookPoints, false, 'centripetal', 0.5);
  }

  /**
   * 4+1 dubleksin 1.55m geniş kırma çatı saçağında (y = 6.66, z = +6.75)
   * yaz (72° kesilen) ve kış (26° içeri giren) güneş ışınlarını gösteren zarif 3D ışınlar.
   */
  buildSolarEaveBeams() {
    this.solarBeamGroup = new THREE.Group();
    this.solarLineMats = [];

    // Yaz ışını (dik açı -> geniş saçak ucunda kesilir!)
    const summerLines = [
      [new THREE.Vector3(-8.4, 12.6, 8.8), new THREE.Vector3(-7.0, 6.74, 6.75)],
      [new THREE.Vector3(-5.8, 12.8, 9.0), new THREE.Vector3(-4.4, 6.74, 6.75)],
      [new THREE.Vector3(-3.2, 12.8, 9.0), new THREE.Vector3(-1.8, 6.74, 6.75)],
    ];
    summerLines.forEach(([a, b]) => {
      const geom = new THREE.BufferGeometry().setFromPoints([a, b]);
      const mat = new THREE.LineBasicMaterial({
        color: 0xf4c26b,
        transparent: true,
        opacity: 0,
      });
      this.solarBeamGroup.add(new THREE.Line(geom, mat));
      this.solarLineMats.push(mat);
    });

    // Kış ışını (alçak açı -> saçak altından balkon ve salon camlarından içeri süzülür!)
    const winterLines = [
      [new THREE.Vector3(-7.6, 6.1, 11.4), new THREE.Vector3(-1.8, 4.2, 2.4)],
      [new THREE.Vector3(-4.8, 4.6, 11.8), new THREE.Vector3(-0.8, 1.35, 2.6)],
    ];
    winterLines.forEach(([a, b]) => {
      const geom = new THREE.BufferGeometry().setFromPoints([a, b]);
      const mat = new THREE.LineBasicMaterial({
        color: 0x93c5fd,
        transparent: true,
        opacity: 0,
      });
      this.solarBeamGroup.add(new THREE.Line(geom, mat));
      this.solarLineMats.push(mat);
    });

    this.scene.add(this.solarBeamGroup);
  }

  /**
   * İç mekân ve iki kat uçuşunda sıcak ışık huzmesinde hafifçe süzülen ince toz zerrecikleri.
   */
  buildAtmosphericDust() {
    const count = 110;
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
      size: 0.018,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.dustPoints = new THREE.Points(geom, this.dustMat);
    this.scene.add(this.dustPoints);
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

    // 1. 10 adet Cycles GPU Lightmap (UV1) + dalgalı havuz suyu normal haritasını paralel yükle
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
          tex.repeat.set(3.2, 1.6);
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

    // 2. Dual-UV Draco + WebP 4+1 Dubleks GLB modelini yükle
    const loader = new GLTFLoader();
    const draco = new DRACOLoader();
    draco.setDecoderPath('/draco/');
    loader.setDRACOLoader(draco);

    const glbPromise = new Promise((resolve, reject) => {
      loader.load(
        '/models/solaform_duplex_v3.glb',
        (gltf) => resolve(gltf),
        (evt) => {
          if (evt.total > 0) {
            this.onLoadProgress(Math.min(0.95, evt.loaded / evt.total));
          }
        },
        (err) => reject(err)
      );
    });

    Promise.all([glbPromise, waterPromise, ...lmPromises])
      .then(([gltf]) => {
        if (this.disposed) return;
        this.applyDualUvMaterials(gltf.scene, lmMap, maxAniso);
        this.scene.add(this.modelRoot);
        this.onLoadProgress(1);
        this.onLoaded();
      })
      .catch((err) => {
        console.error('[SolaForm] 4+1 Dubleks GLB yükleme hatası:', err);
        this.onLoaded();
      });
  }

  applyDualUvMaterials(sceneRoot, lmMap, maxAniso) {
    this.modelRoot = sceneRoot;
    const foundLayers = new Map();

    // Önce 5 ayrılabilir duvar katmanı gruplarını/meshlerini yakala (multi-material Group olabilir!)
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

      // 1. Mimari Camlar (gerçek zamanlı ince yansıma + temiz iç görüş!)
      if (name.startsWith('Glass_') || parentName.startsWith('Glass_')) {
        node.material = new THREE.MeshPhysicalMaterial({
          color: 0xdbeeff,
          roughness: 0.045,
          metalness: 0.08,
          transparent: true,
          opacity: 0.19,
          reflectivity: 0.94,
          envMapIntensity: 1.55,
          depthWrite: false,
          side: THREE.DoubleSide,
        });
        node.renderOrder = 4;
        return;
      }

      // 2. Canlı Dalgalı Koyu Bazalt Refleksiyon Havuzu
      if (name === 'Water_PlungePool' || parentName === 'Water_PlungePool') {
        node.material = new THREE.MeshPhysicalMaterial({
          color: 0x051420,
          roughness: 0.045,
          metalness: 0.12,
          clearcoat: 1.0,
          clearcoatRoughness: 0.05,
          normalMap: this.waterNormalTex || null,
          normalScale: new THREE.Vector2(0.32, 0.32),
          envMapIntensity: 1.85,
        });
        this.waterMesh = node;
        return;
      }

      // 3. Sıcak 2700K LED şeritler, aplikler & abajurlar
      if (
        name.includes('LED') ||
        name.includes('Sconce') ||
        name.includes('LampShade') ||
        name.includes('PendGlow') ||
        name.includes('MirrorHalo') ||
        name.includes('Kids_Lamp') ||
        name.includes('Room4_Lamp') ||
        name.includes('Foyer_Lamp') ||
        node.material?.name === 'Live_WarmLED'
      ) {
        node.material = new THREE.MeshBasicMaterial({
          color: 0xffd592,
        });
        return;
      }

      // 4. Şömine yanan köz/odun ateşi
      if (name.startsWith('Fire_Ember') || node.material?.name === 'Live_FireEmbers') {
        const emberMat = new THREE.MeshBasicMaterial({
          color: 0xff781c,
        });
        node.material = emberMat;
        this.fireEmbers.push(emberMat);
        return;
      }

      if (!node.material) return;

      // 5. Gerçek Dallı & Alfa-Kesimli Botanik Ağaç Yaprakları (zeytin, çam, selvi)
      const origMatName = node.material.name || '';
      if (groupName === 'Duplex_Foliage' || origMatName.startsWith('PBR_Leaf')) {
        const leafMat = node.material.clone();
        if (leafMat.map) {
          leafMat.map.colorSpace = THREE.SRGBColorSpace;
          leafMat.map.anisotropy = maxAniso;
          leafMat.emissiveMap = leafMat.map;
          leafMat.emissive = new THREE.Color(0xd8f0c8);
          leafMat.emissiveIntensity = 0.28;
        }
        leafMat.alphaTest = 0.42;
        leafMat.transparent = false;
        leafMat.depthWrite = true;
        leafMat.side = THREE.DoubleSide;
        leafMat.roughness = 0.62;
        leafMat.metalness = 0.0;
        leafMat.envMapIntensity = 0.6;
        leafMat.needsUpdate = true;
        node.material = leafMat;
        return;
      }

      // 6. Dual-UV Poly Haven 2K PBR + Cycles GPU Irradiance Lightmap (UV1)
      const mat = node.material.clone();

      // Tüm Poly Haven PBR haritalarında jilet gibi keskin anizotropi
      for (const texKey of ['map', 'normalMap', 'roughnessMap', 'metalnessMap']) {
        const t = mat[texKey];
        if (t) {
          t.anisotropy = maxAniso;
          if (texKey === 'map') {
            t.colorSpace = THREE.SRGBColorSpace;
          }
        }
      }

      // Yüksek kabartmalı doğal dokularda normal rölyefini belirginleştir
      if (mat.normalMap && HIGH_RELIEF_MATS.has(origMatName)) {
        mat.normalScale.set(1.22, 1.22);
      }

      // Yalnızca arazi toprağı kenarlarda Vertex Color (FadeCol) ile #000000 boşluğa kadife gibi erir!
      if (origMatName === 'PBR_Terrain') {
        mat.vertexColors = true;
        mat.roughness = 0.96;
        mat.metalness = 0.0;
        mat.envMapIntensity = 0.1;
      } else {
        mat.vertexColors = false;
      }

      // Koyu kenet çatı & ayna materyali parıltısı
      if (origMatName === 'PBR_ZincRoof') {
        mat.metalness = 0.82;
        mat.roughness = 0.27;
        mat.envMapIntensity = 1.65;
      } else if (origMatName === 'Live_Mirror') {
        mat.metalness = 0.96;
        mat.roughness = 0.03;
        mat.envMapIntensity = 1.8;
      } else if (origMatName === 'PBR_Brass') {
        mat.metalness = 0.92;
        mat.roughness = 0.22;
        mat.envMapIntensity = 1.45;
      } else if (origMatName !== 'PBR_Terrain') {
        mat.envMapIntensity = 0.35;
      }

      // Grup bazlı Cycles GPU Lightmap'ini UV1 (TEXCOORD_1) kanalına bağla!
      const lmInfo = lmMap.get(groupName);
      if (lmInfo && node.geometry?.attributes?.uv1) {
        mat.lightMap = lmInfo.tex;
        mat.lightMapIntensity = lmInfo.intensity;
      }

      mat.needsUpdate = true;
      node.material = mat;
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
    this.camera.aspect = width / height;
    // Mobil dikey ekranda 4+1 dubleksi ve odaları ferah göstermek için FOV'u genişlet
    this.camera.fov = width < 768 ? 60 : 38;
    this.camera.updateProjectionMatrix();
  }

  updateFrame(p, dt, elapsed) {
    // 1. İki aşamalı sinematik sönümleme ile yağ gibi 4+1 dubleks spline uçuşu
    const splinePos = this.posCurve.getPoint(p);
    const splineLook = this.lookCurve.getPoint(p);

    // Dış sahnede hafif zarif mouse paralaks nefesi; iç dar koridorda ve haritada sıfırlanır
    const exteriorMask = 1 - smoothstep(0.32, 0.4, p) + smoothstep(0.68, 0.74, p);
    const orbitMask = 1 - smoothstep(0.78, 0.85, p);
    const parallaxMask = clamp01(exteriorMask) * orbitMask;
    const px = this.smoothPointer.x * 0.28 * parallaxMask;
    const py = -this.smoothPointer.y * 0.18 * parallaxMask;

    this.tempTargetPos.copy(splinePos);
    this.tempTargetPos.x += px;
    this.tempTargetPos.y += py + Math.sin(elapsed * 0.7) * 0.03 * parallaxMask;

    const posLerp = 1 - Math.exp(-7.4 * dt);
    this.camera.position.lerp(this.tempTargetPos, posLerp);

    const lookLerp = 1 - Math.exp(-6.8 * dt);
    this.currentLookAt.lerp(splineLook, lookLerp);
    this.tempCamMat.lookAt(this.camera.position, this.currentLookAt, this.camera.up);
    this.tempTargetQuat.setFromRotationMatrix(this.tempCamMat);
    this.camera.quaternion.slerp(this.tempTargetQuat, 1 - Math.exp(-8.6 * dt));

    // 2. 5 KATMANLI DUVAR AYRILMASI (p = 0.115 -> 0.185 açılır, 0.185 -> 0.265 bekler, 0.265 -> 0.325 kapanır!)
    const openT = smoothstep(0.115, 0.185, p);
    const closeT = 1 - smoothstep(0.265, 0.325, p);
    const wallSep = openT * closeT;

    for (let i = 0; i < this.wallLayers.length; i++) {
      const layer = this.wallLayers[i];
      const stagger = clamp01((wallSep - i * 0.045) / (1 - i * 0.045));
      const eased = easeOutCubic(stagger);
      layer.node.position.x = layer.baseX + layer.maxOffset * eased;
    }

    // 3. Geniş Kırma Çatı Saçağı & Güneş Açısı ışınları (p = 0.71 -> 0.82 arası parlar)
    const beamVis = smoothstep(0.71, 0.75, p) * (1 - smoothstep(0.80, 0.835, p));
    for (let i = 0; i < this.solarLineMats.length; i++) {
      this.solarLineMats[i].opacity = beamVis * (i < 3 ? 0.65 : 0.78);
    }

    // 4. İç mekân toz zerrecikleri (Zemin kat + Merdiven + Üst kat ebeveyn süiti boyunca!)
    const interiorVis = smoothstep(0.35, 0.41, p) * (1 - smoothstep(0.66, 0.71, p));
    if (this.dustMat) {
      this.dustMat.opacity = interiorVis * 0.16;
      this.dustPoints.position.y = Math.sin(elapsed * 0.45) * 0.08;
    }

    // 5. Şömine canlı alev titreşimi
    const flicker = 0.88 + Math.sin(elapsed * 6.8) * 0.08 + Math.sin(elapsed * 13.4) * 0.05;
    this.fireplaceLight.intensity = 2.2 * flicker;
    for (let i = 0; i < this.fireEmbers.length; i++) {
      this.fireEmbers[i].color.setRGB(1.0, 0.42 * flicker, 0.09);
    }

    // 6. Havuz suyunda canlı akan dalga normal haritası animasyonu!
    if (this.waterNormalTex) {
      this.waterNormalTex.offset.x = (elapsed * 0.028) % 1;
      this.waterNormalTex.offset.y = (elapsed * 0.019) % 1;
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
      this.renderer.render(this.scene, this.camera);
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
    if (this.envRT) this.envRT.dispose();
    this.renderer.dispose();
  }
}
