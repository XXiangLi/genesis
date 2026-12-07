import { Agent } from './agent.js';
import { ActionRegistry, CORE_ACTIONS } from './actions.js';
import { createConfig, DEFAULT_CONFIG, GOOD_IDS } from './config.js';
import { Market } from './market.js';
import { OrganizationManager } from './organization.js';
import { RNG } from './rng.js';
import { World } from './world.js';
import { NameGenerator } from './names.js';
import { computeMetrics, emptyProduction } from './metrics.js';

const VERSION = '1.0.0';

function fmt(value, digits = 1) {
  return Number(value).toFixed(digits);
}

export class Simulation {
  constructor(options = {}) {
    const config = createConfig(options.config || {});
    this.seed = String(options.seed ?? config.seed ?? 'genesis-04');
    config.seed = this.seed;
    this.config = config;
    this.rng = new RNG(this.seed);
    this.world = new World(config, this.rng);
    this.nameGen = new NameGenerator(this.rng);
    this.orgManager = new OrganizationManager(config, this.rng, this.nameGen);
    this.market = new Market(config, this.rng);
    this.registry = new ActionRegistry([...CORE_ACTIONS, ...(options.extraActions || [])]);
    this.agents = [];
    this.nextAgentId = 1;
    this.day = 0;
    this.events = [];
    this.eventCounter = 0;
    this.history = [];
    this.birthsToday = 0;
    this.deathsToday = 0;
    this.totalBirths = 0;
    this.totalDeaths = 0;
    this.productionToday = emptyProduction();
    this.exogenousMoney = 0;
    this.nextWeatherDay = 52 + this.rng.int(0, 30);
    this.running = true;
    this.createdAt = new Date().toISOString();
    this.lastStepError = null;
    this.ctx = this.makeContext();

    this.spawnFounders(config.world.initialAgents);
    this.seedInitialRelationships();
    this.logEvent({
      type: 'system',
      severity: 'milestone',
      text: `创世纪开始：${this.agents.length} 个智能体进入种子 ${this.seed} 的世界。`,
    });
    this.metrics = this.computeMetrics();
    this.history.push(this.metrics);
  }

  makeContext() {
    return {
      day: this.day,
      world: this.world,
      market: this.market,
      sim: this,
      rng: this.rng,
      agents: this.agents,
    };
  }

  spawnFounders(count) {
    for (let i = 0; i < count; i += 1) {
      const agent = Agent.createFounder({
        id: this.allocateId(),
        name: this.nameGen.agentName(),
        config: this.config,
        rng: this.rng,
        world: this.world,
        generation: 1,
      });
      agent.birthDay = -agent.age;
      this.agents.push(agent);
    }
    return this.agents;
  }

  seedInitialRelationships() {
    // Initial conditions, not a script: each founder carries a few weak,
    // randomly placed prior acquaintances. This only shortens the time before
    // social dynamics can begin; it does not prescribe pairings or groups.
    for (const agent of this.agents) {
      const candidates = this.agents.filter((other) => {
        if (other.id === agent.id) return false;
        const distance = Math.max(Math.abs(other.x - agent.x), Math.abs(other.y - agent.y));
        return distance <= 16;
      });
      const shuffled = this.rng.shuffle(candidates);
      const count = Math.min(shuffled.length, this.rng.int(1, 3));
      for (let i = 0; i < count; i += 1) {
        const other = shuffled[i];
        const affinity = this.rng.float(0.03, 0.18);
        const mine = agent.relationship(other.id);
        const theirs = other.relationship(agent.id);
        mine.affinity = affinity;
        mine.trust = affinity * 0.5;
        mine.interactions = this.rng.int(1, 4);
        theirs.affinity = Math.max(0, affinity + this.rng.float(-0.03, 0.03));
        theirs.trust = theirs.affinity * 0.5;
        theirs.interactions = this.rng.int(1, 4);
      }
    }
  }

  allocateId() {
    const id = `A${String(this.nextAgentId).padStart(4, '0')}`;
    this.nextAgentId += 1;
    return id;
  }

