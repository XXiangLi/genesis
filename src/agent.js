import { GOODS, GOOD_IDS, OCCUPATIONS, TRAITS, SKILLS, LUXURY_IDS } from './config.js';
import { clamp } from './rng.js';

const TRAIT_KEYS = Object.keys(TRAITS);
const SKILL_KEYS = Object.keys(SKILLS);
const BASE_PRICES = Object.fromEntries(GOOD_IDS.map((id) => [id, GOODS[id].basePrice]));

function randomTrait(rng) {
  // Mixture of a broad uniform draw and a centred draw keeps populations
  // diverse without piling everyone at 0 or 1.
  const broad = rng.float(0.04, 0.96);
  const centred = clamp(rng.normal(0.5, 0.18), 0.03, 0.97);
  return rng.chance(0.6) ? centred : broad;
}

function inheritTrait(a, b, rng, mutationScale, key) {
  const base = (a + b) / 2;
  const mutation = rng.normal(0, mutationScale);
  return clamp(base + mutation, 0.02, 0.98);
}

function makeSkillSet(traits, rng) {
  const skills = {};
  for (const key of SKILL_KEYS) {
    const traitBias = key === 'foraging'
      ? traits.curiosity * 0.2 + traits.industriousness * 0.1
      : key === 'forestry'
        ? traits.industriousness * 0.25
        : key === 'mining'
          ? traits.industriousness * 0.22 + traits.patience * 0.08
          : key === 'crafting'
            ? traits.curiosity * 0.22 + traits.patience * 0.16
            : key === 'trading'
              ? traits.sociability * 0.18 + traits.competitiveness * 0.1
              : traits.riskTolerance * 0.22 + traits.competitiveness * 0.12;
    skills[key] = clamp(0.16 + traitBias + rng.float(0, 0.34), 0.08, 0.86);
  }
  return skills;
}

function initialInventory(config, rng) {
  return {
    food: rng.float(config.agents.startingFoodMin, config.agents.startingFoodMax),
    wood: rng.float(config.agents.startingWoodMin, config.agents.startingWoodMax),
    stone: rng.float(config.agents.startingStoneMin, config.agents.startingStoneMax),
    ore: rng.float(config.agents.startingOreMin, config.agents.startingOreMax),
    tools: rng.chance(0.16) ? 1 : 0,
    trinkets: 0,
  };
}

function ageStage(agent) {
  if (agent.age < agent.config.agents.maturityAge) return 'child';
  if (agent.age > agent.lifespan * 0.8) return 'elder';
  return 'adult';
}

export class Agent {
  constructor({ id, name, sex, age, lifespan, config, rng, world, traits, skills, inventory, money }) {
    this.id = id;
    this.name = name;
    this.sex = sex;
    this.config = config;
    this.x = 0;
    this.y = 0;
    this.alive = true;
    this.age = age;
    this.lifespan = lifespan;
    this.generation = 0;
    this.traits = traits;
    this.skills = skills;
    this.inventory = inventory;
    this.money = money;
    this.health = clamp(config.agents.baseHealth + rng.normal(0, 4), 60, 100);
    this.satiety = clamp(72 + rng.normal(0, 10), 35, 100);
    this.morale = clamp(62 + rng.normal(0, 12), 20, 95);
    this.toolDurability = 0;
    this.partnerId = null;
    this.parentIds = [];
    this.childrenIds = [];
    this.organizationId = null;
    this.orgRole = null;
    this.reproductionCooldown = 0;
    this.lastLuxuryDay = -20;
    this.priceBelief = {};
    for (const id2 of GOOD_IDS) {
      this.priceBelief[id2] = BASE_PRICES[id2] * rng.float(0.88, 1.14);
    }
    this.q = {};
    for (const key of ['forage', 'woodcut', 'mine', 'craft_tools', 'craft_trinket',
      'socialize', 'help', 'rest', 'raid', 'reproduce', 'play', 'wander']) {
      this.q[key] = rng.float(0.22, 0.48);
    }
    this.actionCounts = {};
    this.income = { food: 0, wood: 0, stone: 0, ore: 0, crafts: 0, raid: 0 };
    this.workValue = { food: 0, wood: 0, stone: 0, ore: 0, crafts: 0, raid: 0 };
    this.productionHistory = [];
    this.occupation = 'wanderer';
    this.occupationLabel = '游民';
    this.memories = [];
    this.relationships = new Map();
    this.lastDecision = null;
    this.births = 0;
    this.deaths = 0;
    this.totalProductionValue = 0;
    this.totalTrades = 0;
    this.bought = 0;
    this.sold = 0;
    this.distanceTravelled = 0;
    this._rng = rng;
    this._home = world ? { x: world.randomLandCell().x, y: world.randomLandCell().y } : null;
  }

