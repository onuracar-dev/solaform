import { ArrowUpRight, Compass, Home, Layers, LayoutGrid } from 'lucide-react';
import { NAV_PAGES } from '../data/solaformData';

const PAGE_ICONS = {
  home: Home,
  arazi: Compass,
  sistem: Layers,
  tipolojiler: LayoutGrid,
  basla: ArrowUpRight,
};

/**
 * SolaForm — Apple VisionOS / macOS Tarzı Yüzen Buzlu Cam Kapsül Dock
 * - Ana sayfada sinematik kaydırma boyunca görünmez (ekran %100 saf sinema!)
 * - Final sahnesinde ("Bize bırakın.") alt ortadan yaylanarak yükselir
 * - Sağ üstteki ufak .menu-dot ile istenilen anda açılıp kapatılabilir
 * - Alt sayfalarda alt ortada zarifçe sabit kalır
 */
export default function FloatingDock({
  activePage,
  visible,
  onNavigate,
  theme,
  onToggleTheme,
  dockManualOpen,
  onToggleManualDock,
  atFinale,
}) {
  const activeIdx = Math.max(
    0,
    NAV_PAGES.findIndex((p) => p.id === activePage)
  );
  const isHome = activePage === 'home';

  return (
    <>
      {/* Alt sayfalarda sol üstte fısıltı gibi sade marka dönüş imzası */}
      {!isHome && (
        <button
          type="button"
          className="page-brand-mark"
          onClick={() => onNavigate('home')}
          aria-label="SolaForm Ana Sayfaya Dön"
        >
          <span className="page-brand-mark__dot" aria-hidden="true" />
          <span>SOLAFORM</span>
        </button>
      )}

      {/* Sağ üst minimal kontrol grubu: Tema geçişi + Ana sahne hızlı menü noktası */}
      <div className="top-chrome">
        {isHome && !atFinale && (
          <button
            type="button"
            className={`chrome-dot chrome-dot--menu ${dockManualOpen ? 'is-open' : ''}`}
            onClick={onToggleManualDock}
            aria-label={dockManualOpen ? 'Gezinme çubuğunu gizle' : 'Sayfaları göster'}
            aria-expanded={dockManualOpen}
            title={dockManualOpen ? 'Menüyü gizle' : 'Sayfalar'}
          >
            <span className="chrome-dot__bars" aria-hidden="true">
              <i />
              <i />
            </span>
          </button>
        )}

        <button
          type="button"
          className="chrome-dot theme-dot"
          onClick={onToggleTheme}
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
      </div>

      {/* Yüzen Buzlu Cam Kapsül Dock */}
      <nav
        className={`glass-dock ${visible ? 'glass-dock--visible' : ''}`}
        aria-label="SolaForm sayfa gezinmesi"
        aria-hidden={!visible}
      >
        <div
          className="glass-dock__track"
          style={{ '--dock-count': NAV_PAGES.length, '--active-idx': activeIdx }}
        >
          <span className="glass-dock__indicator" aria-hidden="true" />
          {NAV_PAGES.map((item) => {
            const Icon = PAGE_ICONS[item.id];
            const isActive = item.id === activePage;
            return (
              <button
                key={item.id}
                type="button"
                className={`glass-dock__item ${isActive ? 'is-active' : ''}`}
                onClick={() => onNavigate(item.id)}
                aria-current={isActive ? 'page' : undefined}
                tabIndex={visible ? 0 : -1}
              >
                <Icon size={14} strokeWidth={1.75} aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
}
