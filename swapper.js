// swapper.js — 🪐 ONZE EIGEN SWAP op squeezeocto.com (19 dec 2026, wens eigenaar: "ik wil een eigen swap").
//
// WAAROM NIET MEER DE INGESLOTEN JUPITER-WIDGET: die vraagt `api.jup.ag/swap/v2/order` ZONDER
// `maxSupportedTransactionVersion` en krijgt een legacy-transactie van ~1132 bytes terug. De limiet is 1232,
// dus er blijft ~100 bytes over. Phantom zet vóór het tekenen zijn eigen Lighthouse-controle in de transactie
// en die past daar niet in -> "this dApp could be malicious". Gemeten op 19 dec; jup.ag zelf vraagt v1
// (1791 bytes, limiet 4096) en heeft dat probleem niet. De plugin heeft geen enkele optie om v1 te vragen.
//
// WAT WIJ WEL EN NIET DOEN: wij vragen de order bij Jupiter MET v1 en geven de transactie die zij teruggeven
// ongewijzigd door aan de wallet van de bezoeker. Wij bouwen niets, tekenen niets en zien geen sleutel —
// precies zoals /reclaim op thetentadev.com. De wallet-laag hieronder is dezelfde aanpak als `reclaim.js`
// (Wallet Standard, met Phantom/Solflare/Backpack als reserve); twee aparte sites, dus een eigen kopie.
(function () {
  'use strict';

  var ORDER = 'https://api.jup.ag/swap/v2/order';
  var EXECUTE = 'https://api.jup.ag/swap/v2/execute';
  var HOLDINGS = 'https://ultra-api.jup.ag/holdings/';   // saldo's, dezelfde bron als de rest
  var PRIJZEN = 'https://lite-api.jup.ag/price/v3?ids='; // 💵 wat is het waard in dollars
  var SOL = 'So11111111111111111111111111111111111111112';
  var SOL_KEEP = 0.012;      // ⛽ zoveel SOL laat MAX staan: netwerkkosten + de huur van een nieuwe tokenrekening
  var CHAIN = 'solana:mainnet';
  var SLIP_BPS = 300;        // 3% — onze pool is dun (gemeten 8 dec: kopen ~-2,9%), dus krapper weigert te vaak
  var QUOTE_MS = 30000;      // ⏳ een opgave is 30 s geldig. Daarna opnieuw vragen: een oud bedrag beloven is erger
  var IMPACT_WARN = 5;       // % prijsimpact waarboven we het met zoveel woorden zeggen

  var $ = function (id) { return document.getElementById(id); };
  var fmtTok = function (n) {
    if (!isFinite(n)) return '?';
    if (n >= 1e9) return (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return (n / 1e6).toFixed(2) + 'M';
    if (n >= 1e3) return (n / 1e3).toFixed(1) + 'k';
    return String(Math.round(n));
  };

  // ---------- wallets (zelfde aanpak als reclaim.js) ----------
  var standard = [];
  function register() {
    for (var i = 0; i < arguments.length; i++) {
      var w = arguments[i];
      var ok = w && w.features && w.features['standard:connect'] &&
        (w.chains || []).some(function (c) { return String(c).indexOf('solana:') === 0; }) &&
        (w.features['solana:signAndSendTransaction'] || w.features['solana:signTransaction']);
      if (ok && !standard.some(function (x) { return x.name === w.name; })) standard.push(w);
    }
    return function () {};
  }
  var api = Object.freeze({ register: register });
  try {
    window.addEventListener('wallet-standard:register-wallet', function (e) { try { e.detail(api); } catch (er) {} });
    window.dispatchEvent(new CustomEvent('wallet-standard:app-ready', { detail: api }));
  } catch (e) {}

  var B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  function b58(buf) {
    var d = [0], i, c;
    for (i = 0; i < buf.length; i++) {
      c = buf[i];
      for (var j = 0; j < d.length; j++) { c += d[j] << 8; d[j] = c % 58; c = (c / 58) | 0; }
      while (c) { d.push(c % 58); c = (c / 58) | 0; }
    }
    var s = '';
    for (i = 0; i < buf.length; i++) { if (buf[i] !== 0) break; s += '1'; }
    for (i = d.length - 1; i >= 0; i--) s += B58[d[i]];
    return s;
  }
  var b64 = function (u8) {
    var s = '';
    for (var i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
    return btoa(s);
  };
  var unb64 = function (s) {
    var raw = atob(s), u8 = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) u8[i] = raw.charCodeAt(i);
    return u8;
  };

  // ⚠️ Lukt signAndSendTransaction niet, dan gaat de GETEKENDE transactie naar Jupiter's execute — nooit naar
  //    ons. Zo staat er geen server van ons tussen iemands geld en de blockchain.
  async function viaJupiter(signed, requestId) {
    var r = await fetch(EXECUTE, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ signedTransaction: b64(signed), requestId: requestId }),
    });
    var d = await r.json().catch(function () { return {}; });
    if (!r.ok || (!d.signature && !d.txSignature)) throw new Error(d.error || d.message || 'Jupiter could not send it');
    return d.signature || d.txSignature;
  }

  function fromStandard(w) {
    var account = null;
    return {
      name: w.name, icon: w.icon,
      connect: async function () {
        var r = await w.features['standard:connect'].connect();
        account = (r.accounts || w.accounts || [])[0];
        if (!account) throw new Error('No account in ' + w.name);
        return account.address;
      },
      send: async function (bytes, requestId) {
        var f = w.features['solana:signAndSendTransaction'];
        if (f) {
          var out = (await f.signAndSendTransaction({ account: account, transaction: bytes, chain: CHAIN }))[0];
          return typeof out.signature === 'string' ? out.signature : b58(out.signature);
        }
        var signed = (await w.features['solana:signTransaction'].signTransaction({ account: account, transaction: bytes, chain: CHAIN }))[0];
        return viaJupiter(signed.signedTransaction, requestId);
      },
    };
  }
  function legacyProviders() {
    var out = [];
    var ph = window.phantom && window.phantom.solana;
    if (ph && ph.isPhantom) out.push(['Phantom', ph]);
    if (window.solflare && window.solflare.isSolflare) out.push(['Solflare', window.solflare]);
    if (window.backpack && window.backpack.isBackpack) out.push(['Backpack', window.backpack]);
    if (!out.length && window.solana) out.push([window.solana.isPhantom ? 'Phantom' : 'Solana wallet', window.solana]);
    return out.map(function (pair) {
      var name = pair[0], p = pair[1];
      return {
        name: name, icon: null,
        connect: async function () { var r = await p.connect(); return String((r && r.publicKey) || p.publicKey); },
        send: async function (bytes, requestId) {
          var W = window.solanaWeb3;
          if (!W) throw new Error('Wallet library missing — refresh the page');
          var tx = W.VersionedTransaction.deserialize(bytes);
          if (p.signAndSendTransaction) { var r = await p.signAndSendTransaction(tx); return r.signature || r; }
          var signed = await p.signTransaction(tx);
          return viaJupiter(signed.serialize(), requestId);
        },
      };
    });
  }
  var isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  function deepLinks() {
    var u = encodeURIComponent(location.href), ref = encodeURIComponent(location.origin);
    return [
      { name: 'Phantom', href: 'https://phantom.app/ul/browse/' + u + '?ref=' + ref },
      { name: 'Solflare', href: 'https://solflare.com/ul/v1/browse/' + u + '?ref=' + ref },
      { name: 'Backpack', href: 'https://backpack.app/ul/v1/browse/' + u + '?ref=' + ref },
    ];
  }
  function list() {
    var names = {};
    standard.forEach(function (w) { names[w.name] = 1; });
    return standard.map(fromStandard).concat(legacyProviders().filter(function (l) { return !names[l.name]; }));
  }
  function pick() {
    return new Promise(function (resolve, reject) {
      var wallets = list();
      var bg = document.createElement('div'); bg.className = 'wbg';
      var box = document.createElement('div'); box.className = 'wbox';
      var close = function (err) { bg.remove(); if (err) reject(err); };
      bg.addEventListener('click', function (e) { if (e.target === bg) close(new Error('Cancelled')); });
      var h = document.createElement('h3');
      h.textContent = wallets.length ? 'Choose your wallet' : 'Open in your wallet app';
      box.appendChild(h);
      if (wallets.length) {
        wallets.forEach(function (w) {
          var b = document.createElement('button');
          if (w.icon) { var im = document.createElement('img'); im.src = w.icon; im.alt = ''; b.appendChild(im); }
          b.appendChild(document.createTextNode(w.name));
          b.onclick = async function () {
            try { var address = await w.connect(); bg.remove(); resolve({ name: w.name, address: address, send: w.send }); }
            catch (e) { close(e); }
          };
          box.appendChild(b);
        });
      } else {
        var p = document.createElement('p');
        p.textContent = isMobile
          ? 'No wallet found in this browser. Open this page in your wallet app:'
          : 'No Solana wallet found. Install one (Phantom, Solflare, Backpack…) or open this page on your phone:';
        box.appendChild(p);
        deepLinks().forEach(function (l) {
          var a = document.createElement('a'); a.href = l.href; a.textContent = 'Open in ' + l.name; box.appendChild(a);
        });
      }
      var x = document.createElement('button'); x.className = 'x'; x.textContent = 'Cancel';
      x.onclick = function () { close(new Error('Cancelled')); };
      box.appendChild(x);
      bg.appendChild(box); document.body.appendChild(bg);
    });
  }

  // ---------- de swap ----------
  // 🪙 19 dec 2026 (wens eigenaar: "we moeten ook squeeze kunnen verkopen en ook met pump, dus we moeten
  //    kunnen kiezen"): drie munten, elke richting. Alle zes richtingen zijn bij Jupiter nagemeten en
  //    hebben een route.
  // ⚠️ De DECIMALEN staan hier omdat ze on-chain gemeten zijn (SOL 9, $PUMP 6, $SQUEEZE 6). Eén cijfer
  //    ernaast is een factor duizend in een bedrag dat iemand echt verstuurt, dus dat gokken we niet.
  var SOL_ICO = '<svg viewBox="0 0 397 311" aria-hidden="true"><defs><linearGradient id="sg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#9945FF"/><stop offset="1" stop-color="#14F195"/></linearGradient></defs><path fill="url(#sg)" d="M64 237h300c5 0 8 6 4 10l-59 59c-2 2-5 4-8 4H1c-5 0-8-6-4-10l59-59c2-2 5-4 8-4z"/><path fill="url(#sg)" d="M64 0h300c5 0 8 6 4 10l-59 59c-2 2-5 4-8 4H1c-5 0-8-6-4-10L56 4c2-2 5-4 8-4z"/><path fill="url(#sg)" d="M333 118H33c-5 0-8 6-4 10l59 59c2 2 5 4 8 4h300c5 0 8-6 4-10l-59-59c-2-2-5-4-8-4z"/></svg>';
  var PUMP_ICO = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="12" fill="#1ea362"/><path d="M12 5.5 17.5 13H14v5.5h-4V13H6.5z" fill="#fff"/></svg>';
  var SQZ_ICO = '<img src="assets/icon.png" alt="" />';

  var MUNTEN = {
    sol:  { mint: SOL, dec: 9, kort: 'SOL', naam: 'Solana', ico: SOL_ICO, snel: [0.1, 0.25, 0.5, 1] },
    pump: { mint: 'pumpCmXqMfrsAkQ5r49WcJnRayYRqmXz6ae8H7H9Dfn', dec: 6, kort: '$PUMP', naam: 'Pump', ico: PUMP_ICO, snel: [100, 500, 1000, 5000] },
    sqz:  { mint: '', dec: 6, kort: '$SQUEEZE', naam: 'Squeeze', ico: SQZ_ICO, snel: [100000, 500000, 1000000, 5000000] }
  };
  var ORDE = ['sol', 'pump', 'sqz'];

  var W = null;       // de verbonden wallet
  var Q = null;       // de laatste opgave: { order, at }
  var bezig = false;  // ⚠️ nooit twee keer tegelijk versturen
  var CA = '';
  var tikker = null;
  var van = 'sol', naar = 'sqz';
  var HAD = null;     // hoeveel van de ONTVANGEN munt je had, om het verschil te kunnen tonen
  var BAL = null;     // het laatst gemeten saldo per munt

  var M = function (k) { return MUNTEN[k]; };

  // 💵 20 dec 2026 (wens gebruiker: "we zouden ook de dollars moeten weten"): bij elk bedrag wat het
  //    waard is. Zonder dat moet iedereen zelf rekenen wat 0,25 SOL nou eigenlijk is.
  // ⚠️ GEEN koers = GEEN bedrag. Nooit "$0.00" onder een vak waar echt geld in gaat - dat leest als
  //    een kapotte swap of, erger, als gratis (les van usdBtn in het bot-menu).
  var PX = {};        // mint -> dollarprijs
  var pxAt = 0;
  async function haalPrijzen() {
    if (Date.now() - pxAt < 60000) return;   // hoogstens een keer per minuut
    var ids = ORDE.map(function (k) { return M(k).mint; }).filter(Boolean);
    if (!ids.length) return;
    try {
      var r = await fetch(PRIJZEN + ids.join(','), { headers: { accept: 'application/json' } });
      if (!r.ok) return;
      var d = await r.json();
      var nieuw = {};
      for (var mint in d) if (d[mint] && isFinite(d[mint].usdPrice)) nieuw[mint] = Number(d[mint].usdPrice);
      // ⚠️ alleen vervangen als er ECHT iets in zit: een leeg antwoord mag de bedragen niet laten verdwijnen
      if (Object.keys(nieuw).length) { PX = nieuw; pxAt = Date.now(); }
    } catch (e) { /* stil: zonder koers tonen we gewoon geen bedrag */ }
  }
  // het dollarbedrag van `n` munten, of een lege string als we het niet weten
  function usd(n, k) {
    var p = PX[M(k).mint];
    if (!isFinite(n) || n <= 0 || !isFinite(p) || p <= 0) return '';
    var v = n * p;
    if (v < 0.01) return '<$0.01';
    return '$' + (v < 1000 ? v.toFixed(2) : Math.round(v).toLocaleString('en-US'));
  }
  // de twee regeltjes onder de bedragen bijwerken (betaalt + ontvangt)
  function toonUsd(uit) {
    var a = $('sw-usd-van'), b = $('sw-usd-naar');
    if (a) a.textContent = usd(bedrag(), van);
    if (b) b.textContent = uit != null ? usd(uit, naar) : '';
  }
  // 💱 bedragen tonen: SOL in kommagetallen, tokens in 10k/1.2M. Eén functie, zodat geen twee plekken
  //    hetzelfde getal anders kunnen schrijven.
  function fmtVan(n, k) {
    if (!isFinite(n)) return '?';
    return k === 'sol' ? (Math.round(n * 1e4) / 1e4).toString() : fmtTok(n);
  }
  function kortSnel(n, k) { return k === 'sol' ? String(n) : fmtTok(n); }

  // 💰 wat heb je? Zelfde bron als de rest (Jupiter), dus geen tweede partij erbij.
  // ⚠️ Lukt de meting niet, dan tonen we NIETS. Een gegokte nul leest als een lege wallet.
  async function saldo() {
    if (!W) return null;
    try {
      var r = await fetch(HOLDINGS + W.address, { headers: { accept: 'application/json' } });
      if (!r.ok) return null;
      var d = await r.json();
      var sol = Number(d.uiAmount);
      var uit = { sol: isFinite(sol) ? sol : null };
      for (var i = 0; i < ORDE.length; i++) {
        var k = ORDE[i];
        if (k === 'sol') continue;
        var lijst = (d.tokens || {})[M(k).mint] || [];
        var tot = 0;
        for (var j = 0; j < lijst.length; j++) tot += Number(lijst[j].uiAmount) || 0;
        uit[k] = tot;
      }
      return uit;
    } catch (e) { return null; }
  }

  async function toonSaldo() {
    var s = await saldo();
    BAL = s;
    var a = $('sw-bal-sol'), b = $('sw-bal-tok');
    if (!a) return null;
    if (!s) { a.textContent = ''; if (b) b.textContent = ''; return null; }
    HAD = s[naar];
    a.textContent = s[van] != null ? 'Balance ' + fmtVan(s[van], van) : '';
    if (b) b.textContent = s[naar] != null && s[naar] > 0 ? 'You hold ' + fmtVan(s[naar], naar) : '';
    var m = $('sw-max');
    if (m) m.hidden = !kanMax(s);
    return s;
  }
  // ⛽ bij SOL blijft SOL_KEEP staan: zonder SOL kan je daarna geen enkele transactie meer betalen, en een
  //    nieuwe tokenrekening kost ook huur. Bij een token mag alles weg.
  function maxVan(s) {
    if (!s || s[van] == null) return 0;
    if (van !== 'sol') return Math.floor(s[van] * 1e6) / 1e6;
    return Math.floor((s.sol - SOL_KEEP) * 1000) / 1000;
  }
  function kanMax(s) { return maxVan(s) > 0; }

  function zeg(t, slecht) {
    var m = $('sw-msg');
    if (!m) return;
    m.textContent = t || '';
    m.className = slecht ? 'sw-msg bad' : 'sw-msg';
  }
  function bedrag() {
    var v = parseFloat(String(($('sw-amount') || {}).value || '').replace(',', '.'));
    return isFinite(v) && v > 0 ? v : 0;
  }
  function knopUit(uit, tekst) {
    var b = $('sw-go');
    if (!b) return;
    b.disabled = !!uit;
    if (tekst) b.textContent = tekst;
  }
  function koopTekst() { return 'Swap to ' + M(naar).kort; }

  // ---------- de muntkiezer ----------
  function zetBadge(id, k) {
    var b = $(id);
    if (b) b.innerHTML = '<span class="sw-ico">' + M(k).ico + '</span>' + M(k).kort;
  }
  function zetSnel() {
    var vak = $('sw-snel');
    if (!vak) return;
    var h = '';
    var lijst = M(van).snel;
    for (var i = 0; i < lijst.length; i++) h += '<button type="button" data-snel="' + lijst[i] + '">' + kortSnel(lijst[i], van) + '</button>';
    h += '<button type="button" id="sw-max" hidden>MAX</button>';
    vak.innerHTML = h;
    Array.prototype.forEach.call(vak.querySelectorAll('[data-snel]'), function (b) {
      b.onclick = function () { $('sw-amount').value = b.getAttribute('data-snel'); schoon(); opgave(); };
    });
    $('sw-max').onclick = async function () {
      var s = BAL || await saldo();
      if (!s || s[van] == null) return zeg('I cannot read your balance right now.', true);
      var kan = maxVan(s);
      if (!(kan > 0)) return zeg(van === 'sol' ? 'Not enough SOL left after network fees.' : 'You have no ' + M(van).kort + ' to swap.', true);
      $('sw-amount').value = String(kan);
      schoon(); opgave();
    };
    if (BAL) $('sw-max').hidden = !kanMax(BAL);
  }
  function tekenKiezer() {
    zetBadge('sw-van', van);
    zetBadge('sw-naar', naar);
    zetSnel();
    var p = $('sw-prijsuit');
    if (p) p.textContent = M(naar).kort;
  }
  function sluitLijst() {
    Array.prototype.forEach.call(document.querySelectorAll('.sw-lijst'), function (l) { l.remove(); });
  }
  // 🔀 Kies je aan de ene kant de munt die al aan de andere kant staat, dan draaien ze om. Dat is wat
  //    iemand bedoelt, en het alternatief (SOL -> SOL) bestaat niet.
  function kies(kant, k) {
    sluitLijst();
    if (kant === 'van') { if (k === naar) naar = van; van = k; }
    else { if (k === van) van = naar; naar = k; }
    na();
  }
  function flip() { var h = van; van = naar; naar = h; na(); }
  function na() {
    tekenKiezer();
    schoon();
    toonSaldo();
    if (bedrag()) opgave(); else knopUit(true, W ? 'Enter an amount' : 'Connect wallet');
  }
  function openLijst(kant) {
    var open = document.querySelector('.sw-lijst');
    sluitLijst();
    if (open && open.getAttribute('data-kant') === kant) return;   // tweede tik sluit hem weer
    var nu = kant === 'van' ? van : naar;
    var l = document.createElement('div');
    l.className = 'sw-lijst';
    l.setAttribute('data-kant', kant);
    for (var i = 0; i < ORDE.length; i++) {
      var k = ORDE[i];
      var b = document.createElement('button');
      b.type = 'button';
      b.innerHTML = '<span class="sw-ico">' + M(k).ico + '</span>' + M(k).kort;
      if (k === nu) b.disabled = true;
      else b.onclick = (function (x) { return function () { kies(kant, x); }; })(k);
      l.appendChild(b);
    }
    $(kant === 'van' ? 'sw-van' : 'sw-naar').parentNode.appendChild(l);
  }

  // 📝 de opgave ophalen. v1 is het hele punt: zonder deze parameter krijg je een legacy-transactie die
  //    tegen de 1232-byte limiet aan zit en waar Phantom zijn eigen controle niet meer bij kan.
  // ⚠️ ZONDER WALLET WERKT DIT OOK: Jupiter geeft dan de koers maar geen transactie. Daardoor kan iemand
  //    eerst zien wat hij krijgt en pas daarna verbinden — net als op jup.ag. Een swap die je niets laat
  //    zien tot je je wallet koppelt, vraagt vertrouwen voordat hij iets gegeven heeft.
  async function opgave() {
    var inv = bedrag();
    if (!inv) { Q = null; schoon(); return; }
    var ruw = Math.round(inv * Math.pow(10, M(van).dec));
    var u = ORDER + '?inputMint=' + M(van).mint + '&outputMint=' + M(naar).mint + '&amount=' + ruw +
      '&swapMode=ExactIn&slippageBps=' + SLIP_BPS + '&maxSupportedTransactionVersion=1' +
      (W ? '&taker=' + W.address : '');
    zeg('Finding the best route…');
    knopUit(true);
    try {
      var r = await fetch(u, { headers: { accept: 'application/json' } });
      var d = await r.json();
      if (!r.ok || !d.outAmount) throw new Error(d.error || d.message || 'No route right now');
      Q = { order: d, at: Date.now(), van: van, naar: naar, kanKopen: !!d.transaction };
      toon(d);
    } catch (e) {
      Q = null; schoon();
      zeg(String(e.message || e), true);
    }
  }

  function schoon() {
    var r = $('sw-regels');
    if (r) r.hidden = true;
    var g = $('sw-get');
    if (g) g.textContent = '0.0';
    knopUit(true, W ? 'Enter an amount' : 'Connect wallet');
    toonUsd(null);
    if (tikker) { clearInterval(tikker); tikker = null; }
  }

  function toon(d) {
    var deel = Math.pow(10, M(naar).dec);
    var uit = Number(d.outAmount) / deel;
    var min = Number(d.otherAmountThreshold) / deel;
    var impact = Math.abs(Number(d.priceImpactPct || 0) * 100);
    var inv = bedrag() || 1;
    $('sw-get').textContent = fmtVan(uit, naar);
    // ⚠️ De koers ALTIJD in de richting die leesbaar is. 500k $SQUEEZE geeft 2,2k $PUMP, dus per
    //    token is dat 0,0044 - en dat werd afgerond naar "1 $SQUEEZE = 0 $PUMP". Een koers van nul leest
    //    als een kapotte swap. Onder de 1 draaien we hem dus om, net als elke swap die mensen kennen.
    var koers = uit / inv;
    $('sw-koers').textContent = koers >= 1
      ? '1 ' + M(van).kort + ' ≈ ' + fmtVan(koers, naar) + ' ' + M(naar).kort
      : '1 ' + M(naar).kort + ' ≈ ' + fmtVan(inv / uit, van) + ' ' + M(van).kort;
    // ⚠️ ALTIJD het minimum erbij: dat is het enige getal dat gegarandeerd is.
    $('sw-min').textContent = fmtVan(min, naar) + ' ' + M(naar).kort;
    var rij = $('sw-impactrij');
    if (impact >= IMPACT_WARN) {
      $('sw-impact').textContent = impact.toFixed(1) + '% — try a smaller amount';
      $('sw-impact').style.color = '#ffb4a8';
      rij.hidden = false;
    } else { rij.hidden = true; }
    toonUsd(uit);
    $('sw-regels').hidden = false;
    zeg('');
    knopUit(false, W ? koopTekst() : 'Connect wallet to swap');

    // ⏳ de opgave verloopt. Een knop die een oud bedrag belooft is erger dan een knop die even niets doet.
    if (tikker) clearInterval(tikker);
    tikker = setInterval(function () {
      var over = QUOTE_MS - (Date.now() - Q.at);
      if (over <= 0) {
        clearInterval(tikker); tikker = null;
        knopUit(true, 'Quote expired');
        zeg('That quote is older than 30 seconds. Getting a fresh one…');
        opgave();
        return;
      }
      // ⚠️ zonder wallet is de aftelling ruis: er valt nog niets te swappen, en 'Swap · 12s' belooft
      //    een knop die eerst iets heel anders gaat doen.
      knopUit(false, W ? koopTekst() + '  ·  ' + Math.ceil(over / 1000) + 's' : 'Connect wallet to swap');
    }, 1000);
  }

  async function verbind() {
    try {
      W = await pick();
      $('sw-wallet').textContent = W.name + ' · ' + W.address.slice(0, 4) + '…' + W.address.slice(-4);
      zeg('');
      // het "open dit in je wallet"-blok is uitgepraat zodra er een wallet hangt
      var g = $('geenwallet');
      if (g) g.hidden = true;
      toonSaldo();
      knopUit(true, 'Enter an amount');
      if (bedrag()) await opgave();
    } catch (e) {
      if (String(e.message) !== 'Cancelled') zeg(String(e.message || e), true);
    }
  }

  async function koop() {
    if (bezig || !Q || !W) return;
    if (Date.now() - Q.at > QUOTE_MS) { zeg('That quote expired — getting a fresh one…'); return opgave(); }
    bezig = true;
    if (tikker) { clearInterval(tikker); tikker = null; }
    knopUit(true, 'Check your wallet…');
    zeg('');
    try {
      var had = HAD;
      // ⚠️ de munt van DEZE opgave, niet die van nu: wisselt iemand tijdens het tekenen van munt, dan
      //    hoort de regel erna nog steeds over de munt te gaan die hij echt gekregen heeft.
      var kreeg = Q.naar;
      var sig = await W.send(unb64(Q.order.transaction), Q.order.requestId);
      Array.prototype.forEach.call(document.querySelectorAll('#koopvak .sw-vak, #koopvak .sw-pijl, #sw-regels, #sw-go, #sw-msg'),
        function (el) { el.hidden = true; });
      $('sw-done').hidden = false;
      $('sw-sig').href = 'https://solscan.io/tx/' + sig;
      Q = null;
      // 💰 even wachten tot de blockchain het weet, dan het nieuwe saldo tonen. Lukt dat niet, dan
      //    blijft de regel leeg: de swap is gelukt, dat staat er al, en een gegokt getal helpt niemand.
      setTimeout(async function () {
        var s = await saldo();
        BAL = s;
        if (!s || s[kreeg] == null) return;
        var erbij = had != null && s[kreeg] > had ? s[kreeg] - had : null;
        $('sw-nu').textContent = (erbij ? '+' + fmtVan(erbij, kreeg) + ' ' + M(kreeg).kort + ' · ' : '') +
          'you now hold ' + fmtVan(s[kreeg], kreeg) + ' ' + M(kreeg).kort;
      }, 2500);
    } catch (e) {
      var m = String((e && e.message) || e);
      zeg(/reject|cancel|denied/i.test(m) ? 'You cancelled it in your wallet — nothing happened.' : m, true);
      knopUit(false, koopTekst());
      if (Q) toon(Q.order);   // klok weer laten lopen
    }
    bezig = false;
  }

  // ---------- opstarten ----------
  window.SqueezeSwap = function (ca) {
    CA = String(ca || '');
    if (!CA) return;
    MUNTEN.sqz.mint = CA;
    tekenKiezer();
    haalPrijzen();   // 💵 vast ophalen, zodat het dollarbedrag er meteen staat bij het eerste cijfer
    // één knop, twee rollen: zonder wallet verbindt hij, daarna swapt hij. Twee knoppen naast elkaar
    // waarvan er altijd één niets doet, is precies het rommelige dat we hier niet willen.
    $('sw-go').onclick = function () { return W ? koop() : verbind(); };
    $('sw-van').onclick = function (e) { e.stopPropagation(); openLijst('van'); };
    $('sw-naar').onclick = function (e) { e.stopPropagation(); openLijst('naar'); };
    $('sw-flip').onclick = flip;
    document.addEventListener('click', sluitLijst);
    $('sw-weer').onclick = function (e) {
      e.preventDefault();
      $('sw-done').hidden = true;
      Array.prototype.forEach.call(document.querySelectorAll('#koopvak .sw-vak, #koopvak .sw-pijl, #sw-go, #sw-msg'),
        function (el) { el.hidden = false; });
      $('sw-amount').value = '';
      schoon(); toonSaldo();
    };
    var t = null;
    $('sw-amount').addEventListener('input', function () {
      clearTimeout(t); schoon();
      haalPrijzen().then(function () { toonUsd(null); });  // het bedrag dat JIJ betaalt kan meteen
      t = setTimeout(opgave, 450);     // niet bij elke toetsaanslag een route opvragen
    });
  };
})();
