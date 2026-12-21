(() => {
  'use strict';

  if (window.__chatgptPromptMinimapHooked || typeof window.fetch !== 'function') return;
  window.__chatgptPromptMinimapHooked = true;

  const originalFetch = window.fetch;
  const origin = location.origin;
  const snapshots = new Map();
  const pages = new Map();
  const conversationPath = /^\/backend-api\/(conversation|conversations)\/([\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12})(\/messages)?\/?$/i;
  let sequence = 0;

  function conversationRequest(url) {
    const parsed = new URL(url, location.href);
    const match = parsed.origin === origin && parsed.pathname.match(conversationPath);
    if (!match) return null;
    const mapping = match[1].toLowerCase() === 'conversation';
    if (mapping && match[3]) return null;
    return { id: match[2].toLowerCase(), mapping, before: parsed.searchParams.get('before') || null };
  }

  function indexMessages(branch) {
    const prompts = [];
    const anchors = [];
    for (const { message, aliases } of branch) {
      if (!message?.author) continue;
      const ids = new Set([message.id, ...aliases].filter(id => typeof id === 'string' && id));
      if (!ids.size) continue;
      const metadata = message.metadata;
      const user = message.author.role === 'user' &&
        !metadata?.is_visually_hidden_from_conversation && !metadata?.is_user_system_message;
      const rank = user ? prompts.length : prompts.length - 0.5;
      if (user) {
        const content = message.content;
        const parts = Array.isArray(content?.parts) ? content.parts : [];
        const text = parts.filter(part => typeof part === 'string').join(' ').trim() ||
          (typeof content?.text === 'string' ? content.text.trim() : '') ||
          (metadata?.attachments?.length || parts.some(part => part && typeof part === 'object') ? '[Attachment]' : 'No text preview');
        const chars = Array.from(text.replace(/\s+/g, ' '));
        prompts.push({ id: ids.values().next().value, text: chars.length > 120 ? `${chars.slice(0, 119).join('')}…` : chars.join('') });
      }
      for (const id of ids) anchors.push({ id, rank });
    }
    return { prompts, anchors };
  }

  function indexActiveBranch(data) {
    const mapping = data?.mapping;
    if (!mapping || typeof mapping !== 'object' || typeof data.current_node !== 'string') return null;
    const branch = [];
    const seen = new Set();
    let key = data.current_node;
    while (key != null) {
      if (typeof key !== 'string' || seen.has(key) || !Object.hasOwn(mapping, key)) return null;
      const node = mapping[key];
      if (!node || typeof node !== 'object') return null;
      seen.add(key);
      branch.push({ message: node.message, aliases: [node.id, key] });
      key = node.parent;
    }

    return indexMessages(branch.reverse());
  }

  function cacheConversation(cache, id, value) {
    cache.delete(id);
    cache.set(id, value);
    if (cache.size > 4) cache.delete(cache.keys().next().value);
  }

  function indexPage(id, before, data, version) {
    const { messages, page_info: pageInfo } = data ?? {};
    if (!Array.isArray(messages) || messages.some(message => typeof message?.id !== 'string')) return null;
    const { has_previous_page: hasPrevious, start_cursor: previousCursor } = pageInfo ?? {};
    if (typeof hasPrevious !== 'boolean' ||
        (hasPrevious && (typeof previousCursor !== 'string' || !previousCursor))) return null;

    let chain = pages.get(id);
    if (!chain) {
      chain = new Map();
      cacheConversation(pages, id, chain);
    }
    if ((chain.get(before)?.version ?? 0) > version) return null;
    chain.set(before, { messages, previous: hasPrevious ? previousCursor : null, version });
    const visited = new Set();
    const ordered = [];
    let cursor = null;
    do {
      const page = chain.get(cursor);
      if (!page || visited.has(cursor)) return null;
      visited.add(cursor);
      ordered.push(page.messages);
      cursor = page.previous;
    } while (cursor !== null);
    const unique = new Map();
    for (const messages of ordered.reverse()) {
      for (const message of messages) unique.set(message.id, { message, aliases: [] });
    }
    return indexMessages(unique.values());
  }

  window.fetch = function (input, init) {
    const response = Reflect.apply(originalFetch, this, arguments);
    try {
      const request = input instanceof Request ? input : null;
      if (!request && typeof input !== 'string' && !(input instanceof URL)) return response;
      const method = init?.method ?? request?.method ?? 'GET';
      const source = typeof method === 'string' && method.toUpperCase() === 'GET' &&
        conversationRequest(request?.url ?? input);
      if (source) {
        const { id, mapping, before } = source;
        const version = ++sequence;
        response.then(result => {
          if (!result.ok) return;
          const destination = conversationRequest(result.url);
          if (destination?.id !== id || destination.mapping !== mapping || destination.before !== before) return;
          return result.clone().json().then(data => {
            const previous = snapshots.get(id);
            if (previous?.mapping && (!mapping || previous.version > version)) return;
            const parsed = mapping ? indexActiveBranch(data) : indexPage(id, before, data, version);
            if (!parsed) return;
            const message = { type: 'CHATGPT_MINIMAP_CONVERSATION', conversationId: id, ...parsed };
            cacheConversation(snapshots, id, { version, mapping, message });
            window.postMessage(message, origin);
          });
        }).catch(() => {});
      }
    } catch {}
    return response;
  };

  window.addEventListener('message', event => {
    if (event.source !== window || event.origin !== origin ||
        event.data?.type !== 'CHATGPT_MINIMAP_REQUEST_CONVERSATION') return;
    const cached = snapshots.get(event.data.conversationId);
    if (cached) window.postMessage(cached.message, origin);
  });
})();
