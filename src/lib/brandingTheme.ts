import type {
  OrgBorderRadiusPreset,
  OrgSurfacePreset,
  OrgThemeConfig,
  SettingsAccentPreset,
  SettingsThemePreference,
  UserSettingsPreferences,
} from '../types';

export const ACCENT_PRESET_COLORS: Record<Exclude<SettingsAccentPreset, 'org_default' | 'custom'>, { label: string; hex: string }> = {
  terracotta: { label: 'Cuivre Teranex', hex: '#ec7d43' },
  cobalt: { label: 'Bleu Souverain', hex: '#2563eb' },
  emerald: { label: 'Émeraude ONG', hex: '#0F9D73' },
  indigo: { label: 'Indigo Corporate', hex: '#4f46e5' },
  gold: { label: 'Or Prestige', hex: '#c58011' },
};

export const WHITE_LABEL_PRESETS: Array<{
  id: string;
  label: string;
  description: string;
  primaryColor: string;
  secondaryColor: string;
  cardBorderColor: string;
  surfacePreset: OrgSurfacePreset;
  borderRadiusPreset: OrgBorderRadiusPreset;
}> = [
  {
    id: 'teranex_copper',
    label: 'Teranex Prestige (Cuivre)',
    description: 'Identité signature Teranex ivoire & cuivre',
    primaryColor: '#ec7d43',
    secondaryColor: '#0B1F3A',
    cardBorderColor: '',
    surfacePreset: 'ivory',
    borderRadiusPreset: 'balanced',
  },
  {
    id: 'sovereign_blue',
    label: 'Institution & Ministère',
    description: 'Bleu régalien et ardoise sobre pour organismes publics',
    primaryColor: '#1d4ed8',
    secondaryColor: '#0f172a',
    cardBorderColor: '#93c5fd',
    surfacePreset: 'slate',
    borderRadiusPreset: 'sharp',
  },
  {
    id: 'ngo_emerald',
    label: 'ONG & Programmes Terrain',
    description: 'Émeraude humanitaire haute lisibilité',
    primaryColor: '#0F9D73',
    secondaryColor: '#064e3b',
    cardBorderColor: '#6ee7b7',
    surfacePreset: 'pure',
    borderRadiusPreset: 'balanced',
  },
  {
    id: 'obsidian_gold',
    label: 'Prestige Or & Marine',
    description: 'Direction générale, conseil et cabinets',
    primaryColor: '#b47412',
    secondaryColor: '#071426',
    cardBorderColor: '#d9a441',
    surfacePreset: 'sand',
    borderRadiusPreset: 'balanced',
  },
  {
    id: 'corporate_indigo',
    label: 'Corporate Tech Indigo',
    description: 'Esthétique SaaS moderne arrondie',
    primaryColor: '#4f46e5',
    secondaryColor: '#1e1b4b',
    cardBorderColor: '#a5b4fc',
    surfacePreset: 'pure',
    borderRadiusPreset: 'rounded',
  },
];

