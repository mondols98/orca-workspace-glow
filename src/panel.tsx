import {
  atom,
  Badge,
  Button,
  Card,
  Code,
  Collapsible,
  env,
  Field,
  Grid,
  Heading,
  Input,
  plugin,
  read,
  Row,
  Separator,
  set,
  Stack,
  Switch,
  Text,
  type PanelContext
} from 'orca'
import {
  DEFAULT_CONFIG,
  type GlowConfig,
  type GlowStatus,
  type IntensityId,
  type PresetId,
  type StatusNoteCode
} from './protocol'

type Lang = 'ko' | 'en'

const statusAtom = atom<GlowStatus | null>(null)
const configAtom = atom<GlowConfig>('glow-config', { ...DEFAULT_CONFIG })
const langAtom = atom<Lang | null>('glow-lang', null, { persist: 'plugin' })
const busyAtom = atom(false)
const errorAtom = atom<string | null>(null)

function detectDefaultLang(): Lang {
  const locale = (env?.locale || '').toLowerCase()
  return locale.startsWith('ko') ? 'ko' : 'en'
}

interface Copy {
  switchLangLabel: string
  checkingNote: string
  errorPrefix: string
  badges: {
    checking: string
    pathNeeded: string
    applied: string
    upgradeNeeded: string
    notApplied: string
  }
  buttons: {
    apply: string
    reapply: string
    reapplyUpgrade: string
    revert: string
    refresh: string
  }
  styleCard: {
    title: string
    desc: string
    presetLabel: string
    intensityLabel: string
    workingGlow: string
    tabGlow: string
    activeHighlight: string
  }
  presets: ReadonlyArray<{ value: PresetId; label: string; desc: string }>
  intensities: ReadonlyArray<{ value: IntensityId; label: string }>
  linesCard: {
    title: string
    desc: string
    lineA: string
    lineB: string
    lineC: string
  }
  info: {
    title: string
    desc: string
    backup: string
    updateTip: string
    detectedIndex: string
    customDirLabel: string
    customDirDesc: string
    customDirPlaceholder: string
    customDirInputLabel: string
  }
  notes: Record<StatusNoteCode, string>
}

