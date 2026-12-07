import { GOODS, RECIPES } from './config.js';
import { clamp } from './rng.js';

const GATHER_ACTIONS = {
  forage: { id: 'forage', resource: 'food', skill: 'foraging', category: 'food', label: '采集食物', base: 1.34 },
  woodcut: { id: 'woodcut', resource: 'wood', skill: 'forestry', category: 'wood', label: '砍伐木材', base: 1.18 },
  mine: { id: 'mine', resource: 'stone', skill: 'mining', category: 'stone', label: '开掘石矿', base: 1.02 },
};

function nearbyAgents(agent, ctx, radius = 6, includeChildren = true) {
  return ctx.agents.filter((other) => {
    if (other.id === agent.id || !other.alive) return false;
    if (!includeChildren && other.isChild) return false;
    const distance = Math.max(Math.abs(other.x - agent.x), Math.abs(other.y - agent.y));
    return distance <= radius;
  });
}

function meanSkill(agent) {
  const values = Object.values(agent.skills);
  return values.reduce((sum, value) => sum + value, 0) / Math.max(1, values.length);
}

function skillEdge(agent, skill) {
  return (agent.skills[skill] ?? 0.2) - meanSkill(agent);
}

function foodPressure(agent) {
  // A household with cash can substitute market purchases for self-provision.
  // This makes specialisation viable: a cash-rich artisan does not have to
  // drop everything to forage merely because the pantry is low, while a poor
  // household still feels the full subsistence pressure.
  const foodPrice = Math.max(0.25, agent.priceBelief.food || 2);
  const marketAccess = clamp(agent.money / (foodPrice * 1.6), 0, 2.2) * 0.38;
  const effectiveFood = agent.inventory.food + marketAccess;
  return clamp((4 - effectiveFood) / 4, 0, 1) * 0.55
    + clamp((55 - agent.satiety) / 55, 0, 1) * 0.9;
}

function findMate(agent, ctx) {
  if (agent.isChild || agent.reproductionCooldown > 0) return null;
  if (agent.health < 52 || agent.satiety < 38) return null;
  if (agent.inventory.food < 1.5 || agent.money < 2.8) return null;
  const candidates = nearbyAgents(agent, ctx, 11, false).filter((other) => {
    if (other.sex === agent.sex) return false;
    if (other.reproductionCooldown > 0 || other.isChild) return false;
    if (other.health < 48 || other.satiety < 34) return false;
    if (other.inventory.food < 1.3 || other.money < 2.2) return false;
    return agent.affinityWith(other.id) >= agent.config.agents.reproductionMinAffinity
      || agent.partnerId === other.id;
  });
  if (candidates.length === 0) return null;
  return ctx.rng.weighted(candidates, (other) => 0.2 + Math.max(0, agent.affinityWith(other.id)));
}

function gatherScore(def, agent, ctx) {
  const resource = def.resource;
  const price = ctx.market.priceOf(resource);
  const skill = agent.effectiveSkill(def.skill);
  const pressure = resource === 'food' ? foodPressure(agent) : 0;
  const need = resource === 'food' ? 0.25 + pressure * 2.15 : 0.1 + pressure * 0.35;
  const expected = def.base * (0.55 + skill * 0.95) * (resource === 'food' ? 1 : 1);
  const material = (expected * price) / 6.5 + (resource === 'wood' || resource === 'stone' ? agent.traits.industriousness * 0.08 : 0);
  const trait = agent.traits.industriousness * 0.42
    + (resource === 'food' ? agent.traits.curiosity * 0.16 : agent.traits.patience * 0.16)
    - (resource === 'stone' ? agent.traits.riskTolerance * 0.05 : 0)
    + skillEdge(agent, def.skill) * 0.85;
  const learning = agent.q[def.id] * 1.35;
  let reason;
  if (resource === 'food' && pressure > 0.7) reason = '食物储备告急，优先采集食物';
  else if (resource === 'wood' && ctx.market.priceOf('wood') > ctx.market.priceOf('food')) reason = '木材价格相对较高，转向伐木';
  else reason = `按本地资源与「${GOODS[resource].label}」价格选择${def.label}`;
  return {
    value: need + material + trait + learning,
    components: { need, material, trait, learning, exploration: 0 },
    reason,
  };
}

