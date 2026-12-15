import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

interface MockElement {
  tagName: string;
  id: string;
  attributes: Map<string, string>;
  children: MockElement[];
  parentElement: MockElement | null;
  textContent: string;
  innerText: string;
  getAttribute(name: string): string | null;
  setAttribute(name: string, val: string): void;
  appendChild(child: MockElement): MockElement;
  remove(): void;
  cloneNode(deep?: boolean): MockElement;
  matches(selector: string): boolean;
  closest(selector: string): MockElement | null;
  contains(node: MockElement | null): boolean;
  querySelector(selector: string): MockElement | null;
  querySelectorAll(selector: string): MockElement[];
}

function createMockElement(
  tagName: string,
  attrs: Record<string, string> = {},
  text = ''
): MockElement {
  const attributes = new Map<string, string>(Object.entries(attrs));
  const el: MockElement = {
    tagName: tagName.toUpperCase(),
    id: attrs.id || '',
    attributes,
    children: [],
    parentElement: null,
    textContent: text,
    innerText: text,
    getAttribute(name: string) {
      if (name === 'id' && this.id) return this.id;
      return this.attributes.get(name) ?? null;
    },
    setAttribute(name: string, val: string) {
      if (name === 'id') this.id = val;
      this.attributes.set(name, val);
    },
    appendChild(child: MockElement) {
      child.parentElement = this;
      this.children.push(child);
      return child;
    },
    remove() {
      if (!this.parentElement) return;
      this.parentElement.children = this.parentElement.children.filter(
        (c) => c !== this
      );
      this.parentElement = null;
    },
    cloneNode(deep = false) {
      const clone = createMockElement(
        this.tagName,
        Object.fromEntries(this.attributes.entries()),
        this.textContent
      );
      clone.id = this.id;
      if (deep) {
        for (const child of this.children) {
          clone.appendChild(child.cloneNode(true));
        }
      }
      return clone;
    },
    matches(selector: string) {
      return selector
        .split(',')
        .map((s) => s.trim())
        .some((part) => matchesSimpleSelector(this, part));
    },
    closest(selector: string) {
      let cur: MockElement | null = this;
      while (cur) {
        if (cur.matches(selector)) return cur;
        cur = cur.parentElement;
      }
      return null;
    },
    contains(node: MockElement | null) {
      let cur = node;
      while (cur) {
        if (cur === this) return true;
        cur = cur.parentElement;
      }
      return false;
    },
    querySelector(selector: string) {
      return this.querySelectorAll(selector)[0] ?? null;
    },
    querySelectorAll(selector: string) {
      const selectors = selector.split(',').map((s) => s.trim());
      const found: MockElement[] = [];
      const walk = (node: MockElement) => {
        for (const child of node.children) {
          if (selectors.some((s) => matchesSelectorChain(child, s))) {
            if (!found.includes(child)) found.push(child);
          }
          walk(child);
        }
      };
      walk(this);
      return found;
    },
  };

  Object.defineProperty(el, 'textContent', {
    get() {
      if (this.children.length === 0) return text;
      return [text, ...this.children.map((c: MockElement) => c.textContent)]
        .filter(Boolean)
        .join(' ');
    },
    set(val: string) {
      text = val;
    },
  });

  Object.defineProperty(el, 'innerText', {
    get() {
      if (this.children.length === 0) return text;
      return [text, ...this.children.map((c: MockElement) => c.innerText)]
        .filter(Boolean)
        .join('\n');
    },
    set(val: string) {
      text = val;
    },
  });

  return el;
}

