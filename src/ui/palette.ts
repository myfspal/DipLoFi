import { GENRE_ORDER, GENRES, TASKINGS, WORLD_ORDER, WORLDS, decodeConfigFromHash } from '../state';
import type { Store } from '../state';

/**
 * The quick switcher (v6.0): press / or Cmd/Ctrl+K, type a few letters, Enter. It lists the stations, the
 * backdrops, the taskings and the saved mixes in one filtered list. No dependencies: each choice presses
 * the same button the panels already have, so a pick here behaves exactly as it does there (the backdrop
 * pin hint, a tasking's sprint, a pouch's broken seal...).
 *
 * Accessible as a combobox: the input owns a listbox (aria-controls), the highlighted option is named by
 * aria-activedescendant, Up and Down move, Enter picks, Escape closes and gives focus back.
 */

interface Item {
  kind: 'Station' | 'Backdrop' | 'Tasking' | 'Saved mix';
  label: string;
  sub: string;
  /** Lower-cased text the filter matches against. */
  hay: string;
  /** The panel button this choice presses. */
  target: string;
}

const MAX_SHOWN = 40;

export class CommandPalette {
  private readonly root: HTMLElement;
  private readonly input: HTMLInputElement;
  private readonly list: HTMLUListElement;
  private items: Item[] = [];
  private shown: Item[] = [];
  private active = 0;
  private returnTo: HTMLElement | null = null;
  private onWinKey = (e: KeyboardEvent): void => {
    if (!this.isOpen) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      this.close();
      return;
    }
    if (e.key === 'Tab') {
      e.preventDefault();
      e.stopPropagation();
      this.input.focus();
      return;
    }
    if (e.target !== this.input) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Home' || e.key === 'End' || e.key === 'Enter') {
        this.onKey(e);
        return;
      }
      e.stopPropagation();
    }
  };

  constructor(private readonly host: HTMLElement, private readonly store: Store, private readonly beforeOpen: () => void) {
    this.root = document.createElement('div');
    this.root.className = 'palette-backdrop';
    this.root.id = 'command-palette';
    this.root.hidden = true;
    this.root.innerHTML = `
      <div class="palette" role="dialog" aria-modal="true" aria-label="Quick switcher">
        <div class="palette-field">
          <input type="text" class="palette-input" id="palette-input" role="combobox" aria-expanded="true" aria-autocomplete="list"
            aria-controls="palette-list" aria-label="Find a station, backdrop, tasking or saved mix" placeholder="Find a station, backdrop, tasking or saved mix"
            autocomplete="off" spellcheck="false" />
          <kbd>Esc</kbd>
        </div>
        <ul class="palette-list" id="palette-list" role="listbox" aria-label="Matches"></ul>
        <p class="palette-foot"><span><kbd>↑</kbd><kbd>↓</kbd> move</span><span><kbd>Enter</kbd> go</span><span><kbd>/</kbd> or <kbd>Ctrl</kbd><kbd>K</kbd> opens this</span></p>
      </div>`;
    host.append(this.root);
    this.input = this.root.querySelector('#palette-input')!;
    this.list = this.root.querySelector('#palette-list')!;

    this.input.addEventListener('input', () => { this.active = 0; this.render(); });
    this.input.addEventListener('keydown', (e) => this.onKey(e));
    this.root.addEventListener('pointerdown', (e) => { if (e.target === this.root) this.close(); });
    this.root.querySelector('.palette')!.addEventListener('click', (e) => {
      if (!(e.target as HTMLElement).closest('[role="option"]')) this.input.focus();
    });
    this.list.addEventListener('pointermove', (e) => {
      const li = (e.target as HTMLElement).closest<HTMLLIElement>('[role="option"]');
      if (li && Number(li.dataset.i) !== this.active) { this.active = Number(li.dataset.i); this.highlight(); }
    });
    this.list.addEventListener('click', (e) => {
      const li = (e.target as HTMLElement).closest<HTMLLIElement>('[role="option"]');
      if (li) this.pick(Number(li.dataset.i));
    });
  }

  get isOpen(): boolean { return !this.root.hidden; }

  open(): void {
    if (this.isOpen) return;
    this.beforeOpen();
    this.returnTo = document.activeElement as HTMLElement | null;
    this.items = this.collect();
    this.input.value = '';
    this.active = 0;
    this.root.hidden = false;
    document.body.classList.add('palette-is-open');
    window.addEventListener('keydown', this.onWinKey, true);
    this.render();
    this.input.focus();
  }

  close(): void {
    if (!this.isOpen) return;
    window.removeEventListener('keydown', this.onWinKey, true);
    this.root.hidden = true;
    document.body.classList.remove('palette-is-open');
    this.input.removeAttribute('aria-activedescendant');
    const back = this.returnTo;
    this.returnTo = null;
    if (back && document.contains(back) && !back.closest('[inert]')) back.focus();
  }

  private collect(): Item[] {
    const out: Item[] = [];
    const now = this.store.get();
    for (const g of GENRE_ORDER) {
      const m = GENRES[g];
      out.push({ kind: 'Station', label: m.name, sub: m.postTitle + (g === now.config.genre ? (now.isPlaying ? ' · playing' : ' · paused') : ''), hay: `${m.name} ${m.shortName} ${m.postTitle} station`.toLowerCase(), target: `#stations-sheet [data-genre="${g}"]` });
    }
    for (const w of WORLD_ORDER) {
      const m = WORLDS[w];
      out.push({ kind: 'Backdrop', label: m.name, sub: m.subtitle + (w === now.config.world ? ' · showing' : ''), hay: `${m.name} ${m.subtitle} backdrop world`.toLowerCase(), target: `#panel-backdrop [data-world="${w}"]` });
    }
    for (const t of TASKINGS) {
      out.push({ kind: 'Tasking', label: t.label, sub: `${GENRES[t.genre].name} · ${t.blurb}`, hay: `${t.label} ${t.blurb} ${GENRES[t.genre].name} tasking`.toLowerCase(), target: `#sheet-panel-tasking [data-tasking="${t.id}"]` });
    }
    now.pouches.forEach((p, i) => {
      const saved = decodeConfigFromHash(p.hash);
      const sub = saved ? `${GENRES[saved.genre].name} · ${saved.seed}` : 'Unreadable';
      out.push({ kind: 'Saved mix', label: p.name, sub, hay: `${p.name} ${sub} saved mix pouch`.toLowerCase(), target: `#pouch-list button.row[data-pouch="${i}"]` });
    });
    return out;
  }

  private filter(): Item[] {
    const q = this.input.value.trim().toLowerCase();
    if (!q) return this.items.slice(0, MAX_SHOWN);
    const words = q.split(/\s+/);
    const scored: Array<[number, Item]> = [];
    for (const it of this.items) {
      if (!words.every((w) => it.hay.includes(w))) continue;
      const name = it.label.toLowerCase();
      // names that start with the query first, then names that contain it, then the rest (in list order)
      const score = name.startsWith(q) ? 0 : name.split(/\s+/).some((w) => w.startsWith(words[0])) ? 1 : name.includes(q) ? 2 : 3;
      scored.push([score, it]);
    }
    scored.sort((a, b) => a[0] - b[0]);
    return scored.slice(0, MAX_SHOWN).map(([, it]) => it);
  }

  private render(): void {
    this.shown = this.filter();
    this.list.replaceChildren();
    if (!this.shown.length) {
      const li = document.createElement('li');
      li.className = 'palette-empty';
      li.setAttribute('role', 'status');
      li.setAttribute('aria-live', 'polite');
      li.textContent = 'Nothing matches. Try a station, a place or a tasking.';
      this.list.append(li);
      this.input.removeAttribute('aria-activedescendant');
      return;
    }
    this.shown.forEach((it, i) => {
      const li = document.createElement('li');
      li.id = `palette-opt-${i}`;
      li.setAttribute('role', 'option');
      li.dataset.i = String(i);
      li.className = 'palette-opt';
      const kind = document.createElement('span');
      kind.className = 'palette-kind';
      kind.textContent = it.kind;
      const text = document.createElement('span');
      text.className = 'palette-text';
      const name = document.createElement('span');
      name.className = 'palette-name';
      name.textContent = it.label;
      const sub = document.createElement('span');
      sub.className = 'palette-sub';
      sub.textContent = it.sub;
      text.append(name, sub);
      li.append(text, kind);
      this.list.append(li);
    });
    this.highlight();
  }

  private highlight(): void {
    this.active = Math.max(0, Math.min(this.shown.length - 1, this.active));
    this.list.querySelectorAll<HTMLElement>('[role="option"]').forEach((li, i) => {
      const on = i === this.active;
      li.setAttribute('aria-selected', String(on));
      li.classList.toggle('is-active', on);
      if (on) li.scrollIntoView({ block: 'nearest' });
    });
    if (this.shown.length) this.input.setAttribute('aria-activedescendant', `palette-opt-${this.active}`);
  }

  private onKey(e: KeyboardEvent): void {
    // the palette's keys are its own: none of them reaches the player's shortcuts
    e.stopPropagation();
    if (e.key === 'Escape') { e.preventDefault(); this.close(); return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!this.shown.length) return;
      const n = this.shown.length;
      this.active = (this.active + (e.key === 'ArrowDown' ? 1 : -1) + n) % n;
      this.highlight();
      return;
    }
    if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      this.active = e.key === 'Home' ? 0 : this.shown.length - 1;
      this.highlight();
      return;
    }
    if (e.key === 'Enter') { e.preventDefault(); this.pick(this.active); return; }
    if (e.key === 'Tab') e.preventDefault(); // focus stays in the dialog
  }

  private pick(i: number): void {
    const it = this.shown[i];
    if (!it) return;
    const btn = this.host.querySelector<HTMLButtonElement>(it.target);
    const back = this.returnTo;
    this.returnTo = null;
    this.close();
    btn?.click();
    if (!document.activeElement || document.activeElement === document.body) {
      if (back && document.contains(back) && !back.closest('[inert]')) back.focus();
      else document.getElementById('btn-station-list')?.focus();
    }
  }
}
