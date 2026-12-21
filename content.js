(() => {
  'use strict';

  const hostId = 'chatgpt-prompt-nav';
  if (globalThis.chatgptPromptMinimapMounted) return;

  const userRole = '[data-message-author-role="user"]';
  const userSearchUnit = '[data-chatgpt-search-unit-key$=":user"]';
  const userTurn = 'article[data-turn="user"]';
  const conversationTurn = 'article[data-testid^="conversation-turn-"]';
  const bubbleAttribute = '[data-user-message-bubble]';
  const userBubble = `${bubbleAttribute}, [data-testid="user-message"], .user-message-bubble`;
  const virtualTurn = '[data-virtualized-turn]';
  const uuidPrefix = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}(?=:|$)/i;
  const searchMessageIds = 'data-chatgpt-search-message-ids';
  const turnIdentity = `[${searchMessageIds}], [data-turn-key], [data-chatgpt-search-unit-key], [data-message-id]`;
  const hiddenText = '[hidden], [aria-hidden="true"], .sr-only, .visually-hidden';
  const skipText = `${hiddenText}, button, [role="button"], script, style, svg`;
  const spaceAfter = /^(BR|DIV|P|LI|PRE|BLOCKQUOTE|H[1-6])$/;
  const colorPreference = matchMedia('(prefers-color-scheme: dark)');

  const host = document.createElement('div');
  host.id = hostId;
  host.hidden = true;
  const shadow = host.attachShadow({ mode: 'open' });
  shadow.innerHTML = `
    <style>
      :host {
        all: initial;
        position: fixed !important;
        inset: 50% 14px auto auto !important;
        transform: translateY(-50%) !important;
        z-index: 2147483646 !important;
        display: block !important;
        font: 13px/1.4 system-ui, sans-serif;
      }
      :host([hidden]), [hidden] { display: none !important; }
      nav {
        --marker: rgba(0, 0, 0, 0.22);
        --hover: rgba(0, 0, 0, 0.55);
        --active: #111111;
        --dot: #000;
        --preview-surface: #1c1c1e;
      }
      :host([data-theme="dark"]) nav {
        --marker: rgba(255, 255, 255, 0.26);
        --hover: rgba(255, 255, 255, 0.65);
        --active: #f5f5f5;
        --dot: #fff;
        --preview-surface: #262629;
      }
      .markers {
        display: flex;
        flex-direction: column;
        align-items: flex-end;
        direction: ltr;
        max-height: 70vh;
        overflow-y: auto;
        overscroll-behavior: contain;
        scrollbar-width: none;
      }
      .marker, .dot-indicator {
        appearance: none;
        box-sizing: border-box;
        display: flex;
        flex: none;
        justify-content: flex-end;
        width: 34px;
        padding: 5px 0 5px 10px;
        background: transparent;
        border: none;
        outline: none;
        border-radius: 3px;
        cursor: pointer;
      }
      .marker:focus-visible, .dot-indicator:focus-visible {
        outline: 1px solid var(--marker);
        outline-offset: -1px;
      }
      .marker::after {
        content: '';
        width: 14px;
        height: 2px;
        border-radius: 1px;
        background-color: var(--marker);
        transition: width 120ms ease, background-color 120ms ease;
      }
      .marker:is(:hover, :focus-visible)::after {
        width: 18px;
        background-color: var(--hover);
      }
      .marker[aria-current="location"]::after {
        width: 24px;
        background-color: var(--active);
      }
      .dot-indicator {
        direction: ltr;
        flex-direction: row;
        align-items: center;
        gap: 2.5px;
      }
      .dot-indicator span {
        width: 3px;
        height: 3px;
        border-radius: 50%;
        background: var(--dot);
        opacity: 0.2;
        transition: opacity 120ms ease;
      }
      .dot-indicator span:nth-child(2) { opacity: 0.38; }
      .dot-indicator span:nth-child(3) { opacity: 0.62; }
      .dot-indicator:is(:hover, :focus-visible) span { opacity: 0.85; }
      .preview {
        position: fixed;
        top: var(--preview-y);
        right: calc(100% + 2px);
        transform: translateY(-50%);
        box-sizing: border-box;
        width: max-content;
        max-width: min(280px, calc(100vw - 66px));
        background: var(--preview-surface);
        color: #f3f4f6;
        border: 1px solid rgba(255, 255, 255, 0.08);
        border-radius: 8px;
        box-shadow: 0 6px 20px rgba(0, 0, 0, 0.22);
        padding: 8px 11px;
        overflow-wrap: anywhere;
        pointer-events: none;
        visibility: hidden;
        opacity: 0;
        transition: opacity 120ms ease, visibility 0s linear 120ms;
      }
      .preview.is-visible {
        visibility: visible;
        opacity: 1;
        transition-delay: 0s;
      }
      .preview strong {
        display: block;
        color: #9ca3af;
        font-size: 11px;
        font-weight: 500;
      }
      .preview span {
        display: -webkit-box;
        -webkit-box-orient: vertical;
        -webkit-line-clamp: 3;
        overflow: hidden;
        font-size: 13px;
        line-height: 1.4;
      }
      @media (prefers-reduced-motion: reduce) {
        .marker::after, .dot-indicator span, .preview { transition: none; }
      }
    </style>
    <nav aria-label="Prompt navigation">
      <button class="dot-indicator top-indicator" type="button" aria-label="More prompts above: Go to top" hidden>
        <span aria-hidden="true"></span><span aria-hidden="true"></span><span aria-hidden="true"></span>
      </button>
      <div class="markers"></div>
      <div class="preview" aria-hidden="true"><strong hidden></strong><span dir="auto"></span></div>
    </nav>`;

  const topIndicator = shadow.querySelector('.top-indicator');
  const topPreview = { button: topIndicator, subtitle: 'More prompts above', text: 'Click to load from top' };
  const markers = shadow.querySelector('.markers');
  const preview = shadow.querySelector('.preview');
  const previewSubtitle = preview.querySelector('strong');
  const previewText = preview.querySelector('span');
  const virtualPrompts = new Map();
  let prompts = [];
  let active = null;
  let previewed = null;
  let refreshTimer = 0;
  let activeFrame = 0;
  let url = location.href;
  let hasReachedTop = false;
  let threadScroller = null;
  let movement = null;
  let conversation = null;

  function uuid(value) {
    return typeof value === 'string' ? value.match(uuidPrefix)?.[0].toLowerCase() : undefined;
  }

  function currentConversationId() {
    return uuid(location.pathname.match(/\/c\/([^/]+)\/?$/)?.[1]);
  }

  function requestConversationSnapshot() {
    const conversationId = currentConversationId();
    if (conversationId) window.postMessage({ type: 'CHATGPT_MINIMAP_REQUEST_CONVERSATION', conversationId }, location.origin);
  }

  function receiveConversation(event) {
    const data = event.data;
    if (event.source !== window || event.origin !== location.origin || data?.type !== 'CHATGPT_MINIMAP_CONVERSATION' ||
        !data.conversationId || data.conversationId !== currentConversationId() || !Array.isArray(data.prompts)) return;
    const entries = [];
    const ranks = new Map();
    for (const item of data.prompts) {
      const id = uuid(item?.id);
      if (!id || typeof item.text !== 'string' || ranks.has(id)) return;
      ranks.set(id, entries.length);
      entries.push({ id, text: item.text.slice(0, 240) });
    }
    if (Array.isArray(data.anchors)) {
      for (const anchor of data.anchors) {
        const id = uuid(anchor?.id);
        if (id && !ranks.has(id) && Number.isInteger(anchor.rank * 2) && anchor.rank >= -0.5 && anchor.rank < entries.length) {
          ranks.set(id, anchor.rank);
        }
      }
    }
    checkUrl();
    conversation = { entries, ranks };
    scheduleRefresh();
  }

  function exactIdentities(node) {
    return node?.getAttribute(searchMessageIds)?.split(/[\s,]+/).map(uuid).filter(Boolean) ?? [];
  }

  function identities(node) {
    return [...exactIdentities(node), ...['data-message-id', 'data-chatgpt-search-unit-key', 'data-turn-key']
      .map(attr => uuid(node?.getAttribute(attr))).filter(Boolean)];
  }

  function extractPreview(source) {
    const bubble = source.querySelector(userBubble);
    const chunks = [];

    function read(node) {
      if (node.nodeType === Node.TEXT_NODE) {
        chunks.push(node.nodeValue);
        return;
      }
      if (!(node instanceof HTMLElement) || node.matches(skipText)) return;
      const style = getComputedStyle(node);
      if (style.display === 'none' || style.visibility === 'hidden') return;
      if (spaceAfter.test(node.tagName)) chunks.push(' ');
      for (const child of node.childNodes) read(child);
      if (spaceAfter.test(node.tagName)) chunks.push(' ');
    }

    read(bubble ?? source);
    const chars = Array.from(chunks.join('').replace(/\s+/g, ' ').trim());
    return chars.length > 120 ? `${chars.slice(0, 119).join('')}…` : chars.join('') || 'No text preview';
  }

  function scrollAnchor(element) {
    const hasBox = node => node.getClientRects().length && getComputedStyle(node).visibility === 'visible';
    if (element.closest(hiddenText)) return null;
    if (hasBox(element)) return element;
    if (getComputedStyle(element).display !== 'contents') return null;
    return Array.from(element.querySelectorAll('*')).find(node =>
      !node.closest(hiddenText) && hasBox(node)
    ) ?? null;
  }

  function layoutHidden(element) {
    if (element.closest(hiddenText) || getComputedStyle(element).visibility !== 'visible') return true;
    for (let node = element; node; node = node.parentElement) {
      const style = getComputedStyle(node);
      if (style.display === 'none' || style.contentVisibility === 'hidden') return true;
    }
    return false;
  }

  function domOrder(a, b) {
    const position = (a.target ?? a.list).compareDocumentPosition(b.target ?? b.list);
    return position & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : position & Node.DOCUMENT_POSITION_PRECEDING ? 1 : 0;
  }

  function discoverPrompts() {
    const promptsByTurn = new Map();
    const mounted = new Set();
    const wrapper = `${conversationTurn}, ${userTurn}, ${userRole}, ${bubbleAttribute}`;

    function add(source) {
      let turn = source.closest(userSearchUnit);
      if (!turn) {
        turn = source;
        for (let ancestor = source.closest(wrapper); ancestor; ancestor = ancestor.parentElement?.closest(wrapper)) {
          turn = ancestor;
        }
      }
      if (promptsByTurn.has(turn)) return;
      const slot = source.closest(virtualTurn);
      const list = slot?.parentElement;
      const key = turn.getAttribute('data-chatgpt-search-unit-key') ?? slot?.querySelector('[data-turn-key]')?.getAttribute('data-turn-key');
      const anchor = scrollAnchor(source) ?? (slot && !layoutHidden(source) ? scrollAnchor(slot) : null);
      if (!anchor) {
        if (key && layoutHidden(source)) virtualPrompts.get(list)?.delete(key);
        return;
      }
      const target = turn === source ? anchor : scrollAnchor(turn) ?? anchor;
      const text = extractPreview(source);
      const root = slot && scrollRoot(slot);
      const ids = [...new Set([
        ...exactIdentities(source.closest(`[${searchMessageIds}]`)), ...exactIdentities(turn.querySelector(`[${searchMessageIds}]`)),
        ...identities(source), ...identities(turn), ...identities(turn.querySelector('[data-message-id]')),
        ...identities(turn.closest('[data-turn-key]') ?? slot?.querySelector('[data-turn-key]'))
      ])];
      if (root && list && key) {
        let entries = virtualPrompts.get(list);
        if (!entries) virtualPrompts.set(list, entries = new Map());
        const id = entries.get(key)?.id ?? {};
        const entry = { id, key, ids, root, offset: offsetInRoot(target, root), height: target.getBoundingClientRect().height, text };
        entries.set(key, entry);
        mounted.add(id);
        promptsByTurn.set(turn, { ...entry, target, list });
      } else {
        promptsByTurn.set(turn, { id: turn, ids, target, text });
      }
    }

    for (const message of document.querySelectorAll(userRole)) add(message);
    for (const message of document.querySelectorAll(userSearchUnit)) add(message);
    for (const article of document.querySelectorAll(userTurn)) add(article);
    for (const article of document.querySelectorAll(conversationTurn)) {
      const source = article.querySelector(`${userRole}, ${userBubble}, [data-turn="user"]`);
      if (source) add(source);
    }
    for (const bubble of document.querySelectorAll(bubbleAttribute)) add(bubble);

    const result = Array.from(promptsByTurn.values());
    for (const [list, entries] of virtualPrompts) {
      if (!list.isConnected || layoutHidden(list)) {
        virtualPrompts.delete(list);
        continue;
      }
      for (const [key, entry] of entries) {
        if (mounted.has(entry.id)) continue;
        const { root } = entry;
        if (!root.isConnected || !root.contains(list)) {
          entries.delete(key);
        } else {
          result.push({ ...entry, target: null, list });
        }
      }
      if (!entries.size) virtualPrompts.delete(list);
    }
    return result.sort((a, b) => {
      if (a.root && a.root === b.root) return a.offset - b.offset;
      return domOrder(a, b);
    });
  }

  function scrollRoot(target) {
    for (let node = target.parentElement; node && node !== document.scrollingElement; node = node.parentElement) {
      if (node.scrollHeight > node.clientHeight + 1 && /^(auto|scroll|overlay)$/.test(getComputedStyle(node).overflowY)) {
        return node;
      }
    }
    return null;
  }

  function offsetInRoot(target, root) {
    return root.scrollTop + target.getBoundingClientRect().top - root.getBoundingClientRect().top - root.clientTop;
  }

  function promptTop(prompt) {
    if (prompt.target?.isConnected) return prompt.target.getBoundingClientRect().top;
    if (!prompt.root?.isConnected) return Infinity;
    return prompt.root.getBoundingClientRect().top + prompt.root.clientTop + prompt.offset - prompt.root.scrollTop;
  }

  function scrollLimit(root) {
    return Math.max(0, root.scrollHeight - root.clientHeight);
  }

  async function waitForMount(list, selector, operation) {
    const until = performance.now() + 120;
    while (isMoving(operation) && !list.querySelector(selector) && performance.now() < until) {
      await new Promise(resolve => setTimeout(resolve, 16));
    }
  }

  function startMovement(root) {
    movement = { root, path: location.pathname };
    return movement;
  }

  function isMoving(operation) {
    return movement === operation && operation.path === location.pathname &&
      operation.root.isConnected && operation.root.clientHeight > 0;
  }

  function interruptMovement() {
    checkUrl();
    movement = null;
  }

  function updateTopIndicator() {
    const root = threadScroller;
    if (root?.isConnected && root.clientHeight > 0 && (root.scrollTop <= 24 || scrollLimit(root) <= 24)) {
      hasReachedTop = true;
    }
    const hidden = !!conversation || hasReachedTop || !root?.isConnected || !prompts.some(prompt => prompt.target?.isConnected);
    if (hidden === topIndicator.hidden) return;
    if (hidden && previewed === topPreview) hidePreview();
    topIndicator.hidden = hidden;
  }

  function jumpToTop() {
    interruptMovement();
    if (topIndicator.hidden || !threadScroller?.isConnected) return;
    scrollToPosition(threadScroller, 0);
  }

  function scrollToPosition(root, top) {
    hidePreview();
    try {
      root.scrollTo({ top, behavior: immediateBehavior(root) });
    } catch {
      root.scrollTop = top;
    }
  }

  function immediateBehavior(root) {
    return getComputedStyle(root).scrollBehavior === 'smooth' ? 'instant' : 'auto';
  }

  function viewport(root, target) {
    const nested = root !== document.scrollingElement;
    const rect = root.getBoundingClientRect();
    const style = getComputedStyle(root);
    const top = nested ? Math.max(0, rect.top + root.clientTop) : 0;
    const bottom = nested ? Math.min(innerHeight, rect.top + root.clientTop + root.clientHeight) : innerHeight;
    let inset = Math.max(0, parseFloat(style.scrollPaddingTop) || 0);
    const column = target.getBoundingClientRect();
    for (const header of document.querySelectorAll('header')) {
      const position = getComputedStyle(header).position;
      if (position !== 'fixed' && position !== 'sticky') continue;
      const box = header.getBoundingClientRect();
      if (box.top <= top + 1 && box.bottom > top && box.left < column.right && box.right > column.left) {
        inset = Math.max(inset, box.bottom - top + 8);
      }
    }
    return {
      top,
      inset,
      bottom: Math.max(top + inset, bottom - (parseFloat(style.scrollPaddingBottom) || 0))
    };
  }

  function jumpToMounted(target) {
    const root = scrollRoot(target);
    const view = viewport(root ?? document.scrollingElement, target);
    const box = target.getBoundingClientRect();
    const visibleTop = view.top + view.inset;
    const fits = box.height <= view.bottom - visibleTop;
    const visible = box.top >= visibleTop - 1 &&
      (fits ? box.bottom <= view.bottom + 1 : box.top + Math.min(64, view.bottom - visibleTop) <= view.bottom);
    if (root) {
      if (!visible) scrollToPosition(root, root.scrollTop + box.top - view.top - Math.max(64, view.inset));
    } else if (!visible) {
      target.scrollIntoView({ behavior: 'instant', block: 'start' });
    }
    flashPrompt(target);
    scheduleActive();
  }

  function flashPrompt(target) {
    target.animate([
      { boxShadow: 'inset 0 0 0 3px #578af2' },
      { boxShadow: 'inset 0 0 0 3px #578af2' },
      { boxShadow: 'inset 0 0 0 3px transparent' }
    ], { duration: 1550, easing: 'ease-out' });
  }

  async function seekPrompt(prompt) {
    const { id, key, root, list, offset, index } = prompt;
    const operation = startMovement(root);
    const order = new Map(prompts.map(entry => [entry.id, entry.index]));
    const deadline = performance.now() + 2000;
    const escaped = CSS.escape(key);
    const selector = `[data-chatgpt-search-unit-key=${escaped}], [data-turn-key=${escaped}]`;
    const inset = Math.max(64, parseFloat(getComputedStyle(root).scrollPaddingTop) || 0);
    const origin = Math.max(0, Math.min(scrollLimit(root), offset - inset));
    let top = origin;
    let direction = 0;
    let stepsInDirection = 0;
    let reversed = false;
    try {
      for (let step = 0; step < 16 && isMoving(operation) && list.isConnected && performance.now() < deadline; step++) {
        scrollToPosition(root, top);
        await waitForMount(list, selector, operation);
        if (!isMoving(operation)) return;
        refresh();
        const target = prompts.find(entry => entry.id === id)?.target;
        if (target?.isConnected) {
          movement = null;
          jumpToMounted(target);
          return;
        }

        let before = false;
        let after = false;
        for (const entry of prompts) {
          if (entry.root !== root || !entry.target?.isConnected) continue;
          const mountedIndex = order.get(entry.id);
          before ||= mountedIndex < index;
          after ||= mountedIndex > index;
        }
        if (!direction) direction = after && !before ? -1 : 1;
        const stride = Math.max(1, Math.floor(root.clientHeight / 2));
        const clamp = value => Math.max(0, Math.min(scrollLimit(root), value));
        let next = clamp(top + direction * stride);
        if (next === top || (!reversed && stepsInDirection >= 6)) {
          if (reversed) break;
          reversed = true;
          direction *= -1;
          next = clamp(origin + direction * stride);
          if (next === origin) break;
        }
        top = next;
        stepsInDirection++;
      }
    } finally {
      if (movement === operation) {
        movement = null;
        scheduleRefresh();
      }
    }
  }

  function mountedTurnIds(root) {
    const view = root === document.scrollingElement ? { top: 0, bottom: innerHeight } : root.getBoundingClientRect();
    const result = [];
    for (const node of root.querySelectorAll(turnIdentity)) {
      const box = node.getBoundingClientRect();
      if (box.height > 0 && box.bottom > view.top && box.top < view.bottom && !layoutHidden(node)) {
        const exact = exactIdentities(node);
        result.push(...(exact.length ? exact : identities(node)));
      }
    }
    return result;
  }

  function waitForFrames() {
    return new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  }

  async function seekConversationPrompt(prompt) {
    const root = threadScroller;
    const { id, offset } = prompt;
    const operation = startMovement(root);
    const attempted = new Set();
    let direction = 0;
    let olderRetries = 0;
    const active = () => isMoving(operation) && Number.isInteger(conversation?.ranks.get(id));
    const findTarget = () => {
      refresh();
      const target = prompts.find(entry => entry.id === id)?.target;
      return target?.isConnected ? target : null;
    };
    const land = async target => {
      jumpToMounted(target);
      await waitForFrames();
      if (!active() || target.isConnected) return;
      const replacement = findTarget();
      if (replacement) flashPrompt(replacement);
    };
    try {
      for (let step = 0; step < 240 && active(); step++) {
        let target = findTarget();
        if (target) return await land(target);
        let ids = mountedTurnIds(root);
        let ranks = ids.map(id => conversation.ranks.get(id)).filter(Number.isFinite);
        if (!ranks.length) {
          await new Promise(resolve => setTimeout(resolve, 72));
          if (!active()) return;
          target = findTarget();
          if (target) return await land(target);
          ids = mountedTurnIds(root);
          ranks = ids.map(id => conversation.ranks.get(id)).filter(Number.isFinite);
        }
        const index = conversation.ranks.get(id);
        const position = root.scrollTop;
        if (ranks.length && Math.min(...ranks) > index) direction = -1;
        else if (ranks.length && Math.max(...ranks) < index) direction = 1;
        else if (!direction && Number.isFinite(offset)) direction = Math.sign(offset - position);
        if (!direction) return;

        if (direction < 0 && position <= 0) {
          if (olderRetries++ >= 3) return;
          const height = root.scrollHeight;
          const signature = ids.join(' ');
          const until = performance.now() + 400;
          do {
            await new Promise(resolve => setTimeout(resolve, 40));
            if (!active()) return;
            target = findTarget();
            if (target) return await land(target);
            if (root.scrollHeight > height || mountedTurnIds(root).join(' ') !== signature) {
              attempted.clear();
              break;
            }
          } while (performance.now() < until);
          continue;
        }

        const next = Math.max(0, Math.min(scrollLimit(root), position + direction * Math.max(1, Math.floor(root.clientHeight * 0.75))));
        const probe = `${root.scrollHeight}:${Math.round(next)}`;
        if (next === position || attempted.has(probe)) return;
        attempted.add(probe);
        scrollToPosition(root, next);
        await waitForFrames();
      }
    } finally {
      if (movement === operation) movement = null;
    }
  }

  function jumpTo(prompt) {
    interruptMovement();
    hidePreview();
    if (prompt.target?.isConnected) {
      jumpToMounted(prompt.target);
    } else if (conversation && prompt.index < conversation.entries.length && threadScroller?.isConnected) {
      void seekConversationPrompt(prompt);
    } else if (prompt.root?.isConnected) {
      void seekPrompt(prompt);
    }
  }

  function showPreview(prompt) {
    if (!prompt.button.isConnected || prompt.button.hidden) return;
    previewed = prompt;
    previewSubtitle.textContent = prompt.subtitle ?? '';
    previewSubtitle.hidden = !prompt.subtitle;
    previewText.textContent = prompt.text;
    const markerRect = prompt.button.getBoundingClientRect();
    const hostTop = host.getBoundingClientRect().top;
    const inset = preview.offsetHeight / 2 + 8;
    const center = Math.max(inset, Math.min(innerHeight - inset, markerRect.top + markerRect.height / 2));
    preview.style.setProperty('--preview-y', `${center - hostTop}px`);
    preview.classList.add('is-visible');
  }

  function hidePreview() {
    previewed = null;
    preview.classList.remove('is-visible');
  }

  function orderConversation(domEntries) {
    if (!conversation) return domEntries;
    const mountedByIndex = new Map();
    const appended = new Map();
    for (const entry of domEntries) {
      const index = entry.ids.map(id => conversation.ranks.get(id)).find(Number.isInteger);
      if (index !== undefined) {
        if (!mountedByIndex.get(index)?.target || entry.target) mountedByIndex.set(index, entry);
      } else if (entry.ids.length && entry.ids.every(id => !conversation.ranks.has(id))) {
        const id = entry.ids[0];
        if (!appended.get(id)?.target || entry.target) appended.set(id, { ...entry, id });
      }
    }
    return conversation.entries.map(({ id, text }, index) => ({
      target: null, root: threadScroller, offset: undefined, ...mountedByIndex.get(index), id, text
    })).concat([...appended.values()]);
  }

  function refresh() {
    clearTimeout(refreshTimer);
    refreshTimer = 0;
    const existing = new Map(prompts.map(prompt => [prompt.id, prompt]));
    const domEntries = discoverPrompts();
    const firstMounted = domEntries.find(prompt => prompt.target?.isConnected);
    if (firstMounted) {
      threadScroller = firstMounted.root ?? scrollRoot(firstMounted.target) ??
        firstMounted.target.closest('.thread-scroll-container, [data-mcp-app-scroll-host]') ?? document.scrollingElement;
    } else if (conversation && !threadScroller?.isConnected) {
      threadScroller = Array.from(document.querySelectorAll('.thread-scroll-container, [data-mcp-app-scroll-host]'))
        .find(root => root.clientHeight > 0 && !layoutHidden(root)) ?? null;
    }
    const next = orderConversation(domEntries).map((entry, index) => {
      const { id, text } = entry;
      let prompt = existing.get(id);
      if (prompt) {
        existing.delete(id);
      } else {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'marker';
        prompt = { button };
        button.addEventListener('click', () => jumpTo(prompt));
        button.addEventListener('pointerenter', () => showPreview(prompt));
        button.addEventListener('pointerleave', hidePreview);
        button.addEventListener('focus', () => showPreview(prompt));
        button.addEventListener('blur', hidePreview);
      }
      if (prompt.text !== text) {
        prompt.button.setAttribute('aria-label', `Jump to prompt: ${text}`);
      }
      prompt.index = index;
      Object.assign(prompt, entry);
      return prompt;
    });

    for (const prompt of existing.values()) {
      if (previewed === prompt) hidePreview();
      prompt.button.remove();
    }
    next.forEach(({ button }, index) => {
      const current = markers.children[index];
      if (current !== button) markers.insertBefore(button, current ?? null);
    });

    if (prompts.length !== next.length) host.hidden = !next.length;
    prompts = next;
    updateTopIndicator();
    if (previewed) showPreview(previewed);
    scheduleActive();
  }

  function findActive() {
    const ordered = conversation ? prompts.filter(entry => entry.target?.isConnected || Number.isFinite(entry.offset))
      .sort((a, b) => promptTop(a) - promptTop(b)) : prompts;
    const first = ordered[0];
    if (!first) return null;
    const root = first.root ?? (first.target?.isConnected ? scrollRoot(first.target) : null);
    const viewport = root?.getBoundingClientRect();
    const top = Math.max(0, viewport?.top ?? 0);
    const bottom = Math.min(innerHeight, viewport?.bottom ?? innerHeight);
    const readingLine = top + (bottom - top) * 0.28;
    let low = 0;
    let high = ordered.length;
    while (low < high) {
      const mid = (low + high) >>> 1;
      if (promptTop(ordered[mid]) <= readingLine) low = mid + 1;
      else high = mid;
    }
    const previous = ordered[low - 1];
    const upcoming = ordered[low];
    if (upcoming && promptTop(upcoming) < bottom && (!previous ||
        (previous.target?.isConnected ? previous.target.getBoundingClientRect().bottom :
          promptTop(previous) + (previous.height ?? 0)) <= top)) return upcoming;
    return previous ?? null;
  }

  function scheduleActive() {
    if (activeFrame) return;
    activeFrame = requestAnimationFrame(() => {
      activeFrame = 0;
      updateTopIndicator();
      const next = findActive();
      if (next === active) return;
      active?.button.removeAttribute('aria-current');
      active = next;
      active?.button.setAttribute('aria-current', 'location');
    });
  }

  function scheduleRefresh() {
    if (!refreshTimer) refreshTimer = setTimeout(refresh, 120);
  }

  function checkUrl() {
    if (url === location.href) return;
    if (new URL(url).pathname !== location.pathname) {
      movement = null;
      hasReachedTop = false;
      threadScroller = null;
      conversation = null;
      topIndicator.hidden = true;
      virtualPrompts.clear();
      requestConversationSnapshot();
    }
    url = location.href;
    hidePreview();
    scheduleRefresh();
  }

  function updateTheme() {
    const classes = document.documentElement.classList;
    host.dataset.theme = classes.contains('dark') || (!classes.contains('light') && colorPreference.matches)
      ? 'dark' : 'light';
  }

  function mount() {
    const root = document.documentElement;
    if (root && host.parentNode !== root) {
      root.append(host);
      updateTheme();
    }
  }

  topIndicator.addEventListener('click', jumpToTop);
  topIndicator.addEventListener('pointerenter', () => showPreview(topPreview));
  topIndicator.addEventListener('pointerleave', hidePreview);
  topIndicator.addEventListener('focus', () => showPreview(topPreview));
  topIndicator.addEventListener('blur', hidePreview);
  markers.addEventListener('scroll', hidePreview, { passive: true });
  window.addEventListener('scroll', scheduleActive, { capture: true, passive: true });
  window.addEventListener('wheel', interruptMovement, { capture: true, passive: true });
  window.addEventListener('touchstart', interruptMovement, { capture: true, passive: true });
  window.addEventListener('pointerdown', interruptMovement, { capture: true, passive: true });
  window.addEventListener('keydown', interruptMovement, { capture: true, passive: true });
  window.addEventListener('load', scheduleRefresh, { once: true });
  window.addEventListener('resize', scheduleRefresh, { passive: true });
  window.addEventListener('popstate', checkUrl);
  window.addEventListener('message', receiveConversation);
  window.navigation?.addEventListener('currententrychange', checkUrl);
  setInterval(checkUrl, 750);
  colorPreference.addEventListener('change', updateTheme);

  document.getElementById(hostId)?.remove();
  globalThis.chatgptPromptMinimapMounted = true;
  mount();
  refresh();
  requestConversationSnapshot();
  new MutationObserver(records => {
    mount();
    checkUrl();
    if (records.some(record => record.target === document.documentElement &&
        record.type === 'attributes' && record.attributeName === 'class')) updateTheme();
    if (records.some(record => record.target !== host)) scheduleRefresh();
  }).observe(document, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: [searchMessageIds, 'data-chatgpt-search-unit-key', 'data-message-id', 'data-message-author-role', 'data-turn', 'data-turn-key', 'data-virtualized-turn', 'data-testid', 'data-user-message-bubble', 'hidden', 'aria-hidden', 'class', 'style']
  });
})();