  get livingAgents() {
    return this.agents.filter((agent) => agent.alive);
  }

  getAgent(id) {
    return this.agents.find((agent) => agent.id === id) || null;
  }

  getAgentDetail(id) {
    const agent = this.getAgent(id);
    if (!agent) return null;
    const snap = agent.snapshot(this.market.prices, { detail: true, birthDay: agent.birthDay });
    const org = agent.organizationId ? this.orgManager.get(agent.organizationId) : null;
    snap.organization = org ? { id: org.id, name: org.name, charter: org.charter, role: agent.orgRole } : null;
    snap.birthDay = agent.birthDay;
    snap.deathDay = agent.deathDay ?? null;
    snap.causeOfDeath = agent.causeOfDeath ?? null;
    snap.lastPurchase = agent.lastPurchase;
    snap.lastSale = agent.lastSale;
    snap.salesValue = Number((agent.salesValue || 0).toFixed(2));
    snap.purchaseValue = Number((agent.purchaseValue || 0).toFixed(2));
    return snap;
  }

  logEvent({ type, severity = 'info', text, agentIds = [], orgId = null, meta = {} }) {
    const event = {
      id: `E${++this.eventCounter}`,
      day: this.day,
      type,
      severity,
      text,
      agentIds,
      orgId,
      meta,
    };
    this.events.push(event);
    if (this.events.length > this.config.simulation.eventLimit) {
      this.events.splice(0, this.events.length - this.config.simulation.eventLimit);
    }
    return event;
  }

  recordProduction(category, qty, value, agent) {
    const key = category in this.productionToday.byCategory ? category : 'crafts';
    this.productionToday.total += value;
    this.productionToday.byCategory[key] += value;
    if (!this.productionToday.byAgent.has(agent.id)) this.productionToday.byAgent.set(agent.id, 0);
    this.productionToday.byAgent.set(agent.id, this.productionToday.byAgent.get(agent.id) + value);
  }

  kinSupport() {
    for (const child of this.agents) {
      if (!child.alive || !child.isChild) continue;
      if (child.inventory.food >= 1.2 && child.satiety >= 40) continue;
      for (const parentId of child.parentIds) {
        const parent = this.getAgent(parentId);
        if (!parent || !parent.alive) continue;
        const amount = Math.min(0.5, Math.max(0, parent.inventory.food - 1.4));
        if (amount > 0.03) {
          parent.inventory.food -= amount;
          child.inventory.food += amount;
          parent.adjustAffinity(child, 0.003, this.day);
          child.adjustAffinity(parent, 0.006, this.day);
          child.markKin(parent);
        }
      }
    }
  }

  maybeNaturalEvent() {
    if (this.day < this.nextWeatherDay) return;
    if (this.world.shock) {
      this.nextWeatherDay = this.day + 12;
      return;
    }
    const roll = this.rng.next();
    let type;
    let duration;
    if (roll < 0.34) {
      type = 'drought';
      duration = this.rng.int(18, 30);
    } else if (roll < 0.78) {
      type = 'bloom';
      duration = this.rng.int(12, 22);
    } else {
      type = 'storm';
      duration = this.rng.int(10, 18);
    }
    const shock = this.world.applyShock(type, duration, 'natural');
    if (shock) {
      this.logEvent({
        type: 'climate',
        severity: type === 'bloom' ? 'info' : 'warning',
        text: `气候波动：${shock.label}降临，持续约 ${duration} 个周期。`,
        meta: { shock: shock.id, duration },
      });
    }
    this.nextWeatherDay = this.day + this.rng.int(42, 88);
  }

  checkWorldShockExpiry() {
    if (this.world.lastShockExpired) {
      this.logEvent({
        type: 'climate',
        severity: 'info',
        text: `${this.world.lastShockExpired.label}结束，生态恢复常轨。`,
        meta: { shock: this.world.lastShockExpired.id },
      });
    }
  }

