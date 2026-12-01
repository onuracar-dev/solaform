import { useEffect, useRef, useState } from 'react';
import { CinematicVillaController } from './three/CinematicVilla';
import TurkeyEarthLayer from './components/TurkeyEarthLayer';

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const smoothstep = (e0, e1, x) => {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};

/**
 * Scroll aralığına göre sinematik fade-in / bekleme / fade-out zarfı hesaplar.
 */
function beatEnvelope(p, inStart, inEnd, outStart, outEnd) {
  const fadeIn = smoothstep(inStart, inEnd, p);
  const fadeOut = outEnd >= 1.0 ? 1 : 1 - smoothstep(outStart, outEnd, p);
  const alpha = fadeIn * fadeOut;
  // Girişte alttan yukarı süzülür, çıkışta zarifçe yukarı erir
  const yShift = (1 - fadeIn) * 26 - (1 - fadeOut) * 18;
  const blur = (1 - alpha) * 7;
  return { alpha, yShift, blur };
}

const STORY_BEATS = [
  {
    id: 'hero',
    range: [-0.05, 0.0, 0.045, 0.095],
    align: 'bottom-center',
    eyebrow: 'SOLAFORM',
    headline: 'Arazinize göre doğan mimari.',
    sub: null,
    isHero: true,
  },
  {
    id: 'wall',
    range: [0.105, 0.145, 0.195, 0.240],
    align: 'left',
    eyebrow: 'KATMANLI YAPI',
    headline: 'İstediğiniz duvarı, katmanına kadar.',
    sub: 'Ahşap, doğal taş ya da tuğla. İçeriden ve dışarıdan dilediğiniz dokuyla.',
    layers: ['Sedir & Traverten', 'Nefes Alan Membran', 'Taşyünü Yalıtım', 'Boşluklu Tuğla', 'Doğal Sıva'],
  },
  {
    id: 'ground',
    range: [0.315, 0.355, 0.440, 0.485],
    align: 'right',
    eyebrow: 'ZEMİN KAT · YAŞAM ALANI',
    headline: 'Her odada iklime uyumlu konfor.',
    sub: 'Salon, mutfak ve çalışma odası; gün ışığı ve doğal hava akışıyla kurgulandı.',
  },
  {
    id: 'upper',
    range: [0.565, 0.605, 0.720, 0.765],
    align: 'left',
    eyebrow: 'ÜST KAT · 4+1 DUBLEKS',
    headline: 'Aileniz için yaşayan mekânlar.',
    sub: 'Ebeveyn süiti, balkon, çocuk ve misafir odalarına kadar her metrekare hazır.',
  },
  {
    id: 'eaves',
    range: [0.790, 0.825, 0.870, 0.898],
    align: 'top-left',
    eyebrow: 'GÜNEŞ AÇISI & SAÇAK',
    headline: 'Size en uygun saçağı.',
    sub: 'Yazın dik güneşini kesen, kışın alçak güneşini içeri davet eden kırma çatı.',
  },
  {
    id: 'turkey',
    range: [0.892, 0.918, 0.948, 0.968],
    align: 'bottom-center',
    eyebrow: 'EĞİM · RÜZGAR · GÜNEŞ · TOPOGRAFİ',
    headline: 'Türkiye’nin neresinde olursanız olun.',
    sub: 'Haritadan sadece alanınızı seçin.',
  },
  {
    id: 'finale',
    range: [0.956, 0.978, 1.05, 1.10],
    align: 'center',
    eyebrow: 'SOLAFORM',
    headlineDim: 'Bunların hepsini siz düşünmeyin.',
    headline: 'Bize bırakın.',
    sub: null,
    isFinale: true,
  },
];

export default function App() {
  const trackRef = useRef(null);
  const canvasRef = useRef(null);
  const controllerRef = useRef(null);
  const progressRef = useRef(0);
  const beatRefs = useRef([]);
  const whisperRef = useRef(null);

  const [loadPct, setLoadPct] = useState(0);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    const applyVisualProgress = (p) => {
      progressRef.current = p;
      document.documentElement.style.setProperty('--scroll-p', p.toFixed(4));

      // Kaydırma ipucu ilk hareketle birlikte kaybolur
      if (whisperRef.current) {
        const wAlpha = 1 - smoothstep(0.01, 0.06, p);
        whisperRef.current.style.opacity = wAlpha.toFixed(3);
      }

      // Her sinematik yazı cümlesini GPU-hızlandırmalı fade-in / fade-out + blur ile güncelle
      for (let i = 0; i < STORY_BEATS.length; i++) {
        const node = beatRefs.current[i];
        if (!node) continue;
        const beat = STORY_BEATS[i];
        const [a, b, c, d] = beat.range;
        const { alpha, yShift, blur } = beatEnvelope(p, a, b, c, d);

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
      onLoadProgress: (ratio) => setLoadPct(Math.round(ratio * 100)),
      onLoaded: () => {
        setLoadPct(100);
        window.setTimeout(() => setLoaded(true), 220);
      },
      onProgressTick: applyVisualProgress,
    });
    controllerRef.current = controller;

    // Başlangıç durumunu hemen uygula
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
  }, []);

  return (
    <>
      {/* Model yüklenirken saf siyah minimal perde */}
      <div className={`cinema-loader ${loaded ? 'cinema-loader--done' : ''}`} aria-hidden={loaded}>
        <div className="cinema-loader__inner">
          <span className="cinema-loader__brand">SolaForm</span>
          <div className="cinema-loader__bar">
            <i style={{ width: `${Math.max(8, loadPct)}%` }} />
          </div>
        </div>
      </div>

      {/* Sağ kenar 2px jilet ilerleme çizgisi */}
      <div className="edge-rail" aria-hidden="true">
        <div className="edge-rail__fill" />
      </div>

      {/* Ana Sinematik Kaydırma Sahnesi — Sıfır buton, sıfır kalabalık */}
      <main ref={trackRef} className="cinema-track">
        <div className="cinema-viewport">
          {/* Katman 1: Evden gökyüzüne çıkınca beliren koyu Türkiye uydu haritası */}
          <TurkeyEarthLayer progressRef={progressRef} />

          {/* Katman 2: Cycles AgX Bake Edilmiş 3D Villa + Uçan Kamera */}
          <canvas
            ref={canvasRef}
            className="cinema-canvas"
            aria-label="SolaForm biyoklimatik 3D mimari deneyimi"
          />

          {/* Katman 3: Yumuşak karanlık sinematik vinyet */}
          <div className="cinema-vignette" aria-hidden="true" />

          {/* Katman 4: Kısa, öz, Apple tarzı fade-in/out tipografi */}
          <div className="cinema-story">
            {STORY_BEATS.map((beat, idx) => (
              <section
                key={beat.id}
                ref={(el) => {
                  beatRefs.current[idx] = el;
                }}
                className={`story-beat story-beat--${beat.align}`}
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
