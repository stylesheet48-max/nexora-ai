import { useCallback, useEffect, useRef, useState } from "react";
import { PixelRatio, Platform, View } from "react-native";
import WebView, { type WebViewMessageEvent } from "react-native-webview";

import {
  BROWSER_CAPTURE_TIMEOUT_MS,
  BROWSER_HISTORY_SETTLE_MS,
  BROWSER_MAX_SLICES,
  BROWSER_SETTLE_MS,
  browserCommandBudgetMs,
  browserCommandTimeoutError,
  browserLoadTimeoutError,
  closeBrowserTab,
  createBrowserTab,
  getBrowserTab,
  getBrowserTabSnapshot,
  getBrowserViewport,
  setBrowserLockState,
  subscribeBrowser,
  subscribeBrowserTabs,
  subscribeBrowserViewport,
  switchBrowserTab,
  updateBrowserTab,
  type BrowserCommand,
  type BrowserCommandResult,
  type BrowserCommandWithResult,
  type BrowserConsoleEntry,
  type BrowserTab,
  type BrowserViewMode,
  type BrowserViewportRect,
} from "@/modules/preview/browser-session";
import { captureViewToTmpFile, isBlankCapture } from "@/modules/preview/view-shot";

const VIEWPORT_WIDTH = 1280;
const VIEWPORT_HEIGHT = 800;
const OVERVIEW_MIN_ZOOM = 0.22;
const ZOOM_SETTLE_MS = 1_000;
const SLICE_SETTLE_MS = 1_000;
const NAV_BOOT_WINDOW_MS = 2_500;
const MAX_CAPTURE_WIDTH_PX = 1568;
const MAX_CONSOLE_ENTRIES = 120;

const DESKTOP_USER_AGENT =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

/**
 * In-page bridge (no backticks or `${}`). Installs `window.__nexoraAiBrowser`
 * on every document, assigns stable `ref_N` IDs for `read_page` / `find` /
 * `form_input` / `computer`, captures console logs, and executes commands.
 */
