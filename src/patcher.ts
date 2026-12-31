import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { buildGlowCss } from './css'
import { buildOverlayScript } from './overlay'
import type { GlowConfig, GlowStatus, StatusNoteCode } from './protocol'

export const INDEX_SENTINEL =
  '<!-- CSP is relaxed during development; electron-vite injects a stricter policy for production builds -->'

const BACKUP_SUFFIX = '.wg-original'

export interface PatchEnv {
  platform?: NodeJS.Platform
  homeDir?: string
  localAppData?: string
  programFiles?: string
  cssPath?: string
  scriptPath?: string
}

export function defaultCssPath(env: PatchEnv = {}): string {
  if (env.cssPath) return resolve(env.cssPath)
  if (process.env.WG_TEST_CSS_PATH) return resolve(process.env.WG_TEST_CSS_PATH)
  const home = env.homeDir ?? homedir()
  return join(home, '.orca', 'wg.css')
}

export function defaultScriptPath(env: PatchEnv = {}): string {
  if (env.scriptPath) return resolve(env.scriptPath)
  if (process.env.WG_TEST_SCRIPT_PATH) return resolve(process.env.WG_TEST_SCRIPT_PATH)
  return join(dirname(defaultCssPath(env)), 'wg.js')
}

export function buildStylesheetTag(cssPath: string): string {
  return `<link rel="stylesheet" href="${pathToFileURL(resolve(cssPath)).href}">`
}

export function buildScriptTag(scriptPath: string): string {
  return `<script defer src="${pathToFileURL(resolve(scriptPath)).href}"></script>`
}

export function findOrcaIndexHtml(customDir?: string, env: PatchEnv = {}): string | null {
  const candidates: string[] = []
  const trimmed = customDir?.trim()
  if (trimmed) {
    const base = resolve(trimmed)
    candidates.push(
      base.endsWith('index.html') ? base : join(base, 'index.html'),
      join(base, 'out', 'renderer', 'index.html'),
      join(base, 'resources', 'app.asar.unpacked', 'out', 'renderer', 'index.html'),
      join(base, 'Contents', 'Resources', 'app.asar.unpacked', 'out', 'renderer', 'index.html')
    )
  } else {
    const platform = env.platform ?? process.platform
    const home = env.homeDir ?? homedir()
    if (platform === 'win32') {
      const localApp = env.localAppData ?? process.env.LOCALAPPDATA ?? join(home, 'AppData', 'Local')
      const progFiles = env.programFiles ?? process.env.ProgramFiles ?? 'C:\\Program Files'
      candidates.push(
        join(localApp, 'Programs', 'Orca', 'resources', 'app.asar.unpacked', 'out', 'renderer', 'index.html'),
        join(progFiles, 'Orca', 'resources', 'app.asar.unpacked', 'out', 'renderer', 'index.html')
      )
    } else if (platform === 'darwin') {
      candidates.push('/Applications/Orca.app/Contents/Resources/app.asar.unpacked/out/renderer/index.html')
    }
  }
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate
  }
  return null
}

/**
 * Replaces the development CSP comment in index.html with our stylesheet link while keeping
 * the exact original UTF-8 byte length so Electron's asar archive length table stays valid.
 */
export function patchCssOnlyContent(original: Buffer, cssPath: string): Buffer {
  const sentinelBuf = Buffer.from(INDEX_SENTINEL, 'utf8')
  const tagBuf = Buffer.from(buildStylesheetTag(cssPath), 'utf8')
  if (original.includes(tagBuf)) return original
  const firstIdx = original.indexOf(sentinelBuf)
  if (firstIdx === -1 || original.indexOf(sentinelBuf, firstIdx + 1) !== -1) {
    throw new Error('Orca index.html 구조가 예상과 다릅니다. 안전을 위해 수정하지 않았습니다.')
  }

  if (tagBuf.length <= sentinelBuf.length) {
    const padLen = sentinelBuf.length - tagBuf.length
    const padded = Buffer.concat([tagBuf, Buffer.alloc(padLen, 0x20)])
    const next = Buffer.concat([
      original.subarray(0, firstIdx),
      padded,
      original.subarray(firstIdx + sentinelBuf.length)
    ])
    if (next.length !== original.length) {
      throw new Error('index.html 바이트 길이가 달라져 패치를 중단했습니다.')
    }
    return next
  }

  return replaceWithPreloadBudget(original, sentinelBuf, tagBuf, 6)
}

