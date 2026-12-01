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
              texture: selectedCladding.texture,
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
                <span
                  className="cladding-pill__swatch"
                  style={{ backgroundImage: `url("${opt.texture}")` }}
                />
                <span>{opt.short}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="wall-studio">
          {/* Saf İleri CSS 3D İzometrik Cycles PBR Kabartmalı Katman Yığını */}
          <div className="wall-iso-stage">
            <div className="wall-iso-stack" role="list" aria-label="5 duvar katmanı 3B PBR kesiti">
              {wallLayersWithCladding.map((layer, idx) => {
                const isSelected = layer.id === activeLayer.id;
                return (
                  <button
                    key={layer.id}
                    type="button"
                    className={`wall-iso-slab ${isSelected ? 'is-selected' : ''}`}
                    style={{
                      '--slab-idx': idx,
                      '--slab-z': `${(4 - idx) * 38}px`,
                      '--slab-tex': `url("${layer.texture}")`,
                      '--slab-face': layer.faceColor,
                      '--slab-side': layer.sideColor,
                      '--slab-thick': `${Math.max(15, Math.round(layer.thicknessMm * 0.24))}px`,
                    }}
                    onMouseEnter={() => setActiveLayerId(layer.id)}
                    onFocus={() => setActiveLayerId(layer.id)}
                    onClick={() => setActiveLayerId(layer.id)}
                    aria-pressed={isSelected}
                    aria-label={`${layer.index} · ${layer.name} (${layer.thicknessMm} mm)`}
                    title={`${layer.index} · ${layer.name} (${layer.thicknessMm} mm)`}
                  >
                    <span className="wall-iso-slab__front">
                      <span className="wall-iso-slab__badge">{layer.index}</span>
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
                    <span
                      className="wall-row__thumb"
                      style={{ backgroundImage: `url("${layer.texture}")` }}
                      aria-hidden="true"
                    >
                      <span>{layer.index}</span>
                    </span>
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
              <div className="wall-detail-card__layout">
                <div
                  className="wall-detail-card__swatch"
                  style={{ backgroundImage: `url("${activeLayer.texture}")` }}
                  aria-hidden="true"
                />
                <div className="wall-detail-card__body">
                  <div className="wall-detail-card__head">
                    <Layers size={14} strokeWidth={1.75} />
                    <span>
                      KATMAN {activeLayer.index} · {activeLayer.thicknessMm} MM · λ {activeLayer.lambda}
                    </span>
                  </div>
                  <h3>{activeLayer.name}</h3>
                  <p>{activeLayer.detail}</p>
                </div>
              </div>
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
              aria-label={`Güneş açısı ${sunDeg.toFixed(1)} derece mimari ev kesiti diyagramı`}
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

                {/* Mimari iç mekân sıcak 2700K atmosfer gradyanları */}
                <linearGradient id="roomGlowUpper" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--sec-warm-glow)" stopOpacity="0.24" />
                  <stop offset="60%" stopColor="var(--sec-interior-top)" stopOpacity="0.92" />
                  <stop offset="100%" stopColor="var(--sec-interior-bot)" stopOpacity="1" />
                </linearGradient>
                <linearGradient id="roomGlowGround" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--sec-warm-glow)" stopOpacity="0.22" />
                  <stop offset="55%" stopColor="var(--sec-interior-top)" stopOpacity="0.94" />
                  <stop offset="100%" stopColor="var(--sec-interior-bot)" stopOpacity="1" />
                </linearGradient>
                <radialGradient id="lampHalo" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#ffdca8" stopOpacity="0.85" />
                  <stop offset="42%" stopColor="#f2b857" stopOpacity="0.28" />
                  <stop offset="100%" stopColor="#f2b857" stopOpacity="0" />
                </radialGradient>
                <radialGradient id="hearthGlow" cx="50%" cy="60%" r="55%">
                  <stop offset="0%" stopColor="#ffbe68" stopOpacity="0.95" />
                  <stop offset="45%" stopColor="#e87a30" stopOpacity="0.35" />
                  <stop offset="100%" stopColor="#e87a30" stopOpacity="0" />
                </radialGradient>
                <linearGradient id="glassLowE" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#b8e0ff" stopOpacity="0.62" />
                  <stop offset="50%" stopColor="#6eb4ea" stopOpacity="0.34" />
                  <stop offset="100%" stopColor="#9cd3ff" stopOpacity="0.56" />
                </linearGradient>
                <linearGradient id="poolWaterGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#6eb6e6" stopOpacity="0.88" />
                  <stop offset="100%" stopColor="#1e496b" stopOpacity="0.94" />
                </linearGradient>
                <linearGradient id="roofZincGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--sec-roof-top)" />
                  <stop offset="100%" stopColor="var(--sec-roof-bot)" />
                </linearGradient>
                <linearGradient id="cedarGrad" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="#6a3b20" />
                  <stop offset="50%" stopColor="#854e2c" />
                  <stop offset="100%" stopColor="#5c321a" />
                </linearGradient>
                <linearGradient id="soffitCone" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#ffdba2" stopOpacity="0.46" />
                  <stop offset="100%" stopColor="#ffdba2" stopOpacity="0" />
                </linearGradient>
                <pattern id="earthHatch" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(-42)">
                  <line x1="0" y1="0" x2="0" y2="9" stroke="var(--sec-earth-line)" strokeWidth="0.9" />
                </pattern>
              </defs>

              {/* Toprak kesit taraması & zemin hattı */}
              <rect x="34" y={solarCalc.floorY} width="532" height="34" fill="url(#earthHatch)" opacity="0.65" />
              <line x1="34" y1={solarCalc.floorY} x2="566" y2={solarCalc.floorY} className="solar-svg__ground" />

              {/* Güneş yörüngesi kesikli yay */}
              <path
                d="M 350 40 A 190 190 0 0 1 535 230"
                fill="none"
                className="solar-svg__arc"
              />

              {/* ============================================================
                  YÜKSEK DETAYLI SOLAFORM 4+1 DUBLEKS MİMARİ YAN KESİTİ
                  (Zemin = y:310, Güney Cam = x:350, Saçak Ucu = 402.7, 96.5)
                 ============================================================ */}
              <g className="solar-house-arch">
                {/* 1. Bazalt Betonarme Temel Plağı & Sürekli Temel Pabuçları */}
                <path
                  d="M 106 310 L 354 310 L 354 322 L 348 322 L 348 333 L 330 333 L 330 322 L 130 322 L 130 333 L 112 333 L 112 322 L 106 322 Z"
                  className="solar-svg__foundation"
                />

                {/* 2. Dış Güney Teras, Tik Ahşap Güverte, Ayna Havuz & Zeytin Ağacı */}
                {/* Tik ahşap teras güvertesi */}
                <rect x="352" y="307" width="88" height="5.5" rx="1" fill="#8b5d38" />
                <line x1="352" y1="307.5" x2="440" y2="307.5" stroke="#b98657" strokeWidth="0.8" opacity="0.7" />
                <rect x="352" y="312.5" width="88" height="3.5" className="solar-svg__foundation" />
                {/* Teras cam korkuluk */}
                <rect x="433" y="286" width="3.2" height="21" fill="url(#glassLowE)" stroke="var(--sec-frame)" strokeWidth="0.7" />
                <line x1="431.5" y1="286" x2="437.5" y2="286" stroke="var(--sec-frame)" strokeWidth="1.5" />
                {/* Bazalt gömme yansıma havuzu */}
                <rect x="440" y="309.5" width="60" height="15.5" rx="1.5" className="solar-svg__foundation" />
                <rect x="443.5" y="312" width="53" height="10.5" rx="1" fill="url(#poolWaterGrad)" />
                <line x1="448" y1="314" x2="472" y2="314" stroke="#e4f5ff" strokeWidth="0.9" opacity="0.65" />
                <line x1="478" y1="316.5" x2="492" y2="316.5" stroke="#d5f0ff" strokeWidth="0.7" opacity="0.45" />
                {/* Minimalist bahçe bollard aydınlatma */}
                <circle cx="511" cy="296" r="10" fill="url(#lampHalo)" opacity="0.65" />
                <rect x="509.5" y="295" width="3" height="15" rx="0.8" fill="var(--sec-frame)" />
                <rect x="509.8" y="296.5" width="2.4" height="2.4" fill="#ffe2a8" />
                {/* Akdeniz zeytin ağacı silueti (insan & yapı ölçeği!) */}
                <g className="solar-svg__tree">
                  <path
                    d="M 544 310 C 544 294 541 284 543 271 M 543 280 C 538 273 533 268 529 263 M 543 276 C 548 269 553 264 558 260"
                    fill="none"
                    stroke="var(--sec-trunk)"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                  />
                  <ellipse cx="531" cy="259" rx="15" ry="10.5" className="solar-svg__foliage" opacity="0.78" />
                  <ellipse cx="554" cy="257" rx="14" ry="9.5" className="solar-svg__foliage" opacity="0.72" />
                  <ellipse cx="543" cy="246" rx="17" ry="11.5" className="solar-svg__foliage" opacity="0.88" />
                  <ellipse cx="544" cy="238" rx="11" ry="7" className="solar-svg__foliage-hi" opacity="0.55" />
                </g>

                {/* 3. İç Mekân Oda Hacimleri (Üst Kat Ebeveyn Süiti + Zemin Kat Salon) */}
                {/* Üst Kat İç Hacim */}
                <rect x="124" y="102" width="192" height="94" fill="url(#roomGlowUpper)" />
                {/* Üst Kat Gömme Balkon Boşluğu (x=316..350) */}
                <rect x="316" y="102" width="34" height="94" className="solar-svg__balcony-void" />
                {/* Zemin Kat Salon İç Hacim */}
                <rect x="124" y="206" width="224" height="104" fill="url(#roomGlowGround)" />

                {/* 4. Üst Kat Ebeveyn Süiti Mimari İç Detayları */}
                {/* Tavan sedir ahşap kirişler */}
                <rect x="124" y="102" width="226" height="4.5" fill="url(#cedarGrad)" opacity="0.9" />
                {[154, 198, 242, 286].map((bx) => (
                  <rect key={bx} x={bx} y="106.5" width="5.5" height="4.5" rx="0.6" fill="#5b321a" opacity="0.88" />
                ))}
                {/* Sol gömme ceviz gardırop */}
                <rect x="125" y="118" width="26" height="76" rx="1" className="solar-svg__furniture" />
                <line x1="138" y1="119" x2="138" y2="193" stroke="var(--sec-furniture-line)" strokeWidth="0.8" />
                <line x1="135.5" y1="150" x2="135.5" y2="162" stroke="#d5aa68" strokeWidth="1.2" strokeLinecap="round" />
                <line x1="140.5" y1="150" x2="140.5" y2="162" stroke="#d5aa68" strokeWidth="1.2" strokeLinecap="round" />
                {/* Ebeveyn yatağı & başlık silueti */}
                <rect x="160" y="156" width="7" height="38" rx="1.5" className="solar-svg__furniture-dark" />
                <rect x="167" y="177" width="66" height="13" rx="2.5" className="solar-svg__furniture-hi" />
                <rect x="168" y="170" width="16" height="7.5" rx="3" className="solar-svg__cushion" />
                <rect x="166" y="187" width="69" height="4.5" rx="1" className="solar-svg__furniture-dark" />
                <line x1="170" y1="191.5" x2="170" y2="195" stroke="var(--sec-furniture-dark)" strokeWidth="1.8" />
                <line x1="231" y1="191.5" x2="231" y2="195" stroke="var(--sec-furniture-dark)" strokeWidth="1.8" />
                {/* Başucu küre sarkıt avize (2700K sıcak halo) */}
                <circle cx="177" cy="147" r="16" fill="url(#lampHalo)" />
                <line x1="177" y1="106.5" x2="177" y2="143" stroke="var(--sec-frame)" strokeWidth="0.8" opacity="0.7" />
                <circle cx="177" cy="147" r="4" fill="#fff0cf" stroke="#e0b268" strokeWidth="0.8" />
                {/* Minimalist okuma berjeri */}
                <path
                  d="M 264 194 L 266 172 C 266.5 168 272 168 273 172 L 274 182 L 290 182 C 293 182 294 185 293 189 L 291 194 Z"
                  className="solar-svg__furniture"
                />
                <line x1="268" y1="192" x2="266" y2="195.5" stroke="var(--sec-furniture-dark)" strokeWidth="1.5" />
                <line x1="289" y1="192" x2="291" y2="195.5" stroke="var(--sec-furniture-dark)" strokeWidth="1.5" />
                {/* Üst kat sıcak meşe parke */}
                <rect x="124" y="193.5" width="192" height="2.8" fill="#a67446" />
                {/* Üst kat gömme balkon kayar cam doğrama (x=314..319) */}
                <rect x="314" y="109" width="5.5" height="87" fill="url(#glassLowE)" />
                <rect x="314" y="109" width="5.5" height="87" fill="none" stroke="var(--sec-frame)" strokeWidth="1.4" />
                {/* Balkon tik taban & güney cam korkuluk + üst sedir alın */}
                <rect x="319" y="193" width="30" height="3.2" fill="#8b5d38" />
                <rect x="345" y="159" width="5.5" height="37" fill="url(#glassLowE)" />
                <rect x="345" y="159" width="5.5" height="37" fill="none" stroke="var(--sec-frame)" strokeWidth="1.1" />
                <line x1="343.5" y1="159" x2="352" y2="159" stroke="var(--sec-frame)" strokeWidth="1.8" />
                <rect x="345" y="102" width="6.5" height="12" fill="url(#cedarGrad)" />

                {/* 5. Ara Kat Betonarme Döşeme + 62 cm Konsol Traverten Silme & Lineer LED */}
                <rect x="112" y="196" width="238" height="10" className="solar-svg__slab" />
                {/* 62 cm konsol traverten ara silme (tam midTipX = 371.1!) */}
                <polygon points="350,196 371.1,196 371.1,203.5 350,206" className="solar-svg__travertine" />
                <line x1="350" y1="196" x2="371.1" y2="196" stroke="var(--sec-wall-stroke)" strokeWidth="1" />
                <rect x="369.5" y="203" width="2" height="3" fill="var(--sec-frame)" />
                {/* Ara silme altı sıcak mimari LED çizgisi */}
                <line x1="352" y1="205.5" x2="368" y2="205.5" stroke="#ffd48a" strokeWidth="1.6" opacity="0.85" />

                {/* 6. Zemin Kat Salon Mimari İç Detayları */}
                {/* Arka plan dubleks merdiven kesit gölgesi (hafif derinlik) */}
                <g opacity="0.34" className="solar-svg__stairs">
                  {[0, 1, 2, 3, 4, 5, 6].map((st) => (
                    <rect
                      key={st}
                      x={152 + st * 4.5}
                      y={292 - st * 12}
                      width="11"
                      height="3"
                      rx="0.6"
                      fill="#9e6d42"
                    />
                  ))}
                  <line x1="154" y1="296" x2="188" y2="210" stroke="var(--sec-furniture-line)" strokeWidth="1.2" />
                </g>

                {/* Traverten şömine kütlesi & sıcak kor alevli ocak */}
                <rect x="124" y="206" width="21" height="101" className="solar-svg__travertine" />
                <line x1="124" y1="232" x2="145" y2="232" stroke="var(--sec-wall-stroke)" strokeWidth="0.6" opacity="0.45" />
                <line x1="124" y1="258" x2="145" y2="258" stroke="var(--sec-wall-stroke)" strokeWidth="0.6" opacity="0.45" />
                <rect x="131" y="276" width="14" height="20" rx="1.2" fill="#141110" />
                <circle cx="141" cy="288" r="24" fill="url(#hearthGlow)" opacity="0.72" />
                <path d="M 135 294 Q 138 283 140 290 Q 142 281 144 294 Z" fill="#ff9f43" />
                <path d="M 137 294 Q 139 287 141 294 Z" fill="#ffe49e" />
                <rect x="124" y="296" width="24" height="4" rx="0.8" className="solar-svg__foundation" />

                {/* İtalyan bouclé alçak L-koltuk silueti */}
                <rect x="184" y="277" width="66" height="11" rx="3" className="solar-svg__furniture" />
                <rect x="186" y="286" width="62" height="13" rx="2.5" className="solar-svg__furniture-hi" />
                <rect x="182" y="282" width="7" height="18" rx="2" className="solar-svg__furniture" />
                <rect x="245" y="282" width="7" height="18" rx="2" className="solar-svg__furniture" />
                <rect x="184" y="298" width="66" height="4.5" rx="1" className="solar-svg__furniture-dark" />
                <line x1="188" y1="302.5" x2="188" y2="306.5" stroke="var(--sec-furniture-dark)" strokeWidth="1.8" />
                <line x1="246" y1="302.5" x2="246" y2="306.5" stroke="var(--sec-furniture-dark)" strokeWidth="1.8" />

                {/* Ceviz orta sehpa & seramik vazo */}
                <rect x="265" y="295" width="38" height="3.5" rx="1" className="solar-svg__furniture-dark" />
                <line x1="271" y1="298.5" x2="269" y2="306.5" stroke="var(--sec-furniture-dark)" strokeWidth="1.6" />
                <line x1="297" y1="298.5" x2="299" y2="306.5" stroke="var(--sec-furniture-dark)" strokeWidth="1.6" />
                <path d="M 281 295 C 279 290 280 286 283 285 C 286 286 287 290 285 295 Z" className="solar-svg__cushion" />

                {/* Minimalist lineer salon sarkıt aydınlatma */}
                <circle cx="242" cy="237" r="24" fill="url(#lampHalo)" opacity="0.72" />
                <line x1="222" y1="206" x2="222" y2="233" stroke="var(--sec-frame)" strokeWidth="0.7" opacity="0.65" />
                <line x1="262" y1="206" x2="262" y2="233" stroke="var(--sec-frame)" strokeWidth="0.7" opacity="0.65" />
                <rect x="216" y="233" width="52" height="3.2" rx="1.6" fill="var(--sec-frame)" />
                <line x1="219" y1="236" x2="265" y2="236" stroke="#ffe1a3" strokeWidth="1.4" />

                {/* Zemin kat altın meşe parke */}
                <rect x="124" y="306.5" width="226" height="3.5" fill="#b4804c" />

                {/* Güney Tam Boy Üçlü Low-E Kayar Cam Cephe (x=345..352) */}
                <rect x="345" y="206" width="7" height="103" fill="url(#glassLowE)" />
                <line x1="346.5" y1="224" x2="350.5" y2="216" stroke="#ffffff" strokeWidth="0.8" opacity="0.45" />
                <line x1="346.5" y1="274" x2="350.5" y2="264" stroke="#ffffff" strokeWidth="0.8" opacity="0.35" />
                <rect x="345" y="206" width="7" height="103" fill="none" stroke="var(--sec-frame)" strokeWidth="1.6" />
                <line x1="348.5" y1="206" x2="348.5" y2="309" stroke="var(--sec-frame)" strokeWidth="0.8" opacity="0.65" />

                {/* 7. Sol (Kuzey) 5 Katmanlı Kesit Duvarı (Sedir + Traverten + Taşyünü + İzotuğla!) */}
                {/* Dış kabuk: Üstte füme sedir, altta honlu traverten */}
                <rect x="110" y="102" width="4" height="94" fill="url(#cedarGrad)" />
                <rect x="110" y="196" width="4" height="114" className="solar-svg__travertine" />
                {/* Kesintisiz 12 cm taşyünü yalıtım ceketi */}
                <rect x="114" y="102" width="4" height="208" fill="#c99d4a" opacity="0.92" />
                {/* 15 cm boşluklu izotuğla + kireç sıva */}
                <rect x="118" y="102" width="6" height="208" className="solar-svg__wall-core" />
                <rect x="110" y="102" width="14" height="208" fill="none" stroke="var(--sec-wall-stroke)" strokeWidth="0.9" />

                {/* 8. Klinker Tuğla Şömine Bacası (Batı çatı eğiminden yükselir) */}
                <g className="solar-svg__chimney">
                  <rect x="128" y="30" width="20" height="54" fill="#8b3b28" stroke="var(--sec-wall-stroke)" strokeWidth="0.8" />
                  {[38, 45, 52, 59, 66].map((cy) => (
                    <line key={cy} x1="128" y1={cy} x2="148" y2={cy} stroke="#552116" strokeWidth="0.7" opacity="0.75" />
                  ))}
                  {/* Şapka yağmurluğu */}
                  <polygon points="124,30 138,25 152,30 152,32.5 124,32.5" fill="var(--sec-frame)" />
                </g>

                {/* 9. Kırma Kenet Çatı, Ahşap Çatı Makası, Taşyünü Çatı Yalıtımı & 155 cm Sedir Saçak */}
                {/* Çatı arası koyu üçgen hacim */}
                <polygon points="114,98 234,34 352,98" className="solar-svg__attic" />
                {/* Çatı altı kesintisiz taşyünü yalıtım bandı */}
                <polyline
                  points="115,96 234,35 351,96"
                  fill="none"
                  stroke="#c99d4a"
                  strokeWidth="3.5"
                  opacity="0.85"
                />
                {/* Ahşap kırma çatı makas elemanları (mertek, gergi, baba & payandalar) */}
                <g stroke="#7d5230" strokeWidth="2.2" strokeLinecap="round" opacity="0.9">
                  <line x1="120" y1="98" x2="234" y2="39" />
                  <line x1="348" y1="98" x2="234" y2="39" />
                  <line x1="176" y1="69" x2="292" y2="69" strokeWidth="2" />
                  <line x1="234" y1="39" x2="234" y2="98" strokeWidth="2.4" />
                  <line x1="234" y1="96" x2="188" y2="70" strokeWidth="1.6" />
                  <line x1="234" y1="96" x2="280" y2="70" strokeWidth="1.6" />
                </g>
                {/* Çatı betonarme / ahşap döşeme hattı */}
                <rect x="110" y="97.5" width="242" height="4.5" className="solar-svg__slab" />

                {/* 155 cm Güney & Kuzey Füme Sedir Saçak Altı Kaplaması + Gömme Spotlar */}
                <rect x="68" y="97" width="42" height="4.8" fill="url(#cedarGrad)" />
                <rect x="350" y="97" width="52.7" height="4.8" fill="url(#cedarGrad)" />
                {/* Saçak altı 2700K sıcak mimari spot ışık konileri */}
                <polygon points="366,102 356,144 376,144" fill="url(#soffitCone)" opacity="0.55" />
                <polygon points="390,102 380,144 400,144" fill="url(#soffitCone)" opacity="0.55" />
                <rect x="364" y="101.2" width="4" height="1.5" rx="0.6" fill="#ffe6b0" />
                <rect x="388" y="101.2" width="4" height="1.5" rx="0.6" fill="#ffe6b0" />

                {/* Dış Antrasit Kenet Çatı Kabuğu + Saçak Oluk Detayı (uç tam 402.7, 96.5!) */}
                <polygon
                  points="66,98 234,30 403,98 403,90.5 234,22.5 66,90.5"
                  fill="url(#roofZincGrad)"
                  stroke="var(--sec-roof-edge)"
                  strokeWidth="0.9"
                />
                {/* Kenet mahya & kaburga parıltısı */}
                <polyline
                  points="68,91.5 234,24 401,91.5"
                  fill="none"
                  stroke="var(--sec-roof-seam)"
                  strokeWidth="1"
                  opacity="0.6"
                />
                {/* Saçak ucu gizli alüminyum yağmur oluğu */}
                <rect x="401" y="92.5" width="4.5" height="6.5" rx="1" fill="var(--sec-frame)" />
              </g>

              {/* Salon içi pasif ısınma zemin bandı (kışın meşe parke üstünde parlar!) */}
              {solarCalc.floorLitWidth > 8 && (
                <rect
                  x={solarCalc.wallX - solarCalc.floorLitWidth}
                  y={solarCalc.floorY - 5}
                  width={solarCalc.floorLitWidth}
                  height="5"
                  fill={solarCalc.rayColor}
                  opacity={solarCalc.isSummer ? 0.16 : 0.84}
                  rx="2"
                />
              )}

              {/* Volümetrik Güneş Huzmeleri (AÇILAR VE RENKLER AYNEN KORUNDU!) */}
              <line
                x1={solarCalc.ray1Start.x}
                y1={solarCalc.ray1Start.y}
                x2={solarCalc.isSummer ? solarCalc.eaveTipX : solarCalc.hitX1}
                y2={solarCalc.isSummer ? solarCalc.eaveTipY : solarCalc.floorY}
                stroke={solarCalc.rayColor}
                strokeWidth="2.2"
                strokeOpacity="0.9"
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
                strokeOpacity="0.82"
              />

              {/* Güneş diski */}
              <circle cx={solarCalc.sunCx} cy={solarCalc.sunCy} r="24" fill="url(#sunOrbGrad)" />
              <circle cx={solarCalc.sunCx} cy={solarCalc.sunCy} r="7.5" fill="#fffaf0" />

              {/* Hassas Mimari Ölçü & Kot Etiketleri */}
              <g className="solar-svg__dim">
                <line x1="350" y1="102" x2="350" y2="140" stroke="var(--accent-gold)" strokeWidth="0.7" strokeDasharray="2 2.5" opacity="0.52" />
                <line x1="402.7" y1="102" x2="402.7" y2="140" stroke="var(--accent-gold)" strokeWidth="0.7" strokeDasharray="2 2.5" opacity="0.52" />
                <line x1="350" y1="138" x2="402.7" y2="138" stroke="var(--accent-gold)" strokeWidth="0.95" opacity="0.88" />
                <line x1="350" y1="134.5" x2="350" y2="141.5" stroke="var(--accent-gold)" strokeWidth="0.95" opacity="0.88" />
                <line x1="402.7" y1="134.5" x2="402.7" y2="141.5" stroke="var(--accent-gold)" strokeWidth="0.95" opacity="0.88" />
                <text x="376.3" y="150" textAnchor="middle" className="solar-svg__callout">155 cm Saçak</text>
              </g>
              <text x="234" y="123" textAnchor="middle" className="solar-svg__label">EBEVEYN SÜİTİ · +3.24m</text>
              <text x="292" y="222" textAnchor="middle" className="solar-svg__label">SALON · ±0.00m</text>
              <text x="470" y="337" textAnchor="middle" className="solar-svg__label-sub">TERAS &amp; YANSIMA HAVUZU</text>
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
