/**
 * The themes of the design system. Every theme sets the same type and shape tokens (THEME_TOKENS) in
 * src/styles/themes/<id>.css, scoped by `:root[data-theme="<id>"]`; the colours are the project's palette in tokens.css.
 * The site picks its theme in src/data/site.yaml (`theme`). The catalog (/design/ and /design/themes/<id>/) reads this
 * file, and tests/themes.test.ts checks that each entry has its CSS file and the other way round.
 */

/** Tokens every theme sets. Components read only these and the palette, so they work under any theme unchanged. */
export const THEME_TOKENS = [
  '--font-display',
  '--font-head',
  '--font-strong',
  '--font-body',
  '--head-case',
  '--head-tracking',
  '--h3-size',
  '--border-w',
  '--radius',
  '--radius-control',
  '--shadow-d',
  '--band-pattern',
  '--band-border-w',
  '--band-pad',
  '--brand-size',
] as const;

export interface Theme {
  id: string;
  name: string;
  /** One line, in Spanish: what the theme looks like. */
  description: string;
  /** Where and when the look was born. */
  origin: string;
  /** The family behind each font token. */
  fonts: { display: string; head: string; strong: string; body: string };
  /** Borders, corners, shadows, case. */
  shape: string;
  /** Who uses it. `note` says how far the project has adopted it. */
  projects: { name: string; note?: string }[];
}

export const THEMES: Theme[] = [
  {
    id: 'marejada',
    name: 'Marejada',
    description: 'Redondeado y amable: títulos en Fredoka, texto en Inter, botones píldora y oleaje en la banda.',
    origin: 'Totora Surf School sessions site, 07/12/2026',
    fonts: { display: 'Fredoka', head: 'Fredoka', strong: 'Fredoka', body: 'Inter' },
    shape: 'Sentence case, pill buttons, 18 px cards, 3 px ink borders, 4 px hard ink shadow, swell rings on the header band.',
    projects: [{ name: 'Totora sesiones' }],
  },
  {
    id: 'desplayado',
    name: 'Desplayado',
    description: 'Póster de surf: títulos en Bungee, mayúsculas, esquinas de 8 px y sombra dura.',
    origin: 'surftriplapedre, the La Pedrera surftrip site',
    fonts: { display: 'Bungee Shade', head: 'Bungee', strong: 'Archivo Black', body: 'system-ui' },
    shape: 'Uppercase heads, 8 px corners on cards and buttons, 3 px ink borders, 4 px hard ink shadow, flat header band.',
    projects: [{ name: 'surftriplapedre', note: 'same look, but it has not adopted the theme files yet' }],
  },
];

export const THEME_IDS = THEMES.map((t) => t.id);

export function themeById(id: string): Theme {
  const theme = THEMES.find((t) => t.id === id);
  if (!theme) throw new Error(`Unknown theme "${id}". Registered: ${THEME_IDS.join(', ')}`);
  return theme;
}
