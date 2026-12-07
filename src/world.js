import { GOODS, RESOURCE_IDS, SEASONS, SEASON_FOOD } from './config.js';
import { clamp, smoothstep } from './rng.js';

const TERRAIN = {
  water: {
    id: 'water',
    label: '水域',
    color: '#102b35',
    caps: { food: 26, wood: 0, stone: 0, ore: 0 },
    foodYield: 1.16,
    woodYield: 0,
    stoneYield: 0,
    oreYield: 0,
  },
  plains: {
    id: 'plains',
    label: '平原',
    color: '#344b39',
    caps: { food: 14, wood: 1.4, stone: 0.3, ore: 0 },
    foodYield: 1.12,
    woodYield: 0.35,
    stoneYield: 0.12,
    oreYield: 0.02,
  },
  forest: {
    id: 'forest',
    label: '森林',
    color: '#1d3d32',
    caps: { food: 10, wood: 18, stone: 0.7, ore: 0.15 },
    foodYield: 0.9,
    woodYield: 1.14,
    stoneYield: 0.16,
    oreYield: 0.04,
  },
  hills: {
    id: 'hills',
    label: '丘陵',
    color: '#3c403b',
    caps: { food: 4, wood: 2.4, stone: 15, ore: 2.8 },
    foodYield: 0.4,
    woodYield: 0.38,
    stoneYield: 1.08,
    oreYield: 0.46,
  },
  desert: {
    id: 'desert',
    label: '荒原',
    color: '#544b39',
    caps: { food: 1.8, wood: 0.15, stone: 2.2, ore: 0.9 },
    foodYield: 0.16,
    woodYield: 0.04,
    stoneYield: 0.35,
    oreYield: 0.2,
  },
};

class ValueNoise {
  constructor(rng, width, height, cellSize) {
    this.cellSize = cellSize;
    this.cols = Math.ceil(width / cellSize) + 2;
    this.rows = Math.ceil(height / cellSize) + 2;
    this.grid = new Float32Array(this.cols * this.rows);
    for (let i = 0; i < this.grid.length; i += 1) this.grid[i] = rng.next();
  }

  at(x, y) {
    const gx = x / this.cellSize;
    const gy = y / this.cellSize;
    const x0 = Math.floor(gx);
    const y0 = Math.floor(gy);
    const tx = smoothstep(gx - x0);
    const ty = smoothstep(gy - y0);
    const idx = (ix, iy) => iy * this.cols + ix;
    const a = this.grid[idx(x0, y0)];
    const b = this.grid[idx(x0 + 1, y0)];
    const c = this.grid[idx(x0, y0 + 1)];
    const d = this.grid[idx(x0 + 1, y0 + 1)];
    const top = a + (b - a) * tx;
    const bottom = c + (d - c) * tx;
    return top + (bottom - top) * ty;
  }
}

function quantileThreshold(values, fraction) {
  const sorted = values.slice().sort((a, b) => a - b);
  const index = Math.max(0, Math.min(sorted.length - 1, Math.floor(fraction * sorted.length)));
  return sorted[index];
}

function fractal(noiseA, noiseB, noiseC, x, y) {
  return noiseA.at(x, y) * 0.55 + noiseB.at(x, y) * 0.3 + noiseC.at(x, y) * 0.15;
}

export class World {
  constructor(config, rng) {
    this.config = config;
    this.rng = rng;
    this.width = config.world.width;
    this.height = config.world.height;
    this.day = 0;
    this.cells = [];
    this.landCells = [];
    this.waterCells = [];
    this.rainfall = config.world.rainfall;
    this.temperature = config.world.temperature;
    this.abundance = config.world.abundance;
    this.shock = null;
    this.lastShockExpired = null;
    this.climateProductivity = 1;
    this.season = 0;
    this.seasonFactor = 1;
    this.generate();
  }

