import { defineCheck } from 'orca/testing'

export default defineCheck({
  fresh: {},
  goldPreset: {
    storage: {
      config: {
        preset: 'gold',
        intensity: 'vivid',
        workingGlow: true,
        activeHighlight: true,
        lineBotWorker: true,
        lineTree: true,
        lineMainBridge: true
      }
    }
  }
})
