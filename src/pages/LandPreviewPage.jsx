import { useCallback, useEffect, useRef, useState } from 'react';
import { Map as MapLibreMap, setWorkerUrl } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import {
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Compass,
  Crosshair,
  Globe2,
  Home,
  Loader2,
  Mountain,
  Pentagon,
  Search,
  Sun,
  Trash2,
  Trees,
  Wind,
} from 'lucide-react';
import { CLIMATE_TYPOLOGIES } from '../data/solaformData';
import { TURKEY_BORDER_GEOJSON, TURKEY_CENTER } from '../data/turkeyGeo';
import { analyzeSiteOnBackend, searchTurkeyLocations } from '../services/bioclimaticApi';

setWorkerUrl('/maplibre-gl-worker.mjs');

const EMPTY_FC = { type: 'FeatureCollection', features: [] };

function buildParcelGeoJSON(pinCoord, polyPoints) {
  const features = [];
  if (polyPoints.length >= 3) {
    features.push({
      type: 'Feature',
      properties: { kind: 'polygon' },
      geometry: {
        type: 'Polygon',
        coordinates: [[...polyPoints, polyPoints[0]]],
      },
    });
  } else if (polyPoints.length === 2) {
    features.push({
      type: 'Feature',
      properties: { kind: 'line' },
      geometry: {
        type: 'LineString',
        coordinates: polyPoints,
      },
    });
  }
  for (const pt of polyPoints) {
    features.push({
      type: 'Feature',
      properties: { kind: 'vertex' },
      geometry: { type: 'Point', coordinates: pt },
    });
  }
  if (pinCoord && polyPoints.length === 0) {
    features.push({
      type: 'Feature',
      properties: { kind: 'pin' },
      geometry: { type: 'Point', coordinates: [pinCoord.lng, pinCoord.lat] },
    });
  }
  return { type: 'FeatureCollection', features };
}

/**
 * Arazi Önizleme & Canlı Parsel Analizi
 * - 5 Gerçek Türkiye İklim Bölgesi önizlemesi
 * - Serbest Parsel Modu: Türkiye'de istediğin yere tıkla, adres ara veya 4 köşe parsel çiz
 * - Canlı FastAPI DEM eğim/bakı + Open-Meteo 365 günlük iklim/rüzgâr + OSM çevre analizi!
 */