  static createFounder({ id, name, config, rng, world, generation = 1 }) {
    const traits = {};
    for (const key of TRAIT_KEYS) traits[key] = randomTrait(rng);
    const skills = makeSkillSet(traits, rng);
    const age = rng.int(config.agents.startingAgeMin, config.agents.startingAgeMax);
    const lifespan = Math.max(
      age + rng.int(35, 210),
      rng.int(config.agents.lifespanMin, config.agents.lifespanMax),
    );
    const agent = new Agent({
      id,
      name,
      sex: rng.chance(0.5) ? 'F' : 'M',
      age,
      lifespan,
      config,
      rng,
      world,
      traits,
      skills,
      inventory: initialInventory(config, rng),
      money: rng.float(config.agents.initialMoneyMin, config.agents.initialMoneyMax),
    });
    agent.generation = generation;
    const cell = world.randomLandCell();
    agent.x = cell.x;
    agent.y = cell.y;
    agent._home = { x: cell.x, y: cell.y };
    agent.equipToolIfNeeded();
    agent.occupation = agent.computeOccupation();
    agent.occupationLabel = OCCUPATIONS[agent.occupation].label;
    return agent;
  }

  static createChild({ id, name, config, rng, world, parentA, parentB, generation }) {
    const traits = {};
    for (const key of TRAIT_KEYS) {
      traits[key] = inheritTrait(parentA.traits[key], parentB.traits[key], rng, config.agents.mutationScale, key);
    }
    const skills = {};
    for (const key of SKILL_KEYS) {
      const inherited = (parentA.skills[key] + parentB.skills[key]) / 2;
      skills[key] = clamp(inherited * 0.26 + rng.float(0.02, 0.16) + traits.curiosity * 0.08, 0.04, 0.62);
    }
    const lifespan = Math.round(clamp(
      (parentA.lifespan + parentB.lifespan) / 2 + rng.normal(0, 24),
      config.agents.lifespanMin,
      config.agents.lifespanMax + 45,
    ));
    const child = new Agent({
      id,
      name,
      sex: rng.chance(0.5) ? 'F' : 'M',
      age: 0,
      lifespan,
      config,
      rng,
      world,
      traits,
      skills,
      inventory: { food: 0, wood: 0, stone: 0, ore: 0, tools: 0, trinkets: 0 },
      money: 0,
    });
    child.generation = generation;
    child.x = parentA.x;
    child.y = parentA.y;
    child.parentIds = [parentA.id, parentB.id];
    child.health = clamp(75 + rng.normal(0, 8), 45, 100);
    child.satiety = 82;
    child.morale = 75;
    child.occupation = 'child';
    child.occupationLabel = OCCUPATIONS.child.label;
    child.remember('birth', `出生于 ${parentA.name} 与 ${parentB.name} 之间。`, 1);
    return child;
  }

  get isChild() {
    return this.age < this.config.agents.maturityAge;
  }

  get isAdult() {
    return this.age >= this.config.agents.maturityAge;
  }

  get isElder() {
    return this.age > this.lifespan * 0.8;
  }

  get stage() {
    return ageStage(this);
  }

  get aliveChildren() {
    return this.childrenIds.length;
  }

  get totalStock() {
    return Object.values(this.inventory).reduce((a, b) => a + b, 0);
  }

  get carriedFood() {
    return this.inventory.food;
  }

  get toolActive() {
    return this.toolDurability > 0;
  }

  get workingToolBonus() {
    return this.toolDurability > 0 ? 0.24 : 0;
  }

  remember(type, text, weight = 0.5, meta = {}) {
    this.memories.push({
      day: this._lastDay ?? 0,
      type,
      text,
      weight,
      ...meta,
    });
    const limit = this.config.simulation.agentMemoryLimit;
    if (this.memories.length > limit) this.memories.splice(0, this.memories.length - limit);
  }

  addMemory(day, type, text, weight = 0.5, meta = {}) {
    this.memories.push({ day, type, text, weight, ...meta });
    const limit = this.config.simulation.agentMemoryLimit;
    if (this.memories.length > limit) this.memories.splice(0, this.memories.length - limit);
  }

  affinityWith(otherId) {
    return this.relationships.get(otherId)?.affinity ?? 0;
  }

  trustWith(otherId) {
    return this.relationships.get(otherId)?.trust ?? 0;
  }

