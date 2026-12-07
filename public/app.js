import { Simulation } from '/src/simulation.js';
import { GOODS, OCCUPATIONS, TRAITS, SKILLS } from '/src/config.js';
import { WorldRenderer, MiniChart, drawSparkline } from '/renderers.js';

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const BASE_TPS = 2;
const SPEEDS = { 1: 1, 2: 2, 4: 4, 8: 8 };
const EVENT_LABELS = {
  system: '系统',
  birth: '新生',
  death: '离世',
  organization: '组织',
  bond: '伴侣',
  conflict: '冲突',
  climate: '气候',
  god: '神谕',
  migration: '迁徙',
};
const WEATHER_NAMES = ['温带季风', '湿润季风', '干燥信风', '寒冷高压'];
const LAYER_LABELS = {
  civilization: '文明',
  resource: '资源',
  wealth: '财富',
  social: '社会',
};

const safe = (value) => String(value ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

function fmtInt(value) {
  return Math.round(value).toLocaleString('zh-CN');
}

function fmtCompact(value) {
  if (!Number.isFinite(value)) return '0';
  if (Math.abs(value) >= 1000000) return `${(value / 1000000).toFixed(1)}m`;
  if (Math.abs(value) >= 10000) return `${(value / 1000).toFixed(1)}k`;
  return fmtInt(value);
}

function fmtMoney(value) {
  if (!Number.isFinite(value)) return '0';
  if (Math.abs(value) >= 10000) return `${(value / 1000).toFixed(1)}k`;
  if (Math.abs(value) >= 100) return Math.round(value).toString();
  return value.toFixed(1);
}

function fmtPrice(value) {
  if (!Number.isFinite(value)) return '0.00';
  if (value >= 100) return value.toFixed(0);
  return value.toFixed(2);
}

function pct(value) {
  return `${Math.round((Number(value) || 0) * 100)}%`;
}

function signed(value, digits = 1) {
  const v = Number(value) || 0;
  return `${v > 0 ? '+' : ''}${v.toFixed(digits)}`;
}

function escapeClass(value) {
  return String(value).replace(/[^a-z0-9_-]/gi, '');
}

class GenesisApp {
  constructor() {
    this.speed = 2;
    this.paused = false;
    this.layer = 'civilization';
    this.selectedId = null;
    this.view = null;
    this.lastUIUpdate = 0;
    this.lastChartUpdate = 0;
    this.lastInspectorUpdate = 0;
    this.lastMapUpdate = 0;
    this.lastEventSignature = '';
    this.lastInspectorId = null;
    this.accumulator = 0;
    this.lastFrame = performance.now();
    this.frame = 0;
    this.currentTab = 'civilization';
    this.populationReference = null;
    this.seed = 'genesis-04';
    this.toastTimer = null;
    this.bootError = null;

    this.mapRenderer = new WorldRenderer($('#world-canvas'));
    this.popChart = new MiniChart($('#pop-chart'));
    this.gdpChart = new MiniChart($('#gdp-chart'));
    this.priceChart = new MiniChart($('#price-chart'));

    this.sim = new Simulation({ seed: this.seed });
    this.view = this.sim.getView(this.layer);
    this.mapRenderer.setView(this.view);
    this.bindEvents();
    this.applyInitialControls();
    this.updateAll(true);
    this.lastFrame = performance.now();
    requestAnimationFrame((time) => this.loop(time));
    requestAnimationFrame(() => {
      document.body.classList.add('ready');
      window.__GENESIS_READY__ = true;
    });

  }

  applyInitialControls() {
    const world = this.sim.world;
    $('#seed-input').value = this.seed;
    this.setSlider('rain-slider', 'rain-value', Math.round(world.rainfall * 100), `${Math.round(world.rainfall * 100)}%`);
    this.setSlider('temp-slider', 'temp-value', Math.round(world.temperature * 100), `${Math.round(world.temperature * 100)}%`);
    this.setSlider('abundance-slider', 'abundance-value', Math.round(world.abundance * 100), `${world.abundance.toFixed(2)}×`);
    this.setSpeedUI();
  }

  setSlider(inputId, outputId, value, text) {
    const input = $(`#${inputId}`);
    const output = $(`#${outputId}`);
    if (!input || !output) return;
    input.value = value;
    output.textContent = text;
    input.style.setProperty('--fill', `${((Number(value) - Number(input.min)) / (Number(input.max) - Number(input.min))) * 100}%`);
  }

  bindEvents() {
    $('#play-toggle').addEventListener('click', () => this.setPaused(!this.paused));
    $('#speed-switch').addEventListener('click', (event) => {
      const button = event.target.closest('button[data-speed]');
      if (!button) return;
      this.setPaused(false);
      this.setSpeed(Number(button.dataset.speed));
    });

    $('#layer-tabs').addEventListener('click', (event) => {
      const button = event.target.closest('button[data-layer]');
      if (!button) return;
      this.setLayer(button.dataset.layer);
    });

    $('#rain-slider').addEventListener('input', (event) => {
      const value = Number(event.target.value);
      $('#rain-value').textContent = `${value}%`;
      event.target.style.setProperty('--fill', `${value / 1.5}%`);
    });
    $('#rain-slider').addEventListener('change', (event) => {
      const value = Number(event.target.value) / 100;
      this.sim.setClimate({ rainfall: value });
      this.forceRefresh();
      this.toast(`降雨量调整为 ${Math.round(value * 100)}%`);
    });
    $('#temp-slider').addEventListener('input', (event) => {
      const value = Number(event.target.value);
      $('#temp-value').textContent = `${value}%`;
      event.target.style.setProperty('--fill', `${value}%`);
    });
    $('#temp-slider').addEventListener('change', (event) => {
      const value = Number(event.target.value) / 100;
      this.sim.setClimate({ temperature: value });
      this.forceRefresh();
      this.toast(`温度调整为 ${Math.round(value * 100)}%`);
    });
    $('#abundance-slider').addEventListener('input', (event) => {
      const value = Number(event.target.value) / 100;
      $('#abundance-value').textContent = `${value.toFixed(2)}×`;
      event.target.style.setProperty('--fill', `${((Number(event.target.value) - 30) / 170) * 100}%`);
    });
    $('#abundance-slider').addEventListener('change', (event) => {
      const value = Number(event.target.value) / 100;
      this.sim.setClimate({ abundance: value });
      this.forceRefresh();
      this.toast(`资源再生倍率调整为 ${value.toFixed(2)}×`);
    });

    $$('.inject-button').forEach((button) => {
      button.addEventListener('click', () => {
        const resource = button.dataset.inject;
        const amount = Number(button.dataset.amount);
        const actual = this.sim.injectResource(resource, amount);
        this.forceRefresh();
        this.toast(`注入 ${GOODS[resource].label} ${actual.toFixed(0)} 单位`);
      });
    });
    $$('.shock-button').forEach((button) => {
      button.addEventListener('click', () => this.triggerShock(button.dataset.shock));
    });
    $('#spawn-agents').addEventListener('click', () => {
      const created = this.sim.spawnAgents(5);
      this.forceRefresh();
      this.toast(created.length ? `引入 ${created.length} 名新居民` : '世界人口已达配置上限');
    });

    $('#random-seed').addEventListener('click', () => {
      const nextSeed = this.randomSeed();
      $('#seed-input').value = nextSeed;
      this.reset(nextSeed);
    });
    $('#reset-world').addEventListener('click', () => this.resetFromInput());
    $('#seed-input').addEventListener('keydown', (event) => {
      if (event.key === 'Enter') this.resetFromInput();
    });
    $('#export-data').addEventListener('click', () => this.exportExperiment());

    $('#open-model').addEventListener('click', () => this.openModal());
    $('#close-model').addEventListener('click', () => this.closeModal());
    $('#model-modal').addEventListener('click', (event) => {
      if (event.target === $('#model-modal')) this.closeModal();
    });
    $('#modal-reset').addEventListener('click', () => {
      this.closeModal();
      this.resetFromInput();
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        this.closeModal();
        if (this.selectedId) this.selectAgent(null);
      }
      if (event.code === 'Space' && !['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) {
        event.preventDefault();
        this.setPaused(!this.paused);
      }
    });

    const canvas = $('#world-canvas');
    const wrap = $('#map-wrap');
    const tooltip = $('#map-tooltip');
    canvas.addEventListener('mousemove', (event) => {
      if (!this.view) return;
      const agent = this.mapRenderer.hitTest(event.clientX, event.clientY);
      this.mapRenderer.setHovered(agent?.id ?? null);
      if (agent) {
        const rect = wrap.getBoundingClientRect();
        tooltip.style.left = `${event.clientX - rect.left}px`;
        tooltip.style.top = `${event.clientY - rect.top}px`;
        tooltip.innerHTML = `
          <div class="tooltip-name">${safe(agent.name)}<em>${safe(agent.id)}</em></div>
          <div class="tooltip-meta">${safe(agent.occupationLabel)}${agent.orgName ? ` · ${safe(agent.orgName)}` : ''}</div>
          <div class="tooltip-stats">
            <span>财富</span>${fmtMoney(agent.wealth)}
            <span>健康</span>${Math.round(agent.health)}
            <span>年龄</span>${Math.round(agent.age)}
          </div>`;
        tooltip.classList.add('visible');
      } else {
        tooltip.classList.remove('visible');
      }
    });
    canvas.addEventListener('mouseleave', () => {
      this.mapRenderer.setHovered(null);
      tooltip.classList.remove('visible');
    });
    canvas.addEventListener('click', (event) => {
      if (!this.view) return;
      const agent = this.mapRenderer.hitTest(event.clientX, event.clientY);
      this.selectAgent(agent?.id ?? null);
    });

    $('#inspector-content').addEventListener('click', (event) => {
      if (event.target.closest('[data-close-inspector]')) {
        this.selectAgent(null);
        return;
      }
      const relative = event.target.closest('[data-relative-id]');
      if (relative) this.selectAgent(relative.dataset.relativeId);
    });
  }

  randomSeed() {
    const words = ['aurora', 'river', 'ember', 'tide', 'moss', 'orbit', 'delta', 'lumen', 'stone', 'echo'];
    const word = words[Math.floor(Math.random() * words.length)];
    return `${word}-${Math.random().toString(36).slice(2, 7)}`;
  }

  resetFromInput() {
    const seed = ($('#seed-input').value || '').trim() || this.randomSeed();
    this.reset(seed);
  }

  reset(seed) {
    const value = String(seed || this.randomSeed()).trim().slice(0, 64);
    $('#seed-input').value = value;
    this.seed = value;
    this.sim = new Simulation({ seed: value });
    this.selectedId = null;
    this.lastEventSignature = '';
    this.lastInspectorId = null;
    this.view = this.sim.getView(this.layer);
    this.mapRenderer.setSelected(null);
    this.mapRenderer.setView(this.view);
    this.applyInitialControls();
    this.forceRefresh();
    this.closeInspector();
    this.toast(`新的世界已生成 · ${value}`);
  }

  setPaused(paused) {
    this.paused = paused;
    this.sim.running = !paused;
    this.updateStatus();
    if (!paused) this.lastFrame = performance.now();
  }

  setSpeed(speed) {
    const numeric = [1, 2, 4, 8].includes(Number(speed)) ? Number(speed) : 2;
    this.speed = numeric;
    this.setSpeedUI();
  }

  setSpeedUI() {
    $$('#speed-switch button').forEach((button) => {
      button.classList.toggle('active', Number(button.dataset.speed) === this.speed);
    });
  }

  setLayer(layer) {
    if (!LAYER_LABELS[layer]) return;
    this.layer = layer;
    this.mapRenderer.setLayer(layer);
    $$('#layer-tabs button').forEach((button) => {
      button.classList.toggle('active', button.dataset.layer === layer);
    });
    this.view = this.sim.getView(layer);
    this.mapRenderer.setView(this.view);
    this.updateMap(this.view);
    this.drawMap(true);
  }

  triggerShock(type) {
    if (type === 'plague') {
      const result = this.sim.triggerDisaster('plague');
      this.forceRefresh();
      this.toast(`疫病感染 ${result.infected} 人 · ${result.died} 人死亡`);
      return;
    }
    const labels = { drought: '旱季', bloom: '丰饶季', storm: '风暴季' };
    this.sim.triggerDisaster(type, 28);
    this.forceRefresh();
    this.toast(`已触发 ${labels[type] || type}`);
  }

  selectAgent(id) {
    this.selectedId = id;
    this.mapRenderer.setSelected(id);
    this.lastInspectorId = null;
    if (id) {
      const agent = this.sim.getAgentDetail(id);
      if (agent) {
        this.renderInspector(agent);
        $('#inspector').classList.add('open');
        $('#inspector').setAttribute('aria-hidden', 'false');
        this.lastInspectorUpdate = performance.now();
      }
    } else {
      this.closeInspector();
    }
    this.drawMap(true);
  }

  closeInspector() {
    this.selectedId = null;
    this.mapRenderer.setSelected(null);
    $('#inspector').classList.remove('open');
    $('#inspector').setAttribute('aria-hidden', 'true');
  }

  openModal() {
    $('#model-modal').classList.add('open');
    $('#model-modal').setAttribute('aria-hidden', 'false');
  }

  closeModal() {
    $('#model-modal').classList.remove('open');
    $('#model-modal').setAttribute('aria-hidden', 'true');
  }

  toast(text) {
    const el = $('#toast');
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
  }

  exportExperiment() {
    try {
      const payload = this.sim.exportExperiment();
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const seedSlug = this.seed.replace(/^genesis-/, '');
      a.download = `genesis-${seedSlug}-day-${this.sim.day}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 3000);
      this.toast(`实验已导出 · ${this.sim.day} 周期 · ${payload.agents.length} 份档案`);
    } catch (error) {
      this.reportError(error);
      this.toast('导出失败，请查看控制台');
    }
  }

  loop(time) {
    const dt = Math.min(0.3, (time - this.lastFrame) / 1000);
    this.lastFrame = time;
    if (!this.paused) {
      this.accumulator += dt * BASE_TPS * this.speed;
      let steps = 0;
      const maxSteps = 24;
      while (this.accumulator >= 1 && steps < maxSteps) {
        this.accumulator -= 1;
        try {
          this.sim.step();
        } catch (error) {
          this.reportError(error);
          this.setPaused(true);
          this.toast('模拟遇到错误，已暂停');
          break;
        }
        steps += 1;
      }
    }

    if (time - this.lastUIUpdate > 240) {
      this.lastUIUpdate = time;
      this.refreshView();
    }
    if (time - this.lastMapUpdate > 80) {
      this.lastMapUpdate = time;
      this.drawMap();
    }
    if (time - this.lastInspectorUpdate > 520 && this.selectedId) {
      this.lastInspectorUpdate = time;
      this.refreshInspector();
    }
    requestAnimationFrame((next) => this.loop(next));
  }

  refreshView() {
    this.view = this.sim.getView(this.layer);
    this.mapRenderer.setView(this.view);
    this.updateAll(false);
  }

  forceRefresh() {
    this.view = this.sim.getView(this.layer);
    this.mapRenderer.setView(this.view);
    this.updateAll(true);
    this.lastUIUpdate = performance.now();
  }

  updateAll(force) {
    if (!this.view) return;
    this.updateStatus();
    this.updateTopbar();
    this.updateKpis();
    this.updateWealth();
    this.updateSociety();
    this.updateMarket();
    this.updateOrganizations();
    this.updateEvents(force);
    this.updateMap();
    if (force || performance.now() - this.lastChartUpdate > 900) {
      this.lastChartUpdate = performance.now();
      this.drawCharts();
    }
  }

  updateStatus() {
    const label = $('#run-state');
    label.textContent = this.paused ? '已暂停' : '运行中';
    $('.live-indicator').classList.toggle('paused', this.paused);
    const use = $('#play-icon-use');
    if (use) use.setAttribute('href', this.paused ? '#i-play' : '#i-pause');
    $('#play-toggle').setAttribute('aria-label', this.paused ? '继续' : '暂停');
  }

  updateTopbar() {
    const view = this.view;
    const day = view.day;
    $('#day-number').textContent = String(day).padStart(4, '0');
    const season = view.world.season;
    $('#season-label').textContent = `${season.name} · 第 ${season.year} 年`;
    const productivity = Math.max(0, Math.min(2, view.world.climateProductivity));
    $('#rain-mini').textContent = `${Math.round(view.world.rainfall * 100)}%`;
    $('#temp-mini').textContent = `${Math.round(view.world.temperature * 100)}%`;
    $('#productivity-value').textContent = Math.round(productivity * 100);
    $('#productivity-bar').style.width = `${Math.min(100, productivity * 85)}%`;
    const shock = view.world.shock;
    const weatherHud = $('#weather-hud');
    if (shock) {
      $('#weather-name').textContent = shock.label;
      $('#weather-meta').textContent = `${shock.context === 'god' ? '神谕干预' : '自然波动'} · ${Math.max(0, shock.until - day)} 周期`;
      weatherHud.classList.add('shock');
      $('#shock-readout').classList.add('active');
      $('#shock-readout').innerHTML = `<span class="status-pip"></span><span>${safe(shock.label)}进行中 · 还剩 ${Math.max(0, shock.until - day)} 周期</span>`;
    } else {
      const seasonIndex = season.index ?? 0;
      $('#weather-name').textContent = WEATHER_NAMES[seasonIndex] || '温带季风';
      $('#weather-meta').textContent = `降雨 ${Math.round(view.world.rainfall * 100)} · 温度 ${Math.round(view.world.temperature * 100)}`;
      weatherHud.classList.remove('shock');
      $('#shock-readout').classList.remove('active');
      $('#shock-readout').innerHTML = '<span class="status-pip"></span><span>生态处于常轨</span>';
    }
    $('#map-coordinate').textContent = `${view.world.width} × ${view.world.height}`;
  }

  updateKpis() {
    const stats = this.view.stats;
    const history = this.view.history || [];
    const referenceIndex = Math.max(0, history.length - 22);
    const reference = history[referenceIndex]?.population ?? stats.population;
    const delta = stats.population - reference;
    const deltaEl = $('#pop-delta');
    deltaEl.textContent = signed(delta, 0);
    deltaEl.classList.toggle('up', delta > 0);
    deltaEl.classList.toggle('down', delta < 0);
    $('#kpi-population').textContent = fmtInt(stats.population);
    $('#kpi-population-sub').textContent = `${fmtInt(stats.adults)} 成人 · ${fmtInt(stats.children)} 幼年 · 今日 ${stats.births} 出生 ${stats.deaths} 离世`;
    $('#kpi-gdp').textContent = fmtCompact(stats.gdp);
    $('#kpi-gdp-sub').textContent = `人均 ${stats.gdpPerCapita.toFixed(2)} · 交易 ${fmtInt(stats.trades)} 笔`;
    $('#kpi-gini').textContent = stats.gini.toFixed(3);
    $('#gini-bar').style.width = `${Math.min(100, stats.gini * 100)}%`;
    $('#kpi-gini-sub').textContent = `${giniLabel(stats.gini)} · 中位 ${fmtMoney(stats.medianWealth)}`;
    $('#kpi-trades').textContent = fmtInt(stats.trades);
    $('#kpi-trades-sub').textContent = `今日价值 ${fmtCompact(stats.tradeVolume)} · 成交均 ${stats.avgTradePrice.toFixed(2)}`;
    $('#legend-pop').textContent = fmtInt(stats.population);
    $('#legend-trades').textContent = fmtInt(stats.trades);
    $('#legend-orgs').textContent = fmtInt(stats.organizations);
  }

  updateWealth() {
    const stats = this.view.stats;
    const histogram = stats.wealthHistogram || [];
    const max = Math.max(1, ...histogram.map((bin) => bin.count));
    $('#wealth-histogram').innerHTML = histogram.map((bin) => {
      const height = Math.max(bin.count > 0 ? 3 : 0, (bin.count / max) * 100);
      return `<div class="hist-bar" title="${safe(bin.label)}: ${bin.count}"><span style="height:${height}%"></span><b>${bin.count || ''}</b></div>`;
    }).join('');
    $('#median-wealth').textContent = `中位 ${fmtMoney(stats.medianWealth)}`;
    $('#bottom-share').textContent = pct(stats.bottom50Share);
    $('#top-share').textContent = pct(stats.top10Share);
    $('#bottom-share-bar').style.width = `${Math.min(100, stats.bottom50Share * 100)}%`;
    $('#top-share-bar').style.width = `${Math.min(100, stats.top10Share * 100)}%`;
  }

  updateSociety() {
    const stats = this.view.stats;
    const occupations = stats.occupations || [];
    $('#occupation-list').innerHTML = occupations.length
      ? occupations.slice(0, 6).map((occ) => `
        <div class="occ-row">
          <span class="occ-label">${safe(occ.label)}</span>
          <div class="occ-track"><span style="width:${Math.max(2, occ.share * 100)}%;background:${occ.color}"></span></div>
          <span class="occ-count">${occ.count}</span>
        </div>`).join('')
      : '<div class="empty-state">还没有形成稳定的经济角色。</div>';
    $('#specialization-value').textContent = `分工 ${stats.specialization.toFixed(2)}`;
    $('#org-coverage').textContent = pct(stats.orgCoverage);
    $('#avg-health').textContent = stats.avgHealth.toFixed(0);
  }

  updateMarket() {
    const view = this.view;
    const prices = view.market.prices;
    const history = view.market.history || [];
    const stats = view.stats;
    $('#money-supply').textContent = `M0 ${fmtCompact(stats.moneySupply)}`;
    const sparkColors = {
      food: GOODS.food.color,
      wood: GOODS.wood.color,
      stone: GOODS.stone.color,
      ore: GOODS.ore.color,
      tools: GOODS.tools.color,
      trinkets: GOODS.trinkets.color,
    };
    $('#market-rows').innerHTML = Object.values(GOODS).map((good) => {
      const oldRow = history.length > 10 ? history[history.length - 11] : history[0];
      const oldPrice = oldRow?.prices?.[good.id] ?? prices[good.id];
      const change = oldPrice > 0 ? (prices[good.id] - oldPrice) / oldPrice : 0;
      return `
        <div class="market-row">
          <span class="market-good"><i style="background:${good.color}"></i>${good.label}</span>
          <canvas class="market-spark" data-spark="${good.id}"></canvas>
          <span class="market-price">${fmtPrice(prices[good.id])}</span>
          <span class="market-change ${change >= 0 ? 'up' : 'down'}">${change >= 0 ? '+' : ''}${(change * 100).toFixed(0)}%</span>
        </div>`;
    }).join('');
    requestAnimationFrame(() => {
      $$('.market-spark').forEach((canvas) => {
        const goodId = canvas.dataset.spark;
        const values = history.slice(-45).map((row) => row.prices?.[goodId]).filter((v) => Number.isFinite(v));
        drawSparkline(canvas, values, sparkColors[goodId] || '#7de0bf');
      });
    });
  }

  updateOrganizations() {
    const orgs = this.view.organizations || [];
    $('#org-count').textContent = orgs.length;
    const list = $('#org-list');
    if (!orgs.length) {
      list.innerHTML = '<div class="empty-state">尚未出现组织。<br/>长期互信与互助才可能催生第一个契约。</div>';
      return;
    }
    list.innerHTML = orgs.slice(0, 5).map((org) => {
      const members = org.members.map((m) => m.name).slice(0, 4).join('、');
      const more = org.members.length > 4 ? ` 等 ${org.members.length} 人` : '';
      return `
        <div class="org-card">
          <div class="org-card-top">
            <span class="org-name"><i style="background:${org.charter.color}"></i>${safe(org.name)}</span>
            <span class="org-treasury">◈ ${fmtMoney(org.treasury)}</span>
          </div>
          <div class="org-meta">
            <span>${safe(org.charter.label)} · ${org.members.length} 人</span>
            <span>D${org.foundedDay}</span>
          </div>
          <div class="org-meta"><span class="org-members">${safe(members)}${more}</span></div>
        </div>`;
    }).join('');
  }

  updateEvents(force) {
    const events = this.view.events || [];
    const signature = events.slice(-1)[0]?.id ?? '';
    if (!force && signature === this.lastEventSignature) return;
    this.lastEventSignature = signature;
    $('#event-count').textContent = events.length;
    const list = $('#event-log');
    const reversed = events.slice(-70).reverse();
    list.innerHTML = reversed.map((event) => `
      <div class="log-entry ${escapeClass(event.severity)}">
        <span class="log-day">${String(event.day).padStart(3, '0')}</span>
        <div class="log-copy"><span class="log-tag">${safe(EVENT_LABELS[event.type] || event.type)}</span>${safe(event.text)}</div>
      </div>`).join('');
    if (force) list.scrollTop = 0;
  }

  updateMap() {
    const view = this.view;
    const stats = view.stats;
    $('#legend-pop').textContent = fmtInt(stats.population);
    $('#legend-trades').textContent = fmtInt(stats.trades);
    $('#legend-orgs').textContent = fmtInt(stats.organizations);
    const legend = $('#map-legend');
    if (this.layer === 'resource') {
      legend.innerHTML = ['food', 'wood', 'stone', 'ore'].map((id) => {
        const res = view.world.resource[id];
        const ratio = res ? Math.round((res.stock / Math.max(1, res.capacity)) * 100) : 0;
        return `<span class="legend-item"><i class="legend-swatch" style="background:${GOODS[id].color}"></i>${GOODS[id].label} <b>${ratio}%</b></span>`;
      }).join('');
    } else if (this.layer === 'wealth') {
      legend.innerHTML = `
        <span class="legend-item"><i class="legend-swatch" style="background:#7f9da0"></i>低财富</span>
        <span class="legend-item"><i class="legend-swatch" style="background:#bcd3b4"></i>中财富</span>
        <span class="legend-item"><i class="legend-swatch" style="background:#e4b56d"></i>高财富</span>`;
    } else if (this.layer === 'social') {
      legend.innerHTML = `
        <span class="legend-item"><i class="legend-swatch" style="background:#7fd9b4"></i>互助型</span>
        <span class="legend-item"><i class="legend-swatch" style="background:#e0b56a"></i>进取型</span>
        <span class="legend-item"><i class="legend-swatch" style="background:#8ab9df"></i>共居型</span>
        <span class="legend-item"><i class="legend-swatch" style="background:#6e8185"></i>未结社</span>`;
    } else {
      legend.innerHTML = `
        <span class="legend-item"><i class="legend-swatch" style="background:#0e2b35"></i>水域</span>
        <span class="legend-item"><i class="legend-swatch" style="background:#2f4635"></i>平原</span>
        <span class="legend-item"><i class="legend-swatch" style="background:#193a2f"></i>森林</span>
        <span class="legend-item"><i class="legend-swatch" style="background:#3e403a"></i>丘陵</span>
        <span class="legend-item"><i class="legend-swatch" style="background:#534935"></i>荒原</span>`;
    }
  }

  drawMap(force = false) {
    if (!this.view) return;
    try {
      this.mapRenderer.render(performance.now());
    } catch (error) {
      this.reportError(error);
    }
  }

  drawCharts() {
    const history = (this.view.history || []).slice(-180);
    if (history.length === 0) return;
    const latest = history[history.length - 1];
    $('#pop-chart-current').textContent = fmtInt(latest.population);
    $('#gdp-chart-current').textContent = fmtCompact(latest.gdp);
    $('#price-chart-current').textContent = fmtPrice(latest.foodPrice);

    this.popChart.drawLine(history, {
      series: [{ accessor: (r) => r.population, color: '#7de0bf', area: true, fill: 'rgba(125,224,191,0.22)', width: 1.3 }],
      bars: (r) => r.deaths,
      barColor: 'rgba(231, 149, 149, 0.13)',
      min: 0,
      max: Math.max(20, ...history.map((r) => r.population)) * 1.1,
    });
    this.gdpChart.drawLine(history, {
      series: [
        { accessor: (r) => r.gdp, color: '#d9b46f', area: true, fill: 'rgba(217,180,111,0.14)', width: 1.2 },
        { accessor: (r) => r.tradeVolume, color: '#79badd', width: 1 },
      ],
      legend: [{ label: '产出', color: '#d9b46f' }, { label: '成交额', color: '#79badd' }],
      min: 0,
    });
    this.priceChart.drawLine(history, {
      series: [
        { accessor: (r) => r.foodPrice, color: '#9fce72', width: 1.3 },
        { accessor: (r) => r.toolPrice, color: '#e2b96d', width: 1 },
        { accessor: (r) => r.prices?.ore ?? 0, color: '#a888c9', width: 1 },
      ],
      legend: [
        { label: '食物', color: '#9fce72' },
        { label: '工具', color: '#e2b96d' },
        { label: '矿石', color: '#a888c9' },
      ],
      min: 0,
      max: Math.max(2, ...history.map((r) => Math.max(r.foodPrice, r.toolPrice, r.prices?.ore || 0))) * 1.12,
    });
  }

  refreshInspector() {
    if (!this.selectedId) return;
    const agent = this.sim.getAgentDetail(this.selectedId);
    if (!agent) {
      this.closeInspector();
      return;
    }
    const scroll = $('#inspector-content').scrollTop;
    this.renderInspector(agent, false);
    if (this.lastInspectorId === agent.id) $('#inspector-content').scrollTop = scroll;
    this.lastInspectorId = agent.id;
  }

  renderInspector(agent, resetScroll = true) {
    const container = $('#inspector-content');
    if (!agent) return;
    const isNew = this.lastInspectorId !== agent.id;
    if (resetScroll || isNew) container.scrollTop = 0;
    const provenance = agent.provenance || { rule: 0.5, learning: 0.3, stochastic: 0.2, llm: 0 };
    const decision = agent.lastDecision;
    const alternatives = decision?.alternatives || [];
    const maxAlt = Math.max(1, ...alternatives.map((a) => Math.abs(a.total)));
    const statusTag = agent.alive
      ? '<span class="tag mint">存活</span>'
      : `<span class="tag rose">已离世 · ${safe(agent.causeOfDeath || '未知')}</span>`;
    const sexLabel = agent.sex === 'F' ? '女' : '男';
    const ageStage = agent.stage === 'child' ? '幼年' : agent.stage === 'elder' ? '长者' : '成年';
    const orgTag = agent.organization
      ? `<span class="tag blue">${safe(agent.organization.name)} · ${safe(agent.organization.role || '')}</span>`
      : '<span class="tag">未结社</span>';
    const inventoryIcons = Object.values(GOODS).map((good) => {
      const value = agent.inventory?.[good.id] || 0;
      if (value < 0.01 && !['food', 'tools'].includes(good.id)) return '';
      return `<span class="inv-chip"><i style="background:${good.color}"></i>${value.toFixed(1)}<span>${good.label}</span></span>`;
    }).join('');
    const skills = Object.entries(SKILLS).map(([key, meta]) => {
      const value = agent.skills?.[key] ?? 0;
      return `<div class="skill-row"><span class="skill-name">${meta.label}</span><div class="skill-track"><span style="width:${Math.min(100, value * 100)}%"></span></div><span class="skill-value">${value.toFixed(2)}</span></div>`;
    }).join('');
    const traits = Object.entries(TRAITS).map(([key, meta]) => {
      const value = agent.traits?.[key] ?? 0;
      return `<div class="trait-row"><span class="trait-name">${meta.label}</span><div class="trait-track"><span style="width:${Math.min(100, value * 100)}%"></span></div><span class="trait-value">${value.toFixed(2)}</span></div>`;
    }).join('');
    const relationships = (agent.relationships || []).slice(0, 5).map((rel) => {
      const other = this.sim.getAgent(rel.id);
      if (!other) return '';
      return `<div class="relationship-row" data-relative-id="${safe(rel.id)}" style="cursor:pointer">
        <span>${safe(other.name)}${rel.kin ? ' · 亲缘' : ''}</span>
        <span style="display:flex;gap:6px;align-items:center"><span class="rel-meter"><span style="width:${Math.max(2, (rel.affinity + 1) / 2 * 100)}%"></span></span><b>${rel.affinity.toFixed(2)}</b></span>
      </div>`;
    }).join('');
    const memories = (agent.memories || []).slice(0, 7).map((memory) => `
      <div class="memory-item"><span class="memory-day">${String(memory.day ?? 0).padStart(3, '0')}</span><div class="memory-text">${safe(memory.text)}<em>${safe(memory.type)}</em></div></div>`).join('');

    container.innerHTML = `
      <div class="inspector-top">
        <div class="agent-avatar">${safe(agent.name.slice(0, 1))}</div>
        <div class="agent-title">
          <h2>${safe(agent.name)}</h2>
          <div class="agent-id">${safe(agent.id)} · 第 ${agent.generation || 1} 代 · ${sexLabel} · ${ageStage}</div>
          <div class="agent-tags">
            <span class="tag gold">${safe(agent.occupationLabel)}</span>
            ${orgTag}
            ${statusTag}
          </div>
        </div>
        <button class="inspector-close" data-close-inspector aria-label="关闭"><svg class="icon"><use href="#i-close"/></svg></button>
      </div>

      <div class="inspector-section">
        <div class="mini-stat-grid">
          <div class="mini-stat"><span>总财富</span><b>${fmtMoney(agent.wealth)}</b></div>
          <div class="mini-stat"><span>现金</span><b>${fmtMoney(agent.money)}</b></div>
          <div class="mini-stat"><span>年龄</span><b>${Math.round(agent.age)}<em>周期</em></b></div>
        </div>
        <div class="vitals">
          <div class="vital-row"><span class="vital-label">健康</span><div class="vital-track"><span style="width:${Math.min(100, agent.health)}%;background:linear-gradient(90deg,#2fa98a,#7de0bf)"></span></div><span class="vital-value">${agent.health.toFixed(0)}</span></div>
          <div class="vital-row"><span class="vital-label">饱食</span><div class="vital-track"><span style="width:${Math.min(100, agent.satiety)}%;background:linear-gradient(90deg,#a88a48,#e2b96d)"></span></div><span class="vital-value">${agent.satiety.toFixed(0)}</span></div>
          <div class="vital-row"><span class="vital-label">士气</span><div class="vital-track"><span style="width:${Math.min(100, agent.morale)}%;background:linear-gradient(90deg,#4f7c92,#8bbbd4)"></span></div><span class="vital-value">${agent.morale.toFixed(0)}</span></div>
        </div>
      </div>

      <div class="inspector-section">
        <div class="section-title"><span>决策来源</span><em>THIS CYCLE</em></div>
        <div class="provenance-bar">
          <span class="prov-rule" style="width:${provenance.rule * 100}%"></span>
          <span class="prov-learning" style="width:${provenance.learning * 100}%"></span>
          <span class="prov-stochastic" style="width:${provenance.stochastic * 100}%"></span>
          <span class="prov-llm" style="width:${Math.max(0.5, provenance.llm * 100)}%"></span>
        </div>
        <div class="provenance-legend">
          <span><i class="prov-rule"></i>规则 ${pct(provenance.rule)}</span>
          <span><i class="prov-learning"></i>学习 ${pct(provenance.learning)}</span>
          <span><i class="prov-stochastic"></i>探索 ${pct(provenance.stochastic)}</span>
          <span><i class="prov-llm"></i>LLM ${pct(provenance.llm)}</span>
        </div>
        <p class="provenance-note">规则决定生存边界；学习价值来自实际奖励；<b>本世界不调用大语言模型</b>。当前决策可审计。</p>
      </div>

      <div class="inspector-section">
        <div class="section-title"><span>最近决策</span><em>${decision ? `D${decision.day}` : '暂无'}</em></div>
        ${decision ? `
        <div class="decision-card">
          <div class="decision-top">
            <span class="decision-action">${safe(decision.actionLabel)}</span>
            <span class="decision-reward">奖励 ${Number(decision.reward || 0).toFixed(2)} · Q ${Number(decision.qAfter || 0).toFixed(2)}</span>
          </div>
          <p class="decision-text">${safe(decision.rationale || decision.reason || '')}</p>
          <div class="alt-list">
            ${alternatives.map((alt) => `
              <div class="alt-row">
                <span class="alt-label">${safe(alt.label)}</span>
                <div class="alt-track"><span style="width:${Math.max(2, (Math.abs(alt.total) / maxAlt) * 100)}%"></span></div>
                <span class="alt-value">${alt.total.toFixed(2)}</span>
              </div>`).join('')}
          </div>
        </div>` : '<div class="empty-state">该个体尚未留下决策记录。</div>'}
      </div>

      <div class="inspector-section">
        <div class="section-title"><span>能力</span><em>LEARNED SKILLS</em></div>
        <div class="skill-list">${skills}</div>
      </div>

      <div class="inspector-section">
        <div class="section-title"><span>性格</span><em>HERITABLE TRAITS</em></div>
        <div class="trait-list">${traits}</div>
      </div>

      <div class="inspector-section">
        <div class="section-title"><span>持有物</span><em>INVENTORY</em></div>
        <div class="inventory-grid">${inventoryIcons || '<span class="empty-state">空</span>'}</div>
      </div>

      <div class="inspector-section">
        <div class="section-title"><span>社会关系</span><em>${agent.relationships?.length || 0} 条</em></div>
        <div class="relationship-list">${relationships || '<div class="empty-state">尚无稳定关系。</div>'}</div>
      </div>

      <div class="inspector-section">
        <div class="section-title"><span>记忆</span><em>LAST EVENTS</em></div>
        <div class="memory-list">${memories || '<div class="empty-state">记忆尚为空。</div>'}</div>
      </div>

      <div class="inspector-section" style="padding-bottom:4px">
        <div class="mini-stat-grid">
          <div class="mini-stat"><span>生育</span><b>${agent.childrenIds?.length || 0}<em>子女</em></b></div>
          <div class="mini-stat"><span>交易</span><b>${fmtInt(agent.totalTrades || 0)}<em>笔</em></b></div>
          <div class="mini-stat"><span>产出</span><b>${fmtMoney(agent.totalProductionValue || 0)}</b></div>
        </div>
      </div>`;
    if (isNew) this.lastInspectorId = agent.id;
  }

  reportError(error) {
    console.error(error);
    window.__GENESIS_ERRORS__ = window.__GENESIS_ERRORS__ || [];
    window.__GENESIS_ERRORS__.push(String(error?.stack || error));
  }
}

function giniLabel(gini) {
  if (gini < 0.18) return '高度均衡';
  if (gini < 0.3) return '轻度分层';
  if (gini < 0.42) return '明显分层';
  if (gini < 0.55) return '高度集中';
  return '极度悬殊';
}

window.__GENESIS_ERRORS__ = [];
window.addEventListener('error', (event) => {
  window.__GENESIS_ERRORS__.push(String(event.error?.stack || event.message));
});
window.addEventListener('unhandledrejection', (event) => {
  window.__GENESIS_ERRORS__.push(String(event.reason?.stack || event.reason));
});

let app;
try {
  app = new GenesisApp();
  window.GENESIS = {
    get sim() { return app.sim; },
    get state() { return app.view; },
    step: (n = 1) => {
      const wasRunning = app.sim.running;
      app.sim.running = true;
      for (let i = 0; i < n; i += 1) app.sim.step();
      app.sim.running = wasRunning;
      app.forceRefresh();
      return app.sim.summary();
    },
    play: () => app.setPaused(false),
    pause: () => app.setPaused(true),
    setSpeed: (speed) => app.setSpeed(speed),
    reset: (seed) => app.reset(seed),
    grant: (resource, amount) => app.sim.injectResource(resource, amount),
    spawn: (n = 5) => app.sim.spawnAgents(n),
    shock: (type) => app.triggerShock(type),
    layer: (name) => app.setLayer(name),
    select: (id) => app.selectAgent(id),
    exportData: () => app.sim.exportExperiment(),
    get errors() { return window.__GENESIS_ERRORS__ || []; },
  };
} catch (error) {
  console.error(error);
  window.__GENESIS_ERRORS__.push(String(error?.stack || error));
  const boot = document.querySelector('#boot-screen p');
  if (boot) boot.textContent = `初始化失败：${error.message}`;
  document.body.classList.add('ready');
}