  shouldDieOfAge(agent) {
    if (agent.age >= agent.lifespan) return true;
    if (agent.age < agent.lifespan * 0.76) return false;
    const progress = (agent.age - agent.lifespan * 0.76) / (agent.lifespan * 0.24);
    const hazard = Math.pow(progress, 5.2) * 0.0075;
    return this.rng.chance(hazard);
  }

  step() {
    if (!this.running) return this.metrics;
    this.day += 1;
    this.birthsToday = 0;
    this.deathsToday = 0;
    this.productionToday = emptyProduction();
    this.world.tick(this.day);
    this.checkWorldShockExpiry();
    this.maybeNaturalEvent();
    this.market.beginDay(this.day);
    this.ctx = this.makeContext();
    this.kinSupport();

    const actors = this.agents.slice();
    for (const agent of actors) {
      if (!agent.alive) continue;
      if (agent.health <= 0) {
        this.kill(agent, '健康崩溃');
        continue;
      }
      try {
        agent.beginCycle(this.ctx);
        if (this.shouldDieOfAge(agent)) {
          this.kill(agent, '年老');
          continue;
        }
        if (agent.health <= 0) {
          this.kill(agent, '饥饿与衰竭');
          continue;
        }
        if (this.day === 1 && agent.lastDecision === null) {
          // no-op; first decisions are deliberately unseeded
        }
        this.registry.decide(agent, this.ctx);
        if (agent.health <= 0) this.kill(agent, '冲突创伤');
      } catch (error) {
        this.lastStepError = String(error?.stack || error);
        if (agent.alive) {
          agent.addMemory(this.day, 'error', '这个周期的行动因计算异常而中止。', 0.1);
        }
      }
    }

    // Victims of conflict may have fallen to zero health without acting.
    for (const agent of this.agents) {
      if (agent.alive && agent.health <= 0) this.kill(agent, '冲突创伤');
    }

    this.market.clear(this.livingAgents, this.day);
    this.orgManager.tick(this.livingAgents, this.day, this);

    if (this.day % 6 === 0) {
      for (const agent of this.livingAgents) agent.updateOccupation();
    }

    this.metrics = this.computeMetrics();
    this.history.push(this.metrics);
    if (this.history.length > this.config.simulation.historyLimit) this.history.shift();
    return this.metrics;
  }

  run(cycles = 1) {
    for (let i = 0; i < cycles; i += 1) this.step();
    return this.metrics;
  }

  reproduce(parentA, parentB) {
    if (this.livingAgents.length >= this.config.agents.maxPopulation) return null;
    if (!parentA.alive || !parentB.alive) return null;
    if (parentA.reproductionCooldown > 0 || parentB.reproductionCooldown > 0) return null;
    const foodCost = this.config.agents.reproductionFoodCost;
    const moneyCost = this.config.agents.reproductionMoneyCost;
    if (parentA.inventory.food < foodCost + 1 || parentB.inventory.food < foodCost + 1) return null;
    if (parentA.money < moneyCost || parentB.money < moneyCost) return null;

    const child = Agent.createChild({
      id: this.allocateId(),
      name: this.nameGen.agentName(),
      config: this.config,
      rng: this.rng,
      world: this.world,
      parentA,
      parentB,
      generation: Math.max(parentA.generation, parentB.generation) + 1,
    });
    parentA.inventory.food -= foodCost;
    parentB.inventory.food -= foodCost;
    child.inventory.food += foodCost * 0.82;
    parentA.money -= moneyCost;
    parentB.money -= moneyCost;
    child.money += moneyCost * 2; // exactly the two parents' transfers
    // The remainder covers the metabolic cost of gestation; it is explicitly
    // tracked as a food loss, not silently created.
    parentA.reproductionCooldown = this.config.agents.reproductionCooldown;
    parentB.reproductionCooldown = this.config.agents.reproductionCooldown;
    parentA.health = Math.max(1, parentA.health - 2.5);
    parentB.health = Math.max(1, parentB.health - 1.8);
    parentA.morale = Math.min(100, parentA.morale + 5);
    parentB.morale = Math.min(100, parentB.morale + 5);
    parentA.adjustAffinity(parentB, 0.08, this.day);
    parentB.adjustAffinity(parentA, 0.08, this.day);
    parentA.childrenIds.push(child.id);
    parentB.childrenIds.push(child.id);
    parentA.markKin(child);
    parentB.markKin(child);
    child.markKin(parentA);
    child.markKin(parentB);
    child.birthDay = this.day;
    child.x = parentA.x;
    child.y = parentA.y;
    this.agents.push(child);
    this.birthsToday += 1;
    this.totalBirths += 1;
    this.logEvent({
      type: 'birth',
      severity: 'milestone',
      text: `${parentA.name} 与 ${parentB.name} 的孩子 ${child.name} 出生（第 ${child.generation} 代）。`,
      agentIds: [parentA.id, parentB.id, child.id],
      meta: { childId: child.id, generation: child.generation },
    });
    return child;
  }

