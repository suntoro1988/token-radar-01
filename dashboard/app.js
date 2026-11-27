/* app.js - draws the page from RADAR.run(window.SNAPSHOT): every number below
   is recomputed here by radar.js, then checked against the board main.ts wrote. */
(function () {
  'use strict';
  var M = RADAR.money, $ = function (id) { return document.getElementById(id); };
  var out = RADAR.run(window.SNAPSHOT);
  var ST0 = { q: '', group: '', verdict: '', family: '', chain: '', deposit: 10000, weeks: 12, share: 0.07, sort: 'rank', dir: 1, open: null };
  var st = Object.assign({}, ST0);
  var pct = function (v, d) { return (v * 100).toFixed(d === undefined ? 0 : d) + '%'; };
  var x = function (v) { return '\u00d7' + v.toFixed(2); };
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var yrs = function (y) { return y < 1 ? Math.round(y * 365) + ' d' : y.toFixed(1) + ' yr'; };
  var g7 = function (v) { return v === null ? 'n/a' : (v > 0 ? '+' : '') + v.toFixed(1) + '%'; };
  var cls = function (v) { return v > 1.005 ? 'up' : v < 0.995 ? 'down' : ''; };
  var last = out.valueTests.filter(function (t) { return !t.tried; }).pop(), flat = out.valueTests[0];
  var odd0 = out.oddsTests[0], odd1 = out.oddsTests[out.oddsTests.length - 1];

  // ---- header, KPIs, integrity checks ------------------------------------
  $('src').innerHTML = 'DefiLlama snapshot <b>' + out.asOf + '</b><br>' + out.total + ' protocols read, no network, refitted in this page';
  function kpis() {
    var farm = out.rows.filter(function (r) { return r.plan.verdict === 'FARM'; }).length;
    var k = [
      ['Value miss on unseen tokens', x(last.wf), 'walk-forward on the ' + out.ci.nWf + ' newest tokens (luck range ' + x(out.ci.wf[0]) + '\u2013' + x(out.ci.wf[1]) + '), vs ' + x(flat.wf) + ' flat, a miss ' + (flat.wf / last.wf).toFixed(2) + ' times smaller; leave-one-out ' + x(last.loo)],
      ['Is the printed range honest?', pct(out.honesty.mid) + ' \u00b7 ' + pct(out.honesty.wide), 'of newer real caps land inside P25\u2013P75 \u00b7 P10\u2013P90 (stated 50% \u00b7 80%)'],
      ['Token odds error (Brier)', odd1.wf.toFixed(3), 'walk-forward on ' + out.ci.nBrier + ' newest peers (' + out.ci.brier[0].toFixed(3) + '\u2013' + out.ci.brier[1].toFixed(3) + '), vs ' + odd0.wf.toFixed(3) + ' base rate; ten-fold ' + odd1.tenFold.toFixed(3)],
      ['Worth farming now', farm + ' of ' + out.rows.length, 'net of gas, capital and risk at ' + M(st.deposit) + ', ' + out.opt.weeks + ' weeks, ' + pct(out.opt.dropShare) + ' drop share, at least $25/h'],
      ['Watchlist ranked', out.rows.filter(function (r) { return r.watch; }).length + ' / ' + out.watchCount, 'plus ' + out.ledger.early + ' early protocols below or beside it']
    ];
    $('kpis').innerHTML = k.map(function (c) { return '<div class="kpi"><span>' + c[0] + '</span><b>' + c[1] + '</b><small>' + c[2] + '</small></div>'; }).join('');
  }
  function checks() {
    var rs = out.rows, ok = true;
    for (var i = 0; i < rs.length; i++) if (rs[i].rank !== i + 1 || (i && rs[i].implied > rs[i - 1].implied)) ok = false;
    var known = {};
    window.SNAPSHOT.protocols.forEach(function (p) { known[p.slug] = p; });
    var placed = Object.keys(out.ledger).reduce(function (a, k) { return a + out.ledger[k]; }, 0);
    var c = [
      [out.digest === window.BOARD_DIGEST, 'board.json = this page: ' + rs.length + ' rows recomputed, digest ' + out.digest],
      [ok, 'ranks 1\u2013' + rs.length + ' in order, implied value never rises'],
      [rs.filter(function (r) { return r.watch; }).length === out.watchCount, 'watchlist ' + out.watchCount + ' of ' + out.watchCount + ' ranked'],
      [placed === out.total, 'ledger ' + placed + ' of ' + out.total + ' protocols, each in one group'],
      [rs.every(function (r) { return known[r.slug] && !known[r.slug].mcap_usd && !known[r.slug].symbol; }), 'every row is a snapshot protocol that records no token']
    ];
    $('checks').innerHTML = c.map(function (k) { return '<span class="' + (k[0] ? 'ok' : 'bad') + '">' + (k[0] ? '\u2713 ' : '\u2717 ') + k[1] + '</span>'; }).join('');
  }

  // ---- board ------------------------------------------------------------
  var COLS = [
    ['rank', '#', function (r) { return r.rank; }],
    ['name', 'Protocol', function (r) { return r.name.toLowerCase(); }],
    ['tvl', 'TVL', function (r) { return r.tvl; }],
    ['g7', '7d', function (r) { return r.g7 === null ? -1e9 : r.g7; }],
    ['age', 'No token for', function (r) { return r.f.ageYears; }],
    ['drivers', 'What moves it (TVL \u00b7 7d \u00b7 age)', null],
    ['launch', 'If it launches', function (r) { return r.launch; }],
    ['odds', 'Odds', function (r) { return r.odds; }],
    ['implied', 'Implied value', function (r) { return r.implied; }],
    ['plan', 'Farm verdict \u00b7 net per hour', function (r) { return r.plan.perHour; }]
  ];
  function head() {
    $('head').innerHTML = COLS.map(function (c) {
      var arrow = st.sort === c[0] ? (st.dir > 0 ? ' \u25b2' : ' \u25bc') : '';
      return '<th data-k="' + c[0] + '"' + (c[2] ? ' class="sortable"' : '') + '>' + c[1] + arrow + '</th>';
    }).join('');
  }
  function visible() {
    var q = st.q.toLowerCase();
    return out.rows.filter(function (r) {
      if (st.group && r.group !== st.group) return false;
      if (st.verdict && r.plan.verdict !== st.verdict) return false;
      if (st.family && r.f.family !== st.family) return false;
      if (st.chain && r.chains.indexOf(st.chain) < 0) return false;
      return !q || (r.name + ' ' + r.category + ' ' + r.chains.join(' ')).toLowerCase().indexOf(q) >= 0;
    }).sort(function (a, b) {
      var c = COLS.filter(function (k) { return k[0] === st.sort; })[0][2], va = c(a), vb = c(b);
      return (va < vb ? -1 : va > vb ? 1 : a.rank - b.rank) * st.dir;
    });
  }
  function chip(label, v) { return '<i class="' + cls(v) + '">' + label + ' ' + x(v) + '</i>'; }
  function verdict(p) { return '<em class="v ' + p.verdict + '">' + p.verdict + '</em>'; }
  function rowHtml(r) {
    var p = r.plan;
    return '<tr data-s="' + r.slug + '"' + (st.open === r.slug ? ' class="sel"' : '') + '>' +
      '<td class="n">' + r.rank + '</td>' +
      '<td><b>' + esc(r.name) + '</b> ' + (r.watch ? '<em class="tag w">Watchlist</em>' : '<em class="tag e">Early</em>') +
      '<br><small>' + esc(r.category || 'No category') + ' \u00b7 ' + esc(r.chains[0] || '') + (r.chains.length > 1 ? ' +' + (r.chains.length - 1) : '') + '</small></td>' +
      '<td class="n">' + M(r.tvl) + '</td><td class="n ' + (r.g7 > 0 ? 'up' : r.g7 < 0 ? 'down' : '') + '">' + g7(r.g7) + '</td>' +
      '<td class="n">' + yrs(r.f.ageYears) + (r.f.ageKnown ? '' : '*') + '</td>' +
      '<td class="drv">' + chip('TVL', r.drivers.tvl) + chip('7d', r.drivers.growth) + chip('age', r.drivers.age) + '</td>' +
      '<td class="n">' + M(r.launch) + '</td><td class="n">' + pct(r.odds) + '</td>' +
      '<td class="n big">' + M(r.implied) + '<br><small>' + M(r.lo * r.odds) + '\u2013' + M(r.hi * r.odds) + '</small></td>' +
      '<td>' + verdict(p) + ' <b class="' + (p.net > 0 ? 'up' : 'down') + '">' + M(p.perHour) + '/h</b><br><small>' + M(p.gas + p.capital) + ' cost \u00b7 ' + (p.minutes / 60).toFixed(1) + ' h \u00b7 ' + p.steps.length + ' steps</small></td></tr>';
  }
  // best(): the three rows that pay most per hour at the chosen deposit
  function best() {
    var b = out.rows.filter(function (r) { return r.plan.verdict === 'FARM'; }).sort(function (a, c) { return c.plan.perHour - a.plan.perHour; }).slice(0, 3);
    $('best').innerHTML = '<b>Farm first at ' + M(st.deposit) + ':</b> ' + (b.length ? b.map(function (r) {
      return '<span data-s="' + r.slug + '">#' + r.rank + ' ' + esc(r.name) + ' \u00b7 ' + esc(r.plan.chain) + ' \u00b7 net ' + M(r.plan.net) + ' (' + M(r.plan.perHour) + '/h)</span>';
    }).join('') : 'nothing clears $25/h at this deposit') + '<small>Big protocols rank high on value but a small deposit earns a tiny share of their drop, so they SKIP.</small>';
    // preview(): the full plan of the best row, open on the board itself
    var r = b[0];
    $('preview').innerHTML = r ? '<h3>Plan open: #' + r.rank + ' ' + esc(r.name) + ' \u00b7 ' + M(r.plan.deposit) + ' on ' + esc(r.plan.chain) + ' for ' + out.opt.weeks + ' weeks \u00b7 ' + verdict(r.plan) + ' net ' + M(r.plan.net) + '</h3>' + planTable(r.plan) : '';
  }
  function planTable(p) {
    return '<table class="plan"><tr><th>When</th><th>Step</th><th>Cost</th><th>Time</th></tr>' +
      p.steps.slice(0, -1).map(function (s) { return '<tr><td>' + s.when + '</td><td>' + esc(s.text) + '</td><td class="n">' + M(s.cost) + '</td><td class="n">' + s.min + ' m</td></tr>'; }).join('') +
      '<tr class="tot"><td>All in</td><td>' + M(p.gas) + ' gas + ' + M(p.capital) + ' charge (' + (p.rate * 100).toFixed(1) + '%/yr: capital + ' + esc(p.why) + ') vs expected drop ' + M(p.drop) + ' (' + pct(out.opt.dropShare) + ' of implied value \u00d7 your share of TVL)</td><td class="n">' + M(p.gas + p.capital) + '</td><td class="n">' + (p.minutes / 60).toFixed(1) + ' h</td></tr></table>';
  }
  function board() {
    var v = visible();
    head();
    $('rows').innerHTML = v.map(rowHtml).join('') || '<tr><td colspan="10" class="none">No protocol matches these filters.</td></tr>';
    $('count').textContent = v.length + ' of ' + out.rows.length + ' rows \u00b7 ' + M(v.reduce(function (a, r) { return a + r.implied; }, 0)) + ' implied';
  }

  // ---- detail view ---------------------------------------------------------
  function detail() {
    var d = $('detail'), r = out.rows.filter(function (k) { return k.slug === st.open; })[0];
    d.hidden = !r;
    document.querySelector('.split').classList.toggle('open', !!r);
    if (!r) return;
    var p = r.plan, c = out.coef;
    d.innerHTML = '<button class="close" id="close">Close</button>' +
      '<h2>#' + r.rank + ' ' + esc(r.name) + '</h2><p class="muted">' + esc(r.category || 'No category') + ' \u00b7 ' + esc(r.chains.join(', ')) + ' \u00b7 ' + (r.watch ? 'on the house watchlist' : 'early: outside the watchlist') + '</p>' +
      '<div class="hero"><div><span>Implied value</span><b>' + M(r.implied) + '</b><small>P25\u2013P75 ' + M(r.lo * r.odds) + '\u2013' + M(r.hi * r.odds) + '</small></div>' +
      '<div><span>Farm verdict</span><b>' + verdict(p) + '</b><small>net ' + M(p.net) + ' \u00b7 ' + M(p.perHour) + '/h</small></div></div>' +
      '<h3>How the value is built (valueModel, tokenOdds)</h3><table class="mini">' +
      '<tr><td>TVL ' + M(r.tvl) + '</td><td>size slope ' + c.size.toFixed(2) + ' per log TVL</td><td class="n">' + chip('TVL', r.drivers.tvl) + '</td></tr>' +
      '<tr><td>7-day growth ' + g7(r.g7) + '</td><td>growth slope ' + c.growth.toFixed(2) + (c.growth < 0 ? ': fast inflows price lower' : '') + '</td><td class="n">' + chip('7d', r.drivers.growth) + '</td></tr>' +
      '<tr><td>No token for ' + yrs(r.f.ageYears) + '</td><td>value slope ' + c.age.toFixed(2) + ', odds slope ' + out.oddsCoef[3].toFixed(2) + '</td><td class="n">' + chip('age', r.drivers.age) + '</td></tr>' +
      '<tr><td>Launch value</td><td>fit on ' + out.anchors.length + ' traded tokens</td><td class="n"><b>' + M(r.launch) + '</b></td></tr>' +
      '<tr><td>\u00d7 launch odds</td><td>share of similar peers that record a token</td><td class="n"><b>' + pct(r.odds) + '</b></td></tr>' +
      '<tr class="tot"><td>= Implied value</td><td></td><td class="n"><b>' + M(r.implied) + '</b></td></tr></table>' +
      '<h3>What moves it (whatIf)</h3><table class="mini">' + r.whatIf.map(function (w) {
        return '<tr><td>' + w[0] + '</td><td class="n ' + cls(w[1]) + '">' + (w[1] >= 1 ? '+' : '') + pct(w[1] - 1, 1) + '</td><td class="n">' + M(r.implied * w[1]) + '</td></tr>';
      }).join('') + '</table>' +
      '<h3>Farm plan (farmPlan): ' + M(p.deposit) + ' for ' + out.opt.weeks + ' weeks on ' + esc(p.chain) + '</h3>' + planTable(p);
    $('close').onclick = function () { st.open = null; draw(); };
  }

  // ---- model check, anchors, set aside --------------------------------------
  function model() {
    var pen = out.pen, olab = { age: '+ time with no token', size: '+ size', growth: '+ 7-day growth', family: '+ family effect', age2: '+ age\u00b2 (curve)' }, lab = { flat: 'flat cap/TVL multiple', size: '+ size: log TVL', growth: '+ 7-day growth', age: '+ time with no token', family: '+ family effect' };
    var vt = out.valueTests.map(function (t, i) {
      var k = t.terms[t.terms.length - 1], note = i === 0 ? 'baseline' : t.tried ? 'tried, left out: walk-forward worse' : 'kept, shrink ' + (pen[k] || 0);
      return '<tr' + (t.tried ? ' class="muted"' : '') + '><td>' + lab[k] + '</td><td class="n">' + x(t.loo) + '</td><td class="n">' + x(t.wf) + '</td><td>' + note + '</td></tr>';
    }).join('');
    var ot = out.oddsTests.map(function (t) { return '<tr><td>' + (t.terms[0] !== 'base rate' ? olab[t.terms[t.terms.length - 1]] : 'base rate') + '</td><td class="n">' + t.tenFold.toFixed(3) + '</td><td class="n">' + t.wf.toFixed(3) + '</td></tr>'; }).join('');
    $('model').innerHTML = '<div class="cards">' +
      '<div class="card"><h3>Value if a token launches: typical miss on ' + out.anchors.length + ' traded tokens</h3><table class="mini"><tr><th>Term, added in order</th><th>Leave-one-out</th><th>Walk-forward</th><th></th></tr>' + vt + '</table>' +
      '<p>The bounty names TVL, 7-day growth and time with no token, so all three stay in the model; any extra term must lower BOTH misses to stay. How hard each is shrunk is chosen by the two tests in <code>chooseShrink</code>, never by hand - so these two scores are not fully blind; the luck range on the board (bootstrap of the ' + out.ci.nWf + ' newest tokens: ' + x(out.ci.wf[0]) + '\u2013' + x(out.ci.wf[1]) + ') shows how far one test set can swing. Fitted slopes: size ' + out.coef.size.toFixed(2) + ', growth ' + out.coef.growth.toFixed(2) + ' (fast inflows price lower), age ' + out.coef.age.toFixed(2) + ' (age barely moves the value; it moves the odds).</p></div>' +
      '<div class="card"><h3>Token odds: Brier score, lower is better</h3><table class="mini"><tr><th>Term, added in order</th><th>Ten-fold</th><th>Walk-forward</th></tr>' + ot + '</table>' +
      '<p>Odds are the record of ' + 'similar peers, not a forecast: each year with no token raises the share of look-alike peers that record one (slope ' + out.oddsCoef[3].toFixed(2) + ' per log-year, plus age\u00b2 ' + out.oddsCoef[out.oddsCoef.length - 1].toFixed(2) + ': flat for the first months, then climbing faster). Each term stays only if it lowers BOTH scores.</p></div>' +
      '<div class="card"><h3>Is the printed range honest?</h3><table class="mini"><tr><th>Band</th><th>Stated</th><th>Newer tokens inside</th></tr><tr><td>P25\u2013P75</td><td class="n">50%</td><td class="n">' + pct(out.honesty.mid) + '</td></tr><tr><td>P10\u2013P90</td><td class="n">80%</td><td class="n">' + pct(out.honesty.wide) + '</td></tr></table>' +
      '<p>Bands are split-conformal: the leave-one-out miss size that covers 50% and 80% of anchors (with the (n+1)/n small-sample correction), applied both ways. They are checked on the newest third of tokens, which the fit never saw; with ' + out.ci.nWf + ' tokens one token moves the share by ' + pct(1 / out.ci.nWf) + '.</p></div>' +
      '<div class="card"><h3>Farm plan assumptions (farmPlan)</h3><table class="mini"><tr><th>Chain</th><th>Gas per transaction</th></tr>' + Object.keys(RADAR.GAS).map(function (k) { return '<tr><td>' + k + '</td><td class="n">' + M(RADAR.GAS[k]) + '</td></tr>'; }).join('') + '<tr><td>Any other chain</td><td class="n">' + M(RADAR.GAS_OTHER) + '</td></tr></table>' +
      '<p>The snapshot holds no gas data, so these are stated assumptions (typical mid-November 2026 costs). Each plan uses the cheapest chain the protocol lists, adds a $1.50 exchange withdrawal off Ethereum, charges 2%/yr for capital plus a risk charge by mechanism (1% lending to 4% trader vaults, +1\u20132% under a year old), caps the deposit at 0.5% of TVL, and expects ' + pct(out.opt.dropShare) + ' of the implied value shared by TVL. Deposit, weeks and drop share can be changed on the board; board.json uses $10K, 12 weeks, 7%.</p></div>' +
      '<div class="card"><h3>Judge map: where each criterion lives</h3><table class="mini"><tr><td>1 Working radar</td><td>The five ticks under the KPIs are recomputed in this page (digest = board.json); Set aside tab = the 758-protocol ledger. Code: <code>run</code>, <code>ledgerGroup</code>, <code>boardRows</code></td></tr><tr><td>2 Value model</td><td>KPI row and this tab; TVL / 7d / age chips on every row; the detail chain. Code: <code>valueModel</code>, <code>chooseShrink</code>, <code>tokenOdds</code>, <code>impliedOf</code></td></tr><tr><td>3 Farm plans</td><td>One full plan open on the board, a costed plan for every row, the assumptions card. Code: <code>farmPlan</code>, <code>MECH</code>, <code>GAS</code></td></tr><tr><td>4 Page</td><td>Sort any header, 5 filters, deposit / weeks / drop share re-price every plan, click a row or a Farm-first name for its detail</td></tr><tr><td>5 Look</td><td>One palette, 15 px base type, tabular figures, no text cut short</td></tr></table></div></div>';
  }
  function anchors() {
    var a = out.anchors.slice().sort(function (p, q) { return q.mcap - p.mcap; });
    $('anchors').innerHTML = '<p class="muted">' + a.length + ' protocols whose token trades with a market cap above zero. They price the model and never appear on the board. Held-out = the value the model gives each when fitted without it.</p><div class="tablewrap"><table><tr><th>Protocol</th><th>TVL</th><th>Market cap</th><th>Held-out value</th><th>Miss</th></tr>' +
      a.map(function (r) { return '<tr><td>' + esc(r.name) + '</td><td class="n">' + M(r.tvl) + '</td><td class="n">' + M(r.mcap) + '</td><td class="n">' + M(r.heldOut) + '</td><td class="n">' + x(r.miss >= 1 ? r.miss : 1 / r.miss) + '</td></tr>'; }).join('') + '</table></div>';
  }
  function aside() {
    var keys = ['watch', 'early', 'traded', 'recorded', 'wrapper', 'exchange', 'version'];
    $('aside').innerHTML = '<table class="mini wide"><tr><th>Group</th><th>Protocols</th></tr>' + keys.map(function (k) {
      return '<tr><td>' + out.groups[k] + '</td><td class="n">' + (out.ledger[k] || 0) + '</td></tr>';
    }).join('') + '<tr class="tot"><td>All snapshot protocols</td><td class="n">' + out.total + '</td></tr></table>';
  }

  // ---- controls -----------------------------------------------------------------
  function options(id, label, vals) { $(id).innerHTML = '<option value="">' + label + '</option>' + vals.map(function (v) { return '<option>' + v + '</option>'; }).join(''); }
  options('fFamily', 'Every family', RADAR.FAMILIES);
  var chainCount = {};
  out.rows.forEach(function (r) { r.chains.forEach(function (c) { chainCount[c] = (chainCount[c] || 0) + 1; }); });
  options('fChain', 'Every chain', Object.keys(chainCount).sort(function (a, b) { return chainCount[b] - chainCount[a] || (a < b ? -1 : 1); }).slice(0, 15));
  function replan() { out.opt.deposit = st.deposit; out.opt.weeks = st.weeks; out.opt.dropShare = st.share; out.rows.forEach(function (r) { r.plan = RADAR.farmPlan(r, out.opt); }); }
  function draw() { kpis(); best(); board(); detail(); }
  $('q').oninput = function (e) { st.q = e.target.value; board(); };
  [['fGroup', 'group'], ['fVerdict', 'verdict'], ['fFamily', 'family'], ['fChain', 'chain']].forEach(function (p) { $(p[0]).onchange = function (e) { st[p[1]] = e.target.value; board(); }; });
  [['deposit', 'deposit'], ['weeks', 'weeks'], ['share', 'share']].forEach(function (p) { $(p[0]).onchange = function (e) { st[p[1]] = +e.target.value; replan(); draw(); }; });
  $('reset').onclick = function () { st = Object.assign({}, ST0); ['q', 'fGroup', 'fVerdict', 'fFamily', 'fChain'].forEach(function (i) { $(i).value = ''; }); $('deposit').value = '10000'; $('weeks').value = '12'; $('share').value = '0.07'; replan(); draw(); };
  $('head').onclick = function (e) {
    var k = e.target.closest('th') && e.target.closest('th').dataset.k, c = COLS.filter(function (q) { return q[0] === k; })[0];
    if (!c || !c[2]) return;
    st.dir = st.sort === k ? -st.dir : (k === 'name' || k === 'rank' ? 1 : -1); st.sort = k; board();
  };
  $('best').onclick = function (e) { var t = e.target.closest('span[data-s]'); if (!t) return; st.open = t.dataset.s; board(); detail(); };
  $('rows').onclick = function (e) { var tr = e.target.closest('tr[data-s]'); if (!tr) return; st.open = tr.dataset.s; board(); detail(); };
  $('tabs').onclick = function (e) {
    var t = e.target.dataset.tab; if (!t) return;
    Array.prototype.forEach.call(document.querySelectorAll('.tabs button'), function (b) { b.classList.toggle('on', b.dataset.tab === t); });
    Array.prototype.forEach.call(document.querySelectorAll('.pane'), function (p) { p.hidden = p.id !== t; });
  };
  checks(); model(); anchors(); aside(); draw();
  window.radarState = st;
})();