function craftScore(recipeGood, agent, ctx) {
  const recipe = RECIPES[recipeGood];
  const price = ctx.market.priceOf(recipeGood);
  const outputPrice = price;
  const inputs = Object.entries(recipe)
    .filter(([key]) => key !== 'skill' && key !== 'labor')
    .reduce((sum, [key, qty]) => sum + qty * ctx.market.priceOf(key), 0);
  const expectedOutput = 1 + agent.effectiveSkill('crafting') * 0.42;
  const profit = expectedOutput * outputPrice - inputs;
  const ownUse = recipeGood === 'tools' && agent.toolDurability <= 20 ? 2.2 : 0;
  const need = 0.22 + ownUse + Math.max(0, profit) / 7;
  const material = clamp(profit / 8, -0.5, 1.2);
  const trait = agent.traits.curiosity * 0.34 + agent.traits.patience * 0.38 + agent.traits.industriousness * 0.18
    + skillEdge(agent, 'crafting') * 0.95 + (agent.skills.crafting - 0.45) * 0.3;
  const learning = agent.q[`craft_${recipeGood === 'tools' ? 'tools' : 'trinket'}`] * 1.28;
  return {
    value: need + material + trait + learning,
    components: { need, material, trait, learning, exploration: 0 },
    reason: ownUse > 0 ? '现有工具磨损，制造自用工具' : `比较投入成本与「${GOODS[recipeGood].label}」售价后决定生产`,
  };
}

function availableRecipe(agent, recipeGood) {
  const recipe = RECIPES[recipeGood];
  if ((agent.inventory[recipeGood] || 0) >= 1.2) return false;
  return Object.entries(recipe)
    .filter(([key]) => key !== 'skill' && key !== 'labor')
    .every(([key, qty]) => (agent.inventory[key] || 0) >= qty);
}

function executeGather(def, agent, ctx) {
  const target = ctx.world.bestCell(agent.x, agent.y, def.resource, 6);
  if (!target) {
    const cell = ctx.world.randomLandCell();
    ctx.world.moveToward(agent, cell);
    return {
      reward: 0.08,
      text: `附近没有可采的${GOODS[def.resource].label}，向未知地带移动。`,
      travel: true,
    };
  }
  const beforeX = agent.x;
  const beforeY = agent.y;
  ctx.world.moveToward(agent, target);
  agent.distanceTravelled += Math.max(Math.abs(agent.x - beforeX), Math.abs(agent.y - beforeY));
  const distance = Math.max(Math.abs(target.x - agent.x), Math.abs(target.y - agent.y));
  if (distance > 1) {
    return {
      reward: 0.12,
      text: `向${target.terrainLabel}中的${GOODS[def.resource].label}产地移动。`,
      travel: true,
    };
  }
  const skill = agent.effectiveSkill(def.skill);
  const seasonalFood = def.resource === 'food' ? ctx.world.seasonFactor : 1;
  const climate = def.resource === 'food' ? clamp(0.7 + ctx.world.climateProductivity * 0.3, 0.4, 1.3) : 1;
  let requested = def.base * target.yield[def.resource] * (0.52 + skill * 1.02)
    * seasonalFood * climate * ctx.rng.float(0.83, 1.17);
  requested = Math.max(0.04, requested);
  const capacity = Math.max(0, agent.config.agents.maxInventory - agent.totalStock);
  requested = Math.min(requested, capacity);
  const produced = {};
  const primary = ctx.world.harvest(target, def.resource, requested);
  if (primary > 0) produced[def.resource] = primary;
  agent.inventory[def.resource] = (agent.inventory[def.resource] || 0) + primary;

  if (def.resource === 'stone') {
    const oreSkill = agent.effectiveSkill('mining');
    const oreReq = Math.min(0.42 * target.yield.ore * (0.5 + oreSkill), capacity - primary);
    if (oreReq > 0.01) {
      const ore = ctx.world.harvest(target, 'ore', oreReq * ctx.rng.float(0.7, 1.3));
      if (ore > 0.005) {
        produced.ore = ore;
        agent.inventory.ore = (agent.inventory.ore || 0) + ore;
      }
    }
  }

  let value = 0;
  for (const [id, qty] of Object.entries(produced)) {
    const lineValue = qty * ctx.market.priceOf(id);
    value += lineValue;
    ctx.sim.recordProduction(id, qty, lineValue, agent);
  }
  agent.recordWork(def.category, value);
  agent.trainSkill(def.skill, 0.0022 + agent.traits.industriousness * 0.0012);
  agent.equipToolIfNeeded();
  agent.morale = clamp(agent.morale + 0.1, 0, 100);
  if (ctx.rng.chance(0.055)) {
    agent.addMemory(ctx.day, 'work', `在${target.terrainLabel}采得${formatResource(produced)}。`, 0.25);
  }
  const reward = clamp(0.2 + value / 5.2 + (produced.food ? 0.07 : 0), 0, 1);
  return {
    reward,
    text: `在${target.terrainLabel}${def.label}，获得${formatResource(produced)}。`,
    produced,
    value,
    target: { x: target.x, y: target.y },
  };
}

