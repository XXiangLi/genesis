import { clamp } from './rng.js';

const CHARTERS = {
  mutual: { id: 'mutual', label: '互助型', color: '#7fd9b4', text: '以共享储备与互助义务为纽带。' },
  venture: { id: 'venture', label: '进取型', color: '#e0b56a', text: '强调贡献、竞争与共同积累。' },
  kin: { id: 'kin', label: '共居型', color: '#8ab9df', text: '由长期邻里关系自然聚合而成。' },
};

export class Organization {
  constructor({ id, name, founders, day, charter, rng }) {
    this.id = id;
    this.name = name;
    this.foundedDay = day;
    this.charter = charter;
    this.color = charter.color;
    this.treasury = 0;
    this.members = new Map();
    this.history = [{ day, text: `${founders[0].name} 与 ${founders[1].name} 发起了 ${name}。` }];
    this.totalContributed = 0;
    this.totalAid = 0;
    this.rng = rng;
  }

  addMember(agent, day) {
    if (this.members.has(agent.id)) return;
    this.members.set(agent.id, {
      joined: day,
      contributed: 0,
      receivedAid: 0,
      role: '成员',
    });
    agent.organizationId = this.id;
    agent.orgRole = '成员';
    agent.addMemory(day, 'organization', `加入 ${this.name}。`, 0.8);
  }

  removeMember(agentId) {
    this.members.delete(agentId);
  }

  livingMembers(agents) {
    const byId = new Map(agents.map((a) => [a.id, a]));
    return [...this.members.keys()].map((id) => byId.get(id)).filter((a) => a && a.alive);
  }

  refreshRoles(members) {
    const ranked = members
      .map((a) => ({
        agent: a,
        score: (this.members.get(a.id)?.contributed || 0)
          + a.money * 0.02 + a.traits.sociability * 2,
      }))
      .sort((a, b) => b.score - a.score);
    ranked.forEach((row, index) => {
      const role = index === 0 ? '掌事' : index === 1 ? '协理' : '成员';
      row.agent.orgRole = role;
      const record = this.members.get(row.agent.id);
      if (record) record.role = role;
    });
  }

  snapshot(agents) {
    const members = this.livingMembers(agents).map((agent) => ({
      id: agent.id,
      name: agent.name,
      role: agent.orgRole,
      money: Number(agent.money.toFixed(2)),
      contribution: Number((this.members.get(agent.id)?.contributed || 0).toFixed(2)),
      receivedAid: Number((this.members.get(agent.id)?.receivedAid || 0).toFixed(2)),
    }));
    return {
      id: this.id,
      name: this.name,
      charter: this.charter,
      foundedDay: this.foundedDay,
      treasury: Number(this.treasury.toFixed(2)),
      members,
      totalContributed: Number(this.totalContributed.toFixed(2)),
      totalAid: Number(this.totalAid.toFixed(2)),
      history: this.history.slice(-6),
    };
  }
}

export class OrganizationManager {
  constructor(config, rng, nameGen) {
    this.config = config;
    this.rng = rng;
    this.nameGen = nameGen;
    this.orgs = new Map();
    this.nextId = 1;
  }

  get(id) {
    return this.orgs.get(id);
  }

  count() {
    return this.orgs.size;
  }

  chooseCharter(a, b) {
    const altruism = (a.traits.altruism + b.traits.altruism) / 2;
    const competitiveness = (a.traits.competitiveness + b.traits.competitiveness) / 2;
    if (altruism >= 0.56 && altruism >= competitiveness) return CHARTERS.mutual;
    if (competitiveness >= 0.58) return CHARTERS.venture;
    return CHARTERS.kin;
  }