function matchesSelectorChain(el: MockElement, chain: string): boolean {
  // Split on whitespace only outside brackets/quotes
  const parts: string[] = [];
  let current = '';
  let bracketDepth = 0;
  let inQuotes = false;
  for (const ch of chain.trim()) {
    if (ch === '"') inQuotes = !inQuotes;
    if (!inQuotes && ch === '[') bracketDepth += 1;
    if (!inQuotes && ch === ']') bracketDepth = Math.max(0, bracketDepth - 1);
    if (!inQuotes && bracketDepth === 0 && /\s/.test(ch)) {
      if (current) {
        parts.push(current);
        current = '';
      }
    } else {
      current += ch;
    }
  }
  if (current) parts.push(current);
  if (parts.length === 1) {
    return matchesSimpleSelector(el, parts[0]);
  }
  if (!matchesSimpleSelector(el, parts[parts.length - 1])) {
    return false;
  }
  let cur = el.parentElement;
  let idx = parts.length - 2;
  while (cur && idx >= 0) {
    if (matchesSimpleSelector(cur, parts[idx])) {
      idx -= 1;
    }
    cur = cur.parentElement;
  }
  return idx < 0;
}

function matchesSimpleSelector(el: MockElement, selector: string): boolean {
  if (!selector) return false;
  let rest = selector.trim();

  // Tag prefix
  const tagMatch = rest.match(/^([a-zA-Z0-9_-]+)/);
  if (tagMatch) {
    if (el.tagName !== tagMatch[1].toUpperCase()) return false;
    rest = rest.slice(tagMatch[1].length);
  }

  // #id
  const idMatch = rest.match(/#([a-zA-Z0-9_-]+)/g);
  if (idMatch) {
    for (const m of idMatch) {
      if (el.id !== m.slice(1)) return false;
      rest = rest.replace(m, '');
    }
  }

  // .class
  const clsMatch = rest.match(/\.([a-zA-Z0-9_-]+)/g);
  if (clsMatch) {
    const classList = (el.getAttribute('class') || '').split(/\s+/);
    for (const m of clsMatch) {
      if (!classList.includes(m.slice(1))) return false;
      rest = rest.replace(m, '');
    }
  }

  // [attr...]
  const attrRegex = /\[([a-zA-Z0-9_-]+)(?:(\*?=)"([^"]+)"(?:\s+i)?)?\]/g;
  let m: RegExpExecArray | null;
  while ((m = attrRegex.exec(rest)) !== null) {
    const [, attrName, op, expected] = m;
    const actual = el.getAttribute(attrName);
    if (actual === null) return false;
    if (op === '=') {
      if (actual.toLowerCase() !== expected.toLowerCase()) return false;
    } else if (op === '*=') {
      if (!actual.toLowerCase().includes(expected.toLowerCase())) return false;
    }
  }

  return true;
}

function createMockDocument(initialBody?: MockElement) {
  const body = initialBody || createMockElement('body');
  return {
    body,
    title: 'Test Meeting',
    contains: (node: MockElement | null) => body.contains(node),
    querySelector: (sel: string) => body.querySelector(sel),
    querySelectorAll: (sel: string) => body.querySelectorAll(sel),
  };
}

function loadExtensionModules(extraGlobals: Record<string, unknown> = {}) {
  const extRoot = path.resolve(process.cwd(), 'chrome-extension');
  const files = [
    'shared/constants.js',
    'core/deduplication.js',
    'core/speakerTracker.js',
    'platforms/meet/adapter.js',
    'platforms/zoom/adapter.js',
    'platforms/teams/adapter.js',
    'core/platformRegistry.js',
    'core/captionManager.js',
    'core/transcriptBuffer.js',
    'core/syncManager.js',
  ];

  const context: Record<string, unknown> = {
    console,
    Date,
    Math,
    URL,
    Event: class MockEvent {
      type: string;
      constructor(type: string) {
        this.type = type;
      }
    },
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    atob: (b64: string) => Buffer.from(b64, 'base64').toString('utf8'),
    btoa: (str: string) => Buffer.from(str, 'utf8').toString('base64'),
    ...extraGlobals,
  };
  context.globalThis = context;
  context.self = context;
  vm.createContext(context);

  for (const rel of files) {
    const code = fs.readFileSync(path.join(extRoot, rel), 'utf8');
    vm.runInContext(code, context, { filename: rel });
  }

  return context.BriefReadyExt as Record<string, any>;
}

function createMemoryStorage() {
  const store = new Map<string, unknown>();
  return {
    store,
    async get(keys: string[]) {
      const out: Record<string, unknown> = {};
      for (const k of keys) {
        if (store.has(k)) out[k] = structuredClone(store.get(k));
      }
      return out;
    },
    async set(obj: Record<string, unknown>) {
      for (const [k, v] of Object.entries(obj)) {
        store.set(k, structuredClone(v));
      }
    },
    async remove(keys: string[]) {
      for (const k of keys) store.delete(k);
    },
  };
}

function makeFakeJwt(expOffsetSec: number): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const exp = Math.floor(Date.now() / 1000) + expOffsetSec;
  const payload = Buffer.from(JSON.stringify({ sub: 'u1', exp })).toString('base64url');
  return `${header}.${payload}.fakesig`;
}

