import { useSyncExternalStore } from "react";

const KEY = "cp-admin-theme";

export type AdminTheme = "light" | "dark" | "system";

/** Inline in <head> so the first paint already matches the saved choice. */
export const THEME_BOOT_SCRIPT = `try{var t=localStorage.getItem("${KEY}");var d=t==="dark"||(t==="system"&&matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.classList.toggle("dark",d)}catch(e){}`;

function readTheme(): AdminTheme {
  try {
    const value = localStorage.getItem(KEY);
    if (value === "dark" || value === "light" || value === "system") return value;
  } catch {
    // Storage blocked: stay on the default light theme.
  }
  return "light";
}

function systemDark(): boolean {
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

export function resolveDark(theme: AdminTheme = readTheme()): boolean {
  if (theme === "dark") return true;
  if (theme === "light") return false;
  return systemDark();
}

export function applyAdminTheme(theme: AdminTheme = readTheme()): void {
  document.documentElement.classList.toggle("dark", resolveDark(theme));
}

export function isDarkTheme(): boolean {
  return document.documentElement.classList.contains("dark");
}

const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

function subscribeTheme(listener: () => void) {
  listeners.add(listener);
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  const onMedia = () => {
    if (readTheme() === "system") {
      applyAdminTheme("system");
      emit();
    }
  };
  media.addEventListener("change", onMedia);
  return () => {
    listeners.delete(listener);
    media.removeEventListener("change", onMedia);
  };
}

export function setAdminTheme(theme: AdminTheme): void {
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    // Storage blocked: the choice lasts for this page only.
  }
  applyAdminTheme(theme);
  emit();
}

export function setDarkTheme(dark: boolean): void {
  setAdminTheme(dark ? "dark" : "light");
}

export function useAdminTheme(): AdminTheme {
  return useSyncExternalStore(subscribeTheme, readTheme, () => "light" as AdminTheme);
}

/**
 * Keeps the saved theme on <html> for as long as the admin layout is mounted.
 * React hydration can strip a class the boot script added; this puts it back
 * before paint and again if a later render removes it. Cleanup runs only when
 * leaving the admin, so the public site stays light.
 */
export function lockAdminTheme(): () => void {
  applyAdminTheme();
  const node = document.documentElement;
  const observer = new MutationObserver(() => {
    const should = resolveDark();
    if (node.classList.contains("dark") !== should) node.classList.toggle("dark", should);
  });
  observer.observe(node, { attributes: true, attributeFilter: ["class"] });
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  const onMedia = () => {
    if (readTheme() === "system") applyAdminTheme("system");
  };
  media.addEventListener("change", onMedia);
  return () => {
    observer.disconnect();
    media.removeEventListener("change", onMedia);
    node.classList.remove("dark");
  };
}
