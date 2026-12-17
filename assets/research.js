/* SparkSearch: research paper search.
   Asks OpenAlex, Crossref, Semantic Scholar and Europe PMC straight from the reader's browser (no keys, no server),
   merges the answers into one list and removes duplicates. Papers found by several databases rank higher. */
(function () {
  'use strict';
  var root = document.getElementById('research');
  if (!root) return;
  var CFG = {};
  try { CFG = JSON.parse(root.getAttribute('data-config') || '{}'); } catch (e) {}
  var MAIL = (CFG.email || '').trim();
  var P = new URLSearchParams(location.search);
  var Q = (P.get('q') || '').trim();
  var opt = {
    from: (P.get('from') || '').replace(/\D/g, '').slice(0, 4),
    to: (P.get('to') || '').replace(/\D/g, '').slice(0, 4),
    oa: P.get('oa') === '1',
    type: ['article', 'review', 'preprint'].indexOf(P.get('type')) >= 0 ? P.get('type') : '',
    sort: ['cited', 'new'].indexOf(P.get('sort')) >= 0 ? P.get('sort') : 'best'
  };

  /* ---------- small helpers ---------- */
  function h(tag, attrs) {
    var el = document.createElement(tag);
    if (attrs) for (var k in attrs) {
      if (attrs[k] == null || attrs[k] === false) continue;
      if (k === 'text') el.textContent = attrs[k];
      else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), attrs[k]);
      else el.setAttribute(k, attrs[k] === true ? '' : attrs[k]);
    }
    for (var i = 2; i < arguments.length; i++) {
      var c = arguments[i];
      if (c == null || c === false) continue;
      el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    }
    return el;
  }
  function safeUrl(u) { return typeof u === 'string' && /^https?:\/\/[^\s<>"']+$/i.test(u) ? u : ''; }
  function plain(s) {   // strips tags (Crossref abstracts come as JATS XML) without running anything
    if (!s) return '';
    var t = new DOMParser().parseFromString(String(s), 'text/html').body.textContent || '';
    return t.replace(/^\s*abstract\s*[:.]?\s*/i, '').replace(/\s+/g, ' ').trim();
  }
  function normDoi(d) {
    if (!d) return '';
    d = String(d).trim().toLowerCase().replace(/^https?:\/\/(dx\.)?doi\.org\//, '').replace(/^doi:\s*/, '');
    return /^10\.\d{4,9}\/\S+$/.test(d) ? d : '';
  }
  function normTitle(t) { return (t || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, ' ').trim(); }
  function split(name) {   // "Jane Q. Smith" -> {given:"Jane Q.", family:"Smith"}
    name = (name || '').replace(/\s+/g, ' ').trim();
    if (!name) return null;
    if (name.indexOf(',') > 0) { var p = name.split(','); return { family: p[0].trim(), given: p.slice(1).join(' ').trim() }; }
    var parts = name.split(' ');
    if (parts.length === 1) return { family: parts[0], given: '' };
    return { family: parts.pop(), given: parts.join(' ') };
  }
  function fetchJson(url, ms) {
    var ctl = new AbortController(), t = setTimeout(function () { ctl.abort(); }, ms || 10000);
    return fetch(url, { signal: ctl.signal, headers: { Accept: 'application/json' }, credentials: 'omit', referrerPolicy: 'no-referrer' })
      .then(function (r) { clearTimeout(t); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .catch(function (e) { clearTimeout(t); throw e; });
  }
  function enc(s) { return encodeURIComponent(s); }
  function typeOf(s) {
    s = String(s || '').toLowerCase();
    if (/review|survey|overview/.test(s)) return 'review';
    if (/preprint|posted-content|ppr/.test(s)) return 'preprint';
    if (/book|monograph/.test(s)) return 'book';
    if (/article|journal|proceedings|paper/.test(s)) return 'article';
    return 'other';
  }
  var thisYear = new Date().getFullYear();

  /* ---------- the four databases ---------- */
  var SOURCES = [
    { id: 'openalex', name: 'OpenAlex',
      url: function (q) {
        var f = [];
        if (opt.from) f.push('from_publication_date:' + opt.from + '-01-01');
        if (opt.to) f.push('to_publication_date:' + opt.to + '-12-31');
        if (opt.oa) f.push('open_access.is_oa:true');
        if (opt.type === 'review') f.push('type:review');
        if (opt.type === 'preprint') f.push('type:preprint');
        return 'https://api.openalex.org/works?search=' + enc(q) + '&per-page=30' + (f.length ? '&filter=' + f.join(',') : '') +
          '&select=id,doi,display_name,publication_year,authorships,primary_location,type,cited_by_count,open_access,best_oa_location,abstract_inverted_index' +
          (MAIL ? '&mailto=' + enc(MAIL) : '');
      },
      parse: function (j) {
        return (j.results || []).map(function (w) {
          var abs = '';
          if (w.abstract_inverted_index) {
            var pos = [];
            Object.keys(w.abstract_inverted_index).forEach(function (word) { w.abstract_inverted_index[word].forEach(function (i) { pos[i] = word; }); });
            abs = pos.join(' ');
          }
          var loc = w.primary_location || {}, best = w.best_oa_location || {}, oa = w.open_access || {};
          return {
            doi: normDoi(w.doi), title: w.display_name,
            authors: (w.authorships || []).map(function (a) { return split(a.author && a.author.display_name); }).filter(Boolean),
            year: w.publication_year, venue: loc.source && loc.source.display_name, type: typeOf(w.type),
            cites: w.cited_by_count, oa: !!oa.is_oa, oaUrl: safeUrl(best.pdf_url) || safeUrl(oa.oa_url),
            url: safeUrl(loc.landing_page_url), abstract: abs, structured: false
          };
        });
      } },
    { id: 'crossref', name: 'Crossref',
      url: function (q) {
        var f = [];
        if (opt.from) f.push('from-pub-date:' + opt.from);
        if (opt.to) f.push('until-pub-date:' + opt.to);
        if (opt.type === 'preprint') f.push('type:posted-content');
        else if (opt.type === 'article') f.push('type:journal-article');
        return 'https://api.crossref.org/works?query=' + enc(q) + '&rows=30' + (f.length ? '&filter=' + f.join(',') : '') +
          '&select=DOI,title,author,issued,container-title,is-referenced-by-count,type,abstract,URL' + (MAIL ? '&mailto=' + enc(MAIL) : '');
      },
      parse: function (j) {
        return ((j.message && j.message.items) || []).map(function (w) {
          var y = w.issued && w.issued['date-parts'] && w.issued['date-parts'][0] && w.issued['date-parts'][0][0];
          return {
            doi: normDoi(w.DOI), title: plain((w.title || [])[0]),
            authors: (w.author || []).map(function (a) { return a.family ? { family: a.family, given: a.given || '' } : split(a.name); }).filter(Boolean),
            year: y, venue: (w['container-title'] || [])[0], type: typeOf(w.type), cites: w['is-referenced-by-count'],
            oa: false, oaUrl: '', url: safeUrl(w.URL), abstract: plain(w.abstract), structured: true
          };
        });
      } },
    { id: 's2', name: 'Semantic Scholar',
      url: function (q) {
        return 'https://api.semanticscholar.org/graph/v1/paper/search?query=' + enc(q) + '&limit=30' +
          '&fields=title,authors,year,venue,citationCount,abstract,externalIds,openAccessPdf,url,tldr,publicationTypes' +
          (opt.from || opt.to ? '&year=' + (opt.from || '') + '-' + (opt.to || '') : '') + (opt.oa ? '&openAccessPdf' : '');
      },
      parse: function (j) {
        return (j.data || []).map(function (w) {
          var pt = (w.publicationTypes || []).join(' ');
          return {
            doi: normDoi(w.externalIds && w.externalIds.DOI), title: w.title,
            authors: (w.authors || []).map(function (a) { return split(a.name); }).filter(Boolean),
            year: w.year, venue: w.venue, type: /Review/i.test(pt) ? 'review' : (/JournalArticle|Conference/i.test(pt) ? 'article' : 'other'),
            cites: w.citationCount, oa: !!(w.openAccessPdf && w.openAccessPdf.url), oaUrl: safeUrl(w.openAccessPdf && w.openAccessPdf.url),
            url: safeUrl(w.url), abstract: w.abstract, tldr: w.tldr && w.tldr.text, structured: false
          };
        });
      } },
    { id: 'epmc', name: 'Europe PMC',
      url: function (q) {
        var qq = q;
        if (opt.from || opt.to) qq += ' AND PUB_YEAR:[' + (opt.from || '1000') + ' TO ' + (opt.to || thisYear + 1) + ']';
        if (opt.oa) qq += ' AND OPEN_ACCESS:y';
        if (opt.type === 'review') qq += ' AND PUB_TYPE:"review"';
        if (opt.type === 'preprint') qq += ' AND SRC:PPR';
        return 'https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=' + enc(qq) + '&format=json&pageSize=30&resultType=core';
      },
      parse: function (j) {
        return ((j.resultList && j.resultList.result) || []).map(function (w) {
          var urls = (w.fullTextUrlList && w.fullTextUrlList.fullTextUrl) || [];
          var free = urls.filter(function (u) { return /open access|free/i.test(u.availability || ''); });
          var pdf = free.filter(function (u) { return u.documentStyle === 'pdf'; })[0] || free[0];
          var au = (w.authorList && w.authorList.author) || [];
          return {
            doi: normDoi(w.doi), title: plain(w.title),
            authors: au.length ? au.map(function (a) { return a.lastName ? { family: a.lastName, given: a.firstName || a.initials || '' } : split(a.fullName); }).filter(Boolean)
              : String(w.authorString || '').replace(/\.$/, '').split(', ').map(function (n) { var p = n.split(' '); return p[0] ? { family: p[0], given: p.slice(1).join(' ') } : null; }).filter(Boolean),
            year: parseInt(w.pubYear, 10) || null, venue: (w.journalInfo && w.journalInfo.journal && w.journalInfo.journal.title) || w.journalTitle,
            type: w.source === 'PPR' ? 'preprint' : typeOf(w.pubType), cites: w.citedByCount,
            oa: w.isOpenAccess === 'Y', oaUrl: safeUrl(pdf && pdf.url),
            url: w.doi ? '' : (w.pmid ? 'https://pubmed.ncbi.nlm.nih.gov/' + enc(w.pmid) + '/' : ''),
            abstract: plain(w.abstractText), structured: true
          };
        });
      } }
  ];
  var PRIORITY = ['crossref', 'epmc', 's2', 'openalex'];   // whose author names / venue we trust first

  /* ---------- merge, dedupe, rank ---------- */
  function Merger() { this.items = []; this.byKey = {}; }
  Merger.prototype.add = function (src, list) {
    var self = this;
    list.forEach(function (r, i) {
      if (!r || !r.title) return;
      var kd = r.doi ? 'd:' + r.doi : '', kt = 't:' + normTitle(r.title) + '|' + (r.year || '');
      var m = (kd && self.byKey[kd]) || self.byKey[kt];
      if (!m) { m = { doi: r.doi, title: r.title, srcs: {}, parts: {} }; self.items.push(m); }
      m.srcs[src.id] = i + 1;
      m.parts[src.id] = r;
      if (kd) self.byKey[kd] = m;
      self.byKey[kt] = m;
      if (r.doi && !m.doi) m.doi = r.doi;
    });
  };
  Merger.prototype.final = function () {
    return this.items.map(function (m) {
      var ids = PRIORITY.filter(function (id) { return m.parts[id]; });
      var out = { doi: m.doi, srcs: Object.keys(m.srcs), score: 0, cites: 0, oa: false, oaUrl: '', abstract: '', tldr: '' };
      var withAu = ids.filter(function (id) { return m.parts[id].authors.length; });
      var au = withAu.filter(function (id) { return m.parts[id].structured; })[0] || withAu[0];
      out.authors = au ? m.parts[au].authors : [];
      ids.forEach(function (id) {
        var p = m.parts[id];
        out.title = out.title || p.title;
        out.year = out.year || p.year;
        out.venue = out.venue || p.venue;
        out.url = out.url || p.url;
        if (p.type && p.type !== 'other' && (!out.type || out.type === 'other' || p.type === 'review')) out.type = p.type;
        out.cites = Math.max(out.cites, p.cites || 0);
        if (p.oa) out.oa = true;
        out.oaUrl = out.oaUrl || p.oaUrl;
        if ((p.abstract || '').length > out.abstract.length) out.abstract = p.abstract;
        out.tldr = out.tldr || p.tldr || '';
      });
      out.type = out.type || 'other';
      if (out.doi) out.url = 'https://doi.org/' + out.doi;
      Object.keys(m.srcs).forEach(function (id) { out.score += 1 / (60 + m.srcs[id]); });   // rank agreement between databases
      out.score += 0.003 * Math.log10(1 + out.cites);                                           // gentle nudge for well-cited work
      return out;
    });
  };
  function visible(list) {
    var r = list.filter(function (x) {
      if (opt.oa && !x.oa) return false;
      if (opt.type && x.type !== opt.type) return false;
      if (opt.from && x.year && x.year < +opt.from) return false;
      if (opt.to && x.year && x.year > +opt.to) return false;
      return true;
    });
    r.sort(function (a, b) {
      if (opt.sort === 'cited') return (b.cites - a.cites) || (b.score - a.score);
      if (opt.sort === 'new') return ((b.year || 0) - (a.year || 0)) || (b.score - a.score);
      return b.score - a.score;
    });
    return r;
  }

  /* ---------- citations ---------- */
  function initials(g) {
    g = (g || '').trim();
    if (/^[A-Z]{1,3}$/.test(g)) g = g.split('').join(' ');
    return g.split(/[\s-]+/).filter(Boolean).map(function (p) { return p.charAt(0).toUpperCase() + '.'; }).join(' ');
  }
  function apa(r) {
    var a = r.authors.slice(0, 20).map(function (x) { return x.family + (x.given ? ', ' + initials(x.given) : ''); });
    var who = a.length > 1 ? a.slice(0, -1).join(', ') + ', & ' + a[a.length - 1] : (a[0] || '');
    return (who ? who + ' ' : '') + '(' + (r.year || 'n.d.') + '). ' + r.title.replace(/\.$/, '') + '.' + (r.venue ? ' ' + r.venue + '.' : '') + (r.url ? ' ' + r.url : '');
  }
  function mla(r) {
    var a = r.authors, who = '';
    if (a.length === 1) who = a[0].family + (a[0].given ? ', ' + a[0].given : '') + '.';
    else if (a.length === 2) who = a[0].family + ', ' + a[0].given + ', and ' + a[1].given + ' ' + a[1].family + '.';
    else if (a.length > 2) who = a[0].family + (a[0].given ? ', ' + a[0].given : '') + ', et al.';
    return (who ? who + ' ' : '') + '“' + r.title.replace(/\.$/, '') + '.” ' + (r.venue ? r.venue + ', ' : '') + (r.year ? r.year + (r.url ? ', ' : '.') : '') + (r.url ? r.url.replace(/^https?:\/\//, '') + '.' : '');
  }
  function bibEsc(s) { return String(s || '').replace(/[{}\\]/g, '').replace(/([&%$#_])/g, '\\$1'); }
  function bibKey(r) {
    var f = (r.authors[0] ? r.authors[0].family : 'anon').normalize('NFKD').replace(/[^A-Za-z]/g, '').toLowerCase() || 'anon';
    var w = (r.title.match(/[A-Za-z]{4,}/) || ['paper'])[0].toLowerCase();
    return f + (r.year || '') + w;
  }
  function bibtex(r) {
    var kind = r.type === 'book' ? 'book' : (r.venue ? 'article' : 'misc');
    var l = ['@' + kind + '{' + bibKey(r) + ',', '  title = {{' + bibEsc(r.title) + '}},'];
    if (r.authors.length) l.push('  author = {' + r.authors.map(function (a) { return bibEsc(a.family) + (a.given ? ', ' + bibEsc(a.given) : ''); }).join(' and ') + '},');
    if (r.year) l.push('  year = {' + r.year + '},');
    if (r.venue) l.push('  ' + (kind === 'book' ? 'publisher' : 'journal') + ' = {' + bibEsc(r.venue) + '},');
    if (r.doi) l.push('  doi = {' + r.doi + '},');
    if (r.url) l.push('  url = {' + r.url + '},');
    l.push('}');
    return l.join('\n');
  }
  function ris(r) {
    var l = ['TY  - ' + (r.type === 'book' ? 'BOOK' : (r.type === 'preprint' ? 'UNPB' : 'JOUR'))];
    r.authors.forEach(function (a) { l.push('AU  - ' + a.family + (a.given ? ', ' + a.given : '')); });
    l.push('TI  - ' + r.title);
    if (r.venue) l.push('JO  - ' + r.venue);
    if (r.year) l.push('PY  - ' + r.year);
    if (r.doi) l.push('DO  - ' + r.doi);
    if (r.url) l.push('UR  - ' + r.url);
    if (r.abstract) l.push('AB  - ' + r.abstract);
    l.push('ER  - ');
    return l.join('\r\n');
  }

  /* ---------- saved list (this browser only) ---------- */
  var mem = [];
  function loadSaved() { try { return JSON.parse(localStorage.getItem('sparksearch-saved') || '[]'); } catch (e) { return mem; } }
  function storeSaved(l) { mem = l; try { localStorage.setItem('sparksearch-saved', JSON.stringify(l)); } catch (e) {} }
  function idOf(r) { return r.doi || normTitle(r.title) + '|' + (r.year || ''); }
  function isSaved(r) { return loadSaved().some(function (x) { return idOf(x) === idOf(r); }); }
  function slim(r) { return { doi: r.doi, title: r.title, authors: r.authors.slice(0, 30), year: r.year, venue: r.venue, type: r.type, url: r.url, oa: r.oa, oaUrl: r.oaUrl, abstract: (r.abstract || '').slice(0, 1500), cites: r.cites }; }
  function toggleSave(r) {
    var l = loadSaved(), i = -1;
    l.forEach(function (x, n) { if (idOf(x) === idOf(r)) i = n; });
    if (i >= 0) l.splice(i, 1); else l.unshift(slim(r));
    storeSaved(l.slice(0, 300));
    return i < 0;
  }

  function copy(text, btn) {
    var done = function () { var o = btn.textContent; btn.textContent = 'Copied'; setTimeout(function () { btn.textContent = o; }, 1400); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, function () { fallback(); });
    else fallback();
    function fallback() {
      var t = h('textarea', { 'aria-hidden': 'true' }); t.value = text; t.style.cssText = 'position:fixed;opacity:0';
      document.body.appendChild(t); t.select(); try { document.execCommand('copy'); done(); } catch (e) {} t.remove();
    }
  }
  function download(name, text, type) {
    var a = h('a', { href: URL.createObjectURL(new Blob([text], { type: type })), download: name });
    document.body.appendChild(a); a.click(); a.remove();
  }

  /* ---------- page pieces ---------- */
  var els = {};
  function link(href, text, cls) { return h('a', { href: href, class: cls || null, target: '_blank', rel: 'noopener noreferrer' }, text); }
  function authorLine(r) {
    var n = r.authors.map(function (a) { return (a.given ? a.given + ' ' : '') + a.family; });
    return n.length > 4 ? n.slice(0, 4).join(', ') + ' et al.' : n.join(', ');
  }
  var TYPE = { review: 'Review', preprint: 'Preprint', book: 'Book' };

  function citeBox(r, card) {
    var old = card.querySelector('.rs-cite');
    if (old) { old.remove(); return; }
    var rows = [['APA', apa(r)], ['MLA', mla(r)], ['BibTeX', bibtex(r)], ['RIS', ris(r)]];
    var box = h('div', { class: 'rs-cite' });
    rows.forEach(function (x) {
      var btn = h('button', { type: 'button', class: 'rs-mini', text: 'Copy' });
      btn.addEventListener('click', function () { copy(x[1], btn); });
      box.appendChild(h('div', { class: 'rs-citerow' }, h('b', { text: x[0] }), h('pre', { text: x[1] }), btn));
    });
    card.appendChild(box);
  }

  function card(r) {
    var meta = [];
    if (r.venue) meta.push(r.venue);
    if (r.year) meta.push(String(r.year));
    var badges = h('p', { class: 'rs-badges' });
    if (TYPE[r.type]) badges.appendChild(h('span', { class: 'rs-b rs-' + r.type, text: TYPE[r.type] }));
    if (r.oa) badges.appendChild(r.oaUrl ? link(r.oaUrl, 'Free to read', 'rs-b rs-oa') : h('span', { class: 'rs-b rs-oa', text: 'Open access' }));
    if (r.cites) badges.appendChild(h('span', { class: 'rs-b', text: r.cites.toLocaleString('en') + ' citations' }));
    if (r.srcs.length > 1) badges.appendChild(h('span', { class: 'rs-b', title: r.srcs.map(function (id) { return SOURCES.filter(function (s) { return s.id === id; })[0].name; }).join(', '), text: 'In ' + r.srcs.length + ' databases' }));
    var el = h('article', { class: 'rs-card' },
      h('h3', null, r.url ? link(r.url, r.title) : r.title),
      h('p', { class: 'rs-au', text: authorLine(r) }),
      h('p', { class: 'rs-meta', text: meta.join(' · ') }),
      badges,
      r.tldr ? h('p', { class: 'rs-tldr' }, h('b', { text: 'In short: ' }), r.tldr) : null,
      r.abstract ? h('details', { class: 'rs-abs' }, h('summary', { text: 'Abstract' }), h('p', { text: r.abstract })) : null);
    var save = h('button', { type: 'button', class: 'rs-mini', 'aria-pressed': String(isSaved(r)), text: isSaved(r) ? 'Saved ✓' : 'Save' });
    save.addEventListener('click', function () {
      var on = toggleSave(r); save.textContent = on ? 'Saved ✓' : 'Save'; save.setAttribute('aria-pressed', String(on)); updateSavedBtn();
    });
    var cite = h('button', { type: 'button', class: 'rs-mini', text: 'Cite' });
    cite.addEventListener('click', function () { citeBox(r, el); });
    el.appendChild(h('p', { class: 'rs-act' }, save, cite, r.oaUrl ? link(r.oaUrl, 'Read PDF / full text', 'rs-mini') : null));
    return el;
  }

  var shown = 20, latest = [];
  function render() {
    var list = visible(latest);
    els.out.textContent = '';
    list.slice(0, shown).forEach(function (r) { els.out.appendChild(card(r)); });
    if (list.length > shown) {
      els.out.appendChild(h('p', { class: 'rs-more' }, h('button', { type: 'button', class: 'gbtn', text: 'Show more (' + (list.length - shown) + ')', onclick: function () { shown += 20; render(); } })));
    }
    var pending = SOURCES.some(function (s) { return state[s.id] === 'wait'; });
    els.count.textContent = list.length ? list.length + ' paper' + (list.length === 1 ? '' : 's') + (pending ? ' so far…' : '') + ' for “' + Q + '”' :
      (pending ? 'Searching…' : 'No papers found. Try fewer or different words, or loosen the filters.');
  }
  var state = {};
  function renderStatus() {
    els.src.textContent = '';
    SOURCES.forEach(function (s) {
      var v = state[s.id], t = v === 'wait' ? 'searching…' : (typeof v === 'number' ? v + ' found' : 'did not answer');
      els.src.appendChild(h('span', { class: 'rs-src rs-' + (v === 'wait' ? 'wait' : (typeof v === 'number' ? 'ok' : 'bad')), text: s.name + ': ' + t }));
    });
  }

  function search() {
    var m = new Merger();
    shown = 20; latest = [];
    SOURCES.forEach(function (s) { state[s.id] = 'wait'; });
    renderStatus(); render();
    SOURCES.forEach(function (s) {
      fetchJson(s.url(Q)).then(function (j) {
        var list = s.parse(j); state[s.id] = list.length; m.add(s, list);
      }).catch(function () { state[s.id] = 'fail'; }).then(function () {
        latest = m.final(); renderStatus(); render();
      });
    });
  }

  /* ---------- saved panel ---------- */
  function updateSavedBtn() { els.savedBtn.textContent = 'Saved (' + loadSaved().length + ')'; if (!els.saved.hidden) drawSaved(); }
  function drawSaved() {
    var l = loadSaved(); els.saved.textContent = '';
    els.saved.appendChild(h('h2', { text: 'Your saved papers' }));
    els.saved.appendChild(h('p', { class: 'rs-note', text: 'Kept only in this browser. Nothing is sent anywhere.' }));
    if (!l.length) { els.saved.appendChild(h('p', { text: 'Nothing saved yet. Press Save on a paper.' })); return; }
    var tools = h('p', { class: 'rs-act' },
      h('button', { type: 'button', class: 'rs-mini', text: 'Download BibTeX', onclick: function () { download('sparksearch.bib', l.map(bibtex).join('\n\n'), 'text/plain'); } }),
      h('button', { type: 'button', class: 'rs-mini', text: 'Download RIS', onclick: function () { download('sparksearch.ris', l.map(ris).join('\r\n'), 'application/x-research-info-systems'); } }),
      (function () { var b = h('button', { type: 'button', class: 'rs-mini', text: 'Copy APA list' }); b.addEventListener('click', function () { copy(l.map(apa).sort().join('\n\n'), b); }); return b; })(),
      h('button', { type: 'button', class: 'rs-mini', text: 'Clear all', onclick: function () { if (confirm('Remove all saved papers?')) { storeSaved([]); updateSavedBtn(); render(); } } }));
    els.saved.appendChild(tools);
    var ul = h('ol', { class: 'rs-savedlist' });
    l.forEach(function (r) {
      var rm = h('button', { type: 'button', class: 'rs-mini', text: 'Remove' });
      rm.addEventListener('click', function () { toggleSave(r); updateSavedBtn(); render(); });
      ul.appendChild(h('li', null, r.url ? link(r.url, r.title) : r.title, ' ', h('span', { class: 'rs-meta', text: authorLine(r) + (r.year ? ' (' + r.year + ')' : '') }), ' ', rm));
    });
    els.saved.appendChild(ul);
  }

  /* ---------- start ---------- */
  function href(over) {
    var p = new URLSearchParams();
    p.set('q', Q); p.set('in', 'research');
    var o = Object.assign({}, opt, over || {});
    if (o.from) p.set('from', o.from); if (o.to) p.set('to', o.to);
    if (o.oa) p.set('oa', '1'); if (o.type) p.set('type', o.type); if (o.sort !== 'best') p.set('sort', o.sort);
    return 'search.html?' + p.toString();
  }
  function build() {
    var y = thisYear;
    var presets = h('p', { class: 'rs-presets' }, h('span', { text: 'Quick settings: ' }),
      h('a', { href: href({ oa: true, type: '', from: '', to: '', sort: 'best' }), text: 'Student: free to read' }),
      h('a', { href: href({ oa: true, type: 'review', from: '', to: '', sort: 'cited' }), text: 'Teacher: free overviews' }),
      h('a', { href: href({ oa: false, type: '', from: String(y - 4), to: '', sort: 'new' }), text: 'Professional: latest 5 years' }),
      h('a', { href: href({ oa: false, type: '', from: '', to: '', sort: 'best' }), text: 'Reset' }));
    function sel(name, val, opts) {
      var s = h('select', { name: name });
      opts.forEach(function (o) { var e = h('option', { value: o[0], text: o[1] }); if (o[0] === val) e.selected = true; s.appendChild(e); });
      return s;
    }
    var form = h('form', { class: 'rs-filters', action: 'search.html' },
      h('input', { type: 'hidden', name: 'q', value: Q }), h('input', { type: 'hidden', name: 'in', value: 'research' }),
      h('label', null, 'From ', h('input', { name: 'from', type: 'number', min: '1000', max: String(y), placeholder: 'year', value: opt.from })),
      h('label', null, 'To ', h('input', { name: 'to', type: 'number', min: '1000', max: String(y), placeholder: 'year', value: opt.to })),
      h('label', null, 'Type ', sel('type', opt.type, [['', 'Any'], ['article', 'Articles'], ['review', 'Reviews'], ['preprint', 'Preprints']])),
      h('label', null, 'Sort ', sel('sort', opt.sort, [['best', 'Best match'], ['cited', 'Most cited'], ['new', 'Newest']])),
      h('label', { class: 'rs-chk' }, h('input', { type: 'checkbox', name: 'oa', value: '1', checked: opt.oa }), ' Free to read only'),
      h('button', { class: 'gbtn', text: 'Apply' }));
    els.savedBtn = h('button', { type: 'button', class: 'gbtn ghost', onclick: function () { els.saved.hidden = !els.saved.hidden; if (!els.saved.hidden) drawSaved(); } });
    els.saved = h('section', { class: 'rs-saved', hidden: true });
    els.src = h('p', { class: 'rs-srcs', 'aria-live': 'polite' });
    els.count = h('p', { class: 'count', 'aria-live': 'polite' });
    els.out = h('div', { class: 'rs-results' });
    root.appendChild(presets); root.appendChild(form);
    root.appendChild(h('p', { class: 'rs-bar' }, els.savedBtn));
    root.appendChild(els.saved); root.appendChild(els.src); root.appendChild(els.count); root.appendChild(els.out);
    updateSavedBtn();
  }

  function consentOk() { try { return localStorage.getItem('sparksearch-ok') === '1'; } catch (e) { return false; } }
  function start() {
    if (!Q) { root.appendChild(h('p', { class: 'count', text: 'Type a topic, a question or a paper title above.' })); return; }
    build();
    if (consentOk()) { search(); return; }
    var go = h('button', { type: 'button', class: 'gbtn', text: 'OK, search research databases' });
    var note = h('div', { class: 'rs-consent', role: 'region', 'aria-label': 'Before you search' },
      h('h2', { text: 'Before you search' }),
      h('p', { text: 'To find papers, your browser sends your search words directly to four public research databases: OpenAlex, Crossref, Semantic Scholar and Europe PMC. They can see your IP address. We send no account, cookie or personal details, and we never see your searches.' }),
      go);
    go.addEventListener('click', function () { try { localStorage.setItem('sparksearch-ok', '1'); } catch (e) {} note.remove(); search(); });
    root.appendChild(note);
  }
  start();
})();
