import type { GlowConfig, IntensityId, PresetId } from './protocol'

interface Palette {
  c1: string
  c2: string
  c3: string
  c4: string
  glow1: string
  glow2: string
  activeBorder: string
  activeBg: string
}

const PALETTES: Record<PresetId, Palette> = {
  aurora: {
    c1: '#8b5cf6',
    c2: '#38bdf8',
    c3: '#2dd4bf',
    c4: '#c084fc',
    glow1: '139, 92, 246',
    glow2: '56, 189, 248',
    activeBorder: '139, 92, 246',
    activeBg: '139, 92, 246'
  },
  gold: {
    c1: '#f59e0b',
    c2: '#fb923c',
    c3: '#fde047',
    c4: '#fb7185',
    glow1: '245, 158, 11',
    glow2: '251, 146, 60',
    activeBorder: '245, 158, 11',
    activeBg: '245, 158, 11'
  },
  emerald: {
    c1: '#10b981',
    c2: '#2dd4bf',
    c3: '#38bdf8',
    c4: '#4ade80',
    glow1: '16, 185, 129',
    glow2: '45, 212, 191',
    activeBorder: '16, 185, 129',
    activeBg: '16, 185, 129'
  }
}

interface IntensitySpec {
  borderOpacity: number
  bgAlpha: number
  shadowAlpha: number
  shadowSpread: string
  activeBorderAlpha: number
  activeBgAlpha: number
  speed: string
  lineOpacity: number
  lineWidth: number
}

const INTENSITIES: Record<IntensityId, IntensitySpec> = {
  soft: {
    borderOpacity: 0.65,
    bgAlpha: 0.08,
    shadowAlpha: 0.16,
    shadowSpread: '10px',
    activeBorderAlpha: 0.35,
    activeBgAlpha: 0.06,
    speed: '4.6s',
    lineOpacity: 0.65,
    lineWidth: 1.75
  },
  normal: {
    borderOpacity: 0.9,
    bgAlpha: 0.13,
    shadowAlpha: 0.28,
    shadowSpread: '16px',
    activeBorderAlpha: 0.5,
    activeBgAlpha: 0.09,
    speed: '3.4s',
    lineOpacity: 0.88,
    lineWidth: 2
  },
  vivid: {
    borderOpacity: 1,
    bgAlpha: 0.19,
    shadowAlpha: 0.42,
    shadowSpread: '22px',
    activeBorderAlpha: 0.68,
    activeBgAlpha: 0.13,
    speed: '2.5s',
    lineOpacity: 1,
    lineWidth: 2.5
  }
}

export const WORKING_INNER = [
  '[data-agent-spinner]',
  '.agent-working-spinner',
  '.agent-working-pulse',
  '.agent-working-pulse-label',
  '.agent-working-braille-frames',
  '.bg-agent-working',
  '.border-agent-working',
  '.text-agent-working',
  '.text-agent-working-text'
].join(', ')

const SIDEBAR_SCOPE = ':is([data-sidebar-content-shell], [data-worktree-sidebar], [data-bot-sidebar-list])'
const CARD_TARGETS = ':is([data-worktree-card-surface], [data-bot-sidebar-chat])'
const WORKING_TAB_TARGET = `[data-tab-id]:is([data-agent-activity-status="working"], :has([data-agent-activity-status="working"]), :has(${WORKING_INNER}), .wg-tab-working)`

