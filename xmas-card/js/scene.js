import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { normalizeTheme } from './theme.js?v=20261208-31';

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const rand = (a = 0, b = 1) => a + Math.random() * (b - a);
const smoothstep = (a, b, v) => {
  const t = clamp((v - a) / (b - a || 1e-6), 0, 1);
  return t * t * (3 - 2 * t);
};
const easeInOutCubic = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

function makeRadialTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.25, 'rgba(255,255,255,.64)');
  g.addColorStop(0.55, 'rgba(255,255,255,.16)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makePointTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.28, 'rgba(255,255,255,.82)');
  g.addColorStop(0.62, 'rgba(255,255,255,.16)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  ctx.globalCompositeOperation = 'lighter';
  const h = ctx.createLinearGradient(0, 32, 64, 32);
  h.addColorStop(0, 'rgba(255,255,255,0)');
  h.addColorStop(.5, 'rgba(255,255,255,.8)');
  h.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = h;
  ctx.fillRect(0, 31, 64, 2);
  const v = ctx.createLinearGradient(32, 0, 32, 64);
  v.addColorStop(0, 'rgba(255,255,255,0)');
  v.addColorStop(.5, 'rgba(255,255,255,.66)');
  v.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = v;
  ctx.fillRect(31, 0, 2, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeMeteorTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 256, 64);
  const g = ctx.createLinearGradient(0, 32, 256, 32);
  g.addColorStop(0, 'rgba(255,255,255,0)');
  g.addColorStop(.35, 'rgba(255,255,255,.05)');
  g.addColorStop(.78, 'rgba(255,255,255,.38)');
  g.addColorStop(1, 'rgba(255,255,255,1)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(0, 32);
  ctx.lineTo(256, 24);
  ctx.lineTo(256, 40);
  ctx.closePath();
  ctx.fill();
  const glow = ctx.createRadialGradient(236, 32, 0, 236, 32, 30);
  glow.addColorStop(0, 'rgba(255,255,255,.95)');
  glow.addColorStop(.4, 'rgba(255,244,218,.4)');
  glow.addColorStop(1, 'rgba(255,244,218,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(180, 0, 76, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeFlareTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d');
  ctx.translate(128, 128);
  ctx.globalCompositeOperation = 'lighter';
  const ray = (x0, y0, x1, y1, w) => {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(.45, 'rgba(255,255,255,.11)');
    g.addColorStop(.82, 'rgba(255,255,255,.8)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.strokeStyle = g;
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  };
  ray(-124, 0, 124, 0, 2.2);
  ray(0, -124, 0, 124, 2.2);
  ray(-70, -70, 70, 70, 1.0);
  ray(70, -70, -70, 70, 1.0);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 74);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(.2, 'rgba(255,250,230,.85)');
  g.addColorStop(.6, 'rgba(255,220,150,.12)');
  g.addColorStop(1, 'rgba(255,200,100,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, 74, 0, TAU);
  ctx.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeStarTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 256, 256);
  ctx.translate(128, 128);
  ctx.shadowColor = 'rgba(255,240,190,.95)';
  ctx.shadowBlur = 32;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + i * Math.PI / 5;
    const r = i % 2 === 0 ? 92 : 38;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 120);
  g.addColorStop(0, 'rgba(255,255,245,1)');
  g.addColorStop(.42, 'rgba(255,231,160,.96)');
  g.addColorStop(1, 'rgba(255,196,80,0)');
  ctx.fillStyle = g;
  ctx.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

class BurstField {
  constructor(scene) {
    this.count = 220;
    this.positions = new Float32Array(this.count * 3);
    this.colors = new Float32Array(this.count * 3);
    this.sizes = new Float32Array(this.count);
    this.alphas = new Float32Array(this.count);
    this.life = new Float32Array(this.count);
    this.vel = new Float32Array(this.count * 3);
    this.cursor = 0;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(this.colors, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(this.sizes, 1));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(this.alphas, 1));
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uPixelRatio: { value: Math.min(devicePixelRatio, 1.5) } },
      vertexShader: `
        attribute vec3 aColor;
        attribute float aSize;
        attribute float aAlpha;
        varying vec3 vColor;
        varying float vAlpha;
        uniform float uPixelRatio;
        void main() {
          vColor = aColor;
          vAlpha = aAlpha;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * uPixelRatio * (55.0 / max(1.0, -mv.z));
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vec2 uv = gl_PointCoord - .5;
          float d = length(uv);
          float core = smoothstep(.32, .0, d);
          float a = core * vAlpha;
          if (a < .01) discard;
          gl_FragColor = vec4(vColor, a);
        }
      `
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    scene.add(this.points);
  }
  spawn(pos, color, amount = 42) {
    for (let n = 0; n < amount; n++) {
      const i = this.cursor;
      this.cursor = (this.cursor + 1) % this.count;
      this.positions[i * 3] = pos.x + rand(-.12, .12);
      this.positions[i * 3 + 1] = pos.y + rand(-.12, .12);
      this.positions[i * 3 + 2] = pos.z + rand(-.12, .12);
      const a = rand(0, TAU), r = rand(.4, 2.4), up = rand(.2, 2.2);
      this.vel[i * 3] = Math.cos(a) * r;
      this.vel[i * 3 + 1] = up;
      this.vel[i * 3 + 2] = Math.sin(a) * r;
      this.colors[i * 3] = color.r;
      this.colors[i * 3 + 1] = color.g;
      this.colors[i * 3 + 2] = color.b;
      this.sizes[i] = rand(.8, 2.6);
      this.alphas[i] = 1;
      this.life[i] = rand(.55, 1.15);
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.aColor.needsUpdate = true;
    this.points.geometry.attributes.aSize.needsUpdate = true;
    this.points.geometry.attributes.aAlpha.needsUpdate = true;
  }
  update(dt) {
    let any = false;
    for (let i = 0; i < this.count; i++) {
      if (this.life[i] <= 0) continue;
      any = true;
      this.life[i] -= dt;
      if (this.life[i] <= 0) { this.alphas[i] = 0; continue; }
      this.vel[i * 3 + 1] -= dt * 2.4;
      this.vel[i * 3] *= 0.985;
      this.vel[i * 3 + 2] *= 0.985;
      this.positions[i * 3] += this.vel[i * 3] * dt;
      this.positions[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.positions[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      this.alphas[i] = clamp(this.life[i] * 1.8, 0, 1);
    }
    if (any) {
      this.points.geometry.attributes.position.needsUpdate = true;
      this.points.geometry.attributes.aAlpha.needsUpdate = true;
    }
  }
  dispose() {
    this.points.geometry.dispose();
    this.points.material.dispose();
  }
}

class MeteorField {
  constructor(scene, theme, glowTex, meteorTex) {
    this.scene = scene;
    this.theme = theme;
    this.glowTex = glowTex;
    this.meteorTex = meteorTex;
    this.items = [];
    this.timer = 0.8;
    for (let i = 0; i < 8; i++) {
      const geo = new THREE.BufferGeometry();
      const pos = new Float32Array(6);
      const attr = new THREE.BufferAttribute(pos, 3);
      attr.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('position', attr);
      const mat = new THREE.LineBasicMaterial({
        color: 0xffc95e, transparent: true, opacity: 0,
        blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false
      });
      const line = new THREE.Line(geo, mat);
      line.frustumCulled = false;
      line.visible = false;
      this.scene.add(line);
      const headMat = new THREE.SpriteMaterial({
        map: glowTex, color: 0xffc95e, transparent: true, opacity: 0,
        blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false
      });
      const head = new THREE.Sprite(headMat);
      head.scale.set(0.38, 0.38, 1);
      head.visible = false;
      this.scene.add(head);
      const streakMat = new THREE.SpriteMaterial({
        map: meteorTex, color: 0xffc95e, transparent: true, opacity: 0,
        blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false
      });
      const streak = new THREE.Sprite(streakMat);
      streak.scale.set(2.4, 0.42, 1);
      streak.visible = false;
      this.scene.add(streak);
      this.items.push({
        line, head, streak, mat, headMat, streakMat,
        headPos: new THREE.Vector3(),
        dir: new THREE.Vector3(),
        speed: 5, length: 2.5, life: 2, age: 0, active: false
      });
    }
    this.spawn();
    this.spawn();
  }

  spawn() {
    const item = this.items.find(it => !it.active);
    if (!item) return;
    const side = Math.random() < .5 ? -1 : 1;
    const fromTop = Math.random() < .28;
    const x = fromTop ? rand(-5.5, 5.5) : side * rand(5.8, 10.5);
    const y = fromTop ? rand(7.4, 9.6) : rand(3.2, 8.2);
    const z = rand(-9.5, -3.5);
    const vx = Math.abs(x) > 4 ? Math.sign(x) * rand(1.1, 2.6) : rand(-1.4, 1.4);
    const vy = -rand(1.7, 3.4);
    item.dir.set(vx, vy, 0).normalize();
    item.headPos.set(x, y, z);
    item.speed = rand(4.2, 6.4);
    item.length = rand(1.5, 3.1);
    item.life = rand(1.6, 2.7);
    item.age = 0;
    item.active = true;
    item.line.visible = true;
    item.head.visible = true;
    item.streak.visible = true;
    const roll = Math.random();
    const color = new THREE.Color(roll < .55 ? this.theme.gold : roll < .84 ? 0xfff4da : this.theme.accent);
    item.mat.color.copy(color);
    item.headMat.color.copy(color);
    item.streakMat.color.copy(color);
    item.mat.opacity = 0;
    item.headMat.opacity = 0;
    item.streakMat.opacity = 0;
  }

  update(dt, t) {
    this.timer -= dt;
    if (this.timer <= 0) {
      this.spawn();
      if (Math.random() < .22) this.spawn();
      this.timer = rand(2.2, 4.2);
    }
    for (const item of this.items) {
      if (!item.active) continue;
      item.age += dt;
      if (item.age >= item.life) {
        item.active = false;
        item.line.visible = false;
        item.head.visible = false;
        item.streak.visible = false;
        item.mat.opacity = 0;
        item.headMat.opacity = 0;
        item.streakMat.opacity = 0;
        continue;
      }
      item.headPos.addScaledVector(item.dir, item.speed * dt);
      const hx = item.headPos.x, hy = item.headPos.y, hz = item.headPos.z;
      const tx = hx - item.dir.x * item.length;
      const ty = hy - item.dir.y * item.length;
      const tz = hz - item.dir.z * item.length;
      const attr = item.line.geometry.attributes.position;
      attr.array[0] = hx; attr.array[1] = hy; attr.array[2] = hz;
      attr.array[3] = tx; attr.array[4] = ty; attr.array[5] = tz;
      attr.needsUpdate = true;
      item.head.position.set(hx, hy, hz);
      item.streak.position.set(hx - item.dir.x * item.length * 0.5, hy - item.dir.y * item.length * 0.5, hz - item.dir.z * item.length * 0.5);
      item.streak.scale.set(item.length * 1.3, 0.34, 1);
      item.streakMat.rotation = Math.atan2(item.dir.y, item.dir.x);
      const fadeIn = smoothstep(0, .16, item.age);
      const fadeOut = 1 - smoothstep(item.life - .42, item.life, item.age);
      const a = Math.min(fadeIn, fadeOut);
      item.mat.opacity = a * .3;
      item.headMat.opacity = a * .34;
      item.streakMat.opacity = a * .38;
      item.head.scale.setScalar(0.28 + a * 0.1);
    }
  }

  setTheme(theme) {
    this.theme = theme;
  }

  dispose() {
    for (const item of this.items) {
      this.scene.remove(item.line);
      this.scene.remove(item.head);
      this.scene.remove(item.streak);
      item.line.geometry.dispose();
      item.mat.dispose();
      item.headMat.dispose();
      item.streakMat.dispose();
    }
  }
}

class SnowField {
  constructor(scene, pointTex, theme) {
    this.scene = scene;
    this.theme = theme;
    this.count = 120;
    this.positions = new Float32Array(this.count * 3);
    this.colors = new Float32Array(this.count * 3);
    this.speeds = new Float32Array(this.count);
    this.phases = new Float32Array(this.count);
    this.roles = new Uint8Array(this.count);
    for (let i = 0; i < this.count; i++) {
      this.positions[i * 3] = rand(-7, 7);
      this.positions[i * 3 + 1] = rand(-4.8, 8);
      this.positions[i * 3 + 2] = rand(-6, 3);
      this.speeds[i] = rand(.12, .38);
      this.phases[i] = rand(0, TAU);
      this.roles[i] = Math.random() < .68 ? 0 : Math.random() < .6 ? 1 : 2;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.colorAttr = new THREE.BufferAttribute(this.colors, 3);
    geo.setAttribute('color', this.colorAttr);
    this.material = new THREE.PointsMaterial({
      map: pointTex, size: .11, transparent: true, opacity: .48,
      vertexColors: true, depthWrite: false, depthTest: false,
      blending: THREE.AdditiveBlending, sizeAttenuation: true
    });
    this.points = new THREE.Points(geo, this.material);
    this.points.frustumCulled = false;
    this.scene.add(this.points);
    this.setTheme(theme);
  }

  setTheme(theme) {
    this.theme = theme;
    const gold = new THREE.Color(theme.gold);
    const accent = new THREE.Color(theme.accent);
    const white = new THREE.Color(0xfff4e0);
    for (let i = 0; i < this.count; i++) {
      const c = this.roles[i] === 0 ? white : this.roles[i] === 1 ? gold : accent;
      this.colors[i * 3] = c.r;
      this.colors[i * 3 + 1] = c.g;
      this.colors[i * 3 + 2] = c.b;
    }
    if (this.colorAttr) this.colorAttr.needsUpdate = true;
  }

  update(dt, t) {
    for (let i = 0; i < this.count; i++) {
      this.positions[i * 3 + 1] -= this.speeds[i] * dt;
      this.positions[i * 3] += Math.sin(t * .45 + this.phases[i]) * .012;
      if (this.positions[i * 3 + 1] < -4.8) {
        this.positions[i * 3 + 1] = 8;
        this.positions[i * 3] = rand(-7, 7);
        this.positions[i * 3 + 2] = rand(-6, 3);
      }
    }
    this.points.geometry.attributes.position.needsUpdate = true;
  }

  dispose() {
    this.scene.remove(this.points);
    this.points.geometry.dispose();
    this.material.dispose();
  }
}

export class TreeScene {
  constructor(container, options = {}) {
    this.container = container;
    this.mode = options.mode || 'preview';
    this.isPreview = this.mode === 'preview';
    this.theme = normalizeTheme(options.theme);
    this.onGiftOpen = options.onGiftOpen || null;
    this.onOpened = options.onOpened || null;
    this.isMobile = window.matchMedia('(max-width: 760px)').matches;
    this.count = options.count || (this.isMobile ? 3800 : 5000);
    this.phase = this.isPreview ? 'tree' : 'card';
    this.openStart = 0;
    this.opened = false;
    this.giftReveal = this.isPreview ? 1 : 0;
    this.giftTargetReveal = this.isPreview ? 1 : 0;
    this.giftData = [];
    this.giftGroups = [];
    this.giftMeshes = [];
    this.hovered = -1;
    this.disposed = false;
    this.fpsFrames = 0;
    this.fpsTime = 0;
    this.paused = false;
    this.width = Math.max(1, container.clientWidth);
    this.height = Math.max(1, container.clientHeight);

    this.clock = new THREE.Clock();
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x000000);
    this.camera = new THREE.PerspectiveCamera(41, this.width / this.height, 0.1, 120);
    this.camera.position.set(0, 0.72, 16);
    this.camera.lookAt(0, 0.34, 0);

    this.dprCap = this.isMobile ? 1.2 : 1.35;
    this.renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, this.dprCap));
    this.renderer.setSize(this.width, this.height);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.domElement.className = 'tree-canvas';
    this.container.appendChild(this.renderer.domElement);

    this.treeGroup = new THREE.Group();
    this.treeGroup.position.y = 0.1;
    this.scene.add(this.treeGroup);

    this.glowTex = makeRadialTexture();
    this.pointTex = makePointTexture();
    this.meteorTex = makeMeteorTexture();
    this.flareTex = makeFlareTexture();
    this.starTex = makeStarTexture();
    this._buildHalos();
    this._buildParticleData();
    this._buildParticles();
    this._buildAura();
    this._buildGlobeRim();
    this._buildGifts();
    this._buildComposer();
    this.burst = new BurstField(this.scene);
    this.meteors = new MeteorField(this.scene, this.theme, this.glowTex, this.meteorTex);
    this.snow = new SnowField(this.scene, this.pointTex, this.theme);
    this._bindPointer();
    this._sized = false;
    this._resize = this._resize.bind(this);
    this._ro = new ResizeObserver(this._resize);
    this._ro.observe(this.container);
    this._resize();
    this._animate = this._animate.bind(this);
    this._raf = requestAnimationFrame(this._animate);
  }

  _buildHalos() {
    const addSprite = (tex, color, opacity, scale, x, y, z, rot = 0) => {
      const mat = new THREE.SpriteMaterial({
        map: tex, color, transparent: true, opacity,
        blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false
      });
      const s = new THREE.Sprite(mat);
      s.position.set(x, y, z);
      s.scale.set(scale, scale, 1);
      s.material.rotation = rot;
      this.scene.add(s);
      return s;
    };
    const t = this.theme;
    this.backHalo = addSprite(this.glowTex, new THREE.Color(t.tree).multiplyScalar(0.65), 0.12, 13.0, 0, 0.5, -5);
    this.baseGlow = addSprite(this.glowTex, new THREE.Color(t.gold), 0.08, 8.4, 0, -3.8, -3, 0.2);
    this.starGlow = addSprite(this.starTex, new THREE.Color(t.gold), 0.0, 2.45, 0, 5.05, 0.1);
    this.starFlare = addSprite(this.flareTex, new THREE.Color(t.gold), 0.0, 3.1, 0, 5.05, 0.04);
    this.starCore = addSprite(this.starTex, new THREE.Color(0xfff4d6), 0.0, 0.9, 0, 5.05, 0.2);
  }

  _buildParticleData() {
    const N = this.count;
    const treeHomes = new Float32Array(N * 3);
    const cardHomes = new Float32Array(N * 3);
    const roles = new Uint8Array(N);
    const tones = new Float32Array(N * 2);
    const sizes = new Float32Array(N);
    const alphas = new Float32Array(N);
    const phases = new Float32Array(N);
    const twinkles = new Float32Array(N);
    const seeds = new Float32Array(N);
    const cardBorder = new Uint8Array(N);

    const whiteCount = Math.round(N * 0.09);
    const goldCount = Math.round(N * 0.08);
    const redCount = Math.round(N * 0.07);
    const starCount = Math.round(N * 0.04);
    const greenCount = N - whiteCount - goldCount - redCount - starCount;

    const tiers = [
      { y0: -3.85, y1: -1.3, r0: 3.55, r1: 2.35, w: 0.34, pivot: 0.18 },
      { y0: -1.58, y1: 0.95, r0: 2.95, r1: 1.68, w: 0.27, pivot: 0.72 },
      { y0: 0.66, y1: 2.82, r0: 2.18, r1: 1.02, w: 0.22, pivot: 1.3 },
      { y0: 2.45, y1: 4.58, r0: 1.48, r1: 0.03, w: 0.17, pivot: 1.9 }
    ];
    const radiusAt = y => {
      let best = 0;
      for (const t of tiers) {
        if (y < t.y0 || y > t.y1) continue;
        const k = (y - t.y0) / (t.y1 - t.y0);
        best = Math.max(best, lerp(t.r0, t.r1, k));
      }
      return best;
    };
    const pickTier = () => {
      const roll = Math.random();
      let acc = 0;
      for (const t of tiers) { acc += t.w; if (roll <= acc) return t; }
      return tiers[tiers.length - 1];
    };

    let idx = 0;
    const put = (arr, i, x, y, z) => { arr[i * 3] = x; arr[i * 3 + 1] = y; arr[i * 3 + 2] = z; };
    const baseMeta = (i, role, size, alpha) => {
      roles[i] = role;
      sizes[i] = size;
      alphas[i] = alpha;
      tones[i * 2] = Math.random();
      tones[i * 2 + 1] = Math.random();
      phases[i] = Math.random() * TAU;
      twinkles[i] = rand(0.7, 2.4);
      seeds[i] = Math.random();
    };

    for (let i = 0; i < greenCount; i++) {
      const tier = pickTier();
      const isRing = Math.random() < 0.16;
      const y = isRing ? rand(tier.y0, tier.y0 + 0.055) : rand(tier.y0, tier.y1);
      const k = (y - tier.y0) / (tier.y1 - tier.y0);
      let r = lerp(tier.r0, tier.r1, k);
      const surface = isRing ? 0.985 : (Math.random() < 0.86 ? rand(0.93, 1.0) : rand(0.78, 0.93));
      r *= surface;
      const a = rand(0, TAU) + tier.pivot;
      const droop = isRing ? rand(-0.045, 0.01) : 0;
      put(treeHomes, idx, Math.cos(a) * r, y + droop, Math.sin(a) * r);
      baseMeta(idx, 0, isRing ? rand(1.0, 1.8) : rand(0.55, 1.35), isRing ? rand(0.72, 1.0) : rand(0.34, 0.78));
      idx++;
    }

    for (let i = 0; i < whiteCount; i++) {
      let x, y, z;
      if (Math.random() < 0.68) {
        y = rand(-3.25, 4.32);
        const a = y * 2.12 + rand(-0.12, 0.12);
        const r = Math.max(0.04, radiusAt(y) * rand(0.82, 1.02));
        x = Math.cos(a) * r; z = Math.sin(a) * r;
      } else {
        y = rand(-2.8, 4.2);
        const a = rand(0, TAU), r = Math.max(0.05, radiusAt(y) * rand(0.45, 1.02));
        x = Math.cos(a) * r; z = Math.sin(a) * r;
      }
      put(treeHomes, idx, x, y, z);
      baseMeta(idx, 1, rand(0.55, 1.55), rand(0.55, 0.98));
      idx++;
    }

    for (let i = 0; i < goldCount; i++) {
      const y = rand(-3.45, 4.5);
      const a = y * -1.8 + rand(-0.2, 0.2);
      const r = Math.max(0.04, radiusAt(y) * rand(0.78, 1.03));
      put(treeHomes, idx, Math.cos(a) * r, y, Math.sin(a) * r);
      baseMeta(idx, 2, rand(0.65, 1.65), rand(0.5, 0.92));
      idx++;
    }

    let redLeft = redCount;
    while (redLeft > 0) {
      const tier = pickTier();
      const y = rand(tier.y0 + 0.15, tier.y1 - 0.1);
      const a = rand(0, TAU);
      const r = Math.max(0.16, radiusAt(y) * rand(0.88, 1.0));
      const cx = Math.cos(a) * r, cz = Math.sin(a) * r;
      const cluster = Math.min(redLeft, 4 + Math.floor(Math.random() * 4));
      for (let j = 0; j < cluster; j++) {
        put(treeHomes, idx, cx + rand(-0.07, 0.07), y + rand(-0.07, 0.07), cz + rand(-0.07, 0.07));
        baseMeta(idx, 3, rand(1.2, 2.3), rand(0.78, 1.0));
        idx++;
      }
      redLeft -= cluster;
    }

    for (let i = 0; i < starCount; i++) {
      let x, y, z;
      if (i < starCount * 0.52) {
        const a = rand(0, TAU), rr = Math.pow(Math.random(), 0.65) * 0.62;
        x = Math.cos(a) * rr; y = 4.98 + Math.sin(a) * rr * 0.82; z = rand(-0.15, 0.15);
      } else {
        const a = -Math.PI / 2 + (i % 10) * Math.PI / 5;
        const tip = i % 2 === 0;
        const rr = (tip ? 0.92 : 0.34) * rand(0.72, 1.05);
        x = Math.cos(a) * rr; y = 4.98 + Math.sin(a) * rr; z = rand(-0.08, 0.08);
      }
      put(treeHomes, idx, x, y, z);
      baseMeta(idx, 4, rand(0.8, 1.8), rand(0.55, 0.88));
      idx++;
    }

    const cw = 5.25, ch = 7.0, cr = 0.32;
    const insideRounded = (x, y) => {
      const hx = cw / 2 - cr, hy = ch / 2 - cr;
      const qx = Math.max(Math.abs(x) - hx, 0);
      const qy = Math.max(Math.abs(y) - hy, 0);
      return qx * qx + qy * qy <= cr * cr;
    };
    const borderPoint = () => {
      const side = Math.floor(Math.random() * 4);
      const t = rand(-0.5, 0.5);
      const inset = rand(-0.035, 0.035);
      if (side === 0) return [t * cw, ch / 2 + inset];
      if (side === 1) return [t * cw, -ch / 2 + inset];
      if (side === 2) return [cw / 2 + inset, t * ch];
      return [-cw / 2 + inset, t * ch];
    };
    for (let i = 0; i < N; i++) {
      let x, y;
      if (Math.random() < 0.36) {
        const p = borderPoint(); x = p[0]; y = p[1]; cardBorder[i] = 1;
      } else {
        let guard = 0;
        do {
          x = rand(-cw / 2, cw / 2); y = rand(-ch / 2, ch / 2); guard++;
        } while (!insideRounded(x, y) && guard < 40);
        cardBorder[i] = 0;
      }
      const z = rand(-0.18, 0.18) + (cardBorder[i] ? 0.05 : 0);
      put(cardHomes, i, x, y + 0.25, z);
    }

    this.N = N;
    this.radiusAt = radiusAt;
    this.treeHomes = treeHomes;
    this.cardHomes = cardHomes;
    this.roles = roles;
    this.tones = tones;
    this.sizes = sizes;
    this.baseAlphas = alphas;
    this.phases = phases;
    this.twinkles = twinkles;
    this.seeds = seeds;
    this.cardBorder = cardBorder;
    this.treeColors = new Float32Array(N * 3);
    this.cardColors = new Float32Array(N * 3);
    this._applyColors();
  }

  _colorFor(role, toneA, toneB, border = 0) {
    const theme = this.theme;
    const c = new THREE.Color();
    if (role === 0) {
      c.set(theme.tree);
      c.offsetHSL((toneA - .5) * .035, (toneB - .5) * .10, (toneA - .5) * .14);
      c.multiplyScalar(0.74 + toneB * 0.42);
    } else if (role === 1) {
      c.set(0xfff4dc);
      c.offsetHSL(0.02 * (toneA - .5), -0.1, (toneB - .5) * .06);
      c.multiplyScalar(0.88 + toneA * 0.42);
    } else if (role === 2) {
      c.set(theme.gold);
      c.offsetHSL((toneA - .5) * .025, 0, (toneB - .5) * .12);
      c.multiplyScalar(0.86 + toneA * 0.38);
    } else if (role === 3) {
      c.set(theme.accent);
      c.offsetHSL(0, 0, (toneA - .5) * .12);
      c.multiplyScalar(0.9 + toneB * 0.36);
    } else {
      c.set(theme.gold).lerp(new THREE.Color(0xfff5d8), 0.44 + toneB * 0.25);
      c.multiplyScalar(1.04 + toneA * 0.35);
    }
    if (border) {
      c.lerp(new THREE.Color(0xfff0c8), 0.38);
      c.multiplyScalar(1.3);
    }
    return c;
  }

  _applyColors() {
    const tc = this.treeColors, cc = this.cardColors;
    for (let i = 0; i < this.N; i++) {
      const t = this._colorFor(this.roles[i], this.tones[i * 2], this.tones[i * 2 + 1], 0);
      tc[i * 3] = t.r; tc[i * 3 + 1] = t.g; tc[i * 3 + 2] = t.b;
      let cardRole = this.roles[i];
      if (cardRole === 0) cardRole = Math.random() < 0.2 ? 0 : 2;
      if (cardRole === 3 && Math.random() > 0.25) cardRole = 2;
      if (cardRole === 4) cardRole = 2;
      const c = this._colorFor(cardRole, this.tones[i * 2], this.tones[i * 2 + 1], this.cardBorder[i]);
      if (this.cardBorder[i]) {
        c.lerp(new THREE.Color(0xfff6dc), 0.42);
        c.multiplyScalar(0.95 + Math.random() * 0.25);
      }
      cc[i * 3] = c.r; cc[i * 3 + 1] = c.g; cc[i * 3 + 2] = c.b;
    }
  }

  _buildParticles() {
    const N = this.N;
    const pos = new Float32Array(N * 3);
    const col = new Float32Array(N * 3);
    const alpha = new Float32Array(N);
    const sourceTree = this.phase === 'tree';
    for (let i = 0; i < N; i++) {
      const src = sourceTree ? this.treeHomes : this.cardHomes;
      pos[i * 3] = src[i * 3]; pos[i * 3 + 1] = src[i * 3 + 1]; pos[i * 3 + 2] = src[i * 3 + 2];
      const cSrc = sourceTree ? this.treeColors : this.cardColors;
      col[i * 3] = cSrc[i * 3]; col[i * 3 + 1] = cSrc[i * 3 + 1]; col[i * 3 + 2] = cSrc[i * 3 + 2];
      alpha[i] = sourceTree ? this.baseAlphas[i] : Math.max(0.32, this.baseAlphas[i] * 0.9);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1));
    geo.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(this.sizes), 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(new Float32Array(this.phases), 1));
    geo.setAttribute('aTwinkle', new THREE.BufferAttribute(new Float32Array(this.twinkles), 1));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(new Float32Array(this.seeds), 1));
    this.positions = pos;
    this.colors = col;
    this.alphas = alpha;
    this.geometry = geo;

    this.material = new THREE.ShaderMaterial({
      transparent: true,
      depthTest: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uSizeScale: { value: 1.0 },
        uPixelRatio: { value: Math.min(devicePixelRatio || 1, this.dprCap) },
        uOpening: { value: 0 },
        uMap: { value: this.pointTex }
      },
      vertexShader: `
        attribute vec3 aColor;
        attribute float aAlpha;
        attribute float aSize;
        attribute float aPhase;
        attribute float aTwinkle;
        attribute float aSeed;
        uniform float uTime;
        uniform float uSizeScale;
        uniform float uPixelRatio;
        uniform float uOpening;
        varying vec3 vColor;
        varying float vAlpha;
        varying float vTwinkle;
        void main() {
          vec3 p = position;
          float breathe = 1.0 + 0.007 * sin(uTime * 0.42 + p.y * 0.7);
          p.xz *= breathe;
          float wave = sin(uTime * 0.58 + aSeed * 6.283 + p.y * 0.9);
          p.x += wave * 0.036;
          p.z += cos(uTime * 0.49 + aSeed * 7.1 + p.y * 1.1) * 0.032;
          p.y += sin(uTime * 0.37 + aSeed * 8.3 + p.x * 0.6) * 0.022;
          float tw = 0.68 + 0.32 * sin(uTime * aTwinkle + aPhase);
          vTwinkle = tw;
          vColor = aColor;
          vAlpha = aAlpha * tw;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          float size = aSize * uSizeScale * (0.82 + uOpening * 0.18) * (0.94 + 0.06 * sin(uTime * 1.15 + aSeed * 6.283));
          gl_PointSize = size * uPixelRatio * (86.0 / max(2.0, -mv.z));
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform sampler2D uMap;
        varying vec3 vColor;
        varying float vAlpha;
        varying float vTwinkle;
        void main() {
          float a = texture2D(uMap, gl_PointCoord).a * vAlpha;
          if (a < .012) discard;
          vec3 col = vColor * (0.92 + vTwinkle * 0.35);
          gl_FragColor = vec4(col, a);
        }
      `
    });
    this.points = new THREE.Points(geo, this.material);
    this.points.frustumCulled = false;
    this.treeGroup.add(this.points);
    this._setColors(this.phase === 'tree' ? this.treeColors : this.cardColors);
  }

  _setColors(source) {
    this.colors.set(source);
    this.geometry.attributes.aColor.needsUpdate = true;
  }

  _setPositions(source) {
    this.positions.set(source);
    this.geometry.attributes.position.needsUpdate = true;
  }

  _buildAura() {
    const makeMaterial = () => new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: Math.min(devicePixelRatio || 1, this.dprCap) },
        uGold: { value: new THREE.Color(this.theme.gold) },
        uWarm: { value: new THREE.Color(0xfff4e0) },
        uAccent: { value: new THREE.Color(this.theme.accent) },
        uMap: { value: this.pointTex }
      },
      vertexShader: `
        attribute float aMix;
        attribute float aAccent;
        attribute float aSize;
        attribute float aAlpha;
        attribute float aPhase;
        attribute float aTwinkle;
        uniform float uTime;
        uniform float uPixelRatio;
        uniform vec3 uGold;
        uniform vec3 uWarm;
        uniform vec3 uAccent;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vec3 p = position;
          p.x += sin(uTime * .22 + aPhase) * .015;
          p.z += cos(uTime * .18 + aPhase * 1.7) * .012;
          float tw = .65 + .35 * sin(uTime * aTwinkle + aPhase);
          vAlpha = aAlpha * tw;
          vColor = mix(mix(uGold, uWarm, aMix), uAccent, aAccent);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = aSize * uPixelRatio * (100.0 / max(2.0, -mv.z));
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform sampler2D uMap;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          float a = texture2D(uMap, gl_PointCoord).a * vAlpha;
          if (a < .012) discard;
          gl_FragColor = vec4(vColor, a);
        }
      `
    });
    const auraMaterial = makeMaterial();
    this.auraMaterial = auraMaterial;
    const makePoints = (count, sampler) => {
      const pos = new Float32Array(count * 3);
      const mix = new Float32Array(count);
      const accent = new Float32Array(count);
      const size = new Float32Array(count);
      const alpha = new Float32Array(count);
      const phase = new Float32Array(count);
      const twinkle = new Float32Array(count);
      for (let i = 0; i < count; i++) {
        const p = sampler(i);
        pos[i * 3] = p[0]; pos[i * 3 + 1] = p[1]; pos[i * 3 + 2] = p[2];
        mix[i] = Math.random();
        accent[i] = Math.random() < .1 ? 1 : 0;
        size[i] = p[3];
        alpha[i] = p[4];
        phase[i] = Math.random() * TAU;
        twinkle[i] = rand(.8, 2.6);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('aMix', new THREE.BufferAttribute(mix, 1));
      geo.setAttribute('aAccent', new THREE.BufferAttribute(accent, 1));
      geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
      geo.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1));
      geo.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
      geo.setAttribute('aTwinkle', new THREE.BufferAttribute(twinkle, 1));
      const points = new THREE.Points(geo, auraMaterial);
      points.frustumCulled = false;
      return points;
    };

    this.auraGroup = new THREE.Group();
    this.auraShell = makePoints(720, () => {
      const z = rand(-1, 1);
      const a = rand(0, TAU);
      const r = 5.55 * Math.sqrt(Math.max(0, 1 - z * z));
      return [Math.cos(a) * r, .42 + 5.55 * z, Math.sin(a) * r, rand(.3, .8), rand(.05, .2)];
    });
    this.auraRing = makePoints(260, () => {
      const a = rand(0, TAU);
      const r = rand(5.0, 5.35);
      return [Math.cos(a) * r, .42 + Math.sin(a) * .38 + rand(-.08, .08), Math.sin(a) * r, rand(.4, 1.0), rand(.08, .28)];
    });
    this.auraRing.rotation.x = .22;
    this.auraRim = makePoints(560, () => {
      const a = rand(0, TAU);
      const r = 5.7;
      const glint = Math.random() < .1;
      return [Math.cos(a) * r, .42 + Math.sin(a) * r, rand(-.06, .06),
        glint ? rand(1.3, 2.3) : rand(.4, 1.0),
        glint ? rand(.35, .55) : rand(.15, .38)];
    });
    this.auraBase = makePoints(380, () => {
      const a = rand(0, TAU);
      const r = rand(5.02, 5.2);
      const glint = Math.random() < .08;
      return [Math.cos(a) * r, -4.32 + rand(-.05, .05), Math.sin(a) * r,
        glint ? rand(1.2, 2.2) : rand(.4, 1.05),
        glint ? rand(.3, .5) : rand(.12, .32)];
    });
    this.auraGroup.add(this.auraShell, this.auraRing, this.auraRim, this.auraBase);
    this.scene.add(this.auraGroup);
  }

  _buildGlobeRim() {
    const makeLoop = (radius, y, color, opacity, flat = false) => {
      const pts = [];
      const seg = 192;
      for (let i = 0; i < seg; i++) {
        const a = i / seg * TAU;
        pts.push(new THREE.Vector3(Math.cos(a) * radius, flat ? 0 : Math.sin(a) * radius, flat ? Math.sin(a) * radius : 0));
      }
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      const mat = new THREE.LineBasicMaterial({
        color, transparent: true, opacity,
        blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true
      });
      const line = new THREE.LineLoop(geo, mat);
      line.position.y = y;
      line.frustumCulled = false;
      this.scene.add(line);
      return line;
    };
    this.globeRim = makeLoop(5.72, .42, 0xffeedd, .09);
    this.globeBase = makeLoop(5.12, -4.32, this.theme.gold, .1, true);
  }

  _buildGifts() {
    this.giftGroup = new THREE.Group();
    this.treeGroup.add(this.giftGroup);
  }

  setGiftBoxes(boxes = []) {
    this.giftData = boxes.slice(0, 5);
    for (const g of this.giftGroups) this.treeGroup.remove(g);
    this.giftGroups = [];
    this.giftMeshes = [];
    const slots = [
      { y: -1.35, a: 1.55, out: 1.035 },
      { y: -0.35, a: 2.55, out: 1.045 },
      { y: 0.55, a: 1.35, out: 1.035 },
      { y: 1.55, a: 0.55, out: 1.03 },
      { y: 2.55, a: 1.90, out: 1.02 }
    ];
    for (let i = 0; i < this.giftData.length; i++) {
      const slot = slots[i];
      const group = new THREE.Group();
      const isRed = i % 2 === 0;
      const accent = new THREE.Color(isRed ? this.theme.accent : this.theme.gold).multiplyScalar(0.34);
      const gold = new THREE.Color(this.theme.gold).lerp(new THREE.Color(0xd3a35b), 0.34);
      const faceMat = new THREE.MeshBasicMaterial({
        color: accent, transparent: true, opacity: 0.07,
        depthWrite: false, side: THREE.DoubleSide
      });
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.52, 0.52), faceMat);
      group.add(box);
      const hitMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, depthTest: false });
      const hit = new THREE.Mesh(new THREE.SphereGeometry(0.42, 8, 6), hitMat);
      hit.userData.boxIndex = i;
      group.add(hit);
      this.giftMeshes.push(hit);
      const edgeMat = new THREE.LineBasicMaterial({ color: gold, transparent: true, opacity: 0.58, depthWrite: false });
      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(box.geometry), edgeMat);
      group.add(edges);
      const ribbonMat = new THREE.MeshBasicMaterial({ color: gold, transparent: true, opacity: 0.3, depthWrite: false });
      const ribbon1 = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.55, 0.55), ribbonMat);
      const ribbon2 = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.55, 0.025), ribbonMat);
      group.add(ribbon1, ribbon2);
      const radius = (this.radiusAt ? this.radiusAt(slot.y) : 2.0) * slot.out;
      const px = Math.cos(slot.a) * radius;
      const pz = Math.sin(slot.a) * radius;
      const radial = new THREE.Vector3(px, 0, pz).normalize();
      const loopMat = new THREE.MeshBasicMaterial({ color: gold, transparent: true, opacity: 0.55, depthWrite: false });
      const loop = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.009, 6, 14), loopMat);
      loop.position.set(0, 0.31, 0);
      group.add(loop);
      const stringMat = new THREE.LineBasicMaterial({ color: gold, transparent: true, opacity: 0.24, depthWrite: false });
      const stringGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, 0.31, 0),
        new THREE.Vector3(-radial.x * 0.32, 0.84, -radial.z * 0.32)
      ]);
      const string = new THREE.Line(stringGeo, stringMat);
      group.add(string);
      const glowMat = new THREE.SpriteMaterial({
        map: this.glowTex, color: gold, transparent: true, opacity: 0.03,
        blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false
      });
      const glow = new THREE.Sprite(glowMat);
      glow.scale.set(0.62, 0.62, 1);
      group.add(glow);
      group.position.set(px, slot.y, pz);
      group.userData = {
        boxIndex: i,
        baseY: slot.y,
        hidden: false,
        materials: [
          { mat: faceMat, base: 0.07 },
          { mat: edgeMat, base: 0.58 },
          { mat: ribbonMat, base: 0.30 },
          { mat: loopMat, base: 0.55 },
          { mat: stringMat, base: 0.24 },
          { mat: glowMat, base: 0.03, pulse: true }
        ]
      };
      group.scale.setScalar(0.001);
      group.visible = this.isPreview || this.phase === 'tree';
      box.userData.boxIndex = i;
      this.treeGroup.add(group);
      this.giftGroups.push(group);
      this.giftMeshes.push(box);
    }
  }

  getGiftScreenPosition(index) {
    const group = this.giftGroups[index];
    if (!group) return null;
    const p = new THREE.Vector3();
    group.getWorldPosition(p);
    p.project(this.camera);
    const rect = this.renderer.domElement.getBoundingClientRect();
    return {
      x: rect.left + (p.x * 0.5 + 0.5) * rect.width,
      y: rect.top + (-p.y * 0.5 + 0.5) * rect.height
    };
  }

  collapseGift(index) {
    const group = this.giftGroups[index];
    if (group) {
      group.userData.hidden = true;
      group.visible = false;
    }
  }

  restoreGift(index) {
    const group = this.giftGroups[index];
    if (group) {
      group.userData.hidden = false;
    }
  }

  _buildComposer() {
    this.composer = new EffectComposer(this.renderer);
    this.composer.setPixelRatio(Math.min(devicePixelRatio || 1, this.dprCap));
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(this.width, this.height), 0.68, 0.52, 0.22);
    this.composer.addPass(this.bloom);
    this.finalPass = new ShaderPass({
      uniforms: {
        tDiffuse: { value: null },
        uTime: { value: 0 },
        uVignette: { value: 1.0 }
      },
      vertexShader: `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
      `,
      fragmentShader: `
        uniform sampler2D tDiffuse;
        uniform float uTime;
        uniform float uVignette;
        varying vec2 vUv;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        void main() {
          vec4 c = texture2D(tDiffuse, vUv);
          vec2 p = vUv - .5;
          float vig = smoothstep(.92, .22, length(p));
          c.rgb *= mix(1.0, vig, uVignette);
          c.rgb = mix(c.rgb, c.rgb * vec3(1.04, 1.0, 0.94), .25);
          float g = (hash(vUv * 1200.0 + uTime) - .5) * .035;
          c.rgb += g;
          gl_FragColor = c;
        }
      `
    });
    this.composer.addPass(this.finalPass);
    this.composer.addPass(new OutputPass());
  }

  setTheme(theme) {
    this.theme = normalizeTheme(theme);
    this._applyColors();
    if (this.phase === 'tree' || this.isPreview) this._setColors(this.treeColors);
    else if (this.phase === 'card') this._setColors(this.cardColors);
    const t = this.theme;
    this.backHalo.material.color.set(t.tree).multiplyScalar(0.65);
    this.baseGlow.material.color.set(t.gold);
    this.starGlow.material.color.set(t.gold);
    this.starFlare.material.color.set(t.gold);
    if (this.globeBase) this.globeBase.material.color.set(t.gold);
    if (this.auraMaterial) {
      this.auraMaterial.uniforms.uGold.value.set(t.gold);
      this.auraMaterial.uniforms.uAccent.value.set(t.accent);
    }
    this.starCore.material.color.set(0xfff4d6);
    if (this.meteors) this.meteors.setTheme(this.theme);
    if (this.snow) this.snow.setTheme(this.theme);
    if (this.giftData.length) this.setGiftBoxes(this.giftData);
  }

  startOpening() {
    if (this.phase !== 'card') return;
    this.phase = 'opening';
    this.openStart = this.clock.elapsedTime;
    this._syncGlobeVisibility();
    this.openDelays = new Float32Array(this.N);
    this.openDurations = new Float32Array(this.N);
    for (let i = 0; i < this.N; i++) {
      const hk = clamp((this.treeHomes[i * 3 + 1] + 3.9) / 8.5, 0, 1);
      this.openDelays[i] = hk * 0.35 + this.seeds[i] * 0.28;
      this.openDurations[i] = 1.72 + this.seeds[i] * 0.42;
    }
  }

  _onOpened() {
    this.phase = 'tree';
    this.opened = true;
    this._syncGlobeVisibility();
    this.giftTargetReveal = 1;
    this._setPositions(this.treeHomes);
    this._setColors(this.treeColors);
    for (let i = 0; i < this.N; i++) this.alphas[i] = this.baseAlphas[i];
    this.geometry.attributes.aAlpha.needsUpdate = true;
    if (typeof this.onOpened === 'function') this.onOpened();
  }

  _finalCameraZ() {
    const aspect = this.camera.aspect || 1.6;
    const push = Math.max(0, 1.22 - aspect) * 10.2;
    return 18.0 + push;
  }

  _bindPointer() {
    this._pointerMove = e => {
      if (!this.onGiftOpen || this.phase !== 'tree' || !this.giftMeshes.length) return;
      const rect = this.renderer.domElement.getBoundingClientRect();
      const x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      this._raycaster = this._raycaster || new THREE.Raycaster();
      this._raycaster.setFromCamera({ x, y }, this.camera);
      const hits = this._raycaster.intersectObjects(this.giftMeshes, false);
      if (hits.length) {
        this.hovered = hits[0].object.userData.boxIndex;
        this.renderer.domElement.style.cursor = 'pointer';
      } else {
        this.hovered = -1;
        this.renderer.domElement.style.cursor = 'default';
      }
    };
    this._pointerDown = e => {
      if (!this.onGiftOpen || this.phase !== 'tree' || !this.giftMeshes.length) return;
      const rect = this.renderer.domElement.getBoundingClientRect();
      const x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      this._raycaster = this._raycaster || new THREE.Raycaster();
      this._raycaster.setFromCamera({ x, y }, this.camera);
      const hits = this._raycaster.intersectObjects(this.giftMeshes, false);
      if (!hits.length) return;
      const i = hits[0].object.userData.boxIndex;
      const world = new THREE.Vector3();
      hits[0].object.getWorldPosition(world);
      this.burst.spawn(world, new THREE.Color(this.theme.gold), 92);
      if (typeof this.onGiftOpen === 'function') this.onGiftOpen(i);
    };
    this.renderer.domElement.addEventListener('pointermove', this._pointerMove, { passive: true });
    this.renderer.domElement.addEventListener('pointerdown', this._pointerDown, { passive: true });
  }

  setPaused(paused) {
    this.paused = !!paused;
    if (!this.paused) this.clock.getDelta();
  }

  _animate() {
    if (this.disposed) return;
    this._raf = requestAnimationFrame(this._animate);
    const dt = Math.min(this.clock.getDelta(), 0.05);
    if (this.paused) return;
    const t = this.clock.elapsedTime;
    this.material.uniforms.uTime.value = t;
    this.material.uniforms.uSizeScale.value = this.isPreview ? 0.78 : 0.84;
    this.material.uniforms.uOpening.value = this.phase === 'opening' ? 1 : 0;

    const finalZ = this._finalCameraZ();
    let targetZ;
    if (this.phase === 'card') targetZ = finalZ - 1.05;
    else targetZ = finalZ;
    this.camera.position.z += (targetZ - this.camera.position.z) * (1 - Math.exp(-1.7 * dt));
    const bob = Math.sin(t * 0.31) * 0.04;
    this.camera.position.y += (0.72 + bob - this.camera.position.y) * (1 - Math.exp(-1.4 * dt));
    this.camera.lookAt(0, 0.34 + Math.sin(t * 0.07) * 0.06, 0);

    if (this.phase === 'opening') {
      const elapsed = t - this.openStart;
      for (let i = 0; i < this.N; i++) {
        const k = clamp((elapsed - this.openDelays[i]) / this.openDurations[i], 0, 1);
        const e = easeInOutCubic(k);
        const sx = this.cardHomes[i * 3], sy = this.cardHomes[i * 3 + 1], sz = this.cardHomes[i * 3 + 2];
        const hx = this.treeHomes[i * 3], hy = this.treeHomes[i * 3 + 1], hz = this.treeHomes[i * 3 + 2];
        const seed = this.seeds[i];
        const swirl = e * (1.2 + seed * 2.8) + seed * TAU;
        const arc = Math.sin(Math.PI * e) * (0.16 + seed * 0.86);
        this.positions[i * 3] = lerp(sx, hx, e) + Math.cos(swirl) * arc;
        this.positions[i * 3 + 1] = lerp(sy, hy, e) + Math.sin(Math.PI * e) * (0.28 + seed * 0.75);
        this.positions[i * 3 + 2] = lerp(sz, hz, e) + Math.sin(swirl) * arc;
        const cm = smoothstep(0.02, 0.86, e);
        const cc = this.cardColors, tc = this.treeColors;
        this.colors[i * 3] = lerp(cc[i * 3], tc[i * 3], cm);
        this.colors[i * 3 + 1] = lerp(cc[i * 3 + 1], tc[i * 3 + 1], cm);
        this.colors[i * 3 + 2] = lerp(cc[i * 3 + 2], tc[i * 3 + 2], cm);
        this.alphas[i] = lerp(Math.max(0.32, this.baseAlphas[i] * 0.9), this.baseAlphas[i], smoothstep(0, 0.7, e));
      }
      this.geometry.attributes.position.needsUpdate = true;
      this.geometry.attributes.aColor.needsUpdate = true;
      this.geometry.attributes.aAlpha.needsUpdate = true;
      this.starGlow.material.opacity = smoothstep(1.2, 2.8, elapsed) * 0.26;
      this.starFlare.material.opacity = smoothstep(1.2, 2.8, elapsed) * 0.17;
      this.starCore.material.opacity = smoothstep(1.6, 3.0, elapsed) * 0.38;
      if (elapsed > 2.95) this._onOpened();
    } else {
      this.starGlow.material.opacity = this.phase === 'tree' || this.isPreview ? 0.20 + Math.sin(t * 1.4) * 0.026 : 0;
      this.starFlare.material.opacity = this.phase === 'tree' || this.isPreview ? 0.16 + Math.sin(t * 1.1) * 0.018 : 0;
      this.starFlare.material.rotation = t * 0.028;
      this.starCore.material.opacity = this.phase === 'tree' || this.isPreview ? 0.26 + Math.sin(t * 1.6) * 0.035 : 0;
    }

    const spin = this.phase === 'card' ? 0.018 : this.phase === 'opening' ? 0.06 : 0.085;
    this.treeGroup.rotation.y += spin * dt;
    const swayAmt = this.phase === 'tree' ? 1 : this.phase === 'opening' ? 0.45 : 0;
    this.treeGroup.rotation.x = Math.sin(t * 0.19) * 0.013 * swayAmt;
    this.treeGroup.rotation.z = Math.cos(t * 0.16) * 0.009 * swayAmt;
    const breatheScale = 1 + (this.phase === 'tree' ? Math.sin(t * 0.31) * 0.0035 : 0);
    this.treeGroup.scale.setScalar(breatheScale);
    this.treeGroup.updateMatrixWorld(true);

    this.giftReveal += (this.giftTargetReveal - this.giftReveal) * (1 - Math.exp(-2.4 * dt));
    for (let i = 0; i < this.giftGroups.length; i++) {
      const g = this.giftGroups[i];
      const u = g.userData;
      const reveal = this.isPreview ? 1 : this.giftReveal;
      const hover = this.hovered === i ? 1.12 : 1.0;
      const s = (0.001 + reveal * 0.78) * hover;
      g.scale.setScalar(s);
      g.position.y = u.baseY + Math.sin(t * 1.25 + i * 1.7) * 0.04;
      g.rotation.y = Math.sin(t * 0.55 + i) * 0.16;
      for (const item of u.materials) {
        if (!item.mat) continue;
        let opacity = item.base * reveal;
        if (item.pulse) opacity *= 0.8 + 0.2 * Math.sin(t * 2.0 + i);
        item.mat.opacity = opacity;
      }
      g.visible = reveal > 0.001 && !u.hidden;
    }

    this.backHalo.material.opacity = 0.10 + Math.sin(t * 0.4) * 0.012;
    this.baseGlow.material.opacity = 0.055 + Math.sin(t * 0.7 + 1.2) * 0.009;
    this.backHalo.material.rotation = t * 0.008;
    this.finalPass.uniforms.uTime.value = t;
    this.burst.update(dt);
    this.meteors.update(dt, t);
    this.snow.update(dt, t);
    if (this.auraMaterial) this.auraMaterial.uniforms.uTime.value = t;
    if (this.auraShell) this.auraShell.rotation.y += dt * 0.018;
    if (this.auraRing) this.auraRing.rotation.y -= dt * 0.03;
    this.composer.render();

    // 简单自适应：持续掉帧时逐级降低渲染分辨率，优先保证手感
    this.fpsFrames++;
    this.fpsTime += dt;
    if (this.fpsTime >= 1.6) {
      const fps = this.fpsFrames / this.fpsTime;
      this.fpsFrames = 0;
      this.fpsTime = 0;
      if (fps < 45 && this.dprCap > 1.0) {
        this.dprCap = Math.max(1.0, this.dprCap - 0.12);
        this._applyDpr();
      }
    }
  }

  _sizeBloom(ratio) {
    if (!this.bloom) return;
    const bw = Math.max(1, Math.floor(this.width * ratio * 0.72));
    const bh = Math.max(1, Math.floor(this.height * ratio * 0.72));
    this.bloom.setSize(bw, bh);
  }

  _applyDpr() {
    const ratio = Math.min(devicePixelRatio || 1, this.dprCap);
    this.renderer.setPixelRatio(ratio);
    this.composer.setPixelRatio(ratio);
    this.renderer.setSize(this.width, this.height, false);
    this.composer.setSize(this.width, this.height);
    this._sizeBloom(ratio);
    this.material.uniforms.uPixelRatio.value = ratio;
    if (this.auraMaterial) this.auraMaterial.uniforms.uPixelRatio.value = ratio;
    if (this.burst?.points?.material?.uniforms?.uPixelRatio) {
      this.burst.points.material.uniforms.uPixelRatio.value = ratio;
    }
  }

  _syncGlobeVisibility() {
    const show = this.isPreview || this.phase !== 'card';
    if (this.auraGroup) this.auraGroup.visible = show;
    const showRim = show && this.camera.aspect >= .95;
    if (this.globeRim) this.globeRim.visible = showRim;
    if (this.globeBase) this.globeBase.visible = showRim;
  }

  _resize() {
    if (this.disposed) return;
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    if (w === this.width && h === this.height && this._sized) return;
    this._sized = true;
    this.width = w; this.height = h;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
    this._sizeBloom(Math.min(devicePixelRatio || 1, this.dprCap));
    this._syncGlobeVisibility();
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this._raf);
    this._ro?.disconnect();
    this.renderer.domElement.removeEventListener('pointermove', this._pointerMove);
    this.renderer.domElement.removeEventListener('pointerdown', this._pointerDown);
    this.burst?.dispose();
    if (this.auraGroup) {
      for (const child of this.auraGroup.children) child.geometry?.dispose();
      this.auraMaterial?.dispose();
      this.scene.remove(this.auraGroup);
    }
    if (this.globeRim) { this.scene.remove(this.globeRim); this.globeRim.geometry.dispose(); this.globeRim.material.dispose(); }
    if (this.globeBase) { this.scene.remove(this.globeBase); this.globeBase.geometry.dispose(); this.globeBase.material.dispose(); }
    this.meteors?.dispose();
    this.snow?.dispose();
    this.geometry?.dispose();
    this.material?.dispose();
    for (const g of this.giftGroups) {
      g.traverse(o => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) {
          if (Array.isArray(o.material)) o.material.forEach(m => m.dispose());
          else o.material.dispose();
        }
      });
    }
    this.composer?.dispose?.();
    this.renderer.dispose();
    this.renderer.domElement.remove();
    this.glowTex?.dispose();
    this.pointTex?.dispose();
    this.meteorTex?.dispose();
    this.flareTex?.dispose();
    this.starTex?.dispose();
  }
}
