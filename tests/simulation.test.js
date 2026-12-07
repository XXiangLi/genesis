import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../src/simulation.js';

function createSim(seed = 'genesis-04') {
  return new Simulation({ seed });
}

function totalMoney(sim) {
  const cash = sim.livingAgents.reduce((sum, agent) => sum + agent.money, 0);
  // Raw treasury values, not rounded snapshots.
  const treasuries = [...sim.orgManager.orgs.values()]
    .reduce((sum, org) => sum + org.treasury, 0);
  return cash + treasuries;
}

test('initial world has 100 agents on land and coherent starting state', () => {
  const sim = createSim();
  assert.equal(sim.agents.length, 100);
  assert.equal(sim.livingAgents.length, 100);
  assert.ok(sim.world.landCells.length > 500);
  for (const agent of sim.agents) {
    assert.equal(sim.world.cellAt(agent.x, agent.y)?.terrain === 'water', false);
    assert.ok(agent.money >= 0);
    assert.ok(agent.health > 0);
    assert.equal(agent.organizationId, null);
  }
  assert.equal(sim.metrics.specialization, 0);
  assert.equal(sim.market.prices.food, 2);
  assert.equal(sim.events.length, 1);
});

test('160 cycles produce births, voluntary organizations, trade, and price discovery', { timeout: 60000 }, () => {
  const sim = createSim('genesis-04');
  const initialMoney = totalMoney(sim);
  for (let i = 0; i < 160; i += 1) sim.step();
  assert.equal(sim.lastStepError, null);
  assert.ok(sim.metrics.population > 100, 'population should grow under this seed');
  assert.ok(sim.totalBirths > 0, 'births should emerge from social conditions');
  assert.ok(sim.metrics.organizations > 0, 'organizations should form from affinity');
  assert.ok(sim.market.totalTrades > 0);
  assert.ok(sim.metrics.trades >= 0);
  assert.ok(sim.metrics.gini > 0 && sim.metrics.gini < 1);
  assert.ok(sim.metrics.prices.food > 0);
  assert.ok(sim.metrics.behaviorDrivers.llm === 0);
  assert.ok(sim.metrics.specialization >= 0 && sim.metrics.specialization <= 1);
  assert.ok(sim.metrics.occupations.length >= 2);
  const finalMoney = totalMoney(sim);
  assert.ok(Math.abs(finalMoney - initialMoney) < 1e-6, 'internal transfers should conserve money');
  for (const agent of sim.livingAgents) {
    assert.notEqual(sim.world.cellAt(agent.x, agent.y)?.terrain, 'water', `${agent.name} entered water`);
    assert.ok(agent.money >= -1e-6);
    for (const value of Object.values(agent.inventory)) assert.ok(value >= -1e-6);
  }
  const view = sim.getView('civilization');
  assert.equal(view.agents.length, sim.livingAgents.length);
  assert.ok(view.worldMap.cells.length === sim.world.width * sim.world.height);
  assert.ok(view.history.length > 1);
  assert.equal(view.llm.enabled, false);
});

test('same seed and same interventions are reproducible; another seed diverges', { timeout: 60000 }, () => {
  const run = (seed) => {
    const sim = createSim(seed);
    sim.run(50);
    sim.setClimate({ rainfall: 0.82, temperature: 0.58, abundance: 1.05 });
    sim.injectResource('food', 200);
    sim.run(40);
    return sim;
  };
  const a = run('repro-seed');
  const b = run('repro-seed');
  const c = run('different-seed');
  assert.deepEqual(a.summary(), b.summary());
  assert.equal(a.metrics.population, b.metrics.population);
  assert.equal(a.metrics.gini, b.metrics.gini);
  assert.equal(a.world.resourceTotals().totals.food, b.world.resourceTotals().totals.food);
  assert.equal(a.events.at(-1)?.text, b.events.at(-1)?.text);
  assert.notDeepEqual(a.summary(), c.summary());
});

test('learning updates action value from realised reward', () => {
  const sim = createSim('learning-seed');
  const agent = sim.agents[0];
  const before = agent.q.forage;
  agent.lastDecision = { day: 0 };
  agent.learn('forage', 0.92, 'forage');
  assert.ok(agent.q.forage > before);
  assert.equal(agent.lastDecision.reward, 0.92);
  assert.ok(agent.q.forage <= 1);
});

test('god mode interventions update world and metrics immediately', () => {
  const sim = createSim('god-seed');
  const initialPopulation = sim.metrics.population;
  const created = sim.spawnAgents(4);
  assert.equal(created.length, 4);
  assert.equal(sim.metrics.population, initialPopulation + 4);
  assert.ok(sim.exogenousMoney > 0);
  for (const agent of created) {
    assert.equal(sim.world.cellAt(agent.x, agent.y).terrain === 'water', false);
  }

  const stockBefore = sim.world.resourceTotals().totals.food;
  const added = sim.injectResource('food', 500);
  assert.ok(Math.abs(added - 500) < 0.01);
  assert.ok(sim.world.resourceTotals().totals.food > stockBefore);
  assert.equal(sim.metrics.foodStock > stockBefore, true);

  sim.setClimate({ rainfall: 1.1, temperature: 0.4, abundance: 1.4 });
  assert.equal(sim.world.rainfall, 1.1);
  assert.equal(sim.world.temperature, 0.4);
  assert.equal(sim.world.abundance, 1.4);

  const healthBefore = new Map(sim.livingAgents.map((agent) => [agent.id, agent.health]));
  const plague = sim.triggerDisaster('plague');
  assert.ok(plague.infected > 0);
  const harmed = sim.livingAgents.some((agent) => agent.health < healthBefore.get(agent.id));
  const marked = sim.agents.some((agent) => agent.memories.some((memory) => memory.type === 'plague'));
  assert.ok(harmed || marked);
  assert.ok(sim.events.some((event) => event.type === 'god' && /疫病/.test(event.text)));

  const shock = sim.triggerDisaster('drought', 20);
  assert.equal(shock.id, 'drought');
  assert.ok(sim.world.shock);
  sim.clearShock();
  assert.equal(sim.world.shock, null);
});

test('experiment export contains reproducible world, economy and agent records', { timeout: 60000 }, () => {
  const sim = createSim('export-seed');
  for (let i = 0; i < 60; i += 1) sim.step();
  const data = sim.exportExperiment();
  assert.equal(data.format, 'genesis-experiment');
  assert.equal(data.seed, 'export-seed');
  assert.equal(data.agents.length, sim.agents.length);
  assert.equal(data.current.population, sim.metrics.population);
  assert.ok(data.history.length >= 61);
  assert.ok(data.market.history.length > 0);
  assert.ok(Array.isArray(data.modelNotes.llmDriven) && data.modelNotes.llmDriven.length === 0);
  assert.ok(data.agents.every((agent) => 'memories' in agent && 'lastDecision' in agent));
  assert.ok(data.organizations.every((org) => 'treasury' in org && 'members' in org));
  // Export must be JSON round-trippable.
  const reparsed = JSON.parse(JSON.stringify(data));
  assert.equal(reparsed.day, data.day);
});
