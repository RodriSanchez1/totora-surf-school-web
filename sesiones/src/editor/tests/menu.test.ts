import { describe, expect, it } from 'vitest';
import { archiveActions, placeMenu, shortcutsAvailable } from '../lib/review/menu';
import { initTour, type TourHooks } from '../lib/review/tour-page';

describe('Más disclosure actions', () => {
  it.each([
    [false, false, false, false],
    [false, true, false, false],
    [true, false, true, false],
    [true, true, true, true],
  ])('uses folder picker support (%s) and remembered archive (%s)', (picker, archive, open, change) => {
    expect(archiveActions(picker, archive, false, true)).toEqual({ open, change, disabled: false });
    expect(archiveActions(picker, archive, true, true)).toEqual({ open, change, disabled: true });
  });

  it('hides archive lookup without modal support and keeps the native archive folder picker', () => {
    expect(archiveActions(true, true, false, false)).toEqual({ open: false, change: true, disabled: false });
  });

  it.each([
    { modal: true, coarse: false, narrow: false, loaded: true, visible: true },
    { modal: true, coarse: false, narrow: true, loaded: false, visible: true },
    { modal: true, coarse: false, narrow: true, loaded: true, visible: false },
    { modal: true, coarse: true, narrow: false, loaded: false, visible: false },
    { modal: false, coarse: false, narrow: false, loaded: false, visible: false },
  ])('shows shortcuts only when usable ($modal, $coarse, $narrow, $loaded)', (screen) => {
    expect(shortcutsAvailable(screen)).toBe(screen.visible);
  });

  it('hides tour replay when the dialog cannot open modally', () => {
    const replay = { hidden: false };
    const root = { querySelector: () => ({}), querySelectorAll: () => [replay] } as unknown as HTMLElement;
    const tour = initTour(root, {} as TourHooks);
    expect(replay.hidden).toBe(true);
    expect(tour.isOpen()).toBe(false);
    expect(tour.replay()).toBe(false);
  });
});

const menu = { width: 180, height: 100 };
const laptop = { left: 0, top: 0, width: 1280, height: 800 };
const phone = { left: 0, top: 0, width: 390, height: 844 };
const column = { left: 16, top: 60, width: 58, height: 400 };
const row = { left: 8, top: 500, width: 374, height: 58 };

describe('placeMenu', () => {
  it('opens to the right of a column rail, level with the button', () => {
    const button = { left: 23, top: 115, width: 44, height: 44 };
    expect(placeMenu(button, column, menu, laptop, 8)).toEqual({ left: 82, top: 115 });
  });
  it('stays inside the bounds at the bottom', () => {
    const button = { left: 23, top: 750, width: 44, height: 44 };
    expect(placeMenu(button, column, menu, laptop, 8)).toEqual({ left: 82, top: 700 });
  });
  it('opens above the button of a row rail', () => {
    const button = { left: 60, top: 507, width: 46, height: 44 };
    expect(placeMenu(button, row, menu, phone, 8)).toEqual({ left: 60, top: 399 });
  });
  it('opens below the button when there is no room above', () => {
    const button = { left: 60, top: 50, width: 46, height: 44 };
    expect(placeMenu(button, { ...row, top: 43 }, menu, phone, 8)).toEqual({ left: 60, top: 102 });
  });
  it('stays inside the bounds on the right', () => {
    const button = { left: 300, top: 507, width: 46, height: 44 };
    expect(placeMenu(button, row, menu, phone, 8)).toEqual({ left: 210, top: 399 });
  });
  it('is relative to the bounds', () => {
    const bounds = { left: 100, top: 50, width: 1280, height: 800 };
    const button = { left: 123, top: 165, width: 44, height: 44 };
    const rail = { left: 116, top: 110, width: 58, height: 400 };
    expect(placeMenu(button, rail, menu, bounds, 8)).toEqual({ left: 82, top: 115 });
  });
});
