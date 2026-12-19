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
  var SOL = 'So11111111111111111111111111111111111111112';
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
  var W = null;       // de verbonden wallet
  var Q = null;       // de laatste opgave: { order, at }
  var bezig = false;  // ⚠️ nooit twee keer tegelijk versturen
  var CA = '';
  var tikker = null;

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

  // 📝 de opgave ophalen. v1 is het hele punt: zonder deze parameter krijg je een legacy-transactie die
  //    tegen de 1232-byte limiet aan zit en waar Phantom zijn eigen controle niet meer bij kan.
  async function opgave() {
    var sol = bedrag();
    if (!sol) { Q = null; schoon(); return; }
    if (!W) { zeg('Connect your wallet first.'); return; }
    var lam = Math.round(sol * 1e9);
    var u = ORDER + '?inputMint=' + SOL + '&outputMint=' + CA + '&amount=' + lam +
      '&taker=' + W.address + '&swapMode=ExactIn&slippageBps=' + SLIP_BPS + '&maxSupportedTransactionVersion=1';
    zeg('Getting the best route…');
    knopUit(true);
    try {
      var r = await fetch(u, { headers: { accept: 'application/json' } });
      var d = await r.json();
      if (!r.ok || !d.transaction || !d.outAmount) throw new Error(d.error || d.message || 'No route right now');
      Q = { order: d, at: Date.now() };
      toon(d);
    } catch (e) {
      Q = null; schoon();
      zeg(String(e.message || e), true);
    }
  }

  function schoon() {
    var o = $('sw-out');
    if (o) o.hidden = true;
    knopUit(true, 'Buy $SQUEEZE');
    if (tikker) { clearInterval(tikker); tikker = null; }
  }

  function toon(d) {
    var uit = Number(d.outAmount) / 1e6;           // $SQUEEZE heeft 6 decimalen
    var min = Number(d.otherAmountThreshold) / 1e6;
    var impact = Math.abs(Number(d.priceImpactPct || 0) * 100);
    $('sw-get').textContent = fmtTok(uit) + ' $SQUEEZE';
    // ⚠️ ALTIJD het minimum erbij: dat is het enige getal dat gegarandeerd is.
    $('sw-min').textContent = 'You get at least ' + fmtTok(min) + ' (slippage ' + (SLIP_BPS / 100) + '%)';
    var w = $('sw-impact');
    if (impact >= IMPACT_WARN) {
      w.textContent = '⚠️ Price impact ' + impact.toFixed(1) + '% — this buy moves the price. Try a smaller amount.';
      w.hidden = false;
    } else { w.hidden = true; }
    $('sw-out').hidden = false;
    zeg('');
    knopUit(false, 'Buy $SQUEEZE');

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
      knopUit(false, 'Buy $SQUEEZE  ·  ' + Math.ceil(over / 1000) + 's');
    }, 1000);
  }

  async function verbind() {
    try {
      W = await pick();
      $('sw-wallet').textContent = W.name + ' · ' + W.address.slice(0, 4) + '…' + W.address.slice(-4);
      $('sw-connect').hidden = true;
      $('sw-form').hidden = false;
      zeg('');
      if (bedrag()) opgave();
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
      var sig = await W.send(unb64(Q.order.transaction), Q.order.requestId);
      $('sw-form').hidden = true;
      $('sw-done').hidden = false;
      $('sw-sig').href = 'https://solscan.io/tx/' + sig;
      Q = null;
    } catch (e) {
      var m = String((e && e.message) || e);
      zeg(/reject|cancel|denied/i.test(m) ? 'You cancelled it in your wallet — nothing happened.' : m, true);
      knopUit(false, 'Buy $SQUEEZE');
      if (Q) toon(Q.order);   // klok weer laten lopen
    }
    bezig = false;
  }

  // ---------- opstarten ----------
  window.SqueezeSwap = function (ca) {
    CA = String(ca || '');
    if (!CA) return;
    $('sw-connect').onclick = verbind;
    $('sw-go').onclick = koop;
    var t = null;
    $('sw-amount').addEventListener('input', function () {
      clearTimeout(t); schoon();
      t = setTimeout(opgave, 450);     // niet bij elke toetsaanslag een route opvragen
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-sol]'), function (b) {
      b.onclick = function () { $('sw-amount').value = b.getAttribute('data-sol'); schoon(); opgave(); };
    });
  };
})();