// ============================================================================
// A. Platform Detection & SPA Navigation Tests
// ============================================================================

test('PlatformRegistry detects Google Meet active, lobby, ended, Zoom Web, Teams Web, and unsupported pages', () => {
  const ext = loadExtensionModules();
  const { platformRegistry } = ext;

  // 1. Google Meet active call
  const meetBody = createMockElement('body');
  meetBody.appendChild(
    createMockElement('button', { 'aria-label': 'Leave call' }, 'Leave')
  );
  const meetActive = platformRegistry.inspectPage(
    'https://meet.google.com/abc-defg-hij',
    createMockDocument(meetBody)
  );
  assert.equal(meetActive.supported, true);
  assert.equal(meetActive.platform, 'google_meet');
  assert.equal(meetActive.meetingKey, 'google_meet:abc-defg-hij');
  assert.equal(meetActive.inMeeting, true);
  assert.equal(meetActive.ended, false);

  // 2. Google Meet pre-join lobby
  const meetLobbyBody = createMockElement('body');
  meetLobbyBody.appendChild(createMockElement('button', {}, 'Join now'));
  const meetLobby = platformRegistry.inspectPage(
    'https://meet.google.com/abc-defg-hij',
    createMockDocument(meetLobbyBody)
  );
  assert.equal(meetLobby.inMeeting, false);
  assert.equal(meetLobby.ended, false);

  // 3. Google Meet ended screen
  const meetEndedBody = createMockElement('body', {}, 'You left the meeting');
  const meetEnded = platformRegistry.inspectPage(
    'https://meet.google.com/abc-defg-hij',
    createMockDocument(meetEndedBody)
  );
  assert.equal(meetEnded.inMeeting, false);
  assert.equal(meetEnded.ended, true);

  // 4. Zoom Web active client
  const zoomBody = createMockElement('body');
  zoomBody.appendChild(
    createMockElement('button', { class: 'footer__leave-btn', 'aria-label': 'Leave' }, 'Leave')
  );
  const zoomActive = platformRegistry.inspectPage(
    'https://app.zoom.us/wc/987654321/join',
    createMockDocument(zoomBody)
  );
  assert.equal(zoomActive.supported, true);
  assert.equal(zoomActive.platform, 'zoom');
  assert.equal(zoomActive.meetingKey, 'zoom:987654321');
  assert.equal(zoomActive.inMeeting, true);

  // 5. Microsoft Teams Web active call
  const teamsBody = createMockElement('body');
  teamsBody.appendChild(createMockElement('button', { 'data-tid': 'call-hangup' }, 'Leave'));
  const teamsActive = platformRegistry.inspectPage(
    'https://teams.microsoft.com/l/meetup-join/19%3ameeting_abc',
    createMockDocument(teamsBody)
  );
  assert.equal(teamsActive.supported, true);
  assert.equal(teamsActive.platform, 'microsoft_teams');
  assert.equal(teamsActive.inMeeting, true);

  // 6. Unsupported page
  const unsupported = platformRegistry.inspectPage(
    'https://example.com/meeting',
    createMockDocument()
  );
  assert.equal(unsupported.supported, false);
  assert.equal(unsupported.inMeeting, false);
});

