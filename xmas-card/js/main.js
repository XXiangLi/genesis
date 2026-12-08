import { initEditor } from './editor.js?v=20261208-30';
import { initViewer } from './viewer.js?v=20261208-30';
import { getCard, getMedia } from './store.js?v=20261208-30';

const params = new URLSearchParams(location.search);
const boot = document.getElementById('boot');

function hideBoot(delay = 200) {
  setTimeout(() => boot && boot.classList.add('hide'), delay);
}

function showError(title, body) {
  boot?.classList.add('hide');
  document.getElementById('error-title').textContent = title;
  document.getElementById('error-body').textContent = body;
  document.getElementById('error-screen').classList.remove('hidden');
}

function svgBlob(label, bg, fg) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="700" viewBox="0 0 900 700">
    <defs><radialGradient id="g" cx="50%" cy="35%" r="75%"><stop offset="0" stop-color="${bg}" stop-opacity=".95"/><stop offset="1" stop-color="#020504"/></radialGradient></defs>
    <rect width="900" height="700" fill="url(#g)"/>
    <g fill="none" stroke="${fg}" stroke-opacity=".5"><circle cx="450" cy="320" r="178"/><circle cx="450" cy="320" r="220"/></g>
    <text x="450" y="332" text-anchor="middle" fill="${fg}" font-family="Georgia,serif" font-size="42" font-style="italic">${label}</text>
    <text x="450" y="382" text-anchor="middle" fill="#fff2d0" opacity=".45" font-family="Arial,sans-serif" font-size="13" letter-spacing="8">A LITTLE GIFT</text>
    <g fill="${fg}" opacity=".8"><circle cx="450" cy="160" r="3"/><circle cx="280" cy="420" r="2"/><circle cx="640" cy="440" r="2"/></g>
  </svg>`;
  return new Blob([svg], { type: 'image/svg+xml' });
}

function demoCard() {
  const gold = '#ffc95e';
  const accent = '#ff5a6e';
  const media = new Map([
    ['demo:g1', svgBlob('Meet me under the mistletoe', '#0b3f2b', gold)],
    ['demo:g2', svgBlob('A little secret for you', '#4a101a', accent)],
    ['demo:g3', svgBlob('See you very soon', '#132b44', '#8fe8ff')]
  ]);
  return {
    card: {
      id: 'demo',
      to: '你',
      from: '一个想你的人',
      message: '愿这个冬天的每一颗星，都替我把祝福送到你身边。\n圣诞快乐。',
      theme: { tree: '#17c978', accent: '#ff3b4e', gold: '#ffc95e' },
      musicKey: null,
      boxes: [
        { key: 'demo:g1', kind: 'image', caption: '第一份礼物：今年也要一起看雪。' },
        { key: 'demo:g2', kind: 'image', caption: '第二份礼物：一个只有你懂的暗号。' },
        { key: 'demo:g3', kind: 'image', caption: '第三份礼物：等春天见面。' }
      ]
    },
    media
  };
}

async function start() {
  if (params.get('demo') === '1') {
    const demo = demoCard();
    document.getElementById('editor-view').classList.add('hidden');
    document.getElementById('card-view').classList.remove('hidden');
    try {
      const viewer = initViewer(demo.card, demo.media);
      window.__CARD_VIEWER__ = viewer;
      hideBoot(100);
    } catch (err) {
      console.error(err);
      showError('这张贺卡暂时打不开', '当前浏览器无法初始化 3D 星屑。请换用 Chrome / Edge 再试。');
    }
    return;
  }

  const id = params.get('c');
  if (id) {
    document.getElementById('editor-view').classList.add('hidden');
    document.getElementById('card-view').classList.remove('hidden');
    try {
      const card = await getCard(id);
      if (!card) {
        showError('这张贺卡没有找到', '当前是本地原型：贺卡和媒体只保存在创建它的浏览器里。要发给朋友，需要先接入云端短链。');
        hideBoot(100);
        return;
      }
      const media = new Map();
      const keys = [];
      if (card.musicKey) keys.push(card.musicKey);
      for (const box of card.boxes || []) if (box.key) keys.push(box.key);
      for (const key of keys) {
        const blob = await getMedia(key);
        if (blob) media.set(key, blob);
      }
      const viewer = initViewer(card, media);
      window.__CARD_VIEWER__ = viewer;
      hideBoot(100);
    } catch (err) {
      console.error(err);
      showError('这张贺卡暂时打不开', '浏览器存储不可用，或贺卡数据损坏。请回到编辑器重新生成。');
      hideBoot(100);
    }
    return;
  }

  document.getElementById('card-view').classList.add('hidden');
  document.getElementById('editor-view').classList.remove('hidden');
  try {
    const editor = initEditor();
    window.__CARD_EDITOR__ = editor;
    hideBoot(250);
  } catch (err) {
    console.error(err);
    showError('编辑器初始化失败', '当前浏览器无法初始化 3D 场景。请换用 Chrome / Edge，并确认网络可以加载 CDN。');
  }
}

start();
