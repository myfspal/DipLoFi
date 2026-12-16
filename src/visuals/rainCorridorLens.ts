/**
 * Rain Corridor: the few raindrops on the lens, drawn as a tiny pass over the finished frame.
 *
 * Each drop copies the small patch of the frame behind it into its own tile of a little atlas,
 * then one small quad per drop draws that patch back through the drop: an inverted, softened
 * view, low in contrast, with a slight red / blue fringe and a catchlight at the top, and a thin rivulet
 * above a drop that has slid. Only the drops' own
 * pixels are touched (a few thousand at most), so the city shader itself pays nothing for them.
 */

/** One drop on the lens, in screen units (height 1, centre 0, y up). */
export interface LensDrop {
  x: number;
  y: number;
  r: number;
  /** 0..1 */
  alpha: number;
  /** Top of its rivulet (screen units) and the rivulet's own 0..1 alpha (0 = none). */
  trailTop: number;
  trailAlpha: number;
  phase: number;
}

/** A rivulet is drawn at most this far above its drop, fading out toward its top. */
export const LENS_TRAIL_MAX = 0.1;
/** At most this many drops at once, each with its own atlas tile. */
export const MAX_DROPS = 4;
/** Largest drop radius the atlas tiles are sized for (screen units). */
const R_MAX = 0.018;

// One instance per drop, all in a single draw.
const VS = `#version 300 es
in vec2 a_position;
uniform vec4 u_rect[4];   // each drop's quad in clip space: x0, y0, x1, y1
flat out int v_i;
void main() {
  v_i = gl_InstanceID;
  vec4 r = u_rect[gl_InstanceID];
  gl_Position = vec4(mix(r.xy, r.zw, a_position * 0.5 + 0.5), 0.0, 1.0);
}`;

const FS = `#version 300 es
precision highp float;
uniform sampler2D u_atlas;
uniform vec4 u_drop[4];    // x, y, radius, alpha (screen units)
uniform vec4 u_trail[4];   // rivulet: top y, alpha, phase; atlas x0 of the drop's tile
uniform vec4 u_src[4];     // copied patch: canvas pixel x0, y0, its width, height
uniform vec2 u_res;        // canvas width, height
flat in int v_i;
out vec4 fragColor;

void main() {
  float asp = u_res.x / u_res.y;
  vec2 sp = (gl_FragCoord.xy / u_res.xy - 0.5) * vec2(asp, 1.0);
  vec4 D = u_drop[v_i];
  vec4 S = u_src[v_i];
  vec2 d = sp - D.xy;
  vec2 off = vec2(0.0);
  vec2 ca = vec2(0.0);   // chromatic split: red and blue refract a little apart
  float soft = 0.0;
  float a = 0.0;
  float spec = 0.0;

  // The drop: a tiny lens with a softened, inverted view, fading out at its rim
  vec2 q = d / D.z * vec2(1.0, 0.92);
  float rr = dot(q, q);
  if (rr < 1.0) {
    float rad = sqrt(rr);
    off -= q * D.z * 1.8 * smoothstep(1.0, 0.45, rad);
    soft = smoothstep(1.0, 0.7, rad);
    a = D.w * smoothstep(1.0, 0.8, rad);
    ca = q * 0.8 * smoothstep(0.2, 1.0, rad);   // up to 0.8 px, strongest toward the rim
    // a crisp catchlight near the top of the drop
    vec2 cq = (q - vec2(-0.3, 0.42)) * vec2(1.0, 1.7);
    spec = smoothstep(0.2, 0.1, length(cq)) * D.w;
  }
  // Its rivulet: a thin, slightly wandering wet thread above a drop that has slid
  vec4 T = u_trail[v_i];
  if (T.y > 0.0 && d.y > 0.0 && sp.y < T.x) {
    float w = D.z * mix(0.32, 0.14, clamp(d.y / 0.05, 0.0, 1.0));
    float xx = (d.x - D.z * (0.12 * sin(d.y * 70.0 + T.z) + 0.05 * sin(d.y * 190.0 + 2.0 * T.z))) / w;
    if (abs(xx) < 1.0) {
      float sh = (1.0 - xx * xx) * T.y * smoothstep(T.x, T.x - 0.04, sp.y);
      off.x += xx * w * 1.4;
      soft = max(soft, 0.45);
      a = max(a, sh);
    }
  }
  if (a <= 0.003) discard;

  // where the drop looks, inside this drop's copied patch, softened by a few pixels
  vec2 pix = ((sp + off) / vec2(asp, 1.0) + 0.5) * u_res - S.xy;
  float b = (0.5 + 2.0 * soft) * clamp(D.z * u_res.y / 14.0, 0.35, 1.0);   // less on small drops
  pix = clamp(pix, vec2(b + 0.5), S.zw - b - 0.5) + vec2(T.w, 0.0);
  vec2 ts = 1.0 / vec2(textureSize(u_atlas, 0));
  vec3 c = texture(u_atlas, (pix + vec2(b, 0.5 * b)) * ts).rgb
         + texture(u_atlas, (pix + vec2(-0.5 * b, b)) * ts).rgb
         + texture(u_atlas, (pix + vec2(-b, -0.5 * b)) * ts).rgb
         + texture(u_atlas, (pix + vec2(0.5 * b, -b)) * ts).rgb;
  c *= 0.25;
  c.r = mix(c.r, texture(u_atlas, (pix + ca) * ts).r, 0.7);
  c.b = mix(c.b, texture(u_atlas, (pix - ca) * ts).b, 0.7);
  // seen through water: a little lifted and lower in contrast
  c = mix(c, c * 0.88 + vec3(0.03, 0.035, 0.045), 0.35 * soft);
  c += vec3(0.85, 0.9, 1.0) * spec * 0.55;
  fragColor = vec4(c, max(a, spec));
}`;

