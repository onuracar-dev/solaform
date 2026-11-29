import { useTheme } from './hooks/useTheme';
import { useScrollEffects } from './hooks/useScrollEffects';
import Navbar from './components/Navbar';
import Hero from './components/Hero';
import ScrollArchitecture from './components/ScrollArchitecture';

export default function App() {
  const { theme, toggleTheme } = useTheme();
  useScrollEffects();

  return (
    <>
      <div className="scroll-progress-bar" aria-hidden="true" />
      <Navbar theme={theme} onToggleTheme={toggleTheme} />
      <main>
        <Hero />
        <ScrollArchitecture theme={theme} />
      </main>
    </>
  );
}
