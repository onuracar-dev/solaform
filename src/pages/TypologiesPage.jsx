import { useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, Compass, MapPin, Sun, Wind, X } from 'lucide-react';
import { CLIMATE_TYPOLOGIES } from '../data/solaformData';

const REGION_FILTERS = ['Tümü', 'Karadeniz', 'Akdeniz', 'Ege', 'İç Anadolu', 'Doğu Anadolu'];

/**
 * Tipolojiler — Türkiye'nin 5 Gerçek İklim Bölgesine Göre Küratörlü Mimari Koleksiyon
 * Apple Editorial Bento Grid + Buzlu Cam Detay Modalı
 */
export default function TypologiesPage({
  initialInspectId,
  onClearInspect,
  onOpenOnMap,
  onStartWithTypology,
}) {
  const [regionFilter, setRegionFilter] = useState('Tümü');
  const [modalItem, setModalItem] = useState(null);

  useEffect(() => {
    if (!initialInspectId) return;
    const found = CLIMATE_TYPOLOGIES.find((t) => t.id === initialInspectId);
    if (found) setModalItem(found);
    onClearInspect?.();
  }, [initialInspectId, onClearInspect]);

  useEffect(() => {
    if (!modalItem) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') setModalItem(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [modalItem]);

  const filtered = useMemo(() => {
    if (regionFilter === 'Tümü') return CLIMATE_TYPOLOGIES;
    return CLIMATE_TYPOLOGIES.filter((t) => t.region === regionFilter);
  }, [regionFilter]);

  return (
    <article className="sf-page sf-page--typologies">
      <header className="sf-hero">
        <span className="sf-eyebrow">İKLİM KOLEKSİYONU · 5 BÖLGE</span>
        <h1 className="sf-display">
          Türkiye’nin iklimleri
          <br />
          <span>kadar çeşitli.</span>
        </h1>
        <p className="sf-lead">
          Tek tip katalog evleri değil; Karadeniz’in yağmurundan Erzurum’un ayazına, Kaş’ın güneşinden Urla’nın meltemine kadar her coğrafyanın kendi yapı dili.
        </p>

        <div className="typo-filters" role="tablist" aria-label="İklim bölgesi filtresi">
          {REGION_FILTERS.map((region) => (
            <button
              key={region}
              type="button"
              role="tab"
              aria-selected={regionFilter === region}
              className={`sf-chip ${regionFilter === region ? 'is-active' : ''}`}
              onClick={() => setRegionFilter(region)}
            >
              {region}
            </button>
          ))}
        </div>
      </header>

      <section className="typo-bento" aria-label="Mimari tipoloji koleksiyonu">
        {filtered.map((item, idx) => {
          const isFeatured = regionFilter === 'Tümü' && idx === 0;
          return (
            <article
              key={item.id}
              className={`typo-card ${isFeatured ? 'typo-card--featured' : ''}`}
            >
              <button
                type="button"
                className="typo-card__trigger"
                onClick={() => setModalItem(item)}
                aria-label={`${item.city} ${item.title} detaylarını aç`}
              >
                <div className="typo-card__media">
                  <img
                    src={item.image}
                    alt={`${item.city} — ${item.title}`}
                    loading={idx < 2 ? 'eager' : 'lazy'}
                  />
                  <div className="typo-card__shade" aria-hidden="true" />
                  <span className="typo-card__region">{item.region}</span>
                  <span className="typo-card__savings">{item.energySavings} Tasarruf</span>
                </div>

                <div className="typo-card__content">
                  <div className="typo-card__head">
                    <div>
                      <p className="typo-card__city">{item.city}</p>
                      <h2 className="typo-card__title">{item.title}</h2>
                    </div>
                    <span className="typo-card__arrow" aria-hidden="true">
                      <ArrowUpRight size={17} strokeWidth={1.8} />
                    </span>
                  </div>

                  <p className="typo-card__summary">{item.summary}</p>

                  <div className="typo-card__specs">
                    <span>{item.rooms}</span>
                    <span>{item.area}</span>
                    <span>{item.eaveCm} cm Saçak</span>
                    <span>U = {item.uValue}</span>
                  </div>
                </div>
              </button>
            </article>
          );
        })}
      </section>

      {/* Buzlu Cam Mimari Detay Modalı */}
      {modalItem && (
        <div
          className="typo-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="typo-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalItem(null);
          }}
        >
          <div className="typo-modal">
            <button
              type="button"
              className="typo-modal__close"
              onClick={() => setModalItem(null)}
              aria-label="Detayı kapat"
            >
              <X size={16} strokeWidth={1.9} />
            </button>

            <div className="typo-modal__media">
              <img src={modalItem.image} alt={`${modalItem.city} — ${modalItem.title}`} />
              <div className="typo-modal__media-fade" aria-hidden="true" />
              <div className="typo-modal__media-text">
                <span>
                  {modalItem.region.toUpperCase()} · {modalItem.climateClass} · {modalItem.altitude}
                </span>
                <h2 id="typo-modal-title">{modalItem.title}</h2>
                <p>{modalItem.city} — {modalItem.subtitle}</p>
              </div>
            </div>

            <div className="typo-modal__body">
              <div className="typo-modal__kpis">
                <div>
                  <Sun size={14} strokeWidth={1.75} />
                  <span>Güneş (Yaz / Kış)</span>
                  <strong>{modalItem.summerSunDeg}° / {modalItem.winterSunDeg}°</strong>
                </div>
                <div>
                  <Wind size={14} strokeWidth={1.75} />
                  <span>Hâkim Rüzgâr</span>
                  <strong>{modalItem.windDir} · {modalItem.windSpeed}</strong>
                </div>
                <div>
                  <Compass size={14} strokeWidth={1.75} />
                  <span>Saçak & Çatı</span>
                  <strong>{modalItem.eaveCm} cm · {modalItem.roofPitch}</strong>
                </div>
                <div>
                  <MapPin size={14} strokeWidth={1.75} />
                  <span>Alan & Performans</span>
                  <strong>{modalItem.area} · {modalItem.energySavings}</strong>
                </div>
              </div>

              <div className="typo-modal__seasons">
                <div className="season-box">
                  <h3>Yaz Pasif Stratejisi</h3>
                  <p>{modalItem.summerStrategy}</p>
                </div>
                <div className="season-box">
                  <h3>Kış Pasif Stratejisi</h3>
                  <p>{modalItem.winterStrategy}</p>
                </div>
              </div>

              <dl className="typo-modal__table">
                <div>
                  <dt>Dış Cephe Kabuğu</dt>
                  <dd>{modalItem.cladding}</dd>
                </div>
                <div>
                  <dt>Yalıtım Kalınlığı</dt>
                  <dd>{modalItem.insulationCm} cm A1 Mineral Taşyünü</dd>
                </div>
                <div>
                  <dt>Doğrama & Cam</dt>
                  <dd>{modalItem.glazing}</dd>
                </div>
                <div>
                  <dt>Duvar U-Değeri</dt>
                  <dd>{modalItem.uValue}</dd>
                </div>
              </dl>

              <div className="typo-modal__actions">
                <button
                  type="button"
                  className="sf-btn sf-btn--primary"
                  onClick={() => {
                    const id = modalItem.id;
                    setModalItem(null);
                    onStartWithTypology(id);
                  }}
                >
                  <span>Bu Tipolojiyle Projeye Başla</span>
                  <ArrowUpRight size={15} strokeWidth={1.9} />
                </button>
                <button
                  type="button"
                  className="sf-btn sf-btn--ghost"
                  onClick={() => {
                    const id = modalItem.id;
                    setModalItem(null);
                    onOpenOnMap(id);
                  }}
                >
                  <span>Uydu Haritasında Gör</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </article>
  );
}
