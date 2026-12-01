import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Building2,
  CheckCircle2,
  Compass,
  Download,
  Eye,
  Flame,
  Layers,
  Loader2,
  MapPin,
  Mountain,
  Search,
  Sparkles,
  Sun,
  Trees,
  Wind,
} from 'lucide-react';
import { CLIMATE_TYPOLOGIES } from '../data/solaformData';
import ParametricHouseStudio from '../components/ParametricHouseStudio';
import {
  analyzeSiteOnBackend,
  exportArchitecturalPdf,
  generateDesignOnBackend,
  searchTurkeyLocations,
} from '../services/bioclimaticApi';

const CONCEPTS = [
  { id: 'surdurulebilir', label: 'Sürdürülebilir', sub: 'Pasif ev & düşük enerji' },
  { id: 'modern', label: 'Modern', sub: 'Geniş cam & yalın geometri' },
  { id: 'geleneksel', label: 'Geleneksel', sub: 'Yerel malzeme & avlu/saçak' },
];

const PROGRAMS = [
  { id: '2+1', label: '2+1', area: '124 m²' },
  { id: '3+1', label: '3+1', area: '168 m²' },
  { id: '4+1', label: '4+1', area: '216 m²' },
];

const STORIES_OPTS = [
  { id: 'otomatik', label: 'Otomatik' },
  { id: '1', label: 'Tek Katlı' },
  { id: '2', label: '2 Kat Dubleks' },
];

const EXT_MATERIALS = [
  { id: 'cedar_stone', label: 'Sedir & Traverten', tex: '/textures/wall_slabs/wall_cedar.jpg' },
  { id: 'cedar', label: 'Füme Sedir Ahşap', tex: '/textures/studio_pbr/cedar_diff.jpg' },
  { id: 'travertine', label: 'Doğal Traverten', tex: '/textures/wall_slabs/wall_travertine.jpg' },
  { id: 'brick', label: 'Klinker Tuğla', tex: '/textures/wall_slabs/wall_brick.jpg' },
];

const INT_TEXTURES = [
  { id: 'plaster', label: 'Kireç Sıva', sub: 'Doku sadece dıştan görünür' },
  { id: 'same_as_exterior', label: 'İç & Dış Aynı', sub: 'Dış doku içten de görünür' },
  { id: 'warm_wood', label: 'Ahşap Lambri', sub: 'Sıcak akustik iç kaplama' },
  { id: 'accent_masonry', label: 'Taş / Tuğla Vurgu', sub: 'İçte ısıl kütle duvarı' },
];

const VIEW_DIRS = [
  { id: 'G', label: 'Güney' },
  { id: 'GD', label: 'Güneydoğu' },
  { id: 'GB', label: 'Güneybatı' },
  { id: 'D', label: 'Doğu' },
  { id: 'B', label: 'Batı' },
  { id: 'K', label: 'Kuzey' },
  { id: 'panoramik', label: 'Panoramik' },
];

const WWR_PREFS = [
  { id: 'otomatik', label: 'Biyoklimatik' },
  { id: 'yuksek_manzara', label: 'Maks. Manzara' },
  { id: 'yuksek_yalitim', label: 'Yüksek Yalıtım' },
];

const VENT_PREFS = [
  { id: 'dengeli', label: 'Dengeli Çapraz' },
  { id: 'maksimum_serinletme', label: 'Yaz Serinletme' },
  { id: 'isi_geri_kazanim', label: 'Isı Geri Kazanım' },
];

/**
 * Başla — SolaForm Uçtan Uca Biyoklimatik 3B Tasarım Stüdyosu & PDF Rapor Üretici
 * 1. Canlı Arazi & İklim Analizi (Haritadan gelen parsel veya Türkiye içi arama)
 * 2. 15–20 Değişkenli Biyoklimatik Kural Motoru (FastAPI)
 * 3. Canlı 1K PBR Parametrik 3B Ev Stüdyosu (Güneş/Gölge, Rüzgâr, İç Kesit)
 * 4. 3B Görseller & Mühendislik Tablolarıyla 4 Sayfalık İndirilebilir PDF Raporu
 */