test('watchSpaNavigation detects history pushState transitions and cleans up listeners', () => {
  const ext = loadExtensionModules();
  const listeners = new Map<string, Set<() => void>>();
  const mockWin = {
    location: { href: 'https://meet.google.com/' },
    history: {
      pushState(_state: unknown, _title: string, nextUrl: string) {
        mockWin.location.href = nextUrl;
      },
      replaceState(_state: unknown, _title: string, nextUrl: string) {
        mockWin.location.href = nextUrl;
      },
    },
    addEventListener(type: string, fn: () => void) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)!.add(fn);
    },
    removeEventListener(type: string, fn: () => void) {
      listeners.get(type)?.delete(fn);
    },
    dispatchEvent(ev: { type: string }) {
      for (const fn of listeners.get(ev.type) || []) fn();
    },
  };

  const changes: Array<{ next: string; prev: string }> = [];
  const cleanup = ext.platformRegistry.watchSpaNavigation(
    mockWin,
    (next: string, prev: string) => changes.push({ next, prev })
  );

  mockWin.history.pushState({}, '', 'https://meet.google.com/xyz-abcd-efg');
  assert.equal(changes.length, 1);
  assert.equal(changes[0].next, 'https://meet.google.com/xyz-abcd-efg');

  cleanup();
  mockWin.history.pushState({}, '', 'https://meet.google.com/new-room-one');
  assert.equal(changes.length, 1); // no events after cleanup
});

// ============================================================================
// B. Caption Capture, Revisions, Speaker Attribution & Deduplication Tests
// ============================================================================

test('Google Meet, Zoom Web, and Teams Web adapters extract captions and speakers accurately', () => {
  const ext = loadExtensionModules();
  const { adapters } = ext;

  // Google Meet fixture
  const meetBody = createMockElement('body');
  const meetRegion = createMockElement('div', {
    role: 'region',
    'aria-label': 'Captions',
  });
  const turn1 = createMockElement('div');
  turn1.appendChild(createMockElement('img', { alt: 'Priya' }));
  turn1.appendChild(createMockElement('span', {}, 'Priya'));
  turn1.appendChild(createMockElement('div', {}, 'We need Stripe checkout for subscriptions.'));
  meetRegion.appendChild(turn1);
  meetBody.appendChild(meetRegion);

  const meetExtracted = adapters.google_meet.extractBlocks(createMockDocument(meetBody));
  assert.equal(meetExtracted.hasCaptionContainer, true);
  assert.equal(meetExtracted.blocks.length, 1);
  assert.equal(meetExtracted.blocks[0].speakerName, 'Priya');
  assert.equal(
    meetExtracted.blocks[0].text,
    'We need Stripe checkout for subscriptions.'
  );

  // Zoom Web fixture
  const zoomBody = createMockElement('body');
  const zoomRegion = createMockElement('div', { id: 'live-transcription-subtitle' });
  zoomRegion.appendChild(
    createMockElement('div', { class: 'subtitle-item' }, 'Alex: Launch target is March 15.')
  );
  zoomBody.appendChild(zoomRegion);

  const zoomExtracted = adapters.zoom.extractBlocks(createMockDocument(zoomBody));
  assert.equal(zoomExtracted.hasCaptionContainer, true);
  assert.equal(zoomExtracted.blocks.length, 1);
  assert.equal(zoomExtracted.blocks[0].speakerName, 'Alex');
  assert.equal(zoomExtracted.blocks[0].text, 'Launch target is March 15.');

  // Teams Web fixture
  const teamsBody = createMockElement('body');
  const teamsRegion = createMockElement('div', {
    'data-tid': 'closed-captions-renderer',
  });
  const teamsItem = createMockElement('div', { 'data-tid': 'closed-caption-item' });
  teamsItem.appendChild(createMockElement('span', { 'data-tid': 'author' }, 'Jordan'));
  teamsItem.appendChild(
    createMockElement('span', { 'data-tid': 'closed-caption-text' }, 'Role-based access is mandatory.')
  );
  teamsRegion.appendChild(teamsItem);
  teamsBody.appendChild(teamsRegion);

  const teamsExtracted = adapters.microsoft_teams.extractBlocks(createMockDocument(teamsBody));
  assert.equal(teamsExtracted.hasCaptionContainer, true);
  assert.equal(teamsExtracted.blocks.length, 1);
  assert.equal(teamsExtracted.blocks[0].speakerName, 'Jordan');
  assert.equal(teamsExtracted.blocks[0].text, 'Role-based access is mandatory.');
});

