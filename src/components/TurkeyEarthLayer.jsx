import { useEffect, useRef } from 'react';
import { Map as MapLibreMap } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { TURKEY_BORDER_GEOJSON, TURKEY_CENTER, VILLA_COORDS } from '../data/turkeyGeo';
import './TurkeyEarthLayer.css';

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const smoothstep = (e0, e1, x) => {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};

/**
 * Evden gökyüzüne çıkıldığında kesintisiz olarak Bolu orman yamacından
 * tüm Türkiye görünümüne uzaklaşan koyu sinematik uydu/OpenStreetMap katmanı.
 */
export default function TurkeyEarthLayer({ progressRef }) {
  const containerRef = useRef(null);
  const wrapRef = useRef(null);
  const pinRef = useRef(null);
  const mapRef = useRef(null);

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
          osmDark: {
            type: 'raster',
            tiles: [
              'https://a.basemaps.cartocdn.com/dark_only_labels/{z}/{x}/{y}@2x.png',
              'https://b.basemaps.cartocdn.com/dark_only_labels/{z}/{x}/{y}@2x.png',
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
              'raster-brightness-max': 0.56,
              'raster-brightness-min': 0.0,
              'raster-contrast': 0.28,
              'raster-saturation': -0.42,
              'raster-fade-duration': 0,
            },
          },
          {
            id: 'turkey-fill',
            type: 'fill',
            source: 'turkeyBorder',
            paint: {
              'fill-color': '#f5f5f7',
              'fill-opacity': 0.035,
            },
          },
          {
            id: 'turkey-glow',
            type: 'line',
            source: 'turkeyBorder',
            paint: {
              'line-color': '#e6b873',
              'line-width': 3.5,
              'line-blur': 4,
              'line-opacity': 0.35,
            },
          },
          {
            id: 'turkey-outline',
            type: 'line',
            source: 'turkeyBorder',
            paint: {
              'line-color': '#f5f5f7',
              'line-width': 1.1,
              'line-opacity': 0.62,
            },
          },
          {
            id: 'carto-labels',
            type: 'raster',
            source: 'osmDark',
            paint: {
              'raster-opacity': 0.48,
              'raster-fade-duration': 0,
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
      const p = progressRef.current;
      if (Math.abs(p - lastP) < 0.00008) return;
      lastP = p;

      // Harita p = 0.74 -> 0.84 arasında kadife gibi belirir
      const mapOpacity = smoothstep(0.73, 0.83, p);
      if (wrapRef.current) {
        wrapRef.current.style.opacity = mapOpacity.toFixed(4);
      }

      if (mapOpacity <= 0.002) return;

      // p = 0.75 -> 0.96 boyunca Bolu parselinden tüm Türkiye görünümüne üstel zoom-out!
      const zoomT = smoothstep(0.74, 0.955, p);
      // Başta hızlı yükseliş, Türkiye ölçeğinde yumuşak oturma
      const easedZoomT = 1 - Math.pow(1 - zoomT, 2.35);

      const minZoom = window.innerWidth < 768 ? 4.4 : 5.65;
      const zoom = 16.4 + (minZoom - 16.4) * easedZoomT;

      // Merkez Bolu parselinden yavaşça Türkiye ortasına kayar
      const centerT = smoothstep(0.81, 0.96, p);
      const lng = VILLA_COORDS.lng + (TURKEY_CENTER.lng - VILLA_COORDS.lng) * centerT;
      const lat = VILLA_COORDS.lat + (TURKEY_CENTER.lat - VILLA_COORDS.lat) * centerT;
      const pitch = 34 * (1 - smoothstep(0.76, 0.92, p));
      const bearing = -12 * (1 - smoothstep(0.76, 0.93, p));

      map.jumpTo({
        center: [lng, lat],
        zoom,
        pitch,
        bearing,
      });

      // Türkiye sınırı sadece yüksek irtifada parlar
      if (map.isStyleLoaded()) {
        const borderVis = smoothstep(0.84, 0.94, p);
        try {
          map.setPaintProperty('turkey-outline', 'line-opacity', borderVis * 0.65);
          map.setPaintProperty('turkey-glow', 'line-opacity', borderVis * 0.38);
          map.setPaintProperty('turkey-fill', 'fill-opacity', borderVis * 0.045);
          map.setPaintProperty('carto-labels', 'raster-opacity', borderVis * 0.42);
        } catch {
          // Stil henüz hazır değilse bir sonraki karede uygulanır
        }
      }

      // Bolu parsel seçim karesi göstergesi haritanın üzerinde parlar
      if (pinRef.current) {
        const pt = map.project([VILLA_COORDS.lng, VILLA_COORDS.lat]);
        const pinOpacity = smoothstep(0.78, 0.85, p) * (1 - smoothstep(0.95, 0.99, p) * 0.45);
        pinRef.current.style.opacity = pinOpacity.toFixed(3);
        pinRef.current.style.transform = `translate3d(${pt.x}px, ${pt.y}px, 0)`;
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
        <span className="earth-parcel-pin__coord">{VILLA_COORDS.label}</span>
      </div>
      <div className="earth-layer__mask" />
    </div>
  );
}
