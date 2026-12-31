import { WORKING_INNER } from './css'

/**
 * Generates the lightweight renderer overlay script (~/.orca/wg.js) that draws
 * rock-steady curved SVG connector lines for:
 *  - Option A: Bot <-> exact running worker sub-row curve along the left sidebar edge
 *              (pins the originating bot so clicking the destination workspace keeps the curve alive)
 *  - Option C: Working row (or active card) <-> main workspace shell bridge
 *              (gradientUnits="userSpaceOnUse", centered & proportional anchor bar, memoized so
 *               SVG paths never jitter or restart animation when positions haven't changed)
 */
export function buildOverlayScript(): string {
  const workingSelector = JSON.stringify(WORKING_INNER)
  return `/* Workspace Glow SVG Connector Overlay (workspace-glow v0.2.5) */
(function () {
  if (window.__wgConnectorInit) return;
  window.__wgConnectorInit = true;

  var NS = 'http://www.w3.org/2000/svg';
  var WORKING_SEL = ${workingSelector};
  var CARD_SEL = '[data-worktree-card-surface], [data-bot-sidebar-chat]';
  var SCRIPT_SRC = (document.currentScript && document.currentScript.src) || '';

  var svg = null;
  var grad = null;
  var clipRect = null;
  var layer = null;
  var stop1 = null;
  var stop2 = null;
  var stop3 = null;
  var rafId = 0;
  var activeSessionBotKey = null;
  var lastBotWorkKey = null;
  var lastBotWorkAt = 0;
  var prevTargetCount = 0;
  var lastSignature = '';
  var lastVer = null;
  var checkingVer = false;
  var currentCssLink = null;
  var BOT_HANDOFF_WINDOW_MS = 12000;

  function ensureSvg() {
    if (svg && document.body.contains(svg)) return svg;
    svg = document.createElementNS(NS, 'svg');
    svg.id = 'wg-connector-svg';
    svg.setAttribute('aria-hidden', 'true');

    var defs = document.createElementNS(NS, 'defs');
    grad = document.createElementNS(NS, 'linearGradient');
    grad.id = 'wg-conn-grad';
    grad.setAttribute('gradientUnits', 'userSpaceOnUse');

    stop1 = document.createElementNS(NS, 'stop');
    stop1.setAttribute('offset', '0%');
    stop2 = document.createElementNS(NS, 'stop');
    stop2.setAttribute('offset', '50%');
    stop3 = document.createElementNS(NS, 'stop');
    stop3.setAttribute('offset', '100%');
    grad.appendChild(stop1);
    grad.appendChild(stop2);
    grad.appendChild(stop3);
    defs.appendChild(grad);

    var clip = document.createElementNS(NS, 'clipPath');
    clip.id = 'wg-sb-clip';
    clipRect = document.createElementNS(NS, 'rect');
    clip.appendChild(clipRect);
    defs.appendChild(clip);

    svg.appendChild(defs);

    layer = document.createElementNS(NS, 'g');
    layer.setAttribute('clip-path', 'url(#wg-sb-clip)');
    svg.appendChild(layer);
    document.body.appendChild(svg);
    return svg;
  }

  function readSettings() {
    var cs = getComputedStyle(document.documentElement);
    return {
      c1: (cs.getPropertyValue('--wg-c1') || '#8b5cf6').trim() || '#8b5cf6',
      c2: (cs.getPropertyValue('--wg-c2') || '#38bdf8').trim() || '#38bdf8',
      c3: (cs.getPropertyValue('--wg-c3') || '#2dd4bf').trim() || '#2dd4bf',
      tabGlow: (cs.getPropertyValue('--wg-tab-glow') || '0').trim() === '1',
      lineA: (cs.getPropertyValue('--wg-line-a') || '0').trim() === '1',
      lineC: (cs.getPropertyValue('--wg-line-c') || '0').trim() === '1',
      opacity: parseFloat((cs.getPropertyValue('--wg-line-opacity') || '0.88').trim()) || 0.88,
      width: parseFloat((cs.getPropertyValue('--wg-line-width') || '2').trim()) || 2
    };
  }

  function isVisibleRect(r, bounds) {
    if (!r || r.width < 8 || r.height < 8) return false;
    if (bounds) {
      var midY = r.top + r.height / 2;
      if (midY < bounds.top + 2 || midY > bounds.bottom - 2) return false;
    }
    return r.bottom > 0 && r.top < window.innerHeight;
  }

  function isWorkingCard(el) {
    return Boolean(el && el.querySelector(WORKING_SEL));
  }

  /**
   * Finds ALL unique, stable running sub-rows inside a multi-row workspace card
   * (never the rotating spinner element itself). Excludes the top header summary row
   * when actual lower sub-rows are visible, and deduplicates rows sharing the same Y.
   */
  function findRunningSubRowRects(card, sbRect, isBotCard) {
    var cardRect = card.getBoundingClientRect();
    if (isBotCard || cardRect.height <= 64) return [cardRect];

    var spinners = card.querySelectorAll(WORKING_SEL);
    var rows = [];
    var seenEls = new Set();
    for (var i = 0; i < spinners.length; i++) {
      var sp = spinners[i];
      var cur = sp.parentElement;
      while (cur && cur !== card) {
        var r = cur.getBoundingClientRect();
        if (r.height >= 18 && r.height <= 56 && r.width >= cardRect.width * 0.45 && isVisibleRect(r, sbRect)) {
          if (!seenEls.has(cur)) {
            seenEls.add(cur);
            var midY = r.top + r.height / 2;
            var dupY = rows.some(function (existing) {
              return Math.abs((existing.top + existing.height / 2) - midY) < 12;
            });
            if (!dupY) rows.push(r);
          }
          break;
        }
        cur = cur.parentElement;
      }
    }

    if (rows.length === 0) return [cardRect];
    var subRows = rows.filter(function (r) {
      return r.top - cardRect.top >= 48;
    });
    var chosen = subRows.length > 0 ? subRows : rows;
    return chosen.slice(0, 6);
  }

  function isActiveCard(el) {
    if (!el) return false;
    if (el.hasAttribute('data-worktree-card-active')) return true;
    if (el.getAttribute('aria-current') === 'page') return true;
    var row = el.closest('[role="option"], [data-bot-sidebar-chat]');
    return Boolean(row && (row.getAttribute('aria-current') === 'page' || row.hasAttribute('data-worktree-card-active')));
  }

  function getBotCardKey(el) {
    if (!el) return null;
    var chat = el.closest('[data-bot-sidebar-chat]');
    if (chat) return 'chat:' + chat.getAttribute('data-bot-sidebar-chat');
    var entry = el.closest('[data-bot-sidebar-entry]');
    if (entry) return 'entry:' + entry.getAttribute('data-bot-sidebar-entry');
    return null;
  }

  function findBotCardByKey(botList, key) {
    if (!botList || !key) return null;
    if (key.indexOf('chat:') === 0) {
      var chatId = key.slice(5);
      var chats = botList.querySelectorAll('[data-bot-sidebar-chat]');
      for (var i = 0; i < chats.length; i++) {
        if (chats[i].getAttribute('data-bot-sidebar-chat') === chatId) return chats[i];
      }
    } else if (key.indexOf('entry:') === 0) {
      var entryId = key.slice(6);
      var entries = botList.querySelectorAll('[data-bot-sidebar-entry]');
      for (var j = 0; j < entries.length; j++) {
        if (entries[j].getAttribute('data-bot-sidebar-entry') === entryId) {
          return entries[j].querySelector('[data-worktree-card-surface]') || entries[j];
        }
      }
    }
    return null;
  }

  function clearOverlay() {
    if (lastSignature !== '') {
      lastSignature = '';
      if (layer) layer.textContent = '';
    }
    var prev = document.querySelectorAll('.wg-source-pinned');
    for (var i = 0; i < prev.length; i++) prev[i].classList.remove('wg-source-pinned');
    var prevTabs = document.querySelectorAll('.wg-tab-working');
    for (var j = 0; j < prevTabs.length; j++) prevTabs[j].classList.remove('wg-tab-working');
  }

  function syncActiveBotTopTab(enabled, workingBotKey, activeBotKey) {
    var shouldGlow = Boolean(enabled && workingBotKey && activeBotKey && workingBotKey === activeBotKey);
    var activeTab = shouldGlow
      ? document.querySelector('[data-tab-id][data-active="true"]')
      : null;
    var prevTabs = document.querySelectorAll('.wg-tab-working');
    for (var i = 0; i < prevTabs.length; i++) {
      if (prevTabs[i] !== activeTab) prevTabs[i].classList.remove('wg-tab-working');
    }
    if (activeTab && !activeTab.classList.contains('wg-tab-working')) {
      activeTab.classList.add('wg-tab-working');
    }
  }

  function renderPlan(plan, cfg, gradBox, clipBox) {
    var sig = JSON.stringify({
      c1: cfg.c1, c2: cfg.c2, c3: cfg.c3, op: cfg.opacity, w: cfg.width,
      gb: gradBox, cb: clipBox, plan: plan
    });
    if (sig === lastSignature) return;
    lastSignature = sig;

    ensureSvg();
    grad.setAttribute('x1', String(gradBox.x1));
    grad.setAttribute('y1', String(gradBox.y1));
    grad.setAttribute('x2', String(gradBox.x2));
    grad.setAttribute('y2', String(gradBox.y2));
    if (clipRect && clipBox) {
      clipRect.setAttribute('x', String(clipBox.x));
      clipRect.setAttribute('y', String(clipBox.y));
      clipRect.setAttribute('width', String(clipBox.w));
      clipRect.setAttribute('height', String(clipBox.h));
    }
    stop1.setAttribute('stop-color', cfg.c1);
    stop2.setAttribute('stop-color', cfg.c2);
    stop3.setAttribute('stop-color', cfg.c3);
    layer.textContent = '';

    for (var i = 0; i < plan.length; i++) {
      var item = plan[i];
      if (item.kind === 'curve') {
        var halo = document.createElementNS(NS, 'path');
        halo.setAttribute('d', item.d);
        halo.setAttribute('class', 'wg-line-halo');
        halo.setAttribute('stroke', 'url(#wg-conn-grad)');
        halo.setAttribute('stroke-width', String(cfg.width * 3));
        layer.appendChild(halo);

        if (item.solid) {
          var base = document.createElementNS(NS, 'path');
          base.setAttribute('d', item.d);
          base.setAttribute('class', 'wg-line-solid');
          base.setAttribute('stroke', 'url(#wg-conn-grad)');
          base.setAttribute('stroke-width', String(cfg.width));
          base.setAttribute('opacity', String(Math.min(1, cfg.opacity * (item.dashed ? 0.55 : 0.95))));
          layer.appendChild(base);
        }

        if (item.dashed) {
          var core = document.createElementNS(NS, 'path');
          core.setAttribute('d', item.d);
          core.setAttribute('class', 'wg-line-core');
          core.setAttribute('stroke', 'url(#wg-conn-grad)');
          core.setAttribute('stroke-width', String(cfg.width + 0.3));
          core.setAttribute('opacity', String(cfg.opacity));
          layer.appendChild(core);
        }

        var pts = [item.p1, item.p2];
        for (var j = 0; j < pts.length; j++) {
          var dot = document.createElementNS(NS, 'circle');
          dot.setAttribute('cx', String(pts[j].x));
          dot.setAttribute('cy', String(pts[j].y));
          dot.setAttribute('r', String(Math.max(2.8, cfg.width * 1.45)));
          dot.setAttribute('fill', j === 0 ? cfg.c1 : cfg.c2);
          dot.setAttribute('opacity', String(cfg.opacity));
          dot.setAttribute('class', 'wg-line-dot');
          layer.appendChild(dot);
        }
      } else if (item.kind === 'bar') {
        var bHalo = document.createElementNS(NS, 'path');
        bHalo.setAttribute('d', item.d);
        bHalo.setAttribute('class', 'wg-line-halo');
        bHalo.setAttribute('stroke', 'url(#wg-conn-grad)');
        bHalo.setAttribute('stroke-width', String(cfg.width * 3.2));
        layer.appendChild(bHalo);

        var bar = document.createElementNS(NS, 'path');
        bar.setAttribute('d', item.d);
        bar.setAttribute('class', 'wg-line-solid');
        bar.setAttribute('stroke', 'url(#wg-conn-grad)');
        bar.setAttribute('stroke-width', String(cfg.width + 0.6));
        bar.setAttribute('opacity', String(cfg.opacity));
        layer.appendChild(bar);
      }
    }
  }

  function getSidebarEl() {
    return (
      document.querySelector('[data-sidebar-content-shell]') ||
      document.querySelector('[data-sidebar-content-viewport]') ||
      document.querySelector('[data-worktree-sidebar]')
    );
  }

  function hasFullscreenModal() {
    var dialogs = document.querySelectorAll('[role="dialog"][data-state="open"], [aria-modal="true"]');
    for (var i = 0; i < dialogs.length; i++) {
      var r = dialogs[i].getBoundingClientRect();
      if (r.width > window.innerWidth * 0.5 && r.height > window.innerHeight * 0.5) return true;
    }
    return false;
  }

  function redraw() {
    rafId = 0;
    if (!document.body) return;
    var cfg = readSettings();
    if ((!cfg.lineA && !cfg.lineC && !cfg.tabGlow) || hasFullscreenModal()) {
      clearOverlay();
      return;
    }

    var sidebar = getSidebarEl();
    if (!sidebar) {
      clearOverlay();
      return;
    }
    var sbRect = sidebar.getBoundingClientRect();
    if (sbRect.width < 40 || sbRect.height < 40 || sbRect.width > window.innerWidth * 0.7) {
      clearOverlay();
      return;
    }

    var botList =
      sidebar.querySelector('[data-bot-sidebar-list]') ||
      sidebar.querySelector('[data-sidebar-bots-split]') ||
      document.querySelector('[data-bot-sidebar-list]');
    var mainPane = document.querySelector('[data-workspace-shell-content]');

    /* Track only bots that are CURRENTLY working (with timestamp for brief dispatch handoff) */
    var now = Date.now();
    var currentlyWorkingBotKey = null;
    var currentlyActiveBotKey = null;
    if (botList) {
      var bCardsAll = botList.querySelectorAll(CARD_SEL);
      for (var bi = 0; bi < bCardsAll.length; bi++) {
        var bc = bCardsAll[bi];
        if (bc.closest('[data-bot-sidebar-line]')) continue;
        var bk = getBotCardKey(bc);
        if (!bk) continue;
        if (!currentlyWorkingBotKey && isWorkingCard(bc)) {
          currentlyWorkingBotKey = bk;
          lastBotWorkKey = bk;
          lastBotWorkAt = now;
        }
        if (!currentlyActiveBotKey && isActiveCard(bc)) {
          currentlyActiveBotKey = bk;
        }
      }
    }

    /* Sync active bot chat top tab glow when the open bot chat is actively replying */
    syncActiveBotTopTab(cfg.tabGlow, currentlyWorkingBotKey, currentlyActiveBotKey);

    if (!cfg.lineA && !cfg.lineC) {
      if (lastSignature !== '') {
        lastSignature = '';
        if (layer) layer.textContent = '';
      }
      var prevOnly = document.querySelectorAll('.wg-source-pinned');
      for (var oi = 0; oi < prevOnly.length; oi++) prevOnly[oi].classList.remove('wg-source-pinned');
      return;
    }

    var workingItems = [];
    var seen = new Set();
    var allCards = sidebar.querySelectorAll(CARD_SEL);
    for (var i = 0; i < allCards.length; i++) {
      var card = allCards[i];
      if (seen.has(card)) continue;
      if (isWorkingCard(card)) {
        var isBot = Boolean(botList && botList.contains(card) && !card.closest('[data-bot-sidebar-line]'));
        var cardRect = card.getBoundingClientRect();
        var subRowRects = findRunningSubRowRects(card, sbRect, isBot);
        if (isVisibleRect(cardRect, sbRect)) {
          seen.add(card);
          workingItems.push({ el: card, cardRect: cardRect, rowRects: subRowRects, isBot: isBot });
        }
      }
    }

    var plan = [];
    var pinnedBot = null;

    /* Option A: Crisp 90-degree orthogonal bracket ONLY when a bot is actually linked to the working workspace(s).
     * Never highlights a bot when the user chats directly inside a workspace with no bot involvement. */
    if (cfg.lineA && botList) {
      var botCards = Array.prototype.slice.call(botList.querySelectorAll(CARD_SEL)).filter(function (el) {
        return !el.closest('[data-bot-sidebar-line]');
      });

      var workspaceTargets = workingItems.filter(function (item) {
        var inBotList = botList.contains(item.el);
        return !inBotList || Boolean(item.el.closest('[data-bot-sidebar-line]'));
      });

      if (workspaceTargets.length === 0) {
        /* All workspace jobs finished: clear session pin so later direct workspace chats stay independent */
        activeSessionBotKey = null;
      } else {
        if (currentlyWorkingBotKey) {
          activeSessionBotKey = currentlyWorkingBotKey;
        } else if (!activeSessionBotKey && prevTargetCount === 0) {
          /* Workspace just started while viewing a bot chat or right after a bot finished dispatching */
          if (currentlyActiveBotKey) {
            activeSessionBotKey = currentlyActiveBotKey;
          } else if (lastBotWorkKey && now - lastBotWorkAt <= BOT_HANDOFF_WINDOW_MS) {
            activeSessionBotKey = lastBotWorkKey;
          }
        }
      }
      prevTargetCount = workspaceTargets.length;

      var srcBot = null;
      if (workspaceTargets.length > 0) {
        if (currentlyWorkingBotKey) {
          var wb = findBotCardByKey(botList, currentlyWorkingBotKey);
          if (wb && isVisibleRect(wb.getBoundingClientRect(), sbRect)) srcBot = wb;
        }
        if (!srcBot && activeSessionBotKey) {
          var pinned = findBotCardByKey(botList, activeSessionBotKey);
          if (pinned && isVisibleRect(pinned.getBoundingClientRect(), sbRect)) srcBot = pinned;
        }
        if (!srcBot) {
          /* Only match an attached bot entry if its own child worker line is currently working */
          srcBot = botCards.find(function (el) {
            var entry = el.closest('[data-bot-sidebar-entry]');
            if (!entry) return false;
            var workingLine = entry.querySelector('[data-bot-sidebar-line] ' + WORKING_SEL);
            return Boolean(workingLine) && isVisibleRect(el.getBoundingClientRect(), sbRect);
          }) || null;
        }
      }

      var targets = workspaceTargets.filter(function (item) {
        return Boolean(srcBot) && item.el !== srcBot;
      });

      if (srcBot && targets.length > 0) {
        pinnedBot = srcBot;
        var bRect = srcBot.getBoundingClientRect();
        for (var j = 0; j < targets.length; j++) {
          var tRect = targets[j].cardRect;
          var x1 = Math.round(Math.max(sbRect.left + 8, bRect.left));
          var y1 = Math.round(bRect.top + bRect.height / 2);
          var x2 = Math.round(Math.max(sbRect.left + 8, tRect.left));
          var y2 = Math.round(tRect.top + tRect.height / 2);
          var railX = Math.round(Math.max(sbRect.left + 4, Math.min(x1, x2) - 10));
          var dA = 'M ' + x1 + ' ' + y1 + ' L ' + railX + ' ' + y1 + ' L ' + railX + ' ' + y2 + ' L ' + x2 + ' ' + y2;
          plan.push({ kind: 'curve', d: dA, p1: { x: x1, y: y1 }, p2: { x: x2, y: y2 }, solid: true, dashed: true });
        }
      }
    } else {
      activeSessionBotKey = null;
      prevTargetCount = 0;
    }

    var prevPinned = document.querySelectorAll('.wg-source-pinned');
    for (var pi = 0; pi < prevPinned.length; pi++) {
      if (prevPinned[pi] !== pinnedBot) prevPinned[pi].classList.remove('wg-source-pinned');
    }
    if (pinnedBot && !pinnedBot.classList.contains('wg-source-pinned')) {
      pinnedBot.classList.add('wg-source-pinned');
    }

    /* Option C: Sleek, centered neon bridge from every running sub-row (or active card) -> main pane left edge */
    if (cfg.lineC && mainPane) {
      var mRect = mainPane.getBoundingClientRect();
      if (mRect.width > 80 && mRect.left >= sbRect.left + 60) {
        var bridgeItems = workingItems.slice(0, 6);
        var isIdleActiveBridge = false;
        if (bridgeItems.length === 0) {
          var activeList = sidebar.querySelectorAll(CARD_SEL);
          for (var ai = 0; ai < activeList.length; ai++) {
            var ac = activeList[ai];
            if (isActiveCard(ac)) {
              var aRect = ac.getBoundingClientRect();
              if (isVisibleRect(aRect, sbRect)) {
                bridgeItems.push({ el: ac, cardRect: aRect, rowRects: [aRect], isBot: true });
                isIdleActiveBridge = true;
                break;
              }
            }
          }
        }
        var drawnC = 0;
        for (var k = 0; k < bridgeItems.length && drawnC < 8; k++) {
          var outerRect = bridgeItems[k].cardRect;
          var rList = bridgeItems[k].rowRects || [outerRect];
          for (var ri = 0; ri < rList.length && drawnC < 8; ri++) {
            var rowRect = rList[ri];
            var bx1 = Math.round(Math.min(outerRect.right - 1, sbRect.right - 2));
            var by1 = Math.round(rowRect.top + rowRect.height / 2);
            var bx2 = Math.round(Math.max(bx1 + 12, mRect.left + 1));
            var by2 = Math.round(Math.max(mRect.top + 16, Math.min(mRect.bottom - 16, by1)));
            var dC = 'M ' + bx1 + ' ' + by1 + ' L ' + bx2 + ' ' + by2;
            plan.push({ kind: 'curve', d: dC, p1: { x: bx1, y: by1 }, p2: { x: bx2, y: by2 }, solid: true, dashed: !isIdleActiveBridge });
            var halfH = Math.max(8, Math.min(14, Math.round(rowRect.height * 0.36)));
            plan.push({ kind: 'bar', d: 'M ' + bx2 + ' ' + (by2 - halfH) + ' L ' + bx2 + ' ' + (by2 + halfH) });
            drawnC += 1;
          }
        }
      }
    }

    if (plan.length === 0) {
      if (lastSignature !== '') {
        lastSignature = '';
        if (layer) layer.textContent = '';
      }
      return;
    }

    var clipX = Math.max(0, Math.round(sbRect.left - 10));
    var clipRight = Math.round(
      Math.max(
        sbRect.right + 56,
        mainPane ? mainPane.getBoundingClientRect().left + 16 : sbRect.right + 56
      )
    );
    renderPlan(
      plan,
      cfg,
      {
        x1: Math.round(sbRect.left),
        y1: Math.round(sbRect.top),
        x2: Math.round(sbRect.right + 40),
        y2: Math.round(sbRect.bottom)
      },
      {
        x: clipX,
        y: Math.round(sbRect.top),
        w: Math.max(40, clipRight - clipX),
        h: Math.max(40, Math.round(sbRect.height))
      }
    );
  }

  function schedule() {
    if (!rafId) rafId = requestAnimationFrame(redraw);
  }

  function resolveBaseUrl() {
    if (SCRIPT_SRC) return SCRIPT_SRC.replace(/\\/[^/?#]+(?:[?#].*)?$/, '');
    var link = document.querySelector('link[rel="stylesheet"][href*="wg.css"]');
    if (link && link.href) return link.href.replace(/\\/[^/?#]+(?:[?#].*)?$/, '');
    return '';
  }

  function swapCss(baseUrl, ver) {
    if (!document.head || !baseUrl) return;
    if (!currentCssLink || !document.head.contains(currentCssLink)) {
      currentCssLink = document.querySelector('link[rel="stylesheet"][href*="wg.css"]');
    }
    var prev = currentCssLink;
    var next = document.createElement('link');
    next.rel = 'stylesheet';
    next.href = baseUrl + '/wg.css?v=' + encodeURIComponent(String(ver));
    next.onload = function () {
      if (prev && prev !== next && prev.parentNode) prev.parentNode.removeChild(prev);
      currentCssLink = next;
      lastSignature = '';
      schedule();
    };
    next.onerror = function () {
      if (next.parentNode) next.parentNode.removeChild(next);
    };
    document.head.appendChild(next);
  }

  function isRightPanelOpen() {
    var host = document.querySelector('[data-right-sidebar-open]');
    if (host && host.getAttribute('data-right-sidebar-open') === 'false') return false;
    var panel = document.querySelector('[data-plugin-panel-surface], [data-right-sidebar-panel]');
    if (!panel) return Boolean(host && host.getAttribute('data-right-sidebar-open') === 'true');
    var r = panel.getBoundingClientRect();
    return r.width > 40 && r.height > 40;
  }

  function startLiveStyleSync() {
    var baseUrl = resolveBaseUrl();
    if (!baseUrl) return;
    currentCssLink = document.querySelector('link[rel="stylesheet"][href*="wg.css"]');

    function checkVer(force) {
      if (checkingVer || document.visibilityState !== 'visible' || !document.head) return;
      if (!force && !isRightPanelOpen()) return;
      checkingVer = true;
      var s = document.createElement('script');
      s.async = true;
      s.src = baseUrl + '/wg-ver.js?t=' + Date.now();
      s.onload = function () {
        if (s.parentNode) s.parentNode.removeChild(s);
        checkingVer = false;
        var v = window.__wgVer;
        if (lastVer === null) {
          lastVer = v || 0;
        } else if (v && v !== lastVer) {
          lastVer = v;
          swapCss(baseUrl, v);
        }
      };
      s.onerror = function () {
        if (s.parentNode) s.parentNode.removeChild(s);
        checkingVer = false;
      };
      document.head.appendChild(s);
    }

    checkVer(true);
    /* Only poll while the right sidebar panel is open; completely silent in DevTools otherwise */
    setInterval(function () { checkVer(false); }, 1500);
    window.addEventListener('focus', function () { checkVer(true); }, { passive: true });
    document.addEventListener('visibilitychange', function () { checkVer(true); }, { passive: true });
  }

  function boot() {
    /* Never watch 'style' mutations (spinner rotations / CSS transitions fire every frame) */
    var obs = new MutationObserver(schedule);
    obs.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['class', 'data-worktree-card-active', 'data-active', 'data-agent-activity-status', 'aria-current', 'data-state']
    });
    window.addEventListener('resize', schedule, { passive: true });
    window.addEventListener('scroll', schedule, { capture: true, passive: true });
    startLiveStyleSync();
    schedule();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
})();
`
}