test('CaptionManager handles revisions, speaker separation, unknown speaker labels, observer scoping, and cleanup', () => {
  const observerInstances: Array<{ target: unknown; disconnected: boolean }> = [];
  class MockMutationObserver {
    disconnected = false;
    constructor(_cb: () => void) {}
    observe(target: unknown) {
      observerInstances.push({ target, disconnected: false });
    }
    disconnect() {
      this.disconnected = true;
      for (const inst of observerInstances) {
        if (!inst.disconnected) inst.disconnected = true;
      }
    }
  }

  const ext = loadExtensionModules();
  const body = createMockElement('body');
  body.appendChild(createMockElement('button', { 'aria-label': 'Leave call' }, 'Leave'));
  const region = createMockElement('div', { role: 'region', 'aria-label': 'Captions' });
  body.appendChild(region);
  const doc = createMockDocument(body);

  const emitted: any[] = [];
  const mockWin = {
    location: { href: 'https://meet.google.com/abc-defg-hij' },
    MutationObserver: MockMutationObserver,
    setTimeout: () => 1,
    clearTimeout: () => {},
    setInterval: () => 2,
    clearInterval: () => {},
  };

  const manager = ext.captionManager.createCaptionManager({
    doc,
    win: mockWin,
    onCaption: (cap: any) => emitted.push(cap),
  });

  // Turn 1: Streaming revision from speaker with missing name
  const block1 = createMockElement('div', { id: 'cap-1' });
  const textSpan1 = createMockElement('div', {}, 'I want to build a website');
  block1.appendChild(textSpan1);
  region.appendChild(block1);

  manager.start(ext.adapters.google_meet, 'sess-test-1');
  assert.equal(observerInstances.length, 1);
  assert.equal(observerInstances[0].target, region); // Scoped ONLY to caption region!

  assert.equal(emitted.length, 1);
  assert.equal(emitted[0].speakerName, 'Unknown Speaker 1');
  assert.equal(emitted[0].captureStatus, 'interim');

  // Revision 2 & 3 on same DOM node
  textSpan1.textContent = 'I want to build a website for my business';
  manager.processCaptions();
  textSpan1.textContent = 'I want to build a website for my business with payment integration';
  manager.processCaptions();

  assert.equal(emitted.length, 3);
  assert.equal(emitted[0].captionId, emitted[1].captionId);
  assert.equal(emitted[1].captionId, emitted[2].captionId);
  assert.equal(
    emitted[2].text,
    'I want to build a website for my business with payment integration'
  );

  // Turn 2: Different speaker (missing name, different slot) -> Unknown Speaker 2, never merged!
  const block2 = createMockElement('div', { id: 'cap-2' });
  block2.appendChild(createMockElement('div', {}, 'What is your budget range?'));
  region.appendChild(block2);
  manager.processCaptions();

  const turn2Events = emitted.filter((e) => e.text === 'What is your budget range?');
  assert.equal(turn2Events.length, 1);
  assert.equal(turn2Events[0].speakerName, 'Unknown Speaker 2');
  assert.notEqual(turn2Events[0].captionId, emitted[0].captionId);

  // Stop flushes pending turns as final and disconnects observer
  manager.stop();
  const finals = emitted.filter((e) => e.captureStatus === 'final');
  assert.equal(finals.length, 2);
  assert.equal(manager.getState().isCapturing, false);
  assert.ok(observerInstances.every((o) => o.disconnected));
});

// ============================================================================
// C. Buffering, Retry, Auth Refresh, SW Restart & Long Meeting Tests
// ============================================================================