export default function StartPage({
  presetRegionId,
  initialSiteAnalysis,
  onSiteAnalyzed,
  onNavigate,
  theme,
}) {
  const studio3dRef = useRef(null);

  // Canlı arazi profili
  const [site, setSite] = useState(initialSiteAnalysis || null);
  const [siteLoading, setSiteLoading] = useState(false);
  const [searchQ, setSearchQ] = useState('');
  const [searchHits, setSearchHits] = useState([]);

  // 15–20 biyoklimatik parametre
  const [concept, setConcept] = useState('surdurulebilir');
  const [program, setProgram] = useState('4+1');
  const [stories, setStories] = useState('otomatik');
  const [extMaterial, setExtMaterial] = useState('cedar_stone');
  const [intTexture, setIntTexture] = useState('plaster');
  const [viewDir, setViewDir] = useState('G');
  const [hasView, setHasView] = useState(true);
  const [hasForest, setHasForest] = useState(true);
  const [hasNearbyBuildings, setHasNearbyBuildings] = useState(false);
  const [sunBlocked, setSunBlocked] = useState(false);
  const [slopePct, setSlopePct] = useState(6);
  const [wwrPref, setWwrPref] = useState('otomatik');
  const [ventPref, setVentPref] = useState('dengeli');
  const [passiveHeat, setPassiveHeat] = useState(true);
  const [ownerName, setOwnerName] = useState('');

  // Canlı kural motoru çıktısı & PDF indirme durumu
  const [design, setDesign] = useState(null);
  const [designLoading, setDesignLoading] = useState(false);
  const [apiError, setApiError] = useState('');
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfNotice, setPdfNotice] = useState('');

  const applySiteResult = useCallback(
    (res) => {
      setSite(res);
      setSlopePct(Math.round(res.slope_pct));
      setHasForest(Boolean(res.has_forest));
      setHasNearbyBuildings(Boolean(res.has_nearby_buildings));
      setSunBlocked(Boolean(res.sun_blocked_south));
      if (res.suggested_view_dir) setViewDir(res.suggested_view_dir);
      onSiteAnalyzed?.(res);
    },
    [onSiteAnalyzed]
  );

  const loadRegionCoords = useCallback(
    async (lat, lng, label) => {
      setSiteLoading(true);
      setApiError('');
      try {
        const res = await analyzeSiteOnBackend({ lat, lng, label });
        applySiteResult(res);
      } catch (err) {
        setApiError('FastAPI arazi analiz motoruna ulaşılamadı (port 8000).');
        console.error(err);
      } finally {
        setSiteLoading(false);
      }
    },
    [applySiteResult]
  );

  // İlk açılış: Haritadan gelen parsel varsa doğrudan onu kullan, yoksa preset bölgeyi analiz et
  useEffect(() => {
    if (initialSiteAnalysis) {
      applySiteResult(initialSiteAnalysis);
      return;
    }
    const preset =
      CLIMATE_TYPOLOGIES.find((t) => t.id === (presetRegionId || 'bolu')) ||
      CLIMATE_TYPOLOGIES[0];
    if (preset.claddingId === 'cedar') setExtMaterial('cedar_stone');
    else if (preset.claddingId === 'travertine') setExtMaterial('travertine');
    else if (preset.claddingId === 'brick') setExtMaterial('brick');
    loadRegionCoords(preset.coords.lat, preset.coords.lng, preset.city);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialSiteAnalysis, presetRegionId]);

  // Herhangi bir biyoklimatik değişken değiştiğinde kural motorunu canlı tetikle (~160ms debounce)
  useEffect(() => {
    if (!site) return undefined;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setDesignLoading(true);
      setApiError('');
      try {
        const result = await generateDesignOnBackend({
          site,
          concept,
          program,
          stories,
          exterior_material: extMaterial,
          interior_texture_mode: intTexture,
          view_direction: viewDir,
          has_view: hasView,
          has_forest: hasForest,
          vegetation_type: hasForest ? 'orman' : 'maki_agaclik',
          has_nearby_buildings: hasNearbyBuildings,
          sun_blocked: sunBlocked,
          wwr_preference: wwrPref,
          ventilation_priority: ventPref,
          passive_heating_priority: passiveHeat,
          slope_override_pct: slopePct,
          owner_name: ownerName.trim() || 'SolaForm Arazi Sahibi',
        });
        if (!cancelled) setDesign(result);
      } catch (err) {
        if (!cancelled) {
          setApiError('Biyoklimatik kural motoru yanıt vermedi (FastAPI port 8000).');
          console.error(err);
        }
      } finally {
        if (!cancelled) setDesignLoading(false);
      }
    }, 160);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    site,
    concept,
    program,
    stories,
    extMaterial,
    intTexture,
    viewDir,
    hasView,
    hasForest,
    hasNearbyBuildings,
    sunBlocked,
    slopePct,
    wwrPref,
    ventPref,
    passiveHeat,
    ownerName,
  ]);

  const handleSearch = async (e) => {
    e.preventDefault();
    if (searchQ.trim().length < 2) return;
    const hits = await searchTurkeyLocations(searchQ);
    setSearchHits(hits);
  };

  const handlePickHit = (hit) => {
    setSearchHits([]);
    setSearchQ(hit.short_name);
    loadRegionCoords(hit.lat, hit.lng, hit.short_name);
  };

  const handleExportPdf = async () => {
    if (!design || pdfBusy) return;
    setPdfBusy(true);
    setPdfNotice('');
    try {
      const snaps = studio3dRef.current?.captureSnapshots() || {};
      const fname = await exportArchitecturalPdf({
        design,
        snapshotPerspective: snaps.perspective,
        snapshotSolarWind: snaps.solarWind,
        snapshotCutaway: snaps.cutaway,
      });
      setPdfNotice(`İndirildi: ${fname}`);
      window.setTimeout(() => setPdfNotice(''), 6000);
    } catch (err) {
      setApiError('PDF raporu oluşturulurken bir hata oluştu.');
      console.error(err);
    } finally {
      setPdfBusy(false);
    }
  };

  return (
    <article className="sf-page sf-page--studio">
      {/* Üst Stüdyo Başlığı */}
      <header className="sf-hero sf-hero--compact">
        <span className="sf-eyebrow">SOLAFORM · CANLI BİYOKLİMATİK 3B TASARIM STÜDYOSU</span>
        <h1 className="sf-display">
          Arazinizi analiz edin.
          <br />
          <span>3B eviniz ve raporunuz anında oluşsun.</span>
        </h1>
        <p className="sf-lead">
          Türkiye’nin herhangi bir parselinden gerçek topografi, güneş ve rüzgâr verisi çekilir; 20 mimari değişkenle çalışan kural motoru 3B yapınızı ve 4 sayfalık PDF raporunuzu gerçek zamanlı üretir.
        </p>
      </header>

      {apiError && (
        <div className="studio-alert" role="alert">
          <span>{apiError}</span>
        </div>
      )}

      {/* ANA 2 SÜTUNLU CANLI TASARIM STÜDYOSU: SOL PARAMETRELER | SAĞ 3B + KURAL + PDF */}
      <div className="bio-studio">
        {/* SOL PANEL: 15–20 DEĞİŞKENLİ KONTROL KONSOLU */}
        <aside className="bio-controls" aria-label="Biyoklimatik tasarım değişkenleri">
          {/* KART 01: ARAZİ, KONUM & ÇEVRE */}
          <section className="bio-panel">
            <div className="bio-panel__head">
              <span>01</span>
              <strong>Arazi, Topografi &amp; Çevre</strong>
              <button
                type="button"
                className="bio-link-btn"
                onClick={() => onNavigate('arazi')}
              >
                <MapPin size={12} />
                <span>Haritadan Seç</span>
              </button>
            </div>

            {/* Türkiye Konum Arama */}
            <form className="bio-search" onSubmit={handleSearch}>
              <Search size={14} aria-hidden="true" />
              <input
                type="search"
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
                placeholder="İlçe veya köy ara (örn. Bodrum, Abant, Kaş)…"
                aria-label="Konum ara"
              />
              <button type="submit" disabled={siteLoading}>
                {siteLoading ? <Loader2 size={13} className="sf-spin" /> : 'Bul'}
              </button>
            </form>

            {searchHits.length > 0 && (
              <ul className="bio-search__list">
                {searchHits.map((h, i) => (
                  <li key={`${h.lat}-${i}`}>
                    <button type="button" onClick={() => handlePickHit(h)}>
                      <strong>{h.short_name}</strong>
                      <span>{h.label}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}

            {/* Hızlı 5 İklim Bölgesi Kısayolu */}
            <div className="bio-pills">
              {CLIMATE_TYPOLOGIES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className={`bio-pill ${site?.location_name?.includes(t.shortCity) ? 'is-active' : ''}`}
                  onClick={() => loadRegionCoords(t.coords.lat, t.coords.lng, t.city)}
                >
                  {t.shortCity}
                </button>
              ))}
            </div>

            {/* Canlı Çekilen Arazi Telemetri Özeti */}
            {site && (
              <div className="bio-site-badge">
                <div>
                  <strong>{site.location_name}</strong>
                  <span>
                    {site.climate_label} · {site.elevation_m} m Rakım · {site.parcel_area_m2} m²
                  </span>
                </div>
                <div className="bio-site-badge__meta">
                  <span><Sun size={12} /> {site.summer_sun_deg}° / {site.winter_sun_deg}°</span>
                  <span><Wind size={12} /> {site.wind_dir_label} {site.wind_speed_kmh} km/s</span>
                </div>
              </div>
            )}

            {/* Eğim Sürgüsü (DEM'den otomatik gelir, canlı test edilebilir!) */}
            <div className="bio-field">
              <div className="bio-field__row">
                <label htmlFor="bio-slope">
                  <Mountain size={13} /> Arazi Eğimi (DEM)
                </label>
                <strong>%{slopePct}</strong>
              </div>
              <input
                id="bio-slope"
                type="range"
                min="0"
                max="28"
                step="1"
                value={slopePct}
                onChange={(e) => setSlopePct(Number(e.target.value))}
                className="sf-range"
              />
              <div className="bio-field__ends">
                <span>Düz (%0)</span>
                <span>Kademeli (%12+)</span>
                <span>Dik Yamaç (%28)</span>
              </div>
            </div>

            {/* Manzara Yönü */}
            <div className="bio-field">
              <label className="bio-label">Manzara Yönü</label>
              <div className="bio-pills">
                {VIEW_DIRS.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    className={`bio-pill ${viewDir === d.id ? 'is-active' : ''}`}
                    onClick={() => {
                      setViewDir(d.id);
                      setHasView(true);
                    }}
                  >
                    {d.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Çevre Koşulları (Orman, Çevrede Bina, Güneş Engeli, Manzara) */}
            <div className="bio-toggles">
              <button
                type="button"
                className={`bio-toggle ${hasForest ? 'is-on' : ''}`}
                onClick={() => setHasForest((v) => !v)}
              >
                <Trees size={14} />
                <span>Orman / Bitki Örtüsü</span>
              </button>
              <button
                type="button"
                className={`bio-toggle ${hasNearbyBuildings ? 'is-on' : ''}`}
                onClick={() => setHasNearbyBuildings((v) => !v)}
              >
                <Building2 size={14} />
                <span>Çevrede Bina Var</span>
              </button>
              <button
                type="button"
                className={`bio-toggle ${sunBlocked ? 'is-on' : ''}`}
                onClick={() => setSunBlocked((v) => !v)}
              >
                <Sun size={14} />
                <span>Güneşi Kesen Engel</span>
              </button>
              <button
                type="button"
                className={`bio-toggle ${hasView ? 'is-on' : ''}`}
                onClick={() => setHasView((v) => !v)}
              >
                <Eye size={14} />
                <span>Açık Manzara</span>
              </button>
            </div>
          </section>

          {/* KART 02: MİMARİ KONSEPT, PROGRAM & KAT */}
          <section className="bio-panel">
            <div className="bio-panel__head">
              <span>02</span>
              <strong>Konsept, Büyüklük &amp; Kat Kurgusu</strong>
            </div>

            <div className="bio-field">
              <label className="bio-label">Mimari Konsept</label>
              <div className="bio-cards-3">
                {CONCEPTS.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className={`bio-mini-card ${concept === c.id ? 'is-active' : ''}`}
                    onClick={() => setConcept(c.id)}
                  >
                    <strong>{c.label}</strong>
                    <span>{c.sub}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="bio-field">
              <label className="bio-label">Oda Programı</label>
              <div className="bio-cards-3">
                {PROGRAMS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className={`bio-mini-card ${program === p.id ? 'is-active' : ''}`}
                    onClick={() => setProgram(p.id)}
                  >
                    <strong>{p.label}</strong>
                    <span>{p.area}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="bio-field">
              <label className="bio-label">Kat Sayısı</label>
              <div className="bio-pills">
                {STORIES_OPTS.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    className={`bio-pill ${stories === s.id ? 'is-active' : ''}`}
                    onClick={() => setStories(s.id)}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>
          </section>

          {/* KART 03: DUVAR MALZEMESİ, İÇ/DIŞ DOKU, PENCERE & HAVALANDIRMA */}
          <section className="bio-panel">
            <div className="bio-panel__head">
              <span>03</span>
              <strong>Duvar Dokusu, Pencere &amp; İklimlendirme</strong>
            </div>

            <div className="bio-field">
              <label className="bio-label">Dış Cephe Malzemesi (PBR)</label>
              <div className="bio-mat-grid">
                {EXT_MATERIALS.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    className={`bio-mat-tile ${extMaterial === m.id ? 'is-active' : ''}`}
                    onClick={() => setExtMaterial(m.id)}
                  >
                    <span
                      className="bio-mat-tile__swatch"
                      style={{ backgroundImage: `url("${m.tex}")` }}
                    />
                    <strong>{m.label}</strong>
                  </button>
                ))}
              </div>
            </div>

            <div className="bio-field">
              <label className="bio-label">İç Duvar Dokusu (İçten Görünüm)</label>
              <div className="bio-cards-2">
                {INT_TEXTURES.map((it) => (
                  <button
                    key={it.id}
                    type="button"
                    className={`bio-mini-card ${intTexture === it.id ? 'is-active' : ''}`}
                    onClick={() => setIntTexture(it.id)}
                  >
                    <strong>{it.label}</strong>
                    <span>{it.sub}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="bio-field">
              <label className="bio-label">Pencere / Duvar Oranı (WWR)</label>
              <div className="bio-pills">
                {WWR_PREFS.map((w) => (
                  <button
                    key={w.id}
                    type="button"
                    className={`bio-pill ${wwrPref === w.id ? 'is-active' : ''}`}
                    onClick={() => setWwrPref(w.id)}
                  >
                    {w.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="bio-field">
              <label className="bio-label">Doğal Havalandırma &amp; Pasif Isıtma</label>
              <div className="bio-pills">
                {VENT_PREFS.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    className={`bio-pill ${ventPref === v.id ? 'is-active' : ''}`}
                    onClick={() => setVentPref(v.id)}
                  >
                    {v.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                className={`bio-toggle bio-toggle--full ${passiveHeat ? 'is-on' : ''}`}
                onClick={() => setPassiveHeat((v) => !v)}
              >
                <Flame size={14} />
                <span>Pasif Kış Isıtması &amp; m² Enerji Azaltma Öncelikli</span>
              </button>
            </div>

            <div className="bio-field">
              <label htmlFor="bio-owner" className="bio-label">
                Rapor Kapağı Proje Sahibi (İsteğe Bağlı)
              </label>
              <input
                id="bio-owner"
                type="text"
                className="bio-input"
                placeholder="Örn. Selin Yılmaz · Bolu Parseli"
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
              />
            </div>
          </section>
        </aside>

        {/* SAĞ STÜDYO: CANLI 3B EV + TELEMETRİ + KURAL GEREKÇELERİ + PDF İNDİR */}
        <section className="bio-stage" aria-live="polite">
          {/* Üst Başlık & PDF İndir Çubuğu */}
          <div className="bio-stage__header">
            <div>
              <span className="sf-eyebrow">
                {design ? `${design.project_code} · ${design.massing_label.toUpperCase()}` : 'MODEL HESAPLANIYOR…'}
              </span>
              <h2 className="bio-stage__title">
                {design ? design.title : 'Biyoklimatik 3B Ev Hazırlanıyor'}
              </h2>
              <p className="bio-stage__sub">
                {design ? `${design.subtitle} · ${design.roof_label}` : 'Kural motoru çalışıyor…'}
              </p>
            </div>

            <div className="bio-stage__cta">
              <button
                type="button"
                className="sf-btn sf-btn--primary sf-btn--lg"
                onClick={handleExportPdf}
                disabled={!design || pdfBusy}
              >
                {pdfBusy ? (
                  <Loader2 size={16} className="sf-spin" />
                ) : (
                  <Download size={16} strokeWidth={1.9} />
                )}
                <span>{pdfBusy ? '4 Sayfalık PDF Hazırlanıyor…' : 'PDF Mimari Raporu İndir'}</span>
              </button>
              {pdfNotice && (
                <span className="bio-pdf-ok">
                  <CheckCircle2 size={13} /> {pdfNotice}
                </span>
              )}
            </div>
          </div>

          {/* CANLI 3B PARAMETRİK EV STÜDYOSU */}
          <div className="bio-stage__viewport">
            <ParametricHouseStudio
              ref={studio3dRef}
              model3d={design?.model3d}
              theme={theme}
            />
            {designLoading && (
              <div className="bio-stage__sync">
                <Loader2 size={13} className="sf-spin" />
                <span>Kural motoru güncelleniyor…</span>
              </div>
            )}
          </div>

          {/* 4 TEMEL PERFORMANS KPI KARTI */}
          {design && (
            <>
              <div className="bio-kpis">
                <div className="bio-kpi">
                  <span>DUVAR U-DEĞERİ</span>
                  <strong>{design.wall_u_value.toFixed(2)} W/m²K</strong>
                  <em>TS 825 sınır ≤ {design.ts825_limit_u.toFixed(2)} · {design.total_wall_cm} cm</em>
                </div>
                <div className="bio-kpi bio-kpi--gold">
                  <span>ENERJİ TASARRUFU</span>
                  <strong>%{design.energy.savings_pct}</strong>
                  <em>
                    {design.energy.solaform_kwh_m2} vs {design.energy.baseline_kwh_m2} kWh/m²·yıl
                  </em>
                </div>
                <div className="bio-kpi">
                  <span>SAÇAK &amp; ÇATI</span>
                  <strong>{design.eave_cm} cm</strong>
                  <em>{design.roof_pitch_deg}° · {design.stories} Kat ({design.total_area_m2} m²)</em>
                </div>
                <div className="bio-kpi">
                  <span>DOĞAL HAVALANDIRMA</span>
                  <strong>{design.ventilation.natural_ach} ACH</strong>
                  <em>{design.thermal_mass_hours} sa ısıl faz kayması</em>
                </div>
              </div>

              {/* PENCERE-DUVAR ORANI (WWR) + ENERJİ KIYAS KARTLARI */}
              <div className="bio-dual">
                <div className="bio-card">
                  <div className="bio-card__head">
                    <Compass size={14} />
                    <span>Cephe Bazlı Pencere / Duvar Oranı (WWR)</span>
                  </div>
                  <div className="bio-bars">
                    {[
                      { k: 'Güney (Pasif Güneş)', v: design.wwr.S, accent: true },
                      { k: 'Doğu (Sabah Işığı)', v: design.wwr.E },
                      { k: 'Batı (Güneş Kırıcılı)', v: design.wwr.W },
                      { k: 'Kuzey (Termal Kalkan)', v: design.wwr.N },
                    ].map((row) => (
                      <div key={row.k} className="bio-bar-row">
                        <div className="bio-bar-row__meta">
                          <span>{row.k}</span>
                          <strong>%{row.v}</strong>
                        </div>
                        <div className="bio-bar-track">
                          <i
                            className={row.accent ? 'is-gold' : ''}
                            style={{ width: `${Math.min(100, (row.v / 60) * 100)}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                  <p className="bio-card__note">{design.glazing_spec}</p>
                </div>

                <div className="bio-card">
                  <div className="bio-card__head">
                    <Layers size={14} />
                    <span>5 Katmanlı Yapı Kabuğu &amp; İç/Dış Doku</span>
                  </div>
                  <div className="bio-wall-list">
                    {design.wall_layers.map((layer) => (
                      <div key={layer.index} className="bio-wall-item">
                        <span
                          className="bio-wall-item__dot"
                          style={{ background: layer.color_hex }}
                        />
                        <div className="bio-wall-item__text">
                          <strong>{layer.name}</strong>
                          <em>λ {layer.lambda_w_mk} · R={layer.r_value.toFixed(2)}</em>
                        </div>
                        <span className="bio-wall-item__mm">{layer.thickness_mm} mm</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* 6 ŞEFFAF BİYOKLİMATİK KURAL KARAR GEREKÇESİ */}
              <div className="bio-decisions">
                <div className="bio-decisions__head">
                  <Sparkles size={14} />
                  <h3>API Biyoklimatik Kural Motoru Kararları ({design.rule_decisions.length} Kural)</h3>
                </div>
                <div className="bio-decisions__grid">
                  {design.rule_decisions.map((dec, idx) => (
                    <div key={idx} className="bio-decision-card">
                      <div className="bio-decision-card__top">
                        <span>{dec.category}</span>
                        <em>{dec.value}</em>
                      </div>
                      <h4>{dec.title}</h4>
                      <p>{dec.reason}</p>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </section>
      </div>

      {/* Alt Stüdyo Manifestosu */}
      <section className="studio-manifesto" aria-labelledby="manifesto-title">
        <div className="studio-manifesto__head">
          <span className="sf-eyebrow">SOLAFORM STÜDYO · YAKLAŞIM</span>
          <h2 id="manifesto-title" className="sf-h2">
            Mimari fizik ile çağdaş arayüzün kesişimi.
          </h2>
        </div>

        <div className="manifesto-grid">
          <div className="manifesto-card">
            <span>01</span>
            <h3>Gerçek Arazi Verisi</h3>
            <p>
              9 noktalı DEM eğim analizi, 365 günlük meteoroloji rüzgâr arşivi ve OSM çevre dokusu her parsel için canlı olarak hesaplanır.
            </p>
          </div>
          <div className="manifesto-card">
            <span>02</span>
            <h3>Şeffaf Kural Motoru</h3>
            <p>
              TS 825 ısı bölgeleri, yaz/kış güneş geometrisi, cephe pencere oranları ve doğal havalandırma kuralları gerekçeleriyle birlikte sunulur.
            </p>
          </div>
          <div className="manifesto-card">
            <span>03</span>
            <h3>Anında 3B &amp; PDF Çıktı</h3>
            <p>
              Hibrit parametrik PBR 3B modeli 60 FPS inceleyebilir; 3 açıdan görseller ve teknik tablolarla 4 sayfalık mimari PDF raporunuzu indirebilirsiniz.
            </p>
          </div>
        </div>

        <footer className="sf-footer">
          <span>SOLAFORM · Biyoklimatik Mimari Platformu</span>
          <span>Canlı FastAPI Kural Motoru · Parametrik 3B Stüdyo · PDF Rapor</span>
        </footer>
      </section>
    </article>
  );
}