  kill(agent, cause) {
    if (!agent.alive) return;
    agent.alive = false;
    agent.deathDay = this.day;
    agent.causeOfDeath = cause;
    this.deathsToday += 1;
    this.totalDeaths += 1;
    const heirPool = [];
    const partner = agent.partnerId ? this.getAgent(agent.partnerId) : null;
    if (partner?.alive) heirPool.push(partner);
    if (heirPool.length === 0) {
      for (const childId of agent.childrenIds) {
        const child = this.getAgent(childId);
        if (child?.alive) heirPool.push(child);
      }
    }
    const cash = agent.money;
    const transferable = {};
    for (const good of GOOD_IDS) {
      if (agent.inventory[good] > 0) transferable[good] = agent.inventory[good];
      agent.inventory[good] = 0;
    }
    agent.money = 0;
    if (heirPool.length > 0) {
      const eachCash = cash / heirPool.length;
      for (const heir of heirPool) {
        heir.money += eachCash;
        for (const [good, qty] of Object.entries(transferable)) {
          heir.inventory[good] += qty / heirPool.length;
        }
        heir.addMemory(this.day, 'inheritance', `继承了 ${agent.name} 的遗产。`, 0.5);
      }
    } else if (agent.organizationId) {
      const org = this.orgManager.get(agent.organizationId);
      if (org) org.treasury += cash;
    }
    agent.relationships = new Map();
    this.logEvent({
      type: 'death',
      severity: 'warning',
      text: `${agent.name}（${agent.occupationLabel}，${agent.age} 周期）因${cause}离世${
        heirPool.length ? `，遗产由 ${heirPool.map((h) => h.name).join('、')} 继承` : '。'
      }`,
      agentIds: [agent.id, ...heirPool.map((h) => h.id)],
      meta: { cause, generation: agent.generation, wealthAtDeath: Number(cash.toFixed(1)) },
    });
  }

  refreshMetrics() {
    this.metrics = this.computeMetrics();
    return this.metrics;
  }

  computeMetrics() {
    return computeMetrics({
      day: this.day,
      agents: this.agents,
      market: this.market,
      world: this.world,
      orgs: this.orgManager.snapshot(this.agents),
      birthsToday: this.birthsToday,
      deathsToday: this.deathsToday,
      productionToday: this.productionToday,
      eventCount: this.events.length,
    });
  }

  setClimate(patch = {}) {
    this.world.setClimate(patch);
    const parts = [];
    if (patch.rainfall !== undefined) parts.push(`降雨 ${Math.round(this.world.rainfall * 100)}%`);
    if (patch.temperature !== undefined) parts.push(`温度 ${Math.round(this.world.temperature * 100)}%`);
    if (patch.abundance !== undefined) parts.push(`资源再生 ×${fmt(this.world.abundance, 2)}`);
    this.logEvent({
      type: 'god',
      severity: 'info',
      text: `上帝模式改变气候：${parts.join('，')}。`,
      meta: { ...patch },
    });
  }

  injectResource(resource, amount) {
    const actual = this.world.injectResource(resource, amount);
    this.logEvent({
      type: 'god',
      severity: 'info',
      text: `上帝模式向世界注入 ${actual.toFixed(1)} 单位${resource}。`,
      meta: { resource, amount: actual },
    });
    this.refreshMetrics();
    return actual;
  }

