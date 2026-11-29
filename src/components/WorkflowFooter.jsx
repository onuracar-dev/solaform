import { ArrowUp, Compass, Cpu, Layers, Map, Sliders, Sparkles } from 'lucide-react';
import './WorkflowFooter.css';

const STEPS = [
  {
    num: '01',
    icon: Map,
    title: 'Haritada Kare Çiz & Parseli İşaretle',
    desc: 'Google Earth / uydu haritası üzerinde sürükle-seç yöntemiyle çalışma alanını belirle. Koordinat, rakım ve parsel sınırları otomatik tanımlanır.',
    span: 'bento-card--wide',
  },
  {
    num: '02',
    icon: Compass,
    title: 'Otomatik Çevre & İklim Taraması',
    desc: 'Eğim, topografi, hakim rüzgar yönü, yaz/kış güneş açıları, manzara, orman dokusu, çevre binalar ve sürdürülebilirlik oranı otomatik çekilir.',
    span: '',
  },
  {
    num: '03',
    icon: Sliders,
    title: 'Kullanıcı Mimari Tercihleri',
    desc: 'Duvar malzemesi (ahşap, taş, tuğla), iç-dış doku görünürlüğü, cam-duvar oranı, m², kat/oda, ısıtma ve pasif iklimlendirme soruları yanıtlanır.',
    span: '',
  },
  {
    num: '04',
    icon: Cpu,
    title: 'Enerji Optimizasyonu & 3D Konsept Üretimi',
    desc: 'm² başına enerji ihtiyacı hesaplanır; güneş açısına göre saçak ve doğal havalandırma optimize edilerek geleneksel, modern ve pasif 3D modeller üretilir.',
    span: 'bento-card--wide',
  },
];

const CSS_TECH_PILLS = [
  '@layer Cascade',
  '@property Houdini',
  'color-mix()',
  'Container Queries',
  'CSS 3D preserve-3d',
  ':has() Selector',
  'Subgrid & Bento',
  'Prosedürel PBR WebGL',
];

export default function WorkflowFooter() {
  return (
    <>
      <section id="surec" className="arch-section workflow-sec">
        <div className="arch-container">
          <div className="section-head clip-reveal">
            <div className="coord-badge">
              <Layers size={13} />
              <span>UÇTAN UCA MİMARİ İŞ AKIŞI</span>
            </div>
            <h2 className="section-title">
              Araziden 3D Modele <span className="accent-text">4 Adımda Akıllı Süreç</span>
            </h2>
            <p className="section-lead">
              Mimarlık ve yazılım disiplinlerini bir araya getiren SolaForm; karmaşık iklim ve enerji
              hesaplarını herkesin anlayabileceği görsel bir tasarım deneyimine dönüştürür.
            </p>
          </div>

          <div className="bento-grid">
            {STEPS.map((step) => {
              const Icon = step.icon;
              return (
                <article key={step.num} className={`arch-card bento-card ${step.span}`}>
                  <div className="bento-card__head">
                    <span className="bento-num">{step.num}</span>
                    <span className="bento-icon">
                      <Icon size={18} />
                    </span>
                  </div>
                  <h3>{step.title}</h3>
                  <p>{step.desc}</p>
                </article>
              );
            })}
          </div>

          {/* Kapanış CTA Kartı */}
          <div className="arch-card closing-cta animated-border">
            <div className="closing-cta__copy">
              <span className="mono-label">
                <Sparkles size={13} /> MİMARLIK &amp; YAZILIM DİSİPLİNLERARASI PROJESİ
              </span>
              <h2>İklimle Çatışan Değil, İklimle Çalışan Yapılar.</h2>
              <p>
                Bu tanıtım vitrini; geliştirilmekte olan tam kapsamlı biyoklimatik arazi analizi ve 3D
                model üretim platformunun etkileşimli frontend önizlemesidir.
              </p>
              <div className="tech-pills" aria-label="Kullanılan İleri CSS ve Web teknolojileri">
                {CSS_TECH_PILLS.map((pill) => (
                  <span key={pill}>{pill}</span>
                ))}
              </div>
            </div>

            <div className="closing-cta__actions">
              <a href="#insa-sahnesi" className="arch-btn arch-btn--primary">
                <span>3D İnşayı Yeniden İzle</span>
              </a>
              <a href="#arazi-secimi" className="arch-btn arch-btn--ghost">
                <span>Haritada Yeni Alan Seç</span>
              </a>
            </div>
          </div>
        </div>
      </section>

      <footer className="site-footer">
        <div className="arch-container site-footer__inner">
          <div className="site-footer__brand">
            <strong>SolaForm</strong>
            <span>Biyoklimatik Mimari &amp; Arazi Zekâsı Platformu · İleri CSS Projesi</span>
          </div>

          <nav className="site-footer__links" aria-label="Alt bağlantılar">
            <a href="#insa-sahnesi">3D İnşa</a>
            <a href="#arazi-secimi">Arazi Seçimi</a>
            <a href="#bina-simulatoru">Simülatör</a>
            <a href="#konseptler">Konseptler</a>
          </nav>

          <a href="#top" className="back-top" aria-label="Sayfa başına dön">
            <ArrowUp size={16} />
            <span>Yukarı</span>
          </a>
        </div>
      </footer>
    </>
  );
}
