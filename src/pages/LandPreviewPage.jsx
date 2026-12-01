import { useEffect, useRef, useState } from 'react';
import { Map as MapLibreMap, setWorkerUrl } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { ArrowUpRight, ChevronDown, ChevronUp, Compass, Globe2, Home, Sun, Wind } from 'lucide-react';
import { CLIMATE_TYPOLOGIES } from '../data/solaformData';
import { TURKEY_BORDER_GEOJSON, TURKEY_CENTER } from '../data/turkeyGeo';

setWorkerUrl('/maplibre-gl-worker.mjs');

/**
 * Arazi Önizleme — 5 Gerçek Türkiye İklim Bölgesi İnteraktif Uydu Haritası & Biyoklimatik Reçete
 */
export default function LandPreviewPage({
  selectedId,
  onSelectRegion,
  onInspectTypology,
  onStartWithRegion,
  theme,
}) {
  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);
  const pinRefs = useRef({});
  const [overviewMode, setOverviewMode] = useState(false);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);

  const active =
    CLIMATE_TYPOLOGIES.find((t) => t.id === selectedId) || CLIMATE_TYPOLOGIES[0];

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
            paint: {
              'fill-color': '#e6b873',
              'fill-opacity': 0.04,
            },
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
    map.on('load', () => {
      projectPins();
      // İlk açılışta kısa bir nefesin ardından seçili bölgeye sinematik uçuş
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

  // Seçili bölge veya Türkiye genel görünümü değişince pürüzsüz flyTo
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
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
  }, [active, overviewMode]);

  // Tema değişince uydu parlaklığını hafif uyarla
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
    setOverviewMode(false);
    onSelectRegion(id);
  };

  return (
    <section className="land-stage" aria-label="Arazi ve İklim Önizlemesi">
      {/* Canlı Türkiye Uydu Haritası */}
      <div ref={mapContainerRef} className="land-stage__map" />
      <div className="land-stage__vignette" aria-hidden="true" />

      {/* 5 Gerçek Parsel Pini */}
      <div className="land-pins" aria-label="Örnek iklim parselleri">
        {CLIMATE_TYPOLOGIES.map((item) => {
          const isCurrent = item.id === active.id && !overviewMode;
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

      {/* Sol Üst: Başlık & 5 Bölge Seçici */}
      <header className="land-hud">
        <div className="land-hud__badge">
          <span className="land-hud__dot" aria-hidden="true" />
          <span>ARAZİ ÖNİZLEME · 5 GERÇEK İKLİM BÖLGESİ</span>
        </div>
        <h1 className="land-hud__title">Her enlem kendi mimarisini ister.</h1>
        <p className="land-hud__desc">
          Örnek bir iklim bölgesi seçin; güneş açısı, hâkim rüzgâr ve önerilen kabuk reçetesi anında güncellensin.
        </p>

        <div className="land-region-bar" role="tablist" aria-label="İklim bölgeleri">
          {CLIMATE_TYPOLOGIES.map((item) => {
            const isCurrent = item.id === active.id && !overviewMode;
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
            className={`land-chip land-chip--overview ${overviewMode ? 'is-active' : ''}`}
            onClick={() => setOverviewMode((v) => !v)}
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
        {/* Sadece mobil/tablet görünümde çıkan kompakt özet & açma/kapama tutamacı */}
        <button
          type="button"
          className="land-dossier__sheet-bar"
          onClick={() => setMobileSheetOpen((v) => !v)}
          aria-expanded={mobileSheetOpen}
          aria-label={mobileSheetOpen ? 'Haritayı görmek için kartı küçült' : 'İklim reçetesi detaylarını aç'}
        >
          <span className="land-dossier__grabber" aria-hidden="true" />
          <div className="land-dossier__sheet-row">
            <img
              src={active.image}
              alt=""
              className="land-dossier__sheet-thumb"
              aria-hidden="true"
            />
            <div className="land-dossier__sheet-info">
              <span>{active.region.toUpperCase()} · {active.altitude}</span>
              <strong>{active.title}</strong>
              <em>{active.shortCity} · {active.eaveCm} cm Saçak · {active.summerSunDeg}° / {active.winterSunDeg}°</em>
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

          {/* 4 Gerçek Biyoklimatik Telemetri Hücresi */}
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
                <span>Saçak & Çatı</span>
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
              <span>Bu İklimle Başla</span>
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
            Önizleme sürümü · Tam parametrik parsel & DEM eğim motoru faz-2 entegrasyonuna hazırdır.
          </p>
        </div>
      </aside>
    </section>
  );
}
