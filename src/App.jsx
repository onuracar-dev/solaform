import { useEffect, useRef, useState } from 'react';
import { CinematicVillaController } from './three/CinematicVilla';
import TurkeyEarthLayer from './components/TurkeyEarthLayer';

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const smoothstep = (e0, e1, x) => {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};

function beatEnvelope(p, inStart, inEnd, outStart, outEnd) {
  const fadeIn = smoothstep(inStart, inEnd, p);
  const fadeOut = outEnd >= 1.0 ? 1 : 1 - smoothstep(outStart, outEnd, p);
  const alpha = fadeIn * fadeOut;
  const yShift = (1 - fadeIn) * 24 - (1 - fadeOut) * 16;
  const blur = (1 - alpha) * 6;
  return { alpha, yShift, blur };
}

// V6 25-noktalı gerçek L-merdiven çıkış spline'ıyla birebir senkron hikâye aralıkları
const STORY_BEATS = [
  {
    id: 'hero',
    range: [-0.05, 0.0, 0.04, 0.082],
    align: 'bottom-center',
    eyebrow: 'SOLAFORM',
    headline: 'Arazinize göre doğan mimari.',
    sub: null,
    isHero: true,
    surface: 'exterior',
  },
  {
    id: 'wall',
    range: [0.090, 0.125, 0.172, 0.210],
    align: 'left',
    eyebrow: 'KATMANLI YAPI',
    headline: 'İstediğiniz duvarı, katmanına kadar.',
    sub: 'Ahşap, doğal taş ya da tuğla. İçeriden ve dışarıdan dilediğiniz dokuyla.',
    layers: ['Sedir & Traverten', 'Nefes Alan Membran', 'Taşyünü Yalıtım', 'Boşluklu Tuğla', 'Doğal Sıva'],
    surface: 'exterior',
  },
  {
    id: 'ground',
    range: [0.275, 0.312, 0.382, 0.415],
    align: 'right',
    eyebrow: 'ZEMİN KAT · YAŞAM ALANI',
    headline: 'Her odada iklime uyumlu konfor.',
    sub: 'Salon, mutfak ve çalışma odası; gün ışığı ve doğal hava akışıyla kurgulandı.',
    surface: 'interior',
  },
  {
    id: 'upper',
    range: [0.640, 0.680, 0.795, 0.835],
    align: 'left',
    eyebrow: 'ÜST KAT · 4+1 DUBLEKS',
    headline: 'Aileniz için yaşayan mekânlar.',
    sub: 'Ebeveyn süiti, balkon, çocuk ve misafir odalarına kadar her metrekare hazır.',
    surface: 'interior',
  },
  {
    id: 'eaves',
    range: [0.862, 0.892, 0.925, 0.946],
    align: 'top-left',
    eyebrow: 'GÜNEŞ AÇISI & SAÇAK',
    headline: 'Size en uygun saçağı.',
    sub: 'Yazın dik güneşini kesen, kışın alçak güneşini içeri davet eden kırma çatı.',
    surface: 'exterior',
  },
  {
    id: 'turkey',
    range: [0.938, 0.955, 0.972, 0.985],
    align: 'bottom-center',
    eyebrow: 'EĞİM · RÜZGAR · GÜNEŞ · TOPOGRAFİ',
    headline: 'Türkiye’nin neresinde olursanız olun.',
    sub: 'Haritadan sadece alanınızı seçin.',
    surface: 'map',
  },
  {
    id: 'finale',
    range: [0.974, 0.988, 1.05, 1.10],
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

  const [theme, setTheme] = useState(getInitialTheme);
  const [loadPct, setLoadPct] = useState(0);
  const [loaded, setLoaded] = useState(false);

  // Sadece arka plan temasını (Siyah <-> Beyaz) HTML + 3D sahneye senkron uygula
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
      // V6 sıfır-titreme DOM optimizasyonu: değer değişmediyse gereksiz style recalc tetikleme!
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
        const { alpha, yShift, blur } = beatEnvelope(p, a, b, c, d);

        if (alpha < 0.001) {
          if (!beatHiddenRef.current[i]) {
            node.style.opacity = '0';
            node.style.filter = 'none';
            beatHiddenRef.current[i] = true;
          }
          continue;
        }

        beatHiddenRef.current[i] = false;
        node.style.opacity = alpha.toFixed(4);
        node.style.filter = blur > 0.15 ? `blur(${blur.toFixed(2)}px)` : 'none';

        if (beat.align === 'center') {
          node.style.transform = `translate3d(-50%, calc(-50% + ${yShift.toFixed(1)}px), 0)`;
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

    applyVisualProgress(0);

    const onScroll = () => {
      const el = trackRef.current;
      if (!el) return;
      const scrollable = Math.max(1, el.offsetHeight - window.innerHeight);
      const raw = clamp01(window.scrollY / scrollable);
      controller.setTargetProgress(raw);
    };

    const onResize = () => {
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

  return (
    <>
      {/* Model yüklenirken minimal perde */}
      <div className={`cinema-loader ${loaded ? 'cinema-loader--done' : ''}`} aria-hidden={loaded}>
        <div className="cinema-loader__inner">
          <span className="cinema-loader__brand">SolaForm</span>
          <div className="cinema-loader__bar">
            <i style={{ width: `${Math.max(8, loadPct)}%` }} />
          </div>
        </div>
      </div>

      {/* Minimal Siyah / Beyaz Arka Plan Geçiş Noktası */}
      <button
        type="button"
        className="theme-dot"
        onClick={toggleTheme}
        aria-label={theme === 'dark' ? 'Beyaz arka plana geç' : 'Siyah arka plana geç'}
        title={theme === 'dark' ? 'Beyaz Arka Plan' : 'Siyah Arka Plan'}
      >
        {theme === 'dark' ? (
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
            <circle cx="12" cy="12" r="4.5" />
            <path d="M12 2.5v2M12 19.5v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2.5 12h2M19.5 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
          </svg>
        ) : (
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
            <path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11Z" />
          </svg>
        )}
      </button>

      {/* Sağ kenar 2px jilet ilerleme çizgisi */}
      <div className="edge-rail" aria-hidden="true">
        <div className="edge-rail__fill" />
      </div>

      {/* Ana Sinematik Kaydırma Sahnesi */}
      <main ref={trackRef} className="cinema-track">
        <div className="cinema-viewport">
          {/* Katman 1: Evden gökyüzüne çıkınca beliren Türkiye uydu haritası */}
          <TurkeyEarthLayer progressRef={progressRef} />

          {/* Katman 2: Cycles AgX Bake Edilmiş 3D Villa + L-Merdiven Uçuş Kamerası */}
          <canvas
            ref={canvasRef}
            className="cinema-canvas"
            aria-label="SolaForm biyoklimatik 3D mimari deneyimi"
          />

          {/* Katman 3: Yumuşak kenar vinyeti */}
          <div className="cinema-vignette" aria-hidden="true" />

          {/* Katman 4: Kısa, öz, Apple tarzı fade-in/out tipografi */}
          <div className="cinema-story">
            {STORY_BEATS.map((beat, idx) => (
              <section
                key={beat.id}
                ref={(el) => {
                  beatRefs.current[idx] = el;
                }}
                className={`story-beat story-beat--${beat.align} story-beat--${beat.surface}`}
                style={{ opacity: idx === 0 ? 1 : 0 }}
              >
                <span className="story-eyebrow">{beat.eyebrow}</span>
                {beat.isFinale ? (
                  <h2 className="story-headline story-headline--finale">
                    <span className="story-headline--dim">{beat.headlineDim}</span>
                    {beat.headline}
                  </h2>
                ) : beat.isHero ? (
                  <h1 className="story-headline story-headline--hero">{beat.headline}</h1>
                ) : (
                  <h2 className="story-headline">{beat.headline}</h2>
                )}
                {beat.sub && <p className="story-sub">{beat.sub}</p>}
                {beat.layers && (
                  <div className="layer-whisper" aria-label="Duvar katmanları">
                    {beat.layers.map((layerName) => (
                      <span key={layerName}>
                        <i aria-hidden="true" />
                        {layerName}
                      </span>
                    ))}
                  </div>
                )}
              </section>
            ))}
          </div>

          {/* Açılış fısıltı kaydırma ipucu */}
          <div ref={whisperRef} className="scroll-whisper" aria-hidden="true">
            <span className="scroll-whisper__text">Kaydır</span>
            <span className="scroll-whisper__line" />
          </div>
        </div>
      </main>
    </>
  );
}
