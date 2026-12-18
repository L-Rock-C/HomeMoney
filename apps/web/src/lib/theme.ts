export type ThemeMode = 'light' | 'dark' | 'aero';

export const THEME_STORAGE_KEY = 'homemoney-theme';
export const AERO_WALLPAPER_STORAGE_KEY = 'homemoney-aero-wallpaper';

const WALLPAPER_URLS: Record<string, string> = {
  'aero-waves': '/wallpapers/aero-waves.jpg',
  'aero-flora': '/wallpapers/aero-flora.jpg',
  'aero-sky': '/wallpapers/aero-sky.png',
  'aero-teal': '/wallpapers/aero-teal.png',
  'aero-blue': '/wallpapers/aero-blue.jpg',
};

export function resolveAeroWallpaperUrl(wallpaperId?: string | null): string {
  return (wallpaperId && WALLPAPER_URLS[wallpaperId]) || WALLPAPER_URLS['aero-blue'];
}

export function getStoredTheme(): ThemeMode {
  if (typeof window === 'undefined') return 'light';
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY) || localStorage.getItem('theme');
    if (saved === 'dark' || saved === 'aero' || saved === 'light') {
      return saved;
    }
  } catch {}
  return 'light';
}

export function applyThemeToDocument(theme: ThemeMode): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {}
  document.documentElement.classList.remove('dark', 'theme-aero');
  if (theme === 'dark') {
    document.documentElement.classList.add('dark');
  } else if (theme === 'aero') {
    document.documentElement.classList.add('theme-aero');
    const savedWp = localStorage.getItem(AERO_WALLPAPER_STORAGE_KEY);
    document.documentElement.style.setProperty('--aero-bg-image', `url('${resolveAeroWallpaperUrl(savedWp)}')`);
  }
}

export function getNextTheme(current: ThemeMode): ThemeMode {
  const order: ThemeMode[] = ['light', 'dark', 'aero'];
  return order[(order.indexOf(current) + 1) % order.length];
}
