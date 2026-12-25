/**
 * Shared in-page browser runtime (`window.__nexoraAiBrowser`) inspired by
 * AntiGem's `page-agent.js` v11 and `browser-api.mjs`.
 *
 * Kept ES5-safe with no unescaped backticks or template literals so it runs
 * cleanly inside `react-native-webview`'s `injectJavaScript` on Android.
 */
export const BRIDGE_SCRIPT = `(function () {
  if (window.__nexoraAiBrowser && window.__nexoraAiBrowser.version === 2) return;

  function post(payload) {
    try {
      var out = { src: 'nexoraAiBrowser' };
      for (var k in payload) out[k] = payload[k];
      if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
        window.ReactNativeWebView.postMessage(JSON.stringify(out));
      }
    } catch (_) {}
  }

  function norm(s) {
    return String(s == null ? '' : s).replace(/\\s+/g, ' ').trim();
  }

  function clip(s, max) {
    var clean = norm(s);
    return clean.length > max ? clean.slice(0, max - 1) + '…' : clean;
  }

  function safeStr(v) {
    if (typeof v === 'string') return v;
    try { return JSON.stringify(v); } catch (_) { return String(v); }
  }

  if (!window.__nexoraConsoleHooked) {
    window.__nexoraConsoleHooked = true;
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
  }

  if (!window.__nexoraNetworkHooked) {
    window.__nexoraNetworkHooked = true;
    function postNet(method, url, status, startAt, error) {
      var cleanUrl = String(url || '');
      if (!cleanUrl || cleanUrl.indexOf('data:') === 0 || cleanUrl.indexOf('blob:') === 0) return;
      post({
        kind: 'network',
        entry: {
          method: String(method || 'GET').toUpperCase(),
          url: cleanUrl.slice(0, 500),
          status: typeof status === 'number' ? status : 0,
          durationMs: Math.max(0, Date.now() - startAt),
          error: error ? String(error).slice(0, 200) : null,
          timestamp: Date.now()
        }
      });
    }

    if (typeof window.fetch === 'function') {
      var origFetch = window.fetch;
      window.fetch = function (input, init) {
        var started = Date.now();
        var reqUrl = typeof input === 'string' ? input : (input && input.url) || '';
        var method = (init && init.method) || (input && input.method) || 'GET';
        return origFetch.apply(this, arguments).then(
          function (res) {
            postNet(method, res.url || reqUrl, res.status, started, res.ok ? null : 'HTTP ' + res.status);
            return res;
          },
          function (err) {
            postNet(method, reqUrl, 0, started, (err && err.message) || 'Network error');
            throw err;
          }
        );
      };
    }

    if (typeof XMLHttpRequest !== 'undefined' && XMLHttpRequest.prototype) {
      var origOpen = XMLHttpRequest.prototype.open;
      var origSend = XMLHttpRequest.prototype.send;
      XMLHttpRequest.prototype.open = function (method, url) {
        this.__nexoraMeta = { method: method || 'GET', url: String(url || '') };
        return origOpen.apply(this, arguments);
      };
      XMLHttpRequest.prototype.send = function () {
        var self = this;
        var started = Date.now();
        var meta = self.__nexoraMeta || { method: 'GET', url: '' };
        function done() {
          postNet(
            meta.method,
            self.responseURL || meta.url,
            self.status || 0,
            started,
            self.status >= 400 || self.status === 0 ? ('HTTP ' + (self.status || '0')) : null
          );
        }
        self.addEventListener('load', done);
        self.addEventListener('error', function () {
          postNet(meta.method, meta.url, 0, started, 'XHR failed');
        });
        return origSend.apply(this, arguments);
      };
    }
  }

  var prevStore = window.__nexoraRefStore;
  var store = prevStore || {
    byRef: {},
    byEl: typeof WeakMap !== 'undefined' ? new WeakMap() : null,
    meta: {},
    next: 0
  };
  window.__nexoraRefStore = store;

  var SENSITIVE_AUTOCOMPLETE = /\\b(current-password|new-password|one-time-code|cc-number|cc-csc|cc-exp(-month|-year)?)\\b/;
  var TEXT_ELEMENTS = 'a,button,input,textarea,select,label,[role="button"],[role="link"],summary,option,td,th,h1,h2,h3,h4,h5,h6,li,p,span,div';
  var INTERACTIVE_SELECTOR = 'a[href],button,input:not([type=hidden]),select,textarea,summary,[contenteditable=""],[contenteditable=true],[role=button],[role=link],[role=checkbox],[role=radio],[role=switch],[role=tab],[role=menuitem],[role=option],[role=combobox],[role=textbox],[role=slider],[tabindex]:not([tabindex="-1"])';

  function visible(el) {
    if (!el || !el.getBoundingClientRect) return false;
    try {
      var style = getComputedStyle(el);
      if (style && (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0')) return false;
      var rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    } catch (_) {
      return false;
    }
  }

  function isSensitive(el) {
    if (!el) return false;
    var tag = String(el.tagName || '').toLowerCase();
    if (tag !== 'input' && tag !== 'textarea' && tag !== 'select') return false;
    var type = String(el.type || '').toLowerCase();
    if (type === 'password') return true;
    var ac = String((el.getAttribute && el.getAttribute('autocomplete')) || '').toLowerCase();
    return SENSITIVE_AUTOCOMPLETE.test(ac);
  }

  function label(el) {
    if (!el) return '';
    var aria = el.getAttribute && el.getAttribute('aria-label');
    if (aria) return norm(aria);
    if (el.id && document.querySelector) {
      try {
        var lblEl = document.querySelector('label[for="' + el.id.replace(/"/g, '') + '"]');
        if (lblEl && lblEl.innerText) return norm(lblEl.innerText);
      } catch (_) {}
    }
    if (isSensitive(el)) {
      return norm(el.placeholder || el.name || el.getAttribute('aria-label') || 'sensitive field');
    }
    return norm(el.innerText || el.value || el.placeholder || el.alt || (el.getAttribute && el.getAttribute('title')) || '');
  }

  function roleOf(el) {
    var explicit = el.getAttribute && el.getAttribute('role');
    if (explicit && explicit !== 'presentation' && explicit !== 'none') return explicit.split(/\\s+/)[0].toLowerCase();
    var tag = String(el.tagName || '').toLowerCase();
    if (tag === 'a' || tag === 'area') return el.hasAttribute('href') ? 'link' : 'generic';
    if (tag === 'button' || tag === 'summary') return 'button';
    if (tag === 'textarea') return 'textbox';
    if (tag === 'select') return (el.multiple || el.size > 1) ? 'listbox' : 'combobox';
    if (tag === 'input') {
      var t = String(el.type || 'text').toLowerCase();
      if (t === 'checkbox') return 'checkbox';
      if (t === 'radio') return 'radio';
      if (t === 'search') return 'searchbox';
      if (t === 'range') return 'slider';
      if (t === 'submit' || t === 'button' || t === 'reset') return 'button';
      return 'textbox';
    }
    if (/^h[1-6]$/.test(tag)) return 'heading';
    if (tag === 'nav') return 'navigation';
    if (tag === 'main') return 'main';
    if (tag === 'form') return 'form';
    return tag || 'element';
  }

  function getRef(el) {
    if (!el || el.nodeType !== 1) return null;
    if (store.byEl && store.byEl.has(el)) {
      var existing = store.byEl.get(el);
      if (store.byRef[existing] === el) return existing;
    }
    var id = 'ref_' + (++store.next);
    store.byRef[id] = el;
    if (store.byEl) store.byEl.set(el, id);
    store.meta[id] = {
      tag: String(el.tagName || '').toLowerCase(),
      role: roleOf(el),
      name: clip(label(el), 120)
    };
    return id;
  }

  /** Re-resolves a detached SPA element using its saved tag/role/name metadata. */
  function healRef(ref) {
    var m = store.meta[ref];
    if (!m || !m.tag) return null;
    var candidates = document.getElementsByTagName(m.tag);
    var matches = [];
    for (var i = 0; i < candidates.length && matches.length < 2; i += 1) {
      var el = candidates[i];
      if (!visible(el)) continue;
      if (roleOf(el) !== m.role) continue;
      if (clip(label(el), 120) !== m.name) continue;
      matches.push(el);
    }
    if (matches.length !== 1) return null;
    store.byRef[ref] = matches[0];
    if (store.byEl) store.byEl.set(matches[0], ref);
    return matches[0];
  }

  function findTarget(selector) {
    var raw = String(selector == null ? '' : selector).trim();
    if (/^ref_\\d+$/.test(raw)) {
      var direct = store.byRef[raw];
      if (direct && direct.isConnected) return direct;
      return healRef(raw);
    }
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

  function pressPoint(el) {
    var rects = el.getClientRects ? el.getClientRects() : [];
    var r = null;
    for (var i = 0; i < rects.length; i += 1) {
      if (rects[i].width > 0 && rects[i].height > 0) { r = rects[i]; break; }
    }
    if (!r) r = el.getBoundingClientRect();
    var vv = window.visualViewport;
    var ox = vv ? vv.offsetLeft : 0;
    var oy = vv ? vv.offsetTop : 0;
    var vw = vv ? vv.width : window.innerWidth;
    var vh = vv ? vv.height : window.innerHeight;
    var left = Math.max(r.left, ox);
    var right = Math.min(r.right, ox + vw);
    var top = Math.max(r.top, oy);
    var bottom = Math.min(r.bottom, oy + vh);
    return {
      cx: Math.round((left < right ? (left + right) : (r.left + r.right)) / 2),
      cy: Math.round((top < bottom ? (top + bottom) : (r.top + r.bottom)) / 2)
    };
  }

  function dispatchClickSequence(el) {
    var pt = pressPoint(el);
    var opts = { bubbles: true, cancelable: true, clientX: pt.cx, clientY: pt.cy, view: window };
    ['pointerdown', 'mousedown', 'pointerup', 'mouseup'].forEach(function (evName) {
      try {
        var Ctor = evName.indexOf('pointer') === 0 && typeof PointerEvent === 'function' ? PointerEvent : MouseEvent;
        el.dispatchEvent(new Ctor(evName, opts));
      } catch (_) {}
    });
    el.click();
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
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return;
    }
    if (tag === 'input' && (el.type === 'checkbox' || el.type === 'radio')) {
      el.checked = text === true || text === 'true' || text === '1';
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return;
    }
    if (el.isContentEditable) {
      el.innerText = String(text);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }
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

  window.__nexoraExtensions = window.__nexoraExtensions || {
    installed: {},
    browser: {
      tabs: {
        getCurrent: function () {
          return Promise.resolve({ url: location.href, title: document.title || '' });
        }
      },
      storage: {
        local: {
          get: function (k) {
            try { return Promise.resolve(JSON.parse(localStorage.getItem('__nexora_ext_' + k) || 'null')); } catch (_) { return Promise.resolve(null); }
          },
          set: function (k, v) {
            try { localStorage.setItem('__nexora_ext_' + k, JSON.stringify(v)); } catch (_) {}
            return Promise.resolve();
          }
        }
      }
    }
  };

  var api = {
    version: 2,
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
      try { dispatchClickSequence(el); } catch (e) { throw new Error('Could not click the element: ' + String((e && e.message) || e)); }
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
      var selector = onlyInteractive
        ? INTERACTIVE_SELECTOR
        : 'nav,main,form,dialog,a[href],button,input,textarea,select,h1,h2,h3,h4,p,li,[role="button"],[role="link"]';
      var nodes = root ? root.querySelectorAll(selector) : [];
      for (var i = 0; i < nodes.length && count < 320; i += 1) {
        var el = nodes[i];
        if (!visible(el)) continue;
        var ref = getRef(el);
        var r = roleOf(el);
        var lbl = clip(label(el), 120);
        var extra = '';
        if (el.tagName === 'A' && el.getAttribute('href')) extra += ' href="' + el.getAttribute('href').slice(0, 120) + '"';
        if ((el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') && el.value) {
          extra += isSensitive(el) ? ' value="[redacted]"' : ' value="' + clip(el.value, 80) + '"';
        }
        if (el.checked === true) extra += ' (checked)';
        if (el.getAttribute && el.getAttribute('aria-selected') === 'true') extra += ' (selected)';
        if (el.disabled) extra += ' (disabled)';
        var landmark = el.closest && el.closest('nav,main,form,dialog,aside,header,footer');
        var indent = landmark && landmark !== el ? '  ' : '';
        lines.push(indent + r + ' "' + lbl.replace(/"/g, "'") + '" [' + ref + ']' + extra);
        count += 1;
      }
      var tree = lines.join('\\n').slice(0, maxChars);
      return { url: location.href, title: norm(document.title) || null, tree: tree, refCount: count };
    },
    find: function (query) {
      var q = norm(query).toLowerCase();
      var scored = [];
      var nodes = document.querySelectorAll(INTERACTIVE_SELECTOR + ',h1,h2,h3,p,span');
      for (var i = 0; i < nodes.length; i += 1) {
        var el = nodes[i];
        if (!visible(el)) continue;
        var lbl = label(el);
        if (!lbl) continue;
        var low = lbl.toLowerCase();
        var score = 0;
        if (!q) score = 1;
        else if (low === q) score = 4;
        else if (low.indexOf(q) === 0) score = 3;
        else if (low.indexOf(' ' + q) !== -1) score = 2;
        else if (low.indexOf(q) !== -1) score = 1;
        if (score === 0) continue;
        var ref = getRef(el);
        scored.push({
          score: score,
          item: {
            ref: ref,
            role: roleOf(el),
            label: clip(lbl, 120),
            selectorHint: el.id ? ('#' + el.id) : ref
          }
        });
      }
      scored.sort(function (a, b) { return b.score - a.score; });
      return {
        url: location.href,
        title: norm(document.title) || null,
        matches: scored.slice(0, 25).map(function (s) { return s.item; })
      };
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
    runExtension: function (name, code) {
      var fn = new Function('browser', 'chrome', String(code || ''));
      var ctx = window.__nexoraExtensions.browser;
      var val = fn(ctx, ctx);
      if (name) window.__nexoraExtensions.installed[String(name)] = true;
      return Promise.resolve(val).then(function (resolved) {
        return { url: location.href, title: norm(document.title) || null, extension: name || 'userscript', value: resolved === undefined ? null : resolved };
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
      if (cmd.kind === 'runExtension') return api.runExtension(cmd.name, cmd.code);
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
  window.__antigemAgent = api;
  post({ kind: 'boot', url: location.href, title: norm(document.title) || null });
})();`;
