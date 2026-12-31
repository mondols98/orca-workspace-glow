import type { OrcaWorkerApi } from 'orca/worker'
import {
  applyGlowPatch,
  inspectGlowStatus,
  revertGlowPatch,
  saveGlowStyleOnly
} from './patcher'
import {
  DEFAULT_CONFIG,
  type GlowConfig,
  type IntensityId,
  type PresetId
} from './protocol'

const CONFIG_KEY = 'config'

function normalizeConfig(raw: unknown): GlowConfig {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_CONFIG }
  const obj = raw as Record<string, unknown>
  const preset: PresetId =
    obj.preset === 'aurora' || obj.preset === 'gold' || obj.preset === 'emerald'
      ? obj.preset
      : DEFAULT_CONFIG.preset
  const intensity: IntensityId =
    obj.intensity === 'soft' || obj.intensity === 'normal' || obj.intensity === 'vivid'
      ? obj.intensity
      : DEFAULT_CONFIG.intensity
  const customOrcaDir =
    typeof obj.customOrcaDir === 'string' && obj.customOrcaDir.trim()
      ? obj.customOrcaDir.trim()
      : undefined
  return {
    preset,
    intensity,
    workingGlow: typeof obj.workingGlow === 'boolean' ? obj.workingGlow : DEFAULT_CONFIG.workingGlow,
    tabGlow: typeof obj.tabGlow === 'boolean' ? obj.tabGlow : DEFAULT_CONFIG.tabGlow,
    activeHighlight:
      typeof obj.activeHighlight === 'boolean' ? obj.activeHighlight : DEFAULT_CONFIG.activeHighlight,
    lineBotWorker:
      typeof obj.lineBotWorker === 'boolean' ? obj.lineBotWorker : DEFAULT_CONFIG.lineBotWorker,
    lineTree: typeof obj.lineTree === 'boolean' ? obj.lineTree : DEFAULT_CONFIG.lineTree,
    lineMainBridge:
      typeof obj.lineMainBridge === 'boolean' ? obj.lineMainBridge : DEFAULT_CONFIG.lineMainBridge,
    ...(customOrcaDir ? { customOrcaDir } : {})
  }
}

async function loadConfig(orca: OrcaWorkerApi): Promise<GlowConfig> {
  return normalizeConfig(await orca.storage.get(CONFIG_KEY))
}

async function persistConfig(orca: OrcaWorkerApi, cfg: GlowConfig): Promise<GlowConfig> {
  const clean = normalizeConfig(cfg)
  await orca.storage.set(CONFIG_KEY, {
    preset: clean.preset,
    intensity: clean.intensity,
    workingGlow: clean.workingGlow,
    tabGlow: clean.tabGlow,
    activeHighlight: clean.activeHighlight,
    lineBotWorker: clean.lineBotWorker,
    lineTree: clean.lineTree,
    lineMainBridge: clean.lineMainBridge,
    ...(clean.customOrcaDir ? { customOrcaDir: clean.customOrcaDir } : {})
  })
  return clean
}

export default function activate(orca: OrcaWorkerApi): void {
  orca.panels.handle('glow.status', async (input) => {
    const saved = await loadConfig(orca)
    const cfg = input?.customOrcaDir !== undefined
      ? normalizeConfig({ ...saved, customOrcaDir: input.customOrcaDir })
      : saved
    return inspectGlowStatus(cfg)
  })

  orca.panels.handle('glow.saveStyle', async (input) => {
    const cfg = await persistConfig(orca, input)
    const status = saveGlowStyleOnly(cfg)
    orca.panels.post('glow.changed', status)
    return status
  })

  orca.panels.handle('glow.apply', async (input) => {
    const cfg = await persistConfig(orca, input)
    const status = applyGlowPatch(cfg)
    orca.panels.post('glow.changed', status)
    return status
  })

  orca.panels.handle('glow.revert', async (input) => {
    const saved = await loadConfig(orca)
    const cfg = input?.customOrcaDir !== undefined
      ? await persistConfig(orca, { ...saved, customOrcaDir: input.customOrcaDir })
      : saved
    const status = revertGlowPatch(cfg)
    orca.panels.post('glow.changed', status)
    return status
  })
}