export default function LandPreviewPage({
  selectedId,
  onSelectRegion,
  onInspectTypology,
  onStartWithRegion,
  onStartWithSite,
  theme,
}) {
  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);
  const pinRefs = useRef({});
  const pickModeRef = useRef('presets'); // 'presets' | 'pin' | 'polygon'
  const polyPtsRef = useRef([]);

  const [overviewMode, setOverviewMode] = useState(false);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);

  // Serbest parsel seçimi & canlı backend analiz state'leri
  const [pickMode, setPickMode] = useState('presets'); // 'presets' | 'pin' | 'polygon'
  const [customPin, setCustomPin] = useState(null);
  const [polyPts, setPolyPts] = useState([]);
  const [liveSite, setLiveSite] = useState(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzeErr, setAnalyzeErr] = useState('');

  // Türkiye il/ilçe arama
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    pickModeRef.current = pickMode;
  }, [pickMode]);

  useEffect(() => {
    polyPtsRef.current = polyPts;
  }, [polyPts]);

  const active =
    CLIMATE_TYPOLOGIES.find((t) => t.id === selectedId) || CLIMATE_TYPOLOGIES[0];

  const runLiveAnalysis = useCallback(async (lat, lng, polygon = null, label = null) => {
    setAnalyzing(true);
    setAnalyzeErr('');
    try {
      const res = await analyzeSiteOnBackend({ lat, lng, polygon, label });
      setLiveSite(res);
    } catch (err) {
      setAnalyzeErr('Canlı analiz servisine ulaşılamadı; backend (port 8000) çalışıyor mu?');
      console.error(err);
    } finally {
      setAnalyzing(false);
    }
  }, []);

  // Harita üzerinde custom parcel GeoJSON kaynağını güncelle
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded()) return;
    const src = map.getSource('customParcel');
    if (src) {
      src.setData(buildParcelGeoJSON(customPin, polyPts));
    }
  }, [customPin, polyPts]);

  useEffect(() => {
    const el = mapContainerRef.current;
    if (!el) return undefined;

    const initialZoom = window.innerWidth < 860 ? 4.35 : 5.55;
    const map = new MapLibreMap({
      container: el,
      interactive: true,
      attributionControl: false,
      center: [TURKEY_CENTER.lng, TURKEY_CENTER.lat],
      zoom: initialZoom,
      pitch: 20,
      bearing: 0,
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
          customParcel: {
            type: 'geojson',
            data: EMPTY_FC,
          },
        },
        layers: [
          {
            id: 'bg-land',
            type: 'background',
            paint: { 'background-color': '#05070b' },
          },
          {
            id: 'esri-sat-land',
            type: 'raster',
            source: 'satellite',
            paint: {
              'raster-brightness-max': 0.64,
              'raster-contrast': 0.22,
              'raster-saturation': -0.32,
            },
          },
          {
            id: 'tr-fill-land',
            type: 'fill',
            source: 'turkeyBorder',
            paint: { 'fill-color': '#e6b873', 'fill-opacity': 0.04 },
          },
          {
            id: 'tr-glow-land',
            type: 'line',
            source: 'turkeyBorder',
            paint: {
              'line-color': '#e6b873',
              'line-width': 4.0,
              'line-blur': 4,
              'line-opacity': 0.42,
            },
          },
          {
            id: 'tr-outline-land',
            type: 'line',
            source: 'turkeyBorder',
            paint: {
              'line-color': '#f5f5f7',
              'line-width': 1.25,
              'line-opacity': 0.72,
            },
          },
          {
            id: 'custom-parcel-fill',
            type: 'fill',
            source: 'customParcel',
            filter: ['==', ['geometry-type'], 'Polygon'],
            paint: {
              'fill-color': '#e6b873',
              'fill-opacity': 0.24,
            },
          },
          {
            id: 'custom-parcel-line',
            type: 'line',
            source: 'customParcel',
            filter: ['in', ['geometry-type'], ['literal', ['Polygon', 'LineString']]],
            paint: {
              'line-color': '#ffe1a6',
              'line-width': 2.5,
            },
          },
          {
            id: 'custom-parcel-points',
            type: 'circle',
            source: 'customParcel',
            filter: ['==', ['geometry-type'], 'Point'],
            paint: {
              'circle-radius': 6.5,
              'circle-color': '#e6b873',
              'circle-stroke-color': '#ffffff',
              'circle-stroke-width': 2,
            },
          },
        ],
      },
    });

    mapRef.current = map;

    const projectPins = () => {
      for (const item of CLIMATE_TYPOLOGIES) {
        const node = pinRefs.current[item.id];
        if (!node) continue;
        const pt = map.project([item.coords.lng, item.coords.lat]);
        node.style.transform = `translate3d(${pt.x.toFixed(1)}px, ${pt.y.toFixed(1)}px, 0)`;
      }
    };

    map.on('render', projectPins);

    // Harita tıklama: Serbest Parsel (pin) veya 4 Köşe Parsel Çizimi (polygon)!
    map.on('click', (e) => {
      const mode = pickModeRef.current;
      if (mode === 'presets') return;
      const { lng, lat } = e.lngLat;
      // Türkiye sınır kutusu kontrolü
      if (lat < 35.5 || lat > 42.4 || lng < 25.5 || lng > 45.2) return;

      if (mode === 'pin') {
        setPolyPts([]);
        setCustomPin({ lat, lng });
        runLiveAnalysis(lat, lng, null, null);
      } else if (mode === 'polygon') {
        const prev = polyPtsRef.current;
        const next = prev.length >= 6 ? [[lng, lat]] : [...prev, [lng, lat]];
        setPolyPts(next);
        setCustomPin({ lat, lng });
        if (next.length >= 3) {
          const avgLng = next.reduce((s, p) => s + p[0], 0) / next.length;
          const avgLat = next.reduce((s, p) => s + p[1], 0) / next.length;
          runLiveAnalysis(avgLat, avgLng, next, null);
        }
      }
    });

    map.on('load', () => {
      projectPins();
      window.setTimeout(() => {
        if (!mapRef.current) return;
        const target =
          CLIMATE_TYPOLOGIES.find((t) => t.id === selectedId) || CLIMATE_TYPOLOGIES[0];
        const isWide = window.innerWidth >= 1024;
        map.flyTo({
          center: [target.coords.lng, target.coords.lat],
          zoom: target.mapView.zoom,
          pitch: target.mapView.pitch,
          bearing: target.mapView.bearing,
          padding: isWide
            ? { right: 440, left: 40, top: 60, bottom: 110 }
            : { top: 108, bottom: 168, left: 16, right: 16 },
          duration: 1500,
          essential: true,
        });
      }, 320);
    });

    const onResize = () => {
      map.resize();
      projectPins();
    };
    window.addEventListener('resize', onResize);

    return () => {
      window.removeEventListener('resize', onResize);
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Seçili hazır bölge veya Türkiye genel görünümü değişince flyTo
  useEffect(() => {
    const map = mapRef.current;
    if (!map || pickMode !== 'presets') return;
    const isWide = window.innerWidth >= 1024;

    if (overviewMode) {
      map.flyTo({
        center: [TURKEY_CENTER.lng, TURKEY_CENTER.lat],
        zoom: window.innerWidth < 860 ? 4.35 : 5.45,
        pitch: 16,
        bearing: 0,
        padding: isWide
          ? { right: 430, left: 30, top: 40, bottom: 90 }
          : { top: 108, bottom: 168, left: 16, right: 16 },
        duration: 1200,
        essential: true,
      });
      return;
    }

    map.flyTo({
      center: [active.coords.lng, active.coords.lat],
      zoom: active.mapView.zoom,
      pitch: active.mapView.pitch,
      bearing: active.mapView.bearing,
      padding: isWide
        ? { right: 440, left: 40, top: 60, bottom: 110 }
        : { top: 108, bottom: 168, left: 16, right: 16 },
      duration: 1350,
      essential: true,
    });
  }, [active, overviewMode, pickMode]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded()) return;
    try {
      map.setPaintProperty(
        'esri-sat-land',
        'raster-brightness-max',
        theme === 'light' ? 0.78 : 0.62
      );
      map.setPaintProperty(
        'esri-sat-land',
        'raster-saturation',
        theme === 'light' ? -0.18 : -0.34
      );
    } catch {
      // ignore
    }
  }, [theme]);

  const handlePickRegion = (id) => {
    setPickMode('presets');
    setOverviewMode(false);
    setLiveSite(null);
    setCustomPin(null);
    setPolyPts([]);
    onSelectRegion(id);
  };

  const handleEnterFreeMode = (nextMode) => {
    setPickMode(nextMode);
    setOverviewMode(false);
    if (nextMode === 'polygon') {
      setPolyPts([]);
    }
  };

  const handleSearchSubmit = async (e) => {
    e.preventDefault();
    if (searchQuery.trim().length < 2) return;
    setSearching(true);
    const items = await searchTurkeyLocations(searchQuery);
    setSearchResults(items);
    setSearching(false);
  };

  const handleSelectSearchResult = (item) => {
    setSearchResults([]);
    setSearchQuery(item.short_name);
    setPickMode('pin');
    setPolyPts([]);
    setCustomPin({ lat: item.lat, lng: item.lng });
    const map = mapRef.current;
    if (map) {
      const isWide = window.innerWidth >= 1024;
      map.flyTo({
        center: [item.lng, item.lat],
        zoom: 14.2,
        pitch: 36,
        bearing: -10,
        padding: isWide
          ? { right: 440, left: 40, top: 60, bottom: 110 }
          : { top: 120, bottom: 170, left: 16, right: 16 },
        duration: 1400,
        essential: true,
      });
    }
    runLiveAnalysis(item.lat, item.lng, null, item.short_name);
  };

  const isCustomActive = pickMode !== 'presets' && (liveSite || analyzing);

  return (
    <section
      className={`land-stage ${pickMode !== 'presets' ? 'land-stage--picking' : ''}`}
      aria-label="Arazi ve İklim Önizlemesi"
    >
      {/* Canlı Türkiye Uydu Haritası */}
      <div ref={mapContainerRef} className="land-stage__map" />
      <div className="land-stage__vignette" aria-hidden="true" />

      {/* 5 Gerçek Örnek Parsel Pini */}
      <div className="land-pins" aria-label="Örnek iklim parselleri">
        {CLIMATE_TYPOLOGIES.map((item) => {
          const isCurrent = pickMode === 'presets' && item.id === active.id && !overviewMode;
          return (
            <button
              key={item.id}
              ref={(el) => {
                pinRefs.current[item.id] = el;
              }}
              type="button"
              className={`land-pin ${isCurrent ? 'is-active' : ''}`}
              onClick={() => handlePickRegion(item.id)}
              aria-label={`${item.city} iklim analizini aç`}
            >
              <span className="land-pin__pulse" aria-hidden="true" />
              <span className="land-pin__core" aria-hidden="true" />
              <span className="land-pin__label">{item.shortCity}</span>
            </button>
          );
        })}
      </div>

      {/* Sol Üst: Başlık, Serbest Parsel Arama & 5 Bölge Seçici */}
      <header className="land-hud">
        <div className="land-hud__badge">
          <span className="land-hud__dot" aria-hidden="true" />
          <span>
            {pickMode === 'presets'
              ? 'ARAZİ ANALİZİ · 5 ÖRNEK İKLİM BÖLGESİ'
              : pickMode === 'polygon'
                ? `PARSEL ÇİZİM MODU · HARİTADA ${Math.max(0, 3 - polyPts.length)} KÖŞE DAHA TIKLA`
                : 'SERBEST PARSEL MODU · HARİTADA İSTEDİĞİN YERE TIKLA'}
          </span>
        </div>
        <h1 className="land-hud__title">Her enlem kendi mimarisini ister.</h1>
        <p className="land-hud__desc">
          Örnek bir iklim bölgesi seçin ya da haritada kendi arsanıza tıklayıp gerçek eğim, güneş, rüzgâr ve çevre analizini anında çekin.
        </p>

        {/* Canlı Türkiye Adres / İlçe Arama + Serbest Parsel Araçları */}
        <div className="land-tools">
          <form className="land-search" onSubmit={handleSearchSubmit}>
            <Search size={14} strokeWidth={1.85} aria-hidden="true" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="İl, ilçe veya köy ara (örn. Sapanca, Urla, Kaş)…"
              aria-label="Türkiye konum ara"
            />
            <button type="submit" disabled={searching}>
              {searching ? <Loader2 size={13} className="sf-spin" /> : 'Ara'}
            </button>
          </form>

          {searchResults.length > 0 && (
            <ul className="land-search__dropdown" role="listbox">
              {searchResults.map((it, idx) => (
                <li key={`${it.lat}-${it.lng}-${idx}`}>
                  <button type="button" onClick={() => handleSelectSearchResult(it)}>
                    <strong>{it.short_name}</strong>
                    <span>{it.label}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="land-region-bar" role="tablist" aria-label="İklim bölgeleri ve parsel seçimi">
          <button
            type="button"
            className={`land-chip land-chip--tool ${pickMode === 'pin' ? 'is-active' : ''}`}
            onClick={() => handleEnterFreeMode(pickMode === 'pin' ? 'presets' : 'pin')}
            title="Haritada herhangi bir noktaya tıklayıp canlı analiz yap"
          >
            <Crosshair size={13} strokeWidth={1.85} aria-hidden="true" />
            <span>Serbest Seç</span>
          </button>

          <button
            type="button"
            className={`land-chip land-chip--tool ${pickMode === 'polygon' ? 'is-active' : ''}`}
            onClick={() => handleEnterFreeMode(pickMode === 'polygon' ? 'presets' : 'polygon')}
            title="Haritada arsanın 3–6 köşesini tıklayıp gerçek m² alanını çiz"
          >
            <Pentagon size={13} strokeWidth={1.85} aria-hidden="true" />
            <span>Parsel Çiz {polyPts.length > 0 ? `(${polyPts.length})` : ''}</span>
          </button>

          {polyPts.length > 0 && (
            <button
              type="button"
              className="land-chip"
              onClick={() => {
                setPolyPts([]);
                setCustomPin(null);
              }}
              title="Çizilen parseli temizle"
            >
              <Trash2 size={12} strokeWidth={1.85} />
            </button>
          )}

          {CLIMATE_TYPOLOGIES.map((item) => {
            const isCurrent = pickMode === 'presets' && item.id === active.id && !overviewMode;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={isCurrent}
                className={`land-chip ${isCurrent ? 'is-active' : ''}`}
                onClick={() => handlePickRegion(item.id)}
              >
                <span className="land-chip__city">{item.shortCity}</span>
                <span className="land-chip__region">{item.region}</span>
              </button>
            );
          })}
          <button
            type="button"
            className={`land-chip land-chip--overview ${overviewMode && pickMode === 'presets' ? 'is-active' : ''}`}
            onClick={() => {
              setPickMode('presets');
              setOverviewMode((v) => !v);
            }}
            title="Tüm Türkiye görünümü"
          >
            <Globe2 size={13} strokeWidth={1.8} aria-hidden="true" />
            <span>Tüm Türkiye</span>
          </button>
        </div>
      </header>

      {/* Sağ Buzlu Cam Biyoklimatik Reçete Kartı (Mobilde açılır-kapanır kompakt bottom-sheet) */}
      <aside
        className={`land-dossier ${mobileSheetOpen ? 'is-expanded' : ''}`}
        aria-live="polite"
      >
        {/* Mobil/Tablet kompakt özet & açma/kapama tutamacı */}
        <button
          type="button"
          className="land-dossier__sheet-bar"
          onClick={() => setMobileSheetOpen((v) => !v)}
          aria-expanded={mobileSheetOpen}
          aria-label={mobileSheetOpen ? 'Haritayı görmek için kartı küçült' : 'İklim reçetesi detaylarını aç'}
        >
          <span className="land-dossier__grabber" aria-hidden="true" />
          <div className="land-dossier__sheet-row">
            <img src={active.image} alt="" className="land-dossier__sheet-thumb" aria-hidden="true" />
            <div className="land-dossier__sheet-info">
              <span>
                {liveSite
                  ? `${liveSite.region.toUpperCase()} · ${liveSite.elevation_m} m`
                  : `${active.region.toUpperCase()} · ${active.altitude}`}
              </span>
              <strong>{liveSite ? liveSite.location_name : active.title}</strong>
              <em>
                {liveSite
                  ? `Eğim %${liveSite.slope_pct} · ${liveSite.summer_sun_deg}° / ${liveSite.winter_sun_deg}°`
                  : `${active.shortCity} · ${active.eaveCm} cm Saçak · ${active.summerSunDeg}° / ${active.winterSunDeg}°`}
              </em>
            </div>
            <span className="land-dossier__sheet-toggle">
              {mobileSheetOpen ? (
                <>
                  <span>Harita</span>
                  <ChevronDown size={14} strokeWidth={2} />
                </>
              ) : (
                <>
                  <span>Detay</span>
                  <ChevronUp size={14} strokeWidth={2} />
                </>
              )}
            </span>
          </div>
        </button>

        {isCustomActive ? (
          <div className="land-dossier__body land-dossier__body--live">
            {analyzing ? (
              <div className="land-live-loading">
                <Loader2 size={24} className="sf-spin" />
                <strong>Canlı Arazi &amp; İklim Analizi Çalışıyor…</strong>
                <p>Open-Meteo 9-noktalı DEM topografi, 365 günlük meteoroloji arşivi ve OSM çevre dokusu taranıyor.</p>
              </div>
            ) : analyzeErr ? (
              <div className="land-live-loading">
                <strong>Bağlantı Hatası</strong>
                <p>{analyzeErr}</p>
              </div>
            ) : liveSite ? (
              <>
                <div className="land-live-head">
                  <span className="land-dossier__eyebrow">
                    CANLI API ANALİZİ · {liveSite.region.toUpperCase()} · {liveSite.elevation_m} M
                  </span>
                  <h2 className="land-live-head__title">{liveSite.location_name}</h2>
                  <p className="land-dossier__climate">
                    {liveSite.climate_label} · {liveSite.lat.toFixed(4)}°K, {liveSite.lng.toFixed(4)}°D
                  </p>
                </div>

                <div className="land-metrics">
                  <div className="land-metric">
                    <div className="land-metric__head">
                      <Mountain size={13} strokeWidth={1.75} />
                      <span>Eğim &amp; Bakı</span>
                    </div>
                    <strong className="land-metric__val">%{liveSite.slope_pct}</strong>
                    <span className="land-metric__sub">{liveSite.aspect_label}</span>
                  </div>

                  <div className="land-metric">
                    <div className="land-metric__head">
                      <Sun size={13} strokeWidth={1.75} />
                      <span>Güneş Açısı</span>
                    </div>
                    <strong className="land-metric__val">
                      {liveSite.summer_sun_deg}° <em>/ {liveSite.winter_sun_deg}°</em>
                    </strong>
                    <span className="land-metric__sub">
                      {liveSite.sun_blocked_south ? 'Güneyde engel var' : 'Güney ufuk açık'}
                    </span>
                  </div>

                  <div className="land-metric">
                    <div className="land-metric__head">
                      <Wind size={13} strokeWidth={1.75} />
                      <span>Hâkim Rüzgâr</span>
                    </div>
                    <strong className="land-metric__val">{liveSite.wind_speed_kmh} km/s</strong>
                    <span className="land-metric__sub">{liveSite.wind_dir_label}</span>
                  </div>

                  <div className="land-metric">
                    <div className="land-metric__head">
                      <Trees size={13} strokeWidth={1.75} />
                      <span>Çevre &amp; Parsel</span>
                    </div>
                    <strong className="land-metric__val">{liveSite.parcel_area_m2} m²</strong>
                    <span className="land-metric__sub">
                      {liveSite.has_forest ? 'Orman' : 'Açık'} · {liveSite.nearby_buildings_count} bina
                    </span>
                  </div>
                </div>

                <p className="land-dossier__summary">{liveSite.sun_block_note}</p>

                <dl className="land-specs">
                  <div>
                    <dt>Yıllık Ort. / Kış Tasarım</dt>
                    <dd>{liveSite.annual_mean_temp_c}°C / {liveSite.winter_design_temp_c}°C</dd>
                  </div>
                  <div>
                    <dt>Isıtma / Soğutma Gün-Derece</dt>
                    <dd>HDD {liveSite.hdd} · CDD {liveSite.cdd}</dd>
                  </div>
                  <div>
                    <dt>Yıllık Yağış &amp; Kar Yükü</dt>
                    <dd>{liveSite.annual_precip_mm} mm · {liveSite.snow_load_kn_m2} kN/m²</dd>
                  </div>
                </dl>

                <div className="land-dossier__actions">
                  <button
                    type="button"
                    className="sf-btn sf-btn--primary"
                    onClick={() => onStartWithSite?.(liveSite)}
                  >
                    <span>Bu Parselle 3B Tasarıma Geç</span>
                    <ArrowUpRight size={15} strokeWidth={1.9} />
                  </button>
                </div>

                <p className="land-dossier__footnote">
                  Kaynaklar: {liveSite.data_sources.join(' · ')}
                </p>
              </>
            ) : null}
          </div>
        ) : (
          <>
            <div className="land-dossier__media">
              <img
                src={active.image}
                alt={`${active.city} — ${active.title}`}
                className="land-dossier__img"
              />
              <div className="land-dossier__media-fade" aria-hidden="true" />
              <div className="land-dossier__media-meta">
                <span className="land-dossier__eyebrow">
                  {active.region.toUpperCase()} · {active.altitude}
                </span>
                <h2 className="land-dossier__title">{active.title}</h2>
                <p className="land-dossier__sub">{active.city}</p>
              </div>
              <span className="land-dossier__coord">{active.coords.label}</span>
            </div>

            <div className="land-dossier__body">
              <p className="land-dossier__climate">{active.climateClass}</p>

              <div className="land-metrics">
                <div className="land-metric">
                  <div className="land-metric__head">
                    <Sun size={13} strokeWidth={1.75} />
                    <span>Güneş Açısı</span>
                  </div>
                  <strong className="land-metric__val">
                    {active.summerSunDeg}° <em>/ {active.winterSunDeg}°</em>
                  </strong>
                  <span className="land-metric__sub">21 Haz · 21 Ara</span>
                </div>

                <div className="land-metric">
                  <div className="land-metric__head">
                    <Wind size={13} strokeWidth={1.75} />
                    <span>Hâkim Rüzgâr</span>
                  </div>
                  <div className="land-metric__wind">
                    <strong className="land-metric__val">{active.windSpeed}</strong>
                    <span
                      className="land-compass"
                      style={{ '--wind-deg': `${active.windBearing}deg` }}
                      aria-hidden="true"
                    >
                      <Compass size={14} strokeWidth={1.8} />
                    </span>
                  </div>
                  <span className="land-metric__sub">{active.windDir}</span>
                </div>

                <div className="land-metric">
                  <div className="land-metric__head">
                    <Home size={13} strokeWidth={1.75} />
                    <span>Saçak &amp; Çatı</span>
                  </div>
                  <strong className="land-metric__val">{active.eaveCm} cm</strong>
                  <span className="land-metric__sub">{active.roofPitch}</span>
                </div>

                <div className="land-metric">
                  <div className="land-metric__head">
                    <span className="land-metric__spark" aria-hidden="true" />
                    <span>Pasif Kazanç</span>
                  </div>
                  <strong className="land-metric__val land-metric__val--accent">
                    {active.energySavings}
                  </strong>
                  <span className="land-metric__sub">U = {active.uValue}</span>
                </div>
              </div>

              <p className="land-dossier__summary">{active.summary}</p>

              <dl className="land-specs">
                <div>
                  <dt>Önerilen Kabuk</dt>
                  <dd>{active.cladding}</dd>
                </div>
                <div>
                  <dt>Sürekli Yalıtım</dt>
                  <dd>{active.insulationCm} cm A1 Taşyünü</dd>
                </div>
                <div>
                  <dt>Doğrama</dt>
                  <dd>{active.glazing}</dd>
                </div>
              </dl>

              <div className="land-dossier__actions">
                <button
                  type="button"
                  className="sf-btn sf-btn--primary"
                  onClick={() => onStartWithRegion(active.id)}
                >
                  <span>Bu İklimle 3B Tasarla</span>
                  <ArrowUpRight size={15} strokeWidth={1.9} />
                </button>
                <button
                  type="button"
                  className="sf-btn sf-btn--ghost"
                  onClick={() => onInspectTypology(active.id)}
                >
                  <span>Detayı İncele</span>
                </button>
              </div>

              <p className="land-dossier__footnote">
                Yukarıdaki “Serbest Seç” veya “Parsel Çiz” ile Türkiye’de kendi arsanızı seçip canlı analiz yapabilirsiniz.
              </p>
            </div>
          </>
        )}
      </aside>
    </section>
  );
}
