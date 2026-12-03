import type { WorkbenchTerm } from '@/lib/workbench/data';

type StationTuple = [order: number, short: string, title: string, question: string];
type ConfusionTuple = [id: string, nameZh: string, difference: string, selectable: 0 | 1];
type RelationTuple = [id: string, code: 'p' | 'c' | 'm' | 'a'];
type TermTuple = [
  id: string,
  nameZh: string,
  nameEn: string,
  abbreviations: string[],
  aliases: string[],
  summary: string,
  intuition: string,
  isHot: 0 | 1,
  chain: number,
  solves: string,
  notSolves: string,
  confusions: ConfusionTuple[],
  minAction: string,
  related: RelationTuple[],
];

interface RawWorkbenchPayload {
  v: number;
  h: number;
  n: number;
  s: StationTuple[];
  t: TermTuple[];
}

interface WorkbenchPayload {
  version: number;
  hotCount: number;
  totalCount: number;
  terms: WorkbenchTerm[];
}

const CODE_TO_RELATION = {
  p: 'prerequisite',
  c: 'component',
  m: 'comparison',
  a: 'application',
} as const;

const RELATION_LABEL: Record<string, string> = {
  prerequisite: '前置基础',
  component: '组成部件',
  comparison: '易混对照',
  application: '工程应用',
};

const EMPTY_RECOVERY_SUGGESTIONS = [
  { query: 'MCP', label: 'MCP' },
  { query: 'AI Agent', label: 'AI Agent' },
  { query: 'RAG', label: 'RAG' },
  { query: 'Vibe Coding', label: 'Vibe Coding' },
];

let cachedPayload: WorkbenchPayload | null = null;
let inflightLoad: Promise<WorkbenchPayload> | null = null;
let supportsDisplayTransition: boolean | undefined;

function escapeHtml(value: string): string {
  return value
    .replace(/&/gu, '&amp;')
    .replace(/</gu, '&lt;')
    .replace(/>/gu, '&gt;')
    .replace(/"/gu, '&quot;')
    .replace(/'/gu, '&#39;');
}

function normalizeQuery(value: string): string {
  return value.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLocaleLowerCase('zh-CN');
}

function isPlainLeftClick(event: MouseEvent): boolean {
  return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}

async function loadWorkbenchPayload(): Promise<WorkbenchPayload> {
  if (cachedPayload) return cachedPayload;
  if (!inflightLoad) {
    inflightLoad = fetch('/data/workbench-terms.json')
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json() as Promise<RawWorkbenchPayload>;
      })
      .then((raw) => {
        const stationByOrder = new Map(raw.s.map((station) => [station[0], station]));
        const fallbackStation: StationTuple = raw.s[0] ?? [1, '地基', '地基 · 模型是什么', ''];
        const nameById = new Map(raw.t.map((row) => [row[0], row[1]]));
        const payload: WorkbenchPayload = {
          version: raw.v,
          hotCount: raw.h,
          totalCount: raw.n,
          terms: raw.t.map((row) => {
            const [
              id,
              nameZh,
              nameEn,
              abbreviations,
              aliases,
              summary,
              intuition,
              isHot,
              chain,
              solves,
              notSolves,
              confusions,
              minAction,
              related,
            ] = row;
            const station = stationByOrder.get(chain) ?? fallbackStation;
            return {
              id,
              url: `/terms/${id}/`,
              nameZh,
              nameEn,
              abbreviations,
              aliases,
              summary,
              intuition,
              tier: isHot === 1 ? 'hot' : 'fallback',
              chain,
              isStationCore: false,
              stationShort: station[1],
              stationTitle: station[2],
              stationQuestion: station[3],
              solves,
              notSolves,
              confusions: confusions.map(([cId, cName, diff, sel]) => ({
                id: cId,
                nameZh: cName,
                difference: diff,
                selectable: sel === 1,
              })),
              minAction,
              related: related.map(([rId, code]) => ({
                id: rId,
                nameZh: nameById.get(rId) ?? rId,
                type: CODE_TO_RELATION[code],
                direction: code === 'm' ? 'symmetric' : 'outgoing',
              })),
            };
          }),
        };
        cachedPayload = payload;
        return payload;
      })
      .catch((error) => {
        inflightLoad = null;
        throw error;
      });
  }
  return inflightLoad;
}