test('TranscriptBuffer isolates meetings, removes records only after ACK, and survives simulated SW restart', async () => {
  const storage = createMemoryStorage();
  const ext1 = loadExtensionModules();
  const buf1 = ext1.transcriptBuffer.createTranscriptBuffer(storage);

  await buf1.upsertSession({
    clientSessionId: 'sess-A',
    platform: 'google_meet',
    projectName: 'Alpha',
    meetingTitle: 'Call A',
    consentConfirmed: true,
  });
  await buf1.upsertSession({
    clientSessionId: 'sess-B',
    platform: 'zoom',
    projectName: 'Beta',
    meetingTitle: 'Call B',
    consentConfirmed: true,
  });

  await buf1.enqueueCaption({
    captionId: 'sess-A:seq-1',
    clientSessionId: 'sess-A',
    platform: 'google_meet',
    speakerName: 'Priya',
    text: 'Alpha requirement one',
    sequenceNumber: 1,
    captureStatus: 'final',
  });
  await buf1.enqueueCaption({
    captionId: 'sess-B:seq-1',
    clientSessionId: 'sess-B',
    platform: 'zoom',
    speakerName: 'Alex',
    text: 'Beta requirement one',
    sequenceNumber: 1,
    captureStatus: 'final',
  });

  // Simulate service worker restart: fresh module instance reading same persisted storage
  const ext2 = loadExtensionModules();
  const buf2 = ext2.transcriptBuffer.createTranscriptBuffer(storage);

  const batchA = await buf2.getPendingBatch('sess-A');
  const batchB = await buf2.getPendingBatch('sess-B');
  assert.equal(batchA.length, 1);
  assert.equal(batchA[0].text, 'Alpha requirement one');
  assert.equal(batchB.length, 1);
  assert.equal(batchB[0].text, 'Beta requirement one');

  // Partial ACK only removes acknowledged IDs
  await buf2.acknowledgeCaptions('sess-A', ['sess-A:seq-1'], []);
  assert.equal(await buf2.getAllPendingCount('sess-A'), 0);
  assert.equal(await buf2.getAllPendingCount('sess-B'), 1);
});

