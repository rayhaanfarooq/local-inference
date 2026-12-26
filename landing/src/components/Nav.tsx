import { useEffect, useState } from "react";
import { GitHub, Logo } from "./Icons";
import { REPO_URL } from "../data/links";

export function Nav() {
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header className={`nav ${scrolled ? "is-scrolled" : ""}`}>
      <div className="container nav-inner">
        <a href="#top" className="brand" aria-label="LocalInference home">
          <Logo className="brand-logo" />
          LocalInference
        </a>

        <nav className="nav-links" aria-label="Primary">
          <a href="#why">Why local</a>
          <a href="#demo">Live demo</a>
          <a href="#planner">VRAM planner</a>
          <a href="#api">API</a>
          <a href="#architecture">Architecture</a>
          <a href="#roadmap">Roadmap</a>
        </nav>

        <div className="nav-actions">
          <a href={REPO_URL} target="_blank" rel="noopener noreferrer" className="btn btn-outline btn-sm">
            <GitHub className="gh-icon" />
            Star on GitHub
          </a>
        </div>
      </div>
    </header>
  );
}
