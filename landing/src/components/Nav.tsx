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
          <span>LocalInference</span>
        </a>

        <nav className="nav-links" aria-label="Primary">
          <a href="#demo">Demo</a>
          <a href="#why">Why</a>
          <a href="#api">API</a>
          <a href={REPO_URL} target="_blank" rel="noopener noreferrer" className="nav-github">
            <GitHub />
            GitHub
          </a>
        </nav>
      </div>
    </header>
  );
}
