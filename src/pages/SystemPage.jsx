import { useMemo, useState } from 'react';
import { ArrowUpRight, Layers, Sun, Thermometer } from 'lucide-react';
import { CLADDING_OPTIONS, FLOOR_PLANS, WALL_LAYERS } from '../data/solaformData';

const SUN_PRESETS = [
  { id: 'summer', label: 'Yaz Gündönümü · 21 Haz', deg: 72.7 },
  { id: 'equinox', label: 'Ekinoks · 21 Mar / 23 Eyl', deg: 49.3 },
  { id: 'winter', label: 'Kış Gündönümü · 21 Ara', deg: 25.8 },
];

/**
 * Sistem — Biyoklimatik Mühendislik Sayfası
 * 1. İleri CSS 3D İzometrik 5 Katmanlı Duvar Müfettişi + Dış Kaplama Değiştirici
 * 2. Canlı Yaz ↔ Kış Güneş Açısı & 155cm Saçak Kesit Simülatörü
 * 3. İnteraktif 4+1 Dubleks Mimari Kat Planları (Zemin Kat / Üst Kat)
 */
export default function SystemPage({ onNavigate }) {
  const [activeLayerId, setActiveLayerId] = useState('cladding');
  const [claddingId, setCladdingId] = useState('cedar');
  const [sunDeg, setSunDeg] = useState(72.7);
  const [floorKey, setFloorKey] = useState('ground');
  const [activeRoomId, setActiveRoomId] = useState('living');

  const selectedCladding =
    CLADDING_OPTIONS.find((c) => c.id === claddingId) || CLADDING_OPTIONS[0];

  const wallLayersWithCladding = useMemo(
    () =>
      WALL_LAYERS.map((layer) =>
        layer.id === 'cladding'
          ? {
              ...layer,
              name: selectedCladding.name,
              thicknessMm: selectedCladding.thicknessMm,
              lambda: `${selectedCladding.lambda} W/mK`,
              detail: selectedCladding.note,
              faceColor: selectedCladding.faceColor,
              sideColor: selectedCladding.sideColor,
            }
          : layer
      ),
    [selectedCladding]
  );

  const activeLayer =
    wallLayersWithCladding.find((l) => l.id === activeLayerId) ||
    wallLayersWithCladding[0];

  const totalThicknessCm = useMemo(() => {
    const mm = wallLayersWithCladding.reduce((acc, l) => acc + l.thicknessMm, 0);
    return (mm / 10).toFixed(1);
  }, [wallLayersWithCladding]);

  // Güneş açısına göre gerçek saçak gölge geometrisi (SVG ölçeği: 1m = 36px)
  // Ev Güney Cephesi X = 350, Zemin Kat Camı Y = 178..278 (h = 2.78m), Saçak ucu X = 406 (1.55m çıkma), Y = 96 (6.66m kot)
  const solarCalc = useMemo(() => {
    const rad = (sunDeg * Math.PI) / 180;
    const tanA = Math.tan(rad);

    // Gerçek mimari ölçüler (metre)
    const eaveOut = 1.55;
    const eaveH = 6.28; // Zemin döşemesinden saçak ucuna yükseklik (6.66 - 0.38)
    const upperGlassTop = 5.80;
    const groundGlassTop = 2.82;
    const midCorniceOut = 0.62;
    const midCorniceH = 3.24;

    // Saçak ucunun üst kat cephesine gölge düşürdüğü yükseklik
    const shadowDropUpper = eaveOut * tanA;
    const upperSunTop = Math.max(0, eaveH - shadowDropUpper);

    // Zemin kat camını koruyan ara silme + saçak gölgesi
    const groundDrop = Math.max(midCorniceOut * tanA, (eaveOut * tanA) - (eaveH - midCorniceH));
    const glassLitHeight = Math.max(0, Math.min(groundGlassTop, midCorniceH - groundDrop));
    const shadingPct = Math.round(
      Math.min(96, Math.max(12, ((groundGlassTop - glassLitHeight) / groundGlassTop) * 100))
    );

    // Kışın güneş ışınının salon zemininde ulaştığı derinlik (metre)
    const floorReachM =
      glassLitHeight > 0.12
        ? Math.min(5.2, Math.max(0, glassLitHeight / Math.max(0.35, tanA)))
        : 0;

    // SVG koordinatları: Zemin = y:310, Güney cephesi = x:350, 1m = 34px
    const S = 34;
    const floorY = 310;
    const wallX = 350;
    const eaveTipX = wallX + eaveOut * S; // 402.7
    const eaveTipY = floorY - eaveH * S; // 96.5
    const midTipX = wallX + midCorniceOut * S; // 371.1
    const midTipY = floorY - midCorniceH * S; // 199.8

    // Güneş diski konumu (sağ üst yay üzerinde)
    const sunCx = wallX + 185 * Math.cos(rad);
    const sunCy = Math.max(36, 230 - 190 * Math.sin(rad));

    // Güneş yön vektörü (sağ-üstten sol-alta: dx < 0, dy > 0)
    const dx = -Math.cos(rad);
    const dy = Math.sin(rad);

    // Işın 1: Saçak ucuna çarpıp duran yaz/ekinoks sınırı
    const ray1Start = { x: eaveTipX - dx * 150, y: eaveTipY - dy * 150 };
    // Saçak ucundan devam ederse zemine/duvara çarpacağı nokta
    const tFloor1 = (floorY - eaveTipY) / dy;
    const hitX1 = eaveTipX + dx * tFloor1;

    // Işın 2: Ara silmenin hemen altından salona süzülen ışın
    const ray2EntryY = Math.min(floorY - 12, midTipY + 8);
    const ray2Start = { x: midTipX - dx * 150, y: ray2EntryY - dy * 150 };
    const tFloor2 = (floorY - ray2EntryY) / dy;
    const hitX2 = Math.max(122, midTipX + dx * tFloor2);

    // Işın 3: Zemin camının ortasından giren alt ışın
    const ray3EntryY = floorY - 58;
    const ray3Start = { x: wallX + 4 - dx * 150, y: ray3EntryY - dy * 150 };
    const tFloor3 = (floorY - ray3EntryY) / dy;
    const hitX3 = Math.max(122, wallX + 4 + dx * tFloor3);

    const isSummer = sunDeg >= 60;
    const isWinter = sunDeg <= 36;
    const seasonLabel = isSummer
      ? 'Yaz Koruması Aktif'
      : isWinter
        ? 'Pasif Kış Isıtması Aktif'
        : 'Dengeli Mevsim Geçişi';
    const rayColor = isSummer ? '#f2b857' : isWinter ? '#7ec3ff' : '#e6b873';

    return {
      shadingPct,
      floorReachM: floorReachM.toFixed(1),
      upperSunTop: upperSunTop.toFixed(1),
      seasonLabel,
      rayColor,
      isSummer,
      isWinter,
      sunCx,
      sunCy,
      eaveTipX,
      eaveTipY,
      midTipX,
      midTipY,
      floorY,
      wallX,
      ray1Start,
      hitX1: Math.max(122, hitX1),
      ray2Start,
      ray2EntryY,
      hitX2,
      ray3Start,
      ray3EntryY,
      hitX3,
      floorLitWidth: Math.max(0, wallX - hitX2),
    };
  }, [sunDeg]);

  const activePlan = FLOOR_PLANS[floorKey];
  const activeRoom =
    activePlan.rooms.find((r) => r.id === activeRoomId) || activePlan.rooms[0];

  const handleFloorChange = (nextKey) => {
    setFloorKey(nextKey);
    setActiveRoomId(FLOOR_PLANS[nextKey].rooms[0].id);
  };

  return (
    <article className="sf-page sf-page--system">
      {/* Editorial Hero */}
      <header className="sf-hero">
        <span className="sf-eyebrow">BİYOKLİMATİK MÜHENDİSLİK</span>
        <h1 className="sf-display">
          Sadece güzel değil.
          <br />
          <span>İklime göre hesaplandı.</span>
        </h1>
        <p className="sf-lead">
          SolaForm yapıları tek bir duvar kesitinden çatı saçağının milimetresine kadar ısı fiziği, güneş geometrisi ve doğal hava akışıyla kurgulanır.
        </p>

        <div className="sf-kpi-strip">
          <div className="sf-kpi">
            <strong>5 Katman</strong>
            <span>Nefes alan {totalThicknessCm} cm kabuk</span>
          </div>
          <div className="sf-kpi">
            <strong>{selectedCladding.uValue}</strong>
            <span>Duvar ısıl geçirgenlik</span>
          </div>
          <div className="sf-kpi">
            <strong>155 cm</strong>
            <span>Güneş kontrollü saçak</span>
          </div>
          <div className="sf-kpi">
            <strong>%44 – %58</strong>
            <span>Pasif enerji tasarrufu</span>
          </div>
        </div>
      </header>

      {/* MODÜL 1: İLERİ CSS 3D İZOMETRİK 5 KATMANLI DUVAR MÜFETTİŞİ */}
      <section className="sf-section" aria-labelledby="wall-inspector-title">
        <div className="sf-section__head">
          <div>
            <span className="sf-eyebrow">01 · KATMANLI YAPI KABUĞU</span>
            <h2 id="wall-inspector-title" className="sf-h2">
              Her katman tek bir amaç için.
            </h2>
          </div>

          <div className="cladding-picker" role="radiogroup" aria-label="Dış cephe malzemesi">
            {CLADDING_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={opt.id === claddingId}
                className={`cladding-pill ${opt.id === claddingId ? 'is-active' : ''}`}
                onClick={() => {
                  setCladdingId(opt.id);
                  setActiveLayerId('cladding');
                }}
              >
                <span className="cladding-pill__swatch" style={{ background: opt.swatch }} />
                <span>{opt.short}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="wall-studio">
          {/* Saf İleri CSS 3D İzometrik Katman Yığını */}
          <div className="wall-iso-stage">
            <div className="wall-iso-stack" role="list" aria-label="5 duvar katmanı 3B kesiti">
              {wallLayersWithCladding.map((layer, idx) => {
                const isSelected = layer.id === activeLayer.id;
                return (
                  <button
                    key={layer.id}
                    type="button"
                    className={`wall-iso-slab ${isSelected ? 'is-selected' : ''}`}
                    style={{
                      '--slab-idx': idx,
                      '--slab-z': `${(4 - idx) * 34}px`,
                      '--slab-face': layer.faceColor,
                      '--slab-side': layer.sideColor,
                      '--slab-thick': `${Math.max(14, Math.round(layer.thicknessMm * 0.22))}px`,
                    }}
                    onMouseEnter={() => setActiveLayerId(layer.id)}
                    onFocus={() => setActiveLayerId(layer.id)}
                    onClick={() => setActiveLayerId(layer.id)}
                    aria-pressed={isSelected}
                  >
                    <span className="wall-iso-slab__front">
                      <span className="wall-iso-slab__num">{layer.index}</span>
                      <span className="wall-iso-slab__name">{layer.name}</span>
                      <span className="wall-iso-slab__mm">{layer.thicknessMm} mm</span>
                    </span>
                    <span className="wall-iso-slab__edge-right" aria-hidden="true" />
                    <span className="wall-iso-slab__edge-top" aria-hidden="true" />
                  </button>
                );
              })}
            </div>
            <div className="wall-iso-legend">
              <span>DIŞ CEPHE ←</span>
              <span>Toplam {totalThicknessCm} cm · U = {selectedCladding.uValue}</span>
              <span>→ İÇ MEKÂN</span>
            </div>
          </div>

          {/* Sağ: Katman Listesi & Teknik Detay */}
          <div className="wall-inspector">
            <div className="wall-inspector__list">
              {wallLayersWithCladding.map((layer) => {
                const isSelected = layer.id === activeLayer.id;
                return (
                  <button
                    key={layer.id}
                    type="button"
                    className={`wall-row ${isSelected ? 'is-selected' : ''}`}
                    onClick={() => setActiveLayerId(layer.id)}
                    onMouseEnter={() => setActiveLayerId(layer.id)}
                  >
                    <span className="wall-row__num">{layer.index}</span>
                    <span className="wall-row__info">
                      <strong>{layer.name}</strong>
                      <em>{layer.role}</em>
                    </span>
                    <span className="wall-row__mm">{layer.thicknessMm} mm</span>
                  </button>
                );
              })}
            </div>

            <div className="wall-detail-card" aria-live="polite">
              <div className="wall-detail-card__head">
                <Layers size={15} strokeWidth={1.75} />
                <span>
                  KATMAN {activeLayer.index} · {activeLayer.thicknessMm} MM · λ {activeLayer.lambda}
                </span>
              </div>
              <h3>{activeLayer.name}</h3>
              <p>{activeLayer.detail}</p>
            </div>
          </div>
        </div>
      </section>

      {/* MODÜL 2: CANLI YAZ ↔ KIŞ GÜNEŞ AÇISI & SAÇAK KESİT SİMÜLATÖRÜ */}
      <section className="sf-section" aria-labelledby="solar-sim-title">
        <div className="sf-section__head">
          <div>
            <span className="sf-eyebrow">02 · GÜNEŞ GEOMETRİSİ & SAÇAK</span>
            <h2 id="solar-sim-title" className="sf-h2">
              Yazın gölgeleyen, kışın ısıtan geometri.
            </h2>
          </div>

          <div className="solar-presets">
            {SUN_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className={`sf-chip ${Math.abs(sunDeg - preset.deg) < 1.2 ? 'is-active' : ''}`}
                onClick={() => setSunDeg(preset.deg)}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        <div className="solar-lab">
          <div className="solar-lab__canvas">
            <svg
              viewBox="0 0 600 350"
              className="solar-svg"
              role="img"
              aria-label={`Güneş açısı ${sunDeg.toFixed(1)} derece kesit diyagramı`}
            >
              <defs>
                <linearGradient id="sunRayGrad" x1="1" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={solarCalc.rayColor} stopOpacity="0.62" />
                  <stop offset="100%" stopColor={solarCalc.rayColor} stopOpacity="0.06" />
                </linearGradient>
                <radialGradient id="sunOrbGrad" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#fff7e2" stopOpacity="1" />
                  <stop offset="45%" stopColor={solarCalc.rayColor} stopOpacity="0.88" />
                  <stop offset="100%" stopColor={solarCalc.rayColor} stopOpacity="0" />
                </radialGradient>
              </defs>

              {/* Zemin çizgisi */}
              <line x1="36" y1={solarCalc.floorY} x2="564" y2={solarCalc.floorY} className="solar-svg__ground" />

              {/* Güneş yörüngesi kesikli yay */}
              <path
                d="M 350 40 A 190 190 0 0 1 535 230"
                fill="none"
                className="solar-svg__arc"
              />

              {/* Evin Mimari Kesiti (Zemin + Üst Kat + 155cm Kırma Çatı) */}
              {/* Bina ana gövdesi */}
              <rect x="118" y="102" width="232" height="208" className="solar-svg__house" />
              {/* Ara kat döşemesi & konsol silme */}
              <rect x="118" y="196" width="253" height="10" className="solar-svg__slab" />
              {/* Zemin kat güney cam açıklığı */}
              <rect x="345" y="208" width="7" height="100" className="solar-svg__glass" />
              {/* Üst kat balkon & ebeveyn camı */}
              <rect x="345" y="114" width="7" height="80" className="solar-svg__glass" />
              {/* Kırma Kenet Çatı + 155 cm Geniş Saçak */}
              <polygon
                points="68,102 234,36 404,102 404,95 234,29 68,95"
                className="solar-svg__roof"
              />
              {/* Salon içi pasif ısınma zemin bandı (kışın parlar!) */}
              {solarCalc.floorLitWidth > 8 && (
                <rect
                  x={solarCalc.wallX - solarCalc.floorLitWidth}
                  y={solarCalc.floorY - 5}
                  width={solarCalc.floorLitWidth}
                  height="5"
                  fill={solarCalc.rayColor}
                  opacity={solarCalc.isSummer ? 0.15 : 0.78}
                  rx="2"
                />
              )}

              {/* Volümetrik Güneş Huzmeleri */}
              {/* Üst saçak engelleme / süzülme ışını */}
              <line
                x1={solarCalc.ray1Start.x}
                y1={solarCalc.ray1Start.y}
                x2={solarCalc.isSummer ? solarCalc.eaveTipX : solarCalc.hitX1}
                y2={solarCalc.isSummer ? solarCalc.eaveTipY : solarCalc.floorY}
                stroke={solarCalc.rayColor}
                strokeWidth="2.2"
                strokeOpacity="0.88"
              />
              {solarCalc.isSummer && (
                <circle
                  cx={solarCalc.eaveTipX}
                  cy={solarCalc.eaveTipY}
                  r="11"
                  fill={solarCalc.rayColor}
                  opacity="0.34"
                />
              )}

              {/* Salona giren güneş huzme konisi (yazın saçakta kesilir, kışın içeri dolar!) */}
              {!solarCalc.isSummer && (
                <polygon
                  points={`${solarCalc.ray2Start.x},${solarCalc.ray2Start.y} ${solarCalc.ray3Start.x},${solarCalc.ray3Start.y} ${solarCalc.hitX3},${solarCalc.floorY} ${solarCalc.hitX2},${solarCalc.floorY}`}
                  fill="url(#sunRayGrad)"
                />
              )}
              <line
                x1={solarCalc.ray2Start.x}
                y1={solarCalc.ray2Start.y}
                x2={solarCalc.isSummer ? solarCalc.midTipX : solarCalc.hitX2}
                y2={solarCalc.isSummer ? solarCalc.midTipY : solarCalc.floorY}
                stroke={solarCalc.rayColor}
                strokeWidth="1.6"
                strokeDasharray={solarCalc.isSummer ? '4 4' : 'none'}
                strokeOpacity="0.8"
              />

              {/* Güneş diski */}
              <circle cx={solarCalc.sunCx} cy={solarCalc.sunCy} r="24" fill="url(#sunOrbGrad)" />
              <circle cx={solarCalc.sunCx} cy={solarCalc.sunCy} r="7.5" fill="#fffaf0" />

              {/* Ölçü etiketleri */}
              <text x="150" y="266" className="solar-svg__label">SALON (ZEMİN KAT)</text>
              <text x="150" y="160" className="solar-svg__label">EBEVEYN SÜİTİ (ÜST KAT)</text>
              <text x="364" y="84" className="solar-svg__callout">155 cm Saçak</text>
              <text x={solarCalc.sunCx - 24} y={solarCalc.sunCy - 24} className="solar-svg__angle">
                {sunDeg.toFixed(1)}°
              </text>
            </svg>
          </div>

          <div className="solar-lab__controls">
            <div className="solar-slider-row">
              <div className="solar-slider-row__meta">
                <span>
                  <Sun size={14} strokeWidth={1.8} /> Güneş Yükseklik Açısı
                </span>
                <strong>{sunDeg.toFixed(1)}°</strong>
              </div>
              <input
                type="range"
                min="24"
                max="76"
                step="0.5"
                value={sunDeg}
                onChange={(e) => setSunDeg(Number(e.target.value))}
                className="sf-range"
                aria-label="Güneş yükseklik açısı derece"
              />
              <div className="solar-slider-row__ends">
                <span>21 Aralık (24°)</span>
                <span>Ekinoks (49°)</span>
                <span>21 Haziran (76°)</span>
              </div>
            </div>

            <div className="solar-readout">
              <div>
                <span>Durum</span>
                <strong style={{ color: solarCalc.rayColor }}>{solarCalc.seasonLabel}</strong>
              </div>
              <div>
                <span>Cephe Gölgeleme</span>
                <strong>%{solarCalc.shadingPct}</strong>
              </div>
              <div>
                <span>Salon Işık Derinliği</span>
                <strong>{solarCalc.floorReachM} m</strong>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* MODÜL 3: İNTERAKTİF 4+1 DUBLEKS KAT PLANLARI */}
      <section className="sf-section" aria-labelledby="floorplan-title">
        <div className="sf-section__head">
          <div>
            <span className="sf-eyebrow">03 · 4+1 DUBLEKS MİMARİ PLAN</span>
            <h2 id="floorplan-title" className="sf-h2">
              Her metrekare ışık ve rüzgârla yerleşti.
            </h2>
          </div>

          <div className="floor-toggle" role="tablist" aria-label="Kat seçimi">
            {['ground', 'upper'].map((key) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={floorKey === key}
                className={`sf-chip ${floorKey === key ? 'is-active' : ''}`}
                onClick={() => handleFloorChange(key)}
              >
                {FLOOR_PLANS[key].label} · {FLOOR_PLANS[key].elevation}
              </button>
            ))}
          </div>
        </div>

        <div className="plan-grid">
          <div className="plan-canvas-card">
            <div className="plan-canvas-card__bar">
              <span>{activePlan.label} · {activePlan.area}</span>
              <span>{activePlan.ceiling}</span>
            </div>

            <svg viewBox="0 0 480 424" className="plan-svg" role="img" aria-label={`${activePlan.label} mimari planı`}>
              {/* Pusula */}
              <g className="plan-svg__compass" transform="translate(448, 22)">
                <text x="0" y="0" textAnchor="middle">K</text>
                <line x1="0" y1="5" x2="0" y2="17" />
              </g>

              {activePlan.rooms.map((room) => {
                const isSelected = room.id === activeRoom.id;
                const { x, y, w, h } = room.rect;
                return (
                  <g
                    key={room.id}
                    className={`plan-room ${isSelected ? 'is-selected' : ''} ${room.isOutdoor ? 'is-outdoor' : ''} ${room.isVoid ? 'is-void' : ''}`}
                    onMouseEnter={() => setActiveRoomId(room.id)}
                    onClick={() => setActiveRoomId(room.id)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setActiveRoomId(room.id);
                      }
                    }}
                    aria-label={`${room.name} (${room.area})`}
                  >
                    <rect x={x} y={y} width={w} height={h} rx="6" />
                    <text x={x + w / 2} y={y + h / 2 - 4} textAnchor="middle" className="plan-room__name">
                      {room.name}
                    </text>
                    <text x={x + w / 2} y={y + h / 2 + 14} textAnchor="middle" className="plan-room__area">
                      {room.area}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          <div className="plan-inspector">
            <div className="plan-room-pills">
              {activePlan.rooms.map((room) => (
                <button
                  key={room.id}
                  type="button"
                  className={`plan-pill ${room.id === activeRoom.id ? 'is-active' : ''}`}
                  onClick={() => setActiveRoomId(room.id)}
                >
                  <span>{room.name}</span>
                  <em>{room.area}</em>
                </button>
              ))}
            </div>

            <div className="plan-detail" aria-live="polite">
              <div className="plan-detail__meta">
                <span><Thermometer size={13} strokeWidth={1.75} /> {activeRoom.aspect}</span>
                <span>{activeRoom.area}</span>
              </div>
              <h3>{activeRoom.name}</h3>
              <p>{activeRoom.note}</p>

              <div className="plan-detail__cta">
                <button
                  type="button"
                  className="sf-btn sf-btn--primary"
                  onClick={() => onNavigate('tipolojiler')}
                >
                  <span>5 İklim Tipolojisini Gör</span>
                  <ArrowUpRight size={15} strokeWidth={1.9} />
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>
    </article>
  );
}