  relationship(otherId) {
    if (!this.relationships.has(otherId)) {
      this.relationships.set(otherId, {
        affinity: 0,
        trust: 0,
        interactions: 0,
        lastDay: -1,
        kin: false,
      });
    }
    return this.relationships.get(otherId);
  }

  adjustAffinity(other, delta, day) {
    const rel = this.relationship(other.id);
    rel.affinity = clamp(rel.affinity + delta, -1, 1);
    rel.trust = clamp(rel.trust + delta * 0.7, -1, 1);
    rel.interactions += 1;
    rel.lastDay = day;
    return rel.affinity;
  }

  markKin(other) {
    const rel = this.relationship(other.id);
    rel.kin = true;
    rel.affinity = Math.max(rel.affinity, 0.55);
    rel.trust = Math.max(rel.trust, 0.45);
  }

  dropDeadWeight(ctx) {
    const capacity = this.config.agents.maxInventory;
    if (this.totalStock < capacity * 0.88) return;
    // Carrying capacity is physical. Rational agents abandon low-value bulk
    // rather than starving next to unsellable trinkets. This is a rule, and
    // the discarded goods genuinely leave the economy.
    const candidates = ['trinkets', 'wood', 'stone', 'ore']
      .filter((good) => (this.inventory[good] || 0) > 0.2)
      .sort((a, b) => {
        const priceA = ctx.market.priceOf(a) / Math.max(0.1, (this.inventory[a] || 0));
        const priceB = ctx.market.priceOf(b) / Math.max(0.1, (this.inventory[b] || 0));
        return priceA - priceB;
      });
    let dropped = 0;
    for (const good of candidates) {
      if (this.totalStock <= capacity * 0.68) break;
      const keep = good === 'ore' ? Math.min(1.5, this.inventory[good]) : Math.min(1, this.inventory[good]);
      const excess = Math.max(0, this.inventory[good] - keep);
      const amount = Math.min(excess, this.totalStock - capacity * 0.68);
      if (amount > 0.05) {
        this.inventory[good] -= amount;
        dropped += amount;
      }
    }
    if (dropped > 0.5 && (this._lastDay ?? 0) - (this.lastDiscardDay ?? -99) > 12) {
      this.lastDiscardDay = this._lastDay ?? 0;
      this.addMemory(ctx.day, 'storage', `丢弃了约 ${dropped.toFixed(1)} 单位无法售出的积压物资。`, 0.2);
    }
  }

  equipToolIfNeeded() {
    if (this.toolDurability > 0) return;
    if (this.inventory.tools >= 1) {
      this.inventory.tools -= 1;
      this.toolDurability = 46;
    }
  }

  desiredStock(good) {
    switch (good) {
      case 'food':
        return 4.0 + Math.min(2, this.childrenIds.length * 0.4);
      case 'wood':
        return 1.35;
      case 'stone':
        return 0.8;
      case 'ore':
        return 0.22;
      case 'tools':
        return this.toolDurability > 8 ? 0 : 1;
      case 'trinkets': {
        const base = clamp((this.traits.sociability * 0.55 + this.money / 90) - 0.18, 0, 1.1);
        const price = this.priceBelief.trinkets || 6;
        const cheapness = clamp(Math.pow(6 / Math.max(0.2, price), 0.55), 0.55, 3.2);
        return clamp(base * cheapness, 0, 2.4);
      }
      default:
        return 1;
    }
  }

  urgencyFor(good) {
    if (good === 'food') {
      if (this.satiety < 25) return 1;
      if (this.inventory.food < 1) return 0.82;
      if (this.inventory.food < 2.5) return 0.5;
      return 0.22;
    }
    if (good === 'tools') return this.toolDurability <= 8 ? 0.62 : 0.1;
    if (good === 'trinkets') return 0.08;
    const recipeNeed = good === 'wood' || good === 'stone' || good === 'ore';
    return recipeNeed ? 0.3 : 0.15;
  }

  wealth(prices) {
    let value = this.money;
    for (const good of GOOD_IDS) {
      value += (this.inventory[good] || 0) * (prices?.[good] ?? BASE_PRICES[good]);
    }
    if (this.toolDurability > 0) {
      value += (this.toolDurability / 46) * (prices?.tools ?? BASE_PRICES.tools);
    }
    return value;
  }

