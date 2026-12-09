import { AudioMetrics } from '../audio/engine';
import { DipLoFiConfig, TimeOfDayId, WeatherId, WorldId } from '../state';
import { FRAGMENT_SHADER, VERTEX_SHADER } from './shaders';

const WORLD_INDEX: Record<WorldId, number> = {
  studyWindow: 0,
  tropicalCoast: 1,
  cascadeValley: 2,
  neonCity: 3,
  orbitalHorizon: 4,
};

const TOD_INDEX: Record<TimeOfDayId, number> = {
  dawn: 0,
  golden: 1,
  twilight: 2,
  midnight: 3,
};

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  len: number;
  size: number;
  alpha: number;
  phase: number;
}

/**
 * Dual-layer Procedural Visual Renderer:
 * 1. WebGL2 full-screen shader world (with automatic Canvas2D atmospheric fallback)
 * 2. Lightweight 2D Canvas overlay for rain streaks, mist, and drifting starlight motes
 * 3. Built-in "Embassy Laptop Saver" Low-Power mode (caps to 20 FPS & 0.65x DPR)
 */
export class WorldRenderer {
  private worldCanvas: HTMLCanvasElement;
  private overlayCanvas: HTMLCanvasElement;
  private overlayCtx: CanvasRenderingContext2D | null;
  private gl: WebGL2RenderingContext | null = null;
  private program: WebGLProgram | null = null;

  private uniforms: Record<string, WebGLUniformLocation | null> = {};
  private config: DipLoFiConfig;
  private getMetrics: () => AudioMetrics;

  private rafId = 0;
  private startMs = performance.now();
  private lastFrameMs = 0;
  private pointerX = 0;
  private pointerY = 0;
  private targetPointerX = 0;
  private targetPointerY = 0;

  private particles: Particle[] = [];
  private activeWeather: WeatherId;

  constructor(
    worldCanvas: HTMLCanvasElement,
    overlayCanvas: HTMLCanvasElement,
    initialConfig: DipLoFiConfig,
    getMetrics: () => AudioMetrics
  ) {
    this.worldCanvas = worldCanvas;
    this.overlayCanvas = overlayCanvas;
    this.overlayCtx = overlayCanvas.getContext('2d');
    this.config = { ...initialConfig };
    this.activeWeather = initialConfig.weather;
    this.getMetrics = getMetrics;

    this.initWebGL();
    this.seedParticles(initialConfig.weather);
    this.handleResize();

    window.addEventListener('resize', this.handleResize);
    window.addEventListener('pointermove', this.handlePointerMove, { passive: true });
    document.addEventListener('visibilitychange', this.handleVisibility);

    this.rafId = requestAnimationFrame(this.loop);
  }

  private initWebGL(): void {
    try {
      const gl = this.worldCanvas.getContext('webgl2', {
        alpha: false,
        antialias: false,
        depth: false,
        stencil: false,
        powerPreference: 'default',
      });
      if (!gl) return;

      const vs = this.compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
      const fs = this.compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
      if (!vs || !fs) return;

      const prog = gl.createProgram();
      if (!prog) return;
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        console.warn('DipLoFi shader link error:', gl.getProgramInfoLog(prog));
        return;
      }

      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
        gl.STATIC_DRAW
      );

      const posLoc = gl.getAttribLocation(prog, 'a_position');
      gl.enableVertexAttribArray(posLoc);
      gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

      gl.useProgram(prog);
      this.gl = gl;
      this.program = prog;