const BRIDGE_SCRIPT = `(function () {
  if (window.__nexoraAiBrowser) return;
  function post(payload) {
    try {
      var out = { src: 'nexoraAiBrowser' };
      for (var k in payload) out[k] = payload[k];
      if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
        window.ReactNativeWebView.postMessage(JSON.stringify(out));
      }
    } catch (_) {}
  }
  function norm(s) { return String(s == null ? '' : s).replace(/\\s+/g, ' ').trim(); }
  function safeStr(v) {
    if (typeof v === 'string') return v;
    try { return JSON.stringify(v); } catch (_) { return String(v); }
  }
  ['log', 'warn', 'error'].forEach(function (level) {
    var orig = console[level];
    console[level] = function () {
      try {
        var parts = [];
        for (var i = 0; i < arguments.length; i += 1) parts.push(safeStr(arguments[i]));
        post({ kind: 'console', level: level, message: parts.join(' ').slice(0, 1000) });
      } catch (_) {}
      if (orig) return orig.apply(console, arguments);
    };
  });
  window.addEventListener('error', function (ev) {
    post({ kind: 'console', level: 'error', message: String((ev && ev.message) || 'Script error') });
  });
  window.addEventListener('unhandledrejection', function (ev) {
    post({ kind: 'console', level: 'error', message: 'Unhandled rejection: ' + safeStr(ev && ev.reason) });
  });

  var refToEl = {};
  var elToRef = typeof WeakMap !== 'undefined' ? new WeakMap() : null;
  var refSeq = 0;
  function getRef(el) {
    if (!el || el.nodeType !== 1) return null;
    if (elToRef && elToRef.has(el)) return elToRef.get(el);
    var id = 'ref_' + (++refSeq);
    refToEl[id] = el;
    if (elToRef) elToRef.set(el, id);
    return id;
  }

  var TEXT_ELEMENTS = 'a,button,input,textarea,select,label,[role="button"],[role="link"],summary,option,td,th,h1,h2,h3,h4,h5,h6,li,p,span,div';
  var INTERACTIVE_SELECTOR = 'a[href],button,input,textarea,select,summary,[role="button"],[role="link"],[role="checkbox"],[role="radio"],[role="tab"],[contenteditable="true"]';

  function visible(el) {
    if (!el || !el.getBoundingClientRect) return false;
    var style = getComputedStyle(el);
    if (style && (style.display === 'none' || style.visibility === 'hidden')) return false;
    var rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }
  function label(el) {
    return norm(
      (el.getAttribute && el.getAttribute('aria-label')) ||
      el.innerText ||
      el.value ||
      el.placeholder ||
      el.alt ||
      ''
    );
  }
  function roleOf(el) {
    var explicit = el.getAttribute && el.getAttribute('role');
    if (explicit) return explicit;
    var tag = String(el.tagName || '').toLowerCase();
    if (tag === 'a') return 'link';
    if (tag === 'button') return 'button';
    if (tag === 'textarea') return 'textbox';
    if (tag === 'select') return 'combobox';
    if (tag === 'input') {
      var t = String(el.type || 'text').toLowerCase();
      if (t === 'checkbox') return 'checkbox';
      if (t === 'radio') return 'radio';
      if (t === 'submit' || t === 'button') return 'button';
      return 'textbox';
    }
    if (/^h[1-6]$/.test(tag)) return 'heading';
    return tag || 'element';
  }
  function findTarget(selector) {
    var raw = String(selector == null ? '' : selector).trim();
    if (/^ref_\\d+$/.test(raw) && refToEl[raw]) return refToEl[raw];
    if (raw.indexOf('text=') === 0) {
      var lowered = norm(raw.slice(5)).toLowerCase();
      var nodes = document.querySelectorAll(TEXT_ELEMENTS);
      var i;
      for (i = 0; i < nodes.length; i += 1) {
        if (!visible(nodes[i]) || !label(nodes[i])) continue;
        if (label(nodes[i]).toLowerCase() === lowered) return nodes[i];
      }
      for (i = 0; i < nodes.length; i += 1) {
        if (!visible(nodes[i]) || !label(nodes[i])) continue;
        if (label(nodes[i]).toLowerCase().indexOf(lowered) !== -1) return nodes[i];
      }
      return null;
    }
    return document.querySelector(raw);
  }
  function targetHeading(el) {
    var node = el;
    while (node && node !== document.body) {
      if (/^H[1-6]$/.test(node.tagName || '')) return label(node);
      node = node.parentElement;
    }
    return null;
  }
  function setValue(el, text) {
    var tag = String(el.tagName || '').toLowerCase();
    if (tag === 'select') {
      el.value = String(text);
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return;
    }
    if (tag === 'input' && (el.type === 'checkbox' || el.type === 'radio')) {
      el.checked = text === true || text === 'true' || text === '1';
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return;
    }
    if (el.isContentEditable) { el.innerText = String(text); return; }
    var proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    var desc = Object.getOwnPropertyDescriptor(proto, 'value');
    if (desc && desc.set) desc.set.call(el, String(text)); else el.value = String(text);
    ['input', 'change'].forEach(function (name) {
      try { el.dispatchEvent(new Event(name, { bubbles: true })); } catch (_) {}
    });
  }
  function submitKeyboard(target) {
    ['keydown', 'keypress', 'keyup'].forEach(function (name) {
      try {
        target.dispatchEvent(new KeyboardEvent(name, { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true }));
      } catch (_) {}
    });
  }
  function collectLinks(limit) {
    var out = [];
    var seen = {};
    var nodes = document.querySelectorAll('a[href]');
    for (var i = 0; i < nodes.length && out.length < limit; i += 1) {
      var href = nodes[i].getAttribute('href');
      if (!href || href.indexOf('javascript:') === 0) continue;
      try { href = new URL(href, location.href).toString(); } catch (_) {}
      if (seen[href]) continue;
      seen[href] = true;
      out.push({ href: href, text: norm(nodes[i].innerText) });
    }
    return out;
  }
  function dims() {
    var doc = document.documentElement;
    return {
      url: location.href,
      title: norm(document.title) || null,
      heading: null,
      innerH: window.innerHeight,
      innerW: window.innerWidth,
      contentH: Math.max(doc.scrollHeight, document.body ? document.body.scrollHeight : 0),
      scrollY: window.scrollY,
      zoom: parseFloat(getComputedStyle(doc).zoom || '1')
    };
  }
  function afterPaint(fn) {
    requestAnimationFrame(function () { requestAnimationFrame(fn); });
  }
  var state = function () {
    return { url: location.href, title: norm(document.title) || null, heading: null };
  };
  var api = {
    state: state,
    scroll: function (opts) {
      if (opts && typeof opts.top === 'number') window.scrollTo(0, opts.top);
      else if (opts && typeof opts.dy === 'number') window.scrollBy(0, opts.dy);
      else if (opts && opts.direction) {
        var amount = Math.max(1, Number(opts.amount || 3)) * 180;
        var dx = opts.direction === 'left' ? -amount : opts.direction === 'right' ? amount : 0;
        var dy = opts.direction === 'up' ? -amount : opts.direction === 'down' ? amount : 0;
        window.scrollBy(dx, dy);
      } else window.scrollBy(0, window.innerHeight * 0.9);
      return new Promise(function (resolve) {
        afterPaint(function () {
          var d = dims();
          resolve({ url: location.href, title: norm(document.title) || null, heading: null, top: Math.round(d.scrollY), pageHeight: d.contentH, innerH: d.innerH });
        });
      });
    },
    scrollToRef: function (ref) {
      var el = findTarget(ref);
      if (!el) throw new Error('Element ' + ref + ' not found.');
      el.scrollIntoView({ block: 'center', behavior: 'instant' });
      return { url: location.href, title: norm(document.title) || null };
    },
    click: function (selector, coord) {
      var el = null;
      if (coord && Array.isArray(coord) && coord.length === 2) {
        el = document.elementFromPoint(coord[0], coord[1]);
      } else {
        el = findTarget(selector);
      }
      if (!el) throw new Error('No element matched ' + JSON.stringify(String(selector || coord)) + ' on this page.');
      try { el.scrollIntoView({ block: 'center', behavior: 'instant' }); } catch (_) { try { el.scrollIntoView(); } catch (_2) {} }
      try { el.focus({ preventScroll: true }); } catch (_) {}
      try { el.click(); } catch (e) { throw new Error('Could not click the element: ' + String((e && e.message) || e)); }
      return { url: location.href, title: norm(document.title) || null, heading: targetHeading(el), clicked: label(el) || String(el.tagName || '').toLowerCase() };
    },
    type: function (selector, text, submit) {
      var el = selector ? findTarget(selector) : document.activeElement;
      if (!el) throw new Error('No field matched ' + JSON.stringify(String(selector)) + ' on this page.');
      try { el.scrollIntoView({ block: 'center', behavior: 'instant' }); } catch (_) { try { el.scrollIntoView(); } catch (_2) {} }
      try { el.focus({ preventScroll: true }); } catch (_) {}
      setValue(el, text == null ? '' : String(text));
      var didSubmit = false;
      if (submit) {
        didSubmit = true;
        var form = el.form || (el.closest ? el.closest('form') : null);
        if (form) {
          try { form.requestSubmit ? form.requestSubmit() : form.submit(); } catch (_) { submitKeyboard(el); }
        } else submitKeyboard(el);
      }
      return new Promise(function (resolve) {
        setTimeout(function () {
          resolve({ url: location.href, title: norm(document.title) || null, heading: targetHeading(el), clicked: null, submit: !!didSubmit });
        }, 250);
      });
    },
    key: function (text) {
      var target = document.activeElement || document.body;
      var keys = String(text || '').split(/\\s+/).filter(Boolean);
      keys.forEach(function (k) {
        ['keydown', 'keypress', 'keyup'].forEach(function (ev) {
          try { target.dispatchEvent(new KeyboardEvent(ev, { key: k, code: k, bubbles: true, cancelable: true })); } catch (_) {}
        });
        if (k === 'Enter' && target && target.form) {
          try { target.form.requestSubmit ? target.form.requestSubmit() : target.form.submit(); } catch (_) {}
        }
      });
      return { url: location.href, title: norm(document.title) || null };
    },
    formInput: function (ref, value) {
      var el = findTarget(ref);
      if (!el) throw new Error('Form element ' + JSON.stringify(String(ref)) + ' not found.');
      try { el.scrollIntoView({ block: 'center', behavior: 'instant' }); } catch (_) {}
      try { el.focus({ preventScroll: true }); } catch (_) {}
      setValue(el, value);
      return { url: location.href, title: norm(document.title) || null, ref: ref, updated: true };
    },
    readPage: function (opts) {
      var root = (opts && opts.refId && findTarget(opts.refId)) || document.body || document.documentElement;
      var onlyInteractive = !opts || opts.filter !== 'all';
      var maxChars = (opts && opts.maxChars) || 32000;
      var lines = [];
      var count = 0;
      var nodes = root ? root.querySelectorAll(onlyInteractive ? INTERACTIVE_SELECTOR : 'a,button,input,textarea,select,h1,h2,h3,h4,p,li,[role="button"],[role="link"]') : [];
      for (var i = 0; i < nodes.length && count < 300; i += 1) {
        var el = nodes[i];
        if (!visible(el)) continue;
        var ref = getRef(el);
        var r = roleOf(el);
        var lbl = label(el).slice(0, 120);
        var extra = '';
        if (el.tagName === 'A' && el.getAttribute('href')) extra += ' href="' + el.getAttribute('href').slice(0, 120) + '"';
        if ((el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') && el.value) extra += ' value="' + norm(el.value).slice(0, 80) + '"';
        if (el.disabled) extra += ' (disabled)';
        lines.push(r + ' "' + lbl.replace(/"/g, "'") + '" [' + ref + ']' + extra);
        count += 1;
      }
      var tree = lines.join('\\n').slice(0, maxChars);
      return { url: location.href, title: norm(document.title) || null, tree: tree, refCount: count };
    },
    find: function (query) {
      var q = norm(query).toLowerCase();
      var matches = [];
      var nodes = document.querySelectorAll(INTERACTIVE_SELECTOR + ',h1,h2,h3,p,span');
      for (var i = 0; i < nodes.length && matches.length < 25; i += 1) {
        var el = nodes[i];
        if (!visible(el)) continue;
        var lbl = label(el);
        if (!lbl) continue;
        if (!q || lbl.toLowerCase().indexOf(q) !== -1) {
          var ref = getRef(el);
          matches.push({
            ref: ref,
            role: roleOf(el),
            label: lbl.slice(0, 120),
            selectorHint: el.id ? ('#' + el.id) : ref
          });
        }
      }
      return { url: location.href, title: norm(document.title) || null, matches: matches };
    },
    getPageText: function (format, limit) {
      var maxChars = limit || 32000;
      if (format === 'links') {
        var links = collectLinks(100);
        var mdLinks = links.map(function (l) { return '- [' + (l.text || l.href) + '](' + l.href + ')'; }).join('\\n');
        return { url: location.href, title: norm(document.title) || null, format: 'links', content: mdLinks.slice(0, maxChars) };
      }
      if (format === 'markdown') {
        var out = [];
        var blocks = document.querySelectorAll('h1,h2,h3,h4,p,li,pre,blockquote');
        for (var i = 0; i < blocks.length; i += 1) {
          var b = blocks[i];
          if (!visible(b)) continue;
          var t = norm(b.innerText);
          if (!t) continue;
          var tag = String(b.tagName || '').toUpperCase();
          if (tag === 'H1') out.push('# ' + t);
          else if (tag === 'H2') out.push('## ' + t);
          else if (tag === 'H3') out.push('### ' + t);
          else if (tag === 'H4') out.push('#### ' + t);
          else if (tag === 'LI') out.push('- ' + t);
          else if (tag === 'PRE') out.push('\`\`\`\\n' + b.innerText + '\\n\`\`\`');
          else out.push(t);
        }
        var joined = out.join('\\n\\n');
        if (!joined) joined = norm(document.body ? document.body.innerText : '');
        return { url: location.href, title: norm(document.title) || null, format: 'markdown', content: joined.slice(0, maxChars) };
      }
      var text = '';
      try { text = norm(document.body ? document.body.innerText : document.documentElement.innerText); } catch (_) {}
      return { url: location.href, title: norm(document.title) || null, format: 'text', content: text.slice(0, maxChars) };
    },
    evalJs: function (code) {
      var fn = new Function(String(code || ''));
      var val = fn();
      return Promise.resolve(val).then(function (resolved) {
        return { url: location.href, title: norm(document.title) || null, value: resolved === undefined ? null : resolved };
      });
    },
    read: function (limit) {
      var text = '';
      try { text = norm(document.body ? document.body.innerText : document.documentElement.innerText); } catch (_) {}
      return { url: location.href, title: norm(document.title) || null, heading: null, text: text.slice(0, limit || 12000), links: collectLinks(60) };
    },
    dims: function () { return dims(); },
    zoom: function (scale) {
      var doc = document.documentElement;
      doc.style.zoom = String(scale);
      try { if (document.body) document.body.style.zoom = String(scale); } catch (_) {}
      return new Promise(function (resolve) {
        setTimeout(function () {
          window.scrollTo(0, 0);
          afterPaint(function () { resolve(dims()); });
        }, 60);
      });
    },
    resetZoom: function () {
      var doc = document.documentElement;
      doc.style.zoom = '';
      try { if (document.body) document.body.style.zoom = ''; } catch (_) {}
      return new Promise(function (resolve) {
        setTimeout(function () { afterPaint(function () { resolve(dims()); }); }, 60);
      });
    },
    setDesktopViewport: function (desktop) {
      var meta = document.querySelector('meta[name="viewport"]');
      if (!meta && document.head) {
        meta = document.createElement('meta');
        meta.setAttribute('name', 'viewport');
        document.head.appendChild(meta);
      }
      if (meta) {
        meta.setAttribute('content', desktop ? 'width=1280, initial-scale=0.35' : 'width=device-width, initial-scale=1.0');
      }
      return { url: location.href, title: norm(document.title) || null };
    }
  };
  api.run = function (requestId, json) {
    var cmd;
    try { cmd = JSON.parse(json); } catch (e) {
      post({ requestId: requestId, status: 'error', message: 'Malformed browser command.' });
      return;
    }
    Promise.resolve().then(function () {
      if (cmd.kind === 'navigate') { location.replace(cmd.url); return { url: cmd.url, title: null, heading: null, navigated: true }; }
      if (cmd.kind === 'back') { history.back(); return { url: location.href, title: null, heading: null, navigated: true }; }
      if (cmd.kind === 'forward') { history.forward(); return { url: location.href, title: null, heading: null, navigated: true }; }
      if (cmd.kind === 'reload') { location.reload(); return { url: location.href, title: null, heading: null, navigated: true }; }
      if (cmd.kind === 'scroll') return api.scroll(cmd);
      if (cmd.kind === 'scrollToRef') return api.scrollToRef(cmd.ref);
      if (cmd.kind === 'click') return api.click(cmd.selector, cmd.coordinate);
      if (cmd.kind === 'type') return api.type(cmd.selector, cmd.text, cmd.submit);
      if (cmd.kind === 'key') return api.key(cmd.text);
      if (cmd.kind === 'formInput') return api.formInput(cmd.ref, cmd.value);
      if (cmd.kind === 'readPage') return api.readPage(cmd);
      if (cmd.kind === 'find') return api.find(cmd.query);
      if (cmd.kind === 'getPageText') return api.getPageText(cmd.format, cmd.limit);
      if (cmd.kind === 'evalJs') return api.evalJs(cmd.code);
      if (cmd.kind === 'read') return api.read(cmd.limit);
      if (cmd.kind === 'state') return state();
      if (cmd.kind === 'dims') return api.dims();
      if (cmd.kind === 'zoom') return api.zoom(cmd.scale);
      if (cmd.kind === 'resetZoom') return api.resetZoom();
      if (cmd.kind === 'setDesktopViewport') return api.setDesktopViewport(cmd.desktop);
      throw new Error('Unknown browser command: ' + String(cmd && cmd.kind));
    }).then(function (result) {
      post({ requestId: requestId, status: 'ok', result: result });
    }, function (error) {
      post({ requestId: requestId, status: 'error', message: String((error && error.message) || error) });
    });
  };
  window.__nexoraAiBrowser = api;
  post({ kind: 'boot', url: location.href, title: norm(document.title) || null });
})();`;

