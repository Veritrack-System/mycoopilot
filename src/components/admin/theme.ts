const KEY = "cp-admin-theme";

/** Inline in <head> so the first paint already has the right theme (no flash). */
export const THEME_BOOT_SCRIPT = `try{if(localStorage.getItem("${KEY}")==="dark")document.documentElement.classList.add("dark")}catch(e){}`;

export function isDarkTheme(): boolean {
  return document.documentElement.classList.contains("dark");
}

export function setDarkTheme(dark: boolean): void {
  document.documentElement.classList.toggle("dark", dark);
  try {
    localStorage.setItem(KEY, dark ? "dark" : "light");
  } catch {
    // Storage blocked: the choice lasts for this page only.
  }
}

/** Leaving the admin for the public site must not keep the dark class. */
export function clearAdminTheme(): void {
  document.documentElement.classList.remove("dark");
}
