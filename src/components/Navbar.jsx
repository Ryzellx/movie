import { useState } from "react";
import { Link, NavLink } from "react-router-dom";

export default function Navbar() {
  const [menuOpen, setMenuOpen] = useState(false);
  const quickLinkClass =
    "rounded-full border border-red-500/40 bg-red-500/10 px-3 py-1.5 text-xs font-semibold uppercase tracking-wide text-red-200 transition hover:bg-red-500/20";

  const navClass = ({ isActive }) =>
    `rounded-full px-3 py-1.5 text-sm transition ${
      isActive ? "bg-white/10 text-white" : "text-zinc-300 hover:text-white"
    }`;

  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-zinc-950/75 backdrop-blur-xl">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6 lg:px-8">
        <Link to="/" className="font-heading text-xl font-bold tracking-tight text-white">
          Ze<span className="bg-gradient-to-r from-red-700 to-red-500 bg-clip-text text-transparent">Flix</span>
        </Link>

        <button
          type="button"
          className="rounded-lg border border-white/15 p-2 text-zinc-300 md:hidden"
          onClick={() => setMenuOpen((prev) => !prev)}
          aria-expanded={menuOpen}
          aria-controls="mobile-nav"
        >
          <span className="sr-only">Toggle menu</span>
          {menuOpen ? (
            <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M6 6L18 18M18 6L6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          ) : (
            <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M4 7H20M4 12H20M4 17H20" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          )}
        </button>

        <nav className="hidden items-center gap-2 md:flex">
          <NavLink to="/" className={navClass}>
            Home
          </NavLink>
          <NavLink to="/about" className={navClass}>
            About
          </NavLink>
          <NavLink to="/contact" className={navClass}>
            Contact
          </NavLink>
          <Link to="/?section=history" className={quickLinkClass}>
            Riwayat
          </Link>
          <Link to="/?section=watchlist" className={quickLinkClass}>
            Watchlist
          </Link>
        </nav>
      </div>

      {menuOpen ? (
        <div id="mobile-nav" className="border-t border-white/10 bg-zinc-950/95 px-4 py-3 md:hidden">
          <div className="flex flex-col gap-2">
            <NavLink to="/" className={navClass} onClick={() => setMenuOpen(false)}>
              Home
            </NavLink>
            <NavLink to="/about" className={navClass} onClick={() => setMenuOpen(false)}>
              About
            </NavLink>
            <NavLink to="/contact" className={navClass} onClick={() => setMenuOpen(false)}>
              Contact
            </NavLink>
            <Link to="/?section=history" className={quickLinkClass} onClick={() => setMenuOpen(false)}>
              Riwayat
            </Link>
            <Link to="/?section=watchlist" className={quickLinkClass} onClick={() => setMenuOpen(false)}>
              Watchlist
            </Link>
          </div>
        </div>
      ) : null}
    </header>
  );
}