function parseHexRgb(hex: string): { r: number; g: number; b: number } | null {
  const clean = (hex || '').trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function rgbToHex(r: number, g: number, b: number): string {
  return `#${[r, g, b].map((v) => clampByte(v).toString(16).padStart(2, '0')).join('')}`;
}

export function hexWithAlpha(hex: string, alpha: number): string {
  const rgb = parseHexRgb(hex);
  if (!rgb) return `rgba(236, 125, 67, ${alpha})`;
  return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${alpha})`;
}

export function mixHex(hexA: string, hexB: string, weightA: number): string {
  const a = parseHexRgb(hexA);
  const b = parseHexRgb(hexB);
  if (!a || !b) return hexA;
  const w = Math.max(0, Math.min(1, weightA));
  return rgbToHex(
    a.r * w + b.r * (1 - w),
    a.g * w + b.g * (1 - w),
    a.b * w + b.b * (1 - w),
  );
}

function relativeLuminance(hex: string): number {
  const rgb = parseHexRgb(hex);
  if (!rgb) return 0;
  const channel = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * channel(rgb.r) + 0.7152 * channel(rgb.g) + 0.0722 * channel(rgb.b);
}

export function getContrastRatio(hexA: string, hexB: string): number {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2));
}

export function getAccessibleButtonInk(bgHex: string): string {
  const whiteContrast = getContrastRatio(bgHex, '#ffffff');
  const darkContrast = getContrastRatio(bgHex, '#111827');
  return whiteContrast >= darkContrast ? '#ffffff' : '#111827';
}

export function getAccessibleAccentText(accentHex: string, isDark: boolean): string {
  const bg = isDark ? '#121212' : '#fffcf6';
  let candidate = accentHex;
  for (let i = 0; i < 6; i++) {
    if (getContrastRatio(candidate, bg) >= 4.5) return candidate;
    candidate = isDark ? mixHex(candidate, '#ffffff', 0.78) : mixHex(candidate, '#0f172a', 0.78);
  }
  return candidate;
}

export function hexToRgbTuple(hex?: string): [number, number, number] {
  const rgb = parseHexRgb(hex || '');
  return rgb ? [rgb.r, rgb.g, rgb.b] : [11, 31, 58];
}

let activeOrgThemeSnapshot: OrgThemeConfig | null = null;
let activeUserPrefsSnapshot: UserSettingsPreferences | null = null;
let defaultDocumentTitle = 'Teranga Prestige Digital';
let defaultFaviconHref: string | null = null;

export function getActiveWhiteLabelConfig(): OrgThemeConfig | null {
  return activeOrgThemeSnapshot;
}

export function getActiveUserPreferences(): UserSettingsPreferences | null {
  return activeUserPrefsSnapshot;
}

export function applyShellThemeMode(themeMode: SettingsThemePreference): boolean {
  if (typeof document === 'undefined') return false;
  const prefersDark =
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-color-scheme: dark)').matches;
  const shouldDark = themeMode === 'dark' || (themeMode === 'system' && prefersDark);
  if (shouldDark) {
    document.documentElement.classList.add('dark');
    try {
      localStorage.setItem('tpd_theme', 'dark');
    } catch {
      // ignore storage errors
    }
  } else {
    document.documentElement.classList.remove('dark');
    try {
      localStorage.setItem('tpd_theme', 'light');
    } catch {
      // ignore storage errors
    }
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('tpd-theme-sync', { detail: { isDark: shouldDark } }));
  }
  return shouldDark;
}

export function applyRuntimeBrandingAndPrefs(options: {
  orgTheme?: OrgThemeConfig | null;
  userPrefs?: UserSettingsPreferences | null;
  pageTitle?: string;
  isAuthenticated?: boolean;
}): void {
  if (typeof document === 'undefined') return;

  if (options.orgTheme !== undefined) {
    activeOrgThemeSnapshot = options.orgTheme;
  }
  if (options.userPrefs !== undefined) {
    activeUserPrefsSnapshot = options.userPrefs;
  }

  const orgTheme = activeOrgThemeSnapshot;
  const prefs = activeUserPrefsSnapshot;
  const root = document.documentElement;
  const style = root.style;
  const isDark = root.classList.contains('dark');

  // 1. Resolve active accent color (Personal override > Org White-Label > CSS default)
  let resolvedAccent: string | null = null;
  if (prefs?.accentPreset && prefs.accentPreset !== 'org_default') {
    if (prefs.accentPreset === 'custom' && prefs.customAccentHex && parseHexRgb(prefs.customAccentHex)) {
      resolvedAccent = prefs.customAccentHex;
    } else if (prefs.accentPreset in ACCENT_PRESET_COLORS) {
      resolvedAccent =
        ACCENT_PRESET_COLORS[prefs.accentPreset as Exclude<SettingsAccentPreset, 'org_default' | 'custom'>].hex;
    }
  } else if (orgTheme?.useWhiteLabelColors && orgTheme.primaryColor && parseHexRgb(orgTheme.primaryColor)) {
    resolvedAccent = orgTheme.primaryColor;
  }

  if (resolvedAccent) {
    style.setProperty('--bjork-accent', resolvedAccent);
    style.setProperty('--bjork-accent-hover', mixHex(resolvedAccent, '#ffffff', 0.84));
    style.setProperty('--bjork-accent-soft', hexWithAlpha(resolvedAccent, isDark ? 0.14 : 0.1));
    style.setProperty('--bjork-accent-muted', hexWithAlpha(resolvedAccent, isDark ? 0.28 : 0.22));
    style.setProperty('--blk-accent-fill', resolvedAccent);
    style.setProperty('--blk-accent-fill-ink', getAccessibleButtonInk(resolvedAccent));
    style.setProperty('--blk-accent-ink', getAccessibleAccentText(resolvedAccent, isDark));
    style.setProperty('--bjork-accent-foreground', getAccessibleButtonInk(resolvedAccent));
  } else {
    style.removeProperty('--bjork-accent');
    style.removeProperty('--bjork-accent-hover');
    style.removeProperty('--bjork-accent-soft');
    style.removeProperty('--bjork-accent-muted');
    style.removeProperty('--blk-accent-fill');
    style.removeProperty('--blk-accent-fill-ink');
    style.removeProperty('--blk-accent-ink');
    style.removeProperty('--bjork-accent-foreground');
  }

  // 2. Surface preset (light mode only; dark mode stays cohesive obsidian)
  const surfacePreset = orgTheme?.surfacePreset;
  if (!isDark && surfacePreset && surfacePreset !== 'ivory') {
    if (surfacePreset === 'slate') {
      style.setProperty('--bjork-bg', '#f1f5f9');
      style.setProperty('--bjork-surface', '#ffffff');
      style.setProperty('--bjork-panel', '#f8fafc');
      style.setProperty('--bjork-field-inset', '#f1f5f9');
    } else if (surfacePreset === 'pure') {
      style.setProperty('--bjork-bg', '#fafafa');
      style.setProperty('--bjork-surface', '#ffffff');
      style.setProperty('--bjork-panel', '#f4f4f5');
      style.setProperty('--bjork-field-inset', '#f4f4f5');
    } else if (surfacePreset === 'sand') {
      style.setProperty('--bjork-bg', '#f4efe6');
      style.setProperty('--bjork-surface', '#fdfaf3');
      style.setProperty('--bjork-panel', '#f6efe3');
      style.setProperty('--bjork-field-inset', '#ede4d4');
    }
  } else {
    style.removeProperty('--bjork-bg');
    style.removeProperty('--bjork-surface');
    style.removeProperty('--bjork-panel');
    style.removeProperty('--bjork-field-inset');
  }

  // 3. Card border style (Uniform white card borders across all dashboard pages; keep --bjork-border for inputs/dividers)
  style.setProperty('--tp-card-border', '#ffffff');
  style.setProperty('--tp-card-border-strong', '#ffffff');

  const borderPref = prefs?.cardBorderStyle || 'copper';
  const orgBorderHex = orgTheme?.cardBorderColor && parseHexRgb(orgTheme.cardBorderColor) ? orgTheme.cardBorderColor : null;
  if (borderPref === 'accent' && (resolvedAccent || orgTheme?.primaryColor)) {
    const hex = resolvedAccent || orgTheme!.primaryColor;
    style.setProperty('--bjork-border', hexWithAlpha(hex, isDark ? 0.36 : 0.34));
    style.setProperty('--bjork-border-strong', hexWithAlpha(hex, 0.56));
  } else if (borderPref === 'neutral') {
    style.setProperty('--bjork-border', isDark ? 'rgba(148, 163, 184, 0.24)' : 'rgba(148, 163, 184, 0.42)');
    style.setProperty('--bjork-border-strong', isDark ? 'rgba(148, 163, 184, 0.4)' : 'rgba(100, 116, 139, 0.55)');
  } else if (borderPref === 'subtle') {
    style.setProperty('--bjork-border', isDark ? 'rgba(255, 255, 255, 0.1)' : 'rgba(15, 23, 42, 0.11)');
    style.setProperty('--bjork-border-strong', isDark ? 'rgba(255, 255, 255, 0.2)' : 'rgba(15, 23, 42, 0.22)');
  } else if (orgBorderHex) {
    style.setProperty('--bjork-border', hexWithAlpha(orgBorderHex, isDark ? 0.38 : 0.45));
    style.setProperty('--bjork-border-strong', hexWithAlpha(orgBorderHex, 0.65));
  } else {
    style.removeProperty('--bjork-border');
    style.removeProperty('--bjork-border-strong');
  }

  // 4. Typography scale, radius & accessibility attributes
  const fontScale = prefs?.fontScale || 'normal';
  root.setAttribute('data-font-scale', fontScale);

  const radiusStyle = prefs?.borderRadiusStyle || orgTheme?.borderRadiusPreset || 'balanced';
  root.setAttribute('data-radius', radiusStyle);

  root.setAttribute('data-density', prefs?.compactDensity ? 'compact' : 'standard');
  root.setAttribute('data-reduced-motion', prefs?.reducedMotion ? 'true' : 'false');
  root.setAttribute('data-high-contrast', prefs?.highContrastText ? 'true' : 'false');

  // 5. Document Title (White-label aware)
  if (!defaultDocumentTitle && document.title) {
    defaultDocumentTitle = document.title;
  }
  const activeBrandName = orgTheme?.displayName?.trim();
  if (options.isAuthenticated && activeBrandName) {
    document.title = options.pageTitle ? `${options.pageTitle} · ${activeBrandName}` : activeBrandName;
  } else if (activeBrandName && orgTheme?.hidePlatformWatermark) {
    document.title = options.pageTitle ? `${options.pageTitle} · ${activeBrandName}` : activeBrandName;
  } else {
    document.title = options.pageTitle ? `${options.pageTitle} · Teranga Prestige Digital` : defaultDocumentTitle;
  }

  // 6. Dynamic Favicon
  const existingIcon = document.querySelector<HTMLLinkElement>('link[rel~="icon"]');
  if (existingIcon && defaultFaviconHref === null) {
    defaultFaviconHref = existingIcon.href;
  }
  if (orgTheme?.faviconUrl) {
    let iconLink = document.querySelector<HTMLLinkElement>('link[data-tpd-favicon="true"]');
    if (!iconLink) {
      iconLink = document.createElement('link');
      iconLink.rel = 'icon';
      iconLink.setAttribute('data-tpd-favicon', 'true');
      document.head.appendChild(iconLink);
    }
    iconLink.href = orgTheme.faviconUrl;
    if (existingIcon && existingIcon !== iconLink) {
      existingIcon.href = orgTheme.faviconUrl;
    }
  } else if (existingIcon && defaultFaviconHref) {
    existingIcon.href = defaultFaviconHref;
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('tpd-branding-updated', { detail: { orgTheme, userPrefs: prefs } }));
  }
}

export function resetRuntimeBrandingDom(): void {
  activeOrgThemeSnapshot = null;
  activeUserPrefsSnapshot = null;
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const propsToClear = [
    '--bjork-accent',
    '--bjork-accent-hover',
    '--bjork-accent-soft',
    '--bjork-accent-muted',
    '--blk-accent-fill',
    '--blk-accent-fill-ink',
    '--blk-accent-ink',
    '--bjork-accent-foreground',
    '--bjork-bg',
    '--bjork-surface',
    '--bjork-panel',
    '--bjork-field-inset',
    '--tp-card-border',
    '--tp-card-border-strong',
    '--bjork-border',
    '--bjork-border-strong',
  ];
  for (const prop of propsToClear) {
    root.style.removeProperty(prop);
  }
  root.removeAttribute('data-font-scale');
  root.removeAttribute('data-radius');
  root.removeAttribute('data-density');
  root.removeAttribute('data-reduced-motion');
  root.removeAttribute('data-high-contrast');
  document.title = defaultDocumentTitle || 'Teranga Prestige Digital';
  const existingIcon = document.querySelector<HTMLLinkElement>('link[rel~="icon"]');
  if (existingIcon && defaultFaviconHref) {
    existingIcon.href = defaultFaviconHref;
  }
}