function formatResource(produced) {
  const parts = Object.entries(produced).map(([id, qty]) => `${GOODS[id].label} ${qty.toFixed(1)}`);
  return parts.length ? parts.join('、') : '少量资源';
}

function executeCraft(recipeGood, agent, ctx) {
  const recipe = RECIPES[recipeGood];
  if (!availableRecipe(agent, recipeGood)) {
    agent.morale = clamp(agent.morale - 0.2, 0, 100);
    return { reward: 0.1, text: '材料不足，未能完成制作。' };
  }
  for (const [key, qty] of Object.entries(recipe)) {
    if (key === 'skill' || key === 'labor') continue;
    agent.inventory[key] -= qty;
  }
  const skill = agent.effectiveSkill('crafting');
  const output = 1 + skill * 0.5 + ctx.rng.float(-0.08, 0.18);
  agent.inventory[recipeGood] = (agent.inventory[recipeGood] || 0) + output;
  agent.equipToolIfNeeded();
  agent.trainSkill('crafting', 0.0028);
  const value = output * ctx.market.priceOf(recipeGood);
  ctx.sim.recordProduction('crafts', output, value, agent);
  agent.recordWork('crafts', value);
  agent.morale = clamp(agent.morale + 0.35, 0, 100);
  agent.addMemory(ctx.day, 'craft', `制成${GOODS[recipeGood].label} ${output.toFixed(2)} 件。`, 0.35);
  const reward = clamp(0.18 + value / 6.5, 0, 1);
  return {
    reward,
    text: `完成 ${output.toFixed(2)} 件${GOODS[recipeGood].label}的制作。`,
    produced: { [recipeGood]: output },
    value,
  };
}

