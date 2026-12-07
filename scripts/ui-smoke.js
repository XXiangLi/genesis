/**
 * Browser smoke test using only Node built-ins + a locally installed Chrome.
 *
 *   npm run smoke
 *
 * Starts the Genesis server, launches headless Chrome, drives the real UI via
 * the Chrome DevTools Protocol, checks controls and exports, and saves a
 * screenshot. Requires Node 22+ for the global WebSocket.
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

if (typeof WebSocket !== 'function') {
  console.error('This smoke test needs Node 22+ (global WebSocket).');
  process.exit(2);
}

const ROOT = resolve(new URL('..', import.meta.url).pathname);
const resultsDir = join(ROOT, 'results');
mkdirSync(resultsDir, { recursive: true });
const port = 4300 + Math.floor(Math.random() * 200);
const debugPort = 9500 + Math.floor(Math.random() * 200);
const profileDir = mkdtempSync(join(tmpdir(), 'genesis-smoke-'));
const downloadDir = join(profileDir, 'downloads');
mkdirSync(downloadDir, { recursive: true });
const sleep = (ms) => new Promise((resolvePromise) => setTimeout(resolvePromise, ms));

const chromeCandidates = [
  process.env.CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
].filter(Boolean);
const chromePath = chromeCandidates.find((candidate) => existsSync(candidate));
if (!chromePath) {
  console.error('No Chrome/Chromium found. Set CHROME_PATH to run the browser smoke test.');
  process.exit(2);
}

let server;
let chrome;
let ws;
const cleanup = () => {
  try { ws?.close(); } catch {}
  try { chrome?.kill('SIGTERM'); } catch {}
  try { server?.kill('SIGTERM'); } catch {}
  try { chrome?.kill('SIGKILL'); } catch {}
  try { rmSync(profileDir, { recursive: true, force: true }); } catch {}
};
process.on('exit', cleanup);
process.on('SIGINT', () => { cleanup(); process.exit(130); });

async function waitFor(fn, timeoutMs, label) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const value = await fn();
      if (value) return value;
    } catch {}
    await sleep(150);
  }
  throw new Error(`Timed out waiting for ${label}`);
}

try {
  server = spawn(process.execPath, [join(ROOT, 'server.js')], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let serverError = '';
  server.stderr.on('data', (chunk) => { serverError += chunk.toString(); });
  await waitFor(async () => {
    const res = await fetch(`http://127.0.0.1:${port}/health`);
    return res.ok;
  }, 10000, 'Genesis server');
  console.log(`[smoke] server ready at http://127.0.0.1:${port}`);

  chrome = spawn(chromePath, [
    '--headless=new',
    '--no-sandbox',
    '--disable-gpu',
    '--disable-software-rasterizer',
    '--hide-scrollbars',
    '--mute-audio',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-background-networking',
    '--disable-sync',
    `--user-data-dir=${profileDir}`,
    `--remote-debugging-port=${debugPort}`,
    '--window-size=1440,900',
    `http://127.0.0.1:${port}/`,
  ], { stdio: ['ignore', 'ignore', 'ignore'] });

  const targets = await waitFor(async () => {
    const res = await fetch(`http://127.0.0.1:${debugPort}/json`);
    const rows = await res.json();
    return rows.find((row) => row.type === 'page') ? rows : null;
  }, 20000, 'Chrome DevTools target');
  const page = targets.find((row) => row.type === 'page');
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolvePromise, reject) => {
    ws.onopen = resolvePromise;
    ws.onerror = reject;
  });

  let nextId = 0;
  const pending = new Map();
  const consoleErrors = [];
  ws.onmessage = (event) => {
    const message = JSON.parse(event.data);
    if (message.id && pending.has(message.id)) {
      pending.get(message.id)(message);
      pending.delete(message.id);
    } else if (message.method === 'Runtime.exceptionThrown') {
      consoleErrors.push(message.params.exceptionDetails.exception?.description || message.params.exceptionDetails.text);
    } else if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') {
      consoleErrors.push(message.params.args.map((arg) => arg.value || arg.description || '').join(' '));
    }
  };
  const send = (method, params = {}) => new Promise((resolvePromise) => {
    const id = ++nextId;
    pending.set(id, resolvePromise);
    ws.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async (expression, awaitPromise = false) => {
    const response = await send('Runtime.evaluate', {
      expression,
      awaitPromise,
      returnByValue: true,
      userGesture: true,
    });
    if (response.result?.exceptionDetails) {
      throw new Error(response.result.exceptionDetails.exception?.description
        || response.result.exceptionDetails.text);
    }
    return response.result?.result?.value;
  };

  await send('Runtime.enable');
  await send('Page.enable');
  await send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: downloadDir });
  await send('Emulation.setDeviceMetricsOverride', {
    width: 1440, height: 900, deviceScaleFactor: 1, mobile: false,
  });

  await waitFor(() => evaluate('window.__GENESIS_READY__ === true'), 15000, 'app boot');
  const initial = JSON.parse(await evaluate(`JSON.stringify({
    errors: window.__GENESIS_ERRORS__,
    day: window.GENESIS.state.day,
    population: window.GENESIS.state.stats.population,
    canvas: (() => { const c = document.querySelector('#world-canvas'); const r = c.getBoundingClientRect(); return { w: r.width, h: r.height }; })(),
    chart: (() => { const c = document.querySelector('#pop-chart'); const r = c.getBoundingClientRect(); return { w: r.width, h: r.height }; })()
  })`));
  assert.deepEqual(initial.errors, []);
  assert.equal(initial.population, 100);
  assert.ok(initial.canvas.w > 400 && initial.canvas.h > 250, 'world canvas should be laid out');
  assert.ok(initial.chart.w > 100 && initial.chart.h > 80, 'chart should be laid out');
  console.log('[smoke] boot: canvas and chart mounted, zero runtime errors');

  await sleep(1200);
  const runningDay = await evaluate('window.GENESIS.state.day');
  assert.ok(runningDay > 0, 'simulation should advance while running');
  console.log(`[smoke] realtime loop advanced to cycle ${runningDay}`);

  const layer = await evaluate(`(() => {
    document.querySelector('[data-layer="resource"]').click();
    return document.querySelector('#layer-tabs .active').dataset.layer;
  })()`);
  assert.equal(layer, 'resource');
  console.log('[smoke] map layer switch works');

  const speedActive = await evaluate(`(() => {
    document.querySelector('[data-speed="4"]').click();
    const active = document.querySelector('#speed-switch .active')?.dataset.speed;
    document.querySelector('[data-speed="2"]').click();
    return active;
  })()`);
  assert.equal(speedActive, '4');
  console.log('[smoke] speed switch works');

  const pausedDay = await evaluate(`(() => {
    document.querySelector('#play-toggle').click();
    return window.GENESIS.sim.day;
  })()`);
  await sleep(600);
  const pausedDayAfter = await evaluate('window.GENESIS.sim.day');
  assert.equal(pausedDayAfter, pausedDay, 'paused simulation must not advance');
  assert.equal(await evaluate(`document.querySelector('#run-state').textContent`), '已暂停');
  console.log('[smoke] pause freezes the world');

  const advanced = JSON.parse(await evaluate(`(() => {
    window.GENESIS.step(40);
    return JSON.stringify({ day: window.GENESIS.state.day, pop: window.GENESIS.state.stats.population });
  })()`));
  assert.ok(advanced.day >= pausedDay + 40);
  console.log(`[smoke] manual advance -> cycle ${advanced.day}, population ${advanced.pop}`);

  const agent = JSON.parse(await evaluate(`(() => {
    const a = [...window.GENESIS.state.agents].sort((x, y) => y.wealth - x.wealth)[0];
    window.GENESIS.select(a.id);
    return JSON.stringify({ id: a.id, name: a.name });
  })()`));
  await sleep(250);
  assert.equal(await evaluate(`document.querySelector('#inspector').classList.contains('open')`), true);
  const inspectorText = await evaluate(`document.querySelector('#inspector-content').innerText`);
  assert.ok(inspectorText.includes(agent.name));
  assert.ok(inspectorText.includes('决策来源'));
  assert.ok(inspectorText.includes('LLM 0%'));
  console.log(`[smoke] inspector opened for ${agent.name} with decision provenance`);

  const intervention = JSON.parse(await evaluate(`(async () => {
    const sim = window.GENESIS.sim;
    const foodBefore = sim.world.resourceTotals().totals.food;
    window.GENESIS.grant('food', 300);
    const foodAfter = sim.world.resourceTotals().totals.food;
    const popBefore = sim.metrics.population;
    window.GENESIS.spawn(3);
    await new Promise((resolve) => setTimeout(resolve, 300));
    return JSON.stringify({
      foodAdded: foodAfter - foodBefore,
      popBefore,
      popAfterSpawn: sim.metrics.population,
      statePop: window.GENESIS.state.stats.population,
    });
  })()`, true));
  assert.ok(intervention.foodAdded > 250);
  assert.equal(intervention.popAfterSpawn, intervention.popBefore + 3);
  console.log('[smoke] god-mode resource injection and immigration update the live state');

  const exported = await evaluate(`(() => {
    const data = window.GENESIS.exportData();
    return JSON.stringify({
      length: JSON.stringify(data).length,
      format: data.format,
      agents: data.agents.length,
      history: data.history.length,
      llm: data.modelNotes.llmDriven.length,
    });
  })()`);
  const exportInfo = JSON.parse(exported);
  assert.equal(exportInfo.format, 'genesis-experiment');
  assert.ok(exportInfo.agents >= 100);
  assert.ok(exportInfo.history > 1);
  assert.equal(exportInfo.llm, 0);
  assert.ok(exportInfo.length > 10000);
  console.log(`[smoke] experiment export serialises ${exportInfo.agents} agents / ${exportInfo.history} metric rows`);

  await evaluate(`document.querySelector('#export-data').click(); true`);
  const downloaded = await waitFor(() => {
    const files = readdirSync(downloadDir).filter((name) => name.endsWith('.json'));
    return files.length ? files : null;
  }, 10000, 'downloaded experiment JSON');
  const downloadPath = join(downloadDir, downloaded[0]);
  const downloadedPayload = JSON.parse(readFileSync(downloadPath, 'utf8'));
  assert.equal(downloadedPayload.format, 'genesis-experiment');
  assert.ok(downloadedPayload.agents.length >= 100);
  console.log(`[smoke] real browser download verified: ${downloaded[0]} (${(readFileSync(downloadPath).length / 1024).toFixed(0)} KB)`);

  const reset = JSON.parse(await evaluate(`(() => {
    window.GENESIS.reset('ui-smoke-seed');
    return JSON.stringify({ day: window.GENESIS.state.day, pop: window.GENESIS.state.stats.population });
  })()`));
  assert.equal(reset.day, 0);
  assert.equal(reset.pop, 100);
  console.log('[smoke] deterministic reset works');

  await evaluate(`(() => {
    document.querySelector('[data-layer="civilization"]').click();
    window.GENESIS.step(30);
    window.GENESIS.pause();
    return true;
  })()`);
  await sleep(1200);
  const screenshot = await send('Page.captureScreenshot', { format: 'png' });
  const screenshotPath = join(resultsDir, 'ui-smoke.png');
  writeFileSync(screenshotPath, Buffer.from(screenshot.result.data, 'base64'));
  console.log(`[smoke] screenshot saved to ${screenshotPath}`);

  const finalErrors = await evaluate('JSON.stringify(window.__GENESIS_ERRORS__)');
  assert.deepEqual(JSON.parse(finalErrors), []);
  assert.deepEqual(consoleErrors, []);
  console.log('[smoke] PASS — no page errors, all interactions verified');
} catch (error) {
  console.error('[smoke] FAIL:', error?.stack || error);
  process.exitCode = 1;
} finally {
  cleanup();
  await sleep(300);
}
