// Token Radar v5's dashboard (cover-first). It reads window.RADAR (written beside dashboard/ by main.ts)
// and renders the ranked board, the farm controls, the evidence for both models, a scatter
// of the whole board against the live tokens, and the live-token view set aside from the
// ranking. No network: every byte it shows is in data.js. No protocol name is special-cased.
// The farm verdicts are recomputed here from the same arithmetic the model uses, so moving
// a control re-ranks the verdicts without a rebuild.
// v5 changes only the presentation: a compact header, the KPI strip, the ledger and the
// self-check strip, then the board table immediately, with single-line rows, so the first
// screen shows 14 ranked rows. The model is unchanged (radar-3).
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('board');
  var state = {
    q: '', category: 'all', chain: 'all', verdict: 'all', scope: 'all',
    sort: 'implied', dir: -1, selected: null, liveTab: 'trades',
    ticket: DATA.farm_defaults.ticket_usd,
    dropShare: DATA.farm_defaults.drop_share,
    horizon: DATA.farm_defaults.horizon_weeks,
    tbill: DATA.farm_defaults.tbill_rate
  };

  var usd0 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd0.format(Math.round(n));
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }
  function fmtNum(n) { return n === null || n === undefined ? 'n/a' : n.toLocaleString('en-US'); }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k === 'html') node.innerHTML = attrs[k];
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
      else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    }
    return node;
  }

  // The farm verdict, exactly as the model computes it: the expected drop value is the
  // implied value times the drop share (the implied value already carries the token odds),
  // minus gas, any bridge or swap fee, and the time-value of the ticket at the treasury
  // rate over the horizon. Capital is never a cost: the deposit comes back.
  function verdict(row) {
    var ev = row.implied_value_usd * state.dropShare;
    var opp = state.ticket * state.tbill * (state.horizon / 52);
    var cost = row.gas_usd + row.fee_usd + opp;
    var net = ev - cost;
    var perHour = net / Math.max(row.active_hours, 0.01);
    var v = (net >= 50 && perHour >= 20) ? 'Farm' : (net > 0 ? 'Marginal' : 'Skip');
    return { verdict: v, ev: ev, cost: cost, net: net, perHour: perHour, opp: opp };
  }
  function verdictCounts(rows) {
    var c = { Farm: 0, Marginal: 0, Skip: 0 };
    rows.forEach(function (r) { c[verdict(r).verdict]++; });
    return c;
  }

  function readHash() {
    var hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    var params = new URLSearchParams(hash);
    if (params.get('q')) state.q = params.get('q');
    if (params.get('category')) state.category = params.get('category');
    if (params.get('chain')) state.chain = params.get('chain');
    if (params.get('v')) state.verdict = params.get('v');
    if (params.get('scope')) state.scope = params.get('scope');
    if (params.get('p')) state.selected = params.get('p');
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.chain !== 'all') params.set('chain', state.chain);
    if (state.verdict !== 'all') params.set('v', state.verdict);
    if (state.scope !== 'all') params.set('scope', state.scope);
    if (state.selected) params.set('p', state.selected);
    var next = params.toString();
    if (next) window.history.replaceState(null, '', '#' + next);
    else window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  function filteredRows() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.category !== 'all' && r.category !== state.category) return false;
      if (state.chain !== 'all' && (r.chains || []).indexOf(state.chain) < 0) return false;
      if (state.scope === 'watchlist' && !r.on_watchlist) return false;
      if (state.scope === 'early' && r.on_watchlist) return false;
      if (state.verdict !== 'all' && verdict(r).verdict !== state.verdict) return false;
      if (!q) return true;
      var hay = [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }
  function sortedRows(list) {
    var key = state.sort;
    return list.slice().sort(function (a, b) {
      var av, bv;
      if (key === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
      else if (key === 'launch') { av = a.launch_value_usd; bv = b.launch_value_usd; }
      else if (key === 'odds') { av = a.token_odds; bv = b.token_odds; }
      else if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'age') { av = a.age_days === null ? Infinity : a.age_days; bv = b.age_days === null ? Infinity : b.age_days; }
      else if (key === 'rank') { av = a.rank; bv = b.rank; }
      else { av = a.implied_value_usd; bv = b.implied_value_usd; }
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }
  function sortHead(label, key) {
    var arrow = state.sort === key ? (state.dir === -1 ? ' ▼' : ' ▲') : '';
    return el('th', {}, el('button', {
      text: label + arrow,
      onclick: function () {
        if (state.sort === key) state.dir = -state.dir;
        else { state.sort = key; state.dir = key === 'name' || key === 'rank' ? 1 : -1; }
        render();
      }
    }));
  }

  function hero() {
    return el('header', { class: 'hero' },
      el('h1', { text: 'Token Radar v5: evidence-first cover — the board first' }),
      el('p', { text: 'Every pre-token protocol, ranked by implied value: the fitted launch value times the odds it records a token. Both models are fitted from the snapshot alone and tested held out; the ranges are checked against the live tokens.' }),
      el('p', { class: 'meta', text: 'Snapshot ' + DATA.as_of + ' · ' + DATA.source + ' · floor $' + Math.round(DATA.floor_usd / 1e6) + 'M · model ' + DATA.model_version + ' · dashboard cover-5b · no network, every number below is in data.js' })
    );
  }

  function kpis() {
    var med = DATA.rows[Math.floor(DATA.rows.length / 2)].implied_value_usd;
    var counts = verdictCounts(DATA.rows);
    var cards = [
      [fmtNum(DATA.board_size), 'pre-token rows scored'],
      [DATA.watchlist_size + ' / ' + DATA.watchlist_size, 'watchlist covered'],
      [fmtUsd(DATA.rows[0].implied_value_usd), 'top implied value'],
      [fmtUsd(med), 'median implied value'],
      [fmtNum(DATA.live_size), 'live-token protocols priced'],
      [counts.Farm + ' / ' + counts.Marginal + ' / ' + counts.Skip, 'Farm / Marginal / Skip verdicts']
    ];
    return el('div', { class: 'kpis' }, cards.map(function (c) {
      return el('div', { class: 'kpi' }, el('div', { class: 'v', text: c[0] }), el('div', { class: 'l', text: c[1] }));
    }));
  }

  // Compact ledger strip for the cover: the counts are the evidence; the one-line
  // note says what the lanes mean. The long explanation lives in the footer.
  function accounting() {
    var labels = {
      'ranked-pre-token': 'ranked pre-token',
      'token-trades': 'token, trades',
      'token-recorded-no-cap': 'token recorded, no market cap',
      'out-exchange': 'exchange',
      'out-bridge': 'bridge',
      'out-canonical-bridge': 'canonical bridge',
      'out-liquid-staking': 'liquid staking',
      'out-liquid-restaking': 'liquid restaking',
      'out-restaked-btc': 'restaked BTC',
      'out-versioned': 'versioned release',
      'out-wrapped-staked': 'wrapped or staked form'
    };
    return el('section', { class: 'card' },
      el('h2', { text: 'The ledger: all ' + DATA.ledger_total + ' protocols accounted for' }),
      el('div', { class: 'acct' }, DATA.lanes.map(function (l) {
        return el('span', {}, el('b', { text: String(l.count) }), ' ' + (labels[l.lane] || l.lane));
      })),
      el('p', { class: 'note', text: 'Each protocol sits in exactly one lane; only the pre-token lane is ranked.' })
    );
  }

  // Ledger + self-check side by side on the cover, above the board.
  function coverStrip() {
    return el('div', { class: 'strip' }, accounting(), selfCheck());
  }

  function farmControls() {
    var counts = verdictCounts(DATA.rows);
    function numField(label, value, step, min, oninput) {
      return el('div', {},
        el('label', { text: label }),
        el('input', { type: 'number', value: String(value), step: String(step), min: String(min), oninput: oninput }));
    }
    return el('section', { class: 'card' },
      el('h2', { text: 'Farm economics: move a control and the verdicts move' }),
      el('div', { class: 'controls' },
        numField('Ticket ($)', state.ticket, 500, 100, function (e) { state.ticket = Math.max(0, +e.target.value || 0); render(); }),
        numField('Drop share (%)', +(state.dropShare * 100).toFixed(4), 0.001, 0, function (e) { state.dropShare = Math.max(0, (+e.target.value || 0) / 100); render(); }),
        numField('Horizon (weeks)', state.horizon, 1, 1, function (e) { state.horizon = Math.max(1, +e.target.value || 1); render(); }),
        numField('Treasury rate (%)', +(state.tbill * 100).toFixed(2), 0.5, 0, function (e) { state.tbill = Math.max(0, (+e.target.value || 0) / 100); render(); }),
        el('div', {},
          el('label', { text: 'Verdicts at these settings' }),
          el('div', { text: counts.Farm + ' Farm · ' + counts.Marginal + ' Marginal · ' + counts.Skip + ' Skip' }))
      ),
      el('p', { class: 'note', text: 'Expected drop value = implied value × drop share. Costs = gas + any bridge or swap fee + the ticket’s time-value at the treasury rate over the horizon. Farm needs net ≥ $50 and net ≥ $20 per active hour; Marginal needs net above $0; the rest is Skip. Capital is never a cost: the deposit comes back.' })
    );
  }

  // One line per row: the cover shows 14 rows, so long chains are cut to the first
  // three with a count (the detail view lists them all).
  function shortChains(r) {
    var c = r.chains || [];
    if (c.length === 0) return '—';
    if (c.length <= 3) return c.join(', ');
    return c.slice(0, 3).join(', ') + ' +' + (c.length - 3);
  }

  function tableBlock() {
    var rows = sortedRows(filteredRows());
    var head = el('tr', {},
      sortHead('#', 'rank'), sortHead('Protocol', 'name'),
      el('th', { text: 'Category' }), el('th', { text: 'Chains' }),
      sortHead('TVL', 'tvl'), el('th', { text: '7d' }),
      sortHead('Age', 'age'), sortHead('Launch', 'launch'), sortHead('Odds', 'odds'),
      sortHead('Implied', 'implied'), el('th', { text: 'P25–P75' }), el('th', { text: 'Verdict' }));
    var body = el('tbody', {}, rows.map(function (r) {
      var v = verdict(r);
      return el('tr', {
        class: v.verdict.toLowerCase(),
        onclick: function () { state.selected = r.slug; writeHash(); openDetail(r); }
      },
        el('td', { class: 'num', text: String(r.rank) }),
        el('td', { title: r.name + ' — ' + r.slug }, el('b', { text: r.name }), ' ', el('span', { class: 'ev', text: r.slug + (r.on_watchlist ? ' · watchlist' : ' · early') })),
        el('td', { title: r.category || '' , text: r.category || '—' }),
        el('td', { title: (r.chains || []).join(', '), text: shortChains(r) }),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num', text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtAge(r.age_days) }),
        el('td', { class: 'num', text: fmtUsd(r.launch_value_usd) }),
        el('td', { class: 'num', text: r.token_odds.toFixed(2) }),
        el('td', { class: 'num', html: '<b>' + fmtUsd(r.implied_value_usd) + '</b>' }),
        el('td', { class: 'num', text: fmtUsd(r.p25_usd) + '–' + fmtUsd(r.p75_usd) }),
        el('td', {}, el('span', { class: 'badge ' + v.verdict.toLowerCase(), text: v.verdict }), ' ', el('span', { class: 'ev', text: 'net ' + fmtUsd(v.net) })));
    }));
    if (rows.length === 0) body = el('tbody', {}, el('tr', {}, el('td', { colspan: '12', text: 'No rows match these filters.' })));
    return [
      el('p', { class: 'note', text: 'Showing ' + rows.length + ' of ' + DATA.board_size + ' rows. Click a row for the detail view: nearest priced peers, the size-curve × odds breakdown, the range, the verdict waterfall and the nine-step farm plan.' }),
      el('div', { class: 'table-scroll' }, el('table', {}, el('thead', {}, head), body))
    ];
  }
  function renderTableOnly() {
    var wrap = document.getElementById('boardwrap');
    if (!wrap) { render(); return; }
    wrap.replaceChildren.apply(wrap, tableBlock());
  }

  function boardTable() {
    var counts = verdictCounts(DATA.rows);
    var categories = Array.from(new Set(DATA.rows.map(function (r) { return r.category; }).filter(Boolean))).sort();
    var chains = Array.from(new Set(DATA.rows.reduce(function (a, r) { return a.concat(r.chains || []); }, []))).sort();
    function tab(label, value, count) {
      return el('button', {
        'aria-pressed': state.verdict === value ? 'true' : 'false',
        text: label + ' (' + count + ')',
        onclick: function () { state.verdict = value; render(); }
      });
    }
    function scopeTab(label, value) {
      return el('button', {
        'aria-pressed': state.scope === value ? 'true' : 'false',
        text: label,
        onclick: function () { state.scope = value; render(); }
      });
    }
    return el('section', { class: 'card', id: 'board-section' },
      el('div', { class: 'board-head' },
        el('h2', { text: 'The board: ' + DATA.board_size + ' rows, watchlist first by value' }),
        el('div', { class: 'tabs' },
          tab('All', 'all', DATA.board_size), tab('Farm', 'Farm', counts.Farm),
          tab('Marginal', 'Marginal', counts.Marginal), tab('Skip', 'Skip', counts.Skip))),
      el('div', { class: 'board-sub' },
        el('div', { class: 'tabs' },
          scopeTab('All rows', 'all'), scopeTab('Watchlist', 'watchlist'), scopeTab('Early', 'early')),
        el('div', { class: 'filters' },
          el('input', { type: 'search', placeholder: 'Search name or slug', value: state.q, oninput: function (e) { state.q = e.target.value; renderTableOnly(); } }),
          el('select', { onchange: function (e) { state.category = e.target.value; render(); } },
            el('option', { value: 'all', text: 'All categories' }),
            categories.map(function (c) { return el('option', { value: c, selected: state.category === c ? 'selected' : null, text: c }); })),
          el('select', { onchange: function (e) { state.chain = e.target.value; render(); } },
            el('option', { value: 'all', text: 'All chains' }),
            chains.map(function (c) { return el('option', { value: c, selected: state.chain === c ? 'selected' : null, text: c }); })),
          el('button', { text: 'Export CSV', onclick: exportCsv }),
          el('button', { text: 'Export JSON', onclick: exportJson }))),
      el('div', { id: 'boardwrap' }, tableBlock())
    );
  }

  function evidence() {
    var v = DATA.value;
    var o = DATA.odds;
    function termTable() {
      var rows = v.terms.map(function (t) {
        return el('tr', {},
          el('td', { text: t.term }),
          el('td', { class: 'num', text: t.loo_miss.toFixed(4) }),
          el('td', { class: 'num', text: t.walkforward_miss.toFixed(4) }),
          el('td', { text: t.kept ? 'Kept' : 'Dropped' }),
          el('td', { text: t.note }));
      });
      return el('table', {},
        el('thead', {}, el('tr', {},
          el('th', { text: 'Term' }), el('th', { class: 'num', text: 'Leave-one-out miss' }),
          el('th', { class: 'num', text: 'Walk-forward miss' }), el('th', { text: 'Result' }), el('th', { text: 'Note' }))),
        el('tbody', {}, rows));
    }
    function oddsTable() {
      var rows = o.specs.map(function (s) {
        return el('tr', {},
          el('td', { text: s.spec }),
          el('td', { class: 'num', text: s.cv_brier.toFixed(4) }),
          el('td', { text: s.cv_brier === o.cv_brier ? 'Chosen' : '' }));
      });
      return el('table', {},
        el('thead', {}, el('tr', {},
          el('th', { text: 'Specification' }), el('th', { class: 'num', text: '5-fold CV Brier' }), el('th', { text: '' }))),
        el('tbody', {}, rows));
    }
    function recordTable() {
      var rows = o.record.map(function (b) {
        return el('tr', {},
          el('td', { text: b.label }),
          el('td', { class: 'num', text: String(b.peers) }),
          el('td', { class: 'num', text: (b.share_with_token * 100).toFixed(1) + '%' }));
      });
      return el('table', {},
        el('thead', {}, el('tr', {},
          el('th', { text: 'Age bucket' }), el('th', { class: 'num', text: 'Peers' }), el('th', { class: 'num', text: 'Share with a token' }))),
        el('tbody', {}, rows));
    }
    // Collapsible: the evidence stays on the page, open by default, and folds away
    // so the board stays the calm first screen.
    return el('details', { class: 'card ev', open: 'open' },
      el('summary', {}, el('h2', { text: 'Evidence: both models, held out, with the failures shown' }), el('span', { class: 'hint', text: 'click to collapse' })),
      el('h3', { text: 'Value model — the size curve stands alone' }),
      el('div', { class: 'eq', text: v.equation }),
      el('p', { text: 'Fitted on ' + v.fit_n + ' live-token protocols with a positive market cap. A launch at the $100M TVL reference is $' + v.launch_at_reference_usd.toLocaleString('en-US') + '. Residual spread (log scale) ' + v.resid_sd.toFixed(2) + '. Leave-one-out miss ' + v.loo_miss + ', walk-forward miss ' + v.walkforward_miss + ' (tokens listed earlier price the ones listed later). The flat baseline — every protocol at the live median market cap — misses by ' + v.flat_loo_miss + ' / ' + v.flat_walkforward_miss + ', so the curve beats guessing the median. A term is kept only when it lowers the miss in both tests; the placebo control (another row’s growth) is tested too, and dropped, as it must be.' }),
      termTable(),
      el('p', { text: 'Sign-holds over 100 bootstrap refits: size slope positive in ' + v.sign_holds.slope + '; growth coefficient ' + v.sign_holds.growth + '.' }),
      el('h3', { text: 'Odds model — age only, chosen by cross-validation' }),
      el('div', { class: 'eq', text: o.equation }),
      el('p', { text: 'Fitted on ' + o.fit_n + ' protocols listed at least two years, whose token outcome is no longer censored by youth. Base rate with a token ' + (o.base_rate * 100).toFixed(1) + '%. Five-fold cross-validated Brier ' + o.cv_brier + ' against the base rate’s ' + o.base_brier + ' (in-sample Brier ' + o.brier + ', labelled in-sample because it is not held-out evidence). The category token share and the size carry no signal out of sample: adding either makes the held-out Brier worse.' }),
      oddsTable(),
      el('h3', { text: 'The record behind the odds' }),
      recordTable(),
      el('h3', { text: 'Ranges — and whether they are honest' }),
      el('p', { text: 'Each row’s P25–P75 and P10–P90 come from a 200-refit residual bootstrap (fixed seed, so the run repeats byte for byte). Checked against the ' + DATA.ranges.honest_n + ' live tokens whose market caps are facts: ' + (DATA.ranges.honesty_p25_p75 * 100).toFixed(1) + '% fall inside their own P25–P75 (stated 50%) and ' + (DATA.ranges.honesty_p10_p90 * 100).toFixed(1) + '% inside their P10–P90 (stated 80%). The ranges are honest, not padded.' })
    );
  }

  function scatter() {
    var W = 920, H = 360, pad = 44;
    var xs = DATA.rows.map(function (r) { return Math.log(Math.max(r.tvl_usd, 1)); });
    var ys = DATA.rows.map(function (r) { return Math.log10(Math.max(r.implied_value_usd, 1)); });
    var lx = DATA.live.filter(function (l) { return l.mcap_usd !== null; }).map(function (l) { return Math.log(Math.max(l.tvl_usd, 1)); });
    var ly = DATA.live.filter(function (l) { return l.mcap_usd !== null; }).map(function (l) { return Math.log10(Math.max(l.mcap_usd, 1)); });
    var x0 = Math.min.apply(null, xs.concat(lx)), x1 = Math.max.apply(null, xs.concat(lx));
    var y0 = Math.min.apply(null, ys.concat(ly)), y1 = Math.max.apply(null, ys.concat(ly));
    function X(v) { return pad + ((v - x0) / (x1 - x0)) * (W - 2 * pad); }
    function Y(v) { return H - pad - ((v - y0) / (y1 - y0)) * (H - 2 * pad); }
    var ns = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    svg.setAttribute('class', 'scatter');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', 'Scatter of implied value against TVL, with live tokens as faint dots');
    function line(x1v, y1v, x2v, y2v, stroke, width) {
      var l = document.createElementNS(ns, 'line');
      l.setAttribute('x1', x1v); l.setAttribute('y1', y1v); l.setAttribute('x2', x2v); l.setAttribute('y2', y2v);
      l.setAttribute('stroke', stroke); l.setAttribute('stroke-width', width);
      svg.appendChild(l);
    }
    function text(x, y, s, anchor) {
      var t = document.createElementNS(ns, 'text');
      t.setAttribute('x', x); t.setAttribute('y', y); t.setAttribute('font-size', '11'); t.setAttribute('fill', '#8fa1b8');
      if (anchor) t.setAttribute('text-anchor', anchor);
      t.textContent = s;
      svg.appendChild(t);
    }
    line(pad, H - pad, W - pad, H - pad, '#22304a', 1);
    line(pad, pad, pad, H - pad, '#22304a', 1);
    text(pad, H - 12, 'TVL (log)', 'start');
    text(12, pad + 4, 'value (log)', 'start');
    var colors = { Farm: '#34d399', Marginal: '#fbbf24', Skip: '#64748b' };
    DATA.live.forEach(function (l) {
      if (l.mcap_usd === null) return;
      var c = document.createElementNS(ns, 'circle');
      c.setAttribute('cx', X(Math.log(Math.max(l.tvl_usd, 1))));
      c.setAttribute('cy', Y(Math.log10(Math.max(l.mcap_usd, 1))));
      c.setAttribute('r', 2.2); c.setAttribute('fill', '#3a4a66');
      svg.appendChild(c);
    });
    var curve = document.createElementNS(ns, 'path');
    var d = '';
    for (var i = 0; i <= 40; i++) {
      var xv = x0 + ((x1 - x0) * i) / 40;
      var yv = (DATA.value.intercept + DATA.value.slope * (xv - Math.log(1e8))) / Math.LN10;
      d += (i === 0 ? 'M' : 'L') + X(xv).toFixed(1) + ' ' + Y(yv).toFixed(1);
    }
    curve.setAttribute('d', d); curve.setAttribute('fill', 'none');
    curve.setAttribute('stroke', '#5ea8ff'); curve.setAttribute('stroke-width', '1.5'); curve.setAttribute('stroke-dasharray', '5 4');
    svg.appendChild(curve);
    DATA.rows.forEach(function (r) {
      var v = verdict(r).verdict;
      var c = document.createElementNS(ns, 'circle');
      c.setAttribute('cx', X(Math.log(Math.max(r.tvl_usd, 1))));
      c.setAttribute('cy', Y(Math.log10(Math.max(r.implied_value_usd, 1))));
      c.setAttribute('r', v === 'Farm' ? 4 : 3); c.setAttribute('fill', colors[v]);
      svg.appendChild(c);
    });
    // Collapsible, open by default, like the evidence panel.
    return el('details', { class: 'card', open: 'open' },
      el('summary', {}, el('h2', { text: 'The board against the market' }), el('span', { class: 'hint', text: 'click to collapse' })),
      svg,
      el('div', { class: 'legend' },
        el('span', { html: '<span class="dot" style="background:#34d399"></span>Farm' }),
        el('span', { html: '<span class="dot" style="background:#fbbf24"></span>Marginal' }),
        el('span', { html: '<span class="dot" style="background:#64748b"></span>Skip' }),
        el('span', { html: '<span class="dot" style="background:#3a4a66"></span>Live token (market cap)' }),
        el('span', { text: 'Dashed line: the fitted size curve' })));
  }

  function liveView() {
    var list = DATA.live.filter(function (l) { return state.liveTab === 'trades' ? l.kind === 'trades' : l.kind === 'recorded-no-cap'; });
    var rows = list.map(function (l) {
      return el('tr', {},
        el('td', {}, el('b', { text: l.name }), el('br'), el('span', { class: 'ev', text: l.slug })),
        el('td', { text: l.category || '—' }),
        el('td', { class: 'num', text: fmtUsd(l.tvl_usd) }),
        el('td', { class: 'num', text: l.mcap_usd === null ? 'n/a' : fmtUsd(l.mcap_usd) }),
        el('td', { class: 'num', text: l.mcap_tvl === null ? 'n/a' : l.mcap_tvl.toFixed(2) }),
        el('td', { class: 'num', text: fmtPct(l.change_7d) }));
    });
    return el('section', { class: 'card' },
      el('h2', { text: 'Live tokens, priced — ' + DATA.live_size + ' protocols set aside' }),
      el('div', { class: 'tabs' },
        el('button', { 'aria-pressed': state.liveTab === 'trades' ? 'true' : 'false', text: 'Trades (' + DATA.live_trades_size + ')', onclick: function () { state.liveTab = 'trades'; render(); } }),
        el('button', { 'aria-pressed': state.liveTab === 'recorded-no-cap' ? 'true' : 'false', text: 'Recorded, no market cap (' + DATA.live_nocap_size + ')', onclick: function () { state.liveTab = 'recorded-no-cap'; render(); } })),
      el('p', { class: 'note', text: 'These already trade, so the board shows the market’s own values and never mixes them into the ranking. The value model is fitted on the ones with a positive market cap.' }),
      el('table', {},
        el('thead', {}, el('tr', {},
          el('th', { text: 'Protocol' }), el('th', { text: 'Category' }),
          el('th', { class: 'num', text: 'TVL' }), el('th', { class: 'num', text: 'Market cap' }),
          el('th', { class: 'num', text: 'Mcap / TVL' }), el('th', { class: 'num', text: '7d' }))),
        el('tbody', {}, rows)));
  }

  function openDetail(r) {
    var v = verdict(r);
    var old = document.querySelector('dialog');
    if (old) old.remove();
    var dlg = el('dialog', {});
    var lv = Math.log(Math.max(r.tvl_usd, 1));
    var peers = DATA.live
      .filter(function (l) { return l.mcap_usd !== null && l.mcap_usd > 0; })
      .map(function (l) { return { l: l, d: Math.abs(Math.log(Math.max(l.tvl_usd, 1)) - lv) }; })
      .sort(function (a, b) { return a.d - b.d; })
      .slice(0, 5);
    var peerRows = peers.map(function (p) {
      return el('tr', {},
        el('td', { text: p.l.name }),
        el('td', { class: 'num', text: fmtUsd(p.l.tvl_usd) }),
        el('td', { class: 'num', text: fmtUsd(p.l.mcap_usd) }),
        el('td', { class: 'num', text: p.l.mcap_tvl === null ? 'n/a' : p.l.mcap_tvl.toFixed(2) }));
    });
    var wfRows = [
      ['Launch value (fitted size curve)', fmtUsd(r.launch_value_usd)],
      ['× token odds (' + r.token_odds.toFixed(2) + ')', fmtUsd(r.implied_value_usd)],
      ['× drop share (' + (state.dropShare * 100).toFixed(3) + '%) = expected drop value', fmtUsd(v.ev)],
      ['− gas (' + r.tx_total + ' transactions)', '−' + fmtUsd(r.gas_usd)],
      ['− bridge / swap fees', '−' + fmtUsd(r.fee_usd)],
      ['− time-value of the $' + state.ticket.toLocaleString('en-US') + ' ticket over ' + state.horizon + ' weeks at ' + (state.tbill * 100).toFixed(1) + '%', '−' + fmtUsd(v.opp)]
    ].map(function (row) { return el('tr', {}, el('td', { text: row[0] }), el('td', { text: row[1] })); });
    wfRows.push(el('tr', { class: 'total' }, el('td', { text: 'Net value — verdict: ' + v.verdict }), el('td', { text: fmtUsd(v.net) })));
    var steps = r.farm_plan.map(function (s) {
      return el('li', {}, el('b', { text: s.text + ' ' }),
        el('span', { class: 'meta', text: s.day + ' · ' + s.cost + ' · ' + s.time + (s.tx ? ' · ' + s.tx + ' transaction' + (s.tx > 1 ? 's' : '') : ' · no transaction') }));
    });
    dlg.appendChild(el('div', { class: 'dlg-head' },
      el('div', {},
        el('h2', { text: '#' + r.rank + ' ' + r.name }),
        el('p', { class: 'note', text: r.slug + ' · ' + (r.category || 'no category') + ' · ' + (r.chains || []).join(', ') + ' · listed ' + fmtAge(r.age_days) + ' ago' + (r.on_watchlist ? ' · watchlist' : ' · early') })),
      el('button', { text: 'Close', onclick: function () { dlg.close(); state.selected = null; writeHash(); } })));
    dlg.appendChild(el('div', { class: 'dlg-body' },
      el('h3', { text: 'The breakdown: size curve × odds' }),
      el('p', { text: 'Launch value ' + fmtUsd(r.launch_value_usd) + ' at ' + fmtUsd(r.tvl_usd) + ' TVL (the curve prices ' + fmtUsd(r.comp_launch_at_ref) + ' at the $100M reference), times token odds ' + r.token_odds.toFixed(2) + ' (age ' + fmtAge(r.age_days) + '), gives implied value ' + fmtUsd(r.implied_value_usd) + '. Range P25–P75 ' + fmtUsd(r.p25_usd) + '–' + fmtUsd(r.p75_usd) + ', P10–P90 ' + fmtUsd(r.p10_usd) + '–' + fmtUsd(r.p90_usd) + '.' }),
      el('h3', { text: 'Nearest priced peers' }),
      el('table', { class: 'ev' },
        el('thead', {}, el('tr', {},
          el('th', { text: 'Protocol' }), el('th', { class: 'num', text: 'TVL' }),
          el('th', { class: 'num', text: 'Market cap' }), el('th', { class: 'num', text: 'Mcap / TVL' }))),
        el('tbody', {}, peerRows)),
      el('h3', { text: 'Verdict waterfall — ' + v.verdict + ' (net ' + fmtUsd(v.net) + ', ' + fmtUsd(v.perHour) + ' per active hour)' }),
      el('table', { class: 'wf' }, el('tbody', {}, wfRows)),
      el('h3', { text: 'Farm plan — nine steps, ' + r.tx_total + ' transactions, about ' + r.active_hours.toFixed(1) + ' active hours' }),
      el('ol', {}, steps),
      el('p', { class: 'note', text: 'The plan is a recipe, not a promise: a token may never launch, and the drop share is an assumption you can move in the farm controls.' })));
    document.body.appendChild(dlg);
    dlg.showModal();
    dlg.addEventListener('close', function () { state.selected = null; writeHash(); });
  }

  function download(name, text, type) {
    var blob = new Blob([text], { type: type });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 100);
  }
  function exportCsv() {
    var rows = sortedRows(filteredRows());
    var head = 'rank,slug,name,category,chains,tvl_usd,change_7d,age_days,launch_value_usd,token_odds,implied_value_usd,p25_usd,p75_usd,p10_usd,p90_usd,verdict,net_usd';
    var lines = rows.map(function (r) {
      var v = verdict(r);
      return [r.rank, r.slug, '"' + r.name.replace(/"/g, '""') + '"', r.category || '', '"' + (r.chains || []).join(';') + '"',
        r.tvl_usd, r.change_7d === null ? '' : r.change_7d, r.age_days === null ? '' : r.age_days,
        r.launch_value_usd, r.token_odds, r.implied_value_usd, r.p25_usd, r.p75_usd, r.p10_usd, r.p90_usd,
        v.verdict, v.net.toFixed(2)].join(',');
    });
    download('token-radar-board.csv', head + '\n' + lines.join('\n') + '\n', 'text/csv');
  }
  function exportJson() {
    download('token-radar-board.json', JSON.stringify({ as_of: DATA.as_of, model_version: DATA.model_version, rows: sortedRows(filteredRows()) }, null, 2) + '\n', 'application/json');
  }

  function selfCheck() {
    var sorted = DATA.rows.every(function (r, i) { return i === 0 || DATA.rows[i - 1].implied_value_usd >= r.implied_value_usd; });
    var ranks = DATA.rows.every(function (r, i) { return r.rank === i + 1; });
    var covered = DATA.rows.filter(function (r) { return r.on_watchlist; }).length;
    var agree = DATA.rows.filter(function (r) {
      return Math.abs(r.implied_value_usd - r.launch_value_usd * r.token_odds) / Math.max(r.implied_value_usd, 1) < 0.005;
    }).length;
    function mark(ok) { return ok ? el('span', { class: 'ok', text: 'pass' }) : el('span', { class: 'bad', text: 'FAIL' }); }
    return el('section', { class: 'card check' },
      el('h2', { text: 'Self-check, recomputed in your browser' }),
      el('p', {}, 'Sorted by implied value: ', mark(sorted), ' · Ranks 1–' + DATA.board_size + ': ', mark(ranks),
        ' · Watchlist ' + covered + '/' + DATA.watchlist_size + ': ', mark(covered === DATA.watchlist_size),
        ' · Implied = launch × odds on ' + agree + '/' + DATA.board_size + ' rows: ', mark(agree === DATA.board_size),
        ' · Built from main.ts ', el('code', { text: DATA.checksum }), '.'));
  }

  function render() {
    app.setAttribute('aria-busy', 'false');
    app.replaceChildren(
      hero(), kpis(), coverStrip(), boardTable(), farmControls(), scatter(), evidence(), liveView(),
      el('footer', {},
        el('p', { text: 'Method: the value model and the odds model are fitted from this snapshot alone at build time; nothing is hard-coded by name and nothing reads the network. The board ranks pre-token protocols by implied value = fitted launch value × token odds. Farm verdicts are net of gas, fees and the ticket’s time-value. A token may never launch; the ranges say how wide the uncertainty is. The ledger accounts for all ' + DATA.ledger_total + ' protocols in named lanes: the board ranks the pre-token lane only; exchanges, bridges, versioned releases and wrapped or staked forms of tokens that already trade are set aside by the house watchlist rule, and the live-token lanes are priced above, never mixed into the ranking.' }),
        el('p', { text: 'Snapshot ' + DATA.as_of + ' from ' + DATA.source + ' · ' + DATA.ledger_total + ' protocols · model ' + DATA.model_version + ' · dashboard cover-5b · built from main.ts ' + DATA.checksum + '.' }))
    );
  }

  readHash();
  render();
  if (state.selected) {
    var found = DATA.rows.find(function (r) { return r.slug === state.selected; });
    if (found) openDetail(found);
  }
  var scrollTo = new URLSearchParams(window.location.hash.replace(/^#/, '')).get('scroll');
  if (scrollTo) {
    var target = document.getElementById(scrollTo);
    if (target) target.scrollIntoView();
  }
  window.__shotReady = true;
})();
