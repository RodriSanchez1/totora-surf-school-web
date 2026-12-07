import { describe, expect, it } from 'vitest';
import { LANGS, isLang, langPaths, parsePath, pathFor, switchLang, t } from '../src/lib/i18n';

const BASE = '/sesiones/';

describe('t', () => {
  it('has every text in every language', () => {
    for (const lang of LANGS) expect(t(lang, 'home.title'), lang).toBeTruthy();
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
});

describe('langPaths', () => {
  it('puts the default language at the root and the others under their code', () => {
    expect(langPaths().map((p) => p.params.lang)).toEqual([undefined, 'en', 'pt']);
  });
});
