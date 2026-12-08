/**
 * The colour pairs the design uses and their WCAG 2.2 contrast. The catalog (/design/) shows them and
 * tests/tokens.test.ts fails when one drops below its minimum, so a new colour set is checked before it ships.
 */
import { ACCENTS } from '../editor/config';

/** Reads the `--c-*` hex colours from tokens.css. */
export function parseColors(css: string): Record<string, string> {
  const colors: Record<string, string> = {};
  for (const [, name, value] of css.matchAll(/--c-([a-z]+):\s*(#[0-9a-fA-F]{6})\s*;/g)) colors[name] = value.toLowerCase();
  return colors;
}

function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Contrast ratio of two hex colours, 1 to 21. */
export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

/** A foreground on a background. min: 4.5 for text, 3 for UI parts such as the focus ring. */
export interface Pair {
  fg: string;
  bg: string;
  use: string;
  min: 4.5 | 3;
}

/** Colour names are the token names without `--c-`. */
export const PAIRS: Pair[] = [
  { fg: 'ink', bg: 'page', use: 'Text on the page', min: 4.5 },
  { fg: 'ink', bg: 'paper', use: 'Text on paper', min: 4.5 },
  { fg: 'muted', bg: 'page', use: 'Secondary text on the page', min: 4.5 },
  { fg: 'muted', bg: 'paper', use: 'Secondary text on paper', min: 4.5 },
  { fg: 'ink', bg: 'yellow', use: 'Primary button, chosen language', min: 4.5 },
  { fg: 'white', bg: 'danger', use: 'Record and delete buttons', min: 4.5 },
  { fg: 'danger', bg: 'paper', use: 'Error or delete text on paper', min: 4.5 },
  { fg: 'danger', bg: 'page', use: 'Recording label on the page', min: 4.5 },
  { fg: 'brand', bg: 'paper', use: 'Small headings in .prose', min: 4.5 },
  { fg: 'yellow', bg: 'brand', use: 'Site name and languages on the header band', min: 4.5 },
  { fg: 'white', bg: 'ink', use: 'Text on the video stage', min: 4.5 },
  { fg: 'ink', bg: 'page', use: 'Focus ring (--focus-ring) on the page', min: 3 },
  { fg: 'ink', bg: 'paper', use: 'Focus ring on paper', min: 3 },
  { fg: 'yellow', bg: 'brand', use: 'Focus ring on the header band', min: 3 },
  ...ACCENTS.map((a): Pair => ({ fg: 'ink', bg: a, use: `Student chip: ${a}`, min: 4.5 })),
];

export interface Check extends Pair {
  ratio: number;
  ok: boolean;
}

/** Every pair, measured with the given colours. A missing colour throws: the token set is incomplete. */
export function checkPairs(colors: Record<string, string>, pairs: Pair[] = PAIRS): Check[] {
  return pairs.map((p) => {
    const [fg, bg] = [colors[p.fg], colors[p.bg]];
    if (!fg || !bg) throw new Error(`Missing colour token: --c-${fg ? p.bg : p.fg}`);
    const ratio = contrast(fg, bg);
    return { ...p, ratio, ok: ratio >= p.min };
  });
}
