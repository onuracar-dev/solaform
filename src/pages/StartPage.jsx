import { useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, Check, RotateCcw, Sparkles } from 'lucide-react';
import {
  CLADDING_OPTIONS,
  CLIMATE_TYPOLOGIES,
  START_ASPECTS,
  START_PROGRAMS,
  START_SLOPES,
} from '../data/solaformData';

/**
 * Başla — Apple Store Yapılandırıcı Tadında 3 Adımlı Proje Başlatma + SolaForm Stüdyo Manifestosu
 */
export default function StartPage({ presetRegionId, onNavigate }) {
  const [regionId, setRegionId] = useState(presetRegionId || 'bolu');
  const [slopeId, setSlopeId] = useState('gentle');
  const [aspectId, setAspectId] = useState('south');
  const [programId, setProgramId] = useState('4+1');
  const [claddingId, setCladdingId] = useState('cedar');

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [parcelNote, setParcelNote] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [submittedRef, setSubmittedRef] = useState(null);

  useEffect(() => {
    if (!presetRegionId) return;
    const match = CLIMATE_TYPOLOGIES.find((t) => t.id === presetRegionId);
    if (match) {
      setRegionId(match.id);
      setCladdingId(match.claddingId);
    }
  }, [presetRegionId]);

  const region =
    CLIMATE_TYPOLOGIES.find((t) => t.id === regionId) || CLIMATE_TYPOLOGIES[0];
  const slope = START_SLOPES.find((s) => s.id === slopeId) || START_SLOPES[1];
  const aspect = START_ASPECTS.find((a) => a.id === aspectId) || START_ASPECTS[0];
  const program = START_PROGRAMS.find((p) => p.id === programId) || START_PROGRAMS[2];
  const cladding =
    CLADDING_OPTIONS.find((c) => c.id === claddingId) || CLADDING_OPTIONS[0];

  // Seçimlere göre anlık mimari ön-öneri hesabı
  const livePrescription = useMemo(() => {
    const extraEave = aspectId === 'ew' ? 15 : aspectId === 'sw' ? 10 : 0;
    const eaveCm = region.eaveCm + extraEave;
    const extraIns = slopeId === 'steep' ? 2 : 0;
    const insulationCm = region.insulationCm + extraIns;
    return {
      eaveCm,
      insulationCm,
      uValue: cladding.uValue,
      roofNote:
        slopeId === 'steep'
          ? `${region.roofPitch} · Kısmi bodrum & konsol teras`
          : region.roofPitch,
    };
  }, [region, slopeId, aspectId, cladding]);

  const handleSubmit = (e) => {
    e.preventDefault();
    const cleanName = fullName.trim();
    const cleanEmail = email.trim();
    if (cleanName.length < 2) {
      setErrorMsg('Lütfen adınızı ve soyadınızı girin.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setErrorMsg('Lütfen geçerli bir e-posta adresi girin.');
      return;
    }
    setErrorMsg('');
    const code = `SF-2026-${String(Math.floor(1000 + Math.random() * 9000))}`;
    setSubmittedRef({
      code,
      name: cleanName,
      email: cleanEmail,
      parcelNote: parcelNote.trim(),
    });
  };

  const handleReset = () => {
    setSubmittedRef(null);
    setFullName('');
    setEmail('');
    setParcelNote('');
    setErrorMsg('');
  };

  return (
    <article className="sf-page sf-page--start">
      <header className="sf-hero">
        <span className="sf-eyebrow">SOLAFORM · PROJE BAŞLATMA</span>
        <h1 className="sf-display">
          Arazinizi paylaşın.
          <br />
          <span>İlk taslağı biz kuralım.</span>
        </h1>
        <p className="sf-lead">
          Üç kısa adımda arazinizin iklim profilini, yaşam programınızı ve dış kabuk tercihinizi belirleyin; mimari ön-reçeteniz anında oluşsun.
        </p>
      </header>

      {submittedRef ? (
        <section className="start-confirm" aria-live="polite">
          <div className="start-confirm__icon" aria-hidden="true">
            <Check size={22} strokeWidth={2} />
          </div>
          <span className="sf-eyebrow">ÖN TALEP OLUŞTURULDU · {submittedRef.code}</span>
          <h2>Teşekkürler, {submittedRef.name}.</h2>
          <p>
            <strong>{region.city}</strong> iklim profili için seçtiğiniz{' '}
            <strong>{program.label}</strong> ({cladding.name}) konfigürasyonu kaydedildi. Ön fizibilite dosyanız{' '}
            <strong>{submittedRef.email}</strong> adresine hazırlanmak üzere sıraya alındı.
          </p>

          <dl className="start-confirm__summary">
            <div>
              <dt>İklim & Parsel</dt>
              <dd>{region.city} · {slope.label} · {aspect.label}</dd>
            </div>
            <div>
              <dt>Program & Kabuk</dt>
              <dd>{program.label} ({program.area}) · {cladding.name}</dd>
            </div>
            <div>
              <dt>Ön Biyoklimatik Reçete</dt>
              <dd>{livePrescription.eaveCm} cm Saçak · {livePrescription.insulationCm} cm Taşyünü · U = {livePrescription.uValue}</dd>
            </div>
            {submittedRef.parcelNote && (
              <div>
                <dt>Parsel Notu</dt>
                <dd>{submittedRef.parcelNote}</dd>
              </div>
            )}
          </dl>

          <div className="start-confirm__actions">
            <button type="button" className="sf-btn sf-btn--primary" onClick={handleReset}>
              <RotateCcw size={14} strokeWidth={1.85} />
              <span>Yeni Yapılandırma Oluştur</span>
            </button>
            <button
              type="button"
              className="sf-btn sf-btn--ghost"
              onClick={() => onNavigate('home')}
            >
              <span>3B Ana Sahneye Dön</span>
            </button>
          </div>
        </section>
      ) : (
        <div className="config-layout">
          {/* Sol: 3 Adımlı Minimal Yapılandırıcı */}
          <form className="config-steps" onSubmit={handleSubmit} noValidate>
            {/* ADIM 01 */}
            <fieldset className="config-block">
              <legend className="config-block__legend">
                <span>01</span>
                <strong>Arazi ve İklim Profili</strong>
              </legend>

              <div className="config-group">
                <label className="config-label">Yakın İklim Bölgesi</label>
                <div className="config-grid config-grid--regions">
                  {CLIMATE_TYPOLOGIES.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className={`config-tile ${item.id === regionId ? 'is-selected' : ''}`}
                      onClick={() => {
                        setRegionId(item.id);
                        setCladdingId(item.claddingId);
                      }}
                    >
                      <strong>{item.shortCity}</strong>
                      <span>{item.region}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="config-group">
                <label className="config-label">Arazi Eğimi</label>
                <div className="config-grid config-grid--3">
                  {START_SLOPES.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      className={`config-tile ${s.id === slopeId ? 'is-selected' : ''}`}
                      onClick={() => setSlopeId(s.id)}
                    >
                      <strong>{s.label}</strong>
                      <span>{s.sub}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="config-group">
                <label className="config-label">Ana Manzara & Cephe Yönü</label>
                <div className="config-grid config-grid--4">
                  {START_ASPECTS.map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      className={`config-tile ${a.id === aspectId ? 'is-selected' : ''}`}
                      onClick={() => setAspectId(a.id)}
                    >
                      <strong>{a.label}</strong>
                      <span>{a.bonus}</span>
                    </button>
                  ))}
                </div>
              </div>
            </fieldset>

            {/* ADIM 02 */}
            <fieldset className="config-block">
              <legend className="config-block__legend">
                <span>02</span>
                <strong>Yaşam Programı ve Dış Kabuk</strong>
              </legend>

              <div className="config-group">
                <label className="config-label">Konut Büyüklüğü</label>
                <div className="config-grid config-grid--3">
                  {START_PROGRAMS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      className={`config-tile ${p.id === programId ? 'is-selected' : ''}`}
                      onClick={() => setProgramId(p.id)}
                    >
                      <strong>{p.label} · {p.area}</strong>
                      <span>{p.note}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="config-group">
                <label className="config-label">Dış Cephe Dokusu</label>
                <div className="config-grid config-grid--3">
                  {CLADDING_OPTIONS.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      className={`config-tile config-tile--swatch ${c.id === claddingId ? 'is-selected' : ''}`}
                      onClick={() => setCladdingId(c.id)}
                    >
                      <span className="config-tile__bar" style={{ background: c.swatch }} />
                      <strong>{c.name}</strong>
                      <span>U = {c.uValue}</span>
                    </button>
                  ))}
                </div>
              </div>
            </fieldset>

            {/* ADIM 03 */}
            <fieldset className="config-block">
              <legend className="config-block__legend">
                <span>03</span>
                <strong>İletişim Bilgileri</strong>
              </legend>

              <div className="config-fields">
                <div className="sf-field">
                  <label htmlFor="sf-name">Ad Soyad</label>
                  <input
                    id="sf-name"
                    type="text"
                    required
                    placeholder="Örn. Selin Yılmaz"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                  />
                </div>
                <div className="sf-field">
                  <label htmlFor="sf-email">E-posta</label>
                  <input
                    id="sf-email"
                    type="email"
                    required
                    placeholder="ornek@alanadi.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>
                <div className="sf-field sf-field--full">
                  <label htmlFor="sf-parcel">Ada / Parsel veya Kısa Not (İsteğe bağlı)</label>
                  <textarea
                    id="sf-parcel"
                    rows={3}
                    placeholder="İlçe, mahalle, ada/parsel numarası veya özel beklentiniz..."
                    value={parcelNote}
                    onChange={(e) => setParcelNote(e.target.value)}
                  />
                </div>
              </div>

              {errorMsg && (
                <p className="config-error" role="alert">
                  {errorMsg}
                </p>
              )}

              <button type="submit" className="sf-btn sf-btn--primary sf-btn--lg">
                <Sparkles size={15} strokeWidth={1.85} />
                <span>Ön Mimari Dosyayı Oluştur</span>
                <ArrowUpRight size={15} strokeWidth={1.9} />
              </button>
            </fieldset>
          </form>

          {/* Sağ: Canlı Yapışkan Mimari Özet Kartı */}
          <aside className="config-summary" aria-label="Canlı mimari özet">
            <div className="config-summary__media">
              <img src={region.image} alt={`${region.city} referans mimari`} />
              <div className="config-summary__fade" aria-hidden="true" />
              <div className="config-summary__head">
                <span>CANLI ÖN-REÇETE</span>
                <h3>{region.title} · {program.label}</h3>
                <p>{region.city}</p>
              </div>
            </div>

            <div className="config-summary__body">
              <dl className="config-summary__list">
                <div>
                  <dt>Seçilen Alan & Eğim</dt>
                  <dd>{program.area} · {slope.label}</dd>
                </div>
                <div>
                  <dt>Cephe Yönelimi</dt>
                  <dd>{aspect.label}</dd>
                </div>
                <div>
                  <dt>Dış Kabuk</dt>
                  <dd>{cladding.name}</dd>
                </div>
                <div>
                  <dt>Önerilen Saçak Çıkması</dt>
                  <dd>{livePrescription.eaveCm} cm</dd>
                </div>
                <div>
                  <dt>Çatı Geometrisi</dt>
                  <dd>{livePrescription.roofNote}</dd>
                </div>
                <div>
                  <dt>Yalıtım & U-Değeri</dt>
                  <dd>{livePrescription.insulationCm} cm Taşyünü · {livePrescription.uValue}</dd>
                </div>
                <div>
                  <dt>Tahmini Enerji Kazancı</dt>
                  <dd className="is-accent">{region.energySavings} yıllık pasif tasarruf</dd>
                </div>
              </dl>
            </div>
          </aside>
        </div>
      )}

      {/* Alt Stüdyo Manifestosu & Disiplinlerarası Künye */}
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
            <h3>İklimden Doğan Form</h3>
            <p>
              Hiçbir cephe yalnızca estetik kaygıyla çizilmez. Güneş yüksekliği, hâkim rüzgâr koridoru ve arazi eğimi kütlenin geometrisini doğrudan belirler.
            </p>
          </div>
          <div className="manifesto-card">
            <span>02</span>
            <h3>Katmanında Şeffaf Mühendislik</h3>
            <p>
              Duvarın dış kaplamasından taşyünü kalınlığına, cam U-değerinden saçak gölgesine kadar her yapısal karar kullanıcıya şeffaf biçimde sunulur.
            </p>
          </div>
          <div className="manifesto-card">
            <span>03</span>
            <h3>Yerel Malzeme, Uzun Ömür</h3>
            <p>
              Bölgeye özgü doğal taş, nefes alan kireç sıva ve ısıl işlemli sedir ahşap ile bakım gerektirmeyen, zamanla güzelleşen yapılar üretilir.
            </p>
          </div>
        </div>

        <footer className="sf-footer">
          <span>SOLAFORM · Biyoklimatik Mimari Platformu</span>
          <span>Mimarlık & İleri Web Arayüz Tasarımı Disiplinlerarası Projesi</span>
        </footer>
      </section>
    </article>
  );
}
