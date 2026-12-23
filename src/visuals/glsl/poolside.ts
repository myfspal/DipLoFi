/**
 * Poolside (Tropical House, R&R Daydreams): an infinity pool at a resort, its edge running into the sea.
 * Its own palette for each time of day, never the coast's sunset: a bright late morning at dawn, a high
 * white afternoon sun at golden, a lilac blue hour with the pool lights on at twilight, and a navy night
 * with a glowing pool at midnight. Light through the water ripples on the pool floor and swells with the kick.
 *
 * Encounters (poolside.ts on the CPU): the 8-Bit Woods courier out on a paddle board in the sun, a PCS
 * box floating past, and fireworks far out over the sea at night.
 *
 * Coordinates: P is isotropic (1 = screen height), x centred. The pool is a flat plane seen from a little
 * above: a point at distance Z sits at screen height hor - K / Z, with Z = 1 at the near coping.
 */

/** Pixel sprites, top row first: ' ' clear, 1 outline, 2 coat, 3 coat light, 4 skin, 5 brown, 6 gold, 7 red. */
// Each row is two ints, columns 0-9 and 10-15 (3 bits a pixel: a shader int holds ten of them).
const sprite = (rows: string[]): string => {
  const pack = (r: string, from: number, to: number): number => {
    let v = 0;
    for (let x = from; x < Math.min(to, r.length); x++) { const c = r[x] === ' ' ? 0 : Number(r[x]); v += c * 2 ** (3 * (x - from)); }
    return v;
  };
  const rowsUp = rows.slice().reverse();
  return `ivec2[${rowsUp.length}](${rowsUp.map((r) => `ivec2(${pack(r, 0, 10)}, ${pack(r, 10, 16)})`).join(', ')})`;
};

// The 8-Bit Woods courier as he stands there (pfTraveller.ts FRAME_STAND): hood and cloak, the pouch with
// its wax seal at his hip, facing right. 10 x 12, top row first.
const COURIER_STAND = sprite([
  '    2222  ',
  '   222222 ',
  '   22241  ',
  '   22244  ',
  '   22225  ',
  '  2222532 ',
  '  2225232 ',
  ' 662522332',
  ' 672222232',
  ' 12222242 ',
  '   11 1   ',
  '   11 11  ',
]);

