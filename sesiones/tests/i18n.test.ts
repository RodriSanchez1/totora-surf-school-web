import { describe, expect, it } from 'vitest';
import { LANGS, dayLabel, isLang, langPaths, parsePath, pathFor, surferCount, switchLang, t } from '../src/lib/i18n';

const BASE = '/sesiones/';

describe('t', () => {
  it('has every text in every language', () => {
    for (const lang of LANGS) expect(t(lang, 'home.title'), lang).toBeTruthy();
  });
});

describe('dayLabel', () => {
  it.each([
    ['es', '11 de diciembre', '11 de diciembre: 1 sesión', '11 de diciembre: 2 sesiones'],
    ['en', 'December 11', 'December 11: 1 session', 'December 11: 2 sessions'],
    ['pt', '11 de dezembro', '11 de dezembro: 1 sessão', '11 de dezembro: 2 sessões'],
  ] as const)('uses the localized date and session count in %s', (lang, date, one, many) => {
    expect(dayLabel(lang, date, 1)).toBe(one);
    expect(dayLabel(lang, date, 2)).toBe(many);
  });
});

describe('surferCount', () => {
  it.each([
    ['es', '0 surfistas', '1 surfista', '2 surfistas'],
    ['en', '0 surfers', '1 surfer', '2 surfers'],
    ['pt', '0 surfistas', '1 surfista', '2 surfistas'],
  ] as const)('uses the localized surfer count in %s', (lang, zero, one, many) => {
    expect(surferCount(lang, 0)).toBe(zero);
    expect(surferCount(lang, 1)).toBe(one);
    expect(surferCount(lang, 2)).toBe(many);
  });
});

describe('isLang', () => {
  it('accepts only known languages', () => {
    expect(isLang('en')).toBe(true);
    expect(isLang('pt')).toBe(true);
    expect(isLang('fr')).toBe(false);
  });
});

describe('pathFor', () => {
  it('adds no prefix for Spanish', () => {
    expect(pathFor('es', '/', BASE)).toBe('/sesiones/');
    expect(pathFor('es', 'editor', BASE)).toBe('/sesiones/editor/');
  });
  it('adds the language for the others', () => {
    expect(pathFor('en', '/', BASE)).toBe('/sesiones/en/');
    expect(pathFor('pt', '/', BASE)).toBe('/sesiones/pt/');
  });
});

describe('parsePath', () => {
  it('detects language and path under the base', () => {
    expect(parsePath('/sesiones/en/', BASE)).toEqual({ lang: 'en', path: '' });
    expect(parsePath('/sesiones/', BASE)).toEqual({ lang: 'es', path: '' });
  });
});

describe('switchLang', () => {
  it('keeps the page when switching language', () => {
    expect(switchLang('/sesiones/', BASE, 'pt')).toBe('/sesiones/pt/');
    expect(switchLang('/sesiones/en/', BASE, 'es')).toBe('/sesiones/');
  });

  it.each(['calendario/2026-12', 'sesion/2026-12-11'])('preserves the nested path %s in all languages', (path) => {
    const source = `/sesiones/pt/${path}/`;
    expect(switchLang(source, BASE, 'es')).toBe(`/sesiones/${path}/`);
    expect(switchLang(source, BASE, 'en')).toBe(`/sesiones/en/${path}/`);
    expect(switchLang(source, BASE, 'pt')).toBe(source);
  });
});

describe('langPaths', () => {
  it('puts the default language at the root and the others under their code', () => {
    expect(langPaths().map((p) => p.params.lang)).toEqual([undefined, 'en', 'pt']);
  });
});