function canTransitionDisplay(): boolean {
  if (supportsDisplayTransition !== undefined) return supportsDisplayTransition;
  if (!window.CSS?.supports?.('transition-behavior', 'allow-discrete') || !document.body) {
    return false;
  }
  const probe = document.createElement('div');
  probe.style.cssText = 'transition: display 1s allow-discrete !important; display: block;';
  document.body.appendChild(probe);
  void getComputedStyle(probe).display;
  probe.style.display = 'none';
  supportsDisplayTransition = getComputedStyle(probe).display === 'block';
  probe.remove();
  return supportsDisplayTransition;
}

function supportsTopLayerExit(): boolean {
  return Boolean(window.CSS?.supports?.('overlay', 'auto') && canTransitionDisplay());
}

function showToast(message: string): void {
  const toast = document.querySelector<HTMLElement>('[data-wb-toast]');
  if (!toast) return;
  toast.textContent = message;
  toast.hidden = false;
  const previousTimer = Number(toast.dataset.timerId ?? '0');
  if (previousTimer) window.clearTimeout(previousTimer);
  const timerId = window.setTimeout(() => {
    toast.hidden = true;
  }, 3000);
  toast.dataset.timerId = String(timerId);
}

export function renderInsightHtml(term: WorkbenchTerm, titleId?: string): string {
  const abbrSuffix =
    term.abbreviations.length > 0 ? ` · ${escapeHtml(term.abbreviations.join(' / '))}` : '';
  const tierClass = term.tier === 'hot' ? 'is-hot' : 'is-fallback';
  const tierText = term.tier === 'hot' ? '核心热词' : '全库兜底';

  const intuitionHtml = term.intuition
    ? `<p class="insight-intuition">${escapeHtml(term.intuition)}</p>`
    : '';

  const relatedHtml =
    term.related.length > 0
      ? `<div class="insight-related-row" aria-label="上下游关联词">${term.related
          .map(
            (rel) =>
              `<a class="insight-related-chip" href="/terms/${escapeHtml(rel.id)}/" data-wb-jump="${escapeHtml(rel.id)}"><span class="chip-role">${escapeHtml(RELATION_LABEL[rel.type] ?? '关联')}</span><span>${escapeHtml(rel.nameZh)}</span></a>`,
          )
          .join('')}</div>`
      : '';

  const confusionsHtml =
    term.confusions.length > 0
      ? `<section class="insight-block">
          <p class="insight-step">03 · 别和这些词搞混</p>
          <div class="insight-confusions">
            ${term.confusions
              .map((item) => {
                const targetHtml = item.selectable
                  ? `<a class="confusion-link" href="/terms/${escapeHtml(item.id)}/" data-wb-jump="${escapeHtml(item.id)}">${escapeHtml(item.nameZh)} →</a>`
                  : `<span class="confusion-name">${escapeHtml(item.nameZh)}</span>`;
                return `<div class="confusion-item">
                  <div class="confusion-head">
                    <span class="confusion-vs">vs</span>
                    ${targetHtml}
                  </div>
                  <p class="confusion-diff">${escapeHtml(item.difference)}</p>
                </div>`;
              })
              .join('')}
          </div>
        </section>`
      : '';

  return `<div class="insight-card" data-insight-term="${escapeHtml(term.id)}">
    <header class="insight-header">
      <div class="insight-badges">
        <a class="insight-station-pill" href="/map/#station-${term.chain}">第 ${term.chain} 站 · ${escapeHtml(term.stationShort)}</a>
        <span class="insight-tier-pill ${tierClass}">${tierText}</span>
        <span class="insight-reading-time">约 3 分钟</span>
      </div>
      <h2${titleId ? ` id="${escapeHtml(titleId)}"` : ''} class="insight-title">${escapeHtml(term.nameZh)}</h2>
      <p class="insight-en">${escapeHtml(term.nameEn)}${abbrSuffix}</p>
    </header>

    <section class="insight-block">
      <p class="insight-step">01 · 一句话先听懂</p>
      <p class="insight-summary">${escapeHtml(term.summary)}</p>
      ${intuitionHtml}
    </section>

    <section class="insight-block">
      <p class="insight-step">02 · 在 8 步链路里的位置</p>
      <p class="insight-chain-context"><strong>第 ${term.chain} 站 · ${escapeHtml(term.stationTitle)}</strong>：${escapeHtml(term.stationQuestion)}</p>
      ${relatedHtml}
    </section>

    ${confusionsHtml}

    <section class="insight-block">
      <p class="insight-step">04 · 产品决策与上手边界</p>
      <dl class="insight-boundary-list">
        ${term.solves ? `<div class="boundary-row is-solves"><dt>✓ 解决什么</dt><dd>${escapeHtml(term.solves)}</dd></div>` : ''}
        ${term.notSolves ? `<div class="boundary-row is-not-solves"><dt>✕ 不解决什么</dt><dd>${escapeHtml(term.notSolves)}</dd></div>` : ''}
        ${term.minAction ? `<div class="boundary-row is-action"><dt>⚡ 最小验证</dt><dd>${escapeHtml(term.minAction)}</dd></div>` : ''}
      </dl>
    </section>
  </div>`;
}

