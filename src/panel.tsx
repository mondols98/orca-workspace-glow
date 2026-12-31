import {
  atom,
  Badge,
  Button,
  Card,
  Code,
  Collapsible,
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
  type PresetId
} from './protocol'

const statusAtom = atom<GlowStatus | null>(null)
const configAtom = atom<GlowConfig>('glow-config', { ...DEFAULT_CONFIG })
const busyAtom = atom(false)
const errorAtom = atom<string | null>(null)

const PRESET_OPTIONS: ReadonlyArray<{ value: PresetId; label: string; desc: string }> = [
  { value: 'aurora', label: '오로라', desc: 'Aurora · 보라·파랑·청록' },
  { value: 'gold', label: '골드·오렌지', desc: 'Gold · 앰버·골드·코랄' },
  { value: 'emerald', label: '에메랄드', desc: 'Emerald · 민트·시안·그린' }
]

const INTENSITY_OPTIONS: ReadonlyArray<{ value: IntensityId; label: string }> = [
  { value: 'soft', label: '은은하게' },
  { value: 'normal', label: '보통' },
  { value: 'vivid', label: '선명하게' }
]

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
    ? '확인 중'
    : !status.installed
      ? '경로 필요'
      : fullyApplied
        ? '적용됨'
        : needsUpgrade
          ? '업그레이드 필요'
          : '미적용'

  const activePreset = PRESET_OPTIONS.find((p) => p.value === cfg.preset) ?? PRESET_OPTIONS[0]

  const applyLabel = fullyApplied
    ? '스타일 재적용 (Re-apply)'
    : needsUpgrade
      ? '연결선 포함 재적용 (Re-apply)'
      : '적용 (Apply)'

  return (
    <Stack gap="md">
      <Row justify="between" align="center">
        <Heading level={2}>Workspace Glow</Heading>
        <Badge tone={badgeTone}>{badgeText}</Badge>
      </Row>

      <Text size="sm" muted>
        {status?.note ?? 'Orca 설치 상태를 확인하는 중입니다...'}
      </Text>

      {error ? (
        <Text size="sm" tone="danger">
          오류: {error}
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
          원복 (Revert)
        </Button>
        <Button variant="ghost" size="sm" icon="search" disabled={busy} onPress={refreshStatus}>
          상태 확인 (Status)
        </Button>
      </Row>

      <Card
        title="반짝임 스타일 · Glow Style"
        description="적용 후에는 옵션 변경이 실시간 반영됩니다. · Live-updates without restart once applied."
      >
        <Stack gap="md">
          <Stack gap="xs">
            <Row justify="between" align="center">
              <Text size="xs" weight="semibold">
                색상 프리셋 · Color Preset
              </Text>
              <Text size="xs" muted>
                {activePreset.desc}
              </Text>
            </Row>
            <Grid columns={3} gap="xs">
              {PRESET_OPTIONS.map((opt) => (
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
            <Text size="xs" muted>
              Aurora · Gold &amp; Orange · Emerald
            </Text>
          </Stack>

          <Stack gap="xs">
            <Text size="xs" weight="semibold">
              반짝임 강도 · Glow Intensity
            </Text>
            <Grid columns={3} gap="xs">
              {INTENSITY_OPTIONS.map((opt) => (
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
            <Text size="xs" muted>
              Soft · Normal · Vivid
            </Text>
          </Stack>

          <Separator />

          <Stack gap="none">
            <Switch
              label="일하는 워크스페이스 그라데이션 반짝임"
              checked={cfg.workingGlow}
              disabled={busy}
              onChange={(checked) => void updateConfig({ workingGlow: checked })}
            />
            <Text size="xs" muted>
              Animated gradient glow on active working cards.
            </Text>
          </Stack>

          <Stack gap="none">
            <Switch
              label="현재 선택된 워크스페이스 은은한 강조"
              checked={cfg.activeHighlight}
              disabled={busy}
              onChange={(checked) => void updateConfig({ activeHighlight: checked })}
            />
            <Text size="xs" muted>
              Subtle highlight border on the selected workspace.
            </Text>
          </Stack>
        </Stack>
      </Card>

      <Card
        title="연결선 옵션 (A · B · C) · Connector Lines"
        description="원하는 연결선만 따로 켜고 끌 수 있습니다. · Toggle each live connector independently."
      >
        <Stack gap="sm">
          <Stack gap="none">
            <Switch
              label="A · 봇 ↔ 워커 직각 연결선"
              checked={cfg.lineBotWorker}
              disabled={busy}
              onChange={(checked) => void updateConfig({ lineBotWorker: checked })}
            />
            <Text size="xs" muted>
              90-degree bracket linking a bot to its running workspace.
            </Text>
          </Stack>

          <Stack gap="none">
            <Switch
              label="B · 부모 ↔ 자식 트리 L자 흐름선"
              checked={cfg.lineTree}
              disabled={busy}
              onChange={(checked) => void updateConfig({ lineTree: checked })}
            />
            <Text size="xs" muted>
              Animated gradient flow along parent-child tree rails.
            </Text>
          </Stack>

          <Stack gap="none">
            <Switch
              label="C · 사이드바 ↔ 메인창 브리지선"
              checked={cfg.lineMainBridge}
              disabled={busy}
              onChange={(checked) => void updateConfig({ lineMainBridge: checked })}
            />
            <Text size="xs" muted>
              Live neon bridge from active rows to the main pane edge.
            </Text>
          </Stack>
        </Stack>
      </Card>

      <Collapsible
        title="안내 및 고급 경로 설정 · Info & Custom Path"
        description="원본 백업 · 업데이트 주의 · Backup & update notes"
      >
        <Stack gap="sm">
          <Text size="xs" muted>
            적용 시 Orca의 index.html 원본을 index.html.wg-original로 백업한 뒤 별도 스타일(wg.css)과 연결선 스크립트(wg.js)만 연결합니다. App-*.css 원본은 건드리지 않습니다.
          </Text>
          <Text size="xs" muted>
            Backs up index.html to index.html.wg-original and leaves App-*.css untouched. Click Revert before updating Orca or uninstalling.
          </Text>
          <Text size="xs" muted>
            Orca 업데이트나 플러그인 제거 전에는 원복(Revert)을 눌러 두는 것을 권장합니다.
          </Text>
          {status?.indexPath ? (
            <Stack gap="xs">
              <Text size="xs" weight="medium">
                감지된 Orca index.html · Detected index.html
              </Text>
              <Code block>{status.indexPath}</Code>
            </Stack>
          ) : null}
          <Field
            label="Orca 설치 폴더 · Custom Orca Install Folder"
            description="기본 설치 경로가 다를 때만 입력하세요. · Leave blank for auto-detect."
          >
            <Input
              label="Orca 설치 폴더"
              labelHidden
              placeholder="자동 탐지 (%LOCALAPPDATA%\\Programs\\Orca)"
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
