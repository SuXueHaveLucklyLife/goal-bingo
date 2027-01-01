import { BACKDROP, BOARD, VERTEX } from './liquid-shader';
import { LINES } from '../domain/lines';

/** 棋盤畫布比格子多出來的邊，留給陰影和光暈。要和 styles.css 的 .board canvas 一致。 */
const PAD = 12;
/** 沒有操作這麼久之後，流動慢慢停下來省電 */
const IDLE_MS = 20_000;

type RGB = [number, number, number];
export interface LiquidColors { light: boolean; bg: RGB; a: RGB; b: RGB; c: RGB; hot: RGB; base: RGB; line: RGB }
export interface CellLook { done: boolean; lined: boolean; soon: boolean; dim: boolean }

let colors: LiquidColors | null = null;
let ripples: { x: number; y: number; born: number; power: number }[] = [];
let lamp = { x: 90, y: 60 };
let finger: { x: number; y: number; at: number } | null = null;
let flow = 0;
let last = 0;
let frame = 0;
let lastTouch = 0;
let slow = 0;
let quality = 1;
/** 1 是平常的流動；打字或有彈出視窗時降到 0，停下來之後就不再重畫 */
let energy = 1;
let calm = false;
let calmAt = 0;
const surfaces = new Set<Surface>();
const still = matchMedia('(prefers-reduced-motion: reduce)');

class Surface {
  gl: WebGL2RenderingContext | null;
  program: WebGLProgram | null = null;
  where = new Map<string, WebGLUniformLocation | null>();
  constructor(readonly canvas: HTMLCanvasElement, readonly source: string, readonly density: number, readonly extra?: (s: Surface, dt: number) => void) {
    this.gl = canvas.getContext('webgl2', { alpha: true, antialias: false, powerPreference: 'low-power' });
    canvas.addEventListener('webglcontextlost', this.lost);
    canvas.addEventListener('webglcontextrestored', this.build);
    this.build();
  }
  /** 畫不出來時，CSS 會改用一般的半透明玻璃 */
  mark = (ok: boolean) => {
    if (ok) this.canvas.parentElement?.setAttribute('data-gl', '');
    else this.canvas.parentElement?.removeAttribute('data-gl');
  };
  lost = (e: Event) => { e.preventDefault(); this.program = null; this.mark(false); };
  build = () => {
    const gl = this.gl;
    if (!gl || gl.isContextLost()) return;
    const program = gl.createProgram()!;
    for (const [type, text] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, this.source]] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, text);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      console.error('玻璃效果無法啟動', gl.getAttachedShaders(program)!.map((s) => gl.getShaderInfoLog(s)).join('\n'));
      return;
    }
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const at = gl.getAttribLocation(program, 'a');
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
    this.where.clear();
    this.program = program;
    this.mark(true);
    wake();
  };
  at(name: string) {
    if (!this.where.has(name)) this.where.set(name, this.gl!.getUniformLocation(this.program!, name));
    return this.where.get(name)!;
  }
  draw(now: number, dt: number) {
    const { gl, canvas } = this;
    if (!gl || !this.program || !colors) return;
    const r = canvas.getBoundingClientRect();
    if (!r.width || r.bottom < 0 || r.top > innerHeight) return;
    const scale = Math.min(devicePixelRatio, 2) * this.density * quality;
    const w = Math.round(r.width * scale), h = Math.round(r.height * scale);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    gl.viewport(0, 0, w, h);
    gl.uniform2f(this.at('uView'), innerWidth, innerHeight);
    gl.uniform2f(this.at('uOrigin'), r.left, r.top);
    gl.uniform2f(this.at('uSize'), r.width, h / scale);
    gl.uniform1f(this.at('uScale'), scale);
    gl.uniform1f(this.at('uT'), flow);
    gl.uniform1f(this.at('uLight'), colors.light ? 1 : 0);
    for (const [name, key] of [['uBg', 'bg'], ['uA', 'a'], ['uB', 'b'], ['uC', 'c'], ['uHot', 'hot'], ['uBase', 'base'], ['uLine', 'line']] as const)
      gl.uniform3fv(this.at(name), colors[key].map((v) => v / 255));
    const rip = new Float32Array(32);
    ripples.forEach((p, i) => rip.set([p.x, p.y, (now - p.born) / 1000, p.power], i * 4));
    gl.uniform4fv(this.at('uRip'), rip);
    gl.uniform2f(this.at('uLamp'), lamp.x, lamp.y);
    this.extra?.(this, dt);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  stop() {
    surfaces.delete(this);
    this.canvas.removeEventListener('webglcontextlost', this.lost);
    this.canvas.removeEventListener('webglcontextrestored', this.build);
    this.gl?.getExtension('WEBGL_lose_context')?.loseContext(); // iPhone 同時能開的數量有限，離開就還回去
  }
}

const glide = (from: number, to: number, dt: number, speed: number) => (still.matches ? to : from + (to - from) * (1 - Math.exp(-dt * speed)));

