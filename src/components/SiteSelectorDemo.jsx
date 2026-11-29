import { useMemo, useRef, useState } from 'react';
import {
  ArrowDownRight,
  Building2,
  Compass,
  Eye,
  MapPin,
  Mountain,
  MousePointer2,
  Sun,
  Trees,
  Wind,
} from 'lucide-react';
import './SiteSelectorDemo.css';

const REGIONS = {
  bolu: {
    id: 'bolu',
    name: 'Bolu · Orman Yamacı',
    coords: '40.739° N · 31.608° E',
    altitudeBase: 785,
    summerAngle: 72.6,
    winterAngle: 25.8,
    windDir: 'Kuzeydoğu (Poyraz)',
    windDeg: 42,
    windSpeed: 18,
    vegetationType: 'Yoğun Karaçam & Kayın',
    viewLabel: 'Güney Vadi & Orman Hattı',
    climateTag: 'Ilıman-Serin',
    defaultRect: { x: 30, y: 34, w: 32, h: 28 },
  },
  urla: {
    id: 'urla',
    name: 'Urla · Ege Kıyı Tepesi',
    coords: '38.322° N · 26.764° E',
    altitudeBase: 142,
    summerAngle: 75.1,
    winterAngle: 28.2,
    windDir: 'Kuzeybatı (İmbat)',
    windDeg: 315,
    windSpeed: 22,
    vegetationType: 'Zeytinlik & Akdeniz Makisi',
    viewLabel: 'Geniş Ege Denizi Panoraması',
    climateTag: 'Akdeniz-Sıcak',
    defaultRect: { x: 24, y: 44, w: 34, h: 26 },
  },
  ankara: {
    id: 'ankara',
    name: 'Ankara · Kent Çeperi',
    coords: '39.882° N · 32.742° E',
    altitudeBase: 940,
    summerAngle: 73.5,
    winterAngle: 26.7,
    windDir: 'Kuzey-Kuzeydoğu',
    windDeg: 22,
    windSpeed: 15,
    vegetationType: 'Seyrek Bozkır & Peyzaj',
    viewLabel: 'Kısmi Vadi & Şehir Silüeti',
    climateTag: 'Karasal',
    defaultRect: { x: 46, y: 36, w: 30, h: 26 },
  },
};

