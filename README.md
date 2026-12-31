# Workspace Glow

Windows-first (and macOS-compatible) Orca plugin that highlights actively running workspaces and bot chats in the left sidebar with an animated gradient glow, 90-degree bot-to-workspace connector lines, tree lineage rails, and live main-pane bridges — with **zero external dependencies** (no Go compiler required) and **restart-free live style switching**.

> **Disclaimer:** This is an independent, unofficial community plugin, not affiliated with Orca. Installing the plugin alone does not modify any Orca files; changes happen only when you explicitly click **Apply** in the sidebar panel.

---

## Features

- **Animated Working Workspace Glow:** Automatically lights up any workspace or bot card in the left sidebar while an agent is actively running, and turns off smoothly when work finishes.
- **Working Top Tab Glow:** Highlights actively working workspace tabs (including background tabs) and replying bot chat tabs in the top tab bar with the matching gradient glow.
- **3 Color Presets & 3 Intensity Levels:** Switch between **Aurora** (violet · sky · teal), **Gold · Orange**, and **Emerald** with **Soft / Normal / Vivid** intensity.
- **Modular Connector Lines (A · B · C):**
  - **A — Orthogonal Bot ↔ Workspace Line:** Crisp 90-degree bracket along the left sidebar gutter linking the originating bot to active workspace(s), pinned even when you click into the destination workspace.
  - **B — Lineage Tree Flow Line (Pure CSS):** Animated gradient flow along parent-to-child worktree/worker tree rails.
  - **C — Multi-Row Main-Pane Bridge:** Neon bridge and proportional anchor bar from every active running sub-row (or selected card) to the main content pane edge.
- **Restart-Free Live Updates:** After the one-time restart following **Apply**, changing colors, intensity, or toggles updates live in ~1 second without restarting Orca.
- **Safe Patch & Clean Revert:** Leaves `App-*.css` untouched. Backs up `index.html` to `index.html.wg-original` before injecting standalone user-folder stylesheet/script tags (`~/.orca/wg.css`, `~/.orca/wg.js`) while preserving the exact UTF-8 byte length of `index.html`.

---

## Installation & Usage

1. Install from Orca's plugin catalog or via CLI:
   ```bash
   orca plugin install mondols98/orca-workspace-glow
   ```
2. Approve the plugin's `trusted-worker` and `storage:own` permissions when prompted.
3. Open the **Workspace Glow** panel in the right sidebar and click **적용 (Apply)**.
4. **Restart Orca once** (fully quit from the system tray and reopen).
5. From then on, change presets, intensity, or A/B/C line toggles in the panel — changes apply live in ~1 second with no restart required.

## Safety, Updates & Uninstall

- **Before updating Orca or uninstalling this plugin:** Open the **Workspace Glow** panel and click **원복 (Revert)**, then restart Orca. Uninstalling the plugin does not automatically revert `index.html`.
- **If Orca updates while applied:** Orca overwrites `index.html` with a clean copy, so the glow simply turns off safely. Open the panel and click **적용 (Apply)** again to re-enable it.
- Internal DOM selectors and `index.html` layout depend on Orca's renderer structure and may require plugin updates for future Orca versions.

---

## 한국어 안내

윈도우(및 macOS) Orca 왼쪽 사이드바에서 **작업 중인 워크스페이스와 봇 칸에 그라데이션 반짝임과 연결선(A·B·C)**을 표시해 주는 독립 커뮤니티 플러그인입니다. (`Go` 등 별도 도구 설치 불필요)

- **최초 1회 적용 / 원복:** 오른쪽 **Workspace Glow** 패널에서 **`적용 (Apply)`** 클릭 후 **Orca를 완전히 종료(트레이 포함)하고 1회 재시작**하세요.
- **상단 동작 중인 탭 반짝임:** 워크스페이스 상단 탭(백그라운드 실행 탭 포함)과 응답 중인 봇 채팅방 상단 탭에도 같은 그라데이션 반짝임을 개별 스위치로 켜고 끌 수 있습니다.
- **옵션 실시간 반영:** 최초 1회 재시작 이후에는 색상 프리셋(오로라 / 골드·오렌지 / 에메랄드), 강도(은은하게 / 보통 / 선명하게), 연결선 스위치(A·B·C)를 바꿀 때 **재시작 없이 약 1초 안에 바로 반영**됩니다.
- **업데이트 · 제거 전 주의:** Orca를 업데이트하거나 플러그인을 제거하기 전에 패널에서 **`원복 (Revert)`**을 누르고 재시작하는 것을 권장합니다.

## License

[MIT](./LICENSE)
