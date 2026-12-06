import {
  ACESFilmicToneMapping,
  BoxGeometry,
  CylinderGeometry,
  DirectionalLight,
  Group,
  HemisphereLight,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PerspectiveCamera,
  PMREMGenerator,
  Scene,
  SRGBColorSpace,
  WebGLRenderer,
  type Texture,
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  MAX_DISCS,
  QUALITY_PRESETS,
  detectQuality,
  discAngle,
  downgradeByFrameTime,
  visibleTeeth,
} from './quality';
import type { LockSceneInput, Quality, SceneHandle, SceneOptions } from './types';

/**
 * Сцена A «Пространство вариантов» (ФТ-16.1) — вал кодового замка из дизайна «Пульт».
 * L дисков = длина, A зубцов на диске = размер алфавита (log-шкала: +1 бит = ×2 вариантов),
 * оранжевая планка-индикатор — энтропия в битах. Единственный WebGL-контекст продукта (ФТ-16.4).
 * Получает только числа (ФТ-16.3). Процедурная геометрия: ни ассетов, ни WASM (ФТ-16.10, CSP).
 */
const PALETTE = {
  light: { a: 0xdad5c8, b: 0xbfb9aa, tick: 0x2b2924, accent: 0xff5a1f },
  dark: { a: 0x8a867e, b: 0x6c6860, tick: 0x1a1917, accent: 0xff6a2b },
} as const;

const RAD = 1.9;
const TH = 0.2;
const GAP = 0.07;
const SPIN_MS = 300; // ФТ-16.1: сцена отражает новые числа ≤ 300 мс