  generate() {
    const { width, height } = this;
    const elevationA = new ValueNoise(this.rng, width, height, 17);
    const elevationB = new ValueNoise(this.rng, width, height, 8);
    const elevationC = new ValueNoise(this.rng, width, height, 3.7);
    const moistureA = new ValueNoise(this.rng, width, height, 21);
    const moistureB = new ValueNoise(this.rng, width, height, 6.5);

    const raw = [];
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const edgeX = Math.min(x, width - 1 - x) / (width * 0.5);
        const edgeY = Math.min(y, height - 1 - y) / (height * 0.5);
        const edge = Math.min(1, edgeX * 3.2) * Math.min(1, edgeY * 3.2);
        const wave = Math.sin((x / width) * Math.PI * 1.2) * Math.cos((y / height) * Math.PI * 0.8) * 0.035;
        raw.push({
          elevation: fractal(elevationA, elevationB, elevationC, x, y) * 0.82 + edge * 0.18 + wave,
          moisture: fractal(moistureA, moistureB, moistureA, x, y),
        });
      }
    }
    const waterThreshold = quantileThreshold(raw.map((c) => c.elevation), this.config.world.waterLevel);
    const landMoisture = raw
      .filter((c) => c.elevation >= waterThreshold)
      .map((c) => c.moisture);
    const dryThreshold = quantileThreshold(landMoisture, 0.2);
    const wetThreshold = quantileThreshold(landMoisture, 0.63);
    const hillThreshold = quantileThreshold(
      raw.filter((c) => c.elevation >= waterThreshold).map((c) => c.elevation),
      0.82,
    );

    let index = 0;
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const data = raw[index];
        let terrain;
        if (data.elevation < waterThreshold) terrain = TERRAIN.water;
        else if (data.moisture < dryThreshold) terrain = TERRAIN.desert;
        else if (data.elevation > hillThreshold) terrain = TERRAIN.hills;
        else if (data.moisture > wetThreshold) terrain = TERRAIN.forest;
        else terrain = TERRAIN.plains;

        const fertility = this.rng.float(0.74, 1.26);
        const caps = {
          food: terrain.caps.food * fertility,
          wood: terrain.caps.wood * this.rng.float(0.8, 1.2),
          stone: terrain.caps.stone * this.rng.float(0.85, 1.15),
          ore: terrain.caps.ore * this.rng.float(0.72, 1.28),
        };
        const cell = {
          x,
          y,
          index,
          terrain: terrain.id,
          terrainLabel: terrain.label,
          elevation: data.elevation,
          moisture: data.moisture,
          fertility,
          variant: this.rng.next(),
          caps,
          max: { ...caps },
          food: caps.food * 0.8,
          wood: caps.wood * 0.82,
          stone: caps.stone * 0.86,
          ore: caps.ore * 0.88,
          yield: {
            food: terrain.foodYield,
            wood: terrain.woodYield,
            stone: terrain.stoneYield,
            ore: terrain.oreYield,
          },
        };
        this.cells.push(cell);
        if (terrain === TERRAIN.water) this.waterCells.push(cell);
        else this.landCells.push(cell);
        index += 1;
      }
    }
    if (this.landCells.length < 50) {
      // A pathological seed still needs a usable world; re-mark the highest
      // elevation cells as plains. This is a world-generation guard, not a
      // scripted social outcome.
      const sorted = this.cells.slice().sort((a, b) => b.elevation - a.elevation).slice(0, 80);
      for (const cell of sorted) {
        if (cell.terrain === 'water') {
          cell.terrain = 'plains';
          cell.terrainLabel = TERRAIN.plains.label;
          cell.caps = { ...TERRAIN.plains.caps };
          cell.max = { ...cell.caps };
          cell.food = cell.caps.food * 0.8;
          cell.wood = cell.caps.wood * 0.82;
          cell.stone = cell.caps.stone * 0.86;
          cell.ore = cell.caps.ore * 0.88;
          cell.yield = {
            food: TERRAIN.plains.foodYield,
            wood: TERRAIN.plains.woodYield,
            stone: TERRAIN.plains.stoneYield,
            ore: TERRAIN.plains.oreYield,
          };
          this.waterCells = this.waterCells.filter((c) => c !== cell);
          this.landCells.push(cell);
        }
      }
    }
  }

  cellAt(x, y) {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return null;
    return this.cells[y * this.width + x];
  }

  randomLandCell() {
    return this.rng.pick(this.landCells);
  }

  seasonInfo(day = this.day) {
    const seasonLength = this.config.time.seasonLength;
    const yearLength = this.config.time.yearLength;
    const raw = day % yearLength;
    const season = Math.floor(raw / seasonLength) % 4;
    return {
      index: season,
      name: SEASONS[season],
      progress: (raw % seasonLength) / seasonLength,
      year: Math.floor(day / yearLength) + 1,
      foodFactor: SEASON_FOOD[season],
    };
  }

  productivity() {
    const rainFactor = 0.28 + 1.25 * this.rainfall - 0.18 * this.rainfall * this.rainfall;
    const tempFactor = Math.exp(-((this.temperature - 0.55) ** 2) / 0.085);
    const shockFactor = this.shock ? this.shock.regen : 1;
    return clamp(rainFactor * tempFactor * shockFactor * this.abundance, 0.05, 3.2);
  }

  tick(day) {
    this.day = day;
    const season = this.seasonInfo(day);
    this.season = season.index;
    this.seasonFactor = season.foodFactor;
    this.climateProductivity = this.productivity();
    this.lastShockExpired = null;
    if (this.shock && day >= this.shock.until) {
      this.lastShockExpired = { ...this.shock };
      this.shock = null;
    }
    const climate = clamp(this.climateProductivity, 0, 3.2);
    const seasonFood = this.seasonFactor;
    for (const cell of this.cells) {
      // God-mode injections may push a cell above its natural capacity. Such
      // surplus is harvestable; natural regeneration pauses until it is drawn
      // back below the cap.
      if (cell.food < cell.max.food) {
        cell.food = Math.min(cell.max.food, cell.food + cell.max.food * 0.0078 * seasonFood * climate);
      }
      if (cell.wood < cell.max.wood) {
        cell.wood = Math.min(cell.max.wood, cell.wood + cell.max.wood * 0.0036 * climate);
      }
      if (cell.stone < cell.max.stone) {
        cell.stone = Math.min(cell.max.stone, cell.stone + cell.max.stone * 0.0009 * this.abundance);
      }
      if (cell.ore < cell.max.ore) {
        cell.ore = Math.min(cell.max.ore, cell.ore + cell.max.ore * 0.00032 * this.abundance);
      }
    }
  }

  applyShock(type, duration, context = 'natural') {
    const shocks = {
      drought: { id: 'drought', label: '旱季', regen: 0.32, food: 0.4, color: '#e0a35c' },
      bloom: { id: 'bloom', label: '丰饶季', regen: 1.62, food: 1.5, color: '#93d482' },
      blight: { id: 'blight', label: '枯萎病', regen: 0.52, food: 0.35, color: '#b7a35c' },
      storm: { id: 'storm', label: '风暴季', regen: 0.72, food: 0.7, color: '#7ab5da' },
    };
    const shock = shocks[type];
    if (!shock) return null;
    this.shock = {
      ...shock,
      started: this.day,
      until: this.day + duration,
      context,
    };
    return this.shock;
  }

  clearShock() {
    this.shock = null;
  }

  setClimate(patch = {}) {
    if (patch.rainfall !== undefined) this.rainfall = clamp(Number(patch.rainfall), 0, 1.5);
    if (patch.temperature !== undefined) this.temperature = clamp(Number(patch.temperature), 0, 1);
    if (patch.abundance !== undefined) this.abundance = clamp(Number(patch.abundance), 0.3, 2.2);
    this.climateProductivity = this.productivity();
  }

  /**
   * Select an accessible cell with the most attractive stock for an action.
   * Agents have bounded local knowledge (radius); they do not consult a
   * central omniscient planner.
   */
  bestCell(x, y, resource, radius = 6) {
    if (!RESOURCE_IDS.includes(resource)) return null;
    let best = null;
    let bestScore = -Infinity;
    const minY = Math.max(0, y - radius);
    const maxY = Math.min(this.height - 1, y + radius);
    const minX = Math.max(0, x - radius);
    const maxX = Math.min(this.width - 1, x + radius);
    for (let gy = minY; gy <= maxY; gy += 1) {
      for (let gx = minX; gx <= maxX; gx += 1) {
        const cell = this.cells[gy * this.width + gx];
        const stock = cell[resource];
        if (stock < 0.04) continue;
        const dist = Math.max(Math.abs(gx - x), Math.abs(gy - y));
        if (dist > radius) continue;
        const normalized = stock / Math.max(0.001, cell.max[resource]);
        const score = normalized * (1 - (dist / (radius + 1)) * 0.42) + cell.yield[resource] * 0.12;
        if (score > bestScore) {
          bestScore = score;
          best = cell;
        }
      }
    }
    return best;
  }

  moveToward(agent, target) {
    if (!target) return 0;
    const beforeX = agent.x;
    const beforeY = agent.y;
    const targetIsWater = target.terrain === 'water';
    for (let step = 0; step < 2; step += 1) {
      const distance = Math.max(Math.abs(target.x - agent.x), Math.abs(target.y - agent.y));
      if (distance <= (targetIsWater ? 1 : 0)) break;
      const dx = Math.sign(target.x - agent.x);
      const dy = Math.sign(target.y - agent.y);
      const options = [
        [agent.x + dx, agent.y + dy],
        [agent.x + dx, agent.y],
        [agent.x, agent.y + dy],
      ];
      let moved = false;
      for (const [nx, ny] of options) {
        if (nx < 0 || ny < 0 || nx >= this.width || ny >= this.height) continue;
        const next = this.cells[ny * this.width + nx];
        if (next.terrain === 'water') continue;
        if (nx === agent.x && ny === agent.y) continue;
        agent.x = nx;
        agent.y = ny;
        moved = true;
        break;
      }
      if (!moved) break;
    }
    return Math.max(Math.abs(agent.x - beforeX), Math.abs(agent.y - beforeY));
  }

  harvest(cell, resource, requested) {
    if (!cell || !RESOURCE_IDS.includes(resource)) return 0;
    const amount = Math.max(0, Math.min(requested, cell[resource]));
    cell[resource] -= amount;
    return amount;
  }

  injectResource(resource, amount) {
    if (!RESOURCE_IDS.includes(resource) || !(amount > 0)) return 0;
    const candidates = this.cells.filter((cell) => cell.max[resource] > 0.02);
    if (candidates.length === 0) return 0;
    const totalCapacity = candidates.reduce((sum, cell) => sum + cell.max[resource], 0);
    if (totalCapacity <= 0) return 0;
    let added = 0;
    for (const cell of candidates) {
      const share = (cell.max[resource] / totalCapacity) * amount;
      cell[resource] += share;
      added += share;
    }
    return added;
  }

  resourceTotals() {
    const totals = { food: 0, wood: 0, stone: 0, ore: 0 };
    const caps = { food: 0, wood: 0, stone: 0, ore: 0 };
    for (const cell of this.cells) {
      for (const id of RESOURCE_IDS) {
        totals[id] += cell[id];
        caps[id] += cell.max[id];
      }
    }
    return { totals, caps };
  }

  terrainCounts() {
    const counts = {};
    for (const cell of this.cells) counts[cell.terrain] = (counts[cell.terrain] || 0) + 1;
    return counts;
  }

  snapshot() {
    const season = this.seasonInfo(this.day);
    const { totals, caps } = this.resourceTotals();
    const resource = {};
    for (const id of RESOURCE_IDS) {
      resource[id] = {
        stock: totals[id],
        capacity: caps[id],
        label: GOODS[id].label,
        color: GOODS[id].color,
      };
    }
    return {
      width: this.width,
      height: this.height,
      day: this.day,
      rainfall: this.rainfall,
      temperature: this.temperature,
      abundance: this.abundance,
      climateProductivity: this.climateProductivity,
      season,
      shock: this.shock ? { ...this.shock } : null,
      resource,
      terrain: this.terrainCounts(),
    };
  }

  /** Compact map payload for the renderer. */
  mapSnapshot(layer = 'terrain') {
    const cells = this.cells.map((cell) => {
      let value = cell.variant;
      if (layer === 'resource') {
        const weights = { food: 0.42, wood: 0.3, stone: 0.18, ore: 0.1 };
        let v = 0;
        for (const id of RESOURCE_IDS) {
          v += (cell[id] / Math.max(0.01, cell.max[id])) * weights[id];
        }
        value = v;
      }
      return {
        x: cell.x,
        y: cell.y,
        t: cell.terrain,
        v: Number(value.toFixed(3)),
        r: {
          f: Number((cell.food / Math.max(0.01, cell.max.food)).toFixed(2)),
          w: Number((cell.wood / Math.max(0.01, cell.max.wood)).toFixed(2)),
          s: Number((cell.stone / Math.max(0.01, cell.max.stone)).toFixed(2)),
          o: Number((cell.ore / Math.max(0.01, cell.max.ore)).toFixed(2)),
        },
      };
    });
    return { width: this.width, height: this.height, cells };
  }
}

export { TERRAIN };