test('SyncManager handles network failures with backoff, auth pause/resume, proactive token refresh, and partial batch failures', async () => {
  const storage = createMemoryStorage();
  const ext = loadExtensionModules();
  const buf = ext.transcriptBuffer.createTranscriptBuffer(storage);

  let currentToken = makeFakeJwt(300); // 5 minutes left -> triggers proactive refresh!
  const refreshedTokens: string[] = [];
  let failNetwork = true;
  let return401 = false;
  let refreshCalled = 0;

  await buf.upsertSession({
    clientSessionId: 'sess-sync-1',
    platform: 'google_meet',
    projectName: 'Storefront',
    meetingTitle: 'Sync Test',
    consentConfirmed: true,
  });
  await buf.enqueueCaption({
    captionId: 'c-1',
    clientSessionId: 'sess-sync-1',
    platform: 'google_meet',
    speakerName: 'Client',
    text: 'We need recurring billing support.',
    sequenceNumber: 1,
    captureStatus: 'final',
  });
  await buf.enqueueCaption({
    captionId: 'c-2',
    clientSessionId: 'sess-sync-1',
    platform: 'google_meet',
    speakerName: 'Client',
    text: 'Bad caption placeholder',
    sequenceNumber: 2,
    captureStatus: 'final',
  });

  const mockFetch = async (url: string, _init: any) => {
    if (failNetwork) {
      throw new Error('ECONNRESET');
    }
    if (url.endsWith('/api/auth/token')) {
      refreshCalled += 1;
      const next = makeFakeJwt(3600);
      return {
        ok: true,
        status: 200,
        json: async () => ({ token: next, expiresIn: 3600 }),
      };
    }
    if (return401) {
      return {
        ok: false,
        status: 401,
        json: async () => ({ error: 'Token expired.' }),
      };
    }
    if (url.endsWith('/api/meetings/sessions')) {
      return {
        ok: true,
        status: 201,
        json: async () => ({ meeting: { id: 88 }, created: true }),
      };
    }
    if (url.endsWith('/api/meetings/88/captions')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          meetingId: 88,
          acceptedCaptionIds: ['c-1'],
          alreadyExistingCaptionIds: [],
          rejectedCaptions: [{ captionId: 'c-2', reason: 'Rejected test item' }],
          lastSyncedAt: new Date().toISOString(),
        }),
      };
    }
    return { ok: false, status: 404, json: async () => ({ error: 'Not found' }) };
  };

  const syncMgr = ext.syncManager.createSyncManager({
    buffer: buf,
    fetchImpl: mockFetch,
    getCredentials: async () => ({
      baseUrl: 'http://localhost:3000',
      token: currentToken,
    }),
    saveRefreshedToken: async (next: string) => {
      currentToken = next;
      refreshedTokens.push(next);
    },
  });

  // 1. Network failure -> retains buffer & schedules backoff
  const resNetFail = await syncMgr.flushSession('sess-sync-1', { force: true });
  assert.equal(resNetFail.ok, false);
  assert.equal(resNetFail.syncState, 'retrying');
  assert.equal(await buf.getAllPendingCount('sess-sync-1'), 2);

  // 2. Auth failure -> pauses sync & retains buffer
  failNetwork = false;
  return401 = true;
  const resAuthFail = await syncMgr.flushSession('sess-sync-1', { force: true });
  assert.equal(resAuthFail.ok, false);
  assert.equal(resAuthFail.syncState, 'auth_required');
  assert.equal(syncMgr.isAuthPaused(), true);
  assert.equal(await buf.getAllPendingCount('sess-sync-1'), 2);
  assert.equal(refreshCalled, 1);
  assert.equal(refreshedTokens.length, 1);

  // 3. Recovery -> flushes batch, cleans acked & rejected items, updates backendMeetingId
  return401 = false;
  const resOk = await syncMgr.flushSession('sess-sync-1', { force: true });
  assert.equal(resOk.ok, true);
  assert.equal(resOk.meetingId, 88);
  assert.equal(await buf.getAllPendingCount('sess-sync-1'), 0);
});

// ============================================================================
// F. Long-Meeting High-Volume Stress Simulation (2-Hour Meeting)
// ============================================================================

test('Long meeting simulation (2,000 caption updates with frequent revisions) stays bounded and loses zero finalized turns', async () => {
  const storage = createMemoryStorage();
  const ext = loadExtensionModules();
  const buf = ext.transcriptBuffer.createTranscriptBuffer(storage);
  const body = createMockElement('body');
  const region = createMockElement('div', { role: 'region', 'aria-label': 'Captions' });
  body.appendChild(region);
  const doc = createMockDocument(body);

  let fakeNow = 1000000;
  const origNow = Date.now;
  Date.now = () => fakeNow;

  try {
    const mockWin = {
      location: { href: 'https://meet.google.com/long-call-test' },
      MutationObserver: class {
        observe() {}
        disconnect() {}
      },
      setTimeout: () => 1,
      clearTimeout: () => {},
      setInterval: () => 2,
      clearInterval: () => {},
    };

    const enqueuePromises: Promise<unknown>[] = [];
    const manager = ext.captionManager.createCaptionManager({
      doc,
      win: mockWin,
      onCaption: (cap: any) => {
        enqueuePromises.push(buf.enqueueCaption(cap));
      },
    });

    await buf.upsertSession({
      clientSessionId: 'sess-long-2h',
      platform: 'google_meet',
      projectName: 'Enterprise Portal',
      meetingTitle: '2-Hour Architecture Workshop',
      consentConfirmed: true,
    });

    manager.start(ext.adapters.google_meet, 'sess-long-2h');

    const totalTurns = 500;
    const revisionsPerTurn = 4; // 2,000 caption DOM updates
    for (let t = 0; t < totalTurns; t++) {
      region.children = [];
      const speakerName = t % 2 === 0 ? 'Client Lead' : 'Freelancer';
      const block = createMockElement('div', { id: `turn-${t}` });
      block.appendChild(createMockElement('img', { alt: speakerName }));
      block.appendChild(createMockElement('span', {}, speakerName));
      const bodyEl = createMockElement('div', {}, `Utterance ${t} part 1`);
      block.appendChild(bodyEl);
      region.appendChild(block);

      for (let r = 1; r <= revisionsPerTurn; r++) {
        bodyEl.textContent = `Utterance ${t} part ${r} with clear project detail`;
        fakeNow += 400;
        manager.processCaptions();
      }
      fakeNow += 2500; // exceed STABILIZE_MS
      manager.processCaptions();
    }

    manager.stop();
    await Promise.all(enqueuePromises);

    const queue = await buf.getPendingBatch('sess-long-2h', 1000, true);
    assert.equal(queue.length, totalTurns);
    assert.equal(queue[0].sequenceNumber, 1);
    assert.equal(queue[queue.length - 1].sequenceNumber, totalTurns);
    assert.ok(queue.every((q: any) => q.captureStatus === 'final'));
  } finally {
    Date.now = origNow;
  }
});