function executeSocialize(agent, ctx) {
  const nearby = nearbyAgents(agent, ctx, 7, true);
  if (nearby.length === 0) {
    const target = ctx.world.randomLandCell();
    ctx.world.moveToward(agent, target);
    return { reward: 0.1, text: '独自行走，寻找其他人的踪迹。' };
  }
  const other = agent.chooseWeighted(nearby, ctx.rng);
  if (!other) return { reward: 0.1, text: '没有遇到可交谈的人。' };
  const similarity = 1 - Object.keys(agent.traits)
    .reduce((sum, key) => sum + Math.abs(agent.traits[key] - other.traits[key]), 0) / Object.keys(agent.traits).length;
  const mutuality = (agent.traits.sociability + other.traits.sociability) / 2;
  const delta = clamp(0.018 + similarity * 0.045 + mutuality * 0.02 + ctx.rng.float(0, 0.012), 0, 0.11);
  agent.adjustAffinity(other, delta, ctx.day);
  other.adjustAffinity(agent, delta * ctx.rng.float(0.82, 1.08), ctx.day);
  const skillKey = ctx.rng.pick(Object.keys(agent.skills));
  const learned = Math.min(agent.skills[skillKey], other.skills[skillKey]) * 0.0007;
  agent.trainSkill(skillKey, learned);
  other.trainSkill(skillKey, learned * 0.7);
  agent.morale = clamp(agent.morale + 0.9, 0, 100);
  other.morale = clamp(other.morale + 0.7, 0, 100);
  agent.addMemory(ctx.day, 'social', `与 ${other.name} 交谈，彼此更熟悉了一点。`, 0.3);
  other.addMemory(ctx.day, 'social', `与 ${agent.name} 交谈。`, 0.2);

  if (agent.partnerId === null && other.partnerId === null && agent.sex !== other.sex
    && agent.isAdult && other.isAdult && agent.affinityWith(other.id) >= 0.32
    && other.affinityWith(agent.id) >= 0.26) {
    agent.partnerId = other.id;
    other.partnerId = agent.id;
    agent.markKin(other);
    other.markKin(agent);
    ctx.sim.logEvent({
      type: 'bond',
      severity: 'info',
      text: `${agent.name} 与 ${other.name} 结为伴侣。`,
      agentIds: [agent.id, other.id],
    });
  }

  // Organizations are not spawned by scenario code: they can only arise from
  // an actual high-affinity relationship that just crossed the threshold.
  if (!agent.organizationId && !other.organizationId) {
    ctx.sim.orgManager.maybeForm(agent, other, ctx);
  } else if (agent.organizationId && !other.organizationId) {
    ctx.sim.orgManager.maybeInvite(agent, other, ctx);
  } else if (other.organizationId && !agent.organizationId) {
    ctx.sim.orgManager.maybeInvite(other, agent, ctx);
  }

  return {
    reward: clamp(0.22 + delta * 4.5, 0, 1),
    text: `与 ${other.name} 交流，亲近度 +${delta.toFixed(3)}。`,
  };
}

function executeHelp(agent, ctx) {
  const needy = nearbyAgents(agent, ctx, 6, true).filter((other) => other.satiety < 38 || other.inventory.food < 0.6);
  if (needy.length === 0 || agent.inventory.food < 1.2) {
    return { reward: 0.12, text: '附近没有需要立即帮助的人。' };
  }
  const target = ctx.rng.weighted(needy, (other) => 0.3 + (1 - agent.affinityWith(other.id)));
  const amount = Math.min(0.9, agent.inventory.food - 0.8, 1.5);
  if (amount <= 0.05) return { reward: 0.1, text: '自己的食物不足，无法分享。' };
  agent.inventory.food -= amount;
  target.inventory.food += amount;
  agent.adjustAffinity(target, 0.055, ctx.day);
  target.adjustAffinity(agent, 0.1, ctx.day);
  target.morale = clamp(target.morale + 4, 0, 100);
  agent.addMemory(ctx.day, 'help', `把 ${amount.toFixed(1)} 份食物分享给 ${target.name}。`, 0.6);
  target.addMemory(ctx.day, 'help', `${agent.name} 在自己困难时分享了食物。`, 0.85);
  return {
    reward: clamp(0.3 + agent.traits.altruism * 0.35, 0, 1),
    text: `向 ${target.name} 分享 ${amount.toFixed(1)} 份食物。`,
  };
}

function executeRest(agent, ctx) {
  const recovery = 0.7 + agent.traits.patience * 0.6 + (agent.satiety > 40 ? 0.25 : 0);
  agent.health = clamp(agent.health + recovery, 0, 100);
  agent.morale = clamp(agent.morale + 2.4, 0, 100);
  if (ctx.rng.chance(0.06)) {
    const cell = ctx.world.randomLandCell();
    ctx.world.moveToward(agent, cell);
  }
  return {
    reward: clamp(0.18 + recovery / 4, 0, 1),
    text: `停下来休整，恢复 ${recovery.toFixed(1)} 点健康。`,
  };
}

