import { useEffect, useRef } from 'react';
import { Map as MapLibreMap, setWorkerUrl } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { TURKEY_BORDER_GEOJSON, TURKEY_CENTER, VILLA_COORDS } from '../data/turkeyGeo';
import './TurkeyEarthLayer.css';

// Vite dev & production build için sıfır konsol hatalı yerel MapLibre worker
setWorkerUrl('/maplibre-gl-worker.mjs');

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const smoothstep = (e0, e1, x) => {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};

/**
 * Evden gökyüzüne çıkıldığında kesintisiz olarak Bolu orman yamacından
 * tüm Türkiye görünümüne uzaklaşan filigransız koyu sinematik uydu haritası.
 */
export default function TurkeyEarthLayer({ progressRef, paused = false }) {
  const containerRef = useRef(null);
  const wrapRef = useRef(null);
  const pinRef = useRef(null);
  const coordRef = useRef(null);
  const mapRef = useRef(null);
  const pausedRef = useRef(paused);

  useEffect(() => {
    pausedRef.current = paused;
    if (!paused && mapRef.current) {
      window.requestAnimationFrame(() => mapRef.current?.resize());
    }
  }, [paused]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return undefined;

    const map = new MapLibreMap({
      container: el,
      interactive: false,
      attributionControl: false,
      center: [VILLA_COORDS.lng, VILLA_COORDS.lat],
      zoom: 16.4,
      pitch: 32,
      bearing: -12,
      fadeDuration: 0,
      style: {
        version: 8,
        sources: {
          satellite: {
            type: 'raster',
            tiles: [
              'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
            ],
            tileSize: 256,
            maxzoom: 18,
          },
          turkeyBorder: {
            type: 'geojson',
            data: TURKEY_BORDER_GEOJSON,
          },
        },
        layers: [
          {
            id: 'bg-void',
            type: 'background',
            paint: { 'background-color': '#020305' },
          },
          {
            id: 'esri-satellite',
            type: 'raster',
            source: 'satellite',
            paint: {
              'raster-brightness-max': 0.52,
              'raster-brightness-min': 0.0,
              'raster-contrast': 0.30,
              'raster-saturation': -0.46,
              'raster-fade-duration': 0,
            },
          },
          {
            id: 'turkey-fill',
            type: 'fill',
            source: 'turkeyBorder',
            paint: {
              'fill-color': '#f5f5f7',
              'fill-opacity': 0.0,
            },
          },
          {
            id: 'turkey-glow',
            type: 'line',
            source: 'turkeyBorder',
            paint: {
              'line-color': '#e6b873',
              'line-width': 5.0,
              'line-blur': 5,
              'line-opacity': 0.0,
            },
          },
          {
            id: 'turkey-outline',
            type: 'line',
            source: 'turkeyBorder',
            paint: {
              'line-color': '#f5f5f7',
              'line-width': 1.4,
              'line-opacity': 0.0,
            },
          },
        ],
      },
    });

    mapRef.current = map;

    let rafId = 0;
    let lastP = -1;

    const syncMap = () => {
      rafId = window.requestAnimationFrame(syncMap);
      if (pausedRef.current) return;
      const p = progressRef.current;
      if (Math.abs(p - lastP) < 0.00008) return;
      lastP = p;

      // Harita p = 0.875 -> 0.928 arasında drone çatıdan kuşbakışı yükselirken kadife gibi alttan belirir!
      const mapOpacity = smoothstep(0.875, 0.928, p);
      if (wrapRef.current) {
        wrapRef.current.style.opacity = mapOpacity.toFixed(4);
      }

      if (mapOpacity <= 0.002) return;

      // Bolu orman parselinden (zoom 17.3 — evin kuşbakışı ölçeğiyle birebir!) tüm Türkiye silüetine pürüzsüz üstel zoom-out
      const zoomT = smoothstep(0.885, 0.985, p);
      const easedZoomT = 1 - Math.pow(1 - zoomT, 2.45);

      const minZoom = window.innerWidth < 768 ? 3.85 : 5.25;
      const zoom = 17.3 + (minZoom - 17.3) * easedZoomT;

      const centerT = smoothstep(0.915, 0.988, p);
      const lng = VILLA_COORDS.lng + (TURKEY_CENTER.lng - VILLA_COORDS.lng) * centerT;
      const lat = VILLA_COORDS.lat + (TURKEY_CENTER.lat - VILLA_COORDS.lat) * centerT;
      const pitch = 24 * (1 - smoothstep(0.885, 0.962, p));
      const bearing = -8 * (1 - smoothstep(0.885, 0.965, p));

      map.jumpTo({
        center: [lng, lat],
        zoom,
        pitch,
        bearing,
      });

      // İnce parlayan Türkiye sınır çizgisi yüksek irtifada zarifçe belirir
      if (map.isStyleLoaded()) {
        const borderVis = smoothstep(0.925, 0.978, p);
        try {
          map.setPaintProperty('turkey-outline', 'line-opacity', borderVis * 0.78);
          map.setPaintProperty('turkey-glow', 'line-opacity', borderVis * 0.48);
          map.setPaintProperty('turkey-fill', 'fill-opacity', borderVis * 0.045);
        } catch {
          // Stil hazır olunca uygulanır
        }
      }

      // Bolu parsel pini — 3D ev küçülürken tam merkezdeki altın kareye dönüşür!
      if (pinRef.current) {
        const pt = map.project([VILLA_COORDS.lng, VILLA_COORDS.lat]);
        const pinOpacity = smoothstep(0.895, 0.935, p) * (1 - smoothstep(0.972, 0.996, p) * 0.35);
        pinRef.current.style.opacity = pinOpacity.toFixed(3);
        pinRef.current.style.transform = `translate3d(${pt.x}px, ${pt.y}px, 0)`;
      }
      if (coordRef.current) {
        const coordOpacity = smoothstep(0.910, 0.935, p) * (1 - smoothstep(0.956, 0.974, p));
        coordRef.current.style.opacity = coordOpacity.toFixed(3);
      }
    };

    rafId = window.requestAnimationFrame(syncMap);

    const onResize = () => map.resize();
    window.addEventListener('resize', onResize);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      map.remove();
      mapRef.current = null;
    };
  }, [progressRef]);

  return (
    <div ref={wrapRef} className="earth-layer" aria-hidden="true">
      <div ref={containerRef} className="earth-layer__map" />
      <div ref={pinRef} className="earth-parcel-pin">
        <span className="earth-parcel-pin__box" />
        <span className="earth-parcel-pin__pulse" />
        <span ref={coordRef} className="earth-parcel-pin__coord">{VILLA_COORDS.label}</span>
      </div>
      <div className="earth-layer__mask" />
    </div>
  );
}
