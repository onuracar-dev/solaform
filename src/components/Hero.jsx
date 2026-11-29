import { useState } from 'react';
import { ArrowDown, Compass, Layers, Sparkles, Sun, Wind } from 'lucide-react';
import './Hero.css';

const KPI_ITEMS = [
  { value: '14+', label: 'Otomatik Arazi & İklim Verisi' },
  { value: 'Yaz / Kış', label: 'Güneş Açısı & Saçak Hesabı' },
  { value: 'PBR 3D', label: 'Gerçekçi Malzeme & Model' },
  { value: '-%42', label: 'm² Enerji İhtiyacı Tasarrufu' },
];

export default function Hero() {
  const [exploded, setExploded] = useState(true);

  return (
    <section id="top" className="hero">
      <div className="hero__ambient" aria-hidden="true" />

      <div className="arch-container hero__grid">
        <div className="hero__copy">
          <div className="coord-badge">
            <span className="coord-badge__dot" aria-hidden="true" />
            <span>41.0082° N · 28.9784° E — BİYOKLİMATİK TASARIM MOTORU</span>
          </div>

          <h1 className="hero__title">
            Arsanı Seç. İklimini Çöz.{' '}
            <span className="accent-text">Doğayla Uyumlu 3D Yapını Tasarla.</span>
          </h1>

          <p className="hero__lead">
            Harita üzerinde tıpkı masaüstünde kare çizer gibi arazini belirle; SolaForm eğimi, hakim
            rüzgarı, yaz ve kış güneş açılarını, bitki örtüsünü otomatik analiz etsin. Malzeme,
            pencere oranı ve saçak geometrisini optimize ederek düşük enerjili 3D mimari konseptler
            üretsin.
          </p>

          <div className="hero__actions">
            <a href="#insa-sahnesi" className="arch-btn arch-btn--primary">
              <Sparkles size={17} />
              <span>Scroll ile 3D İnşayı İzle</span>
            </a>
            <a href="#arazi-secimi" className="arch-btn arch-btn--ghost">
              <Compass size={17} />
              <span>Canlı Arazi Demosunu Dene</span>
            </a>
          </div>

          <div className="hero__kpis" role="list" aria-label="Platform temel değerleri">
            {KPI_ITEMS.map((item) => (
              <div key={item.label} className="hero__kpi" role="listitem">
                <strong>{item.value}</strong>
                <span>{item.label}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Sağ Taraf: Saf İleri CSS 3D (preserve-3d) Katmanlı Mimari Sistem Önizlemesi */}
        <div className="hero__visual">
          <div className={`iso-stage ${exploded ? 'iso-stage--exploded' : 'iso-stage--merged'}`}>
            <div className="iso-stage__header">
              <span className="mono-label">CSS 3D KATMAN ANALİZİ</span>
              <button
                type="button"
                className="iso-toggle"
                onClick={() => setExploded((prev) => !prev)}
              >
                <Layers size={14} />
                <span>{exploded ? 'Katmanları Birleştir' : 'Katmanları Ayrıştır'}</span>
              </button>
            </div>

            <div className="iso-viewport" aria-label="4 katmanlı izometrik mimari şema">
              <div className="iso-stack">
                {/* Katman 1: Topografi & Seçim Karesi */}
                <div className="iso-layer iso-layer--terrain">
                  <div className="iso-layer__tag">01 · Topografi &amp; Parsel</div>
                  <svg className="iso-svg" viewBox="0 0 240 240" fill="none">
                    <path
                      d="M15 185C55 150 95 170 140 135C180 104 205 112 228 82"
                      stroke="var(--accent-eco)"
                      strokeWidth="1.4"
                      strokeOpacity="0.65"
                    />
                    <path
                      d="M15 145C60 112 105 128 150 94C185 68 205 74 228 48"
                      stroke="var(--accent-eco)"
                      strokeWidth="1.2"
                      strokeOpacity="0.45"
                    />
                    <path
                      d="M15 212C70 185 115 198 165 168C198 148 212 152 230 130"
                      stroke="var(--accent-eco)"
                      strokeWidth="1"
                      strokeOpacity="0.35"
                    />
                    <rect
                      x="58"
                      y="64"
                      width="124"
                      height="112"
                      rx="4"
                      fill="color-mix(in srgb, var(--accent-solar) 14%, transparent)"
                      stroke="var(--accent-solar)"
                      strokeWidth="2"
                      strokeDasharray="6 4"
                    />
                    <circle cx="58" cy="64" r="4" fill="var(--accent-solar)" />
                    <circle cx="182" cy="64" r="4" fill="var(--accent-solar)" />
                    <circle cx="58" cy="176" r="4" fill="var(--accent-solar)" />
                    <circle cx="182" cy="176" r="4" fill="var(--accent-solar)" />
                  </svg>
                </div>

                {/* Katman 2: Taşıyıcı İskelet & Malzeme */}
                <div className="iso-layer iso-layer--structure">
                  <div className="iso-layer__tag">02 · Temel &amp; Ahşap İskelet</div>
                  <svg className="iso-svg" viewBox="0 0 240 240" fill="none">
                    <rect
                      x="64"
                      y="72"
                      width="112"
                      height="96"
                      stroke="var(--text-primary)"
                      strokeOpacity="0.7"
                      strokeWidth="2"
                    />
                    <line x1="101" y1="72" x2="101" y2="168" stroke="var(--accent-terra)" strokeWidth="2" />
                    <line x1="139" y1="72" x2="139" y2="168" stroke="var(--accent-terra)" strokeWidth="2" />
                    <line x1="64" y1="120" x2="176" y2="120" stroke="var(--accent-terra)" strokeWidth="2" />
                    {[64, 101, 139, 176].map((x) =>
                      [72, 120, 168].map((y) => (
                        <rect
                          key={`${x}-${y}`}
                          x={x - 3}
                          y={y - 3}
                          width="6"
                          height="6"
                          fill="var(--accent-solar)"
                        />
                      ))
                    )}
                  </svg>
                </div>

                {/* Katman 3: Cephe, Pencere Oranı & Saçaklar */}
                <div className="iso-layer iso-layer--envelope">
                  <div className="iso-layer__tag">03 · PBR Cephe &amp; Saçak</div>
                  <svg className="iso-svg" viewBox="0 0 240 240" fill="none">
                    <rect
                      x="52"
                      y="60"
                      width="136"
                      height="120"
                      rx="3"
                      fill="color-mix(in srgb, var(--accent-terra) 22%, transparent)"
                      stroke="var(--accent-solar)"
                      strokeWidth="1.8"
                    />
                    <rect
                      x="68"
                      y="76"
                      width="104"
                      height="88"
                      fill="color-mix(in srgb, var(--accent-wind) 22%, transparent)"
                      stroke="var(--accent-wind)"
                      strokeWidth="1.4"
                    />
                    <line x1="52" y1="120" x2="188" y2="120" stroke="var(--accent-solar)" strokeDasharray="4 4" />
                  </svg>
                </div>

                {/* Katman 4: Güneş Açısı & Hakim Rüzgar */}
                <div className="iso-layer iso-layer--climate">
                  <div className="iso-layer__tag">04 · Güneş &amp; Rüzgar Akışı</div>
                  <svg className="iso-svg" viewBox="0 0 240 240" fill="none">
                    <path
                      d="M36 184A102 102 0 0 1 206 64"
                      stroke="var(--accent-solar)"
                      strokeWidth="2.2"
                      strokeDasharray="5 5"
                    />
                    <circle cx="196" cy="70" r="11" fill="var(--accent-solar)" />
                    <path
                      className="iso-wind-line"
                      d="M24 92C72 78 124 106 212 96"
                      stroke="var(--accent-wind)"
                      strokeWidth="2"
                      strokeDasharray="10 6"
                    />
                    <path
                      className="iso-wind-line"
                      d="M28 134C82 118 138 148 214 136"
                      stroke="var(--accent-wind)"
                      strokeWidth="1.8"
                      strokeDasharray="10 6"
                    />
                  </svg>
                </div>
              </div>
            </div>

            <div className="iso-stage__footer">
              <span>
                <Sun size={14} /> Yaz 71° · Kış 26°
              </span>
              <span>
                <Wind size={14} /> Poyraz KD · 18 km/sa
              </span>
            </div>
          </div>
        </div>
      </div>

      <a href="#insa-sahnesi" className="hero__scroll-cue" aria-label="3D inşa sahnesine kaydır">
        <span>Aşağı kaydır ve binanın oluşumunu izle</span>
        <ArrowDown size={16} />
      </a>
    </section>
  );
}