type PageResult = {
  url?: unknown;
  title?: unknown;
  heading?: unknown;
  clicked?: unknown;
  text?: unknown;
  links?: unknown;
  top?: unknown;
  pageHeight?: unknown;
  innerH?: unknown;
  contentH?: unknown;
  scrollY?: unknown;
  navigated?: unknown;
  tree?: unknown;
  refCount?: unknown;
  matches?: unknown;
  format?: unknown;
  content?: unknown;
  ref?: unknown;
  updated?: unknown;
  value?: unknown;
};

type BridgeMessage =
  | { type: "boot"; url: string; title: string | null }
  | { type: "console"; level: "log" | "warn" | "error"; message: string }
  | { type: "command"; requestId: number; status: "ok"; result: PageResult }
  | { type: "command"; requestId: number; status: "error"; message: string };

function parseBridgeMessage(data: string): BridgeMessage | null {
  try {
    const parsed = JSON.parse(data) as Record<string, unknown>;
    if (parsed.src !== "nexoraAiBrowser") return null;
    if (parsed.kind === "boot" && typeof parsed.url === "string") {
      return {
        type: "boot",
        url: parsed.url,
        title: typeof parsed.title === "string" ? parsed.title : null,
      };
    }
    if (parsed.kind === "console" && typeof parsed.message === "string") {
      const lvl =
        parsed.level === "error" || parsed.level === "warn" ? parsed.level : "log";
      return { type: "console", level: lvl, message: parsed.message };
    }
    if (typeof parsed.requestId !== "number") return null;
    if (parsed.status === "ok") {
      return {
        type: "command",
        requestId: parsed.requestId,
        status: "ok",
        result: (parsed.result ?? {}) as PageResult,
      };
    }
    if (parsed.status === "error") {
      return {
        type: "command",
        requestId: parsed.requestId,
        status: "error",
        message: String(parsed.message ?? "Command failed."),
      };
    }
    return null;
  } catch {
    return null;
  }
}

