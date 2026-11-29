import { useEffect, useRef, useState } from 'react';
import { Eye, Layers, Move3d, Palette, Sun, Wind } from 'lucide-react';
import { BuildingSceneController } from '../three/BuildingScene';
import './ScrollArchitecture.css';

const STAGES = [
  {
    id: 'arazi',
    code: '01',
    short: 'Arazi',
    range: [0, 0.16],
    jumpP: 0.08,
    badge: 'TOPOGRAFYA & PARSEL SEÇİMİ',
    title: 'Boş Arazi Üzerinde Kare Çizerek Alanı Belirle',
    desc: 'Kullanıcı harita üzerinde mouse ile sürükleyip yapı alanını seçer. SolaForm eğimi, eş yükselti çizgilerini, orman dokusunu ve komşu yapıları anında 3D topografyaya çevirir.',
    metrics: [
      { label: 'Parsel', value: '252 m²' },
      { label: 'Doğal Eğim', value: '%7.2 GB' },
      { label: 'Çevre Orman', value: 'Kuzey Hattı' },
    ],
  },
  {
    id: 'iskelet',
    code: '02',
    short: 'İskelet',
    range: [0.16, 0.36],
    jumpP: 0.28,
    badge: 'TEMEL & TAŞIYICI KONSTRÜKSİYON',
    title: 'Eğime Oturan Temel ve Ahşap Taşıyıcı İskelet',
    desc: 'Subasman temeli arazi eğimini dengeler. Ardından kolonlar, ana kirişler ve döşeme plakaları parçalı mimari düzen içinde milimetrik olarak yerine kilitlenir.',
    metrics: [
      { label: 'Taşıyıcı', value: 'Lamine Ahşap' },
      { label: 'Kat Sayısı', value: '2 Kat' },
      { label: 'Aks Modülü', value: '3.60 m' },
    ],
  },
  {
    id: 'cephe',
    code: '03',
    short: 'Saçak & Cephe',
    range: [0.36, 0.56],
    jumpP: 0.48,
    badge: 'DUVAR, PENCERE ORANI & SAÇAKLAR',
    title: 'Güneş Açısına Göre Ayarlanan Camlar ve Geniş Saçaklar',
    desc: 'Kuzey cephe ısıyı tutan kalın taş duvarlarla kapatılırken güney cephe optimize edilmiş pencere-duvar oranıyla açılır. 1.45 m saçak çıkması yaz sıcağını kesmek için yerleşir.',
    metrics: [
      { label: 'Pencere Oranı', value: '%38 Güney' },
      { label: 'Saçak Çıkması', value: '1.45 m' },
      { label: 'Güneş Kırıcı', value: 'Batı Cephe' },
    ],
  },
  {
    id: 'pbr',
    code: '04',
    short: 'PBR Kaplama',
    range: [0.56, 0.74],
    jumpP: 0.66,
    badge: 'PROSEDÜREL PBR MATERYAL GİYDİRME',
    title: 'Gerçekçi Taş, Ahşap ve Tuğla PBR Dokuları',
    desc: 'Ham mimari maket; pürüzlülük, kabartma (bump) ve yansıma haritalarıyla zenginleştirilmiş prosedürel PBR materyallere bürünür. Üst sağdaki butonlardan cephe dokusunu canlı değiştirebilirsin.',
    metrics: [
      { label: 'Zemin Kat', value: 'Kesme Taş' },
      { label: 'Üst Cephe', value: 'Canlı PBR' },
      { label: 'Çatı', value: 'Kenet Metal' },
    ],
  },
  {
    id: 'gunes',
    code: '05',
    short: 'Güneş Yörüngesi',
    range: [0.74, 0.88],
    jumpP: 0.81,
    badge: 'YAZ & KIŞ GÜNEŞ AÇISI ANALİZİ',
    title: 'Etrafında Dönen Güneş ile Canlı Gölge Testi',
    desc: 'Yazın 71° dik gelen güneş ışınları geniş saçaklar tarafından kesilerek serinlik sağlanır; kışın 26° eğik gelen güneş ise saçak altından içeri girerek doğal ısıtma yapar.',
    metrics: [
      { label: 'Yaz Açısı', value: '71.4° Gölge' },
      { label: 'Kış Açısı', value: '25.8° Kazanç' },
      { label: 'Enerji', value: '38 kWh/m²' },
    ],
  },
  {
    id: 'ruzgar',
    code: '06',
    short: 'Rüzgar & Final',
    range: [0.88, 1.01],
    jumpP: 0.96,
    badge: 'HAKİM RÜZGAR & PASİF HAVALANDIRMA',
    title: 'Doğal Havalandırma ve Biyoklimatik Bütünlük',
    desc: 'Kuzeydoğu hakim rüzgar hattı ağaç tamponuyla yumuşatılır ve çapraz havalandırma açıklıklarından geçerek yaz aylarında pasif serinletme sağlar.',
    metrics: [
      { label: 'Hakim Rüzgar', value: 'KD 18 km/sa' },
      { label: 'Pasif Soğutma', value: '%34 Katkı' },
      { label: 'Skor', value: '91 / 100 A+' },
    ],
  },
];

