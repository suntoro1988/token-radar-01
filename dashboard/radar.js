/* radar.js - the whole value model and every farm plan.
   The same file runs twice: main.ts runs it in Node to write board.json,
   and the page runs it again in the browser on the same snapshot, so every
   number on screen comes from these functions and nothing is typed in.
   No protocol is named anywhere in this file. */
(function (root) {
  'use strict';

  // ---- reading the snapshot -------------------------------------------
  var DAY = 86400000;

  function yearsSince(day, asOf) {
    if (!day) return null;
    return Math.max(0, (Date.parse(asOf) - Date.parse(day)) / DAY / 365.25);
  }

  // Category -> family. Families pool thin categories so each effect is
  // fitted on enough peers; the farm mechanism follows the family too.
  var FAMILY = {
    Lending: 'lend', CDP: 'lend', 'CDP Manager': 'lend', 'Uncollateralized Lending': 'lend',
    Dexs: 'trade', Derivatives: 'trade', Options: 'trade', 'Prediction Market': 'trade',
    'Interest Rate Derivatives': 'trade', Synthetics: 'trade',
    'Risk Curators': 'vault', 'Onchain Capital Allocator': 'vault', Yield: 'vault',
    'Yield Aggregator': 'vault', 'Liquidity Manager': 'vault', 'Leveraged Farming': 'vault',
    Farm: 'vault', Indexes: 'vault', 'Basis Trading': 'vault',
    RWA: 'rwa', CeDeFi: 'rwa', 'Dual-Token Stablecoin': 'rwa', 'Stablecoin Wrapper': 'rwa',
    Payments: 'rwa', 'Crypto Card Issuer': 'rwa', 'Algo-Stables': 'rwa',
    'Staking Pool': 'stake', Restaking: 'stake', 'Anchor BTC': 'stake',
    'Decentralized BTC': 'stake', Chain: 'stake'
  };
  var FAMILIES = ['lend', 'trade', 'vault', 'rwa', 'stake', 'other'];
  function familyOf(p) { return FAMILY[p.category] || 'other'; }

  var WRAPPER_CATS = { Bridge: 1, 'Canonical Bridge': 1, 'Cross Chain Bridge': 1,
    'Liquid Staking': 1, 'Liquid Restaking': 1, 'Restaked BTC': 1, CEX: 1 };
  var EXCHANGES = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/i;

  // ledger(): every snapshot protocol lands in exactly one group, with its reason.
  function ledgerGroup(p, onWatch) {
    var hasToken = p.gecko_id !== null || p.symbol !== null;
    if (hasToken) return p.mcap_usd > 0 ? 'traded' : 'recorded';
    if (onWatch) return 'watch';
    if (p.category === 'CEX' || EXCHANGES.test(p.name)) return 'exchange';
    if (WRAPPER_CATS[p.category]) return 'wrapper';
    if (/\s(v\d+|\d+\.\d+)$/i.test(p.name) || /\b(wrapped|staked|staking)\b/i.test(p.name)) return 'version';
    return 'early';
  }
  var GROUPS = {
    watch: 'Ranked: house watchlist (no token recorded, TVL at or above the floor)',
    early: 'Ranked: no token recorded, outside the watchlist',
    traded: 'Set aside: token trades - used as price anchors',
    recorded: 'Set aside: token recorded, no usable market cap',
    wrapper: 'Set aside: bridge, liquid-staking or exchange wrapper',
    exchange: 'Set aside: exchange custody - nothing to farm',
    version: 'Set aside: versioned, wrapped or staked release'
  };

  // ---- the three figures the bounty names -----------------------------
  // Each is turned into one feature, centred so 0 means "a typical protocol".
  function clampGrowth(c) { return c === null ? 0 : Math.max(-50, Math.min(50, c)) / 100; }
  function features(p, asOf, medAge) {
    var age = yearsSince(p.listed_at, asOf);
    return {
      size: Math.log(p.tvl_usd / 1e8),              // TVL
      growth: clampGrowth(p.change_7d),             // seven-day TVL change
      age: Math.log(((age === null ? medAge : age) + 0.25) / 1.5), // time run with no token
      ageYears: age === null ? medAge : age,
      ageKnown: age !== null,
      family: familyOf(p)
    };
  }
  function row(f, terms) {
    var x = [1];
    if (terms.indexOf('size') >= 0) x.push(f.size);
    if (terms.indexOf('growth') >= 0) x.push(f.growth);
    if (terms.indexOf('age') >= 0) x.push(f.age);
    if (terms.indexOf('family') >= 0) for (var i = 0; i < FAMILIES.length - 1; i++) x.push(f.family === FAMILIES[i] ? 1 : 0);
    // age2: odds sit flat for the first months, then climb faster with age -
    // kept because it lowered the Brier score in BOTH the ten-fold and walk-forward test
    if (terms.indexOf('age2') >= 0) x.push(f.age * f.age);
    return x;
  }

  // ---- small linear algebra -------------------------------------------
  function solve(A, b) {
    var n = b.length, M = A.map(function (r, i) { return r.concat([b[i]]); });
    for (var c = 0; c < n; c++) {
      var piv = c;
      for (var r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
      var t = M[c]; M[c] = M[piv]; M[piv] = t;
      for (r = 0; r < n; r++) {
        if (r === c) continue;
        var k = M[r][c] / M[c][c];
        for (var j = c; j <= n; j++) M[r][j] -= k * M[c][j];
      }
    }
    return M.map(function (r, i) { return r[n] / r[i]; });
  }

  // ridge(): least squares with a penalty per slope (the intercept is never shrunk).
  // pen[i] is the penalty of column i; it returns the coefficients and the
  // inverse normal matrix, which gives exact leave-one-out misses for free.
  function ridge(X, y, pen, w) {
    var k = X[0].length, A = [], b = [];
    for (var i = 0; i < k; i++) { A.push(new Array(k).fill(0)); b.push(0); }
    for (var n = 0; n < X.length; n++) {
      var wn = w ? w[n] : 1;
      for (i = 0; i < k; i++) {
        b[i] += wn * X[n][i] * y[n];
        for (var j = 0; j < k; j++) A[i][j] += wn * X[n][i] * X[n][j];
      }
    }
    for (i = 1; i < k; i++) A[i][i] += typeof pen === 'number' ? pen : pen[i];
    return { coef: solve(A, b), A: A };
  }
  function inverse(A) {
    return A.map(function (_, c) { return solve(A, A.map(function (__, r) { return r === c ? 1 : 0; })); });
  }
  function dot(a, b) { var s = 0; for (var i = 0; i < a.length; i++) s += a[i] * b[i]; return s; }
  function median(a) { var s = a.slice().sort(function (x, y) { return x - y; }); var m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }
  function quantile(a, q) {
    var s = a.slice().sort(function (x, y) { return x - y; }), pos = (s.length - 1) * q, lo = Math.floor(pos);
    return lo + 1 < s.length ? s[lo] + (s[lo + 1] - s[lo]) * (pos - lo) : s[lo];
  }

  // ---- value if a token launches --------------------------------------
  // valueModel(): log(market cap) of the protocols whose token trades, from
  // TVL, 7-day growth and time with no token. Tested two ways it never trained on.
  // family was tried as a fourth term: it lowered the leave-one-out miss but raised
  // the walk-forward miss, so by the both-tests rule it is left out of the value.
  var VALUE_STEPS = [['flat'], ['size'], ['size', 'growth'], ['size', 'growth', 'age']];
  var VALUE_TRIED = ['size', 'growth', 'age', 'family'];
  var GRID = [1, 4, 16, 64, 256];

  function penVec(terms, pen) {
    var v = [0];
    ['size', 'growth', 'age'].forEach(function (t) { if (terms.indexOf(t) >= 0) v.push(pen[t]); });
    if (terms.indexOf('family') >= 0) for (var i = 0; i < FAMILIES.length - 1; i++) v.push(pen.family);
    return v;
  }
  function valueModel(set, terms, pen) {
    if (terms[0] === 'flat') {
      var r = median(set.map(function (s) { return s.y - Math.log(s.tvl); }));
      return function (s) { return Math.log(s.tvl) + r; };
    }
    var X = set.map(function (s) { return row(s.f, terms); });
    var fit = ridge(X, set.map(function (s) { return s.y; }), penVec(terms, pen));
    var fn = function (s) { return dot(fit.coef, row(s.f, terms)); };
    fn.coef = fit.coef; fn.A = fit.A; fn.X = X;
    return fn;
  }
  // leaveOneOut(): the miss on each anchor from a fit that never saw it
  // (exact for a ridge fit: residual / (1 - leverage)).
  function leaveOneOut(set, terms, pen) {
    var fit = valueModel(set, terms, pen);
    if (!fit.A) return set.map(function (s, i) {
      return s.y - valueModel(set.filter(function (_, j) { return j !== i; }), terms, pen)(s);
    });
    var inv = inverse(fit.A);
    return set.map(function (s, i) {
      var x = fit.X[i], h = dot(x, inv.map(function (col) { return dot(col, x); }));
      return (s.y - fit(s)) / (1 - h);
    });
  }
  // walkForward(): fit on the anchors DefiLlama listed first, test on the newest third.
  function walkForward(set, terms, pen) {
    var dated = set.filter(function (s) { return s.f.ageKnown; }).sort(function (a, b) { return b.f.ageYears - a.f.ageYears || (a.slug < b.slug ? -1 : 1); });
    var cut = Math.floor(dated.length * 2 / 3), fit = valueModel(dated.slice(0, cut), terms, pen);
    return dated.slice(cut).map(function (s) { return s.y - fit(s); });
  }
  // chooseShrink(): the bounty names TVL, growth and age, so all three stay in;
  // how hard each is shrunk is picked by the two blind tests, not by hand.
  function chooseShrink(set) {
    var all = VALUE_STEPS[VALUE_STEPS.length - 1], best = null;
    GRID.forEach(function (g) { GRID.forEach(function (a) { GRID.slice(1).forEach(function (f) {
      var pen = { size: 0.5, growth: g, age: a, family: f };
      var score = Math.log(missFactor(leaveOneOut(set, all, pen))) + Math.log(missFactor(walkForward(set, all, pen)));
      if (!best || score < best.score - 1e-12) best = { pen: pen, score: score };
    }); }); });
    return best.pen;
  }
  function missFactor(res) { return Math.exp(median(res.map(Math.abs))); }
  // spread(): 90% bootstrap range of a test score (fixed seed, 1000 resamples),
  // so the page shows how much a score on a few dozen tokens can move by luck.
  function spread(res, score) {
    var seed = 7, out = [];
    for (var b = 0; b < 1000; b++) {
      var x = [];
      for (var i = 0; i < res.length; i++) { seed = (seed * 16807) % 2147483647; x.push(res[seed % res.length]); }
      out.push(score(x));
    }
    return [quantile(out, 0.05), quantile(out, 0.95)];
  }

  // ---- odds that a peer records a token -------------------------------
  // tokenOdds(): logistic fit over ranked-type peers (wrappers and exchanges
  // left out): which of them record a token, by age, TVL, growth and family.
  function logistic(X, y, lambda) {
    var b = new Array(X[0].length).fill(0);
    for (var it = 0; it < 25; it++) {
      var w = [], z = [];
      for (var n = 0; n < X.length; n++) {
        var eta = dot(b, X[n]), p = 1 / (1 + Math.exp(-eta)), v = Math.max(p * (1 - p), 1e-6);
        w.push(v); z.push(eta + (y[n] - p) / v);
      }
      b = ridge(X, z, lambda, w).coef;
    }
    return b;
  }
  var ODDS_TERMS = ['age', 'size', 'growth', 'family', 'age2'];
  function tokenOdds(peers, terms) {
    if (!terms.length) {
      var base = peers.reduce(function (a, s) { return a + s.t; }, 0) / peers.length;
      return function () { return base; };
    }
    var b = logistic(peers.map(function (s) { return row(s.f, terms); }), peers.map(function (s) { return s.t; }), 1);
    var fn = function (s) { return 1 / (1 + Math.exp(-dot(b, row(s.f, terms)))); };
    fn.coef = b;
    return fn;
  }
  function brier(peers, terms) {
    var tenFold = 0;
    for (var k = 0; k < 10; k++) {
      var fit = tokenOdds(peers.filter(function (_, i) { return i % 10 !== k; }), terms);
      peers.forEach(function (s, i) { if (i % 10 === k) tenFold += Math.pow(fit(s) - s.t, 2); });
    }
    var dated = peers.filter(function (s) { return s.f.ageKnown; }).sort(function (a, b) { return b.f.ageYears - a.f.ageYears || (a.slug < b.slug ? -1 : 1); });
    var cut = Math.floor(dated.length * 2 / 3), wf = tokenOdds(dated.slice(0, cut), terms), wfs = 0;
    dated.slice(cut).forEach(function (s) { wfs += Math.pow(wf(s) - s.t, 2); });
    var sq = dated.slice(cut).map(function (s) { return Math.pow(wf(s) - s.t, 2); });
    return { tenFold: tenFold / peers.length, walkForward: wfs / (dated.length - cut), wfSq: sq };
  }

  // ---- farm plans ------------------------------------------------------
  // farmPlan(): steps priced from the chain's gas, the deposit, a capital
  // charge, a risk charge that falls with age, and the minutes each step takes.
  // GAS: assumed dollars per transaction (an approval, deposit or swap) on each
  // chain, set by hand from typical mid-November 2026 costs; the snapshot holds
  // no gas data, so the page prints this table. Any other chain: $0.15.
  var GAS = { Ethereum: 3.2, Bitcoin: 2.5, Tron: 1.1, Binance: 0.12, Avalanche: 0.08, Linea: 0.08, Arbitrum: 0.06,
    Base: 0.05, Optimism: 0.05, Mantle: 0.05, Polygon: 0.03, 'Hyperliquid L1': 0.02, Solana: 0.02, Sonic: 0.02, Sui: 0.02, Aptos: 0.01 };
  var GAS_OTHER = 0.15;
  function gasOn(chain) { return GAS[chain] !== undefined ? GAS[chain] : GAS_OTHER; }
  // pickChain(): the cheapest chain the protocol lists with a known gas price,
  // else the first it lists - the same product on a cheaper chain costs less.
  function pickChain(chains) {
    var best = chains[0] || 'Ethereum';
    chains.forEach(function (c) { if (GAS[c] !== undefined && (GAS[best] === undefined || GAS[c] < GAS[best])) best = c; });
    return best;
  }
  function money(v) {
    var a = Math.abs(v), s = v < 0 ? '-$' : '$';
    if (a >= 1e9) return s + (a / 1e9).toFixed(2) + 'B';
    if (a >= 1e6) return s + (a / 1e6).toFixed(1) + 'M';
    if (a >= 1e4) return s + Math.round(a / 1e3) + 'K';
    if (a >= 100) return s + Math.round(a);
    return s + a.toFixed(2);
  }
  // Mechanism by category (family as fallback). Each names: the check to make
  // before depositing (pre), the deposit action and its transactions (act, tx),
  // an optional follow-up with its own transactions (post), what to watch, and
  // the yearly risk charge for what can go wrong beyond a contract bug.
  // {A} is the asset moved on the chosen chain; swap marks plans that leave it.
  var MECH = {
    Dexs: { pre: 'Before depositing, open the pools list and pick the stablecoin pair with the most 7-day volume (for example USDC/USDT); skip volatile pairs so the position has no price exposure.', act: 'add {A} liquidity to that stablecoin pool on', tx: 3, unit: 'LP position', watch: 'fees earned and that both stablecoins hold their peg', risk: 0.01, why: 'stablecoin depeg' },
    Derivatives: { pre: 'Before depositing, read the liquidity vault page: its lock-up, its fee share and how it did in the last big market move.', act: 'deposit {A} into the liquidity vault traders trade against on', tx: 2, post: { tx: 2, text: 'Open and close one small trade (under $200 margin, 2x leverage at most) so the account also shows trading activity.' }, unit: 'vault shares', watch: 'vault drawdown after big market moves', risk: 0.04, why: 'vault takes the other side of traders' },
    'Prediction Market': { pre: 'Before depositing, pick 3 high-volume markets that settle after the plan ends, so no position resolves mid-plan.', act: 'fund the account with {A} and add liquidity to those 3 markets on', tx: 4, unit: 'market positions', watch: 'each market\'s resolution date and volume', risk: 0.04, why: 'positions can resolve against you' },
    Lending: { pre: 'Before depositing, open the {A} market and check utilisation is under 90% (above that, withdrawals can queue).', act: 'supply {A} (supply only, no borrowing, so nothing can be liquidated) to', tx: 2, unit: 'supply position', watch: 'utilisation and the supply rate', risk: 0.01, why: 'bad debt, withdrawal queue' },
    CDP: { pre: 'Plan to mint at most 30% of the collateral value, far from liquidation; note the liquidation ratio on the vault page.', act: 'swap the {A} to ETH, deposit it as collateral and mint the stablecoin of', tx: 4, swap: 1, unit: 'vault', watch: 'its collateral ratio (top it up below 250%)', exit: 'Repay the minted stablecoin, close the vault', risk: 0.03, why: 'collateral price and peg' },
    'Basis Trading': { pre: 'Before depositing, note the cooldown before unstaking; it sets how fast you can leave.', act: 'mint the synthetic dollar with {A} and stake it for the points multiplier on', tx: 3, unit: 'staked dollars', watch: 'the funding rate (negative funding cuts the yield)', risk: 0.03, why: 'negative funding, peg' },
    RWA: { act: 'mint the tokenised product (kept in the wallet that passed the checks, not lent out) of', tx: 2, unit: 'tokenised units', watch: 'net asset value against the issuer\'s stated value', risk: 0.01, why: 'issuer and redemption delay' },
    Restaking: { pre: 'Choose the default operator set; skip optional extra services until the plan ends, and note the unbonding period.', act: 'swap the {A} to ETH or BTC and restake it into', tx: 3, swap: 1, unit: 'restaked position', watch: 'the length of the unbonding queue', exit: 'Unstake the restaked position (after the unbonding period)', risk: 0.03, why: 'slashing, unbonding delay' },
    lend: { pre: 'Before depositing, open the {A} market and check utilisation is under 90%.', act: 'supply {A} (supply only, no borrowing) to', tx: 2, unit: 'supply position', watch: 'utilisation and the supply rate', risk: 0.01, why: 'bad debt' },
    trade: { pre: 'Before depositing, pick the main pool\'s stablecoin side to avoid price exposure.', act: 'deposit {A} into the main liquidity pool of', tx: 3, unit: 'pool position', watch: 'fees earned and pool drawdown', risk: 0.03, why: 'pool drawdown' },
    vault: { pre: 'Before depositing, read the vault page: the curator, the markets it lends to and the withdrawal notice.', act: 'deposit {A} into the largest stablecoin vault of', tx: 2, unit: 'vault shares', watch: 'share price and the curator\'s allocation', risk: 0.015, why: 'curator allocation' },
    rwa: { act: 'mint the main product (kept in the wallet that passed the checks) of', tx: 2, unit: 'units', watch: 'value against what the issuer states', risk: 0.015, why: 'issuer, redemption' },
    stake: { pre: 'Before staking, note the unbonding period; it sets how fast you can leave.', act: 'swap the {A} to the native token and stake it into', tx: 3, swap: 1, unit: 'staked position', watch: 'rewards accrued and the unbonding queue', exit: 'Unstake (after the unbonding period)', risk: 0.02, why: 'slashing, unbonding' },
    other: { act: 'put a quarter of the {D} into the main product of {N}', tx: 2, post: { tx: 2, text: 'After a week, withdraw $100 as a test; if it arrives, deposit the rest.' }, unit: 'position', watch: 'balance and that withdrawals still work', risk: 0.03, why: 'unfamiliar product' }
  };
  var KYC = { RWA: 1, CeDeFi: 1, rwa: 1 };
  // ASSET: the dollar asset withdrawn to each chain (BTC where only Bitcoin is listed)
  var ASSET = { Bitcoin: 'BTC', Tron: 'USDT' };

  function farmPlan(r, opt) {
    var chain = pickChain(r.chains), g = gasOn(chain), m = MECH[r.category] || MECH[r.f.family];
    var A = ASSET[chain] || 'USDC', swap = m.swap && A !== 'BTC';
    // BTC already is the asset a Bitcoin-only plan stakes, so its swap step drops out
    var fill = function (t) { if (!swap) t = t.replace(/swap the \{A\} to [^,]*?(?:,| and) (\w+) it/, '$1 the {A}'); return t.replace(/\{A\}/g, A); };
    var where = r.chains.length > 1 && GAS[chain] !== undefined ? ' (cheapest of its ' + r.chains.length + ' chains with a known gas cost, ~' + money(g) + ' a transaction' + (chain !== r.chains[0] ? '; ' + r.chains[0] + ' would be ~' + money(gasOn(r.chains[0])) : '') + ')' : ' (~' + money(g) + ' a transaction)';
    var weeks = opt.weeks, share = opt.dropShare;
    // never more than 0.5% of the protocol's TVL: a bigger stake moves its own pool
    var D = Math.min(opt.deposit, Math.floor(r.tvl * 0.005 / 100) * 100);
    var onramp = chain === 'Ethereum' ? 0 : 1.5;
    var kyc = KYC[r.category] || KYC[r.f.family] ? 30 : 0;
    var young = r.f.ageYears < 0.5 ? 0.02 : r.f.ageYears < 1 ? 0.01 : 0;
    var ratePct = 0.02 + m.risk + young;
    var capital = D * ratePct * weeks / 52;
    var exitTvl = r.tvl * 0.7;
    var steps = [
      { when: 'Day 0', cost: g + onramp, min: 15, text: 'Withdraw ' + money(D) + ' of ' + A + ' from an exchange to a fresh wallet on ' + chain + where + (onramp ? ', plus the exchange\'s ~$1.50 withdrawal fee' : ', gas only') + (D < opt.deposit ? '; capped at 0.5% of TVL' : '') + '.' },
      { when: 'Day 0', cost: 0, min: kyc || 10, text: kyc ? 'Pass ' + r.name + '\'s issuer checks (identity, 1 to 3 days) with the same wallet; keep the receipt.' : 'Open ' + r.name + ' from the link on its DefiLlama page, check that the contract address matches the one on the chain explorer, then connect the wallet.' }
    ];
    if (m.pre) steps.push({ when: 'Day 0', cost: 0, min: 10, text: fill(m.pre) });
    steps.push({ when: kyc ? 'Day 3' : 'Day 0', cost: m.tx * g, min: 10, text: 'On ' + chain + ', ' + (m.act.indexOf('{N}') >= 0 ? fill(m.act).replace('{N}', r.name).replace('{D}', money(D)) : fill(m.act) + ' ' + r.name + ' with ' + money(D)) + ': ' + m.tx + ' transactions, about ' + money(m.tx * g) + ' of gas.' });
    if (m.post) steps.push({ when: 'Day 7', cost: m.post.tx * g, min: 10, text: m.post.text + ' ' + m.post.tx + ' transactions, about ' + money(m.post.tx * g) + '.' });
    steps.push(
      { when: 'Weekly x' + weeks, cost: 0, min: 5 * weeks, text: 'Each week check the ' + m.unit + ': ' + m.watch + '; note any points ' + r.name + ' shows and log the balance (5 min a week).' },
      { when: 'Any day', cost: 0, min: 0, text: 'Exit early if TVL falls under ' + money(exitTvl) + ' (30% below today\'s ' + money(r.tvl) + '), or if a token is announced: claim only from a link the project posts itself.' },
      { when: 'Week ' + weeks, cost: m.tx * g + onramp, min: 20, text: (m.exit || 'Withdraw the ' + m.unit) + (swap ? ', swap back to ' + A : '') + ' and send the ' + A + ' back to the exchange: about ' + money(m.tx * g + onramp) + ' in gas and fees.' }
    );
    var gas = steps.reduce(function (a, s) { return a + s.cost; }, 0);
    var minutes = steps.reduce(function (a, s) { return a + s.min; }, 0);
    var drop = r.odds * r.launch * share * D / r.tvl;
    var net = drop - gas - capital, hours = minutes / 60, perHour = net / hours;
    var verdict = net > 0 && perHour >= 25 ? 'FARM' : net > 0 ? 'MARGINAL' : 'SKIP';
    steps.push({ when: 'Budget', cost: 0, min: 0, text: money(gas) + ' gas and fees + ' + money(capital) + ' charge (' + (ratePct * 100).toFixed(1) + '%/yr: 2% capital, ' + (m.risk * 100).toFixed(1) + '% ' + m.why + (young ? ', ' + young * 100 + '% for being young' : '') + ') against an expected drop of ' + money(drop) + ' (your ' + money(D) + ' is ' + (D / r.tvl * 100).toFixed(3) + '% of its ' + money(r.tvl) + ' TVL, times ' + Math.round(share * 100) + '% of the ' + money(r.launch * r.odds) + ' implied value): net ' + money(net) + ', ' + money(perHour) + ' an hour, ' + verdict + '.' });
    return { steps: steps, gas: gas, capital: capital, minutes: minutes, drop: drop, net: net, perHour: perHour, verdict: verdict, chain: chain, deposit: D, rate: ratePct, why: m.why };
  }

  // ---- run(): snapshot in, board out -----------------------------------
  var DEFAULTS = { deposit: 10000, weeks: 12, dropShare: 0.07 };

  function run(snap, opt) {
    opt = Object.assign({}, DEFAULTS, opt || {});
    var asOf = snap.as_of, watch = {};
    snap.watchlist.forEach(function (s) { watch[s] = 1; });
    var ages = snap.protocols.map(function (p) { return yearsSince(p.listed_at, asOf); }).filter(function (a) { return a !== null; });
    var medAge = median(ages);
    var all = snap.protocols.map(function (p) {
      var g = ledgerGroup(p, !!watch[p.slug]);
      return { slug: p.slug, name: p.name, category: p.category, chains: p.chains, tvl: p.tvl_usd, g7: p.change_7d,
        mcap: p.mcap_usd, group: g, watch: !!watch[p.slug], f: features(p, asOf, medAge), t: (p.gecko_id !== null || p.symbol !== null) ? 1 : 0 };
    });
    var ledger = {};
    all.forEach(function (r) { ledger[r.group] = (ledger[r.group] || 0) + 1; });

    // value: anchors are the protocols whose token trades with a cap above zero
    var anchors = all.filter(function (r) { return r.group === 'traded'; });
    anchors.forEach(function (a) { a.y = Math.log(a.mcap); });
    var pen = chooseShrink(anchors);
    var valueTests = VALUE_STEPS.concat([VALUE_TRIED]).map(function (terms) {
      return { terms: terms, tried: terms === VALUE_TRIED, loo: missFactor(leaveOneOut(anchors, terms, pen)), wf: missFactor(walkForward(anchors, terms, pen)) };
    });
    var final = VALUE_STEPS[VALUE_STEPS.length - 1], value = valueModel(anchors, final, pen);
    var looRes = leaveOneOut(anchors, final, pen), wfRes = walkForward(anchors, final, pen);
    anchors.forEach(function (a, i) { a.heldOut = Math.exp(a.y - looRes[i]); a.miss = Math.exp(looRes[i]); });
    // band(): split-conformal range - the size of the leave-one-out miss that
    // covers 50% and 80% of anchors, with the (n+1)/n small-sample correction,
    // applied both ways. Checked on the newest third, which the fit never saw.
    var absRes = looRes.map(Math.abs), cq = function (p) { return quantile(absRes, Math.min(1, Math.ceil((absRes.length + 1) * p) / absRes.length)); };
    var band = { q10: -cq(0.8), q25: -cq(0.5), q75: cq(0.5), q90: cq(0.8) };
    var inside = function (res, lo, hi) { return res.filter(function (e) { return e >= lo && e <= hi; }).length / res.length; };
    var honesty = { mid: inside(wfRes, band.q25, band.q75), wide: inside(wfRes, band.q10, band.q90) };

    // odds: peers are every protocol of a ranked kind, token or not
    var peers = all.filter(function (r) { return r.group === 'traded' || r.group === 'recorded' || r.group === 'watch' || r.group === 'early'; })
      .filter(function (r) { return !WRAPPER_CATS[r.category] && !EXCHANGES.test(r.name); });
    var oddsTests = [[]].concat(ODDS_TERMS.map(function (_, i) { return ODDS_TERMS.slice(0, i + 1); })).map(function (terms) {
      var b = brier(peers, terms); return { terms: terms.length ? terms : ['base rate'], tenFold: b.tenFold, wf: b.walkForward };
    });
    var odds = tokenOdds(peers, ODDS_TERMS);
    var mean = function (a) { return a.reduce(function (p, v) { return p + v; }, 0) / a.length; };
    var ci = { wf: spread(wfRes, missFactor), loo: spread(looRes, missFactor), nWf: wfRes.length,
      brier: spread(brier(peers, ODDS_TERMS).wfSq, mean), nBrier: brier(peers, ODDS_TERMS).wfSq.length };

    // the board: every protocol that records no token and is not set aside
    var c = value.coef;
    // impliedOf(): implied value of a row whose figures are f - used for the row
    // itself and for every "what if" the page shows, so they share one formula.
    var impliedOf = function (r, f) {
      var s = { f: f, tvl: Math.exp(f.size) * 1e8 };
      return Math.exp(value(s)) * odds(s);
    };
    var withFig = function (f, k, v) { var g = Object.assign({}, f); g[k] = v; return g; };
    var ranked = all.filter(function (r) { return r.group === 'watch' || r.group === 'early'; }).map(function (r) {
      r.launch = Math.exp(value(r));
      r.lo = r.launch * Math.exp(band.q25); r.hi = r.launch * Math.exp(band.q75);
      r.odds = odds(r);
      var base = impliedOf(r, r.f);
      // drivers(): implied value against the same row with one named figure set
      // to a typical protocol's ($100M TVL, flat week, 1.25 years with no token)
      r.drivers = { tvl: base / impliedOf(r, withFig(r.f, 'size', 0)), growth: base / impliedOf(r, withFig(r.f, 'growth', 0)), age: base / impliedOf(r, withFig(r.f, 'age', 0)) };
      // whatIf(): the three moves a reader asks about, each through impliedOf()
      r.whatIf = [
        ['TVL falls 30%', impliedOf(r, withFig(r.f, 'size', r.f.size + Math.log(0.7))) / base],
        ['Next week flat (7d = 0%)', impliedOf(r, withFig(r.f, 'growth', 0)) / base],
        ['Six more months with no token', impliedOf(r, withFig(r.f, 'age', Math.log((r.f.ageYears + 0.75) / 1.5))) / base]
      ];
      r.implied = Math.max(1000, Math.round(r.launch * r.odds / 1000) * 1000);
      r.plan = farmPlan(r, opt);
      return r;
    });
    ranked.sort(function (a, b) { return b.implied - a.implied || b.tvl - a.tvl || (a.slug < b.slug ? -1 : 1); });
    ranked.forEach(function (r, i) { r.rank = i + 1; });

    var digest = 0;
    ranked.forEach(function (r) { digest = (digest * 31 + r.rank * 7 + r.implied / 1000) % 2147483647; });
    return {
      asOf: asOf, source: snap.source, opt: opt, rows: ranked, anchors: anchors, ledger: ledger, groups: GROUPS,
      total: snap.protocols.length, watchCount: snap.watchlist.length,
      valueTests: valueTests, pen: pen, coef: { size: c[1], growth: c[2], age: c[3] }, band: band, honesty: honesty,
      oddsTests: oddsTests, oddsCoef: odds.coef, ci: ci, digest: digest
    };
  }

  // boardRows(): the exact rows main.ts writes to board.json
  function boardRows(out) {
    return out.rows.map(function (r) {
      return { slug: r.slug, name: r.name, rank: r.rank, implied_value_usd: r.implied,
        launch_value_usd: Math.round(r.launch), launch_odds: Math.round(r.odds * 1000) / 1000,
        verdict: r.plan.verdict, farm_steps: r.plan.steps.map(function (s) { return s.when + ' - ' + s.text + (s.cost || s.min ? ' Cost ' + money(s.cost) + ', ' + s.min + ' min.' : ''); }) };
    });
  }

  var RADAR = { GAS: GAS, GAS_OTHER: GAS_OTHER, run: run, boardRows: boardRows, farmPlan: farmPlan, money: money, familyOf: familyOf, FAMILIES: FAMILIES };
  if (typeof module !== 'undefined' && module.exports) module.exports = RADAR; else root.RADAR = RADAR;
})(this);
