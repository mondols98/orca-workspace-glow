export type PresetId = 'aurora' | 'gold' | 'emerald'
export type IntensityId = 'soft' | 'normal' | 'vivid'

export interface GlowConfig {
  preset: PresetId
  intensity: IntensityId
  workingGlow: boolean
  activeHighlight: boolean
  lineBotWorker: boolean
  lineTree: boolean
  lineMainBridge: boolean
  customOrcaDir?: string
}

export interface GlowStatus {
  installed: boolean
  applied: boolean
  scriptApplied: boolean
  cssExists: boolean
  scriptExists: boolean
  backupExists: boolean
  indexPath: string | null
  cssPath: string
  scriptPath: string
  config: GlowConfig
  note: string
  needsReload: boolean
}

export const DEFAULT_CONFIG: GlowConfig = {
  preset: 'aurora',
  intensity: 'normal',
  workingGlow: true,
  activeHighlight: true,
  lineBotWorker: true,
  lineTree: true,
  lineMainBridge: true
}

declare module 'orca' {
  interface PluginRequests {
    'glow.status': { input?: { customOrcaDir?: string }; output: GlowStatus }
    'glow.apply': { input: GlowConfig; output: GlowStatus }
    'glow.revert': { input?: { customOrcaDir?: string }; output: GlowStatus }
    'glow.saveStyle': { input: GlowConfig; output: GlowStatus }
  }
  interface PluginPanelEvents {
    'glow.changed': GlowStatus
  }
}
