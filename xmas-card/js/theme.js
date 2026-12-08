export const DEFAULT_THEME = {
  tree: '#17c978',
  accent: '#ff3b4e',
  gold: '#ffc95e'
};

export const PRESETS = [
  { id: 'emerald', name: '翡翠金', tree: '#17c978', accent: '#ff3b4e', gold: '#ffc95e' },
  { id: 'ice', name: '冰蓝', tree: '#6fe8ff', accent: '#9a8cff', gold: '#ffd37a' },
  { id: 'rose', name: '玫瑰金', tree: '#ff9ab0', accent: '#ff3d6e', gold: '#ffd9a0' },
  { id: 'forest', name: '深林红', tree: '#0e8f5b', accent: '#e63946', gold: '#f4d58d' },
  { id: 'rose', name: '玫瑰雪夜', tree: '#ff8fb2', accent: '#d72660', gold: '#ffd0c0' }
];

export function normalizeTheme(input = {}) {
  return {
    tree: /^#[0-9a-f]{6}$/i.test(input.tree || '') ? input.tree : DEFAULT_THEME.tree,
    accent: /^#[0-9a-f]{6}$/i.test(input.accent || '') ? input.accent : DEFAULT_THEME.accent,
    gold: /^#[0-9a-f]{6}$/i.test(input.gold || '') ? input.gold : DEFAULT_THEME.gold
  };
}

export function applyThemeVars(root, theme) {
  const t = normalizeTheme(theme);
  root.style.setProperty('--theme-tree', t.tree);
  root.style.setProperty('--theme-accent', t.accent);
  root.style.setProperty('--theme-gold', t.gold);
}
