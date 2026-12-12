import { catalogueName, FIELD_KINDS, fieldLogVersion, readFieldLog, type FieldKind } from '../fieldLog';
import '../styles/fieldLog.css';

/**
 * The "Field log" card in Customize > Backdrop, shown only while Deep Field is the
 * selected world: how many objects are on file for this cable code and the latest
 * few, each with a tiny drawn glyph of its kind (inline SVG, no image files).
 */

const SHOWN = 8;

const GLYPHS: Record<FieldKind, string> = {
  // planetary nebula: a rose shell around a teal core and a white dwarf
  0: '<circle cx="9" cy="9" r="4" fill="#3fa3b0" opacity=".35"/><circle cx="9" cy="9" r="5.6" fill="none" stroke="#d65a72" stroke-width="1.7" opacity=".9"/><circle cx="9" cy="9" r="1.1" fill="#eef4ff"/>',
  // globular cluster: a warm glow, a few resolved suns
  1: '<circle cx="9" cy="9" r="6.5" fill="#ffd8a6" opacity=".18"/><circle cx="9" cy="9" r="3.4" fill="#ffd8a6" opacity=".35"/><g fill="#fff1d8"><circle cx="9" cy="9" r="1.2"/><circle cx="6" cy="7.4" r=".7"/><circle cx="11.8" cy="7.2" r=".7"/><circle cx="7.4" cy="11.9" r=".7"/><circle cx="11.2" cy="11.4" r=".6"/><circle cx="4.6" cy="10.4" r=".5"/><circle cx="13.6" cy="9.8" r=".5"/></g>',
  // grand spiral: a tilted disc with two arms
  2: '<g transform="rotate(-24 9 9)"><ellipse cx="9" cy="9" rx="7.4" ry="3.4" fill="#8aa6ff" opacity=".22"/><path d="M9 9c3.6-1.6 5.6.6 6.4 1.6M9 9c-3.6 1.6-5.6-.6-6.4-1.6" fill="none" stroke="#a9bcff" stroke-width="1.2" stroke-linecap="round"/></g><circle cx="9" cy="9" r="1.5" fill="#ffe2b0"/>',
  // lit outpost: hull, wings, mast and the invented teal-over-gold pennant
  3: '<rect x="1.4" y="8.6" width="15.2" height=".8" fill="#7d8796"/><rect x="2" y="7.6" width="3.4" height="2.8" rx=".4" fill="#2b3f78"/><rect x="12.6" y="7.6" width="3.4" height="2.8" rx=".4" fill="#2b3f78"/><rect x="5.8" y="7.2" width="6.4" height="3.6" rx="1" fill="#59606b"/><rect x="10.7" y="3.8" width=".7" height="3.4" fill="#7d8796"/><path d="M11.4 3.6h3.2v2.2h-3.2z" fill="#d6a948"/><path d="M11.4 3.6h3.2l-3.2 2.2z" fill="#2f9d9b"/><circle cx="8.2" cy="9" r=".9" fill="#ffb35c"/>',
  // kindled protostar: an ember in a dark globule, with faint jets
  4: '<circle cx="9" cy="9" r="6.4" fill="#4a2a2e" opacity=".55"/><path d="M4.6 13.4l8.8-8.8" stroke="#ffcf9a" stroke-width=".7" opacity=".55"/><circle cx="9" cy="9" r="2.6" fill="#ff9a6a" opacity=".35"/><circle cx="9" cy="9" r="1.3" fill="#fff0dc"/>',
  // spaceDrift: a moving box, its marker label in black
  5: '<path d="M4 6.6h10v6.6H4z" fill="#a37a4c"/><path d="M4 6.6l1.6-1.8h10L14 6.6z" fill="#c2955f"/><path d="M14 6.6l1.6-1.8v6.6L14 13.2z" fill="#7e5c38"/><path d="M8.6 4.8h1.2L9.4 6.6H8.2z" fill="#e0c79a"/><path d="M5.6 8.8h6.4M5.6 10.4h6.4M5.6 12h3.6" stroke="#1b1a1c" stroke-width=".7"/>', // spaceDrift
  // spaceDrift: the moldy one, in red marker
  6: '<path d="M4 6.6h10v6.6H4z" fill="#a37a4c"/><path d="M4 6.6l1.6-1.8h10L14 6.6z" fill="#c2955f"/><path d="M14 6.6l1.6-1.8v6.6L14 13.2z" fill="#7e5c38"/><path d="M8.6 4.8h1.2L9.4 6.6H8.2z" fill="#e0c79a"/><path d="M6 9.4h6M6 11.2h6" stroke="#a51d16" stroke-width=".8"/>', // spaceDrift
  // spaceDrift: the teal hand-carry suitcase, handle up
  7: '<path d="M7.6 6.2V3.6h2.8v2.6" fill="none" stroke="#9a9ca0" stroke-width=".7"/><rect x="5.6" y="6" width="6.8" height="8.6" rx="1.2" fill="#22404f"/><rect x="5.6" y="9.4" width="6.8" height="1.5" fill="#dccaa0"/>', // spaceDrift
};

function glyph(kind: FieldKind): string {
  return `<svg class="df-log-glyph" viewBox="0 0 18 18" width="18" height="18" aria-hidden="true" focusable="false">${GLYPHS[kind]}</svg>`;
}

function when(at: number): { text: string; iso: string } {
  const d = new Date(at);
  if (!at || Number.isNaN(d.getTime())) return { text: '', iso: '' };
  const today = new Date().toDateString() === d.toDateString();
  const text = today
    ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    : d.toLocaleDateString([], { day: 'numeric', month: 'short' });
  return { text, iso: d.toISOString() };
}

/** Static container, placed once in the Backdrop panel. */
export function fieldLogSection(): string {
  return `
    <section class="control-section df-log" id="df-log" aria-labelledby="df-log-heading" hidden>
      <h2 class="section-heading" id="df-log-heading">Field log</h2>
      <p class="section-note" id="df-log-count"></p>
      <ol class="df-log-list" id="df-log-list" aria-label="Filed objects, most recent first"></ol>
    </section>`;
}

let lastKey = '';

/** Called on every state sync; touches the DOM only when the world, the code or the log changed. */
export function renderFieldLog(world: string, code: string): void {
  const show = world === 'deepField';
  const key = show ? `${code}\u0000${fieldLogVersion()}` : '';
  if (key === lastKey) return;
  lastKey = key;
  const section = document.getElementById('df-log');
  const count = document.getElementById('df-log-count');
  const list = document.getElementById('df-log-list');
  if (!section || !count || !list) return;
  section.hidden = !show;
  if (!show) return;

  const { total, entries } = readFieldLog(code);
  count.textContent = total
    ? `${total} ${total === 1 ? 'object' : 'objects'} on file for ${code}.`
    : 'Nothing filed yet. Keep drifting.';
  list.hidden = entries.length === 0;
  list.replaceChildren();
  for (const e of entries.slice(0, SHOWN)) {
    const li = document.createElement('li');
    li.className = 'df-log-row';
    const t = when(e.at);
    li.innerHTML = `${glyph(e.kind)}<span class="df-log-text"><span class="df-log-name"></span><span class="df-log-kind"></span></span>${t.text ? `<time class="df-log-time" datetime="${t.iso}"></time>` : ''}`;
    (li.querySelector('.df-log-name') as HTMLElement).textContent = catalogueName(code, e);
    (li.querySelector('.df-log-kind') as HTMLElement).textContent = FIELD_KINDS[e.kind].label;
    const time = li.querySelector('time');
    if (time) time.textContent = t.text;
    list.append(li);
  }
}
