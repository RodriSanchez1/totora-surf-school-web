import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { THEME_TOKENS, THEMES } from '../src/styles/themes/registry';

const DIR = 'src/styles/themes';
const cssIds = readdirSync(DIR)
  .filter((f) => f.endsWith('.css'))
  .map((f) => f.replace(/\.css$/, ''))
  .sort();
const registryIds = THEMES.map((t) => t.id).sort();

/** The custom properties a theme file sets inside its `:root[data-theme='<id>']` block. */
function themeTokens(id: string): string[] {
  const css = readFileSync(`${DIR}/${id}.css`, 'utf8');
  const block = css.match(new RegExp(`:root\\[data-theme=['"]${id}['"]\\]\\s*\\{([\\s\\S]*?)\\n\\}`));
  if (!block) return [];
  return [...block[1].matchAll(/^\s*(--[a-z0-9-]+)\s*:/gm)].map((m) => m[1]).sort();
}

describe('theme registry', () => {
  it('has a CSS file for every theme and a theme for every CSS file', () => {
    expect(cssIds).toEqual(registryIds);
  });

  it('has unique ids', () => {
    expect(new Set(registryIds).size).toBe(registryIds.length);
  });

  it.each(registryIds)('%s sets exactly the shared theme tokens, scoped by data-theme', (id) => {
    expect(themeTokens(id)).toEqual([...THEME_TOKENS].sort());
  });

  it('the site theme is registered', () => {
    const theme = readFileSync('src/data/site.yaml', 'utf8').match(/^\s*theme:\s*(\S+)/m)?.[1];
    expect(registryIds).toContain(theme);
  });
});

describe('tokens.css', () => {
  it('leaves type and shape to the themes', () => {
    const css = readFileSync('src/styles/tokens.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const set = THEME_TOKENS.filter((name) => new RegExp(`${name}\\s*:`).test(css));
    expect(set).toEqual([]);
  });
});
