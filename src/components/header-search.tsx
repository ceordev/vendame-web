"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Clock, Search, Sparkles, X } from "lucide-react";
import { categories, categoryLabel } from "@/lib/types";
import { Tooltip } from "./tooltip";

const RECENT_KEY = "vendame-recent-searches-v1";

function readRecent(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = JSON.parse(window.localStorage.getItem(RECENT_KEY) || "[]");
    return Array.isArray(raw)
      ? raw.filter((v): v is string => typeof v === "string" && v.trim().length > 0).slice(0, 5)
      : [];
  } catch {
    return [];
  }
}

function saveRecent(term: string): string[] {
  const clean = term.trim().slice(0, 80);
  if (!clean) return readRecent();
  const next = [
    clean,
    ...readRecent().filter((item) => item.toLowerCase() !== clean.toLowerCase()),
  ].slice(0, 5);
  try {
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors.
  }
  return next;
}

export function HeaderSearch() {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const [recent, setRecent] = useState<string[]>([]);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setRecent(readRecent());
  }, []);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  function runSearch(term: string) {
    const clean = term.trim();
    if (clean) setRecent(saveRecent(clean));
    setSearch(clean);
    setOpen(false);
    router.push(clean ? `/explorar?q=${encodeURIComponent(clean)}` : "/explorar");
  }

  function clearRecent() {
    setRecent([]);
    try {
      window.localStorage.removeItem(RECENT_KEY);
    } catch {
      // Ignore storage errors.
    }
  }

  const term = search.trim().toLowerCase();
  const matchingCategories = categories
    .slice(1)
    .filter((cat) =>
      !term
        ? true
        : categoryLabel(cat).toLowerCase().includes(term) ||
          cat.toLowerCase().includes(term),
    )
    .slice(0, 5);

  return (
    <div className="header-search-wrap" ref={wrapRef}>
      <form
        className="header-search"
        onSubmit={(e) => {
          e.preventDefault();
          runSearch(search);
        }}
      >
        <Search size={20} />
        <input
          aria-label="Buscar productos"
          placeholder="¿Qué estás buscando hoy?"
          value={search}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setSearch(e.target.value);
            setOpen(true);
          }}
        />
        {search && (
          <button
            type="button"
            className="header-search-clear"
            aria-label="Limpiar búsqueda"
            onClick={() => setSearch("")}
          >
            <X size={15} />
          </button>
        )}
        <Tooltip label="Buscar productos">
          <button aria-label="Buscar" type="submit">
            <Search size={20} />
          </button>
        </Tooltip>
      </form>

      {open && (recent.length > 0 || matchingCategories.length > 0) && (
        <div
          className="header-search-popover"
          role="listbox"
          aria-label="Sugerencias de búsqueda"
        >
          {recent.length > 0 && (
            <div className="search-popover-group">
              <div className="search-popover-head">
                <span>
                  <Clock size={12} aria-hidden="true" /> Búsquedas recientes
                </span>
                <button
                  type="button"
                  className="text-link"
                  onClick={clearRecent}
                >
                  Limpiar
                </button>
              </div>
              <div className="search-popover-chips">
                {recent.map((item) => (
                  <button
                    key={item}
                    type="button"
                    className="search-popover-chip"
                    onClick={() => runSearch(item)}
                  >
                    {item}
                  </button>
                ))}
              </div>
            </div>
          )}

          {matchingCategories.length > 0 && (
            <div className="search-popover-group">
              <div className="search-popover-head">
                <span>
                  <Sparkles size={12} aria-hidden="true" /> Categorías
                </span>
              </div>
              <div className="search-popover-list">
                {matchingCategories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    className="search-popover-item"
                    onClick={() => {
                      setOpen(false);
                      router.push(
                        `/explorar?category=${encodeURIComponent(cat)}`,
                      );
                    }}
                  >
                    <Search size={14} aria-hidden="true" />
                    <span>{categoryLabel(cat)}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