function tick(now: number) {
  frame = 0;
  const gap = now - last;
  const busy = ripples.length > 0 || now - lastTouch < (calm ? 500 : 1200);
  // 沒有操作時每秒約 30 張就夠順，省電
  if (!busy && !still.matches && gap < 30) { frame = requestAnimationFrame(tick); return; }
  last = now;
  const dt = Math.min(gap / 1000, 0.05);
  ripples = ripples.filter((r) => now - r.born < 2400);
  const rest = Math.min(1, Math.max(0, (IDLE_MS - (now - lastTouch)) / 4000));
  energy = glide(energy, calm ? 0 : 1, dt, 3);
  if (!still.matches) flow += dt * rest * energy;
  if (finger && now - finger.at > 1500) finger = null;
  const aim = finger ?? { x: innerWidth * (0.42 + 0.36 * Math.sin(flow * 0.22)), y: innerHeight * (0.12 + 0.1 * Math.cos(flow * 0.17)) };
  lamp = { x: glide(lamp.x, aim.x, dt, 7), y: glide(lamp.y, aim.y, dt, 7) };
  // 手機跟不上就降低畫布解析度，文字不受影響
  if (busy && gap < 200) {
    slow = gap > 26 ? slow + 1 : Math.max(0, slow - 1);
    if (slow > 24 && quality > 0.5) { quality -= 0.25; slow = 0; }
  }
  surfaces.forEach((s) => s.draw(now, dt));
  if (!still.matches && !document.hidden && (busy || (calm ? now - calmAt < 1500 : rest > 0))) frame = requestAnimationFrame(tick);
}

const redraw = () => { frame ||= requestAnimationFrame(tick); };
function wake() {
  lastTouch = performance.now();
  redraw();
}

function ripple(x: number, y: number, power: number) {
  if (!still.matches && !calm) ripples = [...ripples.slice(-7), { x, y, born: performance.now(), power }];
  wake();
}

let trail = { x: 0, y: 0 };
function touch(x: number, y: number, down: boolean) {
  if (calm) return;
  finger = { x, y, at: performance.now() };
  if (down || Math.hypot(x - trail.x, y - trail.y) > 44) {
    trail = { x, y };
    ripple(x, y, down ? 1 : 0.34);
  } else wake();
}

/** 打字或需要專心看內容時，讓背景安靜下來。 */
export function setCalm(on: boolean) {
  if (on && !calm) calmAt = performance.now();
  calm = on;
  wake();
}

export const burst = ripple;

export function setLiquidColors(next: LiquidColors) {
  colors = next;
  wake();
}

/** 整個畫面的液體背景，並開始聽手指的動作。 */
export function startBackdrop(canvas: HTMLCanvasElement): () => void {
  const surface = new Surface(canvas, BACKDROP, 0.5);
  surfaces.add(surface);
  const on = new AbortController();
  const opt = { passive: true, signal: on.signal, capture: true };
  addEventListener('pointerdown', (e) => touch(e.clientX, e.clientY, true), opt);
  addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') touch(e.clientX, e.clientY, false); }, opt);
  // 捲動開始後瀏覽器不再送 pointermove，要聽 touchmove
  addEventListener('touchmove', (e) => { const t = e.touches[0]; if (t) touch(t.clientX, t.clientY, false); }, opt);
  addEventListener('scroll', wake, opt);
  addEventListener('resize', wake, opt);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(); }, { signal: on.signal });
  still.addEventListener('change', wake, { signal: on.signal });
  wake();
  return () => { on.abort(); surface.stop(); };
}

export interface BoardGlass {
  update: (cells: CellLook[], lines: number[]) => void;
  press: (cell: number | null) => void;
  stop: () => void;
}

/** 16 片玻璃和連線的光。格子的文字和按鈕仍是一般網頁元素，疊在上面。 */
export function startBoard(canvas: HTMLCanvasElement): BoardGlass {
  let goal: number[] | null = null;
  const now = new Float32Array(64);
  const press = new Float32Array(16);
  let pressed: number | null = null;
  let lineGoal: number[] = [];
  const line = new Float32Array(10);

  const surface = new Surface(canvas, BOARD, 1, (s, dt) => {
    const gl = s.gl!;
    const w = canvas.clientWidth - PAD * 2, h = canvas.clientHeight - PAD * 2;
    if (goal) for (let i = 0; i < 64; i++) now[i] = glide(now[i]!, goal[i]!, dt, 6);
    for (let i = 0; i < 16; i++) press[i] = glide(press[i]!, pressed === i ? 1 : 0, dt, 16);
    for (let i = 0; i < 10; i++) line[i] = lineGoal.includes(i) ? (still.matches ? 1 : Math.min(1, line[i]! + dt * 1.3)) : 0;
    const mid = (c: number) => [(c % 4 + 0.5) * w / 4, (Math.floor(c / 4) + 0.5) * h / 4];
    gl.uniform2f(s.at('uPad'), PAD, PAD);
    gl.uniform2f(s.at('uGrid'), w, h);
    gl.uniform4fv(s.at('uCell'), now);
    gl.uniform1fv(s.at('uPress'), press);
    gl.uniform1fv(s.at('uLineOn'), line);
    gl.uniform4fv(s.at('uSeg'), LINES.flatMap((l) => [...mid(l[0]!), ...mid(l[3]!)]));
  });
  surfaces.add(surface);

  return {
    update(cells, lines) {
      const next = cells.flatMap((c) => [c.done, c.lined, c.soon, c.dim].map(Number));
      if (!goal) { now.set(next); lines.forEach((l) => (line[l] = 1)); }
      const r = canvas.getBoundingClientRect();
      // 剛完成的格子，從自己身上盪出一圈波
      cells.forEach((c, i) => {
        if (goal && c.done && !goal[i * 4]) ripple(r.left + PAD + (i % 4 + 0.5) * (r.width - PAD * 2) / 4, r.top + PAD + (Math.floor(i / 4) + 0.5) * (r.height - PAD * 2) / 4, 1.5);
      });
      goal = next;
      lineGoal = lines;
      wake();
    },
    press(cell) { pressed = cell; wake(); },
    stop: () => surface.stop(),
  };
}