  spawnAgents(count = 5) {
    const created = [];
    const maxPopulation = this.config.agents.maxPopulation;
    const wanted = Math.min(count, maxPopulation - this.livingAgents.length);
    for (let i = 0; i < wanted; i += 1) {
      const agent = Agent.createFounder({
        id: this.allocateId(),
        name: this.nameGen.agentName(),
        config: this.config,
        rng: this.rng,
        world: this.world,
        generation: 1,
      });
      agent.age = this.rng.int(20, 44);
      agent.birthDay = this.day - agent.age;
      agent.money = this.rng.float(this.config.agents.initialMoneyMin, this.config.agents.initialMoneyMax);
      this.exogenousMoney += agent.money;
      agent.x = this.world.randomLandCell().x;
      agent.y = this.world.randomLandCell().y;
      this.agents.push(agent);
      created.push(agent);
    }
    if (created.length > 0) {
      this.logEvent({
        type: 'god',
        severity: 'milestone',
        text: `上帝模式引入 ${created.length} 名新居民，带来 ${created.reduce((s, a) => s + a.money, 0).toFixed(1)} 单位外部资本。`,
        agentIds: created.map((a) => a.id),
      });
      this.refreshMetrics();
    }
    return created;
  }

  triggerDisaster(type = 'drought', duration = 28) {
    if (type === 'plague') {
      return this.applyPlague();
    }
    const shock = this.world.applyShock(type, duration, 'god');
    if (!shock) return null;
    this.logEvent({
      type: 'god',
      severity: 'warning',
      text: `上帝模式触发「${shock.label}」，预计持续 ${duration} 个周期。`,
      meta: { shock: type, duration },
    });
    return shock;
  }

  applyPlague() {
    const living = this.livingAgents;
    const targets = this.rng.shuffle(living).slice(0, Math.max(1, Math.floor(living.length * 0.3)));
    let died = 0;
    for (const agent of targets) {
      agent.health = Math.max(0, agent.health - this.rng.float(22, 58));
      agent.addMemory(this.day, 'plague', '一场疫病席卷了聚落。', 0.8);
      agent.morale = Math.max(0, agent.morale - 12);
      const fatal = agent.health <= 0 || this.rng.chance(0.06 + (1 - agent.health / 100) * 0.08);
      if (fatal) {
        this.kill(agent, '疫病');
        died += 1;
      }
    }
    this.logEvent({
      type: 'god',
      severity: 'danger',
      text: `上帝模式释放疫病：${targets.length} 人患病，${died} 人当场死亡。`,
      meta: { infected: targets.length, died },
    });
    this.refreshMetrics();
    return { infected: targets.length, died };
  }

  clearShock() {
    this.world.clearShock();
    this.logEvent({ type: 'god', severity: 'info', text: '上帝模式终止了当前气候异常。' });
  }