function renderCardHtml(term: WorkbenchTerm): string {
  const tierClass = term.tier === 'hot' ? 'is-hot' : 'is-fallback';
  const tierLabel = term.tier === 'hot' ? '核心热词' : '全库兜底';
  const enLine =
    term.abbreviations.length > 0
      ? `${term.nameEn} · ${term.abbreviations.join(' / ')}`
      : term.nameEn;
  const firstConfusion = term.confusions[0];
  const vsText = firstConfusion ? `vs ${firstConfusion.nameZh}` : `第 ${term.chain} 站`;

  return `<a class="kb-card" href="${escapeHtml(term.url)}" data-term-card="${escapeHtml(term.id)}" data-tier="${term.tier}" data-chain="${term.chain}">
    <div class="kb-card-top">
      <span class="kb-card-station">0${term.chain} · ${escapeHtml(term.stationShort)}</span>
      <span class="kb-card-badge ${tierClass}">${tierLabel}</span>
    </div>
    <div class="kb-card-heading">
      <h2 class="kb-card-name">${escapeHtml(term.nameZh)}</h2>
      <span class="kb-card-en">${escapeHtml(enLine)}</span>
    </div>
    <p class="kb-card-summary">${escapeHtml(term.summary)}</p>
    <div class="kb-card-foot">
      <span class="kb-card-vs">${escapeHtml(vsText)}</span>
      <span class="kb-card-cta">秒看 →</span>
    </div>
  </a>`;
}

function scoreTermMatch(term: WorkbenchTerm, query: string): number {
  const zh = normalizeQuery(term.nameZh);
  const en = normalizeQuery(term.nameEn);
  const abbrs = term.abbreviations.map(normalizeQuery);
  const aliases = term.aliases.map(normalizeQuery);
  const summary = normalizeQuery(term.summary);
  const boundaries = normalizeQuery(`${term.solves} ${term.notSolves}`);

  let score = 0;
  if (zh === query || en === query || abbrs.includes(query) || aliases.includes(query)) {
    score = 100;
  } else if (
    zh.startsWith(query) ||
    en.startsWith(query) ||
    abbrs.some((a) => a.startsWith(query)) ||
    aliases.some((a) => a.startsWith(query))
  ) {
    score = 80;
  } else if (
    zh.includes(query) ||
    en.includes(query) ||
    abbrs.some((a) => a.includes(query)) ||
    aliases.some((a) => a.includes(query))
  ) {
    score = 60;
  } else if (summary.includes(query) || boundaries.includes(query)) {
    score = 20;
  }

  if (score === 0) return 0;
  return score + (term.tier === 'hot' ? 15 : 0);
}

