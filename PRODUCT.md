# Product

<!-- impeccable:product-schema 1 -->

> Status: drafted from the repository (README, in-app copy, source) on 2026-12-13 for the v3 design review.
> Every statement below is read from the code or README unless marked *(inferred)*. The owner has not yet confirmed it line by line.

## Platform

web

## Users

- **Primary: Foreign Service people at post** — officers and staff drafting cables, clearing inboxes, holding the visa line, standing night duty, or packing out. Typically on a work laptop with a second task in the foreground, often on a slow or metered connection, sometimes offline.
- **Secondary: students and anyone doing long stretches of deep work** who want music that does not need choosing every twenty minutes.
- The listener is usually *not looking at the app*. They start it, tune it once, and leave it running for one to several hours beside their real work. *(inferred from the sprint timer, the two-hour Inbox Desk scene, Quiet hours, Laptop saver and background-tab handling.)*

## Product Purpose

A focus radio that composes its music and its scenery live in the browser. The listener picks a tasking or a station, presses play, and gets hours of music with a real arc and a slow-moving world behind it, without streaming anything. Success is a listener who tunes in within seconds, stays for a whole work session, and comes back the next day.

## Positioning

Nothing is streamed: every note is synthesized with Web Audio and every scene is drawn in WebGL, so it costs 0 KB/s after the first load and works offline. The same cable code always composes the same piece, so a mix can be shared as a short code or link. The whole thing is written in the Foreign Service's own language, by someone who knows it.

## Operating Context

- Runs in a browser tab, usually in the background; the tab title carries the sprint countdown, hardware media keys work.
- Sessions are long. Controls are touched in the first minute and then rarely.
- Used on work laptops (fan noise and battery matter), on phones, and installed as an offline app.
- Hosted at www.myfspal.com/diplofi (with that site's consented analytics) and as a standalone build that sends nothing.

## Capabilities and Constraints

- 17 stations, each with a post title; 15 taskings that pick a station, a mix and a world in one step.
- Mixer: Energy, Journey, Tone, Tempo; per-layer levels (Voices, Lead, Chords, Bass, Drums, Chiptune blend); a per-station sound choice; six focus atmospheres; vinyl; drum pattern.
- Lock & Mutate: freeze chords, beat or melody and reroll the rest.
- 17 worlds: seven endless WebGL2 scenes and ten postcards; time of day, weather, living sky, CRT, Laptop saver.
- Drafting Sprint timer (25/5, 50/10, 15/3, 90/15), Handover note, Quiet hours.
- Cable codes (`26-DUBLIN-35921`), share links, a daily Duty Officer mix, a Diplomatic pouch of up to 12 saved mixes (local only).
- About 510 dispatch lines that react to station, time, sprint and musical section.
- Full keyboard control; a help overlay on `?`.
- No accounts. No server. No build-time framework: Vite and plain TypeScript. Fonts are bundled, not fetched.
- Strict Content-Security-Policy in production; the standalone build makes no third-party requests.

## Brand Commitments

- Name: **DipLoFi**. Sub-line in the app: *Embassy Focus Frequency*.
- Voice: dry, affectionate Foreign Service humour. Every feature is named in the trade's own terms (cable code, tasking, Duty Officer, pouch, handover note, CODEL, PCS, NODIS). The jokes are inside jokes; they must stay kind and must never need explaining to work as a label.
- No real country's emblems, no real agency seals, no real film or game franchise names (removed deliberately in an earlier pass).
- The owner likes the current palette: near-black night blue, warm ivory ink, brass, a little teal. Open to something else if it earns its place. *(owner's words, 2026-12-13)*

## Evidence on Hand

- The running app and its copy: `src/ui/components.ts`, `src/dispatches.ts`, `src/state.ts`.
- Real scenes to show: 17 worlds rendered live.
- No testimonials, listener counts or press. Do not invent any.

## Product Principles

1. **Play first.** One press from arrival to music. Everything else can wait.
2. **The world is the product.** The scene and the music lead; controls get out of the way once the listener is settled.
3. **Say it in the trade's language, and be understood anyway.** A first-timer who has never seen a cable should still know what each control does.
4. **Nothing leaves the machine.** No accounts, no streaming, nothing fetched.
5. **Kind to the laptop.** Hours of playback must not cook the fan or the battery.

## Accessibility & Inclusion

No standard has been set. The app already honours `prefers-reduced-motion`, gives visible focus rings and labels its controls; WCAG 2.2 AA is the working target for this review *(inferred)*.
