import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Flame,
  Home,
  Layers,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Wind,
  Zap,
} from 'lucide-react';
import './BuildingConfigurator.css';

const MATERIALS = [
  {
    id: 'wood',
    label: 'Ahşap',
    sub: 'Yüksek ısı yalıtımı · Düşük karbon',
    uBonus: -7,
    massBonus: 0,
    swatchClass: 'swatch--wood',
    fillColor: '#b97e48',
  },
  {
    id: 'stone',
    label: 'Doğal Taş',
    sub: 'Yüksek termal kütle · Isı deposu',
    uBonus: -2,
    massBonus: -6,
    swatchClass: 'swatch--stone',
    fillColor: '#9c968b',
  },
  {
    id: 'brick',
    label: 'Tuğla',
    sub: 'Dengeli nem & nefes alan duvar',
    uBonus: -4,
    massBonus: -3,
    swatchClass: 'swatch--brick',
    fillColor: '#b76246',
  },
];

const TEXTURE_VISIBILITY = [
  { id: 'both', label: 'İç & Dış Brüt' },
  { id: 'exterior', label: 'Sadece Dışarıdan' },
  { id: 'interior', label: 'Sadece İçeriden' },
  { id: 'plastered', label: 'Sıvalı Kaplama' },
];

const GLASS_TYPES = [
  { id: 'double', label: 'Standart Çift Cam', delta: 8 },
  { id: 'triple', label: 'Low-E Üçlü Cam', delta: -9 },
  { id: 'solar', label: 'Güneş Kontrollü', delta: -6 },
];

const HEATING_TYPES = [
  { id: 'heatpump', label: 'Isı Pompası', delta: -12 },
  { id: 'floor', label: 'Yerden Isıtma', delta: -5 },
  { id: 'biomass', label: 'Biyokütle / Soba', delta: -7 },
  { id: 'gas', label: 'Doğalgaz Kombi', delta: 7 },
];

