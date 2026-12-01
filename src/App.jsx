import { useCallback, useEffect, useRef, useState } from 'react';
import { CinematicVillaController } from './three/CinematicVilla';
import TurkeyEarthLayer from './components/TurkeyEarthLayer';
import FloatingDock from './components/FloatingDock';
import LandPreviewPage from './pages/LandPreviewPage';
import SystemPage from './pages/SystemPage';
import TypologiesPage from './pages/TypologiesPage';
import StartPage from './pages/StartPage';
import { NAV_PAGES } from './data/solaformData';

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const smoothstep = (e0, e1, x) => {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};

function beatEnvelope(p, inStart, inEnd, outStart, outEnd) {
  const fadeIn = smoothstep(inStart, inEnd, p);
  const fadeOut = outEnd >= 1.0 ? 1 : 1 - smoothstep(outStart, outEnd, p);
  const alpha = fadeIn * fadeOut;
  const yShift = (1 - fadeIn) * 22 - (1 - fadeOut) * 14;
  return { alpha, yShift };
}

const VALID_PAGE_IDS = new Set(NAV_PAGES.map((p) => p.id));

function parsePageFromHash() {
  const raw = window.location.hash.replace(/^#\/?/, '').split('?')[0].trim().toLowerCase();
  return VALID_PAGE_IDS.has(raw) ? raw : 'home';
}

// V6.2 27-noktalı spline + yumuşak drone->uydu Türkiye geçişiyle birebir senkron hikâye aralıkları
const STORY_BEATS = [
  {
    id: 'hero',
    range: [-0.05, 0.0, 0.036, 0.074],
    align: 'bottom-center',
    eyebrow: 'SOLAFORM',
    headline: 'Arazinize göre doğan mimari.',
    sub: null,
    isHero: true,
    surface: 'exterior',
  },
  {
    id: 'wall',
    range: [0.082, 0.116, 0.158, 0.194],
    align: 'left',
    eyebrow: 'KATMANLI YAPI',
    headline: 'İstediğiniz duvarı, katmanına kadar.',
    sub: 'Ahşap, doğal taş ya da tuğla. İçeriden ve dışarıdan dilediğiniz dokuyla.',
    layers: ['Sedir & Traverten', 'Nefes Alan Membran', 'Taşyünü Yalıtım', 'Boşluklu Tuğla', 'Doğal Sıva'],
    surface: 'exterior',
  },
  {
    id: 'ground',
    range: [0.252, 0.288, 0.354, 0.386],
    align: 'right',
    eyebrow: 'ZEMİN KAT · YAŞAM ALANI',
    headline: 'Her odada iklime uyumlu konfor.',
    sub: 'Salon, mutfak ve çalışma odası; gün ışığı ve doğal hava akışıyla kurgulandı.',
    surface: 'interior',
  },
  {
    id: 'upper',
    range: [0.592, 0.630, 0.735, 0.772],
    align: 'left',
    eyebrow: 'ÜST KAT · 4+1 DUBLEKS',
    headline: 'Aileniz için yaşayan mekânlar.',
    sub: 'Ebeveyn süiti, balkon, çocuk ve misafir odalarına kadar her metrekare hazır.',
    surface: 'interior',
  },
  {
    id: 'eaves',
    range: [0.802, 0.832, 0.866, 0.892],
    align: 'top-left',
    eyebrow: 'GÜNEŞ AÇISI & SAÇAK',
    headline: 'Size en uygun saçağı.',
    sub: 'Yazın dik güneşini kesen, kışın alçak güneşini içeri davet eden kırma çatı.',
    surface: 'exterior',
  },
  {
    id: 'turkey',
    range: [0.900, 0.925, 0.954, 0.972],
    align: 'bottom-center',
    eyebrow: 'EĞİM · RÜZGAR · GÜNEŞ · TOPOGRAFİ',
    headline: 'Türkiye’nin neresinde olursanız olun.',
    sub: 'Haritadan sadece alanınızı seçin.',
    surface: 'map',
  },
  {
    id: 'finale',
    range: [0.962, 0.980, 1.05, 1.10],
    align: 'center',
    eyebrow: 'SOLAFORM',
    headlineDim: 'Bunların hepsini siz düşünmeyin.',
    headline: 'Bize bırakın.',
    sub: null,
    isFinale: true,
    surface: 'map',
  },
];

function getInitialTheme() {
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('theme') === 'light') return 'light';
    if (params.get('theme') === 'dark') return 'dark';
    const saved = window.localStorage.getItem('solaform-theme');
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // Varsayılan koyu mod
  }
  return 'dark';
}

