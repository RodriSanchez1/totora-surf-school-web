import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { checkPairs, contrast, parseColors } from '../src/lib/contrast';

const colors = parseColors(readFileSync('src/styles/tokens.css', 'utf8'));

describe('contrast', () => {
  it('matches known WCAG ratios', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrast('#ffffff', '#ffffff')).toBe(1);
    expect(contrast('#767676', '#ffffff')).toBeCloseTo(4.54, 2);
  });
});

describe('tokens.css', () => {
  it('meets WCAG 2.2 AA on every pair the design uses', () => {
    const fails = checkPairs(colors)
      .filter((c) => !c.ok)
      .map((c) => `${c.use}: --c-${c.fg} on --c-${c.bg} is ${c.ratio.toFixed(2)}:1, needs ${c.min}`);
    expect(fails).toEqual([]);
  });

  it('keeps delete and errors apart from the student accents', () => {
    expect(colors.danger).toBeDefined();
    expect(colors.danger).not.toBe(colors.red);
  });
});
