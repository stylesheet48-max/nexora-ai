export const GENERATIVE_UI_LANGUAGES = [
  "html_app",
  "mermaid",
  "functionplot",
  "jsxgraph",
  "matter",
  "smiles",
  "tikz",
] as const;

export type GenerativeUiLanguage = (typeof GENERATIVE_UI_LANGUAGES)[number];

export function isGenerativeUiLanguage(
  language: string | null | undefined,
): language is GenerativeUiLanguage {
  const clean = (language ?? "").trim().toLowerCase();
  return (GENERATIVE_UI_LANGUAGES as readonly string[]).includes(clean);
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function wrapRenderDocument(bodyHtml: string, dark: boolean): string {
  const bg = dark ? "#121317" : "#ffffff";
  const fg = dark ? "#f3f4f6" : "#111827";
  const border = dark ? "#2a2d36" : "#e5e7eb";
  const muted = dark ? "#9ca3af" : "#6b7280";

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0" />
  <style>
    :root { --bg: ${bg}; --fg: ${fg}; --border: ${border}; --muted: ${muted}; --accent: #3b82f6; }
    * { box-sizing: border-box; }
    html, body { margin: 0; padding: 10px; background: var(--bg); color: var(--fg); font-family: system-ui, -apple-system, sans-serif; }
    canvas, svg { max-width: 100%; display: block; margin: 0 auto; }
    pre { white-space: pre-wrap; font-size: 12px; color: var(--muted); }
  </style>
</head>
<body>
  ${bodyHtml}
  <script>
    (function () {
      function reportHeight() {
        var h = Math.max(140, Math.min(620, document.documentElement.scrollHeight || 220));
        if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
          window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'resize', height: h }));
        }
      }
      window.addEventListener('load', reportHeight);
      setTimeout(reportHeight, 120);
      setTimeout(reportHeight, 600);
    })();
  </script>
</body>
</html>`;
}

/**
 * Generates self-contained interactive HTML for AntiGem `render-v1` chat blocks.
 * Works offline (built-in SVG/Canvas fallback plotters and diagram renderers)
 * with zero external CDN requirements.
 */
export function buildGenerativeUiHtml(input: {
  language: GenerativeUiLanguage;
  content: string;
  dark?: boolean;
}): string {
  const dark = input.dark === true;
  const raw = input.content.trim();

  if (input.language === "html_app") {
    if (/<html[\s>]/i.test(raw) || /<!doctype\s+html/i.test(raw)) {
      return raw;
    }
    return wrapRenderDocument(raw, dark);
  }

  if (input.language === "functionplot") {
    const safeJson = JSON.stringify(raw);
    return wrapRenderDocument(
      `<div id="title" style="font-weight:600;font-size:13px;margin-bottom:6px;text-align:center;"></div>
       <canvas id="plot" width="360" height="240" style="border:1px solid var(--border);border-radius:10px;"></canvas>
       <div id="err" style="font-size:12px;color:#ef4444;margin-top:6px;"></div>
       <script>
       (function () {
         try {
           var cfg = JSON.parse(${safeJson});
           if (cfg.title) document.getElementById('title').textContent = cfg.title;
           var canvas = document.getElementById('plot');
           var ctx = canvas.getContext('2d');
           var W = canvas.width, H = canvas.height;
           var xDom = (cfg.xAxis && cfg.xAxis.domain) || [-5, 5];
           var yDom = (cfg.yAxis && cfg.yAxis.domain) || [-5, 5];
           var xMin = xDom[0], xMax = xDom[1], yMin = yDom[0], yMax = yDom[1];
           var toPxX = function (x) { return ((x - xMin) / (xMax - xMin)) * W; };
           var toPxY = function (y) { return H - ((y - yMin) / (yMax - yMin)) * H; };

           ctx.strokeStyle = '${dark ? "#2e3340" : "#e5e7eb"}';
           ctx.lineWidth = 1;
           var ax = toPxX(0), ay = toPxY(0);
           if (ax >= 0 && ax <= W) { ctx.beginPath(); ctx.moveTo(ax, 0); ctx.lineTo(ax, H); ctx.stroke(); }
           if (ay >= 0 && ay <= H) { ctx.beginPath(); ctx.moveTo(0, ay); ctx.lineTo(W, ay); ctx.stroke(); }

           var colors = ['#3b82f6', '#ef4444', '#10b981', '#f59e0b'];
           var items = Array.isArray(cfg.data) ? cfg.data : [];
           items.forEach(function (item, idx) {
             if (!item || !item.fn) return;
             var expr = String(item.fn).replace(/\\^/g, '**');
             var fn = new Function('x', 'with (Math) { return (' + expr + '); }');
             ctx.strokeStyle = item.color || colors[idx % colors.length];
             ctx.lineWidth = 2;
             ctx.beginPath();
             var started = false;
             for (var px = 0; px <= W; px += 2) {
               var x = xMin + (px / W) * (xMax - xMin);
               var y = Number(fn(x));
               if (!isFinite(y) || Math.abs(y) > 1e6) { started = false; continue; }
               var py = toPxY(y);
               if (!started) { ctx.moveTo(px, py); started = true; } else ctx.lineTo(px, py);
             }
             ctx.stroke();
           });
         } catch (e) {
           document.getElementById('err').textContent = 'Plot parse note: ' + e.message;
         }
       })();
       </script>`,
      dark,
    );
  }

  if (input.language === "mermaid") {
    const safeSrc = JSON.stringify(raw);
    return wrapRenderDocument(
      `<div id="diagram"></div>
       <script>
       (function () {
         var lines = ${safeSrc}.split(/\\r?\\n/).map(function (l) { return l.trim(); }).filter(Boolean);
         var edges = [];
         lines.forEach(function (line) {
           var m = line.match(/^([A-Za-z0-9_]+)(?:\\[(.+?)\\]|\\((.+?)\\))?\\s*[-=.]+>\\s*(?:\\|(.+?)\\|\\s*)?([A-Za-z0-9_]+)(?:\\[(.+?)\\]|\\((.+?)\\))?/);
           if (m) edges.push({ from: m[2] || m[3] || m[1], label: m[4] || '', to: m[6] || m[7] || m[5] });
         });
         var root = document.getElementById('diagram');
         if (!edges.length) {
           var pre = document.createElement('pre');
           pre.textContent = ${safeSrc};
           root.appendChild(pre);
           return;
         }
         edges.forEach(function (e, i) {
           var row = document.createElement('div');
           row.style.cssText = 'display:flex;align-items:center;gap:8px;margin:6px 0;font-size:12px;';
           var a = '<span style="padding:6px 10px;border:1px solid var(--border);border-radius:8px;font-weight:600">' + e.from + '</span>';
           var arrow = '<span style="color:var(--muted)">' + (e.label ? '— ' + e.label + ' →' : '→') + '</span>';
           var b = '<span style="padding:6px 10px;border:1px solid var(--accent);border-radius:8px;font-weight:600">' + e.to + '</span>';
           row.innerHTML = a + arrow + b;
           root.appendChild(row);
         });
       })();
       </script>`,
      dark,
    );
  }

  return wrapRenderDocument(
    `<div style="font-size:12px;font-weight:600;margin-bottom:6px;color:var(--accent)">${escapeHtml(input.language.toUpperCase())} Widget Preview</div>
     <pre>${escapeHtml(raw)}</pre>`,
    dark,
  );
}
