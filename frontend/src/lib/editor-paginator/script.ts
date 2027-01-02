// The editor's live DOM paginator. Runs inside the WebView and walks
// the editable body to insert "— page break —" dividers, running
// headers, per-page footnote blocks, and respects section pills for
// numbering style, reset, running-header text and mid-doc density.
//
// This is a WebView-only module: the exported function returns a JS
// source string to inject via `editorRef.current.injectJavascript(...)`.
// It never touches React state directly.
//
// Publisher V5 features honoured here:
//   • Section pills (data-mee-cmd="section") — switch numbering style,
//     optionally reset the page counter, and optionally set a new
//     running-header title.
//   • Running-header pills (data-mee-cmd="header") — change the header
//     text for every subsequent page break marker.
//   • Footnote references (data-mee-cmd="footnote") — collected per
//     page and rendered as an ordered list before the divider.
//   • Density pills (data-mee-cmd="density") — wrap subsequent blocks
//     in a density scope class so font-size/line-height update until
//     the next density pill.
//
// Design: the walk is single-pass and idempotent. Before each run we
// strip every marker and header/footnote block it previously injected
// so repeat runs produce the same result.

export interface PaginatorOptions {
  /** Page height in CSS pixels at 96 dpi (letter ≈ 1056). */
  pageHeight: number;
  /** Page width in CSS pixels at 96 dpi (letter 816). */
  pageWidth: number;
  /** When true, body gets `mee-width-lock` class for WYSIWYG line wrap. */
  widthLock: boolean;
}