function executeRaid(agent, ctx) {
  const targets = nearbyAgents(agent, ctx, 5, false).filter(
    (other) => other.money > 1 || other.inventory.food > 1,
  );
  if (targets.length === 0) return { reward: 0.08, text: '饥饿，但附近无人可以下手。' };
  let target = ctx.rng.weighted(targets, (other) => {
    const loot = other.money + other.inventory.food * ctx.market.priceOf('food');
    return (0.2 + loot / 10) / (0.5 + other.skills.combat + other.health / 120);
  });
  if (!target) target = targets[0];
  const attack = agent.effectiveSkill('combat') + agent.health / 260 + agent.traits.riskTolerance * 0.18;
  const defense = target.effectiveSkill('combat') + target.health / 240;
  const success = ctx.rng.chance(clamp(0.42 + (attack - defense) * 0.55, 0.08, 0.88));
  agent.adjustAffinity(target, -0.45, ctx.day);
  target.adjustAffinity(agent, -0.6, ctx.day);
  agent.trainSkill('combat', 0.0035);
  target.trainSkill('combat', 0.002);
  if (success) {
    const foodLoot = Math.min(target.inventory.food * 0.35, 2.2);
    const moneyLoot = Math.min(target.money * 0.22, 5.5);
    target.inventory.food -= foodLoot;
    target.money -= moneyLoot;
    agent.inventory.food += foodLoot;
    agent.money += moneyLoot;
    target.health = clamp(target.health - ctx.rng.float(4, 11), 0, 100);
    agent.health = clamp(agent.health - ctx.rng.float(0, 4), 0, 100);
    const value = foodLoot * ctx.market.priceOf('food') + moneyLoot;
    agent.recordWork('raid', value);
    agent.morale = clamp(agent.morale - 1.5, 0, 100);
    agent.addMemory(ctx.day, 'raid', `在饥饿中袭击了 ${target.name}，夺走价值 ${value.toFixed(1)} 的物资。`, 0.9);
    target.addMemory(ctx.day, 'raid', `遭到 ${agent.name} 的袭击，失去食物和财物。`, 1);
    ctx.sim.logEvent({
      type: 'conflict',
      severity: 'warning',
      text: `${agent.name} 袭击了 ${target.name}，夺走 ${moneyLoot.toFixed(1)} 货币与 ${foodLoot.toFixed(1)} 份食物。`,
      agentIds: [agent.id, target.id],
    });
    return { reward: clamp(0.28 + value / 12, 0, 1), text: `袭击 ${target.name}，夺得价值 ${value.toFixed(1)} 的物资。` };
  }
  agent.health = clamp(agent.health - ctx.rng.float(5, 13), 0, 100);
  target.health = clamp(target.health - ctx.rng.float(1, 5), 0, 100);
  agent.addMemory(ctx.day, 'raid', `试图袭击 ${target.name}，但失败了。`, 0.8);
  target.addMemory(ctx.day, 'raid', `击退了 ${agent.name} 的袭击。`, 0.8);
  ctx.sim.logEvent({
    type: 'conflict',
    severity: 'warning',
    text: `${agent.name} 袭击 ${target.name} 失败，双方受伤。`,
    agentIds: [agent.id, target.id],
  });
  return { reward: 0.03, text: `袭击 ${target.name} 失败，自己受伤。` };
}

function executeReproduce(agent, ctx) {
  const mate = findMate(agent, ctx);
  if (!mate) return { reward: 0.08, text: '没有合适的伴侣，放弃了生育。' };
  const child = ctx.sim.reproduce(agent, mate);
  if (!child) return { reward: 0.08, text: '生育条件不足。' };
  return {
    reward: 0.86,
    text: `与 ${mate.name} 共同抚养了新生命 ${child.name}。`,
    childId: child.id,
  };
}