export function buildGlowCss(config: GlowConfig): string {
  const palette = PALETTES[config.preset] ?? PALETTES.aurora
  const level = INTENSITIES[config.intensity] ?? INTENSITIES.normal

  const workingBlock = config.workingGlow
    ? `
/* Working workspace / bot row animated gradient border & soft breathing aura */
${SIDEBAR_SCOPE} ${CARD_TARGETS}:has(${WORKING_INNER}) {
  position: relative !important;
  isolation: isolate;
  background-image: linear-gradient(
    120deg,
    rgba(${palette.glow1}, ${level.bgAlpha}),
    rgba(${palette.glow2}, ${(level.bgAlpha * 1.15).toFixed(3)}),
    rgba(${palette.glow1}, ${(level.bgAlpha * 0.7).toFixed(3)})
  ) !important;
  background-size: 240% 240% !important;
  box-shadow:
    0 0 ${level.shadowSpread} -4px rgba(${palette.glow1}, ${level.shadowAlpha}),
    inset 0 0 12px -6px rgba(${palette.glow2}, ${(level.shadowAlpha * 0.85).toFixed(3)}) !important;
  animation:
    wg-bg-flow ${level.speed} ease-in-out infinite,
    wg-aura-breathe ${level.speed} ease-in-out infinite !important;
}

${SIDEBAR_SCOPE} ${CARD_TARGETS}:has(${WORKING_INNER})::before {
  content: "";
  position: absolute;
  inset: 0;
  padding: 1.5px;
  border-radius: inherit;
  background: linear-gradient(
    125deg,
    ${palette.c1},
    ${palette.c2},
    ${palette.c3},
    ${palette.c4},
    ${palette.c1}
  );
  background-size: 280% 280%;
  opacity: ${level.borderOpacity};
  pointer-events: none;
  z-index: 2;
  -webkit-mask:
    linear-gradient(#fff 0 0) content-box,
    linear-gradient(#fff 0 0);
  -webkit-mask-composite: xor;
  mask-composite: exclude;
  animation: wg-border-flow ${level.speed} linear infinite;
}
`
    : '/* Working workspace glow disabled */\n'

  const tabGlowBlock = config.tabGlow
    ? `
/* Working top tabs (both active/background workspace tabs and active replying bot tabs) */
${WORKING_TAB_TARGET} {
  position: relative !important;
  isolation: isolate;
  background-image: linear-gradient(
    120deg,
    rgba(${palette.glow1}, ${(level.bgAlpha * 1.05).toFixed(3)}),
    rgba(${palette.glow2}, ${(level.bgAlpha * 1.2).toFixed(3)}),
    rgba(${palette.glow1}, ${(level.bgAlpha * 0.75).toFixed(3)})
  ) !important;
  background-size: 240% 240% !important;
  box-shadow:
    0 0 12px -4px rgba(${palette.glow1}, ${level.shadowAlpha}),
    inset 0 0 10px -6px rgba(${palette.glow2}, ${(level.shadowAlpha * 0.85).toFixed(3)}) !important;
  animation:
    wg-bg-flow ${level.speed} ease-in-out infinite,
    wg-aura-breathe ${level.speed} ease-in-out infinite !important;
}

${WORKING_TAB_TARGET}::before {
  content: "";
  position: absolute;
  inset: 0;
  padding: 1.5px;
  border-radius: inherit;
  background: linear-gradient(
    125deg,
    ${palette.c1},
    ${palette.c2},
    ${palette.c3},
    ${palette.c4},
    ${palette.c1}
  );
  background-size: 280% 280%;
  opacity: ${level.borderOpacity};
  pointer-events: none;
  z-index: 2;
  -webkit-mask:
    linear-gradient(#fff 0 0) content-box,
    linear-gradient(#fff 0 0);
  -webkit-mask-composite: xor;
  mask-composite: exclude;
  animation: wg-border-flow ${level.speed} linear infinite;
}
`
    : '/* Working top tab glow disabled */\n'

  const activeBlock = config.activeHighlight
    ? `
/* Currently selected workspace subtle highlight (when not actively working) */
${SIDEBAR_SCOPE} [data-worktree-card-surface][data-worktree-card-active]:not(:has(${WORKING_INNER})) {
  position: relative;
  background-image: linear-gradient(
    135deg,
    rgba(${palette.activeBg}, ${level.activeBgAlpha}),
    rgba(${palette.glow2}, ${(level.activeBgAlpha * 0.65).toFixed(3)})
  ) !important;
  box-shadow: inset 0 0 0 1px rgba(${palette.activeBorder}, ${level.activeBorderAlpha}) !important;
}
`
    : '/* Active workspace highlight disabled */\n'

  const treeLineBlock = config.lineTree
    ? `
/* Option B: Pure-CSS glowing L-shaped lineage rails & branches for working child worktrees / workers */
:is([data-worktree-lineage-row], [data-worktree-lineage-guides]):has(${WORKING_INNER}) [data-worktree-lineage-guide="rail"],
:is([data-worktree-lineage-row], [data-worktree-lineage-guides]):has(${WORKING_INNER}) [data-worktree-lineage-guide="stem"] {
  background: linear-gradient(
    180deg,
    transparent,
    ${palette.c1},
    ${palette.c2},
    ${palette.c3},
    transparent
  ) !important;
  background-size: 100% 220% !important;
  box-shadow: 0 0 8px rgba(${palette.glow2}, ${level.lineOpacity}) !important;
  animation: wg-rail-down 1.6s linear infinite !important;
}

:is([data-worktree-lineage-row], [data-worktree-lineage-guides]):has(${WORKING_INNER}) [data-worktree-lineage-guide="branch"] {
  border-color: ${palette.c2} !important;
  filter: drop-shadow(0 0 5px rgba(${palette.glow2}, ${level.lineOpacity})) !important;
}
`
    : '/* Tree lineage glow lines disabled */\n'

  const mainBridgeBlock = config.lineMainBridge
    ? `
/* Option C: Subtle glowing edge on main workspace shell when a sidebar item is actively working */
body:has(${SIDEBAR_SCOPE} ${CARD_TARGETS}:has(${WORKING_INNER})) [data-workspace-shell-content] {
  box-shadow: inset 2px 0 18px -10px rgba(${palette.glow2}, ${(level.shadowAlpha * 1.4).toFixed(3)}) !important;
}
`
    : '/* Main shell bridge edge disabled */\n'

  return `/* Workspace Glow (local.workspace-glow) - preset=${config.preset} intensity=${config.intensity} tab=${config.tabGlow ? 1 : 0} lines=A:${config.lineBotWorker ? 1 : 0},B:${config.lineTree ? 1 : 0},C:${config.lineMainBridge ? 1 : 0} */
:root {
  --wg-c1: ${palette.c1};
  --wg-c2: ${palette.c2};
  --wg-c3: ${palette.c3};
  --wg-c4: ${palette.c4};
  --wg-tab-glow: ${config.tabGlow ? 1 : 0};
  --wg-line-a: ${config.lineBotWorker ? 1 : 0};
  --wg-line-b: ${config.lineTree ? 1 : 0};
  --wg-line-c: ${config.lineMainBridge ? 1 : 0};
  --wg-line-opacity: ${level.lineOpacity};
  --wg-line-width: ${level.lineWidth};
}

@keyframes wg-border-flow {
  0% { background-position: 0% 50%; }
  50% { background-position: 100% 50%; }
  100% { background-position: 0% 50%; }
}

@keyframes wg-bg-flow {
  0% { background-position: 0% 50%; }
  50% { background-position: 100% 50%; }
  100% { background-position: 0% 50%; }
}

@keyframes wg-rail-down {
  0% { background-position: 0% 0%; }
  100% { background-position: 0% 220%; }
}

@keyframes wg-dash-flow {
  to { stroke-dashoffset: -48; }
}

@keyframes wg-aura-breathe {
  0%, 100% {
    box-shadow:
      0 0 ${level.shadowSpread} -5px rgba(${palette.glow1}, ${(level.shadowAlpha * 0.72).toFixed(3)}),
      inset 0 0 10px -6px rgba(${palette.glow2}, ${(level.shadowAlpha * 0.6).toFixed(3)});
  }
  50% {
    box-shadow:
      0 0 ${level.shadowSpread} -2px rgba(${palette.glow2}, ${level.shadowAlpha}),
      inset 0 0 14px -5px rgba(${palette.glow1}, ${(level.shadowAlpha * 0.95).toFixed(3)});
  }
}

/* SVG connector overlay styles (Options A & C) */
#wg-connector-svg {
  position: fixed;
  inset: 0;
  width: 100vw;
  height: 100vh;
  pointer-events: none;
  z-index: 15;
  overflow: visible;
}

#wg-connector-svg .wg-line-halo {
  fill: none;
  stroke-linecap: round;
  stroke-linejoin: round;
  opacity: 0.28;
  filter: blur(3px);
}

#wg-connector-svg .wg-line-core {
  fill: none;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-dasharray: 10 14;
  animation: wg-dash-flow 1.15s linear infinite;
}

#wg-connector-svg .wg-line-solid {
  fill: none;
  stroke-linecap: round;
  stroke-linejoin: round;
}

#wg-connector-svg .wg-line-dot {
  filter: drop-shadow(0 0 5px var(--wg-c2, #38bdf8));
}

/* Keep the origin bot card subtly highlighted while Option A connects it to a working workspace */
.wg-source-pinned {
  position: relative;
  box-shadow: inset 0 0 0 1px rgba(${palette.activeBorder}, ${Math.min(1, level.activeBorderAlpha + 0.15).toFixed(2)}), 0 0 12px -4px rgba(${palette.glow1}, ${(level.shadowAlpha * 0.9).toFixed(3)}) !important;
}
${workingBlock}${tabGlowBlock}${activeBlock}${treeLineBlock}${mainBridgeBlock}
@media (prefers-reduced-motion: reduce) {
  ${SIDEBAR_SCOPE} ${CARD_TARGETS}:has(${WORKING_INNER}),
  ${SIDEBAR_SCOPE} ${CARD_TARGETS}:has(${WORKING_INNER})::before,
  ${WORKING_TAB_TARGET},
  ${WORKING_TAB_TARGET}::before,
  :is([data-worktree-lineage-row], [data-worktree-lineage-guides]):has(${WORKING_INNER}) [data-worktree-lineage-guide="rail"],
  :is([data-worktree-lineage-row], [data-worktree-lineage-guides]):has(${WORKING_INNER}) [data-worktree-lineage-guide="stem"],
  #wg-connector-svg .wg-line-core {
    animation: none !important;
  }
}
`
}
