# DipLoFi

> **Zero-bandwidth procedural focus radio for diplomats, students, and deep work.**  
> No streaming. No ads. No subscriptions. Everything you see and hear is synthesized live in your browser.

## Highlights

- **0 KB/s Audio Streaming**: 100% procedural Web Audio API synthesis with an inline Web Worker scheduler so music keeps playing smoothly in background tabs — even behind strict embassy firewalls or offline.
- **6 Curated Focus Stations**:
  1. **Lo-Fi Study** (*The Chancellery Desk*) — warm Rhodes 9th chords, swung boom-bap, dusty tape & rain
  2. **Tropical House** (*Island Post*) — sunlit FM marimba plucks, coastal bounce, breezy chords
  3. **Chill Indie Electronic** (*Sunset Terrace*) — RÜFÜS DU SOL–inspired rolling Moog bass & breathing Juno pads
  4. **Stutter Electronic** (*Summit Cascade*) — ODESZA-style gated formant vocal chops & organic syncopated grooves
  5. **Synthwave** (*Night Cable ’84*) — retro 16th-note octave bass, gated snare, nostalgic arps
  6. **Space Ambient** (*Orbital Attaché*) — weightless Lydian pads, crystalline harmonic bells
- **Choose-Your-Own-Adventure Sound Mixer**: Live real-time sliders for **Hypnotic Vocals** (parallel formant-filter synthesizer), **Melody**, **Video Game / Chiptune** blend, **Drum Groove & Beat Pattern**, **Rain**, **Vinyl Grain & Tape Grit**, **Tone Brightness**, and **Tempo (BPM)**.
- **5 Customizable Procedural Worlds** (WebGL2 GLSL shaders + Canvas2D weather overlay):
  - *Embassy Window*, *Tropical Coast*, *Cascade Valley*, *Neon Grid City*, and *Orbital Horizon*
  - Customize **Time of Day** (*Dawn*, *Golden*, *Twilight*, *Midnight*), **Weather** (*Clear*, *Rain*, *Mist*, *Starlight*), **Retro CRT Scanlines**, and **Embassy Laptop Saver** (20 FPS low-power mode).
- **Shareable Cable Codes**: Every vibe has a deterministic seed (e.g. `GENEVA-4821`) and encodes all custom sound/backdrop settings into the URL hash so colleagues can open your exact vibe in one click.
- **Drafting Sprint Timer**: Built-in Pomodoro timer (`25/5`, `50/10`, `15/3`, `90/15`) with soft procedural bell chimes.
- **Keyboard Shortcuts**: `Space` Play/Pause · `M` Mute (Boss Key) · `R` Random Dispatch · `H` Zen Mode · `C` Customize · `1–6` Switch Station · `?` Help.

## Local Development

```bash
npm install
npm run dev
```

Build static production bundle:

```bash
npm run build
```

## Free Hosting on GitHub Pages

This repository includes `.github/workflows/deploy.yml` configured for automatic GitHub Pages deployment:

1. Push this repository to GitHub (`main` branch).
2. Go to **Settings → Pages** in your GitHub repository.
3. Under **Build and deployment → Source**, select **GitHub Actions**.
4. Your site will automatically deploy to `https://myfspal.github.io/DipLoFi/` (or any custom `myFSpal` domain you attach in Pages settings).