  beginCycle(ctx) {
    const { day, world, sim } = ctx;
    this._lastDay = day;
    this.age += 1;
    this.reproductionCooldown = Math.max(0, this.reproductionCooldown - 1);
    this.satiety = clamp(this.satiety - this.config.agents.hungerDecay, 0, 100);
    this.morale = clamp(this.morale - 0.06, 0, 100);

    const need = this.isChild ? this.config.agents.childFoodPerCycle : this.config.agents.foodPerCycle;
    if (this.inventory.food > 0) {
      const appetite = this.satiety < 30 ? need * 1.7 : need;
      const eaten = Math.min(this.inventory.food, appetite);
      this.inventory.food -= eaten;
      this.satiety = clamp(this.satiety + (eaten / Math.max(0.01, need)) * this.config.agents.eatSatiety, 0, 100);
    }

    if (this.satiety <= 0) {
      this.health -= 2.8;
    } else if (this.satiety < 22) {
      this.health -= 1.0;
    } else if (this.satiety > 55) {
      this.health += 0.18;
    }
    if (this.satiety < 45) this.morale = clamp(this.morale - 0.5, 0, 100);
    this.health = clamp(this.health, 0, 100);

    // Tool wear: tools are productive capital that depreciates.
    if (this.toolDurability > 0) {
      this.toolDurability = Math.max(0, this.toolDurability - 1.0);
    }
    this.equipToolIfNeeded();

    // Luxury consumption is a private, utility-driven act, not a scripted
    // status assignment. Wealthier / more sociable agents consume more.
    if (this.inventory.trinkets > 0 && this.morale < 90
      && ctx.rng.chance(0.05 + this.traits.sociability * 0.04)) {
      this.inventory.trinkets -= 1;
      this.morale = clamp(this.morale + 15, 0, 100);
      this.lastLuxuryDay = day;
      this.addMemory(day, 'luxury', '用一件饰物改善了生活。', 0.35);
    }

    this.dropDeadWeight(ctx);

    // Social ties and work identities fade slowly when unused.
    for (const value of Object.keys(this.workValue)) {
      this.workValue[value] *= 0.966;
    }
    if (this.organizationId && !sim.orgManager.get(this.organizationId)) {
      this.organizationId = null;
      this.orgRole = null;
    }
  }

  effectiveSkill(skill, toolBonus = true) {
    const base = this.skills[skill] ?? 0.2;
    const tool = toolBonus && (skill === 'foraging' || skill === 'forestry' || skill === 'mining' || skill === 'crafting')
      ? this.workingToolBonus
      : 0;
    const health = 0.62 + (this.health / 100) * 0.38;
    const satiety = 0.84 + (this.satiety / 100) * 0.16;
    return clamp((base + tool) * health * satiety, 0.02, 1.45);
  }

  trainSkill(skill, amount) {
    this.skills[skill] = clamp((this.skills[skill] ?? 0.1) + amount, 0.02, 1.15);
  }

  recordWork(category, value) {
    if (!(category in this.workValue)) this.workValue[category] = 0;
    this.workValue[category] += Math.max(0, value);
    this.totalProductionValue += Math.max(0, value);
    this.productionHistory.push({ day: this._lastDay ?? 0, category, value: Math.max(0, value) });
    if (this.productionHistory.length > 24) this.productionHistory.shift();
  }

  computeOccupation() {
    if (this.isChild) return 'child';
    // Occupation is the mode of recent productive actions, not a label that
    // can stick to an agent forever after one lucky craft. A new role only
    // emerges from repeated behaviour.
    const cutoff = (this._lastDay ?? 0) - 36;
    const recent = this.productionHistory.filter((entry) => entry.day >= cutoff).slice(-16);
    if (recent.length === 0) return 'wanderer';
    const counts = {};
    const values = {};
    for (const entry of recent) {
      counts[entry.category] = (counts[entry.category] || 0) + 1;
      values[entry.category] = (values[entry.category] || 0) + (entry.value || 0);
    }
    const totalValue = Object.values(values).reduce((a, b) => a + b, 0);
    if (totalValue <= 0) return 'wanderer';
    const ranked = Object.entries(values).sort((a, b) => b[1] - a[1]);
    const [top] = ranked;
    const share = top[1] / totalValue;
    if (counts[top[0]] < 2 || share < 0.4) {
      return recent.length >= 2 ? 'mixed' : 'wanderer';
    }
    if (top[0] === 'raid') return 'raider';
    if (top[0] === 'food') return 'forager';
    if (top[0] === 'wood') return 'lumberjack';
    if (top[0] === 'stone' || top[0] === 'ore') return 'miner';
    if (top[0] === 'crafts') return 'artisan';
    return 'mixed';
  }

  updateOccupation() {
    const next = this.computeOccupation();
    this.occupation = next;
    this.occupationLabel = OCCUPATIONS[next].label;
    return next;
  }