function executePlay(agent, ctx) {
  const otherChildren = nearbyAgents(agent, ctx, 8, true).filter((a) => a.isChild);
  if (otherChildren.length > 0 && ctx.rng.chance(0.55)) {
    const friend = ctx.rng.pick(otherChildren);
    agent.adjustAffinity(friend, 0.035, ctx.day);
    friend.adjustAffinity(agent, 0.03, ctx.day);
    agent.morale = clamp(agent.morale + 4, 0, 100);
    friend.morale = clamp(friend.morale + 3, 0, 100);
  }
  const skill = ctx.rng.pick(Object.keys(agent.skills));
  agent.trainSkill(skill, 0.0018);
  const cell = ctx.world.randomLandCell();
  ctx.world.moveToward(agent, cell);
  return {
    reward: clamp(0.24 + agent.morale / 300, 0, 0.7),
    text: otherChildren.length ? '和同伴在聚落附近玩耍，学习模仿。' : '独自在附近玩耍，练习技能。',
  };
}

function executeWander(agent, ctx) {
  const cell = ctx.world.randomLandCell();
  ctx.world.moveToward(agent, cell);
  return { reward: 0.08, text: '没有明确计划，四处游荡。' };
}

function mateAvailability(agent, ctx) {
  if (agent.isChild || agent.reproductionCooldown > 0) return false;
  if (agent.health < 52 || agent.satiety < 38) return false;
  if (agent.inventory.food < 1.5 || agent.money < 2.8) return false;
  return Boolean(findMate(agent, ctx));
}

