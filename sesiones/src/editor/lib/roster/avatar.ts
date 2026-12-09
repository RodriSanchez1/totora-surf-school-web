import { createAvatar } from '@dicebear/core';
import * as adventurer from '@dicebear/adventurer';

// Background colors from src/styles/tokens.css (--c-yellow, --c-sky, --c-page).
export const AVATAR_BACKGROUNDS = ['fecb46', '4aa0d8', 'e3f0f9'];

export function avatarSvg(name: string): string {
  return createAvatar(adventurer, { seed: name, backgroundColor: AVATAR_BACKGROUNDS }).toString();
}

const urls = new Map<string, string>();

export function avatarUrl(name: string): string {
  let url = urls.get(name);
  if (!url) {
    url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(avatarSvg(name));
    urls.set(name, url);
  }
  return url;
}
