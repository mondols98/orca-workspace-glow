import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { assert, test } from 'orca/testing'
import { buildGlowCss } from './css'
import {
  applyGlowPatch,
  buildScriptTag,
  buildStylesheetTag,
  INDEX_SENTINEL,
  inspectGlowStatus,
  patchCssOnlyContent,
  patchIndexContent,
  revertGlowPatch,
  saveGlowStyleOnly
} from './patcher'
import { DEFAULT_CONFIG } from './protocol'

const SAMPLE_INDEX = `<!doctype html>
<html>
  <head>
    <title>Orca</title>
    ${INDEX_SENTINEL}
    <link rel="modulepreload" crossorigin href="./assets/rolldown-runtime-SAMPLE1.js">
    <link rel="modulepreload" crossorigin href="./assets/I18nProvider-SAMPLE2.js">
    <link rel="modulepreload" crossorigin href="./assets/crash-diagnostics-SAMPLE3.js">
    <link rel="modulepreload" crossorigin href="./assets/react-commit-cascade-observer-SAMPLE4.js">
    <link rel="modulepreload" crossorigin href="./assets/plugin-contribution-catalog-SAMPLE5.js">
    <link rel="modulepreload" crossorigin href="./assets/dropdown-menu-SAMPLE6.js">
    <link rel="modulepreload" crossorigin href="./assets/dialog-SAMPLE7.js">
    <link rel="modulepreload" crossorigin href="./assets/use-media-query-SAMPLE8.js">
    <link rel="stylesheet" href="./assets/App-test.css">
  </head>
  <body><div id="root"></div></body>
</html>
`

function shortTempBase(): string {
  const winTemp = process.env.LOCALAPPDATA ? join(process.env.LOCALAPPDATA, 'Temp') : tmpdir()
  return existsSync(winTemp) ? winTemp : tmpdir()
}

