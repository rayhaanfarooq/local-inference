import { useEffect, useState } from "react";
import { GitHub, Logo } from "./Icons";
import { REPO_URL } from "../data/links";

const LINKS = [
  ["#why", "Why local"],
  ["#demo", "Live demo"],
  ["#planner", "Memory"],
  ["#api", "API"],
  ["#architecture", "How it works"],
  ["#roadmap", "Roadmap"],
] as const;

export function Nav() {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);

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
          {LINKS.map(([href, label]) => (
            <a key={href} href={href}>
              {label}
            </a>
          ))}
        </nav>

        <div className="nav-actions">
          <a href={REPO_URL} target="_blank" rel="noopener noreferrer" className="btn btn-outline btn-sm">
            <GitHub className="gh-icon" />
            Star on GitHub
          </a>
          <button className="nav-toggle" aria-expanded={open} aria-controls="mobile-nav" onClick={() => setOpen((v) => !v)}>
            {open ? "Close" : "Menu"}
          </button>
        </div>
      </div>

      <nav id="mobile-nav" className={`nav-drawer ${open ? "open" : ""}`} aria-label="Mobile">
        {LINKS.map(([href, label]) => (
          <a key={href} href={href} onClick={() => setOpen(false)}>
            {label}
          </a>
        ))}
        <a href={REPO_URL} target="_blank" rel="noopener noreferrer" onClick={() => setOpen(false)}>
          Star on GitHub
        </a>
      </nav>
    </header>
  );
}