const text = (value: unknown): string | null =>
  typeof value === "string" ? value : null;
const num = (value: unknown, fallback: number): number =>
  typeof value === "number" && Number.isFinite(value) ? value : fallback;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Owns the persistent multi-tab WebViews behind both the interactive `browser`
 * toolset (`browser_mcp`) and the user-facing Chrome-style Browser screen.
 * Mounted once in the root layout so tabs, history, cookies, and logins persist.
 */
export function BrowserHost() {
  const active = Platform.OS === "android";

  const [pending, setPending] = useState<BrowserCommandWithResult[]>([]);
  const [running, setRunning] = useState(false);
  const [tabSnapshot, setTabSnapshot] = useState(() => getBrowserTabSnapshot());
  const [viewport, setViewport] = useState<BrowserViewportRect>(() =>
    getBrowserViewport(),
  );
  const [initialUrls, setInitialUrls] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      getBrowserTabSnapshot().tabs.map((tab) => [tab.id, tab.url]),
    ),
  );

  const webViewRefs = useRef<Record<string, WebView | null>>({});
  const captureHostRefs = useRef<Record<string, View | null>>({});
  const hostSizesRef = useRef<Record<string, { width: number; height: number }>>(
    {},
  );
  const consoleLogsRef = useRef<Record<string, BrowserConsoleEntry[]>>({});
  const bootWaitersRef = useRef<
    Record<string, Set<(boot: { url: string; title: string | null }) => void>>
  >({});
  const commandWaitersRef = useRef<
    Map<number, (message: BridgeMessage) => void>
  >(new Map());
  const jobRef = useRef<BrowserCommandWithResult | null>(null);
  const settledRef = useRef<WeakSet<BrowserCommandWithResult>>(new WeakSet());
  const abortCleanupRef = useRef<(() => void) | null>(null);
  const guardTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const requestIdRef = useRef(0);

  useEffect(() => {
    return subscribeBrowserTabs((snap) => {
      setTabSnapshot(snap);
      setInitialUrls((prev) => {
        let changed = false;
        const next = { ...prev };
        const alive = new Set(snap.tabs.map((t) => t.id));
        for (const tab of snap.tabs) {
          if (!(tab.id in next)) {
            next[tab.id] = tab.url;
            changed = true;
          }
        }
        for (const key of Object.keys(next)) {
          if (!alive.has(key)) {
            delete next[key];
            delete webViewRefs.current[key];
            delete captureHostRefs.current[key];
            delete consoleLogsRef.current[key];
            delete bootWaitersRef.current[key];
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    });
  }, []);

  useEffect(() => {
    return subscribeBrowserViewport(setViewport);
  }, []);

  const settle = useCallback(
    (
      job: BrowserCommandWithResult,
      outcome:
        | { type: "resolve"; result: BrowserCommandResult }
        | { type: "reject"; error: Error },
    ) => {
      if (settledRef.current.has(job)) return;
      settledRef.current.add(job);
      if (outcome.type === "resolve") job.resolve(outcome.result);
      else job.reject(outcome.error);
    },
    [],
  );

  const clearGuardTimer = useCallback(() => {
    if (guardTimerRef.current) {
      clearTimeout(guardTimerRef.current);
      guardTimerRef.current = null;
    }
  }, []);

  const finishJob = useCallback(() => {
    abortCleanupRef.current?.();
    abortCleanupRef.current = null;
    clearGuardTimer();
    jobRef.current = null;
    setRunning(false);
  }, [clearGuardTimer]);

  const stopActive = useCallback(
    (error: Error) => {
      const job = jobRef.current;
      if (job) settle(job, { type: "reject", error });
      finishJob();
    },
    [finishJob, settle],
  );

  const nextBoot = useCallback(
    (tabId: string) =>
      new Promise<{ url: string; title: string | null }>((resolve) => {
        if (!bootWaitersRef.current[tabId]) {
          bootWaitersRef.current[tabId] = new Set();
        }
        bootWaitersRef.current[tabId].add(resolve);
      }),
    [],
  );

  const nextBootWithin = useCallback(
    (tabId: string, windowMs: number) =>
      Promise.race([nextBoot(tabId), delay(windowMs).then(() => null)]),
    [nextBoot],
  );

  const postCommand = useCallback(
    (tabId: string, command: Record<string, unknown>): Promise<PageResult> => {
      const webView = webViewRefs.current[tabId];
      if (!webView) {
        return Promise.reject(new Error(`Browser tab "${tabId}" view is not mounted yet.`));
      }
      const requestId = ++requestIdRef.current;
      return new Promise<PageResult>((resolve, reject) => {
        commandWaitersRef.current.set(requestId, (message) => {
          commandWaitersRef.current.delete(requestId);
          if (message.type !== "command") return;
          if (message.status === "ok") resolve(message.result);
          else reject(new Error(message.message));
        });
        webView.injectJavaScript(
          `window.__nexoraAiBrowser ? window.__nexoraAiBrowser.run(${requestId}, ${JSON.stringify(
            JSON.stringify(command),
          )}) : window.ReactNativeWebView && window.ReactNativeWebView.postMessage(JSON.stringify({ src: 'nexoraAiBrowser', requestId: ${requestId}, status: 'error', message: 'The browser bridge is not running on this page.' }));`,
        );
      });
    },
    [],
  );

  const finalState = useCallback(
    async (tabId: string): Promise<PageResult> =>
      postCommand(tabId, { kind: "state" }),
    [postCommand],
  );

  const navigateBySource = useCallback((tabId: string, url: string) => {
    setInitialUrls((prev) => ({ ...prev, [tabId]: url }));
    updateBrowserTab(tabId, { url, isLoading: true });
  }, []);

  const installBridge = useCallback((tabId: string) => {
    webViewRefs.current[tabId]?.injectJavaScript(BRIDGE_SCRIPT);
  }, []);

  const beginNav = useCallback(
    async (
      tabId: string,
      kind: "navigate" | "back" | "forward" | "reload",
      url?: string,
    ): Promise<PageResult> => {
      try {
        await postCommand(
          tabId,
          kind === "navigate" ? { kind: "navigate", url } : { kind },
        );
      } catch {
        if (kind === "navigate" && url) {
          navigateBySource(tabId, url);
        } else if (kind === "back") {
          webViewRefs.current[tabId]?.goBack();
        } else if (kind === "forward") {
          webViewRefs.current[tabId]?.goForward();
        } else if (kind === "reload") {
          webViewRefs.current[tabId]?.reload();
        }
      }
      if (kind === "back" || kind === "forward") {
        const booted = await nextBootWithin(tabId, BROWSER_HISTORY_SETTLE_MS);
        if (booted) await delay(BROWSER_SETTLE_MS);
        else await delay(SLICE_SETTLE_MS);
      } else {
        await nextBootWithin(tabId, BROWSER_PAGE_LOAD_TIMEOUT_MS);
        await delay(BROWSER_SETTLE_MS);
      }
      return finalState(tabId);
    },
    [finalState, navigateBySource, nextBootWithin, postCommand],
  );

  const beginMaybeNav = useCallback(
    async (
      tabId: string,
      selector: string | undefined,
      textToType: string | undefined,
      submit: boolean,
      coordinate?: [number, number],
    ): Promise<PageResult> => {
      const result = await postCommand(
        tabId,
        textToType === undefined
          ? { kind: "click", selector, coordinate }
          : { kind: "type", selector, text: textToType, submit },
      );
      const fresh = await nextBootWithin(tabId, NAV_BOOT_WINDOW_MS);
      if (fresh) await delay(BROWSER_SETTLE_MS);
      else await delay(SLICE_SETTLE_MS);
      const state = await finalState(tabId);
      return {
        ...result,
        url: text(state.url) ?? text(result.url),
        title: text(state.title) ?? text(result.title),
      };
    },
    [finalState, nextBootWithin, postCommand],
  );

  const capturePage = useCallback(
    async (tabId: string, what: string): Promise<{ uri: string; ms: number }> => {
      const hostView = captureHostRefs.current[tabId];
      if (!hostView) throw new Error("The browser view is gone.");
      const size = hostSizesRef.current[tabId] ?? {
        width: VIEWPORT_WIDTH,
        height: VIEWPORT_HEIGHT,
      };
      const startedAt = Date.now();
      let uri: string;
      try {
        uri = await captureViewToTmpFile(
          { current: hostView },
          captureOptions(size),
          what,
        );
      } catch (error) {
        throw new Error(
          `${what} failed: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
      const ms = Date.now() - startedAt;
      if (isBlankCapture(uri)) {
        throw new Error(
          `${what} produced an empty image — the page did not paint. Reload the page, wait for it to settle, and try again.`,
        );
      }
      return { uri, ms };
    },
    [],
  );

  const captureFullPage = useCallback(
    async (
      tabId: string,
      fullPage: boolean,
      maxSlices: number,
      deadline: number,
    ): Promise<BrowserCommandResult> => {
      const d = await postCommand(tabId, { kind: "dims" });
      const innerH = num(d.innerH, VIEWPORT_HEIGHT);
      const contentH = Math.max(1, num(d.contentH, VIEWPORT_HEIGHT));

      const shots: { uri: string; top: number }[] = [];
      let overview: { uri: string; truncated: boolean } | null = null;
      let note: string | null = null;
      let sliceCostMs = BROWSER_CAPTURE_TIMEOUT_MS;

      if (!fullPage) {
        const shot = await capturePage(tabId, "Page capture");
        shots.push({ uri: shot.uri, top: Math.round(num(d.scrollY, 0)) });
        return {
          kind: "screenshot",
          tabId,
          fullPage: false,
          pageHeight: Math.round(contentH),
          truncated: false,
          shots,
          overview: null,
          note: null,
          url: text(d.url) ?? "",
          title: text(d.title) ?? null,
        };
      }

      if (contentH <= innerH * 1.05) {
        await postCommand(tabId, { kind: "scroll", top: 0 });
        await delay(SLICE_SETTLE_MS);
        const shot = await capturePage(tabId, "Full-page capture");
        shots.push({ uri: shot.uri, top: 0 });
        return {
          kind: "screenshot",
          tabId,
          fullPage: true,
          pageHeight: Math.round(contentH),
          truncated: false,
          shots,
          overview: null,
          note: null,
          url: text(d.url) ?? "",
          title: text(d.title) ?? null,
        };
      }

      const zoom = Math.max(
        OVERVIEW_MIN_ZOOM,
        Math.min(1, VIEWPORT_HEIGHT / contentH),
      );
      if (zoom < 1) {
        const after = await postCommand(tabId, { kind: "zoom", scale: zoom });
        const zoomedH = num(after.contentH, contentH);
        if (zoomedH < contentH * (zoom + 0.25) && zoomedH > innerH * 0.5) {
          await delay(ZOOM_SETTLE_MS);
          const shot = await capturePage(tabId, "Full-page capture");
          overview = {
            uri: shot.uri,
            truncated: zoomedH > VIEWPORT_HEIGHT * 1.02,
          };
        }
        await postCommand(tabId, { kind: "resetZoom" });
        await delay(ZOOM_SETTLE_MS);
      }

      const step = Math.max(1, Math.floor(innerH));
      const totalSlices = Math.ceil(contentH / step);
      const budget = Math.max(1, Math.min(maxSlices, BROWSER_MAX_SLICES));
      const count = Math.min(totalSlices, budget);
      for (let i = 0; i < count; i += 1) {
        if (Date.now() + sliceCostMs > deadline) {
          note =
            `Captured ${shots.length} of ${count} slices before the time budget ran out — ` +
            `each slice rasterizes and encodes a full viewport.`;
          break;
        }
        const top = i * step;
        await postCommand(tabId, { kind: "scroll", top });
        await delay(SLICE_SETTLE_MS);
        const shot = await capturePage(tabId, "Full-page capture");
        shots.push({ uri: shot.uri, top });
        sliceCostMs = shot.ms + SLICE_SETTLE_MS + 500;
      }

      return {
        kind: "screenshot",
        tabId,
        fullPage: true,
        pageHeight: Math.round(contentH),
        truncated: totalSlices > count || note !== null,
        shots,
        overview,
        note:
          note ??
          (totalSlices > count
            ? `The page is taller than the slice budget (${Math.round(contentH)}px captured as top slices).`
            : null),
        url: text(d.url) ?? "",
        title: text(d.title) ?? null,
      };
    },
    [capturePage, postCommand],
  );

  const execute = useCallback(
    async (
      command: BrowserCommand,
      deadline: number,
    ): Promise<BrowserCommandResult> => {
      switch (command.kind) {
        case "list_tabs": {
          const snap = getBrowserTabSnapshot();
          return {
            kind: "list_tabs",
            tabs: snap.tabs,
            activeTabId: snap.activeTabId,
          };
        }
        case "switch_tab": {
          const tab = switchBrowserTab(command.tabId);
          return {
            kind: "switch_tab",
            activeTabId: tab.id,
            tab,
          };
        }
        case "close_tab": {
          const closed = closeBrowserTab(command.tabId);
          return {
            kind: "close_tab",
            ...closed,
          };
        }
        case "set_view_mode": {
          const tab = getBrowserTab(command.tabId);
          updateBrowserTab(tab.id, { viewMode: command.mode });
          await postCommand(tab.id, {
            kind: "setDesktopViewport",
            desktop: command.mode === "desktop",
          }).catch(() => {});
          return {
            kind: "set_view_mode",
            tabId: tab.id,
            mode: command.mode,
            url: tab.url,
            title: tab.title,
          };
        }
        case "lock": {
          const id = setBrowserLockState(command.locked, command.tabId);
          return {
            kind: "lock",
            locked: command.locked,
            tabId: id,
          };
        }
        case "open_url": {
          let targetTab: BrowserTab;
          if (command.newTab) {
            targetTab = createBrowserTab({
              url: command.url,
              viewMode: command.mode ?? "mobile",
              activate: true,
            });
            // Allow React to mount the new tab WebView before awaiting load.
            await delay(250);
            await nextBootWithin(targetTab.id, BROWSER_PAGE_LOAD_TIMEOUT_MS);
            await delay(BROWSER_SETTLE_MS);
            const state = await finalState(targetTab.id).catch(() => ({
              url: targetTab.url,
              title: targetTab.title,
            }));
            const fresh = getBrowserTab(targetTab.id);
            return {
              kind: "open_url",
              tabId: fresh.id,
              url: text(state.url) ?? fresh.url,
              title: text(state.title) ?? fresh.title,
              tab: fresh,
            };
          }
          targetTab = getBrowserTab(command.tabId);
          if (command.mode && command.mode !== targetTab.viewMode) {
            updateBrowserTab(targetTab.id, { viewMode: command.mode });
          }
          const state = await beginNav(targetTab.id, "navigate", command.url);
          const fresh = getBrowserTab(targetTab.id);
          return {
            kind: "open_url",
            tabId: fresh.id,
            url: text(state.url) ?? command.url,
            title: text(state.title) ?? fresh.title,
            tab: fresh,
          };
        }
        case "navigate": {
          const tab = getBrowserTab(command.tabId);
          const state = await beginNav(tab.id, "navigate", command.url);
          return {
            kind: "navigate",
            tabId: tab.id,
            url: text(state.url) ?? command.url,
            title: text(state.title) ?? null,
          };
        }
        case "back": {
          const tab = getBrowserTab(command.tabId);
          const state = await beginNav(tab.id, "back");
          return {
            kind: "back",
            tabId: tab.id,
            url: text(state.url) ?? "",
            title: text(state.title) ?? null,
          };
        }
        case "forward": {
          const tab = getBrowserTab(command.tabId);
          const state = await beginNav(tab.id, "forward");
          return {
            kind: "forward",
            tabId: tab.id,
            url: text(state.url) ?? "",
            title: text(state.title) ?? null,
          };
        }
        case "reload": {
          const tab = getBrowserTab(command.tabId);
          const state = await beginNav(tab.id, "reload");
          return {
            kind: "reload",
            tabId: tab.id,
            url: text(state.url) ?? "",
            title: text(state.title) ?? null,
          };
        }
        case "click": {
          const tab = getBrowserTab(command.tabId);
          const merged = await beginMaybeNav(tab.id, command.selector, undefined, false);
          return {
            kind: "click",
            tabId: tab.id,
            url: text(merged.url) ?? "",
            title: text(merged.title) ?? null,
            heading: text(merged.heading) ?? null,
          };
        }
        case "type": {
          const tab = getBrowserTab(command.tabId);
          const merged = await beginMaybeNav(
            tab.id,
            command.selector,
            command.text,
            command.submit === true,
          );
          return {
            kind: "type",
            tabId: tab.id,
            url: text(merged.url) ?? "",
            title: text(merged.title) ?? null,
            heading: text(merged.heading) ?? null,
            submit: command.submit === true,
          };
        }
        case "scroll": {
          const tab = getBrowserTab(command.tabId);
          const result = await postCommand(tab.id, {
            kind: "scroll",
            top: command.top,
            dy: command.dy,
          });
          return {
            kind: "scroll",
            tabId: tab.id,
            url: text(result.url) ?? "",
            title: text(result.title) ?? null,
            top: num(result.top, 0),
          };
        }
        case "read": {
          const tab = getBrowserTab(command.tabId);
          const result = await postCommand(tab.id, { kind: "read" });
          const links = Array.isArray(result.links)
            ? result.links.filter(
                (item): item is { href: string; text: string } =>
                  typeof (item as { href?: unknown })?.href === "string",
              )
            : [];
          return {
            kind: "read",
            tabId: tab.id,
            url: text(result.url) ?? "",
            title: text(result.title) ?? null,
            text: text(result.text) ?? "",
            links,
          };
        }
        case "read_page": {
          const tab = getBrowserTab(command.tabId);
          const result = await postCommand(tab.id, {
            kind: "readPage",
            filter: command.filter ?? "interactive",
            refId: command.refId,
            maxChars: command.maxChars,
          });
          return {
            kind: "read_page",
            tabId: tab.id,
            url: text(result.url) ?? tab.url,
            title: text(result.title) ?? tab.title,
            tree: text(result.tree) ?? "",
            refCount: num(result.refCount, 0),
          };
        }
        case "find": {
          const tab = getBrowserTab(command.tabId);
          const result = await postCommand(tab.id, {
            kind: "find",
            query: command.query,
          });
          const matches = Array.isArray(result.matches)
            ? result.matches.filter(
                (m): m is { ref: string; role: string; label: string; selectorHint: string } =>
                  typeof (m as { ref?: unknown })?.ref === "string",
              )
            : [];
          return {
            kind: "find",
            tabId: tab.id,
            url: text(result.url) ?? tab.url,
            title: text(result.title) ?? tab.title,
            matches,
          };
        }
        case "get_page_text": {
          const tab = getBrowserTab(command.tabId);
          const format = command.format ?? "text";
          const result = await postCommand(tab.id, {
            kind: "getPageText",
            format,
            limit: command.maxChars,
          });
          return {
            kind: "get_page_text",
            tabId: tab.id,
            url: text(result.url) ?? tab.url,
            title: text(result.title) ?? tab.title,
            format,
            content: text(result.content) ?? "",
          };
        }
        case "form_input": {
          const tab = getBrowserTab(command.tabId);
          const result = await postCommand(tab.id, {
            kind: "formInput",
            ref: command.ref,
            value: command.value,
          });
          return {
            kind: "form_input",
            tabId: tab.id,
            url: text(result.url) ?? tab.url,
            title: text(result.title) ?? tab.title,
            ref: command.ref,
            updated: result.updated === true,
          };
        }
        case "eval_js": {
          const tab = getBrowserTab(command.tabId);
          const result = await postCommand(tab.id, {
            kind: "evalJs",
            code: command.code,
          });
          return {
            kind: "eval_js",
            tabId: tab.id,
            url: text(result.url) ?? tab.url,
            title: text(result.title) ?? tab.title,
            value: result.value ?? null,
          };
        }
        case "get_console_logs": {
          const tab = getBrowserTab(command.tabId);
          const entries = consoleLogsRef.current[tab.id] ?? [];
          const limit = Math.max(1, Math.min(command.limit ?? 50, MAX_CONSOLE_ENTRIES));
          return {
            kind: "get_console_logs",
            tabId: tab.id,
            url: tab.url,
            title: tab.title,
            logs: entries.slice(-limit),
          };
        }
        case "computer": {
          const tab = getBrowserTab(command.tabId);
          if (command.action === "screenshot") {
            const shot = await captureFullPage(tab.id, false, 1, deadline);
            if (shot.kind !== "screenshot") throw new Error("Unexpected screenshot output.");
            return {
              kind: "computer",
              tabId: tab.id,
              action: "screenshot",
              url: shot.url,
              title: shot.title,
              detail: "Captured current tab viewport.",
              screenshot: shot,
            };
          }
          if (command.action === "wait") {
            const ms = Math.min(10_000, Math.max(100, (command.duration ?? 1) * 1000));
            await delay(ms);
            const state = await finalState(tab.id).catch(() => ({ url: tab.url, title: tab.title }));
            return {
              kind: "computer",
              tabId: tab.id,
              action: "wait",
              url: text(state.url) ?? tab.url,
              title: text(state.title) ?? tab.title,
              detail: `Waited ${ms}ms.`,
            };
          }
          if (command.action === "scroll") {
            const result = await postCommand(tab.id, {
              kind: "scroll",
              direction: command.scrollDirection ?? "down",
              amount: command.scrollAmount ?? 3,
            });
            return {
              kind: "computer",
              tabId: tab.id,
              action: "scroll",
              url: text(result.url) ?? tab.url,
              title: text(result.title) ?? tab.title,
              detail: `Scrolled ${command.scrollDirection ?? "down"} at ${num(result.top, 0)}px.`,
            };
          }
          if (command.action === "scroll_to") {
            const result = await postCommand(tab.id, {
              kind: "scrollToRef",
              ref: command.ref,
            });
            return {
              kind: "computer",
              tabId: tab.id,
              action: "scroll_to",
              url: text(result.url) ?? tab.url,
              title: text(result.title) ?? tab.title,
              detail: `Scrolled ${command.ref ?? ""} into view.`,
            };
          }
          if (command.action === "type") {
            const merged = await beginMaybeNav(
              tab.id,
              command.ref,
              command.text ?? "",
              false,
            );
            return {
              kind: "computer",
              tabId: tab.id,
              action: "type",
              url: text(merged.url) ?? tab.url,
              title: text(merged.title) ?? tab.title,
              detail: `Typed into ${command.ref ?? "focused element"}.`,
            };
          }
          if (command.action === "key") {
            const result = await postCommand(tab.id, {
              kind: "key",
              text: command.text ?? "Enter",
            });
            return {
              kind: "computer",
              tabId: tab.id,
              action: "key",
              url: text(result.url) ?? tab.url,
              title: text(result.title) ?? tab.title,
              detail: `Pressed key(s): ${command.text ?? "Enter"}.`,
            };
          }
          const merged = await beginMaybeNav(
            tab.id,
            command.ref,
            undefined,
            false,
            command.coordinate,
          );
          return {
            kind: "computer",
            tabId: tab.id,
            action: command.action,
            url: text(merged.url) ?? tab.url,
            title: text(merged.title) ?? tab.title,
            detail: `Clicked ${text(merged.clicked) ?? command.ref ?? "target"}.`,
          };
        }
        case "screenshot": {
          const tab = getBrowserTab(command.tabId);
          return captureFullPage(
            tab.id,
            command.fullPage === true,
            command.maxSlices ?? BROWSER_MAX_SLICES,
            deadline,
          );
        }
      }
    },
    [beginMaybeNav, beginNav, captureFullPage, finalState, nextBootWithin, postCommand],
  );

  const runJob = useCallback(
    (job: BrowserCommandWithResult) => {
      jobRef.current = job;
      setRunning(true);

      const targetTabId =
        "tabId" in job.command && job.command.tabId
          ? job.command.tabId
          : getBrowserTab().id;
      installBridge(targetTabId);

      if (job.signal) {
        const onAbort = () => stopActive(new Error("Browser command was cancelled."));
        job.signal.addEventListener("abort", onAbort);
        abortCleanupRef.current = () =>
          job.signal?.removeEventListener("abort", onAbort);
      }

      const budget = browserCommandBudgetMs(job.command);
      const deadline = Date.now() + budget;
      guardTimerRef.current = setTimeout(() => {
        stopActive(
          job.command.kind === "navigate" ||
            job.command.kind === "open_url" ||
            job.command.kind === "reload"
            ? browserLoadTimeoutError(job.command)
            : browserCommandTimeoutError(job.command),
        );
      }, budget + BROWSER_CAPTURE_TIMEOUT_MS);

      void (async () => {
        try {
          const result = await execute(job.command, deadline);
          if (jobRef.current !== job) return;
          settle(job, { type: "resolve", result });
          finishJob();
        } catch (error) {
          if (jobRef.current !== job) return;
          stopActive(error instanceof Error ? error : new Error(String(error)));
        }
      })();
    },
    [execute, finishJob, installBridge, settle, stopActive],
  );

  useEffect(() => {
    if (running || pending.length === 0) return;
    const [next, ...rest] = pending;
    setPending(rest);
    if (next.signal?.aborted) {
      settle(next, {
        type: "reject",
        error: new Error("Browser command was cancelled."),
      });
      return;
    }
    runJob(next);
  }, [pending, runJob, running, settle]);

  useEffect(() => {
    if (!active) return;
    return subscribeBrowser((job) => {
      setPending((current) => [...current, job]);
    });
  }, [active]);

  useEffect(() => {
    return () => {
      const inFlight = jobRef.current;
      if (inFlight) {
        settle(inFlight, {
          type: "reject",
          error: new Error("The interactive browser was shut down."),
        });
      }
      abortCleanupRef.current?.();
      abortCleanupRef.current = null;
      clearGuardTimer();
    };
  }, [clearGuardTimer, settle]);

  const handleLoadEnd = useCallback((tabId: string) => {
    const tab = getBrowserTab(tabId);
    webViewRefs.current[tabId]?.injectJavaScript(
      "window.__nexoraAiBrowser || " + BRIDGE_SCRIPT,
    );
    if (tab.viewMode === "desktop") {
      webViewRefs.current[tabId]?.injectJavaScript(
        "window.__nexoraAiBrowser && window.__nexoraAiBrowser.setDesktopViewport(true);",
      );
    }
    updateBrowserTab(tabId, { isLoading: false });
  }, []);

  const handleMessage = useCallback(
    (tabId: string, event: WebViewMessageEvent) => {
      const message = parseBridgeMessage(event.nativeEvent.data);
      if (!message) return;
      if (message.type === "boot") {
        updateBrowserTab(tabId, {
          url: message.url,
          title: message.title,
          isLoading: false,
        });
        const waiters = [...(bootWaitersRef.current[tabId] ?? [])];
        bootWaitersRef.current[tabId]?.clear();
        for (const waiter of waiters) {
          waiter({ url: message.url, title: message.title });
        }
        return;
      }
      if (message.type === "console") {
        const list = consoleLogsRef.current[tabId] ?? [];
        const entry: BrowserConsoleEntry = {
          level: message.level,
          message: message.message,
          timestamp: Date.now(),
        };
        const updated = [...list.slice(-(MAX_CONSOLE_ENTRIES - 1)), entry];
        consoleLogsRef.current[tabId] = updated;
        if (message.level === "error") {
          const tab = getBrowserTab(tabId);
          updateBrowserTab(tabId, { consoleErrors: tab.consoleErrors + 1 });
        }
        return;
      }
      const waiter = commandWaitersRef.current.get(message.requestId);
      if (waiter) waiter(message);
    },
    [],
  );

  const handleRenderProcessGone = useCallback(
    (tabId: string, event: { nativeEvent: { didCrash?: boolean } }) => {
      updateBrowserTab(tabId, { isLoading: false });
      stopActive(
        new Error(
          event.nativeEvent.didCrash === true
            ? "Browser command failed: the page renderer crashed."
            : "Browser command failed: the page renderer was killed.",
        ),
      );
    },
    [stopActive],
  );

  const handleWebViewError = useCallback(
    (tabId: string) => {
      const tab = getBrowserTab(tabId);
      updateBrowserTab(tabId, {
        isLoading: false,
        networkErrors: tab.networkErrors + 1,
      });
      stopActive(
        new Error(
          "Browser command failed: the page could not load. Check the URL and try fetchPage for the raw text.",
        ),
      );
    },
    [stopActive],
  );

  if (!active) return null;

  const isVisible =
    viewport.visible && viewport.width > 0 && viewport.height > 0;
  const activeTab = getBrowserTab(tabSnapshot.activeTabId);

  return (
    <View
      pointerEvents={
        !isVisible ? "none" : activeTab.lockedByAgent ? "none" : "box-none"
      }
      style={
        isVisible
          ? {
              backgroundColor: "#ffffff",
              height: viewport.height,
              left: viewport.left,
              opacity: 1,
              position: "absolute",
              top: viewport.top,
              width: viewport.width,
              zIndex: 20,
              elevation: 20,
              overflow: "hidden",
              borderRadius: 16,
            }
          : {
              backgroundColor: "#ffffff",
              height: VIEWPORT_HEIGHT,
              left: 0,
              opacity: 0.01,
              position: "absolute",
              top: 0,
              width: VIEWPORT_WIDTH,
              zIndex: -1,
            }
      }
    >
      {tabSnapshot.tabs.map((tab) => {
        const isCurrent = tab.id === tabSnapshot.activeTabId;
        const desktop = tab.viewMode === "desktop";
        return (
          <View
            key={tab.id}
            collapsable={false}
            onLayout={(event) => {
              const { width, height } = event.nativeEvent.layout;
              hostSizesRef.current[tab.id] = { width, height };
            }}
            pointerEvents={
              isVisible && isCurrent && !tab.lockedByAgent ? "auto" : "none"
            }
            ref={(el) => {
              captureHostRefs.current[tab.id] = el;
            }}
            style={{
              bottom: 0,
              left: 0,
              opacity: isCurrent ? 1 : 0,
              position: "absolute",
              right: 0,
              top: 0,
              zIndex: isCurrent ? 2 : 0,
            }}
          >
            <WebView
              ref={(el) => {
                webViewRefs.current[tab.id] = el;
              }}
              androidLayerType="software"
              injectedJavaScript={BRIDGE_SCRIPT}
              onError={() => handleWebViewError(tab.id)}
              onLoadEnd={() => handleLoadEnd(tab.id)}
              onLoadStart={() => updateBrowserTab(tab.id, { isLoading: true })}
              onMessage={(event) => handleMessage(tab.id, event)}
              onNavigationStateChange={(navState) => {
                updateBrowserTab(tab.id, {
                  url: navState.url || tab.url,
                  title: navState.title || tab.title,
                  canGoBack: navState.canGoBack,
                  canGoForward: navState.canGoForward,
                  isLoading: navState.loading,
                });
              }}
              onRenderProcessGone={(event) =>
                handleRenderProcessGone(tab.id, event)
              }
              originWhitelist={["http://*", "https://*", "about:*"]}
              setSupportMultipleWindows={false}
              source={{ uri: initialUrls[tab.id] ?? tab.url ?? "about:blank" }}
              style={{ backgroundColor: "#ffffff", flex: 1 }}
              userAgent={desktop ? DESKTOP_USER_AGENT : undefined}
            />
          </View>
        );
      })}
    </View>
  );
}

function resolveNavCommand(command: BrowserCommand): Record<string, unknown> {
  if (command.kind === "navigate") return { kind: "navigate", url: command.url };
  if (command.kind === "reload") return { kind: "reload" };
  return { kind: "back" };
}

function captureOptions(size: { width: number; height: number }) {
  const base = {
    format: "png" as const,
    quality: 1,
    result: "tmpfile" as const,
  };
  const pixelWidth = Math.round(size.width * PixelRatio.get());
  const pixelHeight = Math.round(size.height * PixelRatio.get());
  if (pixelWidth <= 0 || pixelHeight <= 0 || pixelWidth <= MAX_CAPTURE_WIDTH_PX) {
    return base;
  }
  const scale = MAX_CAPTURE_WIDTH_PX / pixelWidth;
  return {
    ...base,
    width: Math.round(pixelWidth * scale),
    height: Math.round(pixelHeight * scale),
  };
}