function withTempFixture(fn: (dir: string, indexPath: string, cssPath: string, scriptPath: string) => void): void {
  const dir = mkdtempSync(join(shortTempBase(), 'wg-'))
  try {
    const indexPath = join(dir, 'index.html')
    const cssPath = join(dir, 'wg.css')
    const scriptPath = join(dir, 'wg.js')
    writeFileSync(indexPath, SAMPLE_INDEX, 'utf8')
    fn(dir, indexPath, cssPath, scriptPath)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

test('patchIndexContent preserves exact UTF-8 byte length and injects css + overlay script', () => {
  const original = Buffer.from(SAMPLE_INDEX, 'utf8')
  const cssPath = join('C:', 'wg.css')
  const scriptPath = join('C:', 'wg.js')
  const patched = patchIndexContent(original, cssPath, scriptPath)
  assert.equal(patched.length, original.length)
  const text = patched.toString('utf8')
  assert.ok(text.includes(buildStylesheetTag(cssPath)))
  assert.ok(text.includes(buildScriptTag(scriptPath)))
  assert.ok(!text.includes(INDEX_SENTINEL))
})

test('apply, update style, and revert restore byte-identical original index.html', () => {
  withTempFixture((dir, indexPath, cssPath, scriptPath) => {
    const env = { cssPath, scriptPath }
    const cfg = { ...DEFAULT_CONFIG, customOrcaDir: dir }
    const before = readFileSync(indexPath)

    const initial = inspectGlowStatus(cfg, env)
    assert.equal(initial.installed, true)
    assert.equal(initial.applied, false)
    assert.equal(initial.scriptApplied, false)

    const applied = applyGlowPatch(cfg, env)
    assert.equal(applied.applied, true)
    assert.equal(applied.scriptApplied, true)
    assert.equal(applied.backupExists, true)
    assert.equal(applied.cssExists, true)
    assert.equal(applied.scriptExists, true)
    assert.equal(readFileSync(indexPath).length, before.length)
    assert.ok(readFileSync(cssPath, 'utf8').includes('lines=A:1,B:1,C:1'))
    const scriptText = readFileSync(scriptPath, 'utf8')
    assert.ok(scriptText.includes('wg-connector-svg'))
    assert.ok(scriptText.includes('userSpaceOnUse'))
    assert.ok(scriptText.includes('findRunningSubRowRects'))
    assert.ok(scriptText.includes('wg-ver.js'))
    assert.ok(scriptText.includes('activeSessionBotKey'))
    assert.ok(scriptText.includes('wg-sb-clip'))
    assert.ok(scriptText.includes('isRightPanelOpen'))
    assert.doesNotThrow(() => new Function(scriptText))
    const verPath = join(dir, 'wg-ver.js')
    const ver1 = readFileSync(verPath, 'utf8')
    assert.ok(ver1.startsWith('window.__wgVer = '))

    const restyled = saveGlowStyleOnly(
      { ...cfg, preset: 'gold', intensity: 'vivid', lineBotWorker: false, lineMainBridge: false },
      env
    )
    assert.equal(restyled.applied, true)
    assert.ok(readFileSync(cssPath, 'utf8').includes('preset=gold intensity=vivid tab=1 lines=A:0,B:1,C:0'))
    const ver2 = readFileSync(verPath, 'utf8')
    assert.notEqual(ver2, ver1)

    const reverted = revertGlowPatch(cfg, env)
    assert.equal(reverted.applied, false)
    assert.equal(reverted.scriptApplied, false)
    assert.equal(reverted.backupExists, false)
    assert.ok(readFileSync(indexPath).equals(before))
    assert.equal(existsSync(`${indexPath}.wg-original`), false)
  })
})

test('upgrades cleanly from v0.1 CSS-only patch to v0.2 CSS+JS without losing original backup', () => {
  withTempFixture((dir, indexPath, cssPath, scriptPath) => {
    const env = { cssPath, scriptPath }
    const cfg = { ...DEFAULT_CONFIG, customOrcaDir: dir }
    const before = readFileSync(indexPath)

    // Simulate v0.1 state: original backed up, index.html patched with CSS only
    writeFileSync(`${indexPath}.wg-original`, before)
    writeFileSync(indexPath, patchCssOnlyContent(before, cssPath))

    const v1Status = inspectGlowStatus(cfg, env)
    assert.equal(v1Status.applied, true)
    assert.equal(v1Status.scriptApplied, false)

    const upgraded = applyGlowPatch(cfg, env)
    assert.equal(upgraded.applied, true)
    assert.equal(upgraded.scriptApplied, true)
    assert.equal(readFileSync(indexPath).length, before.length)

    const reverted = revertGlowPatch(cfg, env)
    assert.equal(reverted.applied, false)
    assert.ok(readFileSync(indexPath).equals(before))
  })
})

test('revert cleans stale backup safely when Orca updates overwrite index.html', () => {
  withTempFixture((dir, indexPath, cssPath, scriptPath) => {
    const env = { cssPath, scriptPath }
    const cfg = { ...DEFAULT_CONFIG, customOrcaDir: dir }
    applyGlowPatch(cfg, env)
    writeFileSync(indexPath, SAMPLE_INDEX.replace('App-test.css', 'App-new.css'), 'utf8')
    const afterUpdate = inspectGlowStatus(cfg, env)
    assert.equal(afterUpdate.applied, false)
    assert.equal(afterUpdate.backupExists, true)

    const reverted = revertGlowPatch(cfg, env)
    assert.equal(reverted.applied, false)
    assert.equal(reverted.backupExists, false)
    assert.ok(readFileSync(indexPath, 'utf8').includes('App-new.css'))
  })
})

test('patchIndexContent handles long Korean/space Windows paths without losing exact UTF-8 byte length', () => {
  const original = Buffer.from(SAMPLE_INDEX, 'utf8')
  const cssPath = join('C:', 'Users', '홍 길동 개발자 계정', '.orca', 'wg.css')
  const scriptPath = join('C:', 'Users', '홍 길동 개발자 계정', '.orca', 'wg.js')
  const patched = patchIndexContent(original, cssPath, scriptPath)
  assert.equal(patched.length, original.length)
  const text = patched.toString('utf8')
  assert.ok(text.includes(buildStylesheetTag(cssPath)))
  assert.ok(text.includes(buildScriptTag(scriptPath)))
})

test('buildGlowCss reflects presets and all line/glow toggle flags cleanly', () => {
  const aurora = buildGlowCss({ ...DEFAULT_CONFIG, preset: 'aurora' })
  assert.ok(aurora.includes('#8b5cf6'))
  assert.ok(aurora.includes('--wg-tab-glow: 1'))
  assert.ok(aurora.includes('[data-tab-id]:is([data-agent-activity-status="working"]'))
  assert.ok(aurora.includes('--wg-line-a: 1'))
  assert.ok(aurora.includes('--wg-line-b: 1'))
  assert.ok(aurora.includes('--wg-line-c: 1'))
  assert.ok(aurora.includes('[data-worktree-lineage-guide="rail"]'))

  const custom = buildGlowCss({
    ...DEFAULT_CONFIG,
    preset: 'emerald',
    workingGlow: false,
    tabGlow: false,
    activeHighlight: true,
    lineBotWorker: false,
    lineTree: false,
    lineMainBridge: false
  })
  assert.ok(custom.includes('16, 185, 129'))
  assert.ok(custom.includes('--wg-tab-glow: 0'))
  assert.ok(custom.includes('Working top tab glow disabled'))
  assert.ok(custom.includes('--wg-line-a: 0'))
  assert.ok(custom.includes('Tree lineage glow lines disabled'))
  assert.ok(custom.includes('Main shell bridge edge disabled'))
})