export default function SiteSelectorDemo({ onApplySite }) {
  const [regionId, setRegionId] = useState('bolu');
  const [rect, setRect] = useState(REGIONS.bolu.defaultRect);
  const [isDragging, setIsDragging] = useState(false);
  const dragOrigin = useRef(null);
  const mapRef = useRef(null);

  const region = REGIONS[regionId];

  const handleSelectRegion = (id) => {
    setRegionId(id);
    setRect(REGIONS[id].defaultRect);
  };

  const toPercent = (clientX, clientY) => {
    const bounds = mapRef.current.getBoundingClientRect();
    const x = Math.min(96, Math.max(4, ((clientX - bounds.left) / bounds.width) * 100));
    const y = Math.min(94, Math.max(6, ((clientY - bounds.top) / bounds.height) * 100));
    return { x, y };
  };

  const handlePointerDown = (e) => {
    if (!mapRef.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = toPercent(e.clientX, e.clientY);
    dragOrigin.current = pt;
    setIsDragging(true);
    setRect({ x: pt.x, y: pt.y, w: 4, h: 4 });
  };

  const handlePointerMove = (e) => {
    if (!isDragging || !dragOrigin.current || !mapRef.current) return;
    const pt = toPercent(e.clientX, e.clientY);
    const x = Math.min(dragOrigin.current.x, pt.x);
    const y = Math.min(dragOrigin.current.y, pt.y);
    const w = Math.max(8, Math.abs(pt.x - dragOrigin.current.x));
    const h = Math.max(8, Math.abs(pt.y - dragOrigin.current.y));
    setRect({ x, y, w, h });
  };

  const handlePointerUp = () => {
    setIsDragging(false);
    dragOrigin.current = null;
  };

  // Seçilen karenin haritadaki konumuna ve boyutuna göre gerçekçi çevresel analiz hesabı
  const analysis = useMemo(() => {
    const cx = rect.x + rect.w / 2;
    const cy = rect.y + rect.h / 2;

    const widthMeters = Math.round(rect.w * 0.65);
    const heightMeters = Math.round(rect.h * 0.58);
    const areaSqm = Math.max(95, widthMeters * heightMeters);

    // Kuzeye (y küçük) yaklaştıkça orman & eğim artar; doğuya (x büyük) yaklaştıkça komşu yapılar artar
    const northFactor = 1 - cy / 100;
    const eastFactor = cx / 100;
    const southFactor = cy / 100;

    const slope = +(
      (regionId === 'ankara' ? 2.8 : 4.6) +
      northFactor * 6.4 +
      Math.abs(cx - 50) * 0.04
    ).toFixed(1);

    const forestCover = Math.min(
      92,
      Math.max(12, Math.round((regionId === 'ankara' ? 18 : 38) + northFactor * 46 - eastFactor * 16))
    );

    const nearbyBuildings = Math.max(
      1,
      Math.round((regionId === 'ankara' ? 7 : 2) + eastFactor * 9 - northFactor * 3)
    );

    const viewScore = Math.min(
      98,
      Math.max(42, Math.round(52 + southFactor * 36 - eastFactor * 14 + (regionId === 'urla' ? 12 : 0)))
    );

    const aspect =
      cx < 40 ? 'Güney-Güneybatı' : cx > 62 ? 'Güney-Güneydoğu' : 'Tam Güney (İdeal)';

    const altitude = Math.round(region.altitudeBase + northFactor * 28);

    const sustainabilityScore = Math.min(
      96,
      Math.max(
        58,
        Math.round(
          68 +
            (aspect.includes('İdeal') ? 10 : 5) +
            Math.min(12, forestCover * 0.16) -
            Math.max(0, slope - 9) * 1.4 -
            Math.max(0, nearbyBuildings - 6) * 1.6 +
            (viewScore > 75 ? 5 : 0)
        )
      )
    );

    const topographyClass =
      slope < 4.5 ? 'Düz / Düşük Eğim' : slope < 8.5 ? 'Hafif Eğimli · Kademeli Temel' : 'Eğimli Yamaç · Teraslama Önerili';

    const solarByDir = {
      guney: Math.min(98, Math.round(86 + southFactor * 10 - nearbyBuildings * 0.8)),
      dogu: Math.min(92, Math.round(72 - eastFactor * 14)),
      bati: Math.min(92, Math.round(70 + (1 - eastFactor) * 12)),
      kuzey: Math.max(18, Math.round(28 - northFactor * 8)),
    };

    return {
      regionName: region.name,
      coords: region.coords,
      widthMeters,
      heightMeters,
      areaSqm,
      slope,
      altitude,
      aspect,
      topographyClass,
      windDir: region.windDir,
      windDeg: region.windDeg,
      windSpeed: region.windSpeed,
      summerAngle: region.summerAngle,
      winterAngle: region.winterAngle,
      forestCover,
      vegetationType: region.vegetationType,
      nearbyBuildings,
      shadowRisk: nearbyBuildings > 7 ? 'Orta-Yüksek' : nearbyBuildings > 4 ? 'Orta' : 'Düşük',
      viewScore,
      viewLabel: viewScore > 72 ? region.viewLabel : 'Kısmi Çevre Manzarası',
      sustainabilityScore,
      solarByDir,
    };
  }, [rect, region, regionId]);

  return (
    <section id="arazi-secimi" className="arch-section site-demo">
      <div className="arch-container">
        <div className="section-head clip-reveal">
          <div className="coord-badge">
            <MapPin size={13} />
            <span>ADIM 01 · OTOMATİK ARAZİ &amp; ÇEVRE ZEKÂSI</span>
          </div>
          <h2 className="section-title">
            Haritadan Kare Çizerek Parselini Seç,{' '}
            <span className="accent-text">İklim Verilerini Saniyede Çekelim</span>
          </h2>
          <p className="section-lead">
            Tıpkı masaüstünde mouse ile kareye alır gibi aşağıdaki haritada istediğin bölgeyi sürükleyip
            seç. Sistem eğimi, hakim rüzgar yönünü, yaz/kış güneş açılarını, bitki örtüsünü ve çevre
            yapıları anında analiz eder.
          </p>
        </div>

        {/* Örnek Bölge Seçicileri */}
        <div className="region-tabs" role="tablist" aria-label="Örnek arazi bölgeleri">
          {Object.values(REGIONS).map((r) => (
            <button
              key={r.id}
              type="button"
              role="tab"
              aria-selected={regionId === r.id}
              className={`region-tab ${regionId === r.id ? 'region-tab--active' : ''}`}
              onClick={() => handleSelectRegion(r.id)}
            >
              <strong>{r.name}</strong>
              <span>{r.coords} · {r.climateTag}</span>
            </button>
          ))}
        </div>

        <div className="site-demo__grid">
          {/* Sol: Etkileşimli Harita & Sürükle-Seç Karesi */}
          <div className="arch-card map-panel">
            <div className="map-panel__toolbar">
              <span className="mono-label">
                <MousePointer2 size={13} /> HARİTA ÜZERİNDE SÜRÜKLEYİP ALAN SEÇ
              </span>
              <span className="map-panel__coord">{analysis.coords}</span>
            </div>

            <div
              ref={mapRef}
              className={`topo-map topo-map--${regionId} ${isDragging ? 'topo-map--dragging' : ''}`}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              role="application"
              aria-label="Arazi seçimi için etkileşimli topografik harita"
            >
              {/* Stilize Uydu & Topografi SVG Katmanı */}
              <svg className="topo-map__svg" viewBox="0 0 600 420" preserveAspectRatio="none" aria-hidden="true">
                <defs>
                  <radialGradient id="forestGlow" cx="30%" cy="18%" r="55%">
                    <stop offset="0%" stopColor="var(--accent-eco)" stopOpacity="0.28" />
                    <stop offset="100%" stopColor="var(--accent-eco)" stopOpacity="0" />
                  </radialGradient>
                  <linearGradient id="viewCone" x1="50%" y1="45%" x2="50%" y2="100%">
                    <stop offset="0%" stopColor="var(--accent-wind)" stopOpacity="0.02" />
                    <stop offset="100%" stopColor="var(--accent-wind)" stopOpacity="0.26" />
                  </linearGradient>
                </defs>

                {/* Kuzey Orman / Bitki Örtüsü Bölgesi */}
                <rect x="0" y="0" width="600" height="230" fill="url(#forestGlow)" />
                {/* Güney Manzara / Kıyı Koridoru */}
                <polygon points="150,240 450,240 580,420 20,420" fill="url(#viewCone)" />

                {/* Eş Yükselti Kontur Eğrileri */}
                {[0, 1, 2, 3, 4, 5, 6].map((i) => (
                  <path
                    key={i}
                    d={`M-20 ${58 + i * 52} Q 160 ${22 + i * 48}, 310 ${66 + i * 49} T 620 ${44 + i * 54}`}
                    fill="none"
                    stroke="currentColor"
                    strokeOpacity={0.14 + (i % 2) * 0.08}
                    strokeWidth={i % 2 === 0 ? 1.3 : 0.9}
                  />
                ))}

                {/* Orman Ağaç Kümeleri (Kuzey-Batı) */}
                {[
                  [68, 52, 18], [104, 42, 22], [146, 58, 16], [198, 46, 20], [250, 62, 17],
                  [88, 92, 19], [134, 96, 15], [312, 48, 19], [362, 58, 16], [56, 128, 15],
                ].map(([cx, cy, r], idx) => (
                  <g key={idx} opacity={regionId === 'ankara' ? 0.35 : 0.72}>
                    <circle cx={cx} cy={cy} r={r} fill="var(--accent-eco)" fillOpacity="0.22" />
                    <circle cx={cx} cy={cy} r={r * 0.45} fill="var(--accent-eco)" fillOpacity="0.45" />
                  </g>
                ))}

                {/* Çevre Yapılar (Doğu-Güneydoğu Komşu Parseller) */}
                {[
                  [465, 118, 46, 28],
                  [518, 168, 40, 32],
                  [482, 228, 52, 30],
                  [532, 282, 38, 26],
                  [438, 174, 34, 24],
                ].map(([x, y, w, h], idx) => (
                  <g key={idx} opacity={regionId === 'ankara' ? 0.9 : 0.55}>
                    <rect x={x + 5} y={y + 6} width={w} height={h} rx="2" fill="rgba(0,0,0,0.3)" />
                    <rect
                      x={x}
                      y={y}
                      width={w}
                      height={h}
                      rx="2"
                      fill="var(--bg-surface-2)"
                      stroke="var(--border-strong)"
                      strokeWidth="1.2"
                    />
                  </g>
                ))}

                {/* Erişim Yolu */}
                <path
                  d="M 412 0 C 392 140, 444 260, 408 420"
                  fill="none"
                  stroke="var(--text-muted)"
                  strokeOpacity="0.35"
                  strokeWidth="8"
                />
                <path
                  d="M 412 0 C 392 140, 444 260, 408 420"
                  fill="none"
                  stroke="var(--accent-solar)"
                  strokeOpacity="0.45"
                  strokeWidth="1.2"
                  strokeDasharray="7 7"
                />

                {/* Hakim Rüzgar Vektörleri */}
                <g className="topo-map__wind">
                  <path d="M510 38 L446 78" stroke="var(--accent-wind)" strokeWidth="2" strokeDasharray="6 4" />
                  <path d="M538 72 L474 112" stroke="var(--accent-wind)" strokeWidth="2" strokeDasharray="6 4" />
                </g>
              </svg>

              {/* Harita Bölge Etiketleri */}
              <span className="map-tag map-tag--forest">
                <Trees size={12} /> Orman &amp; Bitki Örtüsü
              </span>
              <span className="map-tag map-tag--buildings">
                <Building2 size={12} /> Çevre Yapılar
              </span>
              <span className="map-tag map-tag--view">
                <Eye size={12} /> Güney Manzara Hattı
              </span>

              {/* Windows Masaüstü Tarzı Sürüklenebilir Seçim Karesi */}
              <div
                className="selection-marquee"
                style={{
                  left: `${rect.x}%`,
                  top: `${rect.y}%`,
                  width: `${rect.w}%`,
                  height: `${rect.h}%`,
                }}
              >
                <span className="marquee-handle marquee-handle--tl" />
                <span className="marquee-handle marquee-handle--tr" />
                <span className="marquee-handle marquee-handle--bl" />
                <span className="marquee-handle marquee-handle--br" />
                <div className="selection-marquee__label">
                  {analysis.widthMeters}m × {analysis.heightMeters}m · {analysis.areaSqm} m²
                </div>
              </div>
            </div>

            <div className="map-panel__footer">
              <span>
                <strong>İpucu:</strong> Kuzeye yaklaşırsan orman &amp; eğim artar; güneye çekersen manzara
                skoru yükselir.
              </span>
              <a
                href="#bina-simulatoru"
                className="arch-btn arch-btn--ghost arch-btn--sm"
                onClick={() => onApplySite?.(analysis)}
              >
                <span>Verileri Simülatöre Aktar</span>
                <ArrowDownRight size={14} />
              </a>
            </div>
          </div>

          {/* Sağ: Otomatik Çekilen Çevresel Analiz Sonuçları */}
          <div className="analysis-stack">
            {/* Üst Özet: Sürdürülebilirlik Skoru + Topografi */}
            <div className="arch-card analysis-hero-card">
              <div
                className="conic-gauge"
                style={{
                  '--ring-percent': `${analysis.sustainabilityScore}%`,
                  '--gauge-color':
                    analysis.sustainabilityScore >= 82 ? 'var(--accent-eco)' : 'var(--accent-solar)',
                }}
              >
                <div className="conic-gauge__inner">
                  <span className="conic-gauge__value">{analysis.sustainabilityScore}</span>
                  <span className="conic-gauge__unit">/ 100 SKOR</span>
                </div>
              </div>

              <div className="analysis-hero-card__copy">
                <span className="mono-label">MODERN SÜRDÜRÜLEBİLİRLİK ORANI</span>
                <h3>{analysis.regionName}</h3>
                <p>
                  Seçilen <strong>{analysis.areaSqm} m²</strong> parsel için ideal cephe yönelimi{' '}
                  <strong>{analysis.aspect}</strong>. {analysis.topographyClass}.
                </p>
                <div className="analysis-chips">
                  <span>
                    <Mountain size={13} /> Eğim %{analysis.slope}
                  </span>
                  <span>Rakım {analysis.altitude} m</span>
                </div>
              </div>
            </div>

            {/* Rüzgar Gülü & Güneş Açıları Yan Yana */}
            <div className="analysis-dual">
              <div className="arch-card mini-telemetry">
                <div className="mini-telemetry__head">
                  <span className="mono-label">
                    <Wind size={13} /> HAKİM RÜZGAR YÖNÜ
                  </span>
                </div>
                <div className="wind-rose-wrap">
                  <div className="wind-rose" aria-hidden="true">
                    <span className="wind-rose__dir wind-rose__dir--n">K</span>
                    <span className="wind-rose__dir wind-rose__dir--e">D</span>
                    <span className="wind-rose__dir wind-rose__dir--s">G</span>
                    <span className="wind-rose__dir wind-rose__dir--w">B</span>
                    <div
                      className="wind-rose__needle"
                      style={{ transform: `rotate(${analysis.windDeg}deg)` }}
                    />
                  </div>
                  <div className="wind-rose__meta">
                    <strong>{analysis.windDir}</strong>
                    <span>Ort. {analysis.windSpeed} km/sa</span>
                    <small>Çapraz havalandırmaya uygun</small>
                  </div>
                </div>
              </div>

              <div className="arch-card mini-telemetry">
                <div className="mini-telemetry__head">
                  <span className="mono-label">
                    <Sun size={13} /> YAZ &amp; KIŞ GÜNEŞ AÇILARI
                  </span>
                </div>
                <div className="solar-angles">
                  <div className="solar-angle-pill">
                    <span>Yaz (21 Haz)</span>
                    <strong>{analysis.summerAngle}°</strong>
                  </div>
                  <div className="solar-angle-pill solar-angle-pill--winter">
                    <span>Kış (21 Ara)</span>
                    <strong>{analysis.winterAngle}°</strong>
                  </div>
                </div>
                <div className="dir-bars">
                  {[
                    ['Güney', analysis.solarByDir.guney],
                    ['Doğu', analysis.solarByDir.dogu],
                    ['Batı', analysis.solarByDir.bati],
                    ['Kuzey', analysis.solarByDir.kuzey],
                  ].map(([label, val]) => (
                    <div key={label} className="dir-bar">
                      <span>{label}</span>
                      <div className="dir-bar__track">
                        <i style={{ width: `${val}%` }} />
                      </div>
                      <b>%{val}</b>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* 4 Çevresel Bağlam Kartı: Manzara, Orman/Bitki, Çevre Binalar, Topografi */}
            <div className="context-grid">
              <div className="arch-card context-tile">
                <Eye size={17} className="context-tile__icon" />
                <span className="mono-label">Manzara Analizi</span>
                <strong>%{analysis.viewScore} Açıklık</strong>
                <small>{analysis.viewLabel}</small>
              </div>
              <div className="arch-card context-tile">
                <Trees size={17} className="context-tile__icon context-tile__icon--eco" />
                <span className="mono-label">Orman &amp; Bitki Örtüsü</span>
                <strong>%{analysis.forestCover} Yeşil Doku</strong>
                <small>{analysis.vegetationType}</small>
              </div>
              <div className="arch-card context-tile">
                <Building2 size={17} className="context-tile__icon context-tile__icon--wind" />
                <span className="mono-label">Çevredeki Binalar</span>
                <strong>{analysis.nearbyBuildings} Yapı · Gölge {analysis.shadowRisk}</strong>
                <small>150 m yarıçap taraması</small>
              </div>
              <div className="arch-card context-tile">
                <Compass size={17} className="context-tile__icon" />
                <span className="mono-label">Topografi &amp; Yönelim</span>
                <strong>%{analysis.slope} Eğim</strong>
                <small>{analysis.aspect}</small>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