async function copyShareLink(termId: string, button: HTMLButtonElement): Promise<void> {
  const shareUrl = `${window.location.origin}${window.location.pathname}?term=${encodeURIComponent(termId)}`;
  try {
    await navigator.clipboard.writeText(shareUrl);
    const original = button.textContent ?? '复制链接';
    button.textContent = '已复制 ✓';
    showToast('词条链接已复制到剪贴板');
    window.setTimeout(() => {
      button.textContent = original;
    }, 1500);
  } catch {
    showToast(`链接：${shareUrl}`);
  }
}

interface DrawerController {
  open(term: WorkbenchTerm, options?: { pushHistory?: boolean }): void;
  close(options?: { fromPopstate?: boolean }): Promise<void>;
  isOpen(): boolean;
  currentTermId(): string | null;
}

function setupDrawer(onJump: (termId: string) => void): DrawerController | null {
  const dialog = document.querySelector<HTMLDialogElement>('#wb-term-drawer');
  if (!dialog) return null;

  const metaEl = dialog.querySelector<HTMLElement>('[data-drawer-meta]');
  const bodyEl = dialog.querySelector<HTMLElement>('[data-drawer-body]');
  const standaloneLink = dialog.querySelector<HTMLAnchorElement>('[data-drawer-standalone]');
  const copyBtn = dialog.querySelector<HTMLButtonElement>('[data-drawer-copy]');
  const closeBtn = dialog.querySelector<HTMLButtonElement>('[data-drawer-close]');

  let activeTermId: string | null = null;
  let pushedBySession = false;
  let closingFromPopstate = false;

  const syncUrl = (termId: string | null, mode: 'push' | 'replace'): void => {
    const url = new URL(window.location.href);
    if (termId) {
      url.searchParams.set('term', termId);
    } else {
      url.searchParams.delete('term');
    }
    const nextHref = `${url.pathname}${url.search}${url.hash}`;
    if (mode === 'push') {
      window.history.pushState({ wbDrawer: Boolean(termId), termId }, '', nextHref);
    } else {
      window.history.replaceState({ wbDrawer: Boolean(termId), termId }, '', nextHref);
    }
  };

  const closeAnimated = async (): Promise<void> => {
    if (!dialog.open) return;
    if (!supportsTopLayerExit()) {
      dialog.setAttribute('data-closing', '');
      const animations = dialog.getAnimations({ subtree: true });
      if (animations.length > 0) {
        await Promise.race([
          Promise.allSettled(animations.map((animation) => animation.finished)),
          new Promise((resolve) => window.setTimeout(resolve, 400)),
        ]);
      }
      if (!dialog.hasAttribute('data-closing')) return;
      dialog.removeAttribute('data-closing');
    }
    if (dialog.open) dialog.close();
  };

  // Safari fallback for closedby="any" (pointerdown + pointerup outside bounding rect)
  if (!('closedBy' in HTMLDialogElement.prototype)) {
    const isOutside = (event: PointerEvent): boolean => {
      const rect = dialog.getBoundingClientRect();
      return (
        event.clientX < rect.left ||
        event.clientX > rect.right ||
        event.clientY < rect.top ||
        event.clientY > rect.bottom
      );
    };
    let pressedOutside = false;
    dialog.addEventListener('pointerdown', (event) => {
      pressedOutside = isOutside(event);
    });
    dialog.addEventListener('pointerup', (event) => {
      if (pressedOutside && isOutside(event)) {
        void closeAnimated();
      }
    });
  }

  dialog.addEventListener('cancel', (event) => {
    if (!supportsTopLayerExit()) {
      event.preventDefault();
      void closeAnimated();
    }
  });

  dialog.addEventListener('close', () => {
    const savedScrollY = window.scrollY;
    dialog.removeAttribute('data-closing');
    dialog.returnValue = '';
    activeTermId = null;

    const restoreScrollIfJumped = (): void => {
      window.requestAnimationFrame(() => {
        if (Math.abs(window.scrollY - savedScrollY) > 1) {
          window.scrollTo({ top: savedScrollY, behavior: 'instant' });
        }
      });
    };

    if (closingFromPopstate) {
      closingFromPopstate = false;
      pushedBySession = false;
      restoreScrollIfJumped();
      return;
    }

    const currentParam = new URL(window.location.href).searchParams.get('term');
    if (pushedBySession && currentParam) {
      pushedBySession = false;
      window.history.back();
    } else if (currentParam) {
      syncUrl(null, 'replace');
    }
    restoreScrollIfJumped();
  });

  closeBtn?.addEventListener('click', () => {
    void closeAnimated();
  });

  copyBtn?.addEventListener('click', () => {
    if (activeTermId) void copyShareLink(activeTermId, copyBtn);
  });

  bodyEl?.addEventListener('click', (event) => {
    const target =
      event.target instanceof Element
        ? event.target.closest<HTMLAnchorElement>('[data-wb-jump]')
        : null;
    if (!target || !isPlainLeftClick(event)) return;
    const jumpId = target.dataset.wbJump;
    if (!jumpId) return;
    event.preventDefault();
    onJump(jumpId);
  });

  return {
    open(term, options = {}) {
      const wasOpen = dialog.open;
      activeTermId = term.id;
      if (metaEl) metaEl.textContent = `第 ${term.chain} 站 · ${term.stationShort} / 3 分钟体系卡`;
      if (standaloneLink) standaloneLink.href = term.url;
      if (bodyEl) {
        bodyEl.innerHTML = renderInsightHtml(term, 'wb-drawer-title');
        bodyEl.scrollTop = 0;
      }

      if (!wasOpen) {
        dialog.removeAttribute('data-closing');
        dialog.showModal();
        if (options.pushHistory !== false) {
          pushedBySession = true;
          syncUrl(term.id, 'push');
        } else {
          pushedBySession = false;
        }
      } else {
        // 抽屉内连续切词统一使用 replaceState，避免按返回键要连按多次
        syncUrl(term.id, 'replace');
      }
    },
    async close(options = {}) {
      if (!dialog.open) return;
      closingFromPopstate = Boolean(options.fromPopstate);
      await closeAnimated();
    },
    isOpen: () => dialog.open,
    currentTermId: () => activeTermId,
  };
}