const COPY: Record<Lang, Copy> = {
  ko: {
    switchLangLabel: 'EN',
    checkingNote: 'Orca 설치 상태를 확인하는 중입니다...',
    errorPrefix: '오류',
    badges: {
      checking: '확인 중',
      pathNeeded: '경로 필요',
      applied: '적용됨',
      upgradeNeeded: '업그레이드 필요',
      notApplied: '미적용'
    },
    buttons: {
      apply: '적용 (Apply)',
      reapply: '스타일 재적용',
      reapplyUpgrade: '연결선 포함 재적용',
      revert: '원복 (Revert)',
      refresh: '상태 확인'
    },
    styleCard: {
      title: '반짝임 스타일',
      desc: '적용된 상태에서는 옵션 변경이 실시간 반영됩니다.',
      presetLabel: '색상 프리셋',
      intensityLabel: '반짝임 강도',
      workingGlow: '일하는 워크스페이스 그라데이션 반짝임',
      tabGlow: '상단 동작 중인 탭 그라데이션 반짝임',
      activeHighlight: '현재 선택된 워크스페이스 은은한 강조'
    },
    presets: [
      { value: 'aurora', label: '오로라', desc: '보라 · 파랑 · 청록' },
      { value: 'gold', label: '골드·오렌지', desc: '앰버 · 골드 · 코랄' },
      { value: 'emerald', label: '에메랄드', desc: '민트 · 시안 · 그린' }
    ],
    intensities: [
      { value: 'soft', label: '은은하게' },
      { value: 'normal', label: '보통' },
      { value: 'vivid', label: '선명하게' }
    ],
    linesCard: {
      title: '연결선 옵션 (A · B · C)',
      desc: '원하는 연결선만 따로 켜고 끌 수 있습니다.',
      lineA: 'A · 봇 ↔ 워커 직각 연결선',
      lineB: 'B · 부모 ↔ 자식 트리 L자 흐름선',
      lineC: 'C · 사이드바 ↔ 메인창 브리지선'
    },
    info: {
      title: '안내 및 고급 경로 설정',
      desc: '원본 백업 · 업데이트 시 주의사항',
      backup:
        '적용 시 Orca의 index.html 원본을 index.html.wg-original로 백업한 뒤 별도 스타일(wg.css)과 연결선 스크립트(wg.js)만 연결합니다. App-*.css 원본은 건드리지 않습니다.',
      updateTip: 'Orca 업데이트나 플러그인 제거 전에는 원복(Revert)을 눌러 두는 것을 권장합니다.',
      detectedIndex: '감지된 Orca index.html',
      customDirLabel: 'Orca 설치 폴더 (비워 두면 자동 탐지)',
      customDirDesc: '기본 설치 경로가 다를 때만 입력하세요.',
      customDirPlaceholder: '자동 탐지 (%LOCALAPPDATA%\\Programs\\Orca)',
      customDirInputLabel: 'Orca 설치 폴더'
    },
    notes: {
      not_installed: 'Orca 설치 폴더를 찾지 못했습니다. 아래 고급 설정에 Orca 설치 경로를 입력해 주세요.',
      applied: '적용되어 있습니다 (스타일 + 연결선 + 실시간 반영). 옵션 변경 시 바로 반영됩니다.',
      needs_upgrade:
        '이전 버전(스타일만 적용) 상태입니다. 「연결선 포함 재적용」을 누른 뒤 Orca를 재시작하면 연결선이 활성화됩니다.',
      cleared_by_update: 'Orca가 업데이트되어 패치가 풀린 상태입니다. 다시 적용을 누르면 복구됩니다.',
      not_applied: '아직 적용되지 않았습니다. 적용 버튼을 누르면 원본을 백업한 뒤 연결합니다.',
      reapplied: '스타일과 연결선 설정을 갱신했습니다. 최초 1회 재시작 이후에는 실시간 반영됩니다.',
      upgraded: '연결선 오버레이(A·B·C)까지 업그레이드 완료! Orca를 재시작하면 연결선이 활성화됩니다.',
      applied_fresh: '적용 완료! 원본 index.html을 백업했습니다. Orca를 재시작하면 반짝임과 연결선이 켜집니다.',
      saved_live: '설정을 저장했습니다! 재시작 없이 곧바로 반영됩니다.',
      saved_needs_upgrade:
        '설정을 저장했습니다. 연결선과 실시간 반영을 켜려면 「연결선 포함 재적용」을 한 번 눌러 주세요.',
      saved_not_applied: '설정을 저장했습니다. 적용 버튼을 누르면 Orca에 연결됩니다.',
      already_original: '이미 원본 상태입니다. (불필요한 백업이 있었다면 정리했습니다.)',
      reverted: '원본 index.html로 완전히 되돌렸습니다. Orca를 재시작하면 원래대로 돌아갑니다.'
    }
  },
  en: {
    switchLangLabel: '한국어',
    checkingNote: 'Checking Orca installation...',
    errorPrefix: 'Error',
    badges: {
      checking: 'Checking',
      pathNeeded: 'Path needed',
      applied: 'Applied',
      upgradeNeeded: 'Upgrade needed',
      notApplied: 'Not applied'
    },
    buttons: {
      apply: 'Apply',
      reapply: 'Re-apply',
      reapplyUpgrade: 'Re-apply + Lines',
      revert: 'Revert',
      refresh: 'Refresh'
    },
    styleCard: {
      title: 'Glow Style',
      desc: 'Live-updates without restart once applied.',
      presetLabel: 'Color Preset',
      intensityLabel: 'Glow Intensity',
      workingGlow: 'Animated gradient glow on working cards',
      tabGlow: 'Animated gradient glow on working top tabs',
      activeHighlight: 'Subtle highlight on the selected workspace'
    },
    presets: [
      { value: 'aurora', label: 'Aurora', desc: 'Violet · Sky · Teal' },
      { value: 'gold', label: 'Gold', desc: 'Amber · Gold · Coral' },
      { value: 'emerald', label: 'Emerald', desc: 'Mint · Cyan · Green' }
    ],
    intensities: [
      { value: 'soft', label: 'Soft' },
      { value: 'normal', label: 'Normal' },
      { value: 'vivid', label: 'Vivid' }
    ],
    linesCard: {
      title: 'Connector Lines (A · B · C)',
      desc: 'Toggle each live connector independently.',
      lineA: 'A · Bot ↔ Workspace 90° bracket',
      lineB: 'B · Parent ↔ Child tree flow line',
      lineC: 'C · Sidebar ↔ Main-pane bridge'
    },
    info: {
      title: 'Info & Custom Path',
      desc: 'Backup & update notes',
      backup:
        'Backs up index.html to index.html.wg-original and links standalone wg.css and wg.js files. App-*.css is never modified.',
      updateTip: 'Click Revert and restart before updating Orca or uninstalling this plugin.',
      detectedIndex: 'Detected Orca index.html',
      customDirLabel: 'Orca install folder (leave blank to auto-detect)',
      customDirDesc: 'Only set this if Orca is installed in a custom location.',
      customDirPlaceholder: 'Auto-detect (%LOCALAPPDATA%\\Programs\\Orca)',
      customDirInputLabel: 'Orca install folder'
    },
    notes: {
      not_installed: 'Could not find the Orca install folder. Enter the path under Info & Custom Path below.',
      applied: 'Applied (glow + connector lines + live sync). Style changes update live.',
      needs_upgrade: 'Upgrading from CSS-only mode. Click Re-apply + Lines and restart Orca once.',
      cleared_by_update: 'Orca updated and reset index.html. Click Apply to re-enable.',
      not_applied: 'Not applied yet. Click Apply to back up index.html and enable.',
      reapplied: 'Updated glow & connector assets. Changes apply live after the initial restart.',
      upgraded: 'Upgraded with connector lines (A·B·C)! Restart Orca once to activate.',
      applied_fresh: 'Applied! Backed up original index.html. Restart Orca once to activate.',
      saved_live: 'Settings saved! Updating live without restart.',
      saved_needs_upgrade: 'Settings saved. Click Re-apply + Lines once to enable connectors and live sync.',
      saved_not_applied: 'Settings saved. Click Apply to connect to Orca.',
      already_original: 'Already clean (removed any stale backup).',
      reverted: 'Restored original index.html. Restart Orca to return to default.'
    }
  }
}