export default function App() {
  const trackRef = useRef(null);
  const canvasRef = useRef(null);
  const controllerRef = useRef(null);
  const progressRef = useRef(0);
  const beatRefs = useRef([]);
  const beatHiddenRef = useRef(STORY_BEATS.map((_, i) => i !== 0));
  const lastDomPRef = useRef(-1);
  const whisperRef = useRef(null);
  const atFinaleRef = useRef(false);
  const savedHomeScrollRef = useRef(0);
  const activePageRef = useRef(parsePageFromHash());

  const [activePage, setActivePage] = useState(parsePageFromHash);
  const [theme, setTheme] = useState(getInitialTheme);
  const [loadPct, setLoadPct] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [atFinale, setAtFinale] = useState(false);
  const [dockManualOpen, setDockManualOpen] = useState(false);

  // Sayfalar arası kesintisiz bağlam aktarımı (Arazi <-> Tipolojiler <-> Başla 3B Stüdyo)
  const [selectedRegionId, setSelectedRegionId] = useState('bolu');
  const [inspectTypologyId, setInspectTypologyId] = useState(null);
  const [startPresetRegionId, setStartPresetRegionId] = useState('bolu');
  const [analyzedSite, setAnalyzedSite] = useState(null);

  // Sayfa geçiş fonksiyonu (destekleyen tarayıcılarda yerel View Transitions API kullanır!)
  const navigateTo = useCallback((nextId) => {
    const target = VALID_PAGE_IDS.has(nextId) ? nextId : 'home';
    const current = activePageRef.current;

    if (current === target) {
      if (target !== 'home') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
      return;
    }

    if (current === 'home') {
      savedHomeScrollRef.current = window.scrollY;
    }

    const nextHash = target === 'home' ? '#/' : `#/${target}`;
    if (window.location.hash !== nextHash) {
      window.history.pushState(null, '', nextHash);
    }

    const commitSwitch = () => {
      activePageRef.current = target;
      setActivePage(target);
      setDockManualOpen(false);
    };

    if (typeof document.startViewTransition === 'function') {
      document.startViewTransition(commitSwitch);
    } else {
      commitSwitch();
    }
  }, []);

  // Tarayıcı geri/ileri (hashchange) senkronizasyonu
  useEffect(() => {
    const onHashChange = () => {
      const parsed = parsePageFromHash();
      if (activePageRef.current === 'home' && parsed !== 'home') {
        savedHomeScrollRef.current = window.scrollY;
      }
      activePageRef.current = parsed;
      setActivePage(parsed);
      setDockManualOpen(false);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  // Sayfa değişince 3B GPU döngüsünü duraklat/devam ettir & kaydırma konumunu koru
  useEffect(() => {
    const isHome = activePage === 'home';
    controllerRef.current?.setPaused(!isHome);

    if (isHome) {
      window.requestAnimationFrame(() => {
        window.scrollTo({ top: savedHomeScrollRef.current, behavior: 'instant' });
        const el = trackRef.current;
        if (el && controllerRef.current) {
          const scrollable = Math.max(1, el.offsetHeight - window.innerHeight);
          controllerRef.current.setTargetProgress(clamp01(window.scrollY / scrollable));
        }
      });
    } else {
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
  }, [activePage]);

  // Siyah <-> Beyaz arka plan temasını HTML + 3B sahneye senkron uygula
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      window.localStorage.setItem('solaform-theme', theme);
    } catch {
      // ignore
    }
    if (controllerRef.current) {
      controllerRef.current.setTheme(theme);
    }
  }, [theme]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    const applyVisualProgress = (p) => {
      progressRef.current = p;
      // Sadece eşik geçişinde 1 kez state güncelle (kaydırma sırasında sıfır React re-render!)
      const nowFinale = p >= 0.955;
      if (nowFinale !== atFinaleRef.current) {
        atFinaleRef.current = nowFinale;
        setAtFinale(nowFinale);
      }

      if (Math.abs(p - lastDomPRef.current) < 0.00003) return;
      lastDomPRef.current = p;

      document.documentElement.style.setProperty('--scroll-p', p.toFixed(4));

      if (whisperRef.current) {
        const wAlpha = 1 - smoothstep(0.008, 0.05, p);
        whisperRef.current.style.opacity = wAlpha.toFixed(3);
      }

      for (let i = 0; i < STORY_BEATS.length; i++) {
        const node = beatRefs.current[i];
        if (!node) continue;
        const beat = STORY_BEATS[i];
        const [a, b, c, d] = beat.range;
        const { alpha, yShift } = beatEnvelope(p, a, b, c, d);

        if (alpha < 0.001) {
          if (!beatHiddenRef.current[i]) {
            node.style.opacity = '0';
            beatHiddenRef.current[i] = true;
          }
          continue;
        }

        beatHiddenRef.current[i] = false;
        node.style.opacity = alpha.toFixed(4);

        if (beat.align === 'center') {
          const finaleLift = beat.isFinale ? 4 : 0;
          node.style.transform = `translate3d(-50%, calc(-50% + ${(yShift + finaleLift).toFixed(1)}px), 0)`;
        } else if (beat.align === 'bottom-center') {
          node.style.transform = `translate3d(-50%, ${yShift.toFixed(1)}px, 0)`;
        } else {
          node.style.transform = `translate3d(0, ${yShift.toFixed(1)}px, 0)`;
        }
      }
    };

    const controller = new CinematicVillaController(canvas, {
      initialTheme: theme,
      onLoadProgress: (ratio) => setLoadPct(Math.round(ratio * 100)),
      onLoaded: () => {
        setLoadPct(100);
        window.setTimeout(() => setLoaded(true), 220);
      },
      onProgressTick: applyVisualProgress,
    });
    controllerRef.current = controller;

    if (activePageRef.current !== 'home') {
      controller.setPaused(true);
    }

    applyVisualProgress(0);

    const onScroll = () => {
      if (activePageRef.current !== 'home') return;
      const el = trackRef.current;
      if (!el) return;
      const scrollable = Math.max(1, el.offsetHeight - window.innerHeight);
      const raw = clamp01(window.scrollY / scrollable);
      controller.setTargetProgress(raw);
    };

    const onResize = () => {
      if (activePageRef.current !== 'home') return;
      controller.resize();
      onScroll();
    };

    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize, { passive: true });

    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      controller.dispose();
      controllerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleTheme = () => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));

  const handleInspectTypology = useCallback(
    (id) => {
      setInspectTypologyId(id);
      navigateTo('tipolojiler');
    },
    [navigateTo]
  );

  const handleOpenOnMap = useCallback(
    (id) => {
      setSelectedRegionId(id);
      navigateTo('arazi');
    },
    [navigateTo]
  );

  const handleStartWithRegion = useCallback(
    (id) => {
      setStartPresetRegionId(id);
      setAnalyzedSite(null);
      navigateTo('basla');
    },
    [navigateTo]
  );

  const handleStartWithSite = useCallback(
    (siteObj) => {
      setAnalyzedSite(siteObj);
      navigateTo('basla');
    },
    [navigateTo]
  );

  const isHome = activePage === 'home';
  const dockVisible = !isHome || atFinale || dockManualOpen;
  const showLoader = isHome && !loaded;

  return (
    <>
      {/* 3B model yüklenirken yalnızca Ana Sahne'de minimal perde */}
      <div
        className={`cinema-loader ${!showLoader ? 'cinema-loader--done' : ''}`}
        aria-hidden={!showLoader}
      >
        <div className="cinema-loader__inner">
          <span className="cinema-loader__brand">SolaForm</span>
          <div className="cinema-loader__bar">
            <i style={{ width: `${Math.max(8, loadPct)}%` }} />
          </div>
        </div>
      </div>

      {/* Yüzen Cam Dock + Sağ Üst Minimal Kontroller */}
      <FloatingDock
        activePage={activePage}
        visible={dockVisible}
        onNavigate={navigateTo}
        theme={theme}
        onToggleTheme={toggleTheme}
        dockManualOpen={dockManualOpen}
        onToggleManualDock={() => setDockManualOpen((v) => !v)}
        atFinale={atFinale}
      />

      {/* Ana Sahne Sağ Kenar 2px Jilet İlerleme Çizgisi */}
      {isHome && (
        <div className="edge-rail" aria-hidden="true">
          <div className="edge-rail__fill" />
        </div>
      )}

      {/* ANA SAHNE — 3B Sinematik Kaydırma Deneyimi (Alt sayfalarda GPU duraklatılarak bellekte tutulur!) */}
      <main
        ref={trackRef}
        className={`cinema-track ${!isHome ? 'cinema-track--hidden' : ''}`}
        aria-hidden={!isHome}
      >
        <div className="cinema-viewport">
          <TurkeyEarthLayer progressRef={progressRef} paused={!isHome} />
          <canvas
            ref={canvasRef}
            className="cinema-canvas"
            aria-label="SolaForm 4+1 biyoklimatik dubleks 3B sahnesi"
          />
          <div className="cinema-vignette" aria-hidden="true" />

          <div className="cinema-story">
            {STORY_BEATS.map((beat, index) => (
              <section
                key={beat.id}
                ref={(el) => {
                  beatRefs.current[index] = el;
                }}
                className={`story-beat story-beat--${beat.align} story-beat--${beat.surface} ${
                  beat.isHero ? 'story-beat--hero' : ''
                } ${beat.isFinale ? 'story-beat--finale' : ''}`}
              >
                <span className="story-eyebrow">{beat.eyebrow}</span>
                {beat.headlineDim && (
                  <p className="story-headline story-headline--finale story-headline--dim">
                    {beat.headlineDim}
                  </p>
                )}
                {beat.isHero ? (
                  <h1 className="story-headline story-headline--hero">{beat.headline}</h1>
                ) : (
                  <h2
                    className={`story-headline ${
                      beat.isFinale ? 'story-headline--finale' : ''
                    }`}
                  >
                    {beat.headline}
                  </h2>
                )}
                {beat.sub && <p className="story-sub">{beat.sub}</p>}
                {beat.layers && (
                  <div className="layer-whisper" aria-label="5 duvar katmanı">
                    {beat.layers.map((layer) => (
                      <span key={layer}>
                        <i aria-hidden="true" />
                        {layer}
                      </span>
                    ))}
                  </div>
                )}
              </section>
            ))}
          </div>

          <div ref={whisperRef} className="scroll-whisper" aria-hidden="true">
            <span className="scroll-whisper__text">KAYDIR</span>
            <span className="scroll-whisper__line" />
          </div>
        </div>
      </main>

      {/* ALT SAYFALAR — Ana Sahne Estetiğinde 4 İleri CSS Sayfası */}
      {!isHome && (
        <div className="page-stage" key={activePage}>
          {activePage === 'arazi' && (
            <LandPreviewPage
              selectedId={selectedRegionId}
              onSelectRegion={setSelectedRegionId}
              onInspectTypology={handleInspectTypology}
              onStartWithRegion={handleStartWithRegion}
              onStartWithSite={handleStartWithSite}
              theme={theme}
            />
          )}

          {activePage === 'sistem' && <SystemPage onNavigate={navigateTo} />}

          {activePage === 'tipolojiler' && (
            <TypologiesPage
              initialInspectId={inspectTypologyId}
              onClearInspect={() => setInspectTypologyId(null)}
              onOpenOnMap={handleOpenOnMap}
              onStartWithTypology={handleStartWithRegion}
            />
          )}

          {activePage === 'basla' && (
            <StartPage
              presetRegionId={startPresetRegionId}
              initialSiteAnalysis={analyzedSite}
              onSiteAnalyzed={setAnalyzedSite}
              onNavigate={navigateTo}
              theme={theme}
            />
          )}
        </div>
      )}
    </>
  );
}
