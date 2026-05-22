"use client";
import { useEffect, useState } from "react";

export default function ThemeToggle() {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    setDark(document.documentElement.classList.contains("dark"));
  }, []);
  function toggle() {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
    localStorage.setItem("dx_theme", next ? "dark" : "light");
  }
  return (
    <button
      onClick={toggle}
      className="h-9 px-3 rounded-md border border-zinc-200 dark:border-zinc-800 text-sm hover:bg-zinc-100 dark:hover:bg-zinc-900 transition"
      aria-label="Toggle theme"
    >
      {dark ? "Claro" : "Oscuro"}
    </button>
  );
}