function applySnapshot(next: GlowStatus): void {
  set(statusAtom, next)
  set(configAtom, { ...next.config })
  set(errorAtom, null)
}

async function runAction(fn: () => Promise<GlowStatus>): Promise<void> {
  if (read(busyAtom)) return
  set(busyAtom, true)
  set(errorAtom, null)
  try {
    applySnapshot(await fn())
  } catch (err) {
    set(errorAtom, err instanceof Error ? err.message : String(err))
  } finally {
    set(busyAtom, false)
  }
}

async function refreshStatus(): Promise<void> {
  const cfg = read(configAtom)
  await runAction(() =>
    plugin.request('glow.status', cfg.customOrcaDir ? { customOrcaDir: cfg.customOrcaDir } : undefined)
  )
}

async function handleApply(): Promise<void> {
  await runAction(() => plugin.request('glow.apply', read(configAtom)))
}

async function handleRevert(): Promise<void> {
  const cfg = read(configAtom)
  await runAction(() =>
    plugin.request('glow.revert', cfg.customOrcaDir ? { customOrcaDir: cfg.customOrcaDir } : undefined)
  )
}

async function updateConfig(patch: Partial<GlowConfig>, saveImmediately = true): Promise<void> {
  const next: GlowConfig = { ...read(configAtom), ...patch }
  set(configAtom, next)
  if (!saveImmediately) return
  await runAction(() => plugin.request('glow.saveStyle', next))
}

export function setup(ctx: PanelContext): void {
  ctx.subscriptions.push(plugin.on('glow.changed', (next) => applySnapshot(next)))
  void refreshStatus()
}