  getView(layer = 'civilization') {
    const living = this.livingAgents;
    const orgs = this.orgManager.snapshot(this.agents);
    const orgById = new Map(orgs.map((org) => [org.id, org]));
    const agentRows = living.map((agent) => {
      const org = agent.organizationId ? orgById.get(agent.organizationId) : null;
      return {
        id: agent.id,
        name: agent.name,
        sex: agent.sex,
        x: agent.x,
        y: agent.y,
        age: agent.age,
        stage: agent.stage,
        generation: agent.generation,
        occupation: agent.occupation,
        occupationLabel: agent.occupationLabel,
        wealth: Number(agent.wealth(this.market.prices).toFixed(2)),
        money: Number(agent.money.toFixed(2)),
        health: Number(agent.health.toFixed(1)),
        satiety: Number(agent.satiety.toFixed(1)),
        morale: Number(agent.morale.toFixed(1)),
        orgId: agent.organizationId,
        orgName: org?.name ?? null,
        orgRole: agent.orgRole,
        partnerId: agent.partnerId,
        lastAction: agent.lastDecision?.action ?? null,
        lastText: agent.lastDecision?.outcome ?? null,
        toolActive: agent.toolDurability > 0,
        children: agent.childrenIds.length,
      };
    });
    return {
      app: { name: 'Genesis', version: VERSION, seed: this.seed, createdAt: this.createdAt },
      day: this.day,
      running: this.running,
      stats: this.metrics,
      world: this.world.snapshot(),
      worldMap: this.world.mapSnapshot(layer),
      agents: agentRows,
      organizations: orgs,
      market: {
        prices: Object.fromEntries(GOOD_IDS.map((id) => [id, Number(this.market.prices[id].toFixed(3))])),
        history: this.market.history.slice(-260),
        recentTrades: this.market.recentTrades.slice(-24),
        daily: this.market.daily,
        totalTrades: this.market.totalTrades,
        lastAuction: this.market.lastAuction,
      },
      events: this.events.slice(-90),
      history: this.history.slice(-320),
      drivers: this.metrics.behaviorDrivers,
      llm: {
        enabled: false,
        note: '核心世界与智能体行为不调用大语言模型。',
      },
      configSummary: {
        seed: this.seed,
        population: this.config.world.initialAgents,
        foodPerCycle: this.config.agents.foodPerCycle,
        maturityAge: this.config.agents.maturityAge,
        reproductionCooldown: this.config.agents.reproductionCooldown,
        maxPopulation: this.config.agents.maxPopulation,
      },
    };
  }

  map(layer = 'civilization') {
    return {
      world: this.world.mapSnapshot(layer),
      agents: this.livingAgents.map((agent) => ({
        id: agent.id,
        x: agent.x,
        y: agent.y,
        name: agent.name,
        occupation: agent.occupation,
        wealth: Number(agent.wealth(this.market.prices).toFixed(2)),
        health: Number(agent.health.toFixed(1)),
        orgId: agent.organizationId,
        lastAction: agent.lastDecision?.action,
      })),
      day: this.day,
      map: layer,
    };
  }

  exportExperiment() {
    const agents = this.agents.map((agent) => {
      const detail = this.getAgentDetail(agent.id);
      return {
        ...detail,
        alive: agent.alive,
        actionCounts: agent.actionCounts,
        memories: agent.memories,
      };
    });
    return {
      format: 'genesis-experiment',
      version: VERSION,
      exportedAt: new Date().toISOString(),
      seed: this.seed,
      day: this.day,
      config: this.config,
      current: this.metrics,
      history: this.history,
      events: this.events,
      agents,
      organizations: this.orgManager.snapshot(this.agents),
      market: {
        prices: this.market.prices,
        lastTradePrices: this.market.lastTradePrices,
        history: this.market.history,
        recentTrades: this.market.recentTrades,
        totalTrades: this.market.totalTrades,
        totalVolume: this.market.totalVolume,
      },
      lineage: {
        totalBirths: this.totalBirths,
        totalDeaths: this.totalDeaths,
        living: this.livingAgents.length,
        exogenousMoney: this.exogenousMoney,
      },
      modelNotes: {
        ruleDriven: [
          'needs, metabolism, local resource search, movement, recipes, reproduction requirements, inheritance, organizations',
        ],
        learningDriven: [
          'Rescorla–Wagner action values from realised rewards, skill by doing, price belief updates from observed transactions',
        ],
        llmDriven: [],
        llmNote: 'No LLM calls are made in this run. The LLM field is reserved for an optional narrative adapter.',
      },
    };
  }

  summary() {
    const s = this.metrics;
    return {
      seed: this.seed,
      day: this.day,
      population: s.population,
      births: this.totalBirths,
      deaths: this.totalDeaths,
      gini: s.gini,
      trades: this.market.totalTrades,
      volume: Number(this.market.totalVolume.toFixed(1)),
      organizations: s.organizations,
      specialization: s.specialization,
      prices: s.prices,
      occupations: s.occupations,
      drivers: s.behaviorDrivers,
    };
  }
}

export { VERSION, DEFAULT_CONFIG };
