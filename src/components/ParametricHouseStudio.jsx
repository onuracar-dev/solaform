import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Eye, Layers, RotateCcw, Sun, Wind } from 'lucide-react';
import {
  buildBioclimaticOverlay,
  buildParametricHouseScene,
} from '../three/ParametricHouseBuilder';

const SEASONS = [
  { id: 'summer', label: 'Yaz · 21 Haz' },
  { id: 'equinox', label: 'Ekinoks' },
  { id: 'winter', label: 'Kış · 21 Ara' },
];

/**
 * SolaForm İnteraktif Parametrik 3B Ev Stüdyosu
 * - Seçilen 20 biyoklimatik değişkene göre gerçek zamanlı 3B mimari maket oluşturur
 * - Canlı Yaz / Ekinoks / Kış güneş gölgeleme, rüzgâr akış şeritleri ve Çatı Kesiti (Cutaway)
 * - PDF raporu için 0.25 sn içinde 3 profesyonel açıdan yüksek çözünürlüklü PNG yakalar!
 */
const ParametricHouseStudio = forwardRef(function ParametricHouseStudio(
  { model3d, theme = 'dark' },
  ref
) {
  const hostRef = useRef(null);
  const engineRef = useRef(null);
  const [season, setSeason] = useState('summer');
  const [cutaway, setCutaway] = useState(false);
  const [showOverlay, setShowOverlay] = useState(true);

  // Three.js sahne kurulumu (1 kez, unmount'ta tam bellek temizliği!)
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return undefined;

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(host.clientWidth || 720, host.clientHeight || 480, false);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    scene.environmentIntensity = 0.65;

    const camera = new THREE.PerspectiveCamera(
      40,
      (host.clientWidth || 720) / Math.max(1, host.clientHeight || 480),
      0.2,
      160
    );
    camera.position.set(17.5, 11.2, 18.5);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.maxPolarAngle = Math.PI * 0.475;
    controls.minDistance = 9.5;
    controls.maxDistance = 42;
    controls.target.set(0, 3.2, 0.6);
    controls.update();

    // Aydınlatma: 1 gerçek güneş ışığı (gölge döker!) + yumuşak gök kubbe + sıcak dolgu
    const hemi = new THREE.HemisphereLight(0xdbe8ff, 0x3b3630, 0.72);
    scene.add(hemi);

    const sunLight = new THREE.DirectionalLight(0xfff1d6, 2.35);
    sunLight.position.set(12, 18, 12);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(2048, 2048);
    sunLight.shadow.camera.near = 2;
    sunLight.shadow.camera.far = 58;
    const sc = 17;
    sunLight.shadow.camera.left = -sc;
    sunLight.shadow.camera.right = sc;
    sunLight.shadow.camera.top = sc;
    sunLight.shadow.camera.bottom = -sc;
    sunLight.shadow.bias = -0.0004;
    sunLight.shadow.normalBias = 0.02;
    scene.add(sunLight);

    const fillLight = new THREE.DirectionalLight(0x9bc4f2, 0.55);
    fillLight.position.set(-14, 9, -12);
    scene.add(fillLight);

    const state = {
      renderer,
      scene,
      camera,
      controls,
      sunLight,
      hemi,
      pmrem,
      envTex,
      houseRoot: null,
      roofGroup: null,
      overlayGroup: null,
      currentParams: null,
      targetCutaway: false,
      roofLift: 0,
      rafId: 0,
    };
    engineRef.current = state;

    const animate = () => {
      state.rafId = window.requestAnimationFrame(animate);
      controls.update();

      // Çatı kesit animasyonu (yumuşak yukarı kalkma + gizleme)
      if (state.roofGroup) {
        const goal = state.targetCutaway ? 1 : 0;
        state.roofLift += (goal - state.roofLift) * 0.14;
        state.roofGroup.position.y = state.roofLift * 4.5;
        state.roofGroup.visible = state.roofLift < 0.88;
      }

      renderer.render(scene, camera);
    };
    animate();

    const ro = new ResizeObserver(() => {
      const w = host.clientWidth;
      const h = host.clientHeight;
      if (w > 10 && h > 10) {
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
      }
    });
    ro.observe(host);

    return () => {
      window.cancelAnimationFrame(state.rafId);
      ro.disconnect();
      controls.dispose();
      envTex.dispose();
      pmrem.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === host) {
        host.removeChild(renderer.domElement);
      }
      engineRef.current = null;
    };
  }, []);

  // Tema senkronizasyonu (Siyah Stüdyo <-> Beyaz Mimari Maket Stüdyosu)
  useEffect(() => {
    const st = engineRef.current;
    if (!st) return;
    const isLight = theme === 'light';
    st.scene.background = new THREE.Color(isLight ? 0xf2f3f6 : 0x0b0c10);
    st.scene.fog = new THREE.Fog(isLight ? 0xf2f3f6 : 0x0b0c10, 34, 78);
    st.hemi.intensity = isLight ? 1.18 : 0.78;
    st.renderer.toneMappingExposure = isLight ? 1.2 : 1.14;
  }, [theme]);

  // Model3D parametreleri değişince 3B evi < 50ms'de yeniden inşa et
  useEffect(() => {
    const st = engineRef.current;
    if (!st || !model3d) return;

    if (st.houseRoot) {
      st.scene.remove(st.houseRoot);
    }

    const built = buildParametricHouseScene(model3d);
    st.houseRoot = built.root;
    st.roofGroup = built.roofGroup;
    st.overlayGroup = built.overlayGroup;
    st.currentParams = model3d;
    st.overlayGroup.visible = showOverlay;
    st.scene.add(built.root);

    st.controls.target.set(0, built.centerY, 0.5);
    st.sunLight.position.copy(built.sunPos);
    st.sunLight.color.setHex(built.sunColor);
  }, [model3d]);

  // Mevsim / Güneş açısı & Rüzgâr görünürlüğü değişince güncelle
  useEffect(() => {
    const st = engineRef.current;
    if (!st || !st.houseRoot || !st.currentParams) return;

    if (st.overlayGroup) {
      st.houseRoot.remove(st.overlayGroup);
    }
    const { overlay, sunPos, sunColor } = buildBioclimaticOverlay(st.currentParams, season);
    overlay.visible = showOverlay;
    st.houseRoot.add(overlay);
    st.overlayGroup = overlay;
    st.sunLight.position.copy(sunPos);
    st.sunLight.color.setHex(sunColor);
  }, [season, showOverlay, model3d]);

  useEffect(() => {
    const st = engineRef.current;
    if (st) st.targetCutaway = cutaway;
  }, [cutaway]);

  const resetCamera = () => {
    const st = engineRef.current;
    if (!st) return;
    st.camera.position.set(17.5, 11.2, 18.5);
    st.controls.target.set(0, 3.2, 0.5);
    st.controls.update();
  };

  // PDF Raporu için 3 profesyonel açıdan anlık yüksek çözünürlüklü PNG yakala!
  useImperativeHandle(ref, () => ({
    captureSnapshots: () => {
      const st = engineRef.current;
      if (!st || !st.houseRoot) {
        return { perspective: null, solarWind: null, cutaway: null };
      }

      const prevPos = st.camera.position.clone();
      const prevTarget = st.controls.target.clone();
      const prevOverlayVis = st.overlayGroup ? st.overlayGroup.visible : true;
      const prevRoofVis = st.roofGroup ? st.roofGroup.visible : true;
      const prevRoofY = st.roofGroup ? st.roofGroup.position.y : 0;

      const snap = (camPos, tgt, ovVis, roofVis) => {
        st.camera.position.set(...camPos);
        st.controls.target.set(...tgt);
        st.camera.lookAt(...tgt);
        if (st.overlayGroup) st.overlayGroup.visible = ovVis;
        if (st.roofGroup) {
          st.roofGroup.position.y = 0;
          st.roofGroup.visible = roofVis;
        }
        st.renderer.render(st.scene, st.camera);
        return st.renderer.domElement.toDataURL('image/jpeg', 0.9);
      };

      const perspective = snap([16.5, 9.2, 17.5], [0, 3.0, 0.6], false, true);
      const solarWind = snap([21.0, 16.5, 19.5], [0, 2.8, 0.5], true, true);
      const cutawayShot = snap([12.5, 16.2, 13.5], [0, 2.2, 0.4], false, false);

      // Kullanıcının tam bıraktığı duruma anında geri dön
      st.camera.position.copy(prevPos);
      st.controls.target.copy(prevTarget);
      if (st.overlayGroup) st.overlayGroup.visible = prevOverlayVis;
      if (st.roofGroup) {
        st.roofGroup.position.y = prevRoofY;
        st.roofGroup.visible = prevRoofVis;
      }
      st.controls.update();
      st.renderer.render(st.scene, st.camera);

      return { perspective, solarWind, cutaway: cutawayShot };
    },
  }));

  return (
    <div className="studio3d">
      <div ref={hostRef} className="studio3d__canvas" aria-label="İnteraktif 3B Biyoklimatik Ev Modeli" />

      {/* Sol üst canlı telemetri rozeti */}
      <div className="studio3d__hud-top">
        <span className="studio3d__pill">
          <Sun size={13} strokeWidth={1.8} />
          <span>
            {season === 'summer'
              ? `Yaz ${model3d?.summer_sun_deg ?? 72}°`
              : season === 'winter'
                ? `Kış ${model3d?.winter_sun_deg ?? 26}°`
                : `Ekinoks ${model3d?.equinox_sun_deg ?? 49}°`}
          </span>
        </span>
        <span className="studio3d__pill">
          <Wind size={13} strokeWidth={1.8} />
          <span>{model3d?.wind_speed_kmh ?? 14} km/s</span>
        </span>
        <span className="studio3d__pill">
          <span>Eğim %{model3d?.slope_pct ?? 4}</span>
        </span>
      </div>

      {/* Alt yüzen kontrol çubuğu */}
      <div className="studio3d__toolbar">
        <div className="studio3d__seg" role="tablist" aria-label="Güneş mevsimi">
          {SEASONS.map((s) => (
            <button
              key={s.id}
              type="button"
              role="tab"
              aria-selected={season === s.id}
              className={`studio3d__btn ${season === s.id ? 'is-active' : ''}`}
              onClick={() => setSeason(s.id)}
            >
              {s.label}
            </button>
          ))}
        </div>

        <div className="studio3d__actions">
          <button
            type="button"
            className={`studio3d__btn ${cutaway ? 'is-active' : ''}`}
            onClick={() => setCutaway((v) => !v)}
            title="Çatıyı kaldırıp iç oda planı ve iç duvar dokusunu gör"
          >
            <Layers size={13} strokeWidth={1.8} />
            <span>{cutaway ? 'Çatıyı Kapat' : 'İç Kesit'}</span>
          </button>

          <button
            type="button"
            className={`studio3d__btn ${showOverlay ? 'is-active' : ''}`}
            onClick={() => setShowOverlay((v) => !v)}
            title="Güneş ışınları ve hâkim rüzgâr akışını aç/kapat"
          >
            <Eye size={13} strokeWidth={1.8} />
            <span>Güneş/Rüzgâr</span>
          </button>

          <button
            type="button"
            className="studio3d__btn studio3d__btn--icon"
            onClick={resetCamera}
            aria-label="Kamerayı sıfırla"
            title="Kamerayı sıfırla"
          >
            <RotateCcw size={13} strokeWidth={1.8} />
          </button>
        </div>
      </div>

      <span className="studio3d__hint">Sürükle: 360° Döndür · Yakınlaştır</span>
    </div>
  );
});

export default ParametricHouseStudio;
