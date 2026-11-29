import * as THREE from 'three';
import {
  createBrickPBR,
  createConcretePBR,
  createRoofPBR,
  createStonePBR,
  createTerrainTextures,
  createWoodPBR,
} from './pbrTextures';

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const smooth = (edge0, edge1, x) => {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
};
const easeOutExpo = (t) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));

/**
 * Scroll ilerlemesine (0..1) bağlı olarak boş araziden eksiksiz PBR 3D mimari yapıya,
 * güneş yörüngesine ve hakim rüzgar akışına dönüşen Three.js sahne denetleyicisi.
 */
export class BuildingSceneController {
  constructor(canvas, initialOptions = {}) {
    this.canvas = canvas;
    this.theme = initialOptions.theme || 'dark';
    this.facadeMaterial = initialOptions.facadeMaterial || 'wood'; // wood | stone | brick
    this.seasonMode = initialOptions.seasonMode || 'orbit'; // orbit | summer | winter
    this.interactiveOrbit = false;

    this.targetProgress = 0;
    this.currentProgress = 0;
    this.orbitYawOffset = 0;
    this.orbitPitchOffset = 0;
    this.isDragging = false;
    this.lastPointer = { x: 0, y: 0 };

    this.parts = []; // { mesh, targetPos, explodedOffset, startP, endP, materialGroup }
    this.pbrBlendTargets = [];
    this.windParticles = [];
    this.disposed = false;
    this.clock = new THREE.Clock();

    this.initRenderer();
    this.initScene();
    this.initMaterials();
    this.buildTerrain();
    this.buildSelectionMarquee();
    this.buildArchitecture();
    this.buildTreesAndContext();
    this.buildSolarSystem();
    this.buildWindStreams();
    this.bindPointerEvents();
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
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
  }

  initScene() {
    this.scene = new THREE.Scene();
    this.applyThemeEnvironment();

    this.camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.2, 140);
    this.camera.position.set(14, 11.5, 14);
    this.cameraTarget = new THREE.Vector3(0, 1.5, 0);