function replaceWithPreloadBudget(
  source: Buffer,
  targetBuf: Buffer,
  tagBuf: Buffer,
  maxPreloads: number
): Buffer {
  const html = source.toString('utf8')
  const preloadRe = /<link rel="modulepreload"[^>]*>/g
  const allPreloads: Array<{ start: number; end: number }> = []
  let match: RegExpExecArray | null
  while ((match = preloadRe.exec(html)) !== null && allPreloads.length < maxPreloads) {
    const startByte = Buffer.byteLength(html.slice(0, match.index), 'utf8')
    const endByte = startByte + Buffer.byteLength(match[0], 'utf8')
    allPreloads.push({ start: startByte, end: endByte })
  }
  const preloads: Array<{ start: number; end: number }> = []
  let acc = targetBuf.length
  for (const p of allPreloads) {
    preloads.push(p)
    acc += p.end - p.start
    if (acc >= tagBuf.length) break
  }
  if (preloads.length > 0 && acc >= tagBuf.length) {
    const parts: Buffer[] = []
    let cursor = 0
    let removed = 0
    for (const p of preloads) {
      parts.push(source.subarray(cursor, p.start))
      removed += p.end - p.start
      cursor = p.end
    }
    parts.push(source.subarray(cursor))
    const stripped = Buffer.concat(parts)
    const idx = stripped.indexOf(targetBuf)
    const budget = targetBuf.length + removed
    const padLen = budget - tagBuf.length
    if (idx !== -1 && padLen >= 0) {
      const padded = Buffer.concat([tagBuf, Buffer.alloc(padLen, 0x20)])
      const next = Buffer.concat([
        stripped.subarray(0, idx),
        padded,
        stripped.subarray(idx + targetBuf.length)
      ])
      if (next.length !== source.length) {
        throw new Error('index.html 바이트 길이가 달라져 패치를 중단했습니다.')
      }
      return next
    }
  }
  throw new Error(
    `스타일 경로가 index.html 치환 한도(${acc}바이트)를 넘었습니다(${tagBuf.length}바이트).`
  )
}

/**
 * Injects the defer overlay script tag by replacing only as many non-essential modulepreload hints
 * as needed (up to 6 for long/non-ASCII Windows usernames), padded with spaces to keep the exact
 * original UTF-8 byte length.
 */
export function injectOverlayScript(source: Buffer, scriptPath: string): Buffer {
  const scriptTagBuf = Buffer.from(buildScriptTag(scriptPath), 'utf8')
  if (source.includes(scriptTagBuf)) return source

  const html = source.toString('utf8')
  const preloadRe = /<link rel="modulepreload"[^>]*>/g
  const preloads: Array<{ start: number; end: number }> = []
  let match: RegExpExecArray | null
  while ((match = preloadRe.exec(html)) !== null && preloads.length < 6) {
    const startByte = Buffer.byteLength(html.slice(0, match.index), 'utf8')
    const endByte = startByte + Buffer.byteLength(match[0], 'utf8')
    preloads.push({ start: startByte, end: endByte })
  }
  if (preloads.length === 0) {
    throw new Error('index.html에서 오버레이 스크립트를 안전하게 삽입할 자리를 찾지 못했습니다.')
  }

  let acc = 0
  let count = 0
  for (const p of preloads) {
    acc += p.end - p.start
    count += 1
    if (acc >= scriptTagBuf.length) break
  }
  if (acc < scriptTagBuf.length) {
    throw new Error(
      `스크립트 경로가 index.html 치환 한도(${acc}바이트)를 넘었습니다(${scriptTagBuf.length}바이트).`
    )
  }

  const chosen = preloads.slice(0, count)
  const padLen = acc - scriptTagBuf.length
  const padded = Buffer.concat([scriptTagBuf, Buffer.alloc(padLen, 0x20)])

  const parts: Buffer[] = []
  let cursor = 0
  for (let i = 0; i < chosen.length; i++) {
    const p = chosen[i]!
    parts.push(source.subarray(cursor, p.start))
    if (i === 0) parts.push(padded)
    cursor = p.end
  }
  parts.push(source.subarray(cursor))
  const next = Buffer.concat(parts)
  if (next.length !== source.length) {
    throw new Error('index.html 스크립트 삽입 후 바이트 길이가 달라져 중단했습니다.')
  }
  return next
}

/**
 * Full v0.2 patch: injects both wg.css stylesheet and wg.js SVG connector overlay
 * while keeping index.html byte-for-byte identical in length.
 */