export function initKnowledgeWorkbench(): void {
  const root = document.querySelector<HTMLElement>('[data-kb-workbench]');
  if (!root) return;

  const searchInput = root.querySelector<HTMLInputElement>('#wb-search-input');
  const clearBtn = root.querySelector<HTMLButtonElement>('[data-kb-clear]');
  const scopeButtons = [...root.querySelectorAll<HTMLButtonElement>('[data-kb-scope]')];
  const stationButtons = [...root.querySelectorAll<HTMLButtonElement>('[data-kb-station]')];
  const grid = root.querySelector<HTMLElement>('[data-kb-grid]');
  const statusBanner = root.querySelector<HTMLElement>('[data-kb-banner]');
  const statusText = root.querySelector<HTMLElement>('[data-kb-banner-text]');
  const statusReset = root.querySelector<HTMLButtonElement>('[data-kb-banner-reset]');
  const emptyPanel = root.querySelector<HTMLElement>('[data-kb-empty]');
  const emptyTitle = root.querySelector<HTMLElement>('[data-kb-empty-title]');
  const emptySuggestions = root.querySelector<HTMLElement>('[data-kb-empty-suggestions]');

  let activeScope: 'hot' | 'all' = 'hot';
  let activeStation = 'all';
  let searchQuery = '';
  let debounceTimer = 0;

  const openTermById = async (termId: string, pushHistory = true): Promise<void> => {
    try {
      const payload = await loadWorkbenchPayload();
      const term = payload.terms.find((item) => item.id === termId);
      if (!term) {
        const url = new URL(window.location.href);
        url.searchParams.delete('term');
        window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
        showToast('未找到对应词条，已为你回到知识库');
        return;
      }
      drawer?.open(term, { pushHistory });
    } catch {
      window.location.href = `/terms/${termId}/`;
    }
  };

  const drawer = setupDrawer((jumpId) => {
    void openTermById(jumpId, false);
  });

  const syncFilterButtons = (): void => {
    const isSearching = normalizeQuery(searchQuery).length > 0;
    for (const btn of scopeButtons) {
      btn.setAttribute('aria-pressed', String(!isSearching && btn.dataset.kbScope === activeScope));
    }
    for (const btn of stationButtons) {
      btn.setAttribute(
        'aria-pressed',
        String(!isSearching && btn.dataset.kbStation === activeStation),
      );
    }
    if (clearBtn) clearBtn.hidden = searchQuery.length === 0;
  };

  const renderGrid = async (): Promise<void> => {
    if (!grid) return;
    syncFilterButtons();

    const normalized = normalizeQuery(searchQuery);
    const isSearching = normalized.length > 0;

    // 默认未搜索、热词模式、全部环节时，直接展示 SSR 初始卡片或已缓存热词，零不必要重绘
    if (!isSearching && activeScope === 'hot' && activeStation === 'all' && !cachedPayload) {
      if (statusBanner) statusBanner.hidden = true;
      if (emptyPanel) emptyPanel.hidden = true;
      grid.hidden = false;
      return;
    }

    const payload = await loadWorkbenchPayload();
    let results: WorkbenchTerm[] = [];

    if (isSearching) {
      results = payload.terms
        .map((term) => ({ term, score: scoreTermMatch(term, normalized) }))
        .filter((item) => item.score > 0)
        .sort(
          (left, right) =>
            right.score - left.score || left.term.nameZh.localeCompare(right.term.nameZh, 'zh-CN'),
        )
        .map((item) => item.term);

      const hasFallbackHit = results.some((term) => term.tier === 'fallback');
      const crossedStation =
        activeStation !== 'all' && results.some((term) => String(term.chain) !== activeStation);

      if (statusBanner && statusText) {
        if (results.length > 0 && (hasFallbackHit || crossedStation)) {
          statusText.textContent = `已自动穿透筛选，在全库 ${payload.totalCount} 个词条中为你召回 ${results.length} 条结果`;
          statusBanner.hidden = false;
        } else if (results.length > 0) {
          statusText.textContent = `找到 ${results.length} 个相关热词`;
          statusBanner.hidden = false;
        } else {
          statusBanner.hidden = true;
        }
      }
    } else {
      if (statusBanner) statusBanner.hidden = true;
      results = payload.terms.filter((term) => {
        if (activeScope === 'hot' && term.tier !== 'hot') return false;
        if (activeStation !== 'all' && String(term.chain) !== activeStation) return false;
        return true;
      });
    }

    if (results.length === 0) {
      grid.innerHTML = '';
      grid.hidden = true;
      if (emptyPanel && emptyTitle && emptySuggestions) {
        emptyTitle.textContent = `没有找到与「${searchQuery.trim()}」匹配的词条`;
        emptySuggestions.innerHTML = EMPTY_RECOVERY_SUGGESTIONS.map(
          (item) =>
            `<button type="button" class="kb-empty-chip" data-empty-query="${escapeHtml(item.query)}">${escapeHtml(item.label)}</button>`,
        ).join('');
        emptyPanel.hidden = false;
      }
      return;
    }

    if (emptyPanel) emptyPanel.hidden = true;
    grid.hidden = false;
    grid.innerHTML = results.map(renderCardHtml).join('');
  };

  grid?.addEventListener('click', (event) => {
    const card =
      event.target instanceof Element
        ? event.target.closest<HTMLAnchorElement>('[data-term-card]')
        : null;
    if (!card || !isPlainLeftClick(event)) return;
    const termId = card.dataset.termCard;
    if (!termId) return;
    event.preventDefault();
    void openTermById(termId, true);
  });

  for (const btn of scopeButtons) {
    btn.addEventListener('click', () => {
      activeScope = btn.dataset.kbScope === 'all' ? 'all' : 'hot';
      if (searchInput && searchQuery) {
        searchQuery = '';
        searchInput.value = '';
      }
      void renderGrid();
    });
  }

  for (const btn of stationButtons) {
    btn.addEventListener('click', () => {
      activeStation = btn.dataset.kbStation ?? 'all';
      if (searchInput && searchQuery) {
        searchQuery = '';
        searchInput.value = '';
      }
      void renderGrid();
    });
  }

  searchInput?.addEventListener('input', () => {
    searchQuery = searchInput.value;
    syncFilterButtons();
    window.clearTimeout(debounceTimer);
    debounceTimer = window.setTimeout(() => {
      void renderGrid();
    }, 120);
  });

  const clearSearch = (): void => {
    searchQuery = '';
    if (searchInput) {
      searchInput.value = '';
      searchInput.focus({ preventScroll: true });
    }
    void renderGrid();
  };

  clearBtn?.addEventListener('click', clearSearch);
  statusReset?.addEventListener('click', clearSearch);

  emptySuggestions?.addEventListener('click', (event) => {
    const chip =
      event.target instanceof Element
        ? event.target.closest<HTMLButtonElement>('[data-empty-query]')
        : null;
    if (!chip) return;
    const q = chip.dataset.emptyQuery ?? '';
    searchQuery = q;
    if (searchInput) searchInput.value = q;
    void renderGrid();
  });

  window.addEventListener('popstate', () => {
    const termId = new URL(window.location.href).searchParams.get('term');
    if (termId) {
      void openTermById(termId, false);
    } else if (drawer?.isOpen()) {
      void drawer.close({ fromPopstate: true });
    }
  });

  // 初始化 URL 参数直达：?term= / ?q= / ?station= / ?scope= / ?focus=search
  const params = new URL(window.location.href).searchParams;
  const initialScope = params.get('scope');
  const initialStation = params.get('station');
  const initialQuery = params.get('q');
  const initialTerm = params.get('term');

  if (initialScope === 'all') activeScope = 'all';
  if (initialStation && /^[1-8]$/u.test(initialStation)) activeStation = initialStation;
  if (initialQuery) {
    searchQuery = initialQuery;
    if (searchInput) searchInput.value = initialQuery;
  }

  if (initialScope === 'all' || initialStation || initialQuery) {
    void renderGrid();
  }
  if (params.get('focus') === 'search' && searchInput) {
    searchInput.focus({ preventScroll: true });
  }
  if (initialTerm) {
    void openTermById(initialTerm, false);
  }
}

