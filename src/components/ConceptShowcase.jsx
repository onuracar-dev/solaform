import { useState } from 'react';
import { ArrowUpRight, Box, Check, Sparkles, Sun, Wind } from 'lucide-react';
import './ConceptShowcase.css';

const CONCEPTS = [
  {
    id: 'traditional',
    tag: 'GELENEKSEL · YEREL DOKU',
    name: 'Anadolu Taş & Ahşap Avlu Evi',
    energy: '44 kWh/m²·yıl',
    grade: 'A',
    eave: '1.50 m Geniş Kırma Saçak',
    material: 'Kesme Taş + Brüt Sedir',
    wwr: '%30 Kontrollü Açıklık',
    ventilation: 'Avlu & Rüzgar Koridoru',
    summary:
      'Kuzeyde yüksek termal kütleli taş duvar, güneyde geniş ahşap saçaklı veranda. Yerel iklim hafızasını modern yalıtımla birleştirir.',
    highlights: [
      'Kuzey rüzgarını kıran sağır taş duvar',
      'İçeride ve dışarıda doğal brüt taş doku',
      'Yaz sıcağını kesen 1.50 m geleneksel saçak',
    ],
    recommended: false,
  },
  {
    id: 'modern',
    tag: 'MODERN · ÖNERİLEN KONSEPT',
    name: 'Biyoklimatik Konsol & Güneş Kırıcılı Villa',
    energy: '36 kWh/m²·yıl',
    grade: 'A+',
    eave: '1.65 m Tek Eğimli Saçak',
    material: 'Lamine Ahşap + Taş Subasman',
    wwr: '%38 Güney Panoramik',
    ventilation: 'Çapraz + Baca Etkisi',
    summary:
      'Güneş açısına göre eğimlendirilmiş kenet çatı ve batı cephedeki ahşap dikey güneş kırıcılarla hem estetik hem ultra düşük enerji tüketimi.',
    highlights: [
      'Yaz 71° güneşini %96 kesen konsol saçak',
      'Kış 26° güneşini salona alan güney cephe',
      '3D PBR sahnedeki aktif referans mimari',
    ],
    recommended: true,
  },
  {
    id: 'passive',
    tag: 'PASİF EV · SIFIR ENERJİ YAKIN',
    name: 'Çift Kabuklu & Yeşil Çatılı Eko Ev',
    energy: '28 kWh/m²·yıl',
    grade: 'A+',
    eave: '1.35 m + Pasif Güneş Odası',
    material: 'Nefes Alan Tuğla + Yeşil Çatı',
    wwr: '%42 Low-E Üçlü Cam',
    ventilation: 'Isı Geri Kazanımlı + Doğal',
    summary:
      'Güneyde kış bahçesi görevi gören pasif güneş odası ve çatı ısı adasını azaltan bitkili çatı katmanıyla minimum yıllık enerji ihtiyacı.',
    highlights: [
      'Bitkili yeşil çatı ile ekstra ısı & yağmur yalıtımı',
      'Pasif güneş odasıyla kışın doğal ön ısıtma',
      'Standart eve göre %75’e varan enerji tasarrufu',
    ],
    recommended: false,
  },
];

