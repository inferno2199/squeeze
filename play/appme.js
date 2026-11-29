// appme.js — de games weten wat de app al weet (2026-11-29)
//
// HET PROBLEEM: de spellen bewaren je inschrijving (X-naam + wallet) in hun eigen hoekje
// ("squeeze-hold-me") en de Me-tab bewaart apart een slot voor je ingelogde wallet ("sqz-jar-t"). Die twee
// wisten niets van elkaar. Dus iemand die in de app al ingelogd is, en wiens wallet we zelfs al verified
// hebben, kreeg bij zijn eerste spel alsnog een leeg formulier met "X name" en "wallet". Dat voelt als
// opnieuw aanmelden in je eigen app, en terecht.
//
// WAT DIT DOET: is er geen inschrijving maar wel een app-slot, dan vraagt dit de server wie je bent
// (GET /tg/me geeft de wallet uit het slot en de X-naam die daaraan vastzit) en vult het de inschrijving
// zelf in. Je ziet het formulier dan nooit. Kent de server je X-naam nog niet (eerste keer spelen), dan
// vult hij alleen de wallet in en blijft die ene vraag over.
//
// VEILIG: alleen lezen, en alleen over de wallet uit het slot — het adres komt van de server, niet uit de
// pagina. Dit kan niemand anders zijn gegevens opvragen en het verplaatst nooit iets.
(function () {
  "use strict";
  var C = window.SQUEEZE_CONFIG || {};
  var API = (C.WORKER_URL || "").replace(/\/$/, "");
  var ME_KEY = "squeeze-hold-me"; // dezelfde sleutel als Hold, Says, Stack en Which Jar?
  var SLOT = "sqz-jar-t";         // hetzelfde slot als de Me-tab en Crack the Jar
  var HANDLE_RE = /^[A-Za-z0-9_]{1,15}$/;
  var WALLET_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

  function lees(k) { try { return localStorage.getItem(k) || sessionStorage.getItem(k); } catch (e) { return null; } }
  function ingeschreven() {
    try {
      var m = JSON.parse(localStorage.getItem(ME_KEY) || "null");
      return m && HANDLE_RE.test(m.handle) && WALLET_RE.test(m.wallet) ? m : null;
    } catch (e) { return null; }
  }

  var bezig = null;
  // → null (niets te halen) · {handle, wallet} (ingeschreven, formulier kan weg) · {wallet} (alleen de X-naam nog)
  window.SqzAppMe = function () {
    if (bezig) return bezig;
    bezig = (async function () {
      if (ingeschreven()) return null;
      var t = lees(SLOT);
      if (!API || !t) return null;
      try {
        var r = await fetch(API + "/tg/me?t=" + encodeURIComponent(t), { cache: "no-store" });
        var d = await r.json();
        if (!d || !WALLET_RE.test(String(d.wallet || ""))) return null; // slot verlopen of geen wallet
        var wallet = String(d.wallet);
        var handle = String(d.handle || "").replace(/^@/, "");
        if (!HANDLE_RE.test(handle)) return { wallet: wallet }; // nog nooit met een X-naam gespeeld
        var me = { handle: handle, wallet: wallet };
        try { localStorage.setItem(ME_KEY, JSON.stringify(me)); } catch (e) {}
        return me;
      } catch (e) { return null; }
    })();
    return bezig;
  };
})();