export default function Panel() {
  const status = read(statusAtom)
  const cfg = read(configAtom)
  const lang: Lang = read(langAtom) ?? detectDefaultLang()
  const t = COPY[lang]
  const busy = read(busyAtom)
  const error = read(errorAtom)

  const fullyApplied = Boolean(status?.applied && status?.scriptApplied)
  const needsUpgrade = Boolean(status?.applied && !status?.scriptApplied)

  const badgeTone = !status
    ? 'neutral'
    : !status.installed
      ? 'warning'
      : fullyApplied
        ? 'success'
        : needsUpgrade
          ? 'accent'
          : 'neutral'

  const badgeText = !status
    ? t.badges.checking
    : !status.installed
      ? t.badges.pathNeeded
      : fullyApplied
        ? t.badges.applied
        : needsUpgrade
          ? t.badges.upgradeNeeded
          : t.badges.notApplied

  const activePreset = t.presets.find((p) => p.value === cfg.preset) ?? t.presets[0]

  const applyLabel = fullyApplied
    ? t.buttons.reapply
    : needsUpgrade
      ? t.buttons.reapplyUpgrade
      : t.buttons.apply

  const statusNote = !status
    ? t.checkingNote
    : status.noteCode && t.notes[status.noteCode]
      ? t.notes[status.noteCode]
      : status.note

  return (
    <Stack gap="md">
      <Row justify="between" align="center">
        <Heading level={2}>Workspace Glow</Heading>
        <Row gap="xs" align="center">
          <Button
            size="xs"
            variant="ghost"
            icon="globe"
            onPress={() => set(langAtom, lang === 'ko' ? 'en' : 'ko')}
          >
            {t.switchLangLabel}
          </Button>
          <Badge tone={badgeTone}>{badgeText}</Badge>
        </Row>
      </Row>

      <Text size="sm" muted>
        {statusNote}
      </Text>

      {error ? (
        <Text size="sm" tone="danger">
          {t.errorPrefix}: {error}
        </Text>
      ) : null}

      <Row gap="xs" wrap>
        <Button
          variant="solid"
          tone="accent"
          icon="zap"
          disabled={busy || (status !== null && !status.installed)}
          onPress={handleApply}
        >
          {applyLabel}
        </Button>
        <Button
          variant="outline"
          tone="danger"
          icon="refresh"
          disabled={busy || !status?.applied}
          onPress={handleRevert}
        >
          {t.buttons.revert}
        </Button>
        <Button variant="ghost" size="sm" icon="search" disabled={busy} onPress={refreshStatus}>
          {t.buttons.refresh}
        </Button>
      </Row>

      <Card title={t.styleCard.title} description={t.styleCard.desc}>
        <Stack gap="md">
          <Stack gap="xs">
            <Row justify="between" align="center">
              <Text size="xs" weight="semibold">
                {t.styleCard.presetLabel}
              </Text>
              <Text size="xs" muted>
                {activePreset.desc}
              </Text>
            </Row>
            <Grid columns={3} gap="xs">
              {t.presets.map((opt) => (
                <Button
                  key={opt.value}
                  size="sm"
                  variant={cfg.preset === opt.value ? 'solid' : 'outline'}
                  tone={cfg.preset === opt.value ? 'accent' : 'neutral'}
                  disabled={busy}
                  onPress={() => void updateConfig({ preset: opt.value })}
                >
                  {opt.label}
                </Button>
              ))}
            </Grid>
          </Stack>

          <Stack gap="xs">
            <Text size="xs" weight="semibold">
              {t.styleCard.intensityLabel}
            </Text>
            <Grid columns={3} gap="xs">
              {t.intensities.map((opt) => (
                <Button
                  key={opt.value}
                  size="sm"
                  variant={cfg.intensity === opt.value ? 'solid' : 'outline'}
                  tone={cfg.intensity === opt.value ? 'accent' : 'neutral'}
                  disabled={busy}
                  onPress={() => void updateConfig({ intensity: opt.value })}
                >
                  {opt.label}
                </Button>
              ))}
            </Grid>
          </Stack>

          <Separator />

          <Switch
            label={t.styleCard.workingGlow}
            checked={cfg.workingGlow}
            disabled={busy}
            onChange={(checked) => void updateConfig({ workingGlow: checked })}
          />

          <Switch
            label={t.styleCard.tabGlow}
            checked={cfg.tabGlow}
            disabled={busy}
            onChange={(checked) => void updateConfig({ tabGlow: checked })}
          />

          <Switch
            label={t.styleCard.activeHighlight}
            checked={cfg.activeHighlight}
            disabled={busy}
            onChange={(checked) => void updateConfig({ activeHighlight: checked })}
          />
        </Stack>
      </Card>

      <Card title={t.linesCard.title} description={t.linesCard.desc}>
        <Stack gap="sm">
          <Switch
            label={t.linesCard.lineA}
            checked={cfg.lineBotWorker}
            disabled={busy}
            onChange={(checked) => void updateConfig({ lineBotWorker: checked })}
          />

          <Switch
            label={t.linesCard.lineB}
            checked={cfg.lineTree}
            disabled={busy}
            onChange={(checked) => void updateConfig({ lineTree: checked })}
          />

          <Switch
            label={t.linesCard.lineC}
            checked={cfg.lineMainBridge}
            disabled={busy}
            onChange={(checked) => void updateConfig({ lineMainBridge: checked })}
          />
        </Stack>
      </Card>

      <Collapsible title={t.info.title} description={t.info.desc}>
        <Stack gap="sm">
          <Text size="xs" muted>
            {t.info.backup}
          </Text>
          <Text size="xs" muted>
            {t.info.updateTip}
          </Text>
          {status?.indexPath ? (
            <Stack gap="xs">
              <Text size="xs" weight="medium">
                {t.info.detectedIndex}
              </Text>
              <Code block>{status.indexPath}</Code>
            </Stack>
          ) : null}
          <Field label={t.info.customDirLabel} description={t.info.customDirDesc}>
            <Input
              label={t.info.customDirInputLabel}
              labelHidden
              placeholder={t.info.customDirPlaceholder}
              value={cfg.customOrcaDir ?? ''}
              disabled={busy}
              onChange={(value) =>
                void updateConfig({ customOrcaDir: value.trim() || undefined }, false)
              }
              onSubmit={() => void refreshStatus()}
            />
          </Field>
        </Stack>
      </Collapsible>
    </Stack>
  )
}