function ConceptElevation({ kind }) {
  if (kind === 'traditional') {
    return (
      <svg viewBox="0 0 320 170" className="concept-svg" aria-hidden="true">
        <line x1="18" y1="142" x2="302" y2="142" stroke="var(--border-strong)" strokeWidth="1.5" />
        {/* Kırma geniş saçaklı çatı */}
        <polygon points="36,78 160,34 284,78 270,84 50,84" fill="var(--accent-terra)" fillOpacity="0.72" stroke="var(--accent-solar)" strokeWidth="1.5" />
        {/* Taş zemin & ahşap üst gövde */}
        <rect x="64" y="84" width="192" height="58" fill="#8b857a" fillOpacity="0.4" stroke="var(--border-strong)" strokeWidth="1.4" />
        <rect x="64" y="84" width="192" height="24" fill="#b77d48" fillOpacity="0.35" />
        {/* Pencereler ve veranda kolonları */}
        <rect x="84" y="96" width="38" height="32" fill="var(--accent-wind)" fillOpacity="0.35" stroke="var(--accent-wind)" />
        <rect x="140" y="96" width="44" height="46" fill="var(--accent-solar)" fillOpacity="0.28" stroke="var(--accent-solar)" />
        <rect x="200" y="96" width="38" height="32" fill="var(--accent-wind)" fillOpacity="0.35" stroke="var(--accent-wind)" />
        <line x1="56" y1="84" x2="56" y2="142" stroke="#c88d55" strokeWidth="3" />
        <line x1="264" y1="84" x2="264" y2="142" stroke="#c88d55" strokeWidth="3" />
      </svg>
    );
  }
  if (kind === 'modern') {
    return (
      <svg viewBox="0 0 320 170" className="concept-svg" aria-hidden="true">
        <line x1="18" y1="142" x2="302" y2="142" stroke="var(--border-strong)" strokeWidth="1.5" />
        {/* Tek eğimli geniş saçaklı modern çatı */}
        <polygon points="44,58 274,38 274,47 44,67" fill="var(--text-primary)" fillOpacity="0.82" stroke="var(--accent-solar)" strokeWidth="1.5" />
        {/* Üst konsol ahşap hacim */}
        <rect x="62" y="61" width="166" height="40" fill="#c58a54" fillOpacity="0.42" stroke="var(--accent-solar)" strokeWidth="1.2" />
        <rect x="134" y="67" width="84" height="29" fill="var(--accent-wind)" fillOpacity="0.42" stroke="var(--accent-wind)" />
        {/* Dikey güneş kırıcılar */}
        {[74, 84, 94, 104, 114].map((x) => (
          <line key={x} x1={x} y1="65" x2={x} y2="97" stroke="#e8a838" strokeWidth="2" />
        ))}
        {/* Alt taş plinth + geniş cam */}
        <rect x="58" y="101" width="204" height="41" fill="#9a958b" fillOpacity="0.32" stroke="var(--border-strong)" />
        <rect x="114" y="106" width="136" height="36" fill="var(--accent-solar)" fillOpacity="0.22" stroke="var(--accent-wind)" />
        {/* Güneş ışın yayı */}
        <circle cx="282" cy="24" r="9" fill="var(--accent-solar)" />
        <line x1="274" y1="30" x2="254" y2="48" stroke="var(--accent-solar)" strokeDasharray="4 3" strokeWidth="1.5" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 320 170" className="concept-svg" aria-hidden="true">
      <line x1="18" y1="142" x2="302" y2="142" stroke="var(--border-strong)" strokeWidth="1.5" />
      {/* Bitkili yeşil çatı katmanı */}
      <path d="M52 64 Q 110 46, 170 58 T 264 56 L 264 68 L 52 68 Z" fill="var(--accent-eco)" fillOpacity="0.52" stroke="var(--accent-eco)" strokeWidth="1.4" />
      {/* Tuğla gövde + pasif güneş odası */}
      <rect x="58" y="68" width="146" height="74" fill="#b76246" fillOpacity="0.38" stroke="var(--border-strong)" strokeWidth="1.4" />
      <polygon points="204,68 258,86 258,142 204,142" fill="var(--accent-wind)" fillOpacity="0.28" stroke="var(--accent-wind)" strokeWidth="1.6" />
      <rect x="78" y="84" width="46" height="38" fill="var(--accent-wind)" fillOpacity="0.35" stroke="var(--accent-wind)" />
      <rect x="138" y="84" width="46" height="38" fill="var(--accent-solar)" fillOpacity="0.26" stroke="var(--accent-solar)" />
      <path d="M36 108 C 110 92, 168 122, 286 96" fill="none" stroke="var(--accent-eco)" strokeWidth="1.6" strokeDasharray="6 4" />
    </svg>
  );
}

export default function ConceptShowcase() {
  const [selectedId, setSelectedId] = useState('modern');

  return (
    <section id="konseptler" className="arch-section concepts-sec">
      <div className="arch-container">
        <div className="section-head section-head--center clip-reveal">
          <div className="coord-badge">
            <Box size={13} />
            <span>ADIM 03 · OTOMATİK 3D MİMARİ KONSEPT ÇIKTILARI</span>
          </div>
          <h2 className="section-title">
            Aynı Parsel İçin <span className="accent-text">Çoklu 3D Konsept Önerisi</span>
          </h2>
          <p className="section-lead">
            SolaForm arazi ve kullanıcı girdilerini sentezleyerek geleneksel, modern ve pasif ev
            yaklaşımlarında karşılaştırmalı 3D modeller üretir. Her konsept m² enerji hesabı ve saçak
            detayıyla birlikte sunulur.
          </p>
        </div>

        {/* CSS Grid + Subgrid ile milimetrik hizalanmış 3D konsept kartları */}
        <div className="concepts-grid">
          {CONCEPTS.map((c) => {
            const isSelected = selectedId === c.id;
            return (
              <article
                key={c.id}
                className={`arch-card concept-card ${c.recommended ? 'animated-border concept-card--featured' : ''} ${
                  isSelected ? 'concept-card--selected' : ''
                }`}
              >
                <div className="concept-card__top">
                  <span className="mono-label">{c.tag}</span>
                  <span className="concept-grade">{c.grade}</span>
                </div>

                <div className="concept-preview">
                  <ConceptElevation kind={c.id} />
                  <div className="concept-formats">
                    <span>glTF</span>
                    <span>OBJ</span>
                    <span>BIM</span>
                  </div>
                </div>

                <div className="concept-card__body">
                  <h3>{c.name}</h3>
                  <p>{c.summary}</p>
                </div>

                <dl className="concept-specs">
                  <div>
                    <dt>Enerji</dt>
                    <dd className="spec-eco">{c.energy}</dd>
                  </div>
                  <div>
                    <dt>Saçak</dt>
                    <dd>{c.eave}</dd>
                  </div>
                  <div>
                    <dt>Malzeme</dt>
                    <dd>{c.material}</dd>
                  </div>
                  <div>
                    <dt>Havalandırma</dt>
                    <dd>{c.ventilation}</dd>
                  </div>
                </dl>

                <ul className="concept-highlights">
                  {c.highlights.map((h) => (
                    <li key={h}>
                      <Check size={14} />
                      <span>{h}</span>
                    </li>
                  ))}
                </ul>

                <div className="concept-card__foot">
                  <button
                    type="button"
                    className={`arch-btn arch-btn--sm ${isSelected ? 'arch-btn--primary' : 'arch-btn--ghost'}`}
                    onClick={() => setSelectedId(c.id)}
                  >
                    {isSelected ? <Sparkles size={14} /> : <Sun size={14} />}
                    <span>{isSelected ? 'Aktif Konsept Seçili' : 'Bu Konsepti Seç'}</span>
                  </button>
                  <a href="#insa-sahnesi" className="concept-jump" title="3D sahnede incele">
                    <span>3D İncele</span>
                    <ArrowUpRight size={14} />
                  </a>
                </div>
              </article>
            );
          })}
        </div>

        {/* Seçili konsept özet bandı */}
        <div className="concept-compare-bar">
          <div className="concept-compare-bar__info">
            <Wind size={16} />
            <span>
              Seçili konsept: <strong>{CONCEPTS.find((c) => c.id === selectedId)?.name}</strong> ·{' '}
              {CONCEPTS.find((c) => c.id === selectedId)?.energy} ·{' '}
              {CONCEPTS.find((c) => c.id === selectedId)?.wwr}
            </span>
          </div>
          <a href="#bina-simulatoru" className="arch-btn arch-btn--ghost arch-btn--sm">
            Parametreleri Özelleştir
          </a>
        </div>
      </div>
    </section>
  );
}