export function buildPaginatorScript(opts: PaginatorOptions): string {
  const { pageHeight, pageWidth, widthLock } = opts;
  return `(() => {
    try {
      var body = document.body;
      if (!body) return;

      body.classList.add('mee-pages-on');
      body.style.setProperty('--mee-page-h', ${pageHeight} + 'px');
      body.style.setProperty('--mee-page-w', ${pageWidth} + 'px');
      if (${widthLock ? "true" : "false"}) body.classList.add('mee-width-lock');
      else body.classList.remove('mee-width-lock');

      // Walk the writing itself. In pell the paragraphs live inside
      // .pell-content, so walking document.body saw one giant child and
      // long documents never got their page gaps.
      body = document.querySelector('.pell-content') || document.body;

      // -------- 1. Cleanup injected view-only nodes from prior runs.
      body.querySelectorAll('.mee-page-break-marker').forEach(function(n){
        n.parentNode && n.parentNode.removeChild(n);
      });
      body.querySelectorAll('.mee-running-header').forEach(function(n){
        n.parentNode && n.parentNode.removeChild(n);
      });
      body.querySelectorAll('.mee-footnotes').forEach(function(n){
        n.parentNode && n.parentNode.removeChild(n);
      });

      // Undo previous table splits so we re-split against untouched content.
      var contins = body.querySelectorAll('table[data-mee-split-continuation]');
      contins.forEach(function(ct){
        var originId = ct.getAttribute('data-mee-split-continuation');
        var origin = originId
          ? body.querySelector('table[data-mee-split-origin="' + originId + '"]')
          : null;
        if (origin) {
          var originBody = origin.querySelector('tbody') || origin;
          var ctBody = ct.querySelector('tbody') || ct;
          while (ctBody.firstChild) originBody.appendChild(ctBody.firstChild);
        } else {
          // Its first part is gone: keep these rows as their own table.
          ct.removeAttribute('data-mee-split-continuation');
          ct.removeAttribute('contenteditable');
          return;
        }
        ct.parentNode && ct.parentNode.removeChild(ct);
      });
      body.querySelectorAll('table[data-mee-split-origin]').forEach(function(t){
        t.removeAttribute('data-mee-split-origin');
      });

      // Unwrap existing density scope wrappers (we'll re-wrap).
      body.querySelectorAll('[data-mee-density-scope]').forEach(function(wrap){
        var parent = wrap.parentNode;
        if (!parent) return;
        while (wrap.firstChild) parent.insertBefore(wrap.firstChild, wrap);
        parent.removeChild(wrap);
      });
      // Strip any density tagging we applied to the writer's blocks in
      // the previous run so we start fresh.
      body.querySelectorAll('[data-mee-density-tagged]').forEach(function(el){
        var tag = el.getAttribute('data-mee-density-tagged');
        if (tag) el.classList.remove(tag);
        el.removeAttribute('data-mee-density-tagged');
      });

      // -------- 2. Walk block-level children and track Publisher state.

      // Renumber all footnote refs so [1][2][3] stay sequential as the
      // writer edits. Store (text, number, elem) for lookup later.
      var allFootnotes = Array.prototype.slice.call(
        body.querySelectorAll('[data-mee-cmd="footnote"]')
      );
      var fnLookup = new Map();
      allFootnotes.forEach(function(el, i){
        var n = i + 1;
        el.textContent = String(n);
        el.setAttribute('data-mee-num', String(n));
        fnLookup.set(el, { num: n, text: el.getAttribute('data-mee-text') || '' });
      });

      var NUMBERING = { '1': 'decimal', 'i': 'lowerRoman', 'I': 'upperRoman',
                        'a': 'lowerAlpha', 'A': 'upperAlpha' };
      function romanize(n, upper) {
        var map = [['M',1000],['CM',900],['D',500],['CD',400],['C',100],
                   ['XC',90],['L',50],['XL',40],['X',10],['IX',9],['V',5],
                   ['IV',4],['I',1]];
        var out = '';
        for (var k=0;k<map.length;k++) {
          while (n >= map[k][1]) { out += map[k][0]; n -= map[k][1]; }
        }
        return upper ? out : out.toLowerCase();
      }
      function alphaize(n, upper) {
        var out = '';
        while (n > 0) {
          var r = (n - 1) % 26;
          out = String.fromCharCode(65 + r) + out;
          n = Math.floor((n - 1) / 26);
        }
        return upper ? out : out.toLowerCase();
      }
      function formatPage(n, style) {
        switch (style) {
          case 'i': return romanize(n, false);
          case 'I': return romanize(n, true);
          case 'a': return alphaize(n, false);
          case 'A': return alphaize(n, true);
          default: return String(n);
        }
      }

      var pageStyle = '1';        // active numbering style
      var pageInSection = 1;      // current page number within section
      var runningHeader = '';     // active running header string
      var densityClass = '';      // active density scope class name

      function mkMarker() {
        var m = document.createElement('div');
        m.className = 'mee-page-break-marker';
        m.setAttribute('contenteditable','false');
        var head = document.createElement('span');
        head.className = 'mee-pg-head';
        head.textContent = runningHeader || '— page break —';
        var num = document.createElement('span');
        num.className = 'mee-pg-num';
        num.textContent = 'PAGE ' + formatPage(pageInSection, pageStyle);
        m.appendChild(head);
        m.appendChild(num);
        pageInSection += 1;
        return m;
      }
      function mkRunningHeader() {
        if (!runningHeader) return null;
        var h = document.createElement('div');
        h.className = 'mee-running-header';
        h.setAttribute('contenteditable','false');
        h.textContent = runningHeader;
        return h;
      }
      function mkFootnoteBlock(entries) {
        if (!entries || entries.length === 0) return null;
        var wrap = document.createElement('div');
        wrap.className = 'mee-footnotes';
        wrap.setAttribute('contenteditable','false');
        var ol = document.createElement('ol');
        entries.forEach(function(e){
          var li = document.createElement('li');
          li.setAttribute('value', String(e.num));
          li.textContent = e.text;
          ol.appendChild(li);
        });
        wrap.appendChild(ol);
        return wrap;
      }

      // Scan a top-level child for inline publisher pills and update
      // paginator state BEFORE measuring that block.
      function absorbPills(child) {
        var sections = child.querySelectorAll
          ? child.querySelectorAll('[data-mee-cmd="section"]')
          : [];
        sections.forEach(function(p){
          var style = p.getAttribute('data-mee-numbering') || '1';
          var reset = p.getAttribute('data-mee-reset') === '1';
          var startAt = parseInt(p.getAttribute('data-mee-start') || '1', 10);
          var title = p.getAttribute('data-mee-title') || '';
          pageStyle = style;
          if (reset) pageInSection = Number.isFinite(startAt) ? startAt : 1;
          if (title) {
            runningHeader = title;
          } else {
            // Chapter autofill: walk forward from THIS pill to the
            // first heading (h1..h6) we can find; use its text as the
            // running header until the next section/header pill.
            var auto = autofillFromNextHeading(p);
            if (auto) runningHeader = auto;
          }
        });
        var headers = child.querySelectorAll
          ? child.querySelectorAll('[data-mee-cmd="header"]')
          : [];
        headers.forEach(function(p){
          runningHeader = p.getAttribute('data-mee-text') || '';
        });
        // Density pills: start a scope around subsequent blocks.
        var densities = child.querySelectorAll
          ? child.querySelectorAll('[data-mee-cmd="density"]')
          : [];
        densities.forEach(function(p){
          var level = p.getAttribute('data-mee-level') || '';
          densityClass = level ? ('mee-density-' + level) : '';
        });
      }

      // Walks forward from a section pill looking for the first
      // heading (h1..h6) in subsequent top-level blocks. Used to
      // auto-pick the running-header text when the writer leaves the
      // Section title field blank. Returns "" if no heading is found
      // before the next section/header pill.
      function autofillFromNextHeading(sectionPill) {
        // Find the top-level child that contains this pill.
        var container = sectionPill;
        while (container && container.parentNode !== body) {
          container = container.parentNode;
        }
        if (!container) return '';
        // Walk forward through siblings.
        var n = container.nextSibling;
        while (n) {
          if (n.nodeType === 1) {
            // Bail if we hit another section or header pill — that's
            // a new heading context and we shouldn't borrow from it.
            if (n.querySelector && (
              n.querySelector('[data-mee-cmd="section"]') ||
              n.querySelector('[data-mee-cmd="header"]')
            )) return '';
            // Heading check on the block itself or any heading inside.
            var tag = (n.tagName || '').toUpperCase();
            if (tag === 'H1' || tag === 'H2' || tag === 'H3' ||
                tag === 'H4' || tag === 'H5' || tag === 'H6') {
              return (n.textContent || '').trim().substring(0, 120);
            }
            if (n.querySelector) {
              var h = n.querySelector('h1,h2,h3,h4,h5,h6');
              if (h) return (h.textContent || '').trim().substring(0, 120);
            }
          }
          n = n.nextSibling;
        }
        return '';
      }

      // Walk once on existing top-level children BEFORE inserting
      // markers to apply density wrappers. We wrap each top-level
      // child in a span scope when densityClass is non-empty. Reset
      // densityClass at scan start.
      var pre = Array.prototype.slice.call(body.children);
      var currentScope = '';
      var pendingScope = null;
      pre.forEach(function(child){
        absorbPills(child);
        // Density wrapping: once a density pill fires, all SUBSEQUENT
        // top-level blocks until the next pill get wrapped in a
        // transient div.mee-density-X scope.
        if (densityClass && !child.classList?.contains('mee-density-compact') &&
            !child.classList?.contains('mee-density-comfortable') &&
            !child.classList?.contains('mee-density-roomy') &&
            !child.hasAttribute('data-mee-density-scope')) {
          // Attach as data attr; CSS handles the font-size change.
          child.classList.add(densityClass);
          child.setAttribute('data-mee-density-tagged', densityClass);
        }
      });

      // Reset state for the actual measuring pass.
      pageStyle = '1';
      pageInSection = 1;
      runningHeader = '';
      densityClass = '';

      // -------- 3. Pass 1: explicit page-break-after inline styles.
      body.querySelectorAll('[style*="page-break-after"]').forEach(function(el){
        if (!el.parentNode) return;
        absorbPills(el);
        // Emit running header before THIS element if any, then a
        // marker right after.
        var rh = mkRunningHeader();
        if (rh) el.parentNode.insertBefore(rh, el);
        el.parentNode.insertBefore(mkMarker(), el.nextSibling);
      });

      // -------- 4. Pass 2: auto-pagination by cumulative height.
      var pageH = ${pageHeight};
      function isHeading(el) {
        if (!el || !el.tagName) return false;
        var t = el.tagName.toUpperCase();
        return t === 'H1' || t === 'H2' || t === 'H3' ||
               t === 'H4' || t === 'H5' || t === 'H6';
      }
      function nextRealSibling(start) {
        var n = start && start.nextSibling;
        while (n && (
          (n.nodeType === 3 && !n.textContent.trim()) ||
          (n.classList && (
            n.classList.contains('mee-page-break-marker') ||
            n.classList.contains('mee-running-header') ||
            n.classList.contains('mee-footnotes')
          ))
        )) n = n.nextSibling;
        return n && n.nodeType === 1 ? n : null;
      }

      var running = 0;
      var splitSeq = 0;
      // Footnotes collected for the current page so we can render
      // them as a footer block right before the divider.
      var pageFootnotes = [];
      function harvestFootnotes(child) {
        if (!child.querySelectorAll) return;
        var fns = child.querySelectorAll('[data-mee-cmd="footnote"]');
        fns.forEach(function(fn){
          var entry = fnLookup.get(fn);
          if (entry) pageFootnotes.push(entry);
        });
      }

      function splitTableIfTall(table, remainingHeight) {
        if (!table || !table.rows) return false;
        var rows = Array.prototype.slice.call(table.rows);
        if (rows.length < 2) return false;
        var thead = table.querySelector('thead');
        var cum = 0;
        var splitAt = -1;
        for (var ri = 0; ri < rows.length; ri++) {
          var rr = rows[ri].getBoundingClientRect();
          if (cum + rr.height > remainingHeight && ri > 0) {
            splitAt = ri; break;
          }
          cum += rr.height;
        }
        if (splitAt <= 0 || splitAt >= rows.length) return false;
        // A continuation that is split again keeps its origin's id, so
        // every piece of a long table goes back into the same table.
        var splitId = table.getAttribute('data-mee-split-continuation');
        if (!splitId) {
          splitId = 't' + (++splitSeq);
          table.setAttribute('data-mee-split-origin', splitId);
        }
        var cont = document.createElement('table');
        cont.className = table.className;
        cont.setAttribute('style', table.getAttribute('style') || '');
        cont.setAttribute('data-mee-split-continuation', splitId);
        cont.setAttribute('contenteditable','false');
        if (thead) cont.appendChild(thead.cloneNode(true));
        var contBody = document.createElement('tbody');
        for (var mi = splitAt; mi < rows.length; mi++) contBody.appendChild(rows[mi]);
        cont.appendChild(contBody);
        // Insert footnotes (if any) + marker + continuation.
        var fnBlock = mkFootnoteBlock(pageFootnotes);
        pageFootnotes = [];
        var marker = mkMarker();
        if (fnBlock) table.parentNode.insertBefore(fnBlock, table.nextSibling);
        table.parentNode.insertBefore(marker, (fnBlock || table).nextSibling);
        // Running header for NEW page.
        var rh = mkRunningHeader();
        if (rh) table.parentNode.insertBefore(rh, marker.nextSibling);
        table.parentNode.insertBefore(cont, (rh || marker).nextSibling);
        return true;
      }

      var kids = Array.prototype.slice.call(body.children);
      for (var i = 0; i < kids.length; i++) {
        var child = kids[i];
        if (!child || !child.getBoundingClientRect) continue;
        if (child.classList && (
          child.classList.contains('mee-page-break-marker') ||
          child.classList.contains('mee-running-header') ||
          child.classList.contains('mee-footnotes') ||
          child.classList.contains('mee-doc-legend')
        )) continue;

        absorbPills(child);
        harvestFootnotes(child);

        var r = child.getBoundingClientRect();
        running += r.height;
        if (running >= pageH) {
          if (i >= kids.length - 1) continue;

          if (child.tagName && child.tagName.toUpperCase() === 'TABLE') {
            var remaining = pageH - (running - r.height);
            if (splitTableIfTall(child, remaining)) {
              running = 0;
              kids = Array.prototype.slice.call(body.children);
              continue;
            }
          }

          var insertBeforeTarget = null;
          if (isHeading(child)) {
            insertBeforeTarget = child;
            running = r.height;
          } else {
            var nx = nextRealSibling(child);
            if (isHeading(nx)) {
              insertBeforeTarget = nx;
              running = 0;
            } else {
              running = 0;
            }
          }

          var target = insertBeforeTarget || child;
          var afterMode = !insertBeforeTarget;
          var fnBlock = mkFootnoteBlock(pageFootnotes);
          pageFootnotes = [];
          var marker = mkMarker();
          var runHeader = mkRunningHeader();

          var parent = target.parentNode;
          if (!parent) continue;
          if (afterMode) {
            // Insert AFTER target: fn block, then marker, then header
            var anchor = target.nextSibling;
            if (fnBlock) parent.insertBefore(fnBlock, anchor);
            parent.insertBefore(marker, anchor);
            if (runHeader) parent.insertBefore(runHeader, anchor);
          } else {
            // Insert BEFORE target: fn block, then marker, then header,
            // then the target heading
            if (fnBlock) parent.insertBefore(fnBlock, target);
            parent.insertBefore(marker, target);
            if (runHeader) parent.insertBefore(runHeader, target);
          }
        }
      }
    } catch (e) { /* non-fatal */ }
    true;
  })();`;
}
