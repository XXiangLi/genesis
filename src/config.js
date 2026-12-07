/**
 * Genesis configuration.
 *
 * All numbers that materially shape the world live here (or in the action
 * registry) rather than being scattered through UI code. A scenario is
 * defined by a seed + this config + a list of god interventions.
 *
 * Time convention: 1 tick = 1 "cycle". Agents act once per cycle. Seasons
 * are 36 cycles; a year is 144 cycles. The scale is intentionally compressed
 * so that generations are observable in a live session.
 */

export const GOODS = {
  food: {
    id: 'food',
    label: '食物',
    short: '食',
    color: '#9fce72',
    basePrice: 2.0,
    unit: '份',
  },
  wood: {
    id: 'wood',
    label: '木材',
    short: '木',
    color: '#c6925c',
    basePrice: 1.35,
    unit: '捆',
  },
  stone: {
    id: 'stone',
    label: '石料',
    short: '石',
    color: '#9aa6ad',
    basePrice: 1.8,
    unit: '块',
  },
  ore: {
    id: 'ore',
    label: '矿石',
    short: '矿',
    color: '#a888c9',
    basePrice: 3.2,
    unit: '块',
  },
  tools: {
    id: 'tools',
    label: '工具',
    short: '具',
    color: '#e2b96d',
    basePrice: 9.0,
    unit: '件',
  },
  trinkets: {
    id: 'trinkets',
    label: '饰物',
    short: '饰',
    color: '#e78ca0',
    basePrice: 6.0,
    unit: '件',
  },
};

export const GOOD_IDS = Object.keys(GOODS);
export const RESOURCE_IDS = ['food', 'wood', 'stone', 'ore'];

export const LUXURY_IDS = ['tools', 'trinkets'];

export const RECIPES = {
  tools: { wood: 1.6, stone: 0.9, ore: 0.28, skill: 'crafting', labor: 0.44 },
  trinkets: { wood: 0.75, stone: 0.55, ore: 0.04, skill: 'crafting', labor: 0.32 },
};

export const TRAITS = {
  industriousness: { label: '勤勉', short: '勤' },
  riskTolerance: { label: '风险偏好', short: '险' },
  sociability: { label: '社交性', short: '社' },
  altruism: { label: '利他', short: '他' },
  competitiveness: { label: '竞争心', short: '竞' },
  patience: { label: '耐心', short: '耐' },
  curiosity: { label: '好奇', short: '奇' },
};

export const SKILLS = {
  foraging: { label: '采集' },
  forestry: { label: '伐木' },
  mining: { label: '采掘' },
  crafting: { label: '工艺' },
  trading: { label: '议价' },
  combat: { label: '争斗' },
};

export const OCCUPATIONS = {
  forager: { label: '采集者', color: '#9fce72' },
  lumberjack: { label: '伐木者', color: '#c6925c' },
  miner: { label: '采掘者', color: '#9aa6ad' },
  artisan: { label: '工匠', color: '#e2b96d' },
  mixed: { label: '兼业者', color: '#8b9ba0' },
  raider: { label: '掠夺者', color: '#ef7d7d' },
  wanderer: { label: '游民', color: '#7e8d96' },
  child: { label: '幼年', color: '#82b6d9' },
};

export const SEASONS = ['春', '夏', '秋', '冬'];
export const SEASON_FOOD = [1.02, 1.16, 0.96, 0.68];

export const DEFAULT_CONFIG = Object.freeze({
  seed: 'genesis-04',
  world: {
    width: 56,
    height: 34,
    initialAgents: 100,
    rainfall: 0.66,
    temperature: 0.55,
    abundance: 1.0,
    waterLevel: 0.295,
  },
  time: {
    seasonLength: 36,
    yearLength: 144,
    defaultSpeed: 2,
    maxSpeed: 16,
  },
  agents: {
    initialMoneyMin: 16,
    initialMoneyMax: 28,
    startingAgeMin: 18,
    startingAgeMax: 62,
    maturityAge: 18,
    lifespanMin: 280,
    lifespanMax: 430,
    foodPerCycle: 0.55,
    childFoodPerCycle: 0.28,
    hungerDecay: 9,
    eatSatiety: 44,
    startingFoodMin: 4,
    startingFoodMax: 9,
    startingWoodMin: 0.8,
    startingWoodMax: 3.5,
    startingStoneMin: 0,
    startingStoneMax: 1.8,
    startingOreMin: 0,
    startingOreMax: 0.5,
    maxInventory: 70,
    baseHealth: 88,
    reproductionCooldown: 16,
    reproductionMinAffinity: 0.16,
    reproductionFoodCost: 0.9,
    reproductionMoneyCost: 2.2,
    maxPopulation: 520,
    mutationScale: 0.045,
  },
  market: {
    priceSmoothing: 0.42,
    beliefLearning: 0.1,
    buyerSpread: 0.93,
    sellerSpread: 0.86,
    maxOrderQty: 6,
    maxPriceChange: 0.22,
    tradeMemory: 18,
  },
  organization: {
    minAffinity: 0.52,
    inviteAffinity: 0.38,
    maxMembers: 14,
    contributionRate: 0.006,
    aidThreshold: 1.0,
    aidAmount: 2.2,
  },
  simulation: {
    historyLimit: 6000,
    eventLimit: 320,
    agentMemoryLimit: 36,
  },
});

/** Deep merge helper for scenario overrides. Arrays are replaced. */
export function mergeConfig(base, patch = {}) {
  const output = Array.isArray(base) ? base.slice() : { ...base };
  for (const [key, value] of Object.entries(patch)) {
    if (value && typeof value === 'object' && !Array.isArray(value)
      && output[key] && typeof output[key] === 'object' && !Array.isArray(output[key])) {
      output[key] = mergeConfig(output[key], value);
    } else if (value !== undefined) {
      output[key] = value;
    }
  }
  return output;
}

export function createConfig(overrides = {}) {
  return mergeConfig(DEFAULT_CONFIG, overrides);
}