export function patchIndexContent(original: Buffer, cssPath: string, scriptPath?: string): Buffer {
  const withCss = patchCssOnlyContent(original, cssPath)
  const resolvedScript = scriptPath ?? join(dirname(resolve(cssPath)), 'wg.js')
  return injectOverlayScript(withCss, resolvedScript)
}

let lastVerStamp = 0

function nextVersionStamp(): number {
  const now = Date.now()
  lastVerStamp = now > lastVerStamp ? now : lastVerStamp + 1
  return lastVerStamp
}

export function writeGlowAssets(config: GlowConfig, env: PatchEnv = {}): { cssPath: string; scriptPath: string; verPath: string } {
  const cssPath = defaultCssPath(env)
  const scriptPath = defaultScriptPath(env)
  const verPath = join(dirname(cssPath), 'wg-ver.js')
  mkdirSync(dirname(cssPath), { recursive: true })
  mkdirSync(dirname(scriptPath), { recursive: true })
  writeFileSync(cssPath, buildGlowCss(config), 'utf8')
  writeFileSync(scriptPath, buildOverlayScript(), 'utf8')
  writeFileSync(verPath, `window.__wgVer = ${nextVersionStamp()};\n`, 'utf8')
  return { cssPath, scriptPath, verPath }
}

export function inspectGlowStatus(config: GlowConfig, env: PatchEnv = {}): GlowStatus {
  const cssPath = defaultCssPath(env)
  const scriptPath = defaultScriptPath(env)
  const cssExists = existsSync(cssPath)
  const scriptExists = existsSync(scriptPath)
  const indexPath = findOrcaIndexHtml(config.customOrcaDir, env)
  if (!indexPath) {
    return {
      installed: false,
      applied: false,
      scriptApplied: false,
      cssExists,
      scriptExists,
      backupExists: false,
      indexPath: null,
      cssPath,
      scriptPath,
      config,
      note: 'Orca 설치 폴더를 찾지 못했습니다. 아래 고급 설정에 Orca 설치 경로를 입력해 주세요.',
      noteCode: 'not_installed',
      needsReload: false
    }
  }
  const backupPath = `${indexPath}${BACKUP_SUFFIX}`
  const backupExists = existsSync(backupPath)
  const raw = readFileSync(indexPath)
  const cssTag = Buffer.from(buildStylesheetTag(cssPath), 'utf8')
  const scriptTag = Buffer.from(buildScriptTag(scriptPath), 'utf8')
  const cssApplied = raw.includes(cssTag)
  const scriptApplied = raw.includes(scriptTag)
  const applied = cssApplied && scriptApplied

  const noteCode: StatusNoteCode = applied
    ? 'applied'
    : cssApplied && !scriptApplied
      ? 'needs_upgrade'
      : backupExists
        ? 'cleared_by_update'
        : 'not_applied'

  const note = applied
    ? '적용되어 있습니다 (스타일 + 연결선 + 실시간 반영). 옵션 변경 시 약 1초 안에 바로 적용됩니다.'
    : cssApplied && !scriptApplied
      ? '이전 버전(스타일만 적용) 상태입니다. 「연결선 포함 재적용」을 누른 뒤 Orca를 재시작하면 연결선이 활성화됩니다.'
      : backupExists
        ? 'Orca가 업데이트되어 패치가 풀린 상태입니다. 다시 적용을 누르면 복구됩니다.'
        : '아직 적용되지 않았습니다. 적용 버튼을 누르면 원본을 백업한 뒤 연결합니다.'

  return {
    installed: true,
    applied: cssApplied,
    scriptApplied,
    cssExists,
    scriptExists,
    backupExists,
    indexPath,
    cssPath,
    scriptPath,
    config,
    note,
    noteCode,
    needsReload: false
  }
}

