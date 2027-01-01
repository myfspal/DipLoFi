/**
 * Roving tabindex: a group of buttons is one Tab stop, and the arrow keys (with Home and End) move
 * inside it. Groups are any element carrying `data-roving`; their items are the buttons inside that
 * match `itemSelector`. One listener on the root serves every group, including ones filled in later.
 */

const ITEM = 'button:not([hidden]):not([disabled])';

function itemsOf(group: HTMLElement): HTMLElement[] {
  // A button CSS hides (display: none, such as the More menu's Passport on desktop) is skipped. While the
  // group itself isn't rendered (a closed menu) nothing has a box, so every item counts.
  const shown = group.getClientRects().length > 0;
  return Array.from(group.querySelectorAll<HTMLElement>(ITEM)).filter(
    (el) => el.closest('[data-roving]') === group && (!shown || el.getClientRects().length > 0),
  );
}

/** Makes `current` (or, failing that, the first item) the group's one Tab stop. */
export function setRovingStop(group: HTMLElement, current?: HTMLElement | null): void {
  const items = itemsOf(group);
  const stop = current && items.includes(current) ? current : items[0];
  for (const el of items) el.tabIndex = el === stop ? 0 : -1;
}

export function initRoving(root: HTMLElement): void {
  root.querySelectorAll<HTMLElement>('[data-roving]').forEach((group) => setRovingStop(group));

  root.addEventListener('keydown', (e) => {
    const target = e.target as HTMLElement;
    const group = target.closest<HTMLElement>('[data-roving]');
    if (!group || !target.matches(ITEM) || e.metaKey || e.ctrlKey || e.altKey) return;
    const items = itemsOf(group);
    const i = items.indexOf(target);
    if (i < 0) return;
    let next = -1;
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') next = (i + 1) % items.length;
    else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') next = (i - 1 + items.length) % items.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = items.length - 1;
    if (next < 0) return;
    // Handled here: the page-wide shortcuts (arrows are volume) must not also act on it.
    e.preventDefault();
    setRovingStop(group, items[next]);
    items[next].focus();
  });

  // Tabbing back into a group returns to the item last used.
  root.addEventListener('focusin', (e) => {
    const target = e.target as HTMLElement;
    const group = target.closest<HTMLElement>('[data-roving]');
    if (group && target.matches(ITEM)) setRovingStop(group, target);
  });
}