const FACADE_OPTIONS = [
  { id: 'wood', label: 'Ahşap' },
  { id: 'stone', label: 'Taş' },
  { id: 'brick', label: 'Tuğla' },
];

const SEASON_OPTIONS = [
  { id: 'orbit', label: 'Yörünge' },
  { id: 'summer', label: 'Yaz 71°' },
  { id: 'winter', label: 'Kış 26°' },
];

export default function ScrollArchitecture({ theme }) {
  const trackRef = useRef(null);
  const canvasRef = useRef(null);
  const controllerRef = useRef(null);

  const [progress, setProgress] = useState(0);
  const [facade, setFacade] = useState('wood');
  const [season, setSeason] = useState('orbit');
  const [freeOrbit, setFreeOrbit] = useState(false);

  // Three.js sahnesini kur
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    const controller = new BuildingSceneController(canvas, {
      theme,
      facadeMaterial: facade,
      seasonMode: season,
    });
    controllerRef.current = controller;

    const onResize = () => controller.resize();
    window.addEventListener('resize', onResize);

    return () => {
      window.removeEventListener('resize', onResize);
      controller.dispose();
      controllerRef.current = null;
    };
  }, []);

  // Tema, cephe PBR malzemesi, mevsim ve serbest kamera senkronizasyonu
  useEffect(() => {
    controllerRef.current?.setTheme(theme);
  }, [theme]);

  useEffect(() => {
    controllerRef.current?.setFacadeMaterial(facade);
  }, [facade]);

  useEffect(() => {
    controllerRef.current?.setSeasonMode(season);
  }, [season]);

  useEffect(() => {
    controllerRef.current?.setInteractiveOrbit(freeOrbit);
  }, [freeOrbit]);

  // Sayfa kaydırma konumunu 0..1 arası 3D sahne ilerlemesine bağla
  useEffect(() => {
    let rafId = 0;

    const syncScroll = () => {
      const el = trackRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const scrollable = Math.max(1, el.offsetHeight - window.innerHeight);
      const p = Math.min(1, Math.max(0, -rect.top / scrollable));
      controllerRef.current?.setProgress(p);
      setProgress(p);
      rafId = 0;
    };

    const onScroll = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(syncScroll);
      }
    };

    syncScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, []);

  const activeStageIndex = Math.max(
    0,
    STAGES.findIndex((s) => progress >= s.range[0] && progress < s.range[1])
  );
  const activeStage = STAGES[activeStageIndex] || STAGES[STAGES.length - 1];

  const jumpToStage = (targetP) => {
    const el = trackRef.current;
    if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY;
    const scrollable = Math.max(1, el.offsetHeight - window.innerHeight);
    window.scrollTo({
      top: top + scrollable * targetP,
      behavior: 'smooth',
    });
  };

  return (
    <section id="insa-sahnesi" ref={trackRef} className="scroll-arch">
      <div className="scroll-arch__sticky">
        <canvas
          ref={canvasRef}
          className={`scroll-arch__canvas ${freeOrbit ? 'scroll-arch__canvas--grab' : ''}`}
          aria-label="Scroll ile inşa edilen 3D PBR biyoklimatik bina sahnesi"
        />

        {/* Sahne kenar vinyeti — metin okunabilirliğini güçlendirir */}
        <div className="scroll-arch__vignette" aria-hidden="true" />

        {/* Üst Sol: Aktif Aşama Bilgi Kartı */}
        <div className="scroll-arch__hud-layer">
          <div className="arch-container scroll-arch__hud-grid">
            <article className="stage-card" key={activeStage.id}>
              <div className="stage-card__top">
                <span className="stage-card__index">
                  AŞAMA {activeStage.code} / 06
                </span>
                <span className="stage-card__percent">
                  %{Math.round(progress * 100)}
                </span>
              </div>

              <p className="stage-card__badge">{activeStage.badge}</p>
              <h2 className="stage-card__title">{activeStage.title}</h2>
              <p className="stage-card__desc">{activeStage.desc}</p>

              <div className="stage-card__metrics">
                {activeStage.metrics.map((m) => (
                  <div key={m.label} className="stage-metric">
                    <span>{m.label}</span>
                    <strong>{m.value}</strong>
                  </div>
                ))}
              </div>
            </article>

            {/* Üst Sağ: Canlı PBR Malzeme, Güneş Açısı & Serbest Kamera Kontrolleri */}
            <aside className="scene-controls" aria-label="3D sahne kontrolleri">
              <div className="scene-control-group">
                <span className="scene-control-label">
                  <Palette size={13} /> PBR Cephe Dokusu
                </span>
                <div className="scene-pill-row">
                  {FACADE_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      className={`scene-pill ${facade === opt.id ? 'scene-pill--active' : ''}`}
                      onClick={() => {
                        setFacade(opt.id);
                        if (progress < 0.62) jumpToStage(0.66);
                      }}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="scene-control-group">
                <span className="scene-control-label">
                  <Sun size={13} /> Güneş Açısı Modu
                </span>
                <div className="scene-pill-row">
                  {SEASON_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      className={`scene-pill ${season === opt.id ? 'scene-pill--active' : ''}`}
                      onClick={() => {
                        setSeason(opt.id);
                        if (progress < 0.74) jumpToStage(0.81);
                      }}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                className={`scene-orbit-btn ${freeOrbit ? 'scene-orbit-btn--active' : ''}`}
                onClick={() => setFreeOrbit((prev) => !prev)}
              >
                {freeOrbit ? <Eye size={14} /> : <Move3d size={14} />}
                <span>{freeOrbit ? 'Serbest Döndürme Açık (Sürükle)' : '3D Modeli Serbest İncele'}</span>
              </button>
            </aside>
          </div>
        </div>

        {/* Alt Zaman Çizelgesi: 6 Aşama Hızlı Geçiş Çubuğu */}
        <div className="scroll-arch__timeline-wrap">
          <div className="arch-container">
            <div className="stage-timeline" role="tablist" aria-label="Bina inşa aşamaları">
              <div
                className="stage-timeline__bar"
                style={{ transform: `scaleX(${Math.max(0.03, progress)})` }}
                aria-hidden="true"
              />
              {STAGES.map((stage, idx) => {
                const isDone = progress >= stage.range[1];
                const isActive = idx === activeStageIndex;
                return (
                  <button
                    key={stage.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    className={`timeline-step ${isActive ? 'timeline-step--active' : ''} ${
                      isDone ? 'timeline-step--done' : ''
                    }`}
                    onClick={() => jumpToStage(stage.jumpP)}
                  >
                    <span className="timeline-step__code">{stage.code}</span>
                    <span className="timeline-step__name">{stage.short}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Sağ alt küçük rehber rozeti */}
        <div className="scroll-arch__hint" aria-hidden="true">
          <Layers size={13} />
          <span>Kaydırarak inşa et</span>
          <Wind size={13} />
        </div>
      </div>
    </section>
  );
}