export const CORE_ACTIONS = [
  {
    id: 'forage',
    label: '采集食物',
    category: 'subsistence',
    available: (agent) => !agent.isChild,
    score: (agent, ctx) => gatherScore(GATHER_ACTIONS.forage, agent, ctx),
    execute: (agent, ctx) => executeGather(GATHER_ACTIONS.forage, agent, ctx),
  },
  {
    id: 'woodcut',
    label: '砍伐木材',
    category: 'production',
    available: (agent) => !agent.isChild,
    score: (agent, ctx) => gatherScore(GATHER_ACTIONS.woodcut, agent, ctx),
    execute: (agent, ctx) => executeGather(GATHER_ACTIONS.woodcut, agent, ctx),
  },
  {
    id: 'mine',
    label: '开掘石矿',
    category: 'production',
    available: (agent) => !agent.isChild,
    score: (agent, ctx) => gatherScore(GATHER_ACTIONS.mine, agent, ctx),
    execute: (agent, ctx) => executeGather(GATHER_ACTIONS.mine, agent, ctx),
  },
  {
    id: 'craft_tools',
    label: '制作工具',
    category: 'crafting',
    available: (agent) => !agent.isChild && availableRecipe(agent, 'tools'),
    score: (agent, ctx) => craftScore('tools', agent, ctx),
    execute: (agent, ctx) => executeCraft('tools', agent, ctx),
  },
  {
    id: 'craft_trinket',
    label: '制作饰物',
    category: 'crafting',
    available: (agent) => !agent.isChild && availableRecipe(agent, 'trinkets'),
    score: (agent, ctx) => craftScore('trinkets', agent, ctx),
    execute: (agent, ctx) => executeCraft('trinkets', agent, ctx),
  },
  {
    id: 'socialize',
    label: '社交联结',
    category: 'social',
    available: (agent, ctx) => nearbyAgents(agent, ctx, 7, true).length > 0,
    score: (agent) => {
      const need = 0.18 + agent.traits.sociability * 0.72 + (1 - agent.morale / 100) * 0.45;
      const material = 0;
      const trait = agent.traits.altruism * 0.12;
      const learning = agent.q.socialize * 1.18;
      return {
        value: need + material + trait + learning,
        components: { need, material, trait, learning, exploration: 0 },
        reason: '通过交谈建立信任、交换经验',
      };
    },
    execute: executeSocialize,
  },
  {
    id: 'help',
    label: '分享食物',
    category: 'social',
    available: (agent, ctx) => agent.traits.altruism > 0.34
      && agent.inventory.food > 1.4
      && nearbyAgents(agent, ctx, 6, true).some((other) => other.satiety < 38 || other.inventory.food < 0.6),
    score: (agent) => {
      const need = agent.traits.altruism * 1.15 - foodPressure(agent) * 0.65;
      const material = -0.18;
      const trait = agent.traits.sociability * 0.15;
      const learning = agent.q.help * 0.85;
      return {
        value: need + material + trait + learning,
        components: { need, material, trait, learning, exploration: 0 },
        reason: '利他倾向与附近求助者的需求',
      };
    },
    execute: executeHelp,
  },
  {
    id: 'rest',
    label: '休整',
    category: 'recovery',
    available: () => true,
    score: (agent) => {
      const healthDef = (100 - agent.health) / 100;
      const moraleDef = (100 - agent.morale) / 100;
      const need = 0.12 + healthDef * 1.75 + moraleDef * 0.55;
      const material = 0;
      const trait = agent.traits.patience * 0.28;
      const learning = agent.q.rest * 0.6;
      return {
        value: need + material + trait + learning,
        components: { need, material, trait, learning, exploration: 0 },
        reason: agent.health < 70 ? '健康下降，需要恢复' : '低强度的恢复性活动',
      };
    },
    execute: executeRest,
  },
  {
    id: 'raid',
    label: '劫掠',
    category: 'conflict',
    available: (agent, ctx) => !agent.isChild
      && foodPressure(agent) > 0.72
      && agent.inventory.food < 1.6
      && nearbyAgents(agent, ctx, 5, false).some((other) => other.money > 1 || other.inventory.food > 1),
    score: (agent) => {
      const need = foodPressure(agent) * 1.75 + agent.traits.riskTolerance * 0.75;
      const material = agent.skills.combat * 0.52;
      const trait = agent.traits.competitiveness * 0.28 - agent.traits.altruism * 1.1;
      const learning = agent.q.raid * 0.62;
      return {
        value: need + material + trait + learning,
        components: { need, material, trait, learning, exploration: 0 },
        reason: '极度饥饿与低利他倾向使劫掠成为选项',
      };
    },
    execute: executeRaid,
  },
  {
    id: 'reproduce',
    label: '繁衍',
    category: 'family',
    available: (agent, ctx) => mateAvailability(agent, ctx),
    score: (agent, ctx) => {
      const mate = findMate(agent, ctx);
      const affinity = mate ? agent.affinityWith(mate.id) : 0;
      const need = 0.82 + affinity * 1.35 + (agent.health / 100) * 0.35;
      const material = agent.money > 20 ? 0.2 : -0.15;
      const trait = agent.traits.sociability * 0.3 + agent.traits.patience * 0.2;
      const learning = agent.q.reproduce * 0.55;
      return {
        value: need + material + trait + learning,
        components: { need, material, trait, learning, exploration: 0 },
        reason: mate ? `与 ${mate.name} 的亲近关系与资源条件允许生育` : '寻找伴侣',
      };
    },
    execute: executeReproduce,
  },
  {
    id: 'play',
    label: '玩耍',
    category: 'childhood',
    available: (agent) => agent.isChild,
    score: (agent) => {
      const need = 0.7 + agent.traits.curiosity * 0.45;
      const material = 0;
      const trait = agent.traits.sociability * 0.2;
      const learning = agent.q.play * 0.7;
      return {
        value: need + material + trait + learning,
        components: { need, material, trait, learning, exploration: 0 },
        reason: '幼年个体的探索与模仿',
      };
    },
    execute: executePlay,
  },
  {
    id: 'wander',
    label: '游荡',
    category: 'fallback',
    available: () => true,
    score: (agent) => {
      const need = 0.05;
      const learning = agent.q.wander * 0.45;
      return {
        value: need + learning,
        components: { need, material: 0, trait: 0, learning, exploration: 0 },
        reason: '没有更优选择时继续探索周边',
      };
    },
    execute: executeWander,
  },
];

