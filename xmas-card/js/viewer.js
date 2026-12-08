import { TreeScene } from './scene.js?v=20261208-23';
import { normalizeTheme } from './theme.js?v=20261208-23';

const $ = id => document.getElementById(id);


function hexToRgba(hex, alpha) {
  const h = (hex || '#ffffff').replace('#', '');
  const full = h.length === 3 ? h.split('').map(c => c + c).join('') : h;
  const n = parseInt(full, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

class GiftParticles {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.particles = [];
    this.active = false;
    this.raf = 0;
    this.w = window.innerWidth;
    this.h = window.innerHeight;
    this._resize = () => { this.resize(); };
    window.addEventListener('resize', this._resize);
    this.resize();
  }
  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    this.w = window.innerWidth;
    this.h = window.innerHeight;
    this.canvas.width = Math.floor(this.w * dpr);
    this.canvas.height = Math.floor(this.h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  start(origin, rect, theme) {
    this.stop();
    this.resize();
    this.origin = origin || { x: this.w * 0.5, y: this.h * 0.5 };
    this.rect = rect || { left: this.w * 0.25, top: this.h * 0.2, width: this.w * 0.5, height: this.h * 0.5 };
    this.theme = theme || { gold: '#ffc95e', accent: '#ff3b4e', tree: '#17c978' };
    const colors = [
      hexToRgba(this.theme.gold, 1),
      hexToRgba(this.theme.gold, 1),
      hexToRgba(this.theme.accent, 1),
      hexToRgba(this.theme.tree, 1),
      'rgba(255,246,225,1)'
    ];
    const r = this.rect;
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const maxR = Math.max(this.w, this.h);
    this.particles = [];
    const count = window.innerWidth < 600 ? 150 : 230;
    for (let i = 0; i < count; i++) {
      const side = Math.floor(Math.random() * 4);
      const pad = 26 + Math.random() * 96;
      let tx, ty;
      if (side === 0) { tx = r.left - pad; ty = r.top + Math.random() * r.height; }
      else if (side === 1) { tx = r.left + r.width + pad; ty = r.top + Math.random() * r.height; }
      else if (side === 2) { tx = r.left + Math.random() * r.width; ty = r.top - pad; }
      else { tx = r.left + Math.random() * r.width; ty = r.top + r.height + pad; }
      const angle = Math.random() * Math.PI * 2;
      const ctrlR = maxR * (0.14 + Math.random() * 0.26);
      this.particles.push({
        sx: this.origin.x + (Math.random() - .5) * 26,
        sy: this.origin.y + (Math.random() - .5) * 26,
        cx: cx + Math.cos(angle) * ctrlR,
        cy: cy + Math.sin(angle) * ctrlR * 0.8,
        tx, ty,
        delay: Math.random() * 0.10,
        duration: 1.35 + Math.random() * 0.65,
        size: 0.7 + Math.random() * 2.2,
        color: colors[Math.floor(Math.random() * colors.length)],
        prevX: this.origin.x,
        prevY: this.origin.y
      });
    }
    this.startAt = performance.now();
    this.active = true;
    this.raf = requestAnimationFrame(this.tick.bind(this));
  }
  tick(now) {
    if (!this.active) return;
    const elapsed = (now - this.startAt) / 1000;
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.w, this.h);
    ctx.globalCompositeOperation = 'lighter';
    let alive = 0;
    for (const p of this.particles) {
      const t = (elapsed - p.delay) / p.duration;
      if (t < 0 || t > 1) continue;
      alive++;
      const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      const inv = 1 - e;
      const x = inv * inv * p.sx + 2 * inv * e * p.cx + e * e * p.tx;
      const y = inv * inv * p.sy + 2 * inv * e * p.cy + e * e * p.ty;
      const alpha = Math.sin(Math.PI * Math.min(1, t * 1.05));
      if (alpha > 0.01) {
        ctx.globalAlpha = alpha * 0.34;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 0.7;
        ctx.beginPath();
        ctx.moveTo(p.prevX, p.prevY);
        ctx.lineTo(x, y);
        ctx.stroke();
        ctx.globalAlpha = alpha * 0.16;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(x, y, p.size * 3.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = alpha;
        ctx.beginPath();
        ctx.arc(x, y, p.size, 0, Math.PI * 2);
        ctx.fill();
        p.prevX = x;
        p.prevY = y;
      }
    }
    ctx.globalAlpha = 1;
    if (alive === 0 && elapsed > 0.4) { this.stop(); return; }
    this.raf = requestAnimationFrame(this.tick.bind(this));
  }
  stop() {
    this.active = false;
    cancelAnimationFrame(this.raf);
    if (this.ctx) this.ctx.clearRect(0, 0, this.w, this.h);
  }
}

function animateGiftDialogIn(dialog, mediaWrap, duration = 700) {
  const start = performance.now();
  const ease = t => 1 - Math.pow(1 - t, 3);
  let raf = 0;
  const step = now => {
    const t = Math.min(1, (now - start) / duration);
    const e = ease(t);
    dialog.style.opacity = String(e);
    dialog.style.transform = `translateY(${14 * (1 - e)}px) scale(${0.95 + 0.05 * e})`;
    dialog.style.filter = `blur(${9 * (1 - e)}px)`;
    if (mediaWrap) {
      mediaWrap.style.opacity = String(e);
      mediaWrap.style.transform = `scale(${0.94 + 0.06 * e})`;
      mediaWrap.style.filter = `blur(${10 * (1 - e)}px)`;
    }
    if (t < 1) raf = requestAnimationFrame(step);
    else {
      dialog.style.opacity = '1';
      dialog.style.transform = 'translateY(0) scale(1)';
      dialog.style.filter = 'blur(0)';
      if (mediaWrap) {
        mediaWrap.style.opacity = '1';
        mediaWrap.style.transform = 'scale(1)';
        mediaWrap.style.filter = 'blur(0)';
      }
    }
  };
  raf = requestAnimationFrame(step);
  return () => cancelAnimationFrame(raf);
}

export function initViewer(card, media = new Map()) {
  const cover = $('card-cover');
  const messagePanel = $('message-panel');
  const giftHint = $('gift-hint');
  const giftModal = $('gift-modal');
  const giftImage = $('gift-image');
  const giftVideo = $('gift-video');
  const giftCaption = $('gift-caption');
  const giftParticleCanvas = $('gift-particle-canvas');
  const giftParticles = new GiftParticles(giftParticleCanvas);
  const muteBtn = $('mute-btn');
  const theme = normalizeTheme(card.theme);

  const mediaUrls = new Map();
  for (const [key, blob] of media) {
    if (blob && blob instanceof Blob) mediaUrls.set(key, URL.createObjectURL(blob));
  }

  $('cover-to').textContent = card.to || '你';
  $('cover-from').textContent = card.from || '一个想你的人';
  $('cover-message').textContent = card.message || '圣诞快乐。';
  $('msg-to').textContent = `TO ${card.to || '你'}`;
  $('msg-body').textContent = card.message || '圣诞快乐。';
  $('msg-from').textContent = card.from || '一个想你的人';

  const musicUrl = card.musicKey ? mediaUrls.get(card.musicKey) : null;
  if (musicUrl) $('cover-music').classList.remove('hidden');
  else $('cover-music').classList.add('hidden');

  let scene = null;
  let opened = false;
  let audio = null;
  let musicWasPlaying = false;
  let mute = false;
  let giftWasOpen = false;
  let activeGiftIndex = -1;
  let giftRevealTimer = 0;
  let giftRevealFallbackTimer = 0;
  let cancelGiftReveal = null;
  let giftOpenedAt = 0;

  try {
    scene = new TreeScene($('card-stage'), {
      mode: 'viewer',
      theme,
      onOpened: () => {
        messagePanel.classList.add('show');
        if ((card.boxes || []).length) {
          giftHint.classList.add('show');
          setTimeout(() => giftHint.classList.remove('show'), 9500);
        }
      },
      onGiftOpen: index => openGift(index)
    });
    scene.setGiftBoxes(card.boxes || []);
  } catch (err) {
    console.error(err);
    $('error-title').textContent = '这张贺卡暂时打不开';
    $('error-body').textContent = '当前浏览器无法初始化 3D 星屑。请换用 Chrome / Edge 再试。';
    $('error-screen').classList.remove('hidden');
    return null;
  }

  function fadeMusicIn() {
    if (!audio) return;
    audio.volume = 0;
    audio.play().then(() => {
      muteBtn.classList.remove('hidden');
      let v = 0;
      const timer = setInterval(() => {
        v = Math.min(0.55, v + 0.035);
        if (!audio.muted) audio.volume = v;
        if (v >= 0.55) clearInterval(timer);
      }, 90);
    }).catch(() => {
      muteBtn.classList.add('hidden');
    });
  }

  function openCard() {
    if (opened) return;
    opened = true;
    cover.classList.add('opening');
    cover.setAttribute('aria-hidden', 'true');
    setTimeout(() => { cover.style.display = 'none'; }, 900);
    if (musicUrl) {
      audio = new Audio(musicUrl);
      audio.loop = true;
      audio.preload = 'auto';
      fadeMusicIn();
    }
    scene.startOpening();
  }

  function openGift(index) {
    const box = (card.boxes || [])[index];
    if (!box || giftModal.classList.contains('show')) return;
    const origin = scene?.getGiftScreenPosition(index) || {
      x: window.innerWidth * 0.5,
      y: window.innerHeight * 0.5
    };
    activeGiftIndex = index;
    giftOpenedAt = performance.now();
    giftWasOpen = !!audio && !audio.paused;
    if (audio) {
      audio.pause();
      musicWasPlaying = giftWasOpen;
    }
    giftHint.classList.remove('show');
    const url = box.key ? mediaUrls.get(box.key) : null;
    giftImage.classList.remove('show');
    giftVideo.classList.remove('show');
    giftImage.removeAttribute('src');
    giftVideo.pause();
    giftVideo.removeAttribute('src');
    giftVideo.load();
    const mediaWrap = giftModal.querySelector('.gift-media-wrap');
    const hasMedia = !!url && (box.kind === 'image' || box.kind === 'video');
    mediaWrap.style.display = hasMedia ? '' : 'none';
    if (hasMedia) {
      if (box.kind === 'image') {
        giftImage.src = url;
        giftImage.classList.add('show');
      } else {
        giftVideo.src = url;
        giftVideo.classList.add('show');
        giftVideo.load();
        giftVideo.play().catch(() => {});
      }
    }
    giftCaption.textContent = box.caption || '一份小小的圣诞礼物。';

    // 礼物盒先被吸成粒子，再在弹层周围聚合成一个“星屑相框”
    scene?.collapseGift(index);
    scene?.setPaused(true);
    const dialog = giftModal.querySelector('.gift-dialog');
    const mediaWrapForReveal = giftModal.querySelector('.gift-media-wrap');
    for (const el of [dialog, mediaWrapForReveal]) {
      if (!el) continue;
      el.style.transition = 'none';
      el.style.willChange = 'opacity, transform, filter';
    }
    if (dialog) {
      dialog.style.opacity = '0';
      dialog.style.transform = 'translateY(14px) scale(.95)';
      dialog.style.filter = 'blur(9px)';
    }
    if (mediaWrapForReveal) {
      mediaWrapForReveal.style.opacity = '0';
      mediaWrapForReveal.style.transform = 'scale(.94)';
      mediaWrapForReveal.style.filter = 'blur(10px)';
    }
    giftModal.classList.add('show', 'revealing');
    giftModal.classList.remove('revealed');
    requestAnimationFrame(() => {
      const rect = dialog ? dialog.getBoundingClientRect() : null;
      giftParticles.start(origin, rect, theme);
    });
    clearTimeout(giftRevealTimer);
    giftRevealTimer = setTimeout(() => {
      giftModal.classList.remove('revealing');
      giftModal.classList.add('revealed');
      if (dialog) cancelGiftReveal = animateGiftDialogIn(dialog, mediaWrapForReveal);
    }, 640);
    clearTimeout(giftRevealFallbackTimer);
    giftRevealFallbackTimer = setTimeout(() => {
      if (!giftModal.classList.contains('show')) return;
      if (cancelGiftReveal) { cancelGiftReveal(); cancelGiftReveal = null; }
      if (dialog) {
        dialog.style.opacity = '1';
        dialog.style.transform = 'translateY(0) scale(1)';
        dialog.style.filter = 'blur(0)';
      }
      if (mediaWrapForReveal) {
        mediaWrapForReveal.style.opacity = '1';
        mediaWrapForReveal.style.transform = 'scale(1)';
        mediaWrapForReveal.style.filter = 'blur(0)';
      }
      giftModal.classList.add('revealed');
    }, 2000);
  }

  function closeGift() {
    clearTimeout(giftRevealTimer);
    clearTimeout(giftRevealFallbackTimer);
    if (cancelGiftReveal) { cancelGiftReveal(); cancelGiftReveal = null; }
    giftParticles.stop();
    giftModal.classList.remove('show', 'revealing', 'revealed');
    const dialog = giftModal.querySelector('.gift-dialog');
    const mediaWrap = giftModal.querySelector('.gift-media-wrap');
    for (const el of [dialog, mediaWrap]) {
      if (!el) continue;
      el.style.opacity = '';
      el.style.transform = '';
      el.style.filter = '';
      el.style.willChange = '';
    }
    if (activeGiftIndex >= 0) scene?.restoreGift(activeGiftIndex);
    activeGiftIndex = -1;
    scene?.setPaused(false);
    giftVideo.pause();
    giftVideo.removeAttribute('src');
    giftVideo.load();
    giftImage.removeAttribute('src');
    if (musicWasPlaying && audio && !audio.muted) {
      audio.play().catch(() => {});
    }
    musicWasPlaying = false;
  }

  function toggleMute() {
    if (!audio) return;
    mute = !mute;
    audio.muted = mute;
    muteBtn.classList.toggle('muted', mute);
    muteBtn.textContent = mute ? '×' : '♫';
    if (!mute && audio.paused && opened && !giftModal.classList.contains('show')) {
      audio.play().catch(() => {});
    }
  }

  cover.tabIndex = 0;
  cover.addEventListener('click', openCard);
  cover.addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openCard(); }
  });
  muteBtn.addEventListener('click', toggleMute);
  giftModal.addEventListener('click', e => {
    if (!e.target.closest('[data-close-gift]')) return;
    // 点开礼物的同一次点击会落在刚出现的遮罩上，忽略这一下
    if (performance.now() - giftOpenedAt < 520) return;
    closeGift();
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && giftModal.classList.contains('show')) closeGift();
  });

  window.addEventListener('beforeunload', () => {
    giftParticles.stop();
    scene?.dispose();
    audio?.pause();
    for (const url of mediaUrls.values()) URL.revokeObjectURL(url);
  });

  return {
    scene,
    card,
    openCard,
    openGift,
    closeGift,
    get opened() { return opened; }
  };
}
