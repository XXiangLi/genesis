import { TreeScene } from './scene.js?v=20261208-31';
import { PRESETS, DEFAULT_THEME, normalizeTheme, applyThemeVars } from './theme.js?v=20261208-31';
import { createCardId, saveCard } from './store.js?v=20261208-31';

const MAX_BOXES = 5;
const MAX_IMAGE = 12 * 1024 * 1024;
const MAX_VIDEO = 30 * 1024 * 1024;
const MAX_AUDIO = 15 * 1024 * 1024;

const $ = id => document.getElementById(id);

function escapeText(el, value) { el.textContent = value || ''; }

export function initEditor() {
  const els = {
    to: $('field-to'),
    from: $('field-from'),
    message: $('field-message'),
    messageCount: $('message-count'),
    presets: $('presets'),
    colorTree: $('color-tree'),
    colorAccent: $('color-accent'),
    colorGold: $('color-gold'),
    hexTree: $('hex-tree'),
    hexAccent: $('hex-accent'),
    hexGold: $('hex-gold'),
    musicInput: $('music-input'),
    musicChip: $('music-chip'),
    musicName: $('music-name'),
    musicRemove: $('music-remove'),
    musicRightsRow: $('music-rights-row'),
    musicRights: $('music-rights'),
    boxList: $('box-list'),
    addBox: $('add-box'),
    form: $('card-form'),
    shareModal: $('share-modal'),
    shareLink: $('share-link'),
    copyLink: $('copy-link'),
    openCard: $('open-card'),
    shareNative: $('share-native'),
    qrBox: $('qr-box'),
    toast: $('toast'),
    publishOverlay: $('publish-overlay'),
    publishStatus: $('publish-status'),
    publishError: $('publish-error'),
    publishErrorBody: $('publish-error-body'),
    publishRetry: $('publish-retry')
  };

  const state = {
    theme: normalizeTheme(DEFAULT_THEME),
    musicFile: null,
    musicUrl: '',
    boxes: [],
    lastCard: null,
    toastTimer: 0,
    scene: null,
    disposed: false,
    publishing: false
  };

  function toast(text, ms = 2400) {
    els.toast.textContent = text;
    els.toast.classList.add('show');
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => els.toast.classList.remove('show'), ms);
  }

  function withTimeout(promise, ms, message) {
    let timer;
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => {
        const err = new Error(message);
        err.name = 'TimeoutError';
        reject(err);
      }, ms);
    });
    return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
  }

  function showPublish(text = '正在把星屑装进贺卡…') {
    els.publishStatus.textContent = text;
    els.publishOverlay.classList.add('show');
    els.publishOverlay.setAttribute('aria-busy', 'true');
    if (els.publishBtn) els.publishBtn.disabled = true;
    state.publishing = true;
  }

  function setPublishStatus(text) {
    els.publishStatus.textContent = text;
  }

  function hidePublish() {
    els.publishOverlay.classList.remove('show');
    els.publishOverlay.setAttribute('aria-busy', 'false');
    if (els.publishBtn) {
      els.publishBtn.disabled = false;
      const label = els.publishBtn.querySelector('span');
      if (label) label.textContent = '生成贺卡';
    }
    state.publishing = false;
  }

  function showPublishError(message) {
    els.publishErrorBody.textContent = message || '未知错误。请重试，或换用 Chrome / Edge。';
    els.publishError.classList.add('show');
  }

  function hidePublishError() {
    els.publishError.classList.remove('show');
  }

  function refreshThemeVars() {
    applyThemeVars(document.documentElement, state.theme);
    els.hexTree.textContent = state.theme.tree.toUpperCase();
    els.hexAccent.textContent = state.theme.accent.toUpperCase();
    els.hexGold.textContent = state.theme.gold.toUpperCase();
    document.querySelectorAll('.preset').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.tree === state.theme.tree &&
        btn.dataset.accent === state.theme.accent && btn.dataset.gold === state.theme.gold);
    });
  }

  function setTheme(theme, fromPreset = false) {
    state.theme = normalizeTheme(theme);
    els.colorTree.value = state.theme.tree;
    els.colorAccent.value = state.theme.accent;
    els.colorGold.value = state.theme.gold;
    refreshThemeVars();
    state.scene?.setTheme(state.theme);
  }

  function renderPresets() {
    els.presets.innerHTML = '';
    for (const preset of PRESETS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'preset';
      btn.dataset.tree = preset.tree;
      btn.dataset.accent = preset.accent;
      btn.dataset.gold = preset.gold;
      btn.innerHTML = `<span class="preset-dot" style="--a:${preset.tree};--b:${preset.accent};--c:${preset.gold}"></span><span>${preset.name}</span>`;
      btn.addEventListener('click', () => setTheme(preset, true));
      els.presets.appendChild(btn);
    }
  }

  function syncBoxPreview() {
    state.scene?.setGiftBoxes(state.boxes.map((box, i) => ({ index: i })));
  }

  function boxFileLabel(box) {
    if (!box.file) return '选择图片 / 视频';
    return box.file.name;
  }

  function renderBoxes() {
    els.boxList.innerHTML = '';
    state.boxes.forEach((box, index) => {
      const row = document.createElement('div');
      row.className = 'box-card';
      row.dataset.uid = box.uid;

      const thumb = document.createElement(box.kind === 'image' && box.url ? 'img' : 'div');
      thumb.className = 'box-thumb' + (box.kind === 'image' && box.url ? '' : ' placeholder');
      if (box.kind === 'image' && box.url) {
        thumb.src = box.url;
        thumb.alt = '';
      } else if (box.kind === 'video') {
        thumb.textContent = '▶';
      } else {
        thumb.textContent = '✦';
      }

      const fields = document.createElement('div');
      fields.className = 'box-fields';
      const fileRow = document.createElement('div');
      fileRow.className = 'box-file';
      const fileLabel = document.createElement('label');
      fileLabel.htmlFor = `box-file-${box.uid}`;
      fileLabel.textContent = '上传';
      const fileInput = document.createElement('input');
      fileInput.id = `box-file-${box.uid}`;
      fileInput.type = 'file';
      fileInput.accept = 'image/*,video/*';
      const fileText = document.createElement('span');
      fileText.textContent = box.file ? box.file.name : '图片或视频';
      fileRow.append(fileLabel, fileInput, fileText);

      const caption = document.createElement('input');
      caption.className = 'box-caption';
      caption.type = 'text';
      caption.maxLength = 80;
      caption.placeholder = '这张礼物卡上写点什么…';
      caption.value = typeof box.caption === 'string' ? box.caption : '';

      fields.append(fileRow, caption);

      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'box-remove';
      remove.setAttribute('aria-label', '移除礼物盒');
      remove.textContent = '×';

      row.append(thumb, fields, remove);
      els.boxList.appendChild(row);

      fileInput.addEventListener('change', () => {
        const file = fileInput.files && fileInput.files[0];
        if (!file) return;
        const isImage = file.type.startsWith('image/');
        const isVideo = file.type.startsWith('video/');
        if (!isImage && !isVideo) { toast('只能放图片或视频'); fileInput.value = ''; return; }
        const limit = isImage ? MAX_IMAGE : MAX_VIDEO;
        if (file.size > limit) {
          toast(isImage ? '图片请小于 12MB' : '视频请小于 30MB');
          fileInput.value = '';
          return;
        }
        if (box.url) URL.revokeObjectURL(box.url);
        box.file = file;
        box.kind = isImage ? 'image' : 'video';
        box.url = URL.createObjectURL(file);
        renderBoxes();
        syncBoxPreview();
      });

      caption.addEventListener('input', () => { box.caption = caption.value; });
      remove.addEventListener('click', () => {
        if (box.url) URL.revokeObjectURL(box.url);
        state.boxes.splice(index, 1);
        renderBoxes();
        syncBoxPreview();
      });
    });
    els.addBox.disabled = state.boxes.length >= MAX_BOXES;
    els.addBox.style.opacity = state.boxes.length >= MAX_BOXES ? '0.35' : '';
    syncBoxPreview();
  }

  function addBox(rawCaption = '') {
    if (state.boxes.length >= MAX_BOXES) return;
    const caption = typeof rawCaption === 'string' ? rawCaption : '';
    state.boxes.push({
      uid: Math.random().toString(36).slice(2, 9),
      file: null,
      kind: 'text',
      caption,
      url: ''
    });
    renderBoxes();
  }

  function setMusic(file) {
    if (state.musicUrl) URL.revokeObjectURL(state.musicUrl);
    state.musicFile = file;
    state.musicUrl = file ? URL.createObjectURL(file) : '';
    if (file) {
      els.musicName.textContent = file.name;
      els.musicChip.classList.remove('hidden');
      els.musicRightsRow.classList.remove('hidden');
    } else {
      els.musicChip.classList.add('hidden');
      els.musicName.textContent = '';
      els.musicRightsRow.classList.add('hidden');
      els.musicRights.checked = false;
    }
  }

  function closeShare() {
    els.shareModal.classList.remove('show');
  }

  function openShare(card, link) {
    els.shareLink.value = link;
    els.qrBox.innerHTML = '';
    if (window.QRCode) {
      try {
        new window.QRCode(els.qrBox, {
          text: link,
          width: 112,
          height: 112,
          colorDark: '#07130e',
          colorLight: '#f8f2e3',
          correctLevel: window.QRCode.CorrectLevel.M
        });
      } catch (err) {
        els.qrBox.innerHTML = '<span style="font-size:7px;color:#21372c;text-align:center;line-height:1.6">QR<br>不可用</span>';
      }
    } else {
      els.qrBox.innerHTML = '<span style="font-size:7px;color:#21372c;text-align:center;line-height:1.6">QR<br>加载中</span>';
    }
    els.shareModal.classList.add('show');
  }

  async function copyLink() {
    const text = els.shareLink.value;
    try {
      await navigator.clipboard.writeText(text);
      toast('链接已复制');
    } catch (err) {
      els.shareLink.select();
      try { document.execCommand('copy'); toast('链接已复制'); }
      catch (e) { toast('请手动复制链接'); }
    }
  }

  async function publish() {
    if (state.publishing) return;
    if (state.musicFile && !els.musicRights.checked) {
      showPublishError('你选择了背景音乐。生成贺卡前，请先勾选音乐下方的版权确认：你拥有这首歌的使用权，且仅用于私人贺卡。\n\n公开分享请改用授权或免版权音乐。');
      return;
    }
    showPublish('正在整理祝福…');

    try {
      // 让浏览器先画出进度层，避免“点完没有任何反应”的错觉
      await new Promise(resolve => setTimeout(resolve, 280));
      const to = els.to.value.trim() || '你';
      const from = els.from.value.trim() || '一个想你的人';
      const message = els.message.value.trim() || '圣诞快乐。';
      const boxes = state.boxes.filter(box => box.file || String(box.caption || '').trim());
      const musicFile = state.musicFile;
      if (musicFile && musicFile.size > MAX_AUDIO) throw new Error('音乐文件超过 15MB，请换一首更小的音乐。');

      const id = createCardId();
      const media = [];
      const card = {
        version: 1,
        id,
        to,
        from,
        message,
        theme: { ...state.theme },
        musicKey: null,
        boxes: []
      };

      if (musicFile) {
        const key = `${id}:music`;
        card.musicKey = key;
        media.push({ key, blob: musicFile, type: musicFile.type });
      }

      boxes.forEach((box, index) => {
        if (box.file) {
          const key = `${id}:box:${index}`;
          media.push({ key, blob: box.file, type: box.file.type });
          card.boxes.push({ key, kind: box.kind, caption: String(box.caption || '').trim() });
        } else {
          card.boxes.push({ key: null, kind: 'text', caption: String(box.caption || '').trim() });
        }
      });

      const totalBytes = media.reduce((sum, item) => sum + (item.blob?.size || 0), 0);
      setPublishStatus(media.length
        ? `正在保存 ${media.length} 个素材 · ${(totalBytes / 1024 / 1024).toFixed(1)}MB…`
        : '正在写入贺卡…');

      await withTimeout(saveCard(card, media), 20000, '保存超时了。请关闭其他卡片页面后重试。');
      setPublishStatus('正在生成分享链接…');

      const url = new URL(location.href);
      url.search = '';
      url.hash = '';
      url.searchParams.set('c', id);
      state.lastCard = card;

      hidePublish();
      openShare(card, url.toString());
    } catch (err) {
      console.error('[AURORA] publish failed', err);
      hidePublish();
      let msg = '浏览器本地保存失败。请确认没有使用无痕模式，并换用 Chrome / Edge 再试。';
      if (err?.name === 'QuotaExceededError' || /quota/i.test(msg)) {
        msg = '浏览器本地存储空间不足。请减少视频大小，或清理浏览器存储后再试。';
      } else if (err?.name === 'TimeoutError') {
        msg = '保存等待超时了。请关闭其他贺卡页面，或换用 Chrome / Edge 后重试。';
      } else if (err?.name === 'SecurityError' || !window.indexedDB) {
        msg = '当前浏览器禁止了本地存储。请关闭无痕模式，或换用 Chrome / Edge。';
      }
      const tech = err?.message ? `\n\n技术信息：${err.message}` : '';
      showPublishError(`${msg}${tech}\n\n如果反复失败，请把浏览器控制台的红色报错发给我。`);
    } finally {
      if (state.publishing) hidePublish();
      if (els.publishBtn) {
        els.publishBtn.disabled = false;
        const label = els.publishBtn.querySelector('span');
        if (label) label.textContent = '生成贺卡';
      }
    }
  }

  els.colorTree.addEventListener('input', () => setTheme({ ...state.theme, tree: els.colorTree.value }));
  els.colorAccent.addEventListener('input', () => setTheme({ ...state.theme, accent: els.colorAccent.value }));
  els.colorGold.addEventListener('input', () => setTheme({ ...state.theme, gold: els.colorGold.value }));
  els.message.addEventListener('input', () => { els.messageCount.textContent = String(els.message.value.length); });
  els.addBox.addEventListener('click', () => addBox());
  els.musicInput.addEventListener('change', () => {
    const file = els.musicInput.files && els.musicInput.files[0];
    if (!file) return;
    if (!file.type.startsWith('audio/')) { toast('请选择音频文件'); els.musicInput.value = ''; return; }
    if (file.size > MAX_AUDIO) { toast('音乐请小于 15MB'); els.musicInput.value = ''; return; }
    setMusic(file);
  });
  els.musicRemove.addEventListener('click', () => { setMusic(null); els.musicInput.value = ''; });
  els.form.addEventListener('submit', e => { e.preventDefault(); publish(); });
  els.copyLink.addEventListener('click', copyLink);
  els.openCard.addEventListener('click', () => { if (state.lastCard) location.href = els.shareLink.value; });
  els.shareNative.addEventListener('click', async () => {
    const link = els.shareLink.value;
    if (navigator.share) {
      try { await navigator.share({ title: 'AURORA NOËL · 一张星屑贺卡', text: '送你一棵会从贺卡里长出来的圣诞树。', url: link }); }
      catch (err) {}
    } else {
      copyLink();
    }
  });
  els.shareModal.addEventListener('click', e => {
    if (e.target.closest('[data-close-share]')) closeShare();
  });
  els.publishError.addEventListener('click', e => {
    if (e.target.closest('[data-close-publish-error]')) hidePublishError();
  });
  els.publishRetry.addEventListener('click', () => {
    hidePublishError();
    publish();
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') { closeShare(); hidePublishError(); }
  });

  renderPresets();
  setTheme(DEFAULT_THEME);
  els.messageCount.textContent = String(els.message.value.length);
  renderBoxes();
  // 预置一个礼物盒，打开编辑器就有可玩的 DEMO
  addBox('一份小小的圣诞礼物。');

  state.scene = new TreeScene(document.getElementById('editor-preview'), {
    mode: 'preview',
    theme: state.theme
  });
  syncBoxPreview();

  els.publishBtn = $('publish-btn');

  window.addEventListener('beforeunload', () => state.scene?.dispose());
  return {
    state,
    publish,
    setTheme,
    toast
  };
}