      const names = [
        'u_resolution',
        'u_time',
        'u_world',
        'u_timeOfDay',
        'u_bass',
        'u_energy',
        'u_highs',
        'u_pointer',
        'u_rain',
      ];
      for (const n of names) {
        this.uniforms[n] = gl.getUniformLocation(prog, n);
      }
    } catch {
      this.gl = null;
    }
  }

  private compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader | null {
    const sh = gl.createShader(type);
    if (!sh) return null;
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      console.warn('DipLoFi shader compile error:', gl.getShaderInfoLog(sh));
      gl.deleteShader(sh);
      return null;
    }
    return sh;
  }

  private seedParticles(weather: WeatherId): void {
    this.activeWeather = weather;
    const count = weather === 'rain' ? 115 : weather === 'starlight' ? 48 : weather === 'mist' ? 18 : 0;
    this.particles = [];
    for (let i = 0; i < count; i++) {
      if (weather === 'rain') {
        this.particles.push({
          x: Math.random(),
          y: Math.random(),
          vx: -0.045 - Math.random() * 0.025,
          vy: 0.72 + Math.random() * 0.55,
          len: 14 + Math.random() * 24,
          size: 0.7 + Math.random() * 0.8,
          alpha: 0.14 + Math.random() * 0.25,
          phase: Math.random() * Math.PI * 2,
        });
      } else if (weather === 'starlight') {
        this.particles.push({
          x: Math.random(),
          y: Math.random(),
          vx: (Math.random() - 0.5) * 0.015,
          vy: -0.012 - Math.random() * 0.022,
          len: 0,
          size: 1.4 + Math.random() * 2.6,
          alpha: 0.25 + Math.random() * 0.55,
          phase: Math.random() * Math.PI * 2,
        });
      } else if (weather === 'mist') {
        this.particles.push({
          x: Math.random(),
          y: 0.35 + Math.random() * 0.65,
          vx: 0.008 + Math.random() * 0.012,
          vy: 0,
          len: 180 + Math.random() * 240,
          size: 55 + Math.random() * 75,
          alpha: 0.03 + Math.random() * 0.045,
          phase: Math.random() * Math.PI * 2,
        });
      }
    }
  }

  updateConfig(next: DipLoFiConfig): void {
    const lowPowerChanged = next.lowPower !== this.config.lowPower;
    const weatherChanged = next.weather !== this.activeWeather;
    this.config = { ...next };

    if (lowPowerChanged) {
      this.handleResize();
    }
    if (weatherChanged) {
      this.seedParticles(next.weather);
    }
  }

  private handleResize = (): void => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const dpr = this.config.lowPower ? 0.65 : Math.min(window.devicePixelRatio || 1, 1.5);

    this.worldCanvas.width = Math.max(1, Math.floor(w * dpr));
    this.worldCanvas.height = Math.max(1, Math.floor(h * dpr));

    const overlayDpr = this.config.lowPower ? 1 : Math.min(window.devicePixelRatio || 1, 1.5);
    this.overlayCanvas.width = Math.max(1, Math.floor(w * overlayDpr));
    this.overlayCanvas.height = Math.max(1, Math.floor(h * overlayDpr));
    if (this.overlayCtx) {
      this.overlayCtx.setTransform(overlayDpr, 0, 0, overlayDpr, 0, 0);
    }
  };

  private handlePointerMove = (e: PointerEvent): void => {
    this.targetPointerX = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
    this.targetPointerY = -((e.clientY / Math.max(1, window.innerHeight)) * 2 - 1);
  };

  private handleVisibility = (): void => {
    if (!document.hidden) {
      this.lastFrameMs = performance.now();
    }
  };

  private loop = (now: number): void => {
    this.rafId = requestAnimationFrame(this.loop);

    // Pause visual rendering completely when tab is hidden (zero battery drain while audio plays!)
    if (document.hidden) return;

    const minDelta = this.config.lowPower ? 50 : 16; // 20 FPS in Low-Power mode vs 60 FPS
    if (now - this.lastFrameMs < minDelta) return;
    const dt = Math.min(0.1, (now - this.lastFrameMs) / 1000 || 0.016);
    this.lastFrameMs = now;

    this.pointerX += (this.targetPointerX - this.pointerX) * 0.04;
    this.pointerY += (this.targetPointerY - this.pointerY) * 0.04;

    const elapsed = (now - this.startMs) / 1000;
    const metrics = this.getMetrics();

    if (this.gl && this.program) {
      this.renderWebGL(elapsed, metrics);
    } else {
      this.renderCanvas2DFallback(elapsed, metrics);
    }

    this.renderWeatherOverlay(dt, elapsed, metrics);
  };

  private renderWebGL(elapsed: number, metrics: AudioMetrics): void {
    const gl = this.gl!;
    gl.viewport(0, 0, this.worldCanvas.width, this.worldCanvas.height);
    gl.useProgram(this.program);

    gl.uniform2f(this.uniforms.u_resolution, this.worldCanvas.width, this.worldCanvas.height);
    gl.uniform1f(this.uniforms.u_time, elapsed);
    gl.uniform1i(this.uniforms.u_world, WORLD_INDEX[this.config.world]);
    gl.uniform1i(this.uniforms.u_timeOfDay, TOD_INDEX[this.config.timeOfDay]);
    gl.uniform1f(this.uniforms.u_bass, metrics.bass);
    gl.uniform1f(this.uniforms.u_energy, metrics.energy);
    gl.uniform1f(this.uniforms.u_highs, metrics.highs);
    gl.uniform2f(this.uniforms.u_pointer, this.pointerX, this.pointerY);
    gl.uniform1f(this.uniforms.u_rain, this.config.weather === 'rain' ? Math.max(0.5, this.config.rain) : this.config.rain);

    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }

  /** Clean lightweight Canvas2D gradient fallback if WebGL2 is unavailable */
  private renderCanvas2DFallback(_elapsed: number, metrics: AudioMetrics): void {
    const ctx = this.worldCanvas.getContext('2d');
    if (!ctx) return;
    const w = this.worldCanvas.width;
    const h = this.worldCanvas.height;
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    if (this.config.timeOfDay === 'golden') {
      grad.addColorStop(0, '#102436');
      grad.addColorStop(0.55, '#4b3b3d');
      grad.addColorStop(1, '#d17847');
    } else if (this.config.timeOfDay === 'dawn') {
      grad.addColorStop(0, '#162038');
      grad.addColorStop(0.6, '#47435c');
      grad.addColorStop(1, '#d89b82');
    } else if (this.config.timeOfDay === 'twilight') {
      grad.addColorStop(0, '#0a1426');
      grad.addColorStop(0.6, '#1c2f47');
      grad.addColorStop(1, '#995c50');
    } else {
      grad.addColorStop(0, '#060b14');
      grad.addColorStop(0.65, '#0e1929');
      grad.addColorStop(1, '#26384d');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle pulsing horizon orb
    const cx = w * 0.5;
    const cy = h * 0.45;
    const r = Math.min(w, h) * (0.14 + metrics.bass * 0.03);
    const orb = ctx.createRadialGradient(cx, cy, r * 0.1, cx, cy, r * 2.2);
    orb.addColorStop(0, 'rgba(242, 206, 138, 0.55)');
    orb.addColorStop(1, 'rgba(242, 206, 138, 0)');
    ctx.fillStyle = orb;
    ctx.fillRect(0, 0, w, h);
  }

  private renderWeatherOverlay(dt: number, elapsed: number, metrics: AudioMetrics): void {
    const ctx = this.overlayCtx;
    if (!ctx) return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    ctx.clearRect(0, 0, w, h);

    const weather = this.config.weather;
    if (weather === 'clear' || this.particles.length === 0) return;

    const rainIntensity = weather === 'rain' ? 0.55 + this.config.rain * 0.55 : 1;

    if (weather === 'rain') {
      ctx.lineCap = 'round';
      for (const p of this.particles) {
        p.x += p.vx * dt * rainIntensity;
        p.y += p.vy * dt * rainIntensity;
        if (p.y > 1.06) {
          p.y = -0.06;
          p.x = Math.random() * 1.15;
        }
        if (p.x < -0.05) p.x += 1.1;

        const px = p.x * w;
        const py = p.y * h;
        ctx.strokeStyle = `rgba(210, 226, 245, ${p.alpha * Math.min(1, rainIntensity)})`;
        ctx.lineWidth = p.size;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px + p.vx * 18, py + p.len);
        ctx.stroke();
      }
    } else if (weather === 'starlight') {
      for (const p of this.particles) {
        p.x += (p.vx + Math.sin(elapsed * 0.6 + p.phase) * 0.008) * dt;
        p.y += p.vy * dt;
        if (p.y < -0.04) {
          p.y = 1.04;
          p.x = Math.random();
        }
        if (p.x < -0.02) p.x = 1.02;
        if (p.x > 1.02) p.x = -0.02;

        const pulse = 0.55 + 0.45 * Math.sin(elapsed * 1.6 + p.phase) + metrics.highs * 0.35;
        const r = p.size * (1 + metrics.energy * 0.45);
        const px = p.x * w;
        const py = p.y * h;

        const g = ctx.createRadialGradient(px, py, 0, px, py, r * 3.5);
        g.addColorStop(0, `rgba(255, 232, 178, ${Math.min(0.95, p.alpha * pulse)})`);
        g.addColorStop(1, 'rgba(255, 232, 178, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(px, py, r * 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (weather === 'mist') {
      for (const p of this.particles) {
        p.x += p.vx * dt;
        if (p.x > 1.25) p.x = -0.25;
        const px = p.x * w;
        const py = p.y * h;
        const g = ctx.createRadialGradient(px, py, 0, px, py, p.len);
        g.addColorStop(0, `rgba(218, 228, 240, ${p.alpha})`);
        g.addColorStop(1, 'rgba(218, 228, 240, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(px, py, p.len, p.size, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  dispose(): void {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('pointermove', this.handlePointerMove);
    document.removeEventListener('visibilitychange', this.handleVisibility);
  }
}
