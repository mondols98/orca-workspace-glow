import { assert, mockHost, mount, test } from 'orca/testing'
import * as panel from './panel'
import { DEFAULT_CONFIG, type GlowConfig, type GlowStatus } from './protocol'

function makeStatus(applied: boolean, scriptApplied: boolean, config: GlowConfig = DEFAULT_CONFIG): GlowStatus {
  return {
    installed: true,
    applied,
    scriptApplied,
    cssExists: applied,
    scriptExists: scriptApplied,
    backupExists: applied,
    indexPath: 'C:\\Users\\demo\\AppData\\Local\\Programs\\Orca\\resources\\app.asar.unpacked\\out\\renderer\\index.html',
    cssPath: 'C:\\Users\\demo\\.orca\\wg.css',
    scriptPath: 'C:\\Users\\demo\\.orca\\wg.js',
    config,
    note: applied ? '적용 완료' : '아직 적용되지 않았습니다.',
    noteCode: applied ? 'applied' : 'not_applied',
    needsReload: false
  }
}

test('panel renders status, switches language EN/KR, applies, reverts, and toggles options', async () => {
  let state = makeStatus(false, false)
  const host = mockHost({
    requests: {
      'glow.status': () => state,
      'glow.apply': (cfg) => {
        state = makeStatus(true, true, cfg)
        return state
      },
      'glow.revert': () => {
        state = makeStatus(false, false, state.config)
        return state
      },
      'glow.saveStyle': (cfg) => {
        state = makeStatus(state.applied, state.scriptApplied, cfg)
        return state
      }
    }
  })

  const view = await mount(panel, { host })
  // Default mockHost locale is English
  assert.equal(view.find({ role: 'status' })?.text, 'Not applied')

  await view.press({ text: 'Apply' })
  assert.equal(view.find({ role: 'status' })?.text, 'Applied')

  await view.press({ text: 'Gold' })
  assert.equal(state.config.preset, 'gold')

  // Switch to Korean
  await view.press({ text: '한국어' })
  assert.equal(view.find({ role: 'status' })?.text, '적용됨')

  await view.press({ text: '원복 (Revert)' })
  assert.equal(view.find({ role: 'status' })?.text, '미적용')

  await view.post('glow.changed', makeStatus(true, true, { ...DEFAULT_CONFIG, preset: 'gold' }))
  assert.equal(view.find({ role: 'status' })?.text, '적용됨')

  // Switch back to English
  await view.press({ text: 'EN' })
  assert.equal(view.find({ role: 'status' })?.text, 'Applied')

  assert.deepEqual(view.errors, [])
  assert.deepEqual(view.refusals, [])
  await view.unmount()
})