export function mountLockScene(
  host: HTMLElement,
  initial: LockSceneInput,
  opts: SceneOptions,
): SceneHandle<LockSceneInput> {
  let quality: Quality = opts.quality;
  let preset = QUALITY_PRESETS[quality];
  let animate = opts.animate;
  let input = initial;

  const renderer = new WebGLRenderer({
    antialias: preset.antialias,
    alpha: true,
    powerPreference: 'low-power',
    preserveDrawingBuffer: false,
  });
  const canvas = renderer.domElement;
  canvas.setAttribute('aria-hidden', 'true');
  canvas.setAttribute('data-scene-canvas', 'lock');
  canvas.style.display = 'block';
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  // Программный рендер (SwiftShader/llvmpipe) → «низкое» при автоопределении (до тяжёлой PMREM).
  let downgraded = false;
  if (opts.autoQuality && quality !== 'low') {
    const gl = renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const gpu = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
    if (detectQuality({ gpu }) === 'low') {
      quality = 'low';
      preset = QUALITY_PRESETS.low;
      downgraded = true;
    }
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, preset.dprMax));
  host.appendChild(canvas);

  const scene = new Scene();
  const camera = new PerspectiveCamera(30, 2, 0.1, 100);
  camera.position.set(1, 2.2, 15);
  camera.lookAt(0, -0.3, 0);

  let envTex: Texture | null = null;
  const applyEnvironment = () => {
    if (envTex) {
      envTex.dispose();
      envTex = null;
    }
    scene.environment = null;
    if (!preset.environment) return;
    const pmrem = new PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    envTex = pmrem.fromScene(room, 0.04).texture;
    room.traverse((o) => {
      const m = o as Mesh;
      m.geometry?.dispose();
      const mat = m.material;
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
      else mat?.dispose();
    });
    pmrem.dispose();
    scene.environment = envTex;
  };
  applyEnvironment();

  scene.add(new HemisphereLight(0xffffff, 0x444444, 0.9));
  const sun = new DirectionalLight(0xffffff, 1.4);
  sun.position.set(3, 6, 8);
  scene.add(sun);

  const shaft = new Group();
  shaft.rotation.set(0.32, 0.42, 0.1);
  shaft.position.y = -0.3;
  scene.add(shaft);

  const pal = () => PALETTE[input.theme];
  const matA = new MeshStandardMaterial({ metalness: 0.85, roughness: 0.32 });
  const matB = new MeshStandardMaterial({ metalness: 0.85, roughness: 0.32 });
  const tickMat = new MeshStandardMaterial({ metalness: 0.3, roughness: 0.6 });
  const barMat = new MeshStandardMaterial({
    metalness: 0.2,
    roughness: 0.4,
    emissiveIntensity: 0.6,
  });
  const glowMat = new MeshBasicMaterial({ transparent: true, depthWrite: false });
  const applyColors = () => {
    const p = pal();
    matA.color.setHex(p.a);
    matB.color.setHex(p.b);
    tickMat.color.setHex(p.tick);
    barMat.color.setHex(p.accent);
    barMat.emissive.setHex(p.accent);
    glowMat.color.setHex(p.accent);
  };
  applyColors();
  /** Без карты окружения металл выглядит чёрным — на «низком» берём матовый вариант. */
  const applyFinish = () => {
    for (const m of [matA, matB]) {
      m.metalness = preset.environment ? 0.85 : 0.35;
      m.roughness = preset.environment ? 0.32 : 0.5;
      m.needsUpdate = true;
    }
  };
  applyFinish();

  const tickGeo = new BoxGeometry(0.03, 0.09, 0.12);
  let discGeo = new CylinderGeometry(RAD, RAD, TH, preset.radialSegments);
  discGeo.rotateZ(Math.PI / 2);

  type Disc = { pivot: Group; from: number; to: number };
  let discs: Disc[] = [];
  let ticks: InstancedMesh[] = [];
  let bar: Mesh | null = null;
  let glow: Mesh | null = null;
  let barGeo: BoxGeometry | null = null;
  let glowGeo: BoxGeometry | null = null;
  let built = { discs: -1, teeth: -1, segs: -1 };

  const clearShaft = () => {
    for (const t of ticks) t.dispose();
    ticks = [];
    discs = [];
    barGeo?.dispose();
    glowGeo?.dispose();
    bar = glow = null;
    barGeo = glowGeo = null;
    shaft.clear();
  };

  const build = () => {
    const L = Math.max(1, Math.min(MAX_DISCS, Math.round(input.discs) || 1));
    const A = visibleTeeth(input.teeth, quality);
    if (built.discs === L && built.teeth === A && built.segs === preset.radialSegments) return;
    clearShaft();
    if (built.segs !== preset.radialSegments) {
      discGeo.dispose();
      discGeo = new CylinderGeometry(RAD, RAD, TH, preset.radialSegments);
      discGeo.rotateZ(Math.PI / 2);
    }
    built = { discs: L, teeth: A, segs: preset.radialSegments };
    const total = L * (TH + GAP);
    const dummy = new Object3D();
    const m = new Matrix4();
    for (let i = 0; i < L; i++) {
      const pivot = new Group();
      pivot.position.x = -total / 2 + i * (TH + GAP) + TH / 2;
      pivot.add(new Mesh(discGeo, i % 2 ? matB : matA));
      const inst = new InstancedMesh(tickGeo, tickMat, A);
      for (let k = 0; k < A; k++) {
        const ang = (k / A) * Math.PI * 2;
        const major = k % 10 === 0 ? 1.7 : 1;
        dummy.position.set(0, Math.cos(ang) * (RAD + 0.02), Math.sin(ang) * (RAD + 0.02));
        dummy.rotation.set(ang, 0, 0);
        dummy.scale.set(1, major, 1);
        dummy.updateMatrix();
        m.copy(dummy.matrix);
        inst.setMatrixAt(k, m);
      }
      inst.instanceMatrix.needsUpdate = true;
      pivot.add(inst);
      const a = discAngle(input.spin, i);
      pivot.rotation.x = a;
      ticks.push(inst);
      discs.push({ pivot, from: a, to: a });
      shaft.add(pivot);
    }
    barGeo = new BoxGeometry(total + 0.5, 0.06, 0.2);
    bar = new Mesh(barGeo, barMat);
    bar.position.set(0, RAD + 0.2, 0);
    glowGeo = new BoxGeometry(total + 0.7, 0.22, 0.34);
    glow = new Mesh(glowGeo, glowMat);
    glow.position.copy(bar.position);
    shaft.add(bar, glow);
    const fit = Math.min(1, 9 / (total + 0.7));
    shaft.scale.setScalar(fit);
  };

  /** Свечение планки ∝ битам (log-шкала уже в битах): 0 бит → 0.08, ≥128 бит → 0.38. */
  const applyBits = () => {
    const b = Number.isFinite(input.bits) ? Math.max(0, input.bits) : 0;
    glowMat.opacity = 0.08 + 0.3 * Math.min(1, b / 128);
    barMat.emissiveIntensity = 0.3 + 0.7 * Math.min(1, b / 128);
  };

  build();
  applyBits();

  // ---- цикл рендера: по требованию, с ограничением FPS и паузой (ФТ-16.9) ----
  let raf = 0;
  let lastFrame = 0;
  let spinStart = -1;
  let dirty = true;
  let visible = !document.hidden;
  let onScreen = true;
  let disposed = false;
  let lost = false;
  const frameTimes: number[] = [];
  let measured = false;

  const resize = () => {
    const w = host.clientWidth || 1;
    const h = host.clientHeight || 1;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    dirty = true;
    schedule();
  };

  const ease = (t: number) => 1 - (1 - t) ** 3;

  const frame = (now: number) => {
    raf = 0;
    if (disposed || lost || !visible || !onScreen) return;
    if (now - lastFrame < 1000 / preset.fps - 1) {
      schedule();
      return;
    }
    if (lastFrame && spinStart >= 0 && !measured) {
      frameTimes.push(now - lastFrame);
      if (frameTimes.length >= 24) {
        measured = true;
        const avg = frameTimes.reduce((s, x) => s + x, 0) / frameTimes.length;
        const next = downgradeByFrameTime(quality, avg);
        if (next !== quality) setQuality(next);
      }
    }
    lastFrame = now;
    let busy = false;
    if (spinStart >= 0) {
      const t = Math.min(1, (now - spinStart) / SPIN_MS);
      discs.forEach((d, i) => {
        const local = Math.min(1, Math.max(0, t * 1.4 - (i / Math.max(1, discs.length)) * 0.4));
        d.pivot.rotation.x = d.from + (d.to - d.from) * ease(local);
      });
      if (t >= 1) spinStart = -1;
      else busy = true;
    }
    renderer.render(scene, camera);
    dirty = false;
    host.dataset.frames = String(Number(host.dataset.frames || 0) + 1);
    if (busy || dirty) schedule();
  };

  function schedule() {
    if (!raf && !disposed && !lost && visible && onScreen) raf = requestAnimationFrame(frame);
  }

  const setQuality = (q: Quality) => {
    quality = q;
    preset = QUALITY_PRESETS[q];
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, preset.dprMax));
    applyEnvironment();
    applyFinish();
    build();
    resize();
    opts.onQuality?.(q);
  };

  if (downgraded) opts.onQuality?.('low');

  const ro = new ResizeObserver(resize);
  ro.observe(host);
  const io =
    typeof IntersectionObserver === 'undefined'
      ? null
      : new IntersectionObserver((entries) => {
          onScreen = entries.some((e) => e.isIntersecting);
          if (onScreen && dirty) schedule();
        });
  io?.observe(host);
  const onVisibility = () => {
    visible = !document.hidden;
    if (visible) {
      dirty = true;
      schedule();
    }
  };
  document.addEventListener('visibilitychange', onVisibility);
  const onLost = (e: Event) => {
    e.preventDefault();
    lost = true;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    opts.onFallback('context-lost');
  };
  canvas.addEventListener('webglcontextlost', onLost);
  resize();

  return {
    update(next) {
      const prev = input;
      input = next;
      if (prev.theme !== next.theme) applyColors();
      build();
      applyBits();
      if (prev.spin !== next.spin) {
        discs.forEach((d, i) => {
          d.from = d.pivot.rotation.x;
          d.to = discAngle(next.spin, i) + Math.PI * 2 * (1 + (i % 2));
        });
        if (animate) spinStart = performance.now();
        else discs.forEach((d) => (d.pivot.rotation.x = d.to));
      }
      dirty = true;
      schedule();
    },
    setAnimate(a) {
      animate = a;
      if (!a && spinStart >= 0) {
        spinStart = -1;
        discs.forEach((d) => (d.pivot.rotation.x = d.to));
        dirty = true;
        schedule();
      }
    },
    dispose() {
      disposed = true;
      if (raf) cancelAnimationFrame(raf);
      ro.disconnect();
      io?.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      canvas.removeEventListener('webglcontextlost', onLost);
      clearShaft();
      discGeo.dispose();
      tickGeo.dispose();
      [matA, matB, tickMat, barMat, glowMat].forEach((m) => m.dispose());
      envTex?.dispose();
      renderer.dispose();
      if (!lost) renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
