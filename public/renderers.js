import { GOODS, OCCUPATIONS } from '/src/config.js';

const TERRAIN_COLORS = {
  water: [14, 43, 53],
  plains: [47, 70, 53],
  forest: [25, 58, 47],
  hills: [62, 64, 58],
  desert: [83, 73, 55],
};

const RESOURCE_RGB = {
  food: [120, 186, 92],
  wood: [193, 137, 81],
  stone: [145, 157, 163],
  ore: [157, 122, 194],
};

function mix(a, b, t) {
  return [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
  ];
}

function rgba(rgb, alpha) {
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})`;
}

export class WorldRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.view = null;
    this.layer = 'civilization';
    this.selectedId = null;
    this.hoveredId = null;
    this.bounds = { x0: 0, y0: 0, cell: 10, width: 0, height: 0 };
    this.dpr = 1;
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(canvas.parentElement);
    this.resize();
  }

  resize() {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const rect = parent.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.dpr = dpr;
    this.cssWidth = Math.max(10, rect.width);
    this.cssHeight = Math.max(10, rect.height);
    this.canvas.width = Math.floor(this.cssWidth * dpr);
    this.canvas.height = Math.floor(this.cssHeight * dpr);
    this.canvas.style.width = `${this.cssWidth}px`;
    this.canvas.style.height = `${this.cssHeight}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  setView(view) {
    this.view = view;
  }

  setLayer(layer) {
    this.layer = layer;
  }

  setSelected(id) {
    this.selectedId = id;
  }

  setHovered(id) {
    this.hoveredId = id;
  }

  computeBounds() {
    const cols = this.view?.worldMap?.width || 56;
    const rows = this.view?.worldMap?.height || 34;
    const pad = 0;
    const availableW = this.cssWidth - pad * 2;
    const availableH = this.cssHeight - pad * 2;
    const cell = Math.min(availableW / cols, availableH / rows);
    const mapW = cols * cell;
    const mapH = rows * cell;
    const x0 = (this.cssWidth - mapW) / 2;
    const y0 = (this.cssHeight - mapH) / 2;
    this.bounds = { x0, y0, cell, width: mapW, height: mapH, cols, rows };
    return this.bounds;
  }

  cellToPixel(x, y) {
    const b = this.bounds;
    return { x: b.x0 + (x + 0.5) * b.cell, y: b.y0 + (y + 0.5) * b.cell };
  }

  hitTest(clientX, clientY) {
    if (!this.view) return null;
    const rect = this.canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    let best = null;
    let bestDist = Math.max(9, this.bounds.cell * 0.85);
    for (const agent of this.view.agents) {
      const p = this.cellToPixel(agent.x, agent.y);
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < bestDist) {
        bestDist = d;
        best = agent;
      }
    }
    return best;
  }

  render(time = 0) {
    if (!this.view) return;
    const ctx = this.ctx;
    const b = this.computeBounds();
    ctx.clearRect(0, 0, this.cssWidth, this.cssHeight);

    const bg = ctx.createRadialGradient(
      this.cssWidth * 0.46, this.cssHeight * 0.42, 10,
      this.cssWidth * 0.5, this.cssHeight * 0.5, Math.max(this.cssWidth, this.cssHeight) * 0.72,
    );
    bg.addColorStop(0, '#0a171a');
    bg.addColorStop(1, '#050a0c');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, this.cssWidth, this.cssHeight);

    ctx.save();
    ctx.beginPath();
    ctx.rect(b.x0, b.y0, b.width, b.height);
    ctx.clip();

    this.drawCells(ctx, b, time);
    this.drawLayerOverlays(ctx, b);
    if (this.layer === 'social') this.drawSocialLinks(ctx);
    this.drawTradeArcs(ctx);
    this.drawAgents(ctx, time);
    this.drawShockTint(ctx, b);
    ctx.restore();

    this.drawFrame(ctx, b);
  }

  drawCells(ctx, b, time) {
    const cells = this.view.worldMap.cells;
    const cols = b.cols;
    const rows = b.rows;
    const terrainAt = (x, y) => {
      if (x < 0 || y < 0 || x >= cols || y >= rows) return 'water';
      return cells[y * cols + x]?.t || 'water';
    };
    const wealthByCell = new Map();
    if (this.layer === 'wealth') {
      for (const agent of this.view.agents) {
        const key = `${agent.x},${agent.y}`;
        wealthByCell.set(key, (wealthByCell.get(key) || 0) + agent.wealth);
      }
    }
    const maxCellWealth = Math.max(1, ...wealthByCell.values());

    for (const cell of cells) {
      const base = TERRAIN_COLORS[cell.t] || TERRAIN_COLORS.plains;
      let color = base.slice();
      let alpha = 1;
      const px = b.x0 + cell.x * b.cell;
      const py = b.y0 + cell.y * b.cell;
      const variant = (cell.v - 0.5);

      if (this.layer === 'resource') {
        const values = cell.r || { f: 0, w: 0, s: 0, o: 0 };
        const dominant = [
          { id: 'food', v: values.f },
          { id: 'wood', v: values.w },
          { id: 'stone', v: values.s },
          { id: 'ore', v: values.o },
        ].sort((a, c) => c.v - a.v)[0];
        const resourceColor = RESOURCE_RGB[dominant.id];
        color = mix(base, resourceColor, 0.14 + dominant.v * 0.54);
        color = mix(color, [8, 15, 17], 0.1);
      } else if (this.layer === 'wealth') {
        const w = wealthByCell.get(`${cell.x},${cell.y}`) || 0;
        const heat = Math.min(1, Math.sqrt(w / maxCellWealth));
        color = mix([17, 28, 32], [218, 174, 102], heat * 0.8);
        if (heat < 0.03) color = mix(base, [15, 25, 28], 0.72);
      } else if (this.layer === 'social') {
        color = mix(base, [72, 82, 86], 0.54);
        color = mix(color, [22, 31, 34], 0.3);
      } else {
        const detail = 1 + variant * 0.1;
        color = [
          Math.max(0, Math.min(255, color[0] * detail)),
          Math.max(0, Math.min(255, color[1] * detail)),
          Math.max(0, Math.min(255, color[2] * detail)),
        ];
        if (cell.t === 'water') {
          alpha = 0.75 + Math.sin(time * 0.0003 + cell.x * 0.7 + cell.y * 0.3) * 0.035;
        }
      }

      if (cell.t === 'water') {
        const shallow = terrainAt(cell.x - 1, cell.y) !== 'water'
          || terrainAt(cell.x + 1, cell.y) !== 'water'
          || terrainAt(cell.x, cell.y - 1) !== 'water'
          || terrainAt(cell.x, cell.y + 1) !== 'water';
        if (shallow) color = mix(color, [26, 70, 77], 0.34);
      }
      ctx.fillStyle = `rgba(${color[0]}, ${color[1]}, ${color[2]}, ${alpha})`;
      ctx.fillRect(px, py, b.cell + 0.35, b.cell + 0.35);

      if (cell.t !== 'water') {
        const edge = 'rgba(143, 201, 182, 0.15)';
        ctx.strokeStyle = edge;
        ctx.lineWidth = 0.7;
        ctx.beginPath();
        if (terrainAt(cell.x, cell.y - 1) === 'water') { ctx.moveTo(px, py); ctx.lineTo(px + b.cell, py); }
        if (terrainAt(cell.x, cell.y + 1) === 'water') { ctx.moveTo(px, py + b.cell); ctx.lineTo(px + b.cell, py + b.cell); }
        if (terrainAt(cell.x - 1, cell.y) === 'water') { ctx.moveTo(px, py); ctx.lineTo(px, py + b.cell); }
        if (terrainAt(cell.x + 1, cell.y) === 'water') { ctx.moveTo(px + b.cell, py); ctx.lineTo(px + b.cell, py + b.cell); }
        ctx.stroke();
      }

      if (this.layer === 'civilization' && cell.t !== 'water') {
        const values = cell.r || {};
        if (values.f > 0.55 && b.cell > 7) {
          ctx.fillStyle = 'rgba(151, 205, 120, 0.12)';
          ctx.fillRect(px + b.cell * 0.2, py + b.cell * 0.2, Math.max(1, b.cell * 0.1), Math.max(1, b.cell * 0.1));
        }
        if (values.w > 0.58 && b.cell > 7) {
          ctx.fillStyle = 'rgba(205, 150, 91, 0.13)';
          ctx.fillRect(px + b.cell * 0.66, py + b.cell * 0.2, Math.max(1, b.cell * 0.08), Math.max(1, b.cell * 0.08));
        }
      }
    }

    // fine grid: enough to read the tile structure without becoming graph paper
    ctx.strokeStyle = 'rgba(6, 12, 14, 0.22)';
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    for (let x = 0; x <= b.cols; x += 4) {
      const px = b.x0 + x * b.cell;
      ctx.moveTo(px, b.y0);
      ctx.lineTo(px, b.y0 + b.height);
    }
    for (let y = 0; y <= b.rows; y += 4) {
      const py = b.y0 + y * b.cell;
      ctx.moveTo(b.x0, py);
      ctx.lineTo(b.x0 + b.width, py);
    }
    ctx.stroke();
  }

  drawLayerOverlays(ctx, b) {
    // Layer-specific detail is rendered by DOM overlays; the canvas stays
    // focused on the world itself.
  }

  drawSocialLinks(ctx) {
    const b = this.bounds;
    const orgs = this.view.organizations || [];
    for (const org of orgs) {
      if (!org.members || org.members.length < 2) continue;
      const agents = org.members
        .map((m) => this.view.agents.find((a) => a.id === m.id))
        .filter(Boolean);
      if (agents.length < 2) continue;
      const color = org.charter?.color || '#79badd';
      let cx = 0;
      let cy = 0;
      for (const a of agents) {
        const p = this.cellToPixel(a.x, a.y);
        cx += p.x;
        cy += p.y;
      }
      cx /= agents.length;
      cy /= agents.length;
      ctx.strokeStyle = `${color}44`;
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      for (const agent of agents) {
        const p = this.cellToPixel(agent.x, agent.y);
        ctx.moveTo(cx, cy);
        ctx.lineTo(p.x, p.y);
      }
      ctx.stroke();
      ctx.fillStyle = `${color}99`;
      ctx.beginPath();
      ctx.arc(cx, cy, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Partner bonds are drawn as distinct thin lines.
    ctx.strokeStyle = 'rgba(215, 181, 112, 0.18)';
    for (const agent of this.view.agents) {
      if (!agent.partnerId || agent.id > agent.partnerId) continue;
      const partner = this.view.agents.find((a) => a.id === agent.partnerId);
      if (!partner) continue;
      const a = this.cellToPixel(agent.x, agent.y);
      const p = this.cellToPixel(partner.x, partner.y);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
    }
  }

  drawTradeArcs(ctx) {
    const trades = this.view.market?.recentTrades || [];
    const count = this.layer === 'civilization' ? 7 : this.layer === 'social' ? 18 : 0;
    for (const trade of trades.slice(-count)) {
      const a = this.cellToPixel(trade.sellerX, trade.sellerY);
      const c = this.cellToPixel(trade.buyerX, trade.buyerY);
      if (a.x === c.x && a.y === c.y) continue;
      const midX = (a.x + c.x) / 2;
      const midY = (a.y + c.y) / 2 - Math.min(40, Math.hypot(c.x - a.x, c.y - a.y) * 0.16);
      ctx.strokeStyle = 'rgba(217, 180, 111, 0.13)';
      ctx.lineWidth = 0.65;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.quadraticCurveTo(midX, midY, c.x, c.y);
      ctx.stroke();
      ctx.fillStyle = 'rgba(217, 180, 111, 0.34)';
      ctx.beginPath();
      ctx.arc(c.x, c.y, 1.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawAgents(ctx, time) {
    const b = this.bounds;
    const pulse = (Math.sin(time * 0.0025) + 1) / 2;
    const sorted = this.view.agents.slice().sort((a, c) => a.wealth - c.wealth);
    for (const agent of sorted) {
      const p = this.cellToPixel(agent.x, agent.y);
      let color = OCCUPATIONS[agent.occupation]?.color || '#8fa3a7';
      if (this.layer === 'wealth') {
        const max = this.view.stats.maxWealth || 1;
        const t = Math.min(1, Math.sqrt(agent.wealth / Math.max(1, max)));
        color = t > 0.65 ? '#e4b56d' : t > 0.34 ? '#bcd3b4' : '#7f9da0';
      } else if (this.layer === 'social') {
        if (agent.orgName) {
          const org = (this.view.organizations || []).find((o) => o.id === agent.orgId);
          color = org?.charter?.color || '#79badd';
        } else {
          color = '#6e8185';
        }
      } else if (this.layer === 'resource') {
        color = '#c8d8d0';
      }
      const radius = Math.max(1.4, Math.min(2.6, b.cell * 0.19));
      const isSelected = agent.id === this.selectedId;
      const isHovered = agent.id === this.hoveredId;

      if (this.layer !== 'wealth' || agent.wealth > (this.view.stats.medianWealth || 0)) {
        ctx.shadowColor = color;
        ctx.shadowBlur = isSelected || isHovered ? 14 : 5;
      }
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, isHovered ? radius + 0.6 : radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;

      if (agent.toolActive && b.cell > 9) {
        ctx.strokeStyle = 'rgba(226, 185, 109, 0.55)';
        ctx.lineWidth = 0.6;
        ctx.beginPath();
        ctx.arc(p.x, p.y, radius + 1.6, 0, Math.PI * 2);
        ctx.stroke();
      }

      if (isSelected || isHovered) {
        ctx.strokeStyle = isSelected ? 'rgba(236, 250, 245, 0.95)' : 'rgba(125, 224, 191, 0.7)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(p.x, p.y, radius + 4.5 + pulse * 1.8, 0, Math.PI * 2);
        ctx.stroke();
        if (isSelected) {
          ctx.strokeStyle = 'rgba(125, 224, 191, 0.3)';
          ctx.beginPath();
          ctx.arc(p.x, p.y, radius + 8 + pulse * 2, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
    }
  }

  drawShockTint(ctx, b) {
    const shock = this.view.world?.shock;
    if (!shock) return;
    const color = shock.color || '#d9b46f';
    const grad = ctx.createRadialGradient(
      b.x0 + b.width * 0.5, b.y0 + b.height * 0.5, 0,
      b.x0 + b.width * 0.5, b.y0 + b.height * 0.5, Math.max(b.width, b.height) * 0.75,
    );
    grad.addColorStop(0, `${color}00`);
    grad.addColorStop(1, `${color}18`);
    ctx.fillStyle = grad;
    ctx.fillRect(b.x0, b.y0, b.width, b.height);
  }

  drawFrame(ctx, b) {
    ctx.strokeStyle = 'rgba(43, 61, 67, 0.65)';
    ctx.lineWidth = 1;
    ctx.strokeRect(b.x0 + 0.5, b.y0 + 0.5, b.width - 1, b.height - 1);
    // coordinate ticks along the top edge
    ctx.strokeStyle = 'rgba(125, 224, 191, 0.25)';
    ctx.beginPath();
    for (let x = 0; x <= b.cols; x += 8) {
      const px = b.x0 + x * b.cell;
      ctx.moveTo(px, b.y0);
      ctx.lineTo(px, b.y0 + 3);
    }
    ctx.stroke();
  }
}

export class MiniChart {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.dpr = 1;
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(canvas.parentElement);
    this.resize();
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.dpr = dpr;
    this.width = Math.max(20, rect.width);
    this.height = Math.max(20, rect.height);
    this.canvas.width = Math.floor(this.width * dpr);
    this.canvas.height = Math.floor(this.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  clear() {
    this.ctx.clearRect(0, 0, this.width, this.height);
  }

  drawLine(rows, options = {}) {
    const ctx = this.ctx;
    this.clear();
    const pad = { left: 4, right: 4, top: 10, bottom: 13 };
    const w = this.width - pad.left - pad.right;
    const h = this.height - pad.top - pad.bottom;
    if (w <= 0 || h <= 0) return;
    const series = options.series || [];
    const values = [];
    for (const s of series) {
      for (const row of rows) {
        const v = s.accessor(row);
        if (Number.isFinite(v)) values.push(v);
      }
    }
    if (values.length === 0) return;
    let min = options.min ?? Math.min(...values);
    let max = options.max ?? Math.max(...values);
    if (max - min < 1e-6) { max = min + 1; }
    const yOf = (v) => pad.top + h - ((v - min) / (max - min)) * h;
    const xOf = (i) => pad.left + (rows.length <= 1 ? w / 2 : (i / (rows.length - 1)) * w);

    ctx.strokeStyle = 'rgba(42, 61, 67, 0.5)';
    ctx.lineWidth = 0.5;
    ctx.setLineDash([2, 3]);
    for (let i = 0; i <= 3; i += 1) {
      const y = pad.top + (h / 3) * i;
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(pad.left + w, y);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    if (options.bars) {
      const barW = Math.max(1, w / Math.max(1, rows.length) - 1);
      const maxBar = Math.max(1, ...rows.map(options.bars));
      rows.forEach((row, i) => {
        const v = options.bars(row);
        const bh = (v / maxBar) * h;
        ctx.fillStyle = options.barColor || 'rgba(121, 186, 221, 0.2)';
        ctx.fillRect(xOf(i) - barW / 2, pad.top + h - bh, barW, bh);
      });
    }

    for (const s of series) {
      const pts = rows.map((row, i) => ({ x: xOf(i), y: yOf(s.accessor(row)), value: s.accessor(row) }))
        .filter((p) => Number.isFinite(p.value));
      if (pts.length === 0) continue;
      if (s.area) {
        const grad = ctx.createLinearGradient(0, pad.top, 0, pad.top + h);
        grad.addColorStop(0, s.fill || 'rgba(125, 224, 191, 0.22)');
        grad.addColorStop(1, 'rgba(125, 224, 191, 0)');
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pad.top + h);
        for (const p of pts) ctx.lineTo(p.x, p.y);
        ctx.lineTo(pts[pts.length - 1].x, pad.top + h);
        ctx.closePath();
        ctx.fillStyle = grad;
        ctx.fill();
      }
      ctx.strokeStyle = s.color || '#7de0bf';
      ctx.lineWidth = s.width || 1.25;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      pts.forEach((p, i) => { if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y); });
      ctx.stroke();
      const last = pts[pts.length - 1];
      ctx.fillStyle = s.color || '#7de0bf';
      ctx.shadowColor = s.color || '#7de0bf';
      ctx.shadowBlur = 5;
      ctx.beginPath();
      ctx.arc(last.x, last.y, 1.7, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    }

    ctx.fillStyle = 'rgba(126, 143, 148, 0.8)';
    ctx.font = '7px "SFMono-Regular", monospace';
    ctx.textBaseline = 'bottom';
    const firstDay = rows[0]?.day ?? 0;
    const lastDay = rows[rows.length - 1]?.day ?? 0;
    ctx.fillText(`D${String(firstDay).padStart(3, '0')}`, pad.left, this.height - 1);
    const lastText = `D${String(lastDay).padStart(3, '0')}`;
    ctx.fillText(lastText, this.width - ctx.measureText(lastText).width - pad.right, this.height - 1);

    const legendItems = options.legend || series.filter((s) => s.label);
    if (legendItems.length) {
      let x = pad.left;
      const y = 6;
      for (const item of legendItems) {
        ctx.fillStyle = item.color || '#7de0bf';
        ctx.fillRect(x, y - 3, 4, 4);
        ctx.fillStyle = 'rgba(185, 198, 194, 0.7)';
        ctx.font = '7px "SFMono-Regular", monospace';
        ctx.textBaseline = 'middle';
        ctx.fillText(item.label || '', x + 7, y);
        x += 8 + ctx.measureText(item.label || '').width + 10;
      }
    }
  }
}

export function drawSparkline(canvas, values, color = '#7de0bf') {
  const ctx = canvas.getContext('2d');
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const rect = canvas.getBoundingClientRect();
  const w = Math.max(10, rect.width);
  const h = Math.max(8, rect.height);
  if (canvas.width !== Math.floor(w * dpr)) {
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  if (!values || values.length < 2) return;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = Math.max(1e-6, max - min);
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.globalAlpha = 0.7;
  ctx.beginPath();
  values.forEach((v, i) => {
    const x = (i / (values.length - 1)) * w;
    const y = h - 1 - ((v - min) / span) * (h - 3);
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  });
  ctx.stroke();
  ctx.globalAlpha = 1;
}