test('SyncManager enforces HTTPS on remote URLs and respects MAX_RETRIES unless force=true', async () => {
  const storage = createMemoryStorage();
  const ext = loadExtensionModules();
  const buf = ext.transcriptBuffer.createTranscriptBuffer(storage);

  await buf.upsertSession({
    clientSessionId: 'sess-sec-retry',
    platform: 'google_meet',
    projectName: 'Security Test',
    meetingTitle: 'HTTPS & Max Retries',
    consentConfirmed: true,
  });
  await buf.enqueueCaption({
    captionId: 'c-sec-1',
    clientSessionId: 'sess-sec-retry',
    platform: 'google_meet',
    speakerName: 'Client',
    text: 'Do not send over plain HTTP to remote hosts.',
    sequenceNumber: 1,
    captureStatus: 'final',
  });

  // 1. Plain http:// remote host must be rejected permanently without sending credentials
  let fetchCalls = 0;
  const insecureSync = ext.syncManager.createSyncManager({
    buffer: buf,
    fetchImpl: async () => {
      fetchCalls += 1;
      return { ok: true, status: 200, json: async () => ({}) };
    },
    getCredentials: async () => ({
      baseUrl: 'http://remote-example.com',
      token: makeFakeJwt(3600),
    }),
  });
  const insecureRes = await insecureSync.flushSession('sess-sec-retry', { force: true });
  assert.equal(insecureRes.ok, false);
  assert.equal(insecureRes.syncState, 'failed');
  assert.equal(fetchCalls, 0);

  // 2. MAX_RETRIES exhaustion stops automatic non-forced alarm retries, resumes on force=true
  await buf.upsertSession({
    clientSessionId: 'sess-sec-retry',
    retryCount: ext.constants.SYNC_CONFIG.MAX_RETRIES + 1,
    lifecycleState: 'failed',
    nextRetryAt: 0,
  });
  let retryCalls = 0;
  const retrySync = ext.syncManager.createSyncManager({
    buffer: buf,
    fetchImpl: async (url: string) => {
      retryCalls += 1;
      if (url.endsWith('/api/meetings/sessions')) {
        return { ok: true, status: 201, json: async () => ({ meeting: { id: 99 } }) };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          meetingId: 99,
          acceptedCaptionIds: ['c-sec-1'],
          alreadyExistingCaptionIds: [],
          rejectedCaptions: [],
        }),
      };
    },
    getCredentials: async () => ({
      baseUrl: 'https://briefready.example.com',
      token: makeFakeJwt(3600),
    }),
  });

  const skippedAlarm = await retrySync.flushSession('sess-sec-retry', { force: false });
  assert.equal(skippedAlarm.syncState, 'max_retries_exceeded');
  assert.equal(retryCalls, 0);

  const manualResume = await retrySync.flushSession('sess-sec-retry', { force: true });
  assert.equal(manualResume.ok, true);
  assert.equal(retryCalls, 2);
  assert.equal(await buf.getAllPendingCount('sess-sec-retry'), 0);
});
