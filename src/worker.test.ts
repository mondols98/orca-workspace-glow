import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { assert, mockHost, mountWorker, test } from 'orca/testing'
import { INDEX_SENTINEL } from './patcher'
import { DEFAULT_CONFIG } from './protocol'
import * as main from './worker'

test('worker handles status, apply, saveStyle, and revert with line options in isolated temp fixture', async () => {
  const base = process.env.LOCALAPPDATA && existsSync(join(process.env.LOCALAPPDATA, 'Temp'))
    ? join(process.env.LOCALAPPDATA, 'Temp')
    : tmpdir()
  const dir = mkdtempSync(join(base, 'wgw-'))
  const prevCss = process.env.WG_TEST_CSS_PATH
  const prevJs = process.env.WG_TEST_SCRIPT_PATH
  try {
    const indexPath = join(dir, 'index.html')
    const cssPath = join(dir, 'wg.css')
    const scriptPath = join(dir, 'wg.js')
    process.env.WG_TEST_CSS_PATH = cssPath
    process.env.WG_TEST_SCRIPT_PATH = scriptPath
    const original = `<!doctype html><html><head>${INDEX_SENTINEL}<link rel="modulepreload" crossorigin href="./assets/rolldown-runtime-SAMPLE1.js"><link rel="modulepreload" crossorigin href="./assets/I18nProvider-SAMPLE2.js"><link rel="modulepreload" crossorigin href="./assets/crash-diagnostics-SAMPLE3.js"><link rel="modulepreload" crossorigin href="./assets/react-commit-cascade-observer-SAMPLE4.js"><link rel="modulepreload" crossorigin href="./assets/plugin-contribution-catalog-SAMPLE5.js"></head><body></body></html>`
    writeFileSync(indexPath, original, 'utf8')

    const host = mockHost({
      storage: { config: { ...DEFAULT_CONFIG, customOrcaDir: dir } }
    })
    const worker = await mountWorker(main, { host })

    const s0 = await worker.request('glow.status')
    assert.equal(s0.installed, true)
    assert.equal(s0.applied, false)

    const s1 = await worker.request('glow.apply', {
      ...DEFAULT_CONFIG,
      preset: 'emerald',
      lineBotWorker: true,
      lineTree: true,
      lineMainBridge: false,
      customOrcaDir: dir
    })
    assert.equal(s1.applied, true)
    assert.equal(s1.scriptApplied, true)
    assert.equal(s1.config.preset, 'emerald')
    assert.equal(s1.config.lineMainBridge, false)
    assert.equal(readFileSync(indexPath).length, Buffer.byteLength(original, 'utf8'))

    const s2 = await worker.request('glow.revert', { customOrcaDir: dir })
    assert.equal(s2.applied, false)
    assert.equal(s2.scriptApplied, false)
    assert.equal(readFileSync(indexPath, 'utf8'), original)
    assert.equal(worker.posts.length, 2)
    assert.deepEqual(worker.refusals, [])
    await worker.deactivate()
  } finally {
    if (prevCss === undefined) delete process.env.WG_TEST_CSS_PATH
    else process.env.WG_TEST_CSS_PATH = prevCss
    if (prevJs === undefined) delete process.env.WG_TEST_SCRIPT_PATH
    else process.env.WG_TEST_SCRIPT_PATH = prevJs
    rmSync(dir, { recursive: true, force: true })
  }
})