    // Işıklandırma
    this.hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x262930, 0.72);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff1d6, 2.5);
    this.sunLight.position.set(11, 14, 10);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 48;
    const d = 14;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.scene.add(this.sunLight);

    this.fillLight = new THREE.DirectionalLight(0x88b4ff, 0.55);
    this.fillLight.position.set(-12, 7, -10);
    this.scene.add(this.fillLight);

    // PBR aşamasında pencerelerden sızan sıcak iç mimari ışık
    this.interiorLight = new THREE.PointLight(0xffb866, 0, 11, 1.7);
    this.interiorLight.position.set(0.2, 2.2, 0.6);
    this.scene.add(this.interiorLight);

    this.upperInteriorLight = new THREE.PointLight(0xffcb80, 0, 9, 1.8);
    this.upperInteriorLight.position.set(-0.8, 4.6, 0.2);
    this.scene.add(this.upperInteriorLight);
  }

  applyThemeEnvironment() {
    const isDark = this.theme === 'dark';
    const bgHex = isDark ? 0x0b0e13 : 0xebe6dc;
    this.scene.background = new THREE.Color(bgHex);
    this.scene.fog = new THREE.FogExp2(bgHex, isDark ? 0.022 : 0.017);
  }

  setTheme(theme) {
    this.theme = theme;
    this.applyThemeEnvironment();
  }

  setFacadeMaterial(kind) {
    this.facadeMaterial = kind;
    const texSet =
      kind === 'stone' ? this.textures.stone : kind === 'brick' ? this.textures.brick : this.textures.wood;
    const baseHex = kind === 'stone' ? 0xd9d2c5 : kind === 'brick' ? 0xd07a5a : 0xd39c68;

    const mat = this.materials.upperFacade;
    if (mat) {
      mat.userData.pbrMap = texSet.map;
      mat.userData.pbrBump = texSet.bumpMap;
      mat.userData.pbrRough = texSet.roughnessMap;
      mat.userData.pbrColor.setHex(baseHex);
      if (mat.userData.texturesAttached) {
        mat.map = texSet.map;
        mat.bumpMap = texSet.bumpMap;
        mat.roughnessMap = texSet.roughnessMap;
        mat.needsUpdate = true;
      }
    }
  }

  setSeasonMode(mode) {
    this.seasonMode = mode;
  }

  setInteractiveOrbit(enabled) {
    this.interactiveOrbit = enabled;
    if (!enabled) {
      this.orbitYawOffset = 0;
      this.orbitPitchOffset = 0;
    }
  }

  setProgress(progress) {
    this.targetProgress = clamp01(progress);
  }

  initMaterials() {
    this.textures = {
      wood: createWoodPBR(2.4, 2.2),
      stone: createStonePBR(2.5, 1.4),
      brick: createBrickPBR(3.0, 2.0),
      concrete: createConcretePBR(3.0, 1.2),
      roof: createRoofPBR(4.0, 2.0),
      terrain: createTerrainTextures(),
    };

    const makeMorphMat = ({ map, bumpMap, roughnessMap, pbrHex, clayHex = 0xc9ccd2, roughness = 0.78, metalness = 0.05, bumpScale = 0.08 }) => {
      const mat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(clayHex),
        map: null,
        bumpMap: null,
        roughnessMap: null,
        bumpScale: 0,
        roughness: 0.94,
        metalness: 0.02,
      });
      mat.userData = {
        pbrMap: map || null,
        pbrBump: bumpMap || null,
        pbrRough: roughnessMap || null,
        clayColor: new THREE.Color(clayHex),
        pbrColor: new THREE.Color(pbrHex),
        targetRoughness: roughness,
        targetMetalness: metalness,
        targetBumpScale: bumpScale,
        texturesAttached: false,
      };
      this.pbrBlendTargets.push(mat);
      return mat;
    };

    this.materials = {
      concrete: makeMorphMat({
        map: this.textures.concrete.map,
        bumpMap: this.textures.concrete.bumpMap,
        pbrHex: 0xa4a8ad,
        clayHex: 0x8f949e,
        roughness: 0.86,
        metalness: 0.04,
        bumpScale: 0.06,
      }),
      timberFrame: makeMorphMat({
        map: this.textures.wood.map,
        bumpMap: this.textures.wood.bumpMap,
        roughnessMap: this.textures.wood.roughnessMap,
        pbrHex: 0xc98b52,
        clayHex: 0xd4c9b8,
        roughness: 0.68,
        metalness: 0.04,
        bumpScale: 0.05,
      }),
      stoneWall: makeMorphMat({
        map: this.textures.stone.map,
        bumpMap: this.textures.stone.bumpMap,
        roughnessMap: this.textures.stone.roughnessMap,
        pbrHex: 0xd8d1c4,
        clayHex: 0xbcc0c7,
        roughness: 0.88,
        metalness: 0.02,
        bumpScale: 0.12,
      }),
      upperFacade: makeMorphMat({
        map: this.textures.wood.map,
        bumpMap: this.textures.wood.bumpMap,
        roughnessMap: this.textures.wood.roughnessMap,
        pbrHex: 0xd39c68,
        clayHex: 0xd5d8df,
        roughness: 0.66,
        metalness: 0.04,
        bumpScale: 0.09,
      }),
      brickAccent: makeMorphMat({
        map: this.textures.brick.map,
        bumpMap: this.textures.brick.bumpMap,
        roughnessMap: this.textures.brick.roughnessMap,
        pbrHex: 0xd27a5b,
        clayHex: 0xc2c5cc,
        roughness: 0.85,
        metalness: 0.03,
        bumpScale: 0.1,
      }),
      roofMetal: makeMorphMat({
        map: this.textures.roof.map,
        bumpMap: this.textures.roof.bumpMap,
        pbrHex: 0x38414d,
        clayHex: 0x7c838f,
        roughness: 0.36,
        metalness: 0.68,
        bumpScale: 0.06,
      }),
      mullion: new THREE.MeshStandardMaterial({
        color: 0x1d222a,
        roughness: 0.35,
        metalness: 0.78,
      }),
      glass: new THREE.MeshPhysicalMaterial({
        color: 0x8ec5e8,
        roughness: 0.08,
        metalness: 0.1,
        transmission: 0.58,
        transparent: true,
        opacity: 0.62,
        reflectivity: 0.9,
      }),
      warmGlow: new THREE.MeshStandardMaterial({
        color: 0x2b241d,
        emissive: new THREE.Color(0xffb454),
        emissiveIntensity: 0,
        roughness: 0.9,
      }),
      treeFoliage: new THREE.MeshStandardMaterial({
        color: 0x3b4840,
        roughness: 0.88,
        flatShading: true,
      }),
      treeTrunk: new THREE.MeshStandardMaterial({
        color: 0x5c4230,
        roughness: 0.92,
      }),
    };
  }

  /**
   * Doğal eğimli (%7) topografik arazi yüzeyi
   */
  getTerrainHeight(x, z) {
    const padDist = Math.hypot(x * 0.85, z * 0.95);
    const padFlatten = smooth(3.4, 7.2, padDist);
    const slope = (-x * 0.065 - z * 0.08) * padFlatten;
    const undulation = (Math.sin(x * 0.28) * Math.cos(z * 0.25) * 0.45 + Math.sin((x + z) * 0.18) * 0.28) * padFlatten;
    return slope + undulation;
  }

  buildTerrain() {
    const geom = new THREE.PlaneGeometry(34, 34, 72, 72);
    geom.rotateX(-Math.PI / 2);
    const pos = geom.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      pos.setY(i, this.getTerrainHeight(x, z));
    }
    geom.computeVertexNormals();

    this.terrainClayMat = new THREE.MeshStandardMaterial({
      map: this.textures.terrain.clayTex,
      roughness: 0.95,
      metalness: 0.02,
    });

    this.terrainPbrMat = new THREE.MeshStandardMaterial({
      map: this.textures.terrain.pbrTex,
      roughness: 0.9,
      metalness: 0.02,
      transparent: true,
      opacity: 0,
    });

    this.terrainBase = new THREE.Mesh(geom, this.terrainClayMat);
    this.terrainBase.receiveShadow = true;
    this.scene.add(this.terrainBase);

    this.terrainPbrOverlay = new THREE.Mesh(geom, this.terrainPbrMat);
    this.terrainPbrOverlay.position.y = 0.012;
    this.terrainPbrOverlay.receiveShadow = true;
    this.scene.add(this.terrainPbrOverlay);

    // Teknik koordinat ızgarası (Aşama 1-2'de belirgin, PBR'da incelir)
    this.gridHelper = new THREE.GridHelper(32, 32, 0xe8a838, 0x3b4454);
    this.gridHelper.position.y = 0.04;
    this.gridHelper.material.transparent = true;
    this.gridHelper.material.opacity = 0.34;
    this.scene.add(this.gridHelper);
  }

  /**
   * Aşama 1: Windows masaüstünde kare seçer gibi arazi üzerinde genişleyen seçim çerçevesi
   */
  buildSelectionMarquee() {
    this.marqueeGroup = new THREE.Group();
    this.marqueeGroup.position.set(0, 0.09, 0);

    const fillGeom = new THREE.PlaneGeometry(8.8, 7.2);
    fillGeom.rotateX(-Math.PI / 2);
    this.marqueeFillMat = new THREE.MeshBasicMaterial({
      color: 0xe8a838,
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
    });
    this.marqueeFill = new THREE.Mesh(fillGeom, this.marqueeFillMat);
    this.marqueeGroup.add(this.marqueeFill);

    const borderPoints = [
      new THREE.Vector3(-4.4, 0.02, -3.6),
      new THREE.Vector3(4.4, 0.02, -3.6),
      new THREE.Vector3(4.4, 0.02, 3.6),
      new THREE.Vector3(-4.4, 0.02, 3.6),
    ];
    const borderGeom = new THREE.BufferGeometry().setFromPoints(borderPoints);
    this.marqueeLineMat = new THREE.LineBasicMaterial({
      color: 0xf6c453,
      transparent: true,
      opacity: 0.95,
    });
    this.marqueeBorder = new THREE.LineLoop(borderGeom, this.marqueeLineMat);
    this.marqueeGroup.add(this.marqueeBorder);

    // 4 köşe tutamacı
    const handleGeom = new THREE.BoxGeometry(0.24, 0.14, 0.24);
    const handleMat = new THREE.MeshBasicMaterial({ color: 0xf6c453 });
    borderPoints.forEach((pt) => {
      const handle = new THREE.Mesh(handleGeom, handleMat);
      handle.position.set(pt.x, 0.07, pt.z);
      this.marqueeGroup.add(handle);
    });

    this.scene.add(this.marqueeGroup);
  }

  addPart(mesh, explodedOffset, startP, endP, withWireframe = false) {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const targetPos = mesh.position.clone();
    mesh.visible = false;
    this.scene.add(mesh);

    let wire = null;
    if (withWireframe) {
      const edges = new THREE.EdgesGeometry(mesh.geometry);
      const wireMat = new THREE.LineBasicMaterial({
        color: 0xe8a838,
        transparent: true,
        opacity: 0.48,
      });
      wire = new THREE.LineSegments(edges, wireMat);
      mesh.add(wire);
    }

    this.parts.push({
      mesh,
      wire,
      targetPos,
      explodedOffset: new THREE.Vector3(...explodedOffset),
      startP,
      endP,
    });
    return mesh;
  }

  /**
   * Modern Biyoklimatik Mimarlık Evi: Temel -> Ahşap İskelet -> Taş/Ahşap Cepheler & Geniş Saçaklar
   */
  buildArchitecture() {
    const box = (w, h, d, mat, pos) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(...pos);
      return m;
    };

    // --- AŞAMA 2A: Temel & Teras Plinth (0.14 -> 0.28) ---
    this.addPart(box(7.8, 0.56, 6.0, this.materials.concrete, [0, 0.28, 0]), [0, -1.8, 0], 0.13, 0.24, true);
    this.addPart(box(4.6, 0.34, 1.9, this.materials.concrete, [0.9, 0.17, 3.6]), [0, -1.4, 1.8], 0.16, 0.26, true);
    // Giriş basamakları
    this.addPart(box(2.2, 0.14, 0.5, this.materials.concrete, [1.8, 0.07, 4.75]), [0, -0.9, 2.2], 0.18, 0.27);
    this.addPart(box(2.2, 0.26, 0.5, this.materials.concrete, [1.8, 0.13, 4.3]), [0, -0.9, 1.9], 0.19, 0.28);

    // --- AŞAMA 2B: Ahşap & Taşıyıcı Kolon-Kiriş İskeleti (0.20 -> 0.40) ---
    const colPositions = [
      [-3.5, 1.75, -2.6],
      [-1.15, 1.75, -2.6],
      [1.2, 1.75, -2.6],
      [3.5, 1.75, -2.6],
      [-3.5, 1.75, 2.6],
      [-1.15, 1.75, 2.6],
      [1.2, 1.75, 2.6],
      [3.5, 1.75, 2.6],
    ];
    colPositions.forEach((pos, idx) => {
      const spreadX = pos[0] * 0.55;
      const spreadZ = pos[2] * 0.55;
      this.addPart(
        box(0.24, 2.45, 0.24, this.materials.timberFrame, pos),
        [spreadX, 4.2 + idx * 0.22, spreadZ],
        0.2 + idx * 0.012,
        0.31 + idx * 0.01,
        true
      );
    });

    // Zemin kat ana kirişleri
    this.addPart(box(7.4, 0.24, 0.26, this.materials.timberFrame, [0, 3.05, -2.6]), [0, 5.2, -2.2], 0.27, 0.36, true);
    this.addPart(box(7.4, 0.24, 0.26, this.materials.timberFrame, [0, 3.05, 2.6]), [0, 5.4, 2.2], 0.28, 0.37, true);
    this.addPart(box(0.24, 0.24, 5.4, this.materials.timberFrame, [-3.5, 3.05, 0]), [-2.4, 5.2, 0], 0.28, 0.37);
    this.addPart(box(0.24, 0.24, 5.4, this.materials.timberFrame, [3.5, 3.05, 0]), [2.4, 5.2, 0], 0.29, 0.38);

    // 1. Kat döşeme plakası (konsol balkon uzantılı)
    this.addPart(box(8.1, 0.28, 6.4, this.materials.concrete, [-0.15, 3.24, 0.15]), [0, 6.0, 0], 0.3, 0.4, true);

    // Üst kat ahşap taşıyıcı kolonlar ve çatı aşıkları
    const upperCols = [
      [-3.5, 4.5, -2.4],
      [-0.6, 4.5, -2.4],
      [2.1, 4.5, -2.4],
      [-3.5, 4.5, 1.9],
      [-0.6, 4.5, 1.9],
      [2.1, 4.5, 1.9],
    ];
    upperCols.forEach((pos, idx) => {
      this.addPart(
        box(0.2, 2.35, 0.2, this.materials.timberFrame, pos),
        [pos[0] * 0.4, 5.4 + idx * 0.2, pos[2] * 0.4],
        0.32 + idx * 0.01,
        0.41 + idx * 0.009
      );
    });

    // --- AŞAMA 3: Duvarlar, Pencere-Duvar Oranı (WWR), Güneş Kırıcılar & Geniş Saçaklar (0.37 -> 0.57) ---
    // Kuzey ve Batı taş termal kütle duvarları
    this.addPart(box(7.35, 2.45, 0.34, this.materials.stoneWall, [0, 1.78, -2.62]), [0, 2.5, -4.4], 0.37, 0.46, true);
    this.addPart(box(0.34, 2.45, 5.3, this.materials.stoneWall, [-3.52, 1.78, 0]), [-4.5, 2.4, 0], 0.38, 0.47, true);
    // Doğu tuğla/sıcak vurgulu yan duvar
    this.addPart(box(0.34, 2.45, 3.2, this.materials.brickAccent, [3.52, 1.78, -1.0]), [4.6, 2.4, -1.0], 0.39, 0.48, true);
    // Zemin kat iç sıcak aydınlatma çekirdeği (cam arkasından parlar)
    this.addPart(box(6.4, 2.15, 4.4, this.materials.warmGlow, [-0.1, 1.7, -0.15]), [0, 1.2, 0], 0.4, 0.48);

    // Güney cephe boydan boya biyoklimatik cam açıklık ve doğramalar
    this.addPart(box(4.65, 2.32, 0.08, this.materials.glass, [1.1, 1.74, 2.48]), [0, 1.8, 3.6], 0.41, 0.5);
    this.addPart(box(2.1, 2.32, 0.08, this.materials.glass, [-2.3, 1.74, 2.48]), [-2.0, 1.8, 3.6], 0.42, 0.5);
    // Doğu köşe penceresi
    this.addPart(box(0.08, 2.32, 1.9, this.materials.glass, [3.5, 1.74, 1.5]), [3.2, 1.8, 1.6], 0.42, 0.5);

    // Zemin kat dikey cam doğramaları
    [-3.3, -1.25, 0.0, 1.25, 2.5, 3.42].forEach((x, idx) => {
      this.addPart(
        box(0.08, 2.4, 0.14, this.materials.mullion, [x, 1.76, 2.52]),
        [0, 2.2, 3.2 + idx * 0.1],
        0.42,
        0.5
      );
    });

    // Üst kat konsol hacim — kullanıcı tarafından değiştirilebilen ana PBR cephe (Ahşap / Taş / Tuğla)
    this.addPart(box(6.0, 2.32, 0.3, this.materials.upperFacade, [-0.7, 4.54, -2.42]), [0, 4.4, -4.0], 0.43, 0.52, true);
    this.addPart(box(0.3, 2.32, 4.5, this.materials.upperFacade, [-3.55, 4.54, -0.2]), [-4.4, 4.2, 0], 0.44, 0.53, true);
    this.addPart(box(0.3, 2.32, 4.5, this.materials.upperFacade, [2.15, 4.54, -0.2]), [4.2, 4.2, 0], 0.44, 0.53, true);
    // Üst kat ön kısmi cephe + panoramik güney camı
    this.addPart(box(2.1, 2.32, 0.28, this.materials.upperFacade, [-2.55, 4.54, 1.92]), [-2.2, 4.2, 3.4], 0.45, 0.54, true);
    this.addPart(box(3.55, 2.15, 0.08, this.materials.glass, [0.3, 4.5, 1.86]), [0.4, 4.4, 3.6], 0.46, 0.54);
    this.addPart(box(5.2, 2.0, 3.7, this.materials.warmGlow, [-0.7, 4.45, -0.25]), [0, 3.8, 0], 0.46, 0.54);

    // Ahşap güneş kırıcı dikey çıtalar (batı güneşini kırmak için)
    for (let i = 0; i < 6; i++) {
      this.addPart(
        box(0.08, 2.24, 0.22, this.materials.timberFrame, [-3.05 + i * 0.26, 4.52, 2.16]),
        [-1.8, 4.8, 3.4],
        0.47,
        0.55
      );
    }

    // Üst kat cam balkon korkuluğu (sağ tarafta yeşil teras)
    this.addPart(box(1.75, 0.92, 0.06, this.materials.glass, [2.95, 3.84, 3.2]), [2.8, 3.6, 3.2], 0.48, 0.55);
    this.addPart(box(0.06, 0.92, 5.6, this.materials.glass, [3.8, 3.84, 0.45]), [4.2, 3.6, 0], 0.48, 0.55);

    // GENİŞ BİYOKLİMATİK SAÇAKLI ÇATI (yaz güneşini kesen, kış güneşini alan 1.45m çıkma!)
    const mainRoof = box(7.8, 0.26, 7.1, this.materials.roofMetal, [-0.55, 5.95, 0.05]);
    mainRoof.rotation.x = 0.11; // Güneye yükselen tek eğimli modern biyoklimatik çatı
    this.addPart(mainRoof, [0, 7.2, 0], 0.48, 0.58, true);

    // Alt saçak ahşap tavan kaplaması (sofit)
    const soffit = box(7.55, 0.09, 6.85, this.materials.timberFrame, [-0.55, 5.78, 0.05]);
    soffit.rotation.x = 0.11;
    this.addPart(soffit, [0, 6.4, 0], 0.49, 0.58);

    // Sağ zemin kat saçak sundurması (güneş kırıcı geniş konsol)
    this.addPart(box(2.4, 0.16, 6.9, this.materials.roofMetal, [3.15, 3.4, 0.45]), [3.8, 5.6, 0], 0.5, 0.58, true);

    // Şömine / pasif havalandırma baca kulesi (doğal baca etkisi — stack ventilation)
    this.addPart(box(0.85, 6.7, 0.85, this.materials.brickAccent, [-2.2, 3.65, -1.9]), [-2.0, 6.2, -3.0], 0.47, 0.57, true);
  }

  /**
   * Çevresel bağlam: Kuzey/Batı orman ağaçları (rüzgar kırıcı) ve uzak çevre yapılar
   */
  buildTreesAndContext() {
    this.treeGroup = new THREE.Group();
    const treeCoords = [
      [-9.5, -7.2, 1.3],
      [-7.4, -8.5, 1.1],
      [-10.8, -3.5, 1.2],
      [-8.6, -5.2, 0.95],
      [-5.2, -9.2, 1.25],
      [-2.0, -9.8, 1.0],
      [2.6, -9.4, 1.15],
      [6.8, -8.2, 1.3],
      [9.4, -6.0, 1.05],
      [10.2, -2.5, 0.9],
      [-10.4, 2.2, 1.0],
      [-8.8, 5.8, 0.85],
    ];

    treeCoords.forEach(([x, z, scale]) => {
      const tree = new THREE.Group();
      const y = this.getTerrainHeight(x, z);
      tree.position.set(x, y, z);
      tree.scale.setScalar(scale);

      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.18, 1.1, 6), this.materials.treeTrunk);
      trunk.position.y = 0.55;
      trunk.castShadow = true;
      tree.add(trunk);

      const cone1 = new THREE.Mesh(new THREE.ConeGeometry(0.95, 2.1, 7), this.materials.treeFoliage);
      cone1.position.y = 1.9;
      cone1.castShadow = true;
      tree.add(cone1);

      const cone2 = new THREE.Mesh(new THREE.ConeGeometry(0.7, 1.65, 7), this.materials.treeFoliage);
      cone2.position.y = 3.0;
      cone2.castShadow = true;
      tree.add(cone2);

      this.treeGroup.add(tree);
    });
    this.scene.add(this.treeGroup);

    // Çevredeki komşu yapıların sade mimari kütleleri (gölge & bağlam analizi)
    this.contextGroup = new THREE.Group();
    const neighborSpecs = [
      { pos: [11.5, 1.1, 5.2], size: [3.2, 2.2, 2.6] },
      { pos: [-11.5, 1.4, 8.0], size: [3.6, 2.8, 3.0] },
    ];
    const ghostMat = new THREE.MeshStandardMaterial({
      color: 0x64748b,
      transparent: true,
      opacity: 0.24,
      roughness: 0.9,
    });
    neighborSpecs.forEach(({ pos, size }) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(...size), ghostMat);
      m.position.set(pos[0], this.getTerrainHeight(pos[0], pos[2]) + size[1] * 0.5, pos[2]);
      const edges = new THREE.LineSegments(
        new THREE.EdgesGeometry(m.geometry),
        new THREE.LineBasicMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.35 })
      );
      m.add(edges);
      this.contextGroup.add(m);
    });
    this.scene.add(this.contextGroup);
  }

  /**
   * Aşama 5: Güneş Küresi, Güneş Yörüngesi Yay Çizgisi ve Saçak Işın Demeti
   */
  buildSolarSystem() {
    this.solarGroup = new THREE.Group();

    // Güneş küresi
    const sunGeom = new THREE.SphereGeometry(0.72, 28, 28);
    this.sunMeshMat = new THREE.MeshBasicMaterial({ color: 0xffd166 });
    this.sunMesh = new THREE.Mesh(sunGeom, this.sunMeshMat);

    // Güneş halesi
    const haloGeom = new THREE.SphereGeometry(1.18, 24, 24);
    this.sunHaloMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.26,
    });
    this.sunHalo = new THREE.Mesh(haloGeom, this.sunHaloMat);
    this.sunMesh.add(this.sunHalo);
    this.solarGroup.add(this.sunMesh);

    // Güneş yörünge yayı (Doğu -> Güney -> Batı)
    const arcPts = [];
    for (let i = 0; i <= 48; i++) {
      const a = (i / 48) * Math.PI; // 0 (Doğu) -> PI (Batı)
      const r = 13.5;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * 10.2 + 1.6;
      const z = Math.sin(a) * 7.8 + 1.5;
      arcPts.push(new THREE.Vector3(x, y, z));
    }
    const arcGeom = new THREE.BufferGeometry().setFromPoints(arcPts);
    this.solarArcMat = new THREE.LineDashedMaterial({
      color: 0xfbbf24,
      dashSize: 0.45,
      gapSize: 0.32,
      transparent: true,
      opacity: 0,
    });
    this.solarArc = new THREE.Line(arcGeom, this.solarArcMat);
    this.solarArc.computeLineDistances();
    this.solarGroup.add(this.solarArc);

    // Güneşten güney saçak/cepheye uzanan 3 ışın çizgisi
    this.solarRayLines = [];
    const rayTargets = [
      new THREE.Vector3(-1.4, 3.2, 2.5),
      new THREE.Vector3(0.4, 3.4, 2.5),
      new THREE.Vector3(2.2, 2.6, 2.5),
    ];
    rayTargets.forEach((target) => {
      const g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 10, 8), target]);
      const mat = new THREE.LineBasicMaterial({
        color: 0xfde047,
        transparent: true,
        opacity: 0,
      });
      const line = new THREE.Line(g, mat);
      line.userData.target = target;
      this.solarGroup.add(line);
      this.solarRayLines.push(line);
    });

    this.scene.add(this.solarGroup);
  }

  /**
   * Aşama 6: Hakim Rüzgar Akış Şeritleri (Pasif Havalandırma)
   */
  buildWindStreams() {
    this.windGroup = new THREE.Group();
    const paths = [
      [
        new THREE.Vector3(-11, 2.4, -7),
        new THREE.Vector3(-5, 3.0, -3.5),
        new THREE.Vector3(0, 2.8, 0.2),
        new THREE.Vector3(6, 3.4, 3.8),
        new THREE.Vector3(11.5, 3.9, 6.8),
      ],
      [
        new THREE.Vector3(-9.5, 5.2, -8),
        new THREE.Vector3(-3.5, 6.8, -2.5),
        new THREE.Vector3(1.5, 6.6, 1.2),
        new THREE.Vector3(7.5, 5.6, 5.2),
        new THREE.Vector3(12, 5.0, 8.0),
      ],
      [
        new THREE.Vector3(-10.5, 1.8, -2.5),
        new THREE.Vector3(-4.5, 2.1, 0.5),
        new THREE.Vector3(1.2, 2.0, 3.2),
        new THREE.Vector3(7.2, 2.4, 6.0),
        new THREE.Vector3(11.8, 2.8, 8.6),
      ],
    ];

    this.windCurves = paths.map((pts) => new THREE.CatmullRomCurve3(pts));
    this.windTubeMats = [];

    this.windCurves.forEach((curve) => {
      const tubeGeom = new THREE.TubeGeometry(curve, 64, 0.045, 6, false);
      const mat = new THREE.MeshBasicMaterial({
        color: 0x60a5fa,
        transparent: true,
        opacity: 0,
      });
      const tube = new THREE.Mesh(tubeGeom, mat);
      this.windGroup.add(tube);
      this.windTubeMats.push(mat);

      // Akış yönünü gösteren parlak rüzgar parçacıkları
      for (let k = 0; k < 4; k++) {
        const dotMat = new THREE.MeshBasicMaterial({
          color: 0xbae6fd,
          transparent: true,
          opacity: 0,
        });
        const dot = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 10), dotMat);
        this.windGroup.add(dot);
        this.windParticles.push({ mesh: dot, mat: dotMat, curve, offset: k / 4 });
      }
    });

    this.scene.add(this.windGroup);
  }

  bindPointerEvents() {
    this.onPointerDown = (e) => {
      if (!this.interactiveOrbit) return;
      this.isDragging = true;
      this.lastPointer = { x: e.clientX, y: e.clientY };
    };
    this.onPointerMove = (e) => {
      if (!this.interactiveOrbit || !this.isDragging) return;
      const dx = e.clientX - this.lastPointer.x;
      const dy = e.clientY - this.lastPointer.y;
      this.lastPointer = { x: e.clientX, y: e.clientY };
      this.orbitYawOffset -= dx * 0.008;
      this.orbitPitchOffset = Math.max(-0.4, Math.min(0.45, this.orbitPitchOffset + dy * 0.005));
    };
    this.onPointerUp = () => {
      this.isDragging = false;
    };

    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
  }

  resize() {
    if (this.disposed) return;
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const width = Math.max(1, parent.clientWidth);
    const height = Math.max(1, parent.clientHeight);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  updateScene(p, elapsed) {
    // 1. Aşama: Arazi Seçim Karesi (0.00 -> 0.22)
    const marqueeGrow = easeOutExpo(smooth(0.01, 0.14, p));
    const marqueeFade = 1 - smooth(0.22, 0.34, p);
    this.marqueeGroup.visible = marqueeFade > 0.01;
    const sx = Math.max(0.02, marqueeGrow);
    this.marqueeGroup.scale.set(sx, 1, sx);
    this.marqueeFillMat.opacity = 0.18 * marqueeFade;
    this.marqueeLineMat.opacity = 0.95 * marqueeFade;

    // 2. & 3. Aşama: Anime.js tarzı parça parça birleşen mimari yapı
    const wireFade = 1 - smooth(0.54, 0.68, p);
    for (let i = 0; i < this.parts.length; i++) {
      const part = this.parts[i];
      const rawT = clamp01((p - part.startP) / (part.endP - part.startP));
      if (rawT <= 0.001) {
        part.mesh.visible = false;
        continue;
      }
      part.mesh.visible = true;
      const eased = easeOutExpo(rawT);
      part.mesh.position.copy(part.targetPos).addScaledVector(part.explodedOffset, 1 - eased);
      const sc = 0.25 + 0.75 * eased;
      part.mesh.scale.setScalar(sc);
      if (part.wire) {
        part.wire.visible = wireFade > 0.02;
        part.wire.material.opacity = 0.45 * wireFade;
      }
    }

    // 4. Aşama: Prosedürel PBR Materyal Giydirme & Renklendirme (0.54 -> 0.74)
    const pbrMix = smooth(0.54, 0.72, p);
    this.terrainPbrMat.opacity = pbrMix;
    this.gridHelper.material.opacity = 0.32 * (1 - pbrMix * 0.78);

    // Ağaç yaprakları maket grisinden canlı çam yeşiline dönüşür
    this.materials.treeFoliage.color
      .setHex(0x47505c)
      .lerp(new THREE.Color(0x2f6845), pbrMix);

    for (let i = 0; i < this.pbrBlendTargets.length; i++) {
      const mat = this.pbrBlendTargets[i];
      const ud = mat.userData;
      if (pbrMix > 0.06 && !ud.texturesAttached) {
        mat.map = ud.pbrMap;
        mat.bumpMap = ud.pbrBump;
        mat.roughnessMap = ud.pbrRough;
        ud.texturesAttached = true;
        mat.needsUpdate = true;
      } else if (pbrMix <= 0.04 && ud.texturesAttached) {
        mat.map = null;
        mat.bumpMap = null;
        mat.roughnessMap = null;
        ud.texturesAttached = false;
        mat.needsUpdate = true;
      }
      mat.color.copy(ud.clayColor).lerp(ud.pbrColor, pbrMix);
      mat.roughness = THREE.MathUtils.lerp(0.94, ud.targetRoughness, pbrMix);
      mat.metalness = THREE.MathUtils.lerp(0.02, ud.targetMetalness, pbrMix);
      mat.bumpScale = ud.targetBumpScale * pbrMix;
    }

    // Sıcak iç mekân aydınlatması PBR aşamasıyla birlikte açılır
    const glowFactor = smooth(0.62, 0.76, p);
    this.materials.warmGlow.emissiveIntensity = glowFactor * 1.15;
    this.interiorLight.intensity = glowFactor * 12;
    this.upperInteriorLight.intensity = glowFactor * 9;

    // 5. Aşama: Güneş Yörüngesi, Yaz/Kış Açıları & Dinamik Gölgeler (0.72 -> 1.00)
    const solarVis = smooth(0.71, 0.79, p);
    this.solarArcMat.opacity = solarVis * 0.68;
    this.sunMesh.visible = solarVis > 0.02;

    let orbitAngle;
    let elevationScale = 1.0;
    if (this.seasonMode === 'summer') {
      orbitAngle = Math.PI * 0.48 + Math.sin(elapsed * 0.45) * 0.22;
      elevationScale = 1.32; // Yazın yüksek dik güneş (71°) — saçak içeri girmesini engeller
    } else if (this.seasonMode === 'winter') {
      orbitAngle = Math.PI * 0.52 + Math.sin(elapsed * 0.45) * 0.22;
      elevationScale = 0.48; // Kışın alçak güneş (26°) — saçak altından camdan içeri girer
    } else {
      const stageAngle = smooth(0.72, 0.96, p) * Math.PI * 0.85 + 0.14;
      orbitAngle = p > 0.72 ? stageAngle + Math.sin(elapsed * 0.5) * 0.14 : Math.PI * 0.28;
      elevationScale = 1.0;
    }

    const r = 13.5;
    const sunX = Math.cos(orbitAngle) * r;
    const sunY = (Math.sin(orbitAngle) * 9.5 + 1.8) * elevationScale;
    const sunZ = Math.sin(orbitAngle) * 7.8 + 1.8;

    if (solarVis > 0.02) {
      this.sunMesh.position.set(sunX, sunY, sunZ);
      this.sunLight.position.set(sunX, sunY, sunZ);
      // Güneş alçaldıkça sıcak altın ton, yükseldikçe temiz gün ışığı
      const warmth = 1 - clamp01((sunY - 3) / 10);
      this.sunLight.color.setRGB(1.0, 0.94 - warmth * 0.16, 0.84 - warmth * 0.3);
      this.sunLight.intensity = 2.2 + solarVis * 1.1;
    } else {
      this.sunLight.position.set(11, 14, 10);
      this.sunLight.color.setHex(0xfff1d6);
      this.sunLight.intensity = 2.4;
    }

    // Güneş ışın çizgilerini güncelle
    for (let i = 0; i < this.solarRayLines.length; i++) {
      const line = this.solarRayLines[i];
      line.material.opacity = solarVis * 0.5;
      const attr = line.geometry.attributes.position;
      attr.setXYZ(0, sunX, sunY, sunZ);
      const t = line.userData.target;
      // Yazın yüksek açı saçak kenarına çarpar, kışın içeri ulaşır
      const hitZ = this.seasonMode === 'summer' ? t.z + 1.1 : t.z - 0.5;
      const hitY = this.seasonMode === 'summer' ? t.y + 2.2 : t.y - 0.7;
      attr.setXYZ(1, t.x, hitY, hitZ);
      attr.needsUpdate = true;
    }

    // 6. Aşama: Hakim Rüzgar Akış Şeritleri (0.85 -> 1.00)
    const windVis = smooth(0.84, 0.93, p);
    for (let i = 0; i < this.windTubeMats.length; i++) {
      this.windTubeMats[i].opacity = windVis * 0.34;
    }
    for (let i = 0; i < this.windParticles.length; i++) {
      const wp = this.windParticles[i];
      wp.mat.opacity = windVis * 0.92;
      const u = (elapsed * 0.22 + wp.offset) % 1;
      const pt = wp.curve.getPointAt(u);
      wp.mesh.position.copy(pt);
    }

    // Kamera koreografisi: Aşamaya göre sinematik açılar + isteğe bağlı serbest döndürme
    const baseYaw = 0.68 + p * 2.15 + (p > 0.88 ? Math.sin(elapsed * 0.32) * 0.22 : 0) + this.orbitYawOffset;
    const basePitch = THREE.MathUtils.lerp(0.58, 0.36, smooth(0.0, 0.7, p)) + this.orbitPitchOffset;
    const radius = THREE.MathUtils.lerp(18.5, 14.2, smooth(0.05, 0.45, p)) + smooth(0.74, 0.95, p) * 2.4;

    const camX = Math.cos(baseYaw) * Math.cos(basePitch) * radius;
    const camY = Math.max(2.2, Math.sin(basePitch) * radius + 1.4);
    const camZ = Math.sin(baseYaw) * Math.cos(basePitch) * radius;

    this.camera.position.set(camX, camY, camZ);
    const lookY = THREE.MathUtils.lerp(0.6, 2.35, smooth(0.15, 0.55, p));
    this.cameraTarget.set(0, lookY, 0);
    this.camera.lookAt(this.cameraTarget);
  }

  animate = () => {
    if (this.disposed) return;
    this.rafId = window.requestAnimationFrame(this.animate);
    const dt = Math.min(0.05, this.clock.getDelta());
    const elapsed = this.clock.elapsedTime;

    // Pürüzsüz sönümlü scroll takibi (Anime.js hissi)
    this.currentProgress += (this.targetProgress - this.currentProgress) * Math.min(1, dt * 8.5);
    this.updateScene(this.currentProgress, elapsed);
    this.renderer.render(this.scene, this.camera);
  };

  dispose() {
    this.disposed = true;
    if (this.rafId) window.cancelAnimationFrame(this.rafId);
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    this.renderer.dispose();
  }
}