interface Prog {
  program: WebGLProgram;
  rect: WebGLUniformLocation | null;
  atlas: WebGLUniformLocation | null;
  drop: WebGLUniformLocation | null;
  trail: WebGLUniformLocation | null;
  src: WebGLUniformLocation | null;
  res: WebGLUniformLocation | null;
}

export class RainCorridorLens {
  private prog: Prog | null = null;
  private tex: WebGLTexture | null = null;
  private failed = false;
  private tileW = 0;
  private tileH = 0;
  private readonly bufRect = new Float32Array(MAX_DROPS * 4);
  private readonly bufDrop = new Float32Array(MAX_DROPS * 4);
  private readonly bufTrail = new Float32Array(MAX_DROPS * 4);
  private readonly bufSrc = new Float32Array(MAX_DROPS * 4);

  /** Draw the drops over the frame just rendered (default framebuffer, w x h). */
  draw(gl: WebGL2RenderingContext, w: number, h: number, drops: LensDrop[]): void {
    if (drops.length === 0 || drops.length > MAX_DROPS || this.failed || w < 8 || h < 8) return;
    if (!this.ensure(gl, h)) return;
    const p = this.prog!;
    const toPx = (x: number, y: number): [number, number] => [(x / (w / h) + 0.5) * w, (y + 0.5) * h];

    // 1. copy the patch behind each drop (and its rivulet) into its tile
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    let n = 0;
    for (let i = 0; i < drops.length; i++) {
      const d = drops[i];
      const trailTop = Math.min(d.trailTop, d.y + LENS_TRAIL_MAX);
      const top = Math.max(d.y + d.r * 1.2, d.trailAlpha > 0 ? trailTop : -1);
      const [ax, ay] = toPx(d.x - d.r * 1.4, d.y - d.r * 1.2);
      const [bx, by] = toPx(d.x + d.r * 1.4, top);
      const x0 = Math.max(0, Math.floor(ax) - 2);
      const y0 = Math.max(0, Math.floor(ay) - 2);
      const cw = Math.min(w, Math.ceil(bx) + 2, x0 + this.tileW) - x0;
      const ch = Math.min(h, Math.ceil(by) + 2, y0 + this.tileH) - y0;
      if (cw < 4 || ch < 4) continue;
      gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, n * this.tileW, 0, x0, y0, cw, ch);
      const k = n * 4;
      this.bufRect.set([(x0 / w) * 2 - 1, (y0 / h) * 2 - 1, ((x0 + cw) / w) * 2 - 1, ((y0 + ch) / h) * 2 - 1], k);
      this.bufDrop.set([d.x, d.y, d.r, d.alpha], k);
      this.bufTrail.set([trailTop, d.trailAlpha, d.phase, n * this.tileW], k);
      this.bufSrc.set([x0, y0, cw, ch], k);
      n++;
    }
    if (n === 0) {
      gl.activeTexture(gl.TEXTURE0);
      return;
    }