export function applyGlowPatch(config: GlowConfig, env: PatchEnv = {}): GlowStatus {
  const { cssPath, scriptPath } = writeGlowAssets(config, env)
  const indexPath = findOrcaIndexHtml(config.customOrcaDir, env)
  if (!indexPath) {
    throw new Error('Orca 설치 폴더(index.html)를 찾지 못했습니다.')
  }
  const current = readFileSync(indexPath)
  const cssTag = Buffer.from(buildStylesheetTag(cssPath), 'utf8')
  const scriptTag = Buffer.from(buildScriptTag(scriptPath), 'utf8')
  const backupPath = `${indexPath}${BACKUP_SUFFIX}`

  if (current.includes(cssTag) && current.includes(scriptTag)) {
    return {
      ...inspectGlowStatus(config, env),
      note: '스타일과 연결선 설정을 갱신했습니다. 약 1초 안에 실시간 반영됩니다(최초 1회 재시작 후).',
      noteCode: 'reapplied',
      needsReload: false
    }
  }

  // Upgrade seamlessly from v0.1 (CSS-only) using the clean original backup.
  if (current.includes(cssTag) && !current.includes(scriptTag)) {
    if (!existsSync(backupPath)) {
      throw new Error('이전 버전 백업(index.html.wg-original)이 없어 업그레이드할 수 없습니다.')
    }
    const backup = readFileSync(backupPath)
    const expectedV1 = patchCssOnlyContent(backup, cssPath)
    if (!expectedV1.equals(current)) {
      throw new Error('index.html이 예상과 달라 연결선 업그레이드를 중단했습니다.')
    }
    const upgraded = patchIndexContent(backup, cssPath, scriptPath)
    writeFileSync(indexPath, upgraded)
    return {
      ...inspectGlowStatus(config, env),
      note: '연결선 오버레이(A·B·C)까지 업그레이드 완료! Orca를 재시작하면 연결선이 활성화됩니다.',
      noteCode: 'upgraded',
      needsReload: true
    }
  }

  const patched = patchIndexContent(current, cssPath, scriptPath)
  writeFileSync(backupPath, current)
  writeFileSync(indexPath, patched)

  return {
    ...inspectGlowStatus(config, env),
    note: '적용 완료! 원본 index.html을 백업했습니다. Orca를 재시작하면 반짝임과 연결선이 켜집니다.',
    noteCode: 'applied_fresh',
    needsReload: true
  }
}

export function saveGlowStyleOnly(config: GlowConfig, env: PatchEnv = {}): GlowStatus {
  writeGlowAssets(config, env)
  const status = inspectGlowStatus(config, env)
  const noteCode: StatusNoteCode =
    status.applied && status.scriptApplied
      ? 'saved_live'
      : status.applied && !status.scriptApplied
        ? 'saved_needs_upgrade'
        : 'saved_not_applied'
  return {
    ...status,
    note: status.applied && status.scriptApplied
      ? '설정을 저장했습니다! 약 1초 안에 재시작 없이 실시간 반영됩니다.'
      : status.applied && !status.scriptApplied
        ? '설정을 저장했습니다. 연결선과 실시간 반영을 켜려면 「연결선 포함 재적용」을 한 번 눌러 주세요.'
        : '설정을 저장했습니다. 적용 버튼을 누르면 Orca에 연결됩니다.',
    noteCode,
    needsReload: false
  }
}

export function revertGlowPatch(config: GlowConfig, env: PatchEnv = {}): GlowStatus {
  const cssPath = defaultCssPath(env)
  const scriptPath = defaultScriptPath(env)
  const indexPath = findOrcaIndexHtml(config.customOrcaDir, env)
  if (!indexPath) {
    throw new Error('Orca 설치 폴더(index.html)를 찾지 못했습니다.')
  }
  const backupPath = `${indexPath}${BACKUP_SUFFIX}`
  const current = readFileSync(indexPath)
  const cssTag = Buffer.from(buildStylesheetTag(cssPath), 'utf8')
  const scriptTag = Buffer.from(buildScriptTag(scriptPath), 'utf8')

  if (!current.includes(cssTag) && !current.includes(scriptTag)) {
    if (existsSync(backupPath)) rmSync(backupPath, { force: true })
    return {
      ...inspectGlowStatus(config, env),
      note: '이미 원본 상태입니다. (불필요한 백업이 있었다면 정리했습니다.)',
      noteCode: 'already_original',
      needsReload: false
    }
  }

  if (!existsSync(backupPath)) {
    throw new Error('원본 백업(index.html.wg-original)이 없어 안전하게 되돌릴 수 없습니다.')
  }
  const backup = readFileSync(backupPath)
  const expectedV1 = patchCssOnlyContent(backup, cssPath)
  const expectedV2 = patchIndexContent(backup, cssPath, scriptPath)
  if (!expectedV2.equals(current) && !expectedV1.equals(current)) {
    throw new Error('적용 이후 index.html이 변경되어 덮어쓰기를 중단했습니다.')
  }
  writeFileSync(indexPath, backup)
  rmSync(backupPath, { force: true })

  return {
    ...inspectGlowStatus(config, env),
    note: '원본 index.html로 완전히 되돌렸습니다. Orca를 재시작하면 원래대로 돌아갑니다.',
    noteCode: 'reverted',
    needsReload: true
  }
}
