/**
 * The client side of StudentPicker: a search box over the roster, a short list of students to tap,
 * an add line for a new name and a pencil to rename. It never writes the roster except through `Roster`.
 */
import { format } from '../../i18n';
import { cleanName, suggest, type Student } from './roster';
import type { Roster, RosterConfig } from './sync';

export interface Picker {
  /** Selected ids in roster order, ids the roster does not know yet last. */
  value(): string[];
  /** Replaces the selection. Does not call `onChange`. */
  set(ids: string[]): void;
  /** Recomputes suggestions after the priority source changes. */
  refresh(): void;
  setDisabled(disabled: boolean): void;
  focus(): void;
  dispose(): void;
}

export interface PickerOptions {
  roster: Roster;
  config: Pick<RosterConfig, 'avatarFiles' | 'base'>;
  /** Ids to list first when nothing is typed, for instance the surfers of the previous clip. */
  priority?: () => string[];
  onChange?: (ids: string[]) => void;
}

interface Texts {
  add: string;
  rename: string;
}

const pickers = new WeakMap<Element, Picker>();

export function pickerOf(el: Element): Picker | undefined {
  return pickers.get(el);
}

export function initPicker(el: HTMLElement, o: PickerOptions): Picker {
  const query = el.querySelector<HTMLInputElement>('[data-picker-query]')!;
  const list = el.querySelector<HTMLElement>('[data-picker-list]')!;
  const addButton = el.querySelector<HTMLButtonElement>('[data-picker-add]')!;
  const empty = el.querySelector<HTMLElement>('[data-picker-empty]');
  const texts = JSON.parse(el.dataset.texts ?? '{}') as Texts;
  const base = o.config.base.replace(/\/$/, '');

  // The static first view marks what the page starts with selected.
  const selected = new Set<string>(
    [...list.querySelectorAll<HTMLElement>('[aria-pressed="true"][data-student]')].map((b) => b.dataset.student!),
  );
  let disabled = false;
  let editing = false;
  let avatarUrl: ((name: string) => string) | null = null;

  const value = (): string[] => {
    const known = o.roster.list().filter((s) => selected.has(s.id)).map((s) => s.id);
    return [...known, ...[...selected].filter((id) => !o.roster.get(id))];
  };

  function avatar(s: Student): HTMLImageElement {
    const img = document.createElement('img');
    img.className = 'avatar';
    img.alt = '';
    img.width = img.height = 32;
    if (o.config.avatarFiles.includes(s.id)) img.src = `${base}/avatars/${s.id}.svg`;
    else {
      img.dataset.avatarName = s.name;
      if (avatarUrl) img.src = avatarUrl(s.name);
    }
    return img;
  }

  function item(s: Student): HTMLLIElement {
    const on = selected.has(s.id);
    const li = document.createElement('li');
    const pick = document.createElement('button');
    pick.type = 'button';
    pick.className = 'pick';
    pick.dataset.student = s.id;
    pick.setAttribute('aria-pressed', String(on));
    pick.style.setProperty('--accent', `var(--c-${s.color})`);
    pick.disabled = disabled;
    const name = document.createElement('span');
    name.className = 'pick-name';
    name.textContent = s.name;
    pick.append(avatar(s), name);
    li.append(pick);
    if (on) {
      const pencil = document.createElement('button');
      pencil.type = 'button';
      pencil.className = 'rename';
      pencil.dataset.rename = s.id;
      pencil.setAttribute('aria-label', format(texts.rename, { name: s.name }));
      pencil.textContent = '✎';
      pencil.disabled = disabled;
      li.append(pencil);
    }
    return li;
  }

  /** A selected id the roster does not know (yet): a chip labelled with the id. */
  function unknownItem(id: string): HTMLLIElement {
    return item({ id, name: id, color: 'sky', added: '', updated: '' });
  }

  function render(): void {
    if (editing) return;
    const active = document.activeElement as HTMLElement | null;
    const focused = active && list.contains(active) ? active : null;
    const students = o.roster.list();
    const { shown, canAdd } = suggest(students, {
      query: query.value,
      selected: value(),
      priority: o.priority?.(),
      used: o.roster.used(),
    });
    const items = shown.map(item);
    if (!query.value.trim()) {
      for (const id of selected) if (!o.roster.get(id)) items.push(unknownItem(id));
    }
    list.replaceChildren(...items);
    const typed = cleanName(query.value);
    addButton.hidden = !(canAdd && typed);
    if (typed) addButton.textContent = format(texts.add, { name: typed });
    if (empty) empty.hidden = students.length > 0;
    if (focused) {
      const next = [...list.querySelectorAll<HTMLButtonElement>('[data-student], [data-rename]')].find(
        (button) => button.dataset.student === focused.dataset.student && button.dataset.rename === focused.dataset.rename,
      );
      (next ?? query).focus();
    }
  }

  function changed(): void {
    o.onChange?.(value());
  }

  function clearQuery(): void {
    query.value = '';
  }

  function toggle(id: string): void {
    if (selected.delete(id)) {
      // Deselected.
    } else {
      selected.add(id);
      o.roster.touch([id]);
    }
    clearQuery();
    render();
    changed();
  }

  let adding = false;
  /** Moves on every `set`, so an add in flight can tell the selection was replaced (another clip opened). */
  let sets = 0;
  async function addTyped(): Promise<void> {
    const name = cleanName(query.value);
    if (!name || adding) return;
    adding = true;
    try {
      const before = sets;
      const student = await o.roster.add(name);
      const same = before === sets;
      if (same) selected.add(student.id);
      o.roster.touch([student.id]);
      clearQuery();
      render();
      if (same) changed();
    } catch (e) {
      console.warn('Picker: could not add the student', e);
    } finally {
      adding = false;
    }
  }

  function startRename(id: string, li: HTMLElement): void {
    const student = o.roster.get(id);
    if (!student || editing) return;
    editing = true;
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'rename-input';
    input.value = student.name;
    input.setAttribute('aria-label', format(texts.rename, { name: student.name }));
    for (const child of li.children) (child as HTMLElement).hidden = true;
    li.append(input);
    input.focus();
    input.select();
    let done = false;
    const finish = (save: boolean) => {
      if (done) return;
      done = true;
      editing = false;
      const name = cleanName(input.value);
      if (save && name) o.roster.rename(id, name).catch((e) => console.warn('Picker: could not rename', e));
      render();
    };
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        finish(true);
      } else if (e.key === 'Escape') {
        e.stopPropagation();
        finish(false);
        const pencil = [...list.querySelectorAll<HTMLButtonElement>('[data-rename]')].find((button) => button.dataset.rename === id);
        (pencil ?? query).focus();
      }
    });
    input.addEventListener('blur', () => finish(true));
  }

  query.addEventListener('input', render);
  query.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || !query.value.trim()) return;
    const next = list.querySelector<HTMLElement>('[data-student][aria-pressed="false"]');
    // Enter adds only when nobody matches: a near match already ticked is not a reason for a second one.
    if (!next && (addButton.hidden || list.querySelector('[data-student]'))) return;
    e.preventDefault();
    e.stopPropagation();
    if (next) toggle(next.dataset.student!);
    else void addTyped();
  });
  addButton.addEventListener('click', () => void addTyped());
  list.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    const pencil = target.closest<HTMLElement>('[data-rename]');
    if (pencil) return startRename(pencil.dataset.rename!, pencil.closest('li')!);
    const pick = target.closest<HTMLElement>('[data-student]');
    if (pick) toggle(pick.dataset.student!);
  });

  const unsubscribe = o.roster.onChange(render);
  import('./avatar')
    .then((m) => {
      avatarUrl = m.avatarUrl;
      for (const img of list.querySelectorAll<HTMLImageElement>('img[data-avatar-name]')) img.src = m.avatarUrl(img.dataset.avatarName!);
    })
    .catch((e) => console.warn('Picker: could not load the avatars', e));

  const picker: Picker = {
    value,
    refresh: render,
    set(ids) {
      sets++;
      selected.clear();
      for (const id of ids) selected.add(id);
      render();
    },
    setDisabled(next) {
      if (next === disabled) return;
      if (next) sets++;
      disabled = next;
      query.disabled = next;
      addButton.disabled = next;
      render();
    },
    focus: () => query.focus(),
    dispose() {
      sets++;
      unsubscribe();
      pickers.delete(el);
    },
  };
  pickers.set(el, picker);
  render();
  return picker;
}