  maybeForm(a, b, ctx) {
    if (!a || !b || a.id === b.id || !a.alive || !b.alive) return null;
    if (a.organizationId || b.organizationId) return null;
    if (a.isChild || b.isChild) return null;
    const affinity = a.affinityWith(b.id);
    if (affinity < this.config.organization.minAffinity) return null;
    if (!this.rng.chance(0.62)) return null;
    const id = `O${String(this.nextId).padStart(2, '0')}`;
    this.nextId += 1;
    const charter = this.chooseCharter(a, b);
    const org = new Organization({
      id,
      name: this.nameGen.orgName(),
      founders: [a, b],
      day: ctx.day,
      charter,
      rng: this.rng,
    });
    org.addMember(a, ctx.day);
    org.addMember(b, ctx.day);
    org.refreshRoles([a, b]);
    this.orgs.set(id, org);
    ctx.sim.logEvent({
      type: 'organization',
      severity: 'milestone',
      text: `${a.name} 与 ${b.name} 以长期互信结成「${org.name}」（${charter.label}）。`,
      agentIds: [a.id, b.id],
      orgId: id,
    });
    return org;
  }

  maybeInvite(member, candidate, ctx) {
    if (!member.organizationId || !candidate || candidate.organizationId) return false;
    if (candidate.isChild) return false;
    const org = this.get(member.organizationId);
    if (!org) return false;
    if (org.members.size >= this.config.organization.maxMembers) return false;
    const affinity = candidate.affinityWith(member.id);
    if (affinity < this.config.organization.inviteAffinity) return false;
    const willingness = clamp(0.18 + affinity * 0.8 + candidate.traits.sociability * 0.2, 0, 0.95);
    if (!this.rng.chance(willingness)) return false;
    org.addMember(candidate, ctx.day);
    org.history.push({ day: ctx.day, text: `${candidate.name} 接受 ${member.name} 的邀请，加入 ${org.name}。` });
    candidate.addMemory(ctx.day, 'organization', `${member.name} 邀请你加入 ${org.name}。`, 0.65);
    member.addMemory(ctx.day, 'organization', `你邀请 ${candidate.name} 加入了 ${org.name}。`, 0.55);
    ctx.sim.logEvent({
      type: 'organization',
      severity: 'info',
      text: `${candidate.name} 加入了「${org.name}」。`,
      agentIds: [candidate.id, member.id],
      orgId: org.id,
    });
    return true;
  }

  tick(agents, day, sim) {
    for (const [id, org] of [...this.orgs.entries()]) {
      const byId = new Map(agents.map((agent) => [agent.id, agent]));
      for (const memberId of [...org.members.keys()]) {
        if (!byId.get(memberId)?.alive) org.members.delete(memberId);
      }
      const members = org.livingMembers(agents);
      if (members.length < 2) {
        for (const agent of members) {
          agent.organizationId = null;
          agent.orgRole = null;
        }
        this.orgs.delete(id);
        continue;
      }
      const contributionRate = this.config.organization.contributionRate;
      for (const agent of members) {
        const share = clamp(
          agent.money * contributionRate * (0.55 + agent.traits.altruism),
          0,
          Math.max(0, agent.money * 0.035),
        );
        if (share > 0.002) {
          agent.money -= share;
          org.treasury += share;
          org.totalContributed += share;
          const record = org.members.get(agent.id);
          if (record) record.contributed += share;
        }
      }
      // Mutual insurance: available to every member who is in acute need,
      // regardless of who contributed most recently.
      for (const agent of members) {
        const distressed = (agent.satiety < 34 || agent.inventory.food < 0.45) && agent.money < 2.2;
        if (!distressed) continue;
        const aid = Math.min(this.config.organization.aidAmount, org.treasury);
        if (aid < 0.35) continue;
        org.treasury -= aid;
        org.totalAid += aid;
        agent.money += aid;
        const record = org.members.get(agent.id);
        if (record) record.receivedAid += aid;
        agent.addMemory(day, 'aid', `收到 ${org.name} 的互助金 ${aid.toFixed(1)}。`, 0.55);
      }
      org.refreshRoles(members);
      if (org.history.length > 20) org.history.splice(0, org.history.length - 20);
    }
  }

  snapshot(agents) {
    return [...this.orgs.values()]
      .map((org) => org.snapshot(agents))
      .sort((a, b) => b.members.length - a.members.length);
  }
}

export { CHARTERS };
