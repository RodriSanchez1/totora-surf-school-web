/**
 * UI strings of the sessions site, one table per language. To add a language: add its code to LANGS and its table
 * to `ui`. The routes come from LANGS (src/pages/[...lang]/), so no page file changes.
 * The editor has its own strings in src/editor/i18n.ts.
 */
export const LANGS = ['es', 'en', 'pt'] as const;
export type Lang = (typeof LANGS)[number];
export const DEFAULT_LANG: Lang = 'es';

const es = {
  'site.langLabel': 'Idioma',
  'site.htmlLang': 'es',
  'home.title': 'Sesiones',
  'home.intro': 'Aquí vas a encontrar tus sesiones de surf: los videos analizados y en qué trabajar.',
  'home.tools': 'Para los instructores',
  'home.editor': 'Editor de video',
  'home.editorText': 'Mira los videos de la sesión, dibuja sobre las olas y guarda capturas.',
  'calendar.title': 'Calendario de sesiones',
  'calendar.previous': 'Mes anterior',
  'calendar.next': 'Mes siguiente',
  'calendar.empty': 'Aún no hay sesiones este mes.',
  'calendar.dayOne': '{date}: {count} sesión',
  'calendar.dayMany': '{date}: {count} sesiones',
  'calendar.surferOne': '{count} surfista',
  'calendar.surferMany': '{count} surfistas',
  'session.morning': 'Mañana',
  'session.afternoon': 'Tarde',
  'session.back': 'Volver al calendario',
  'session.surfers': 'En el agua',
} as const;

export type UiKey = keyof typeof es;

const en: Record<UiKey, string> = {
  'site.langLabel': 'Language',
  'site.htmlLang': 'en',
  'home.title': 'Sessions',
  'home.intro': 'Your surf sessions will be here: the reviewed videos and what to work on.',
  'home.tools': 'For instructors',
  'home.editor': 'Video editor',
  'home.editorText': 'Watch the session videos, draw on the waves and save captures.',
  'calendar.title': 'Session calendar',
  'calendar.previous': 'Previous month',
  'calendar.next': 'Next month',
  'calendar.empty': 'No sessions this month yet.',
  'calendar.dayOne': '{date}: {count} session',
  'calendar.dayMany': '{date}: {count} sessions',
  'calendar.surferOne': '{count} surfer',
  'calendar.surferMany': '{count} surfers',
  'session.morning': 'Morning',
  'session.afternoon': 'Afternoon',
  'session.back': 'Back to calendar',
  'session.surfers': 'In the water',
};

const pt: Record<UiKey, string> = {
  'site.langLabel': 'Idioma',
  'site.htmlLang': 'pt-BR',
  'home.title': 'Sessões',
  'home.intro': 'Aqui você vai encontrar suas sessões de surf: os vídeos analisados e no que trabalhar.',
  'home.tools': 'Para os instrutores',
  'home.editor': 'Editor de vídeo',
  'home.editorText': 'Veja os vídeos da sessão, desenhe sobre as ondas e salve capturas.',
  'calendar.title': 'Calendário de sessões',
  'calendar.previous': 'Mês anterior',
  'calendar.next': 'Próximo mês',
  'calendar.empty': 'Ainda não há sessões neste mês.',
  'calendar.dayOne': '{date}: {count} sessão',
  'calendar.dayMany': '{date}: {count} sessões',
  'calendar.surferOne': '{count} surfista',
  'calendar.surferMany': '{count} surfistas',
  'session.morning': 'Manhã',
  'session.afternoon': 'Tarde',
  'session.back': 'Voltar ao calendário',
  'session.surfers': 'Na água',
};

const ui: Record<Lang, Record<UiKey, string>> = { es, en, pt };

export function t(lang: Lang, key: UiKey): string {
  return ui[lang][key];
}

export function dayLabel(lang: Lang, dateText: string, count: number): string {
  return t(lang, count === 1 ? 'calendar.dayOne' : 'calendar.dayMany')
    .replace('{count}', String(count))
    .replace('{date}', () => dateText);
}

export function surferCount(lang: Lang, count: number): string {
  return t(lang, count === 1 ? 'calendar.surferOne' : 'calendar.surferMany')
    .replace('{count}', String(count));
}

export function isLang(value: string): value is Lang {
  return (LANGS as readonly string[]).includes(value);
}

function trimSlashes(s: string): string {
  return s.replace(/^\/+|\/+$/g, '');
}

/** Builds an internal URL: base + language prefix + path, always with a trailing slash. */
export function pathFor(lang: Lang, path: string, base: string): string {
  const parts = [trimSlashes(base), lang === DEFAULT_LANG ? '' : lang, trimSlashes(path)].filter(Boolean);
  return parts.length ? `/${parts.join('/')}/` : '/';
}

/** Splits an internal URL into language and path, without base or prefix. */
export function parsePath(pathname: string, base: string): { lang: Lang; path: string } {
  let rest = trimSlashes(pathname);
  const b = trimSlashes(base);
  if (b && (rest === b || rest.startsWith(`${b}/`))) rest = trimSlashes(rest.slice(b.length));
  const [first, ...others] = rest.split('/');
  if (first && first !== DEFAULT_LANG && isLang(first)) return { lang: first, path: others.join('/') };
  return { lang: DEFAULT_LANG, path: rest };
}

/** The same page in another language. */
export function switchLang(pathname: string, base: string, target: Lang): string {
  return pathFor(target, parsePath(pathname, base).path, base);
}

/** The route parameter of each language: none for the default one, so it lives at the root. */
export function langPaths() {
  return LANGS.map((lang) => ({ params: { lang: lang === DEFAULT_LANG ? undefined : lang }, props: { lang } }));
}
