/**
 * v5 WO-0.1 to 0.3: the guide's version line, What's new, Trouble? (diagnostics and report links), the
 * update-ready button, and the one-time What's new card. Kept out of components.ts: it only reads the
 * store and writes these few elements.
 */
import type { AppState, Store } from '../state';
import { CHANGELOG, cardNews, guideNews, takeWhatsNew, versionLabel, APP_VERSION } from '../version';
import { buildDiagnostics, githubIssueUrl, mailtoUrl, REPORT_EMAIL, type DiagnosticsSources } from './diagnostics';

export interface HelpExtrasDeps {
  store: Store;
  audioInfo: () => DiagnosticsSources['audio'];
  glRenderer: () => string | null;
  toast: (message: string, ms?: number) => void;
}

let updateRestart: (() => void) | null = null;
let syncUpdate: () => void = () => undefined;

/** A new version is installed and waiting (main.ts): the guide offers "restart now", while paused only. */
export function setUpdateReady(restart: () => void): void {
  updateRestart = restart;
  syncUpdate();
}

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T | null;

export function initHelpExtras(deps: HelpExtrasDeps): void {
  const { store } = deps;
  const version = $('help-version');
  if (version) version.textContent = versionLabel();

  // What's new: this release's Highlights inline, with the full list tucked into a collapsed disclosure so Trouble? stays reachable.
  const list = $('help-whatsnew');
  const latest = CHANGELOG[0];
  if (list && latest) {
    $('help-whatsnew-title')!.textContent = `What’s new in v${latest.version}`;
    const shown = cardNews();
    const shownSet = new Set(shown.map((i) => i.text));
    for (const item of shown) {
      const li = document.createElement('li');
      li.textContent = item.text;
      list.appendChild(li);
    }
    const rest = guideNews().filter((i) => !shownSet.has(i.text));
    if (rest.length) {
      const details = document.createElement('details');
      details.className = 'help-whatsnew-more';
      const summary = document.createElement('summary');
      summary.textContent = `All ${rest.length} changes in v${latest.version}`;
      const moreList = document.createElement('ul');
      moreList.className = 'help-lines';
      for (const item of rest) {
        const li = document.createElement('li');
        li.textContent = item.text;
        moreList.appendChild(li);
      }
      details.append(summary, moreList);
      list.after(details);
    }
  }

  // Trouble?: the details to copy, and the two ways to report
  const code = $<HTMLInputElement>('diag-code');
  const gpu = $<HTMLInputElement>('diag-gpu');
  const preview = $('diag-preview');
  const gh = $<HTMLAnchorElement>('link-report-github');
  const mail = $<HTMLAnchorElement>('link-report-email');
  const text = (): string =>
    buildDiagnostics({ state: store.get(), audio: deps.audioInfo(), glRenderer: deps.glRenderer() }, { includeCode: code?.checked ?? true, fullRenderer: gpu?.checked ?? false });
  const refresh = (): void => {
    const t = text();
    if (preview) preview.textContent = t;
    if (gh) gh.href = githubIssueUrl(t);
    if (mail) {
      mail.hidden = !REPORT_EMAIL;
      if (REPORT_EMAIL) mail.href = mailtoUrl(t);
    }
  };
  code?.addEventListener('change', refresh);
  gpu?.addEventListener('change', refresh);
  // the details are taken when the link is followed, not when the guide was opened
  gh?.addEventListener('click', refresh);
  mail?.addEventListener('click', refresh);
  $('btn-copy-diag')?.addEventListener('click', () => {
    const t = text();
    if (preview) preview.textContent = t;
    const done = () => deps.toast('Diagnostics copied. Paste them into your report.');
    const fallback = () => {
      // older browsers and some iOS versions: select the shown text and copy it
      const sel = window.getSelection();
      if (preview && sel) {
        const range = document.createRange();
        range.selectNodeContents(preview);
        sel.removeAllRanges();
        sel.addRange(range);
        const ok = document.execCommand?.('copy');
        if (ok) done();
        else deps.toast('Copying was refused. The details are selected: copy them by hand.', 4200);
      }
    };
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(t).then(done, fallback);
    else fallback();
  });
  // "Report a problem" in About: down to Trouble? without touching the address (a #v= link lives there)
  $('link-help-trouble')?.addEventListener('click', (e) => {
    e.preventDefault();
    $('help-trouble')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    $('btn-copy-diag')?.focus({ preventScroll: true });
  });

  const restart = $<HTMLButtonElement>('btn-update-restart');
  restart?.addEventListener('click', () => updateRestart?.());
  syncUpdate = () => {
    if (restart) restart.hidden = !updateRestart || store.get().isPlaying;
  };

  // The one-time card after an update
  const card = $('whatsnew-card');
  const items = takeWhatsNew();
  let cardTimer: number | null = null;
  const hideCard = () => {
    if (cardTimer !== null) clearTimeout(cardTimer);
    cardTimer = null;
    if (card) card.hidden = true;
  };
  if (card && items && items.length) {
    $('whatsnew-title')!.textContent = `What’s new in v${APP_VERSION}`;
    const ul = $('whatsnew-list')!;
    for (const item of items) {
      const li = document.createElement('li');
      li.textContent = item.text;
      ul.appendChild(li);
    }
    // a moment after load, and only while nothing is playing or starting
    cardTimer = window.setTimeout(() => {
      cardTimer = null;
      if (!store.get().isPlaying) card.hidden = false;
    }, 1200);
    $('btn-whatsnew-close')?.addEventListener('click', hideCard);
  }

  store.subscribe((state: AppState, changed: Set<string>) => {
    if (changed.has('shortcutsOpen') && state.shortcutsOpen) refresh();
    if (changed.has('isPlaying')) {
      syncUpdate();
      if (state.isPlaying) hideCard();
    }
  });
}