export function initChainWorkbench(): void {
  const root = document.querySelector<HTMLElement>('[data-map-workbench]');
  if (!root) return;

  const inspectorBody = root.querySelector<HTMLElement>('[data-map-inspector-body]');
  const inspectorMeta = root.querySelector<HTMLElement>('[data-map-inspector-meta]');
  const inspectorStandalone = root.querySelector<HTMLAnchorElement>('[data-map-standalone]');
  const inspectorCopy = root.querySelector<HTMLButtonElement>('[data-map-copy]');
  const stationCards = [...root.querySelectorAll<HTMLElement>('[data-station-order]')];
  const termLinks = [...root.querySelectorAll<HTMLAnchorElement>('[data-map-term]')];

  let activeTermId = root.dataset.initialTerm ?? '';

  const isDesktopSplit = (): boolean => window.matchMedia('(min-width: 1024px)').matches;

  const setActiveVisuals = (termId: string, stationOrder: number): void => {
    activeTermId = termId;
    for (const link of termLinks) {
      if (link.dataset.mapTerm === termId) {
        link.setAttribute('aria-current', 'true');
      } else {
        link.removeAttribute('aria-current');
      }
    }
    for (const card of stationCards) {
      card.dataset.active = String(Number(card.dataset.stationOrder) === stationOrder);
    }
  };

  const selectTerm = async (
    termId: string,
    options: { pushHistory?: boolean; allowDrawer?: boolean } = {},
  ): Promise<void> => {
    try {
      const payload = await loadWorkbenchPayload();
      const term = payload.terms.find((item) => item.id === termId);
      if (!term) {
        const url = new URL(window.location.href);
        url.searchParams.delete('term');
        window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
        showToast('未找到对应词条，已为你展示当前链路');
        return;
      }

      setActiveVisuals(term.id, term.chain);

      if (isDesktopSplit()) {
        if (inspectorBody) {
          inspectorBody.innerHTML = renderInsightHtml(term);
          inspectorBody.scrollTop = 0;
        }
        if (inspectorMeta) {
          inspectorMeta.textContent = `第 ${term.chain} 站 · ${term.stationShort} / 即点即看`;
        }
        if (inspectorStandalone) inspectorStandalone.href = term.url;

        const url = new URL(window.location.href);
        url.searchParams.set('term', term.id);
        window.history.replaceState(
          { termId: term.id },
          '',
          `${url.pathname}${url.search}${url.hash}`,
        );
      } else if (options.allowDrawer !== false) {
        drawer?.open(term, { pushHistory: options.pushHistory !== false });
      }
    } catch {
      window.location.href = `/terms/${termId}/`;
    }
  };

  const drawer = setupDrawer((jumpId) => {
    void selectTerm(jumpId, { pushHistory: false, allowDrawer: true });
  });

  root.addEventListener('click', (event) => {
    const pill =
      event.target instanceof Element
        ? event.target.closest<HTMLAnchorElement>('[data-map-term]')
        : null;
    if (pill && isPlainLeftClick(event)) {
      const termId = pill.dataset.mapTerm;
      if (!termId) return;
      event.preventDefault();
      void selectTerm(termId, { pushHistory: true, allowDrawer: true });
      return;
    }

    const jump =
      event.target instanceof Element
        ? event.target.closest<HTMLAnchorElement>('[data-wb-jump]')
        : null;
    if (jump && isPlainLeftClick(event)) {
      const jumpId = jump.dataset.wbJump;
      if (!jumpId) return;
      event.preventDefault();
      void selectTerm(jumpId, { pushHistory: false, allowDrawer: true });
    }
  });

  inspectorCopy?.addEventListener('click', () => {
    if (activeTermId) void copyShareLink(activeTermId, inspectorCopy);
  });

  window.addEventListener('popstate', () => {
    const termId = new URL(window.location.href).searchParams.get('term');
    if (termId) {
      void selectTerm(termId, { pushHistory: false, allowDrawer: !isDesktopSplit() });
    } else if (drawer?.isOpen()) {
      void drawer.close({ fromPopstate: true });
    }
  });

  const initialParam = new URL(window.location.href).searchParams.get('term');
  if (initialParam) {
    void selectTerm(initialParam, { pushHistory: false, allowDrawer: !isDesktopSplit() });
  }
}
