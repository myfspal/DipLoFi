# v6: the shiny pass

The owner's call (20 Dec 2026): the scene detail pass ships with v6, not as a 5.x update. This branch (`v6`) holds it on top of 5.3.0.

## In this branch
- **Embassy Window:** newer towers with slow red aircraft lights, the chancery dome, rooms that light and go dark, shopfronts under awnings, a tram on its wires, rain bokeh on the glass. Low Power in `u_pA.x`.
- **Neon Grid City:** wireframe mountains, rooftop billboards and neon trim, hover traffic, meteors, motes. No palms and no tail-light streams (owner's rules).
- **Rain Corridor:** the flight turns corners into new avenues (`src/visuals/rcTurns.ts`), and a maglev line runs along each side.
- **Far Station (Space Ambient):** on 5.3's cool grade, with hull plating, an inner moon that transits the giant with its shadow, a far crescent moon, glinting stars, dust lanes, solar wings, a lift, a work pod, welding, a docking tug and a far convoy. Every new light uses `fsPin()`.

Frame cost per pixel on SwiftShader, roughly: Rain Corridor unchanged, Embassy Window +35–40%, Neon Grid City +60% (unchanged under Low Power), Far Station +17%.

## Still to plan for v6
- Candidates for the same pass: Orbital Horizon, Tropical Coast.
- Check the four scenes on a real GPU and a mid-range phone before release.
- The CHANGELOG lines sit under [Unreleased]; move them to the v6.0.0 section when it is cut.
