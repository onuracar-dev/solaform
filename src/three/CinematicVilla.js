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

/**
 * Cycles AgX ile bake edilmiş Blender villası için sinematik spline uçuş kamerası,
 * 5 katmanlı ayrılan duvar animasyonu, saçak güneş ışını demeti ve gökyüzüne yükseliş denetleyicisi.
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
    this.dustPoints = null;
    this.solarBeamGroup = null;
    this.modelRoot = null;
    this.disposed = false;

    this.clock = new THREE.Clock();
    this.tempTargetPos = new THREE.Vector3();
    this.tempLookAt = new THREE.Vector3();
    this.tempCamMat = new THREE.Matrix4();
    this.tempTargetQuat = new THREE.Quaternion();
    this.currentLookAt = new THREE.Vector3(-0.2, 2.35, 1.2);

    this.initRenderer();
    this.initScene();
    this.initCameraSplines();
    this.buildSolarEaveBeams();
    this.buildAtmosphericDust();
    this.loadBakedVilla();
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
    this.renderer.toneMappingExposure = 1.04;
  }

  initScene() {
    this.scene = new THREE.Scene();

    // Cam, su ve kenet metal çatı için yumuşak stüdyo yansıma ortamı
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envRT = pmrem.fromScene(roomEnv, 0.04);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = 0.28;
    roomEnv.dispose();
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(38, 16 / 9, 0.08, 280);
    this.camera.position.set(14.6, 8.8, 16.8);

    // Canlı ince stüdyo Rim Light (bake üstüne kenet çatı & kenar parıltısı ekler)
    this.rimLight = new THREE.DirectionalLight(0xc2dcff, 1.45);
    this.rimLight.position.set(-12, 14, -10);
    this.scene.add(this.rimLight);

    this.rimLight2 = new THREE.DirectionalLight(0xdbeafe, 0.85);
    this.rimLight2.position.set(12, 11, -8);
    this.scene.add(this.rimLight2);

    this.keyFill = new THREE.DirectionalLight(0xffe9cc, 0.45);
    this.keyFill.position.set(14, 9, 12);
    this.scene.add(this.keyFill);

    // Şömine canlı nefes alan sıcak ateş ışığı (Blender (-3.55, -0.5, 1.06) -> Three (-3.55, 1.06, +0.5))
    this.fireplaceLight = new THREE.PointLight(0xff7b29, 2.2, 7.5, 1.8);
    this.fireplaceLight.position.set(-3.55, 1.08, 0.5);
    this.scene.add(this.fireplaceLight);
  }

  /**
   * Blender Z-up (x, y, z) -> Three.js Y-up (x, z, -y) eşlemesiyle
   * kapıdan çarpmadan geçen, pürüzsüz sinematik kamera uçuş rayı!
   */
  initCameraSplines() {
    const posPoints = [
      // 0.00: Kahraman dış görünüm (Referans 2 açısı — saf simsiyah boşlukta parlayan villa!)
      new THREE.Vector3(14.6, 8.8, 16.8),
      // 0.09: Teras ve doğu traverten köşesine yumuşak alçalış
      new THREE.Vector3(13.2, 4.1, 11.8),
      // 0.19: 5 katmanlı duvar kesitine yaklaşma (3/4 çapraz açı)
      new THREE.Vector3(10.6, 2.55, 6.2),
      // 0.28: Duvar katmanları ayrılmışken yavaş sinematik kayma
      new THREE.Vector3(9.8, 2.35, 4.5),
      // 0.36: Katmanlar kapanırken ön ahşap terasın üstünden açık sürgülü kapıya dönüş
      new THREE.Vector3(5.6, 2.05, 9.8),
      // 0.43: Açık güney sürgülü cam kapıdan evin İÇİNE geniş katedral giriş! (şömine + koltuk + mutfak + merdiven)
      new THREE.Vector3(0.45, 1.88, 5.4),
      // 0.50: Çift katlı salon içi geniş açı — bukle koltuk, şömine, meşe parke, mutfak adası & katedral sedir tavan!
      new THREE.Vector3(-0.35, 1.98, 3.75),
      // 0.56: Katedral sedir tavana, ceviz gergi kirişine ve asma kata zarif yükseliş
      new THREE.Vector3(0.55, 2.28, 3.55),
      // 0.61: Açık sürgülü kapıdan pürüzsüz çıkış (lento altından güvenle geçer!)
      new THREE.Vector3(-0.35, 1.95, 6.2),
      // 0.67: Refleksiyon havuzu üzerinden batı saçak ve kenet çatıya dramatik tırmanış
      new THREE.Vector3(-8.8, 5.6, 11.4),
      // 0.74: Geniş saçak & güneş açısı incelemesi
      new THREE.Vector3(-7.0, 7.6, 9.8),
      // 0.82: Gökyüzüne dik yükseliş başlangıcı (Google Earth geçişi!)
      new THREE.Vector3(0.6, 26.5, 14.2),
      // 0.91: Uydu irtifası (ev küçülüp Bolu parsel piniyle birleşir)
      new THREE.Vector3(0.0, 72.0, 4.5),
      // 1.00: Maksimum irtifa (tam Türkiye haritası devralır)
      new THREE.Vector3(0.0, 118.0, 1.0),
    ];

    const lookPoints = [
      new THREE.Vector3(-0.2, 2.35, 1.2), // 0.00 Hero
      new THREE.Vector3(3.2, 2.05, 1.5), // 0.09 Corner glide
      new THREE.Vector3(5.65, 1.85, 1.15), // 0.19 Cutaway approach
      new THREE.Vector3(5.55, 1.85, 1.05), // 0.28 Cutaway hero
      new THREE.Vector3(0.2, 1.9, 2.6), // 0.36 Terrace sweep
      new THREE.Vector3(-0.55, 1.95, -1.2), // 0.43 Enter living room (full cathedral vista)
      new THREE.Vector3(-0.25, 2.10, -2.2), // 0.50 Sofa + fireplace + kitchen + rafters
      new THREE.Vector3(0.10, 3.35, -2.0), // 0.56 Cathedral rafters & mezzanine loft
      new THREE.Vector3(-1.4, 2.9, 1.2), // 0.61 Clean exit
      new THREE.Vector3(-2.6, 4.45, 2.1), // 0.67 Roof & deep eave rise
      new THREE.Vector3(-1.8, 4.75, 1.4), // 0.74 Roof & solar eaves
      new THREE.Vector3(0.0, 1.5, 0.6), // 0.82 Skyward ascent
      new THREE.Vector3(0.0, 0.5, 0.0), // 0.91 Satellite nadir
      new THREE.Vector3(0.0, 0.0, 0.0), // 1.00 High orbit
    ];

    this.posCurve = new THREE.CatmullRomCurve3(posPoints, false, 'centripetal', 0.5);
    this.lookCurve = new THREE.CatmullRomCurve3(lookPoints, false, 'centripetal', 0.5);
  }

  /**
   * Saçak bölümünde yaz (72° kesilen) ve kış (26° içeri giren) güneş ışınlarını zarifçe gösteren ince 3D ışınlar.
   */
  buildSolarEaveBeams() {
    this.solarBeamGroup = new THREE.Group();
    this.solarLineMats = [];

    // Yaz ışını (dik açı -> geniş saçak ucunda kesilir!)
    const summerLines = [
      [new THREE.Vector3(-7.6, 9.4, 7.6), new THREE.Vector3(-6.3, 4.3, 5.2)],
      [new THREE.Vector3(-5.8, 9.8, 8.2), new THREE.Vector3(-4.6, 4.9, 6.2)],
      [new THREE.Vector3(-3.8, 10.2, 8.6), new THREE.Vector3(-2.6, 5.8, 6.3)],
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

    // Kış ışını (alçak açı -> saçak altından camdan içeri süzülür!)
    const winterLines = [
      [new THREE.Vector3(-7.2, 4.1, 10.2), new THREE.Vector3(-1.6, 1.2, 2.2)],
      [new THREE.Vector3(-4.6, 4.4, 10.8), new THREE.Vector3(0.2, 1.4, 2.4)],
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
   * İç mekân uçuşunda sıcak ışık huzmesinde hafifçe süzülen ince toz zerrecikleri.
   */
  buildAtmosphericDust() {
    const count = 90;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 8.2;
      positions[i * 3 + 1] = 0.7 + Math.random() * 4.4;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 7.6;
    }
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.dustMat = new THREE.PointsMaterial({
      color: 0xffdfa8,
      size: 0.032,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.dustPoints = new THREE.Points(geom, this.dustMat);
    this.scene.add(this.dustPoints);
  }

  loadBakedVilla() {
    const loader = new GLTFLoader();
    const draco = new DRACOLoader();
    draco.setDecoderPath('/draco/');
    loader.setDRACOLoader(draco);

    loader.load(
      '/models/solaform_villa.glb',
      (gltf) => {
        if (this.disposed) return;
        this.modelRoot = gltf.scene;

        const layerOrder = [
          'WallLayer_01_OuterCladding',
          'WallLayer_02_MembraneBattens',
          'WallLayer_03_Insulation',
          'WallLayer_04_BrickStructure',
          'WallLayer_05_InnerPlaster',
        ];
        const foundLayers = new Map();

        this.modelRoot.traverse((node) => {
          if (!node.isMesh) return;
          const name = node.name || '';
          const mat = node.material;

          // 5 ayrılabilir duvar katmanını yakala
          for (const lname of layerOrder) {
            if (name === lname || name.startsWith(lname)) {
              foundLayers.set(lname, {
                node,
                baseX: node.position.x,
              });
            }
          }

          // 1. Mimari Camlar (gerçek zamanlı ince yansıma + temiz geçirgenlik!)
          if (name.startsWith('Glass_')) {
            node.material = new THREE.MeshPhysicalMaterial({
              color: 0xdbeeff,
              roughness: 0.05,
              metalness: 0.1,
              transparent: true,
              opacity: 0.21,
              reflectivity: 0.92,
              envMapIntensity: 1.5,
              depthWrite: false,
              side: THREE.DoubleSide,
            });
            node.renderOrder = 4;
            return;
          }

          // 2. Refleksiyon Havuzu Suyu (koyu ayna gibi yansıma)
          if (name === 'Water_PlungePool') {
            node.material = new THREE.MeshPhysicalMaterial({
              color: 0x05101a,
              roughness: 0.035,
              metalness: 0.15,
              clearcoat: 1.0,
              clearcoatRoughness: 0.04,
              envMapIntensity: 1.65,
            });
            this.waterMesh = node;
            return;
          }

          // 3. Sıcak 2700K LED şeritler & spot lensler
          if (
            name.includes('LED') ||
            name.startsWith('Spot_Lens') ||
            name.startsWith('Pendant_Glow')
          ) {
            node.material = new THREE.MeshBasicMaterial({
              color: 0xffd28a,
            });
            return;
          }

          // 4. Şömine yanan köz/ateş
          if (name.startsWith('Fire_Ember')) {
            const emberMat = new THREE.MeshBasicMaterial({
              color: 0xff7b1c,
            });
            node.material = emberMat;
            this.fireEmbers.push(emberMat);
            return;
          }

          // 5. Cycles AgX Bake Edilmiş Ana Mimari Atlaslar & Duvar Katmanları:
          // Bake dokusunu %88 emissive + %22 canlı ışıkla harmanlayarak
          // hem birebir Cycles AgX fotoğraf kalitesini hem canlı kenar parıltısını korur!
          if (mat && mat.map) {
            mat.map.colorSpace = THREE.SRGBColorSpace;
            mat.map.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
            mat.emissiveMap = mat.map;
            mat.emissive = new THREE.Color(0xffffff);
            mat.emissiveIntensity = name.includes('Terrain') ? 0.94 : 0.88;
            mat.color = new THREE.Color(0x3a3a3a);

            if (name === 'Villa_RoofEaves') {
              mat.metalness = 0.58;
              mat.roughness = 0.30;
              mat.envMapIntensity = 1.25;
            } else if (name === 'Villa_TerrainLandscape') {
              mat.metalness = 0.0;
              mat.roughness = 0.96;
              mat.envMapIntensity = 0.12;
            } else {
              mat.envMapIntensity = 0.45;
            }
            mat.needsUpdate = true;
          }
        });

        this.wallLayers = layerOrder
          .map((lname, idx) => {
            const item = foundLayers.get(lname);
            return item ? { ...item, maxOffset: this.wallLayerOffsets[idx], idx } : null;
          })
          .filter(Boolean);

        this.scene.add(this.modelRoot);
        this.onLoadProgress(1);
        this.onLoaded();
      },
      (evt) => {
        if (evt.total > 0) {
          this.onLoadProgress(Math.min(0.98, evt.loaded / evt.total));
        }
      },
      (err) => {
        console.error('[SolaForm] GLB yükleme hatası:', err);
        this.onLoaded();
      }
    );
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
    // Mobil dikey ekranda evi ve terası tam göstermek için FOV'u genişlet
    this.camera.fov = width < 768 ? 54 : 37;
    this.camera.updateProjectionMatrix();
  }

  updateFrame(p, dt, elapsed) {
    // 1. İki aşamalı sinematik sönümleme ile yağ gibi kamera ilerlemesi
    const splinePos = this.posCurve.getPoint(p);
    const splineLook = this.lookCurve.getPoint(p);

    // Çok hafif, zarif mouse paralaks nefesi (sadece ev sahnesinde; harita zoom'da sıfırlanır)
    const parallaxMask = 1 - smoothstep(0.72, 0.82, p);
    const px = this.smoothPointer.x * 0.32 * parallaxMask;
    const py = -this.smoothPointer.y * 0.22 * parallaxMask;

    this.tempTargetPos.copy(splinePos);
    this.tempTargetPos.x += px;
    this.tempTargetPos.y += py + Math.sin(elapsed * 0.7) * 0.035 * parallaxMask;

    // Kamera pozisyonunda yumuşak frame-rate bağımsız sönümleme
    const posLerp = 1 - Math.exp(-7.2 * dt);
    this.camera.position.lerp(this.tempTargetPos, posLerp);

    // Bakış noktasında yumuşak sönümleme + quaternion slerp (sıfır keskin dönüş!)
    const lookLerp = 1 - Math.exp(-6.5 * dt);
    this.currentLookAt.lerp(splineLook, lookLerp);
    this.tempCamMat.lookAt(this.camera.position, this.currentLookAt, this.camera.up);
    this.tempTargetQuat.setFromRotationMatrix(this.tempCamMat);
    this.camera.quaternion.slerp(this.tempTargetQuat, 1 - Math.exp(-8.5 * dt));

    // 2. 5 KATMANLI DUVAR AYRILMASI (p = 0.15 -> 0.25 açılır, 0.25 -> 0.30 bekler, 0.30 -> 0.37 kapanır!)
    const openT = smoothstep(0.15, 0.245, p);
    const closeT = 1 - smoothstep(0.305, 0.375, p);
    const wallSep = openT * closeT;

    for (let i = 0; i < this.wallLayers.length; i++) {
      const layer = this.wallLayers[i];
      // Her katman hafif kademeli gecikmeyle kayarak açılır (saat mekanizması hissi!)
      const stagger = clamp01((wallSep - i * 0.045) / (1 - i * 0.045));
      const eased = easeOutCubic(stagger);
      layer.node.position.x = layer.baseX + layer.maxOffset * eased;
    }

    // 3. Saçak & Güneş Açısı ışınları (p = 0.65 -> 0.77 arası zarifçe parlar)
    const beamVis = smoothstep(0.65, 0.70, p) * (1 - smoothstep(0.75, 0.79, p));
    for (let i = 0; i < this.solarLineMats.length; i++) {
      this.solarLineMats[i].opacity = beamVis * (i < 3 ? 0.58 : 0.48);
    }

    // 4. İç mekân toz zerrecikleri (sadece evin içindeyken belirir!)
    const interiorVis = smoothstep(0.41, 0.47, p) * (1 - smoothstep(0.57, 0.62, p));
    if (this.dustMat) {
      this.dustMat.opacity = interiorVis * 0.42;
      this.dustPoints.position.y = Math.sin(elapsed * 0.45) * 0.08;
    }

    // 5. Şömine canlı alev titreşimi
    const flicker = 0.88 + Math.sin(elapsed * 6.8) * 0.08 + Math.sin(elapsed * 13.4) * 0.05;
    this.fireplaceLight.intensity = 2.1 * flicker;
    for (let i = 0; i < this.fireEmbers.length; i++) {
      this.fireEmbers[i].color.setRGB(1.0, 0.42 * flicker, 0.09);
    }

    // 6. Havuz suyunda çok ince canlı parıltı
    if (this.waterMesh) {
      this.waterMesh.material.roughness = 0.032 + Math.sin(elapsed * 1.4) * 0.008;
    }

    // 7. Gökyüzüne yükseliş & Türkiye haritasına kesintisiz geçiş:
    // p = 0.80 -> 0.89 arası 3D ev kanvası yumuşakça haritaya erir!
    const canvasOpacity = 1 - smoothstep(0.80, 0.895, p);
    this.canvas.style.opacity = canvasOpacity.toFixed(4);
  }

  animate = () => {
    if (this.disposed) return;
    this.rafId = window.requestAnimationFrame(this.animate);

    const dt = Math.min(0.05, this.clock.getDelta());
    const elapsed = this.clock.elapsedTime;

    // İki kademeli sinematik scroll yumuşatma (Apple/Lusion pürüzsüzlüğü!)
    const damp1 = 1 - Math.exp(-5.4 * dt);
    const damp2 = 1 - Math.exp(-7.5 * dt);
    this.smoothProgress += (this.targetProgress - this.smoothProgress) * damp1;
    this.cameraProgress += (this.smoothProgress - this.cameraProgress) * damp2;

    const ptrDamp = 1 - Math.exp(-4.0 * dt);
    this.smoothPointer.x += (this.pointerNdc.x - this.smoothPointer.x) * ptrDamp;
    this.smoothPointer.y += (this.pointerNdc.y - this.smoothPointer.y) * ptrDamp;

    this.onProgressTick(this.cameraProgress);
    this.updateFrame(this.cameraProgress, dt, elapsed);

    if (this.cameraProgress < 0.91) {
      this.renderer.render(this.scene, this.camera);
    }
  };

  dispose() {
    this.disposed = true;
    if (this.rafId) window.cancelAnimationFrame(this.rafId);
    window.removeEventListener('pointermove', this.onPointerMove);
    if (this.envRT) this.envRT.dispose();
    this.renderer.dispose();
  }
}
