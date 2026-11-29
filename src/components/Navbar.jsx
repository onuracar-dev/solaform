import { useEffect, useState } from 'react';
import { Compass, Menu, Moon, Sun, X } from 'lucide-react';
import './Navbar.css';

const NAV_LINKS = [
  { href: '#insa-sahnesi', label: '3D İnşa' },
  { href: '#arazi-secimi', label: 'Arazi Seçimi' },
  { href: '#bina-simulatoru', label: 'Simülatör' },
  { href: '#konseptler', label: 'Konseptler' },
  { href: '#surec', label: 'Nasıl Çalışır' },
];

export default function Navbar({ theme, onToggleTheme }) {
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <header className={`site-nav ${scrolled ? 'site-nav--scrolled' : ''}`}>
      <div className="arch-container site-nav__inner">
        <a href="#top" className="brand-mark" aria-label="SolaForm Ana Sayfa">
          <span className="brand-mark__emblem" aria-hidden="true">
            <svg viewBox="0 0 36 36" fill="none">
              <rect
                x="1.5"
                y="1.5"
                width="33"
                height="33"
                rx="8"
                stroke="currentColor"
                strokeOpacity="0.24"
              />
              <path
                d="M7 25.5L18 9.5L29 25.5H7Z"
                stroke="var(--accent-solar)"
                strokeWidth="2.1"
                strokeLinejoin="round"
              />
              <path
                d="M12.5 25.5L18 17.5L23.5 25.5"
                stroke="var(--accent-eco)"
                strokeWidth="1.9"
                strokeLinejoin="round"
              />
              <circle cx="26.5" cy="10" r="2.7" fill="var(--accent-solar)" />
            </svg>
          </span>
          <span className="brand-mark__text">
            <strong>SolaForm</strong>
            <small>Biyoklimatik Stüdyo</small>
          </span>
        </a>

        <nav className="site-nav__links" aria-label="Ana gezinme">
          {NAV_LINKS.map((item) => (
            <a key={item.href} href={item.href} className="site-nav__link">
              {item.label}
            </a>
          ))}
        </nav>

        <div className="site-nav__actions">
          <button
            type="button"
            className="theme-toggle"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Aydınlık mimari pafta temasına geç' : 'Koyu stüdyo temasına geç'}
            title={theme === 'dark' ? 'Aydınlık Pafta Modu' : 'Koyu CAD Modu'}
          >
            {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
            <span className="theme-toggle__label">{theme === 'dark' ? 'Pafta' : 'CAD'}</span>
          </button>

          <a href="#arazi-secimi" className="arch-btn arch-btn--primary arch-btn--sm site-nav__cta">
            <Compass size={15} />
            <span>Araziyi Seç</span>
          </a>

          <button
            type="button"
            className="site-nav__burger"
            onClick={() => setMenuOpen((open) => !open)}
            aria-expanded={menuOpen}
            aria-label="Menüyü aç veya kapat"
          >
            {menuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </div>

      {/* Mobil Açılır Menü */}
      <div className={`mobile-drawer ${menuOpen ? 'mobile-drawer--open' : ''}`}>
        <div className="arch-container mobile-drawer__inner">
          {NAV_LINKS.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="mobile-drawer__link"
              onClick={() => setMenuOpen(false)}
            >
              {item.label}
            </a>
          ))}
          <a
            href="#arazi-secimi"
            className="arch-btn arch-btn--primary"
            onClick={() => setMenuOpen(false)}
          >
            <Compass size={16} />
            <span>Canlı Arazi Demosuna Git</span>
          </a>
        </div>
      </div>
    </header>
  );
}