export default function BuildingConfigurator({ selectedSite }) {
  const [material, setMaterial] = useState('wood');
  const [textureVis, setTextureVis] = useState('both');
  const [area, setArea] = useState(165);
  const [floors, setFloors] = useState(2);
  const [rooms, setRooms] = useState('3+1');
  const [wwr, setWwr] = useState(36); // Pencere-Duvar oranı %
  const [glass, setGlass] = useState('triple');
  const [heating, setHeating] = useState('heatpump');
  const [eaveDepth, setEaveDepth] = useState(1.4); // metre
  const [passive, setPassive] = useState({
    crossVent: true,
    thermalMass: true,
    sunSpace: false,
  });
  const [rayPreview, setRayPreview] = useState('both'); // both | summer | winter

  const summerAngle = selectedSite?.summerAngle ?? 72.6;
  const winterAngle = selectedSite?.winterAngle ?? 25.8;

  const togglePassive = (key) => {
    setPassive((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  // Güneş açısına göre ideal saçak derinliği hesabı (trigonometrik optimizasyon)
  const idealEave = useMemo(() => {
    const windowHeightM = 1.2 + (wwr / 60) * 1.15;
    const rad = (summerAngle * Math.PI) / 180;
    const needed = windowHeightM / Math.tan(rad) + 0.55;
    return +Math.min(2.1, Math.max(0.75, needed)).toFixed(2);
  }, [wwr, summerAngle]);

  const metrics = useMemo(() => {
    const matObj = MATERIALS.find((m) => m.id === material) || MATERIALS[0];
    const glassObj = GLASS_TYPES.find((g) => g.id === glass) || GLASS_TYPES[1];
    const heatObj = HEATING_TYPES.find((h) => h.id === heating) || HEATING_TYPES[0];

    // Standart verimsiz yapı referansı: 112 kWh/m²·yıl
    const baseline = 112;

    // Pencere oranı etkisi (%32–42 arası güneyde güneş kazancı dengesi, fazlası ısı kaybı)
    const wwrPenalty = wwr > 44 ? (wwr - 44) * 0.65 : wwr < 22 ? (22 - wwr) * 0.45 : -4;

    // Saçak uyumu: ideal saçak derinliğine yakınlık yaz soğutma yükünü düşürür
    const eaveError = Math.abs(eaveDepth - idealEave);
    const eaveBonus = eaveError < 0.25 ? -9 : eaveError < 0.55 ? -4 : eaveDepth < idealEave - 0.5 ? 9 : 2;

    // Kompaktlık (2 katlı yapı çatı kaybını azaltır)
    const floorBonus = floors === 2 ? -4 : floors === 3 ? -2 : 3;

    // Pasif iklimlendirme katkısı
    const passiveBonus =
      (passive.crossVent ? -7 : 0) +
      (passive.thermalMass ? -6 : 0) +
      (passive.sunSpace ? -5 : 0);

    // İçeride brüt taş/tuğla dokusu bırakmak termal kütleyi aktif eder
    const textureBonus =
      (textureVis === 'both' || textureVis === 'interior') && material !== 'wood' ? -3 : 0;

    const energyPerSqm = Math.round(
      Math.max(
        24,
        Math.min(
          118,
          68 +
            matObj.uBonus +
            matObj.massBonus +
            glassObj.delta +
            heatObj.delta +
            wwrPenalty +
            eaveBonus +
            floorBonus +
            passiveBonus +
            textureBonus
        )
      )
    );

    const savingsPct = Math.max(5, Math.round(((baseline - energyPerSqm) / baseline) * 100));
    const annualKwh = Math.round(energyPerSqm * area);
    const grade =
      energyPerSqm <= 36 ? 'A+' : energyPerSqm <= 50 ? 'A' : energyPerSqm <= 68 ? 'B' : 'C';

    const summerShadePct = Math.min(
      100,
      Math.max(18, Math.round((eaveDepth / Math.max(0.5, idealEave)) * 92))
    );
    const winterGainPct = Math.min(
      96,
      Math.max(38, Math.round(94 - Math.max(0, eaveDepth - 1.55) * 28 + (wwr - 25) * 0.45))
    );
    const ventilationScore = Math.min(
      98,
      Math.round((passive.crossVent ? 74 : 38) + wwr * 0.35 + (floors >= 2 ? 9 : 0))
    );

    // Akıllı mimari öneriler
    const tips = [];
    if (eaveDepth < idealEave - 0.28) {
      tips.push(
        `Yaz güneş açısı (${summerAngle}°) için saçak kısa kalıyor; ${idealEave} m'ye uzatarak yaz soğutma yükünü düşürebilirsin.`
      );
    } else if (eaveDepth > idealEave + 0.45) {
      tips.push(
        `Saçak çıkması fazla uzun; kış güneşinin (${winterAngle}°) içeri girişini azaltmamak için ~${idealEave} m ideal.`
      );
    } else {
      tips.push(
        `Saçak derinliği (${eaveDepth.toFixed(2)} m) yaz güneşini kesip kış güneşini içeri alacak en verimli aralıkta.`
      );
    }

    if (wwr > 46 && glass === 'double') {
      tips.push('Yüksek pencere oranında (%46+) standart çift cam yerine Low-E Üçlü Cam seçerek ısı kaybını %16 azalt.');
    } else if (!passive.crossVent) {
      tips.push('Çapraz havalandırmayı aktif ederek yaz aylarında klima ihtiyacını pasif rüzgarla azaltabilirsin.');
    } else {
      tips.push(
        `${matObj.label} duvar (${TEXTURE_VISIBILITY.find((t) => t.id === textureVis)?.label}) ve ${heatObj.label} kombinasyonu yıllık ~${Math.round(
          (baseline - energyPerSqm) * area
        ).toLocaleString('tr-TR')} kWh tasarruf sağlıyor.`
      );
    }

    return {
      energyPerSqm,
      savingsPct,
      annualKwh,
      grade,
      summerShadePct,
      winterGainPct,
      ventilationScore,
      matObj,
      tips,
    };
  }, [material, textureVis, area, floors, wwr, glass, heating, eaveDepth, passive, idealEave, summerAngle, winterAngle]);

  // Mimari Kesit SVG Geometrisi (Saçak & Pencere canlı ölçeklenir!)
  const wallX = 248;
  const roofY = 82;
  const floorY = 238;
  const eavePx = Math.round(eaveDepth * 52); // 0.2m -> 10px, 2.2m -> 114px
  const windowH = Math.round(48 + ((wwr - 15) / 45) * 74); // 48px..122px
  const windowTop = floorY - windowH - 22;
  const eaveTipX = wallX + eavePx;

  // Yaz ve Kış güneş ışınları: saçak ucundan geçip duvar/zeminde nereye düştüğünü gösterir
  const summerRad = (summerAngle * Math.PI) / 180;
  const winterRad = (winterAngle * Math.PI) / 180;

  // Yaz ışını: saçak ucundan aşağı doğru wallX düzlemine kesişim
  const summerHitY = roofY + Math.tan(summerRad) * eavePx;
  const summerBlocked = summerHitY >= windowTop + windowH * 0.72;

  // Kış ışını: saçak altından geçip oda içine ulaşır
  const winterFloorDrop = floorY - roofY;
  const winterReachX = Math.max(66, eaveTipX - winterFloorDrop / Math.tan(winterRad));

  return (
    <section id="bina-simulatoru" className="arch-section config-sec">
      <div className="arch-container">
        <div className="section-head clip-reveal">
          <div className="coord-badge">
            <SlidersHorizontal size={13} />
            <span>ADIM 02 · KULLANICI PARAMETRELERİ &amp; ENERJİ HESABI</span>
          </div>
          <h2 className="section-title">
            Yapı Malzemesini, Cam Oranını ve Saçağı Ayarla;{' '}
            <span className="accent-text">m² Enerji İhtiyacını Canlı Gör</span>
          </h2>
          <p className="section-lead">
            Platform arazi verilerini çektikten sonra kullanıcıya evin malzemesini, iç-dış doku
            tercihini, pencere oranını, kat/oda sayısını ve ısıtma sistemini sorar; güneş açısına göre
            en verimli saçak ve havalandırma çözümünü hesaplar.
          </p>
        </div>

        {selectedSite && (
          <div className="site-sync-banner">
            <CheckCircle2 size={16} />
            <span>
              Aktif Arazi Bağlandı: <strong>{selectedSite.regionName}</strong> (Yaz {selectedSite.summerAngle}° ·
              Kış {selectedSite.winterAngle}° · Hakim Rüzgar {selectedSite.windDir})
            </span>
          </div>
        )}

        <div className="config-grid">
          {/* Sol: Kullanıcı Soruları Formu (:has() ve özel sliderlarla) */}
          <div className="arch-card config-form">
            {/* 1. Duvar / Yapı Malzemesi */}
            <div className="form-block">
              <div className="form-block__head">
                <span className="mono-label">01 · BİNANIN &amp; DUVARIN MALZEMESİ</span>
              </div>
              <div className="material-cards">
                {MATERIALS.map((m) => (
                  <label key={m.id} className={`material-option ${material === m.id ? 'material-option--active' : ''}`}>
                    <input
                      type="radio"
                      name="wall-material"
                      value={m.id}
                      checked={material === m.id}
                      onChange={() => setMaterial(m.id)}
                    />
                    <span className={`material-swatch ${m.swatchClass}`} aria-hidden="true" />
                    <span className="material-option__text">
                      <strong>{m.label}</strong>
                      <small>{m.sub}</small>
                    </span>
                  </label>
                ))}
              </div>
            </div>

            {/* 2. Doku İçeriden / Dışarıdan Görünürlüğü */}
            <div className="form-block">
              <div className="form-block__head">
                <span className="mono-label">02 · MALZEME DOKUSU NEREDEN GÖRÜNSÜN?</span>
              </div>
              <div className="pill-grid-4">
                {TEXTURE_VISIBILITY.map((opt) => (
                  <label key={opt.id} className="choice-pill">
                    <input
                      type="radio"
                      name="texture-vis"
                      value={opt.id}
                      checked={textureVis === opt.id}
                      onChange={() => setTextureVis(opt.id)}
                    />
                    <span>{opt.label}</span>
                  </label>
                ))}
              </div>
            </div>

            {/* 3. Metrekare, Kat ve Oda Sayısı */}
            <div className="form-block">
              <div className="form-block__head">
                <span className="mono-label">
                  <Home size={13} /> 03 · YAPI ÖLÇEĞİ (m², KAT &amp; ODA)
                </span>
                <strong className="form-value">{area} m²</strong>
              </div>
              <input
                type="range"
                min={80}
                max={320}
                step={5}
                value={area}
                onChange={(e) => setArea(Number(e.target.value))}
                className="arch-range"
                style={{ '--fill': `${((area - 80) / 240) * 100}%` }}
                aria-label="Toplam metrekare"
              />

              <div className="scale-row">
                <div className="scale-sub">
                  <small>Kat Sayısı</small>
                  <div className="pill-row">
                    {[1, 2, 3].map((f) => (
                      <label key={f} className="choice-pill">
                        <input
                          type="radio"
                          name="floors"
                          checked={floors === f}
                          onChange={() => setFloors(f)}
                        />
                        <span>{f} Kat</span>
                      </label>
                    ))}
                  </div>
                </div>
                <div className="scale-sub">
                  <small>Oda Planı</small>
                  <div className="pill-row">
                    {['2+1', '3+1', '4+1', '5+1'].map((r) => (
                      <label key={r} className="choice-pill">
                        <input
                          type="radio"
                          name="rooms"
                          checked={rooms === r}
                          onChange={() => setRooms(r)}
                        />
                        <span>{r}</span>
                      </label>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* 4. Pencere-Duvar Oranı & Cam Tipi */}
            <div className="form-block">
              <div className="form-block__head">
                <span className="mono-label">04 · PENCERE / DUVAR ORANI &amp; CAM</span>
                <strong className="form-value">%{wwr} Cam</strong>
              </div>
              <input
                type="range"
                min={15}
                max={60}
                step={1}
                value={wwr}
                onChange={(e) => setWwr(Number(e.target.value))}
                className="arch-range"
                style={{ '--fill': `${((wwr - 15) / 45) * 100}%` }}
                aria-label="Pencere duvar oranı"
              />
              <div className="pill-grid-3">
                {GLASS_TYPES.map((g) => (
                  <label key={g.id} className="choice-pill">
                    <input
                      type="radio"
                      name="glass-type"
                      checked={glass === g.id}
                      onChange={() => setGlass(g.id)}
                    />
                    <span>{g.label}</span>
                  </label>
                ))}
              </div>
            </div>

            {/* 5. Isıtma Türü & Pasif İklimlendirme */}
            <div className="form-block">
              <div className="form-block__head">
                <span className="mono-label">
                  <Flame size={13} /> 05 · ISITMA TÜRÜ &amp; PASİF İKLİMLENDİRME
                </span>
              </div>
              <div className="pill-grid-4">
                {HEATING_TYPES.map((h) => (
                  <label key={h.id} className="choice-pill">
                    <input
                      type="radio"
                      name="heating-type"
                      checked={heating === h.id}
                      onChange={() => setHeating(h.id)}
                    />
                    <span>{h.label}</span>
                  </label>
                ))}
              </div>
              <div className="pill-grid-3">
                <label className="choice-pill">
                  <input
                    type="checkbox"
                    checked={passive.crossVent}
                    onChange={() => togglePassive('crossVent')}
                  />
                  <span>Çapraz Havalandırma</span>
                </label>
                <label className="choice-pill">
                  <input
                    type="checkbox"
                    checked={passive.thermalMass}
                    onChange={() => togglePassive('thermalMass')}
                  />
                  <span>Termal Kütle</span>
                </label>
                <label className="choice-pill">
                  <input
                    type="checkbox"
                    checked={passive.sunSpace}
                    onChange={() => togglePassive('sunSpace')}
                  />
                  <span>Pasif Güneş Odası</span>
                </label>
              </div>
            </div>

            {/* 6. Saçak Derinliği (Güneş açısına göre optimize edilebilir) */}
            <div className="form-block">
              <div className="form-block__head">
                <span className="mono-label">
                  <Sun size={13} /> 06 · SAÇAK ÇIKMASI (GÜNEŞ KORUMASI)
                </span>
                <strong className="form-value">{eaveDepth.toFixed(2)} m</strong>
              </div>
              <input
                type="range"
                min={0.2}
                max={2.2}
                step={0.05}
                value={eaveDepth}
                onChange={(e) => setEaveDepth(Number(e.target.value))}
                className="arch-range"
                style={{ '--fill': `${((eaveDepth - 0.2) / 2.0) * 100}%` }}
                aria-label="Saçak derinliği metre"
              />
              <button
                type="button"
                className="optimize-eave-btn"
                onClick={() => setEaveDepth(idealEave)}
              >
                <Sparkles size={14} />
                <span>Güneş Açısına Göre İdeal Saçağı Uygula ({idealEave} m)</span>
              </button>
            </div>
          </div>

          {/* Sağ: Canlı Enerji Sonucu + Yaz/Kış Saçak Kesit Diyagramı */}
          <div className="config-output">
            {/* Enerji Özet Kartı */}
            <div className="arch-card energy-summary">
              <div className="energy-summary__main">
                <div>
                  <span className="mono-label">
                    <Zap size={13} /> m² BAŞINA YILLIK ENERJİ İHTİYACI
                  </span>
                  <div className="energy-big">
                    <strong>{metrics.energyPerSqm}</strong>
                    <span>kWh / m²·yıl</span>
                  </div>
                  <p className="energy-sub">
                    {area} m² · {floors} Kat · {rooms} için yıllık toplam{' '}
                    <b>{metrics.annualKwh.toLocaleString('tr-TR')} kWh</b>
                  </p>
                </div>

                <div className={`grade-badge grade-badge--${metrics.grade.replace('+', 'plus')}`}>
                  <span>SINIF</span>
                  <strong>{metrics.grade}</strong>
                  <small>-%{metrics.savingsPct} tasarruf</small>
                </div>
              </div>

              <div className="energy-bars">
                <div className="e-meter">
                  <div className="e-meter__head">
                    <span>Yaz Saçak Gölgelemesi</span>
                    <strong>%{metrics.summerShadePct}</strong>
                  </div>
                  <div className="e-meter__track">
                    <i style={{ width: `${metrics.summerShadePct}%` }} />
                  </div>
                </div>
                <div className="e-meter">
                  <div className="e-meter__head">
                    <span>Kış Pasif Güneş Kazancı</span>
                    <strong>%{metrics.winterGainPct}</strong>
                  </div>
                  <div className="e-meter__track e-meter__track--solar">
                    <i style={{ width: `${metrics.winterGainPct}%` }} />
                  </div>
                </div>
                <div className="e-meter">
                  <div className="e-meter__head">
                    <span>Doğal Havalandırma Verimi</span>
                    <strong>%{metrics.ventilationScore}</strong>
                  </div>
                  <div className="e-meter__track e-meter__track--wind">
                    <i style={{ width: `${metrics.ventilationScore}%` }} />
                  </div>
                </div>
              </div>
            </div>

            {/* Canlı Mimari Kesit: Saçak + Yaz/Kış Güneş Işınları + Havalandırma */}
            <div className="arch-card section-diagram-card">
              <div className="diagram-head">
                <div>
                  <span className="mono-label">
                    <Layers size={13} /> CANLI SAÇAK &amp; GÜNEŞ KESİT DİYAGRAMI
                  </span>
                  <h3>
                    {summerBlocked
                      ? 'Yaz Güneşi Saçakta Kesiliyor · Kış Güneşi İçeri Giriyor'
                      : 'Uyarı: Saçak Kısa, Yaz Güneşi Camdan İçeri Giriyor'}
                  </h3>
                </div>
                <div className="diagram-tabs">
                  {[
                    ['both', 'İkisi'],
                    ['summer', 'Yaz'],
                    ['winter', 'Kış'],
                  ].map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      className={`diagram-tab ${rayPreview === id ? 'diagram-tab--active' : ''}`}
                      onClick={() => setRayPreview(id)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="diagram-canvas">
                <svg viewBox="0 0 460 280" className="section-svg" role="img" aria-label="Bina kesiti ve yaz kış güneş ışınları">
                  {/* Zemin ve İç Mekân */}
                  <rect x="0" y={floorY} width="460" height="42" fill="color-mix(in srgb, var(--text-primary) 7%, transparent)" />
                  <rect x="52" y={roofY + 8} width={wallX - 52} height={floorY - roofY - 8} fill="color-mix(in srgb, var(--bg-surface-2) 65%, transparent)" />

                  {/* Sol (Kuzey) Duvar */}
                  <rect x="44" y={roofY} width="16" height={floorY - roofY} fill={metrics.matObj.fillColor} opacity="0.88" />

                  {/* Sağ (Güney) Duvar + Dinamik Pencere Boşluğu */}
                  <rect
                    x={wallX - 14}
                    y={roofY}
                    width="16"
                    height={windowTop - roofY}
                    fill={metrics.matObj.fillColor}
                  />
                  <rect
                    x={wallX - 14}
                    y={windowTop + windowH}
                    width="16"
                    height={floorY - (windowTop + windowH)}
                    fill={metrics.matObj.fillColor}
                  />

                  {/* İç / Dış Doku Vurgusu */}
                  {(textureVis === 'both' || textureVis === 'exterior') && (
                    <line
                      x1={wallX + 4}
                      y1={roofY + 6}
                      x2={wallX + 4}
                      y2={floorY - 2}
                      stroke={metrics.matObj.fillColor}
                      strokeWidth="3"
                      strokeDasharray="4 3"
                    />
                  )}
                  {(textureVis === 'both' || textureVis === 'interior') && (
                    <line
                      x1={wallX - 16}
                      y1={roofY + 6}
                      x2={wallX - 16}
                      y2={floorY - 2}
                      stroke={metrics.matObj.fillColor}
                      strokeWidth="3"
                      strokeDasharray="4 3"
                    />
                  )}

                  {/* Güney Camı (Pencere-Duvar Oranına Göre Dinamik Yükseklik!) */}
                  <rect
                    x={wallX - 9}
                    y={windowTop}
                    width="7"
                    height={windowH}
                    fill="var(--accent-wind)"
                    fillOpacity="0.65"
                    stroke="var(--accent-wind)"
                    strokeWidth="1.4"
                  />

                  {/* Çatı ve Dinamik Saçak Çıkması */}
                  <polygon
                    points={`34,${roofY + 12} 145,${roofY - 22} ${eaveTipX},${roofY} ${eaveTipX},${roofY + 9} 34,${roofY + 18}`}
                    fill="var(--text-primary)"
                    fillOpacity="0.82"
                  />

                  {/* Saçak Ölçü Çizgisi */}
                  <line x1={wallX} y1={roofY - 12} x2={eaveTipX} y2={roofY - 12} stroke="var(--accent-solar)" strokeWidth="1.3" />
                  <text x={(wallX + eaveTipX) / 2} y={roofY - 17} textAnchor="middle" fill="var(--accent-solar)" fontSize="10" fontFamily="JetBrains Mono">
                    {eaveDepth.toFixed(2)}m
                  </text>

                  {/* YAZ GÜNEŞİ IŞINI (Yüksek Açı ~72°) */}
                  {(rayPreview === 'both' || rayPreview === 'summer') && (
                    <g>
                      <circle cx={eaveTipX + 24} cy={18} r="10" fill="#fbbf24" />
                      <line
                        x1={eaveTipX + 24}
                        y1={18}
                        x2={eaveTipX}
                        y2={roofY + 4}
                        stroke="#fbbf24"
                        strokeWidth="2.2"
                        strokeDasharray="6 4"
                      />
                      <line
                        x1={eaveTipX}
                        y1={roofY + 4}
                        x2={wallX}
                        y2={Math.min(floorY, summerHitY)}
                        stroke={summerBlocked ? '#34d399' : '#f87171'}
                        strokeWidth="2.2"
                      />
                      <text x={eaveTipX + 40} y={24} fill="#fbbf24" fontSize="10" fontFamily="JetBrains Mono">
                        YAZ {summerAngle}°
                      </text>
                    </g>
                  )}

                  {/* KIŞ GÜNEŞİ IŞINI (Alçak Açı ~26° — Saçak Altından İçeri Girer!) */}
                  {(rayPreview === 'both' || rayPreview === 'winter') && (
                    <g>
                      <circle cx="426" cy={Math.max(48, roofY - 16)} r="8.5" fill="#60a5fa" />
                      <polygon
                        points={`${eaveTipX},${roofY + 9} ${wallX - 6},${windowTop + windowH} ${winterReachX},${floorY} ${Math.max(70, winterReachX - 36)},${floorY}`}
                        fill="var(--accent-solar)"
                        fillOpacity="0.14"
                      />
                      <line
                        x1="426"
                        y1={Math.max(48, roofY - 16)}
                        x2={winterReachX}
                        y2={floorY}
                        stroke="#60a5fa"
                        strokeWidth="2"
                        strokeDasharray="5 4"
                      />
                      <text x="372" y={Math.max(40, roofY - 26)} fill="#60a5fa" fontSize="10" fontFamily="JetBrains Mono">
                        KIŞ {winterAngle}°
                      </text>
                    </g>
                  )}

                  {/* Doğal Çapraz Havalandırma Okları */}
                  {passive.crossVent && (
                    <g className="diagram-wind-flow">
                      <path
                        d={`M 28 168 C 110 152, 165 182, ${wallX + 42} 148`}
                        fill="none"
                        stroke="var(--accent-eco)"
                        strokeWidth="1.9"
                        strokeDasharray="8 5"
                      />
                      <text x="64" y="150" fill="var(--accent-eco)" fontSize="9.5" fontFamily="JetBrains Mono">
                        PASİF HAVALANDIRMA
                      </text>
                    </g>
                  )}

                  {/* Alt Etiketler */}
                  <text x="58" y="264" fill="var(--text-muted)" fontSize="10" fontFamily="JetBrains Mono">
                    KUZEY (KORUMALI)
                  </text>
                  <text x="242" y="264" fill="var(--text-muted)" fontSize="10" fontFamily="JetBrains Mono">
                    GÜNEY CEPHE · WWR %{wwr}
                  </text>
                </svg>
              </div>
            </div>

            {/* Akıllı Optimizasyon Önerileri */}
            <div className="arch-card advice-card">
              <span className="mono-label">
                <Wind size={13} /> AKILLI ENERJİ AZALTMA ÖNERİLERİ
              </span>
              <ul className="advice-list">
                {metrics.tips.map((tip, idx) => (
                  <li key={idx}>
                    <Sparkles size={14} />
                    <span>{tip}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