    // 2. draw every drop back through its patch, in one instanced draw
    gl.useProgram(p.program);
    gl.uniform1i(p.atlas, 2);
    gl.uniform4fv(p.rect, this.bufRect);
    gl.uniform4fv(p.drop, this.bufDrop);
    gl.uniform4fv(p.trail, this.bufTrail);
    gl.uniform4fv(p.src, this.bufSrc);
    gl.uniform2f(p.res, w, h);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, n);
    gl.disable(gl.BLEND);
    gl.activeTexture(gl.TEXTURE0);
  }

  /** Build the program and atlas ahead of the first drop, so the one-time link lands on the
   *  scene's own load (already a hitch) rather than mid-flight when a drop appears. */
  warm(gl: WebGL2RenderingContext, h: number): void {
    if (!this.failed && h >= 8) this.ensure(gl, h);
  }

  /** Program and atlas, made on first use and again after a lost context or a resize. */
  private ensure(gl: WebGL2RenderingContext, h: number): boolean {
    if (!this.prog || !gl.isProgram(this.prog.program)) {
      this.prog = null;
      this.tex = null;
      const program = this.link(gl);
      if (!program) {
        this.failed = !gl.isContextLost();
        return false;
      }
      const loc = (name: string): WebGLUniformLocation | null => gl.getUniformLocation(program, name);
      this.prog = { program, rect: loc('u_rect'), atlas: loc('u_atlas'), drop: loc('u_drop'), trail: loc('u_trail'), src: loc('u_src'), res: loc('u_res') };
    }
    const tw = Math.ceil(2 * 1.4 * R_MAX * h) + 8;
    const th = Math.ceil((2 * 1.2 * R_MAX + LENS_TRAIL_MAX) * h) + 8;
    if (!this.tex || !gl.isTexture(this.tex) || tw !== this.tileW || th !== this.tileH) {
      if (this.tex && gl.isTexture(this.tex)) gl.deleteTexture(this.tex);
      this.tex = gl.createTexture();
      this.tileW = tw;
      this.tileH = th;
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, this.tex);
      // RGB: the canvas has no alpha channel, and a copy needs matching channels
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB8, tw * MAX_DROPS, th, 0, gl.RGB, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.activeTexture(gl.TEXTURE0);
    }
    return true;
  }

  private link(gl: WebGL2RenderingContext): WebGLProgram | null {
    const sh = (type: number, src: string): WebGLShader | null => {
      const s = gl.createShader(type);
      if (!s) return null;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) {
        console.warn('rain corridor lens shader:', gl.getShaderInfoLog(s));
        return null;
      }
      return s;
    };
    const vs = sh(gl.VERTEX_SHADER, VS);
    const fs = sh(gl.FRAGMENT_SHADER, FS);
    const program = gl.createProgram();
    if (!vs || !fs || !program) return null;
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.bindAttribLocation(program, 0, 'a_position');
    gl.linkProgram(program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      if (!gl.isContextLost()) console.warn('rain corridor lens link:', gl.getProgramInfoLog(program));
      gl.deleteProgram(program);
      return null;
    }
    return program;
  }
}