  chooseWeighted(agents, rng) {
    return rng.weighted(agents, (other) => {
      if (!other || other.id === this.id || !other.alive) return 0;
      const rel = this.affinityWith(other.id);
      const distance = Math.max(Math.abs(other.x - this.x), Math.abs(other.y - this.y));
      return Math.max(0.05, 1 - distance / 9) * (0.6 + this.traits.sociability) * (1 + rel * 0.7);
    });
  }

  learn(actionKey, reward, chosen) {
    const qBefore = this.q[actionKey] ?? 0.3;
    const alpha = 0.075 + this.traits.curiosity * 0.035;
    const qAfter = clamp(qBefore + alpha * (clamp(reward, 0, 1) - qBefore), 0, 1);
    this.q[actionKey] = qAfter;
    this.actionCounts[actionKey] = (this.actionCounts[actionKey] || 0) + 1;
    if (this.lastDecision) {
      this.lastDecision.qBefore = qBefore;
      this.lastDecision.qAfter = qAfter;
      this.lastDecision.reward = reward;
      this.lastDecision.action = actionKey;
      this.lastDecision.chosen = chosen;
    }
  }

  updatePriceBelief(good, observed, weight = 0.12) {
    if (!(good in this.priceBelief)) return;
    this.priceBelief[good] = clamp(
      this.priceBelief[good] * (1 - weight) + observed * weight,
      0.04,
      500,
    );
  }

  snapshot(prices, options = {}) {
    const rels = [];
    for (const [id, rel] of this.relationships) {
      if (rel.affinity > 0.05 || rel.kin) {
        rels.push({ id, affinity: Number(rel.affinity.toFixed(3)), trust: Number(rel.trust.toFixed(3)), kin: rel.kin });
      }
    }
    rels.sort((a, b) => b.affinity - a.affinity);
    const wealth = this.wealth(prices);
    const detail = options.detail !== false;
    return {
      id: this.id,
      name: this.name,
      sex: this.sex,
      age: this.age,
      lifespan: this.lifespan,
      isChild: this.isChild,
      generation: this.generation,
      x: this.x,
      y: this.y,
      alive: this.alive,
      stage: this.stage,
      health: Number(this.health.toFixed(2)),
      satiety: Number(this.satiety.toFixed(2)),
      morale: Number(this.morale.toFixed(2)),
      money: Number(this.money.toFixed(2)),
      wealth: Number(wealth.toFixed(2)),
      inventory: Object.fromEntries(GOOD_IDS.map((g) => [g, Number((this.inventory[g] || 0).toFixed(2))])),
      toolDurability: Number(this.toolDurability.toFixed(1)),
      skills: detail ? Object.fromEntries(SKILL_KEYS.map((s) => [s, Number(this.skills[s].toFixed(3))])) : undefined,
      traits: detail ? Object.fromEntries(TRAIT_KEYS.map((t) => [t, Number(this.traits[t].toFixed(3))])) : undefined,
      q: detail ? Object.fromEntries(Object.entries(this.q).map(([k, v]) => [k, Number(v.toFixed(3))])) : undefined,
      occupation: this.occupation,
      occupationLabel: this.occupationLabel,
      organizationId: this.organizationId,
      orgRole: this.orgRole,
      partnerId: this.partnerId,
      parentIds: this.parentIds.slice(),
      childrenIds: this.childrenIds.slice(),
      birthDay: options.birthDay,
      relationships: detail ? rels.slice(0, 8) : rels.length,
      memories: detail ? this.memories.slice(-12).reverse() : undefined,
      lastDecision: detail ? this.lastDecision : undefined,
      actionCounts: detail ? this.actionCounts : undefined,
      workValue: detail ? Object.fromEntries(Object.entries(this.workValue).map(([k, v]) => [k, Number(v.toFixed(2))])) : undefined,
      totalProductionValue: Number(this.totalProductionValue.toFixed(2)),
      totalTrades: this.totalTrades,
      distanceTravelled: Number(this.distanceTravelled.toFixed(0)),
      provenance: detail ? this.provenance() : undefined,
    };
  }

  provenance() {
    const d = this.lastDecision;
    if (!d) {
      return { rule: 0.55, learning: 0.35, stochastic: 0.1, llm: 0 };
    }
    const rule = Math.abs(d.components.rule ?? 0);
    const learning = Math.abs(d.components.learning ?? 0);
    const stochastic = Math.abs(d.components.exploration ?? 0);
    const total = Math.max(0.0001, rule + learning + stochastic);
    return {
      rule: Number((rule / total).toFixed(3)),
      learning: Number((learning / total).toFixed(3)),
      stochastic: Number((stochastic / total).toFixed(3)),
      llm: 0,
    };
  }
}

export { BASE_PRICES, TRAIT_KEYS, SKILL_KEYS };
