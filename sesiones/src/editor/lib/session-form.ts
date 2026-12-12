import { timeIn } from './audio/filenames';
import { todayIn } from './calendar';
import { defaultTime, OTHER_SPOT, type Footage, type TimeOfDay } from './footage';
import { initPicker, type PickerOptions } from './roster/picker';

interface Options extends Pick<PickerOptions, 'roster' | 'config'> {
  timeZone: string;
  onChange?: () => void;
  /** The standalone recorder still has a separate date for the talk. */
  fallbackDate?: () => string;
}

export interface SessionForm {
  read(): Footage[];
  replace(cards: Footage[]): void;
  lock(firstDay: boolean, busy: boolean): void;
}

export function defaultCard(timeZone: string, now = new Date()): Footage {
  return { date: todayIn(timeZone, now), time: defaultTime(timeIn(timeZone, now)), surfers: [] };
}

const forms = new WeakMap<HTMLFieldSetElement, SessionForm>();

export function initSessionForm(root: HTMLFieldSetElement, options: Options): SessionForm {
  const existing = forms.get(root);
  if (existing) return existing;
  const { roster, config, timeZone, onChange, fallbackDate } = options;
  const container = root.querySelector<HTMLElement>('[data-footage-cards]')!;
  const template = root.querySelector<HTMLTemplateElement>('[data-footage-template]')!;

  function watch(element: HTMLElement) {
    const picker = initPicker(element.querySelector<HTMLElement>('[data-student-picker]')!, { roster, config, onChange });
    picker.setDisabled(root.disabled);
    return {
      element,
      picker,
      date: element.querySelector<HTMLInputElement>('[data-footage-date]')!,
      time: element.querySelector<HTMLSelectElement>('[data-footage-time]')!,
      spot: element.querySelector<HTMLSelectElement>('[data-footage-spot]'),
      other: element.querySelector<HTMLInputElement>('[data-footage-spot-other]')!,
    };
  }

  const cards = [watch(container.querySelector<HTMLElement>('[data-footage-card]')!)];

  function addCard() {
    const element = template.content.firstElementChild!.cloneNode(true) as HTMLElement;
    container.append(element);
    const card = watch(element);
    cards.push(card);
    return card;
  }

  function removeCard(index: number) {
    const [card] = cards.splice(index, 1);
    card.picker.dispose();
    card.element.remove();
  }

  function fill(card: (typeof cards)[number], data: Footage) {
    card.date.value = data.date;
    card.time.value = data.time;
    const spot = data.spot ?? '';
    if (card.spot) {
      const listed = spot !== OTHER_SPOT && [...card.spot.options].some((option) => option.value === spot);
      card.spot.value = listed ? spot : OTHER_SPOT;
    }
    card.other.hidden = !!card.spot && card.spot.value !== OTHER_SPOT;
    card.other.value = card.other.hidden ? '' : spot;
    card.picker.set(data.surfers);
  }

  const form: SessionForm = {
    read() {
      return cards.map(({ date, time, spot, other, picker }) => {
        const name = (!spot || spot.value === OTHER_SPOT ? other.value : spot.value).trim();
        return {
          date: date.value || fallbackDate?.() || cards[0].date.value || todayIn(timeZone),
          time: time.value as TimeOfDay,
          ...(name ? { spot: name } : {}),
          surfers: picker.value(),
        };
      });
    },
    replace(data) {
      const next = data.length ? data : [defaultCard(timeZone)];
      while (cards.length > next.length) removeCard(cards.length - 1);
      next.forEach((value, index) => fill(cards[index] ?? addCard(), value));
    },
    lock(firstDay, busy) {
      cards[0].date.disabled = firstDay;
      root.disabled = busy;
      for (const { picker } of cards) picker.setDisabled(busy);
    },
  };

  root.addEventListener('click', (event) => {
    const button = (event.target as Element).closest<HTMLElement>('[data-action]');
    if (button?.dataset.action === 'add-footage') {
      const previous = cards.at(-1)!;
      const data = defaultCard(timeZone);
      fill(addCard(), { ...data, date: previous.date.value || data.date, surfers: previous.picker.value() });
    } else if (button?.dataset.action === 'remove-footage') {
      const index = cards.findIndex((card) => card.element.contains(button));
      if (index < 1) return;
      if (cards[index].element.contains(document.activeElement)) {
        root.querySelector<HTMLButtonElement>('[data-action="add-footage"]')?.focus();
      }
      removeCard(index);
    } else {
      return;
    }
    onChange?.();
  });

  root.addEventListener('change', (event) => {
    const target = event.target;
    const card = cards.find(({ date, time, spot }) => target === date || target === time || target === spot);
    if (!card) return;
    if (target === card.spot) {
      card.other.hidden = card.spot!.value !== OTHER_SPOT;
      if (!card.other.hidden) card.other.focus();
    }
    if (target === card.date && !card.date.value) {
      card.date.value = fallbackDate?.() || cards[0].date.value || todayIn(timeZone);
    }
    onChange?.();
  });

  root.addEventListener('input', (event) => {
    if (cards.some(({ other }) => event.target === other)) onChange?.();
  });

  form.replace([]);
  forms.set(root, form);
  return form;
}