export class ActionRegistry {
  constructor(definitions = CORE_ACTIONS) {
    this.actions = new Map();
    this.registerMany(definitions);
  }

  register(def) {
    if (!def || !def.id || typeof def.score !== 'function' || typeof def.execute !== 'function') {
      throw new Error('Action definition requires id, score and execute');
    }
    this.actions.set(def.id, def);
  }

  registerMany(defs) {
    for (const def of defs) this.register(def);
  }

  get(id) {
    return this.actions.get(id);
  }

  list() {
    return [...this.actions.values()];
  }

  available(agent, ctx) {
    return this.list().filter((def) => {
      try {
        return def.available ? def.available(agent, ctx) : true;
      } catch {
        return false;
      }
    });
  }

  decide(agent, ctx) {
    let available = this.available(agent, ctx);
    const urgentHunger = (agent.inventory.food < 0.55 && agent.satiety < 42)
      || agent.satiety <= 16;
    if (urgentHunger) {
      const forage = available.find((def) => def.id === 'forage');
      if (forage) available = [forage];
    }
    const scored = [];
    for (const def of available) {
      let result;
      try {
        result = def.score(agent, ctx);
      } catch {
        continue;
      }
      if (!result || !Number.isFinite(result.value)) continue;
      const components = result.components || { need: 0, material: 0, trait: 0, learning: 0, exploration: 0 };
      const temperature = 0.28 + agent.traits.riskTolerance * 0.15 + agent.traits.curiosity * 0.1;
      const exploration = ctx.rng.gumbel() * temperature * 0.78;
      scored.push({
        id: def.id,
        label: def.label,
        reason: result.reason,
        value: result.value,
        components: { ...components, exploration },
        total: result.value + exploration,
      });
    }
    scored.sort((a, b) => b.total - a.total);
    if (scored.length === 0) {
      const fallback = this.get('rest');
      scored.push({
        id: 'rest', label: fallback.label, reason: '无可用行动',
        value: 0, total: 0,
        components: { need: 0, material: 0, trait: 0, learning: 0, exploration: 0 },
      });
    }
    const chosen = scored[0];
    const def = this.get(chosen.id);
    let outcome;
    try {
      outcome = def.execute(agent, ctx);
    } catch (error) {
      outcome = { reward: 0.05, text: `行动未能完成：${error.message}` };
    }
    const components = chosen.components;
    agent.lastDecision = {
      day: ctx.day,
      action: chosen.id,
      actionLabel: chosen.label,
      reason: chosen.reason,
      rationale: outcome.text,
      outcome: outcome.text,
      reward: outcome.reward,
      success: !outcome.travel,
      qBefore: agent.q[chosen.id] ?? 0.3,
      components: {
        need: Number(components.need.toFixed(3)),
        material: Number(components.material.toFixed(3)),
        trait: Number(components.trait.toFixed(3)),
        rule: Number((components.need + components.material + components.trait).toFixed(3)),
        learning: Number((components.learning).toFixed(3)),
        exploration: Number(components.exploration.toFixed(3)),
        llm: 0,
      },
      alternatives: scored.slice(0, 4).map((entry) => ({
        id: entry.id,
        label: entry.label,
        total: Number(entry.total.toFixed(3)),
        value: Number(entry.value.toFixed(3)),
        reason: entry.reason,
      })),
      driver: {
        rule: Math.abs(components.need + components.material + components.trait) > 0.7 ? 'dominant' : 'active',
        learning: Math.abs(components.learning) > 0.35 ? 'active' : 'weak',
        llm: 'off',
      },
    };
    agent.learn(chosen.id, outcome.reward, chosen.id);
    agent.morale = clamp(agent.morale + (outcome.reward - 0.3) * 0.15, 0, 100);
    return { ...outcome, action: chosen.id, decision: agent.lastDecision, scores: scored.slice(0, 5) };
  }
}

export { nearbyAgents, findMate };