export const POOLSIDE = `
uniform vec4 u_poolW; // eased weights: morning (dawn), afternoon (golden), blue hour (twilight), night (midnight)
uniform vec4 u_poolE; // encounter: kind (0 none, 1 sunbather, 2 PCS box, 3 fireworks), seconds in, seed, length (s)
uniform vec4 u_poolS; // low power, weather (0 clear, 1 rain, 2 mist, 3 starlight), motion (0 under reduced motion), seconds since a sprint completed (0: none)

const ivec2 PL_STAND[12] = ${COURIER_STAND};

// On-screen colour to the linear value that shows as it after finish()'s curve.
vec3 plLin(vec3 d) { d = pow(min(d, vec3(0.93)), vec3(1.0 / 0.92)); return d * (0.8 / 1.06) / (1.0 - d); }
vec3 plMix4(vec3 a, vec3 b, vec3 c, vec3 d) { return a * u_poolW.x + b * u_poolW.y + c * u_poolW.z + d * u_poolW.w; }

#define plBox sdRBox2
#define plFill aaFill

// Light through rippled water on the pool floor: bright threads where two slow wave sets cross.
float plCaustic(vec2 q, float t, bool low) {
  float a = sin(q.x * 3.1 + sin(q.y * 2.3 + t * 0.9) * 1.6 + t * 0.6);
  float b = sin(q.y * 3.7 + sin(q.x * 2.7 - t * 0.7) * 1.4 - t * 0.5);
  float c = smoothstep(0.42, 0.0, abs(a + b));
  if (!low) {
    float a2 = sin(q.x * 6.3 - sin(q.y * 4.9 - t * 1.1) * 1.2 + t * 0.8);
    float b2 = sin(q.y * 7.1 + sin(q.x * 5.3 + t) * 1.1);
    c = max(c, 0.6 * smoothstep(0.3, 0.0, abs(a2 + b2)));
  }
  return c;
}

vec3 renderPoolside(vec2 uv) {
  float t = u_time;
  float asp = u_resolution.x / u_resolution.y;
  vec2 P = vec2((uv.x - 0.5) * asp, uv.y);
  float aa = 1.6 / u_resolution.y;
  bool low = u_poolS.x > 0.5;
  float wx = u_poolS.y;
  float rain = wx > 0.5 && wx < 1.5 ? 1.0 : 0.0;
  float mist = wx > 1.5 && wx < 2.5 ? 1.0 : 0.0;
  float motion = u_poolS.z;
  float lights = u_poolW.z + u_poolW.w;               // pool and string lights on from the blue hour
  float night = u_poolW.w + u_poolW.z * 0.55;
  // Phones keep the pool clear of the player dock: horizon, edge and coping all sit higher.
  float land = smoothstep(0.6, 1.3, asp);
  float hor = mix(0.6, 0.545, land) + u_pointer.y * 0.01;
  float edgeY = hor - mix(0.026, 0.032, land);
  float deckY = mix(0.3, 0.2, land);
  float K = hor - deckY;

  // ---- Palette (on-screen colours; morning, afternoon, blue hour, night) ----
  vec3 skyTop = plLin(plMix4(vec3(0.33, 0.6, 0.92), vec3(0.14, 0.42, 0.86), vec3(0.1, 0.14, 0.42), vec3(0.015, 0.03, 0.1)));
  vec3 skyHor = plLin(plMix4(vec3(0.72, 0.9, 0.97), vec3(0.55, 0.82, 0.97), vec3(0.42, 0.5, 0.82), vec3(0.04, 0.08, 0.2)));
  vec3 seaCol = plLin(plMix4(vec3(0.05, 0.34, 0.62), vec3(0.02, 0.27, 0.56), vec3(0.1, 0.16, 0.42), vec3(0.01, 0.03, 0.1)));
  vec3 water = plLin(plMix4(vec3(0.32, 0.83, 0.87), vec3(0.08, 0.76, 0.86), vec3(0.14, 0.4, 0.58), vec3(0.03, 0.17, 0.26)));
  vec3 deep = plLin(plMix4(vec3(0.1, 0.55, 0.72), vec3(0.02, 0.48, 0.7), vec3(0.08, 0.22, 0.4), vec3(0.01, 0.07, 0.14)));
  vec3 stone = plLin(plMix4(vec3(0.93, 0.89, 0.82), vec3(0.97, 0.92, 0.82), vec3(0.46, 0.47, 0.6), vec3(0.1, 0.11, 0.16)));
  vec3 sunC = plLin(mix(vec3(0.98, 0.97, 0.9), vec3(0.86, 0.9, 1.0), u_poolW.w + u_poolW.z));
  float dayAmt = u_poolW.x + u_poolW.y;
  // weather: rain greys the light, mist hazes the distance
  vec3 grey = vec3(dot(skyHor, vec3(0.3, 0.5, 0.2)));
  skyTop = mix(skyTop, grey * 0.8, rain * 0.6);
  skyHor = mix(skyHor, grey, rain * 0.55);
  seaCol = mix(seaCol, grey * 0.6, rain * 0.4);

  // Sun high on the left in the morning, higher and right in the afternoon; the moon on the right at night.
  vec2 sunP = mix(vec2(-0.32 * min(asp, 1.6), 0.83), vec2(0.22 * min(asp, 1.6), 0.9), u_poolW.y / max(dayAmt, 0.001));
  sunP = mix(sunP, vec2(0.28 * min(asp, 1.6), 0.8), 1.0 - dayAmt);
  float sunR = mix(0.05, 0.034, 1.0 - dayAmt);

  vec3 col;
  // =====================================================================
  // SKY
  // =====================================================================
  if (P.y >= hor) {
    float s = clamp((P.y - hor) / (1.0 - hor), 0.0, 1.0);
    col = mix(skyHor, skyTop, smoothstep(0.0, 0.85, s));
    // stars at night (a clear sky: starlight shows more of them)
    if (night > 0.3 && rain < 0.5) {
      float den = wx > 2.5 ? 58.0 : 34.0;
      float st = starCell(P * 1.4, den, u_resolution.y / (den * 1.4), 3.0);
      col += vec3(0.9, 0.93, 1.0) * st * smoothstep(0.3, 0.9, night) * smoothstep(0.05, 0.4, s) * 1.6;
    }
    // sun or moon, and its glow
    float sd = length(P - sunP);
    float glow = exp(-sd * mix(11.0, 7.0, dayAmt)) * mix(0.14, 0.9, dayAmt) + exp(-sd * 22.0) * mix(0.35, 0.6, dayAmt);
    col += sunC * glow * (1.0 - rain * 0.9);
    col = mix(col, sunC * mix(1.4, 2.4, dayAmt), plFill(sd - sunR, aa) * (1.0 - rain * 0.97));
    // fluffy cumulus drifting along the horizon, white by day, lilac at the blue hour, dim at night
    float cx = P.x * 1.8 + t * 0.012;
    float h = P.y - hor;
    float cl = fbm(vec2(cx, h * 6.0 - 0.3));
    float band = smoothstep(0.0, 0.03, h) * smoothstep(0.2 + rain * 0.25, 0.06, h);
    float cm = smoothstep(0.52, 0.7, cl + rain * 0.2 - h * 0.6) * band;
    // high cirrus streaks
    float ci = fbm(vec2(P.x * 0.9 + t * 0.006, h * 22.0 + 4.0)) * smoothstep(0.18, 0.3, h) * smoothstep(0.5, 0.3, h);
    cm = max(cm, smoothstep(0.58, 0.8, ci) * 0.45);
    vec3 cloudLit = plLin(plMix4(vec3(0.98, 0.98, 0.97), vec3(0.99, 0.99, 0.97), vec3(0.7, 0.74, 0.92), vec3(0.12, 0.15, 0.27)));
    vec3 cloudSh = plLin(plMix4(vec3(0.7, 0.8, 0.92), vec3(0.64, 0.76, 0.92), vec3(0.3, 0.33, 0.6), vec3(0.05, 0.07, 0.15)));
    col = mix(col, mix(cloudSh, cloudLit, smoothstep(0.5, 0.82, cl)), cm * 0.9);
    col += stLift * mix(1.0, 0.4, s);   // the glow before distant thunder (storm.ts): this sky has its own colours
    // mist: haze over the lower sky
    col = mix(col, skyHor * 1.05, mist * 0.5 * (1.0 - smoothstep(0.0, 0.5, s)));
  } else if (P.y >= edgeY) {
    // =====================================================================
    // THE SEA beyond the infinity edge
    // =====================================================================
    float d = (hor - P.y) / (hor - edgeY);
    col = mix(mix(skyHor, seaCol, 0.75), seaCol, smoothstep(0.0, 0.6, d));
    float sw = noise(vec2(P.x * 40.0 / (0.3 + d) + t * 0.3, d * 18.0 - t * 0.4));
    col += sunC * smoothstep(0.62, 0.9, sw) * exp(-pow((P.x - sunP.x) * 5.0, 2.0)) * 0.5 * (1.0 - rain);
    col += skyHor * smoothstep(0.7, 0.95, sw) * 0.06;
    // a sailboat far out, now and then
    float bx = fract(t * 0.004 + u_seed.y) * (asp + 0.4) - asp * 0.5 - 0.2;
    vec2 bq = P - vec2(bx, hor - 0.004);
    float sail = plFill(max(abs(bq.x + bq.y * 0.45) - 0.0035, max(-bq.y, bq.y - 0.026)), aa);
    col = mix(col, mix(vec3(1.6), vec3(0.08), night), sail * (1.0 - mist * 0.7) * 0.85);
    col = mix(col, skyHor, mist * 0.55);
  } else {
    // =====================================================================
    // THE POOL (and the deck in front of it)
    // =====================================================================
    float Z = K / max(hor - P.y, 0.0005);
    vec2 q = vec2(P.x * Z, Z);
    if (P.y >= deckY) {
      float far = smoothstep(1.0, 9.0, Z);
      col = mix(water, deep, far * 0.7);
      // floor tiles, faint, and the light threads on the floor
      vec2 tg = abs(fract(q * vec2(3.0, 3.0)) - 0.5);
      col *= 1.0 - 0.06 * smoothstep(0.47, 0.5, max(tg.x, tg.y)) * (1.0 - far);
      float ca = plCaustic(q * 2.2, t * motion * 0.9, low);
      float pulse = 0.85 + u_bass * 0.5;
      col += plLin(mix(vec3(0.75, 0.97, 0.98), vec3(0.4, 0.85, 1.0), night)) * ca * (0.22 + 0.25 * lights) * pulse * (1.0 - far * 0.8) * (1.0 - rain * 0.4);
      // underwater lights in the near wall, after dark
      float lx = fract(P.x * 1.3 / max(asp, 0.5) + 0.5) - 0.5;
      float lp = exp(-pow(lx * 7.0, 2.0)) * exp(-(P.y - deckY) * 18.0);
      col += plLin(vec3(0.45, 0.92, 0.95)) * lp * lights * 0.9 + plLin(vec3(0.1, 0.5, 0.6)) * lights * (1.0 - far) * 0.25;
      // a completed sprint (owner, 16 Dec 2026): the pool lights swell softly for half a minute, and a ripple ring
      // or two spreads gently from the middle of the pool (no ring under reduced motion; the glow just holds)
      float ps = u_poolS.w;
      if (ps > 0.0) {
        float env = min(1.0, ps / 2.0) * min(1.0, (32.0 - ps) / 10.0);
        env = env * env * (3.0 - 2.0 * env);
        col += plLin(vec3(0.4, 0.85, 0.95)) * env * (0.06 + 0.1 * lights) * (1.0 - far * 0.6) * (0.4 + 0.6 * exp(-(P.y - deckY) * 7.0));
        col += plLin(vec3(0.75, 0.97, 0.98)) * ca * env * (0.12 + 0.18 * lights) * (1.0 - far * 0.8); // the light threads brighten
        if (motion > 0.5) {
          vec2 rq = (q - vec2(0.0, 2.6)) * vec2(1.0, 1.6);
          for (int i = 0; i < 2; i++) {
            float rs = ps - 0.6 - float(i) * 1.8;
            if (rs > 0.0 && rs < 11.0) {
              float d = abs(length(rq) - (0.15 + rs * 0.2));
              col += plLin(vec3(0.85, 1.0, 1.0)) * smoothstep(0.07, 0.0, d) * (1.0 - rs / 11.0) * 0.6 * (1.0 - far * 0.7);
            }
          }
        }
      }
      // the sky in the surface, more of it toward the far edge (Fresnel)
      float fres = pow(smoothstep(deckY, edgeY, P.y), 2.2) * 0.55;
      col = mix(col, mix(skyHor, skyTop, 0.35), fres);
      // sun or moon glitter on the surface
      float gl = noise(vec2(q.x * 9.0 + t * 0.6, q.y * 6.0 - t * 0.8));
      float colm = exp(-pow((P.x - sunP.x * 0.9) * mix(5.0, 9.0, far), 2.0));
      col += sunC * smoothstep(0.66, 0.92, gl) * colm * (0.55 + 0.4 * far) * smoothstep(1.6, 3.5, Z) * (1.0 - rain * 0.85);
      // rain: rings spreading on the water
      if (rain > 0.5) {
        vec2 rc = q * vec2(4.0, 2.5);
        vec2 id = floor(rc);
        float ph = fract(t * 0.6 + hash21(id) * 7.0);
        float ring = abs(length((fract(rc) - 0.5) * vec2(1.0, 2.2)) - ph * 0.45);
        col += vec3(0.5) * smoothstep(0.05, 0.0, ring) * (1.0 - ph) * (1.0 - far);
      }
      // the infinity edge: a bright lip where the water spills over
      col = mix(col, mix(skyHor, vec3(2.2), 0.4), plFill(abs(P.y - edgeY) - 0.0016, aa) * 0.65);
    } else {
      // the coping and the deck
      float cop = smoothstep(deckY - 0.018, deckY - 0.006, P.y);
      vec2 dt = abs(fract(vec2(P.x * Z * 1.4, Z * 2.2)) - 0.5);
      col = stone * (0.82 + 0.06 * noise(q * 6.0));
      col *= 1.0 - 0.1 * smoothstep(0.46, 0.5, max(dt.x, dt.y));
      col = mix(col, stone * 1.08, cop);
      col *= 1.0 - 0.18 * smoothstep(deckY - 0.004, deckY, P.y); // the shadow under the coping lip
      col = mix(col, col * 0.7, rain * 0.3);                    // wet stone
    }
  }

  // =====================================================================
  // ENCOUNTERS
  // =====================================================================
  float kind = u_poolE.x, et = u_poolE.y, eseed = u_poolE.z, elen = max(u_poolE.w, 1.0);
  float fadeE = smoothstep(0.0, 3.0, et) * smoothstep(elen, elen - 4.0, et);
  if (kind > 0.5 && kind < 2.5 && P.y < (kind < 1.5 ? hor + 0.25 : edgeY) && P.y > deckY - 0.02) { // standing, the courier rises past the far edge
    // something drifting across the pool at distance Z0, left to right (or right to left)
    float Z0 = kind < 1.5 ? 2.2 : 2.3 + eseed * 0.8;
    float dir = eseed > 0.5 ? 1.0 : -1.0;
    float span = asp * 0.5 * Z0 + 0.6;
    float X0 = dir * (-span + 2.0 * span * clamp(et / elen, 0.0, 1.0));
    float bob = sin(et * 1.3 + eseed * 9.0) * 0.012 * motion;
    float sy = hor - K / Z0;                        // the waterline under it on screen
    float sc = 1.0 / Z0;                            // its size on screen per world unit
    vec2 o = vec2(P.x - X0 * sc, P.y - sy - bob * sc);
    if (kind < 1.5) {
      // the courier out on a paddle board, paddling across at an easy pace
      vec2 bo = vec2(o.x * dir, o.y);                          // he faces the way he is going
      float bh = 0.016 * sc;
      float board = plBox(bo - vec2(0.0, bh * 0.4), vec2(0.36 * sc, bh), bh * 0.95);
      float ab = plFill(board, aa);
      vec3 boardC = mix(plLin(vec3(0.97, 0.95, 0.9)), plLin(vec3(0.96, 0.45, 0.38)), step(abs(bo.y - bh * 0.4), bh * 0.3) * step(abs(bo.x), 0.3 * sc));
      col = mix(col, boardC * mix(1.0, 0.45, night), ab * fadeE);
      // the board's reflection, wobbling
      float rf = plFill(plBox(vec2(bo.x + sin(bo.y * 300.0 + t * 3.0) * 0.003, -bo.y - bh * 1.2), vec2(0.36 * sc, bh * 0.7), bh * 0.6), aa * 3.0);
      col = mix(col, plLin(vec3(0.9, 0.86, 0.82)) * 0.6, rf * 0.25 * fadeE * step(P.y, sy));
      // the courier, pixel by pixel, standing a little aft of the middle
      float PS = 0.036 * sc;
      vec2 feet = vec2(-0.06 * sc, bh * 1.35);
      vec2 cq = (bo - feet) / PS + vec2(5.0, 0.0);
      ivec2 cp = ivec2(floor(cq));
      bool drawn = false;
      if (cp.x >= 0 && cp.x < 10 && cp.y >= 0 && cp.y < 12) {
        ivec2 row = PL_STAND[cp.y];
        int c = (row.x >> (3 * cp.x)) & 7;
        if (c != 0) {
          // his face goes pinker as he goes
          float burn = smoothstep(0.15, 0.95, et / elen);
          vec3 skin = mix(vec3(0.9, 0.7, 0.52), vec3(0.98, 0.52, 0.44), burn);
          vec3 sc3 = c == 1 ? vec3(0.13, 0.11, 0.14) : c == 2 ? vec3(0.27, 0.33, 0.54) : c == 3 ? vec3(0.44, 0.52, 0.72)
                   : c == 4 ? skin : c == 5 ? vec3(0.47, 0.29, 0.16) : c == 6 ? vec3(0.9, 0.66, 0.22) : vec3(0.78, 0.2, 0.18);
          col = mix(col, plLin(sc3 * mix(1.0, 0.45, night)), fadeE);
          drawn = true;
        }
      }
      // the paddle: from his hands down into the water ahead of him, pulled back stroke by stroke
      if (!drawn) {
        float ph = fract(et * 0.42);
        float pull = ph < 0.7 ? ph / 0.7 : 1.0 - (ph - 0.7) / 0.3;   // the pull, then the lift forward
        vec2 hand = feet + vec2(4.6, 5.5) * PS;
        float ang = mix(0.75, 0.05, pull);                     // leaning forward at the catch
        vec2 pd = vec2(sin(ang), -cos(ang));
        float L = 13.0 * PS;
        vec2 top = hand - pd * 3.0 * PS;
        vec2 pa = bo - top;
        float h = clamp(dot(pa, pd) / L, 0.0, 1.0);
        float shaft = plFill(length(pa - pd * h * L) - 0.42 * PS, aa);
        vec2 bl = bo - (top + pd * L * 0.92);
        float blade = plFill(length(vec2(dot(bl, vec2(pd.y, -pd.x)), dot(bl, pd) * 0.42)) - 0.95 * PS, aa);
        float under = step(P.y, sy + 0.002);                    // under the surface it shows through the water
        vec3 pc = mix(plLin(vec3(0.2, 0.2, 0.24)), plLin(vec3(0.95, 0.72, 0.22)), step(0.5, blade));
        float ap = max(shaft, blade) * fadeE;
        col = mix(col, mix(pc * mix(1.0, 0.45, night), mix(pc, water, 0.35), under), ap);
        // a little wake where the blade bites
        float wake = exp(-dot(bl, bl) / (PS * PS * 4.0)) * step(P.y, sy) * pull;
        col += plLin(vec3(0.85, 0.95, 0.97)) * wake * 0.35 * fadeE * motion;
      }
    } else {
      // a PCS box, taped shut, floating half under, bobbing and turning a little
      float tilt = sin(et * 0.7 + eseed * 5.0) * 0.12 * motion;
      vec2 bq = o;
      bq = mat2(cos(tilt), -sin(tilt), sin(tilt), cos(tilt)) * bq;
      float bw = 0.2 * sc, bh = 0.12 * sc;
      float front = plBox(bq - vec2(0.0, bh * 0.35), vec2(bw, bh), 0.004 * sc);
      float topF = plBox(bq - vec2(bw * 0.25, bh * 1.55), vec2(bw * 0.95, bh * 0.28), 0.004 * sc);
      vec3 card = plLin(vec3(0.72, 0.55, 0.34)) * mix(1.0, 0.45, night);
      float under = smoothstep(sy + 0.002, sy - 0.004, P.y);   // below the waterline it shows through the water
      float af = plFill(front, aa), at = plFill(topF, aa);
      vec3 bc = mix(card * 0.82, card * 1.12, at / max(af + at, 0.001));
      float tape = step(abs(bq.x - bw * 0.1), 0.012 * sc) * max(af, at);
      bc = mix(bc, plLin(vec3(0.86, 0.78, 0.6)) * mix(1.0, 0.5, night), tape);
      float label = plFill(plBox(bq - vec2(-bw * 0.5, bh * 0.4), vec2(bw * 0.26, bh * 0.3), 0.002 * sc), aa) * af;
      bc = mix(bc, plLin(vec3(0.95, 0.94, 0.9)) * mix(1.0, 0.5, night), label);
      float stripe = plFill(plBox(bq - vec2(-bw * 0.5, bh * 0.22), vec2(bw * 0.22, bh * 0.045), 0.0), aa) * af;
      bc = mix(bc, plLin(vec3(0.85, 0.2, 0.18)) * mix(1.0, 0.5, night), stripe);
      float a = max(af, at) * fadeE;
      col = mix(col, mix(bc, mix(bc, water, 0.55), under), a);
    }
  }
  if (kind > 2.5 && night > 0.35) {
    // fireworks far out over the sea: a shell climbs, bursts into a ring of streaking sparks that sag
    // and crackle out, and each one smears a little colour across the water below
    vec3 add = vec3(0.0);
    int n = low ? 4 : 7;
    int ns = low ? 12 : 22;
    for (int i = 0; i < 7; i++) {
      if (i >= n) break;
      float fi = float(i);
      float st = 1.0 + fi * 5.2 + hash11(eseed * 31.0 + fi) * 2.0;  // burst time
      float age = et - st;
      if (age < -1.1 || age > 4.2) continue;
      // over the open sea, clear of the palm on the right
      vec2 c = vec2((hash11(eseed * 17.0 + fi * 3.1) * 0.7 - 0.42) * min(asp, 1.6) * 0.85, hor + 0.11 + hash11(eseed * 7.0 + fi) * 0.12);
      vec3 hue = plLin(mix(vec3(0.97, 0.9, 0.72), 0.6 + 0.35 * cos(6.2831 * (hash11(eseed * 3.0 + fi * 1.7) + vec3(0.0, 0.33, 0.67))), 0.75));
      vec2 d = P - c;
      if (age < 0.0) {
        // the shell going up: a short bright streak rising from the horizon
        float k = (age + 1.1) / 1.1;
        vec2 hp = vec2(c.x, mix(hor, c.y, 1.0 - (1.0 - k) * (1.0 - k)));
        vec2 dd = P - hp;
        float tr = exp(-pow(dd.x * 1400.0, 2.0)) * smoothstep(-0.05, 0.0, dd.y) * smoothstep(0.004, 0.0, dd.y);
        add += plLin(vec3(0.95, 0.85, 0.6)) * tr * 0.5;
        continue;
      }
      float r = mix(0.1, 0.14, hash11(fi * 5.3 + eseed)) * (1.0 - exp(-age * 2.4));
      float fade = exp(-age * 0.85) * smoothstep(0.0, 0.08, age);
      if (length(d) < r + 0.06) {
        for (int k = 0; k < 22; k++) {
          if (k >= ns) break;
          float a = float(k) * 6.2831853 / float(ns) + fi * 0.7 + hash11(fi + float(k) * 0.37) * 0.12;
          vec2 dir = vec2(cos(a), sin(a));
          vec2 sag = vec2(0.0, 0.014 * age * age);
          float reach = 0.72 + 0.33 * hash11(fi * 13.0 + float(k) * 1.91 + eseed);  // not a perfect ring
          vec2 tip = dir * r * reach - sag;
          vec2 tail = dir * r * reach * mix(0.25, 0.6, smoothstep(0.0, 1.5, age)) - sag * 0.6;
          vec2 pa = d - tail, ba = tip - tail;
          float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
          float dl = length(pa - ba * h);
          float crackle = age > 2.2 ? step(0.45, hash11(floor(t * 18.0) + float(k) * 7.1 + fi)) : 1.0;
          add += hue * smoothstep(0.0034, 0.0, dl) * h * h * fade * crackle * 1.5;
          // the hot head of each spark
          add += plLin(vec3(0.97, 0.95, 0.88)) * smoothstep(0.0048, 0.0, length(d - tip)) * fade * crackle * 0.5;
        }
      }
      // the flash lights the sky around it, and the water below takes a smear of it
      if (P.y > hor) add += hue * exp(-length(d) * 10.0) * fade * fade * 0.06;
      add += plLin(vec3(0.97, 0.94, 0.85)) * exp(-length(d) * 60.0) * exp(-age * 9.0) * 0.6; // the burst's flash
      vec2 dr = vec2(P.x - c.x, (2.0 * edgeY - P.y) - c.y);
      if (P.y < edgeY && P.y > deckY) add += hue * exp(-pow(dr.x * 14.0, 2.0)) * exp(-abs(dr.y) * 5.0) * fade * 0.05;
    }
    col += add * smoothstep(elen, elen - 4.0, et) * (1.0 - rain); // each burst fades itself in
  }

  // =====================================================================
  // FOREGROUND: the palm on the right, string lights overhead, the parasol's edge top left
  // =====================================================================
  float night1 = mix(1.0, 0.32, night);
  {
    // the palm: its trunk rising from off the bottom right, the crown near the top-right corner, feathery
    // fronds drooping in over the view. Silhouetted against the sky by day, near-black at night.
    vec2 C = vec2(asp * 0.5 - mix(0.04, 0.24, land), mix(0.86, 0.83, land));
    float bx = asp * 0.5 + 0.03;
    float by = -0.05;
    float ty = clamp((P.y - by) / (C.y - by), 0.0, 1.0);
    float tx = mix(bx, C.x, pow(ty, 1.25)) + sin(ty * 3.1416) * mix(0.02, 0.04, land);
    float tw = mix(0.024, 0.011, ty) * mix(0.8, 1.0, land);
    float tdx = (P.x - tx) / tw;
    float trunk = plFill(max(abs(P.x - tx) - tw, max(by - P.y, P.y - C.y)), aa);
    // round: lit on the left, the ring scars of old fronds
    float round = 0.62 + 0.38 * sqrt(max(0.0, 1.0 - tdx * tdx)) * smoothstep(1.0, -0.6, tdx);
    float scar = 1.0 - 0.18 * smoothstep(0.55, 0.85, fract(ty * 34.0 + tdx * 0.15));
    vec3 bark = plLin(plMix4(vec3(0.56, 0.45, 0.33), vec3(0.6, 0.48, 0.34), vec3(0.24, 0.24, 0.32), vec3(0.04, 0.05, 0.08)));
    col = mix(col, bark * round * scar * (1.0 - rain * 0.3), trunk);
    // coconuts under the crown
    for (int i = 0; i < 3; i++) {
      vec2 cc = C + vec2(-0.012 + float(i) * 0.013, -0.016 - 0.006 * float(i == 1));
      float cn = plFill(length(P - cc) - 0.0105, aa);
      float lit = 0.7 + 0.3 * smoothstep(0.01, -0.01, dot(P - cc, vec2(0.7, -0.7)));
      col = mix(col, plLin(plMix4(vec3(0.42, 0.4, 0.16), vec3(0.45, 0.42, 0.16), vec3(0.16, 0.17, 0.2), vec3(0.03, 0.04, 0.05))) * lit, cn);
    }
    // the fronds, back ones first
    float sw = sin(t * 0.55) * 0.035 * motion;
    float Lb = mix(0.2, 0.36, land);
    if (length(P - C) < Lb * 1.15 + 0.06) {
      int nseg = low ? 6 : 10;
      vec3 dark = plLin(plMix4(vec3(0.08, 0.3, 0.2), vec3(0.07, 0.3, 0.19), vec3(0.08, 0.13, 0.2), vec3(0.015, 0.03, 0.045)));
      vec3 lite = plLin(plMix4(vec3(0.33, 0.62, 0.3), vec3(0.36, 0.66, 0.3), vec3(0.17, 0.25, 0.32), vec3(0.03, 0.06, 0.08)));
      for (int i = 0; i < 11; i++) {
        float fi = float(i);
        // spread around the crown, the lower ones drooping hardest
        float ang = fi < 0.5 ? 1.35 : fi < 1.5 ? 0.55 : fi < 2.5 ? 2.25 : fi < 3.5 ? 0.0 : fi < 4.5 ? 2.85
                  : fi < 5.5 ? 1.0 : fi < 6.5 ? 1.85 : fi < 7.5 ? 3.3 : fi < 8.5 ? -0.45 : fi < 9.5 ? 2.55 : 0.3;
        ang += sw * (0.6 + 0.15 * fi);
        vec2 dir = vec2(cos(ang), sin(ang));
        float L = Lb * (0.82 + 0.3 * hash11(fi * 3.7 + 1.0));
        float droop = (0.8 + 0.45 * hash11(fi * 1.3 + 5.0)) * (1.0 - 0.25 * max(-dir.y, 0.0) - 0.4 * smoothstep(0.6, 1.0, dir.y)) * (1.0 + sw * 2.0);
        float best = 1e9, bs = 0.0, side = 1.0;
        vec2 a = C;
        for (int j = 1; j <= 10; j++) {
          if (j > nseg) break;
          float s1 = float(j) / float(nseg);
          vec2 b = C + dir * L * s1 + vec2(0.0, -droop * L * s1 * s1);
          vec2 pa = P - a, ba = b - a;
          float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
          float dl = length(pa - ba * h);
          if (dl < best) { best = dl; bs = (float(j - 1) + h) / float(nseg); side = ba.x * pa.y - ba.y * pa.x; }
          a = b;
        }
        float W = L * 0.22;
        float w = W * pow(sin(3.1416 * clamp(bs * 1.05 + 0.04, 0.0, 1.0)), 0.55) * (1.0 - 0.3 * bs);
        // leaflets: a comb raked back along the rachis, each a little different in length
        // the leaflets hang: those on the underside of the frond are longer than those on top
        float up = side * (dir.x >= 0.0 ? 1.0 : -1.0);
        float sideW = up > 0.0 ? 0.62 : 1.0;
        float kf = L * 120.0;
        float k = bs * kf + best / max(W, 1e-4) * mix(3.4, 2.4, step(0.0, up));
        float wl = w * sideW * (0.78 + 0.22 * hash11(floor(k) + fi * 17.0));
        float duty = 0.78 * (1.0 - 0.7 * clamp(best / max(wl, 1e-4), 0.0, 1.0)) + 0.08; // blades taper to a point
        float ak = aa * kf * 1.2;
        float lf = smoothstep(duty + ak, duty - ak, fract(k)) * smoothstep(0.0, ak, fract(k)) * plFill(best - wl, aa);
        float rach = plFill(best - 0.0022, aa);
        float frond = max(lf * smoothstep(1.0, 0.985, bs), rach * step(bs, 0.995));
        float depth = fi / 10.0; // later fronds sit in front, lighter
        vec3 fc = mix(dark, lite, clamp((0.15 + 0.55 * depth) * (1.0 - bs * 0.4) + 0.2 * (best / max(w, 1e-4)) * step(0.0, up), 0.0, 1.0));
        col = mix(col, fc * (1.0 - rain * 0.3), frond);
      }
    }
  }
  {
    // string lights sagging across the top of the frame, lit from the blue hour
    float y0 = mix(0.97, 0.95, land);
    float halfW = asp * 0.5;
    float u = P.x / halfW;
    float wy = y0 - 0.05 * (1.0 - u * u) + sin(t * 0.5) * 0.002 * motion;
    float wire = plFill(abs(P.y - wy) - 0.0012, aa);
    col = mix(col, vec3(0.05), wire * 0.6);
    float spacing = 0.075;
    float bi = floor(P.x / spacing + 0.5);
    float bxp = bi * spacing;
    float bu = bxp / halfW;
    float byp = y0 - 0.05 * (1.0 - bu * bu) - 0.012;
    float bd = length(P - vec2(bxp, byp));
    float flick = 0.9 + 0.1 * sin(t * 3.0 + bi * 1.7) * motion;
    vec3 bulb = plLin(vec3(0.97, 0.82, 0.55));
    col = mix(col, mix(plLin(vec3(0.85, 0.85, 0.8)) * night1, bulb * flick, lights), plFill(bd - 0.0055, aa));
    col += bulb * exp(-bd * 110.0) * lights * 0.12 * flick;
  }

  {
    // the edge of the parasol overhead, top left: we sit in its shade looking out. Coral and white panels
    // seen from underneath, the ribs running out to a scalloped hem; the sun shows through it by day.
    float R = mix(0.27, 0.5, land);
    vec2 hub = vec2(-asp * 0.5 - mix(0.05, 0.1, land), 1.0 + mix(0.04, 0.08, land));
    vec2 d = P - hub;
    float sway = sin(t * 0.6) * 0.01 * motion;
    float ang = atan(d.y, d.x) + sway;
    float r = length(d * vec2(1.0, 1.12));
    float segA = 6.2831853 / 26.0;
    float u = ang / segA;
    float fu = fract(u);
    float iu = floor(u);
    float bow = sin(fu * 3.1416);
    float edge = R * (1.0 - 0.045 * bow);                       // the hem bows in between the ribs
    float val = 0.032 * R / 0.5;                                // the valance hanging below the hem
    float vEdge = edge + val - 0.006 * abs(sin(u * 3.1416 * 2.0)); // its own small scallops
    float canopy = plFill(r - edge, aa);
    float valance = plFill(r - vEdge, aa) * (1.0 - canopy);
    float day = (u_poolW.x + u_poolW.y) * (1.0 - rain * 0.6);
    float dim = mix(1.0, 0.22, night) * (1.0 - rain * 0.25);
    if (canopy + valance > 0.0) {
      bool coralP = mod(iu, 2.0) < 0.5;
      vec3 pcD = coralP ? vec3(0.95, 0.4, 0.34) : vec3(0.97, 0.95, 0.91);
      // underneath it is in shade; by day the sun shines through the cloth, most toward the hem
      float sh = mix(0.5, 0.82, smoothstep(0.0, R, r)) * mix(0.62, 1.0, day);
      sh *= 0.86 + 0.14 * bow;                                  // each panel bellies between its ribs
      vec3 cD = pcD * sh * dim;
      cD += pcD * vec3(0.16, 0.1, 0.05) * lights * smoothstep(R * 0.6, R, r); // string lights warm the hem
      float ribD = min(fu, 1.0 - fu) * segA * r;
      cD *= 1.0 - 0.35 * smoothstep(0.0028, 0.0, ribD) * smoothstep(0.0, 0.06, r);
      cD *= 1.0 - 0.22 * smoothstep(0.012, 0.0, abs(edge - r));  // the hem seam
      // the valance: panel colours swapped, a touch darker
      vec3 vD = (coralP ? vec3(0.97, 0.95, 0.91) : vec3(0.95, 0.4, 0.34)) * sh * 0.86 * dim
              + vec3(0.15, 0.08, 0.04) * lights;
      col = mix(col, plLin(cD), canopy);
      col = mix(col, plLin(vD), valance);
    }
    // its soft shadow edge on whatever is just beyond the hem
    col *= 1.0 - 0.15 * smoothstep(0.03, 0.0, r - vEdge) * (1.0 - canopy - valance) * day;
  }

  // a touch of warmth from the lights over the whole scene after dark
  col += plLin(vec3(0.16, 0.12, 0.08)) * lights * 0.03 * smoothstep(0.75, 1.0, P.y);
  return col;
}
`;
