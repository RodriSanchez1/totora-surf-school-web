import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { avatarSvg, avatarUrl } from '../lib/roster/avatar';

describe('avatar', () => {
  it('draws a stable svg per name', () => {
    expect(avatarSvg('Ana').startsWith('<svg')).toBe(true);
    expect(avatarSvg('Ana')).toBe(avatarSvg('Ana'));
    expect(avatarSvg('Ana')).not.toBe(avatarSvg('Leo'));
  });
  it('makes a data url', () => {
    expect(avatarUrl('Ana').startsWith('data:image/svg+xml')).toBe(true);
    expect(avatarUrl('Ana')).toBe(avatarUrl('Ana'));
  });
  it.each(['Ana', 'Leo', 'Mara'])('is identical to the build output for %s', (name) => {
    const file = readFileSync(`public/avatars/demo-${name.toLowerCase()}.svg`, 'utf8');
    expect(avatarSvg(name)).toBe(file);
  });
});
