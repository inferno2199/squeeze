// xmasbar.js — DE KERSTACTIE OP DE SITE (2026-12-19, wens gebruiker).
//
// Aanleiding: hij wil de kerstweek gaan promoten met advertenties. Maar wie op zo'n advertentie klikt
// kwam op een site waar de actie NERGENS stond — je betaalt dan voor bezoekers die niet zien waarvoor
// ze kwamen. Dit blok dicht dat gat, en het is gratis.
//
// EEN bron: zet <div data-xmas></div> op een pagina en laad dit bestand. Zonder zo'n vak gebeurt er
// niets, dus hetzelfde script kan op elke pagina staan (les van ad.js en door.js).
//
// ⚠️ GEEN ENKEL GETAL STAAT HIER VAST. De bedragen, de ondergrens en de dagen komen live uit
//    /settings, dus verzet de Chief iets in /menu → 🎄 Christmas drop, dan verandert de site mee.
//    Een getal in een vaste sitetekst veroudert stil (les van burnFact en de Says-notitie "min $5").
//
// 🤐 KERSTDAG BLIJFT DICHT. De bot geeft via /settings niets over 25 december door, en hier staat er
//    dus ook niets over — behalve dezelfde ene zin die de groep krijgt: dat er iets is, niet wat.
(function () {
  var slots = document.querySelectorAll("[data-xmas]");
  if (!slots.length) return;

  var C = window.SQUEEZE_CONFIG || {};
  var worker = (C.WORKER_URL || "https://squeeze-state.inferno2199.workers.dev").replace(/\/$/, "");

  // 🎁 dezelfde belofte als in de groep, in dezelfde woorden (XM_TELL in bot/xmas.js)
  var SURPRISE = "And on christmas day there's a surprise 🎁";

  var css = document.createElement("style");
  css.textContent =
    // ⚠️ op de hoofdpagina is .side een flex-kolom waarin .cta `order:-1` heeft en dus altijd
    //    bovenaan wordt getrokken. Zonder deze regel zakt de actie onder de generator-knoppen.
    //    Buiten een flex-container doet `order` niets, dus dit kan geen andere pagina raken.
    "[data-xmas]{order:-2}" +
    ".sqz-xmas{margin:0 0 1.1rem;padding:1rem 1.1rem;border-radius:16px;position:relative;z-index:2;text-align:left;" +
    "background:linear-gradient(135deg,rgba(180,20,30,.22),rgba(10,40,18,.5));border:1px solid rgba(124,255,107,.3)}" +
    ".sqz-xmas h3{margin:0 0 .15rem;font:800 1.05rem ui-rounded,system-ui,sans-serif;color:#fff}" +
    ".sqz-xmas .when{margin:0 0 .6rem;font:700 .8rem ui-rounded,system-ui,sans-serif;color:#7cff6b;" +
    "text-transform:uppercase;letter-spacing:.04em}" +
    ".sqz-xmas ul{margin:0 0 .75rem;padding:0;list-style:none}" +
    ".sqz-xmas li{margin:.2rem 0;font:600 .92rem ui-rounded,system-ui,sans-serif;color:#eaf6ea;line-height:1.4}" +
    ".sqz-xmas a.go{display:block;text-align:center;padding:.7rem 1.1rem;border-radius:12px;background:var(--green,#7cff6b);" +
    "color:#052b07;font:800 1rem ui-rounded,system-ui,sans-serif;text-decoration:none}" +
    ".sqz-xmas a.go:hover{filter:brightness(1.08)}" +
    ".sqz-xmas .ps{margin:.55rem 0 0;font:600 .8rem ui-rounded,system-ui,sans-serif;color:#cfe9d2;text-align:center}" +
    // 🪙 de lege-pot-regel: zelfde familie als de rest, iets warmer zodat je hem meteen ziet, maar
    //    zonder kader — die zijn hier bewust overal weg (wens eigenaar, 20 dec).
    ".sqz-xmas .leegpot{margin:0 0 .6rem;padding:.5rem .7rem;border-radius:10px;" +
    "background:rgba(255,196,84,.14);font:600 .88rem ui-rounded,system-ui,sans-serif;color:#ffd79a;line-height:1.4}";
  document.head.appendChild(css);

  // 🔢 zelfde schrijfwijze als fmtTok in de bot: 50k, 500k, 1M. Twee plekken die hetzelfde getal
  //    anders opschrijven, lezen als twee verschillende beloftes.
  function tok(n) {
    n = Number(n) || 0;
    if (n >= 1e6) return (n / 1e6).toFixed(n % 1e6 ? 1 : 0).replace(/\.0$/, "") + "M";
    if (n >= 1e3) return Math.round(n / 1e3) + "k";
    return String(Math.round(n));
  }

  // 📅 "21–24 December", uit de datums die de bot doorgeeft
  var MAAND = ["January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"];
  function dag(ymd) { return Number(String(ymd).slice(8, 10)); }
  function periode(a, b) {
    var m = MAAND[Number(String(a).slice(5, 7)) - 1] || "";
    return String(a).slice(0, 7) === String(b).slice(0, 7)
      ? dag(a) + "–" + dag(b) + " " + m
      : String(a) + " – " + String(b);
  }

  var opKoopPagina = /(^|\/)swap\.html$/.test(location.pathname);

  function toon(x) {
    // 🕐 vandaag volgens dezelfde klok als de bot (Amsterdam = UTC+1 in december)
    var nu = new Date(Date.now() + 3600000).toISOString().slice(0, 10);
    var bezig = nu >= x.from && nu <= x.until;
    var voorbij = nu > x.until;

    // 🎁 DE VERRASSINGSDAG. `surprise` komt alleen mee OP de dag zelf, dus er valt vooraf niets uit
    //    af te leiden - de datum gaat nooit naar buiten. Wat er die dag gebeurt staat hier dan ook NIET:
    //    geen bedrag, geen SOL, geen uitleg. Alleen dat het er is, en dat je het zelf moet ontdekken.
    if (x.surprise) {
      var feest =
        '<h3>🎁 Something big is happening today</h3>' +
        '<p class="when">Christmas day · one day only</p>' +
        '<ul><li>🎄 Something is going on in the reef today. We are not saying what it is.</li>' +
        '<li>👀 Figure it out yourself</li></ul>' +
        // 🎁 geen woord over kopen (wens eigenaar): wie het verklapt haalt de verrassing eruit.
        //    De knop stuurt je wèl naar de koop-pagina - dat is de plek, niet de uitleg.
        (opKoopPagina ? "" : '<a class="go" href="swap.html">Find out 👀</a>');
      for (var k = 0; k < slots.length; k++) {
        var f = document.createElement("div");
        f.className = "sqz-xmas";
        f.innerHTML = feest;
        slots[k].appendChild(f);
      }
      return;
    }
    if (voorbij) return;                       // de week is om: niets meer beloven

    // 🪙 21 dec 2026 (wens eigenaar): is de dagpot op, dan zegt de site dat. "Live now" boven een
    //    actie waar niets meer te halen valt, is een belofte die niet klopt — en wie dan koopt en
    //    niets krijgt, denkt dat het stuk is. De bot stuurt alleen een ja/nee; het bedrag van de pot
    //    staat nergens publiek en hoort daar ook niet te komen.
    var leeg = bezig && x.gone === true;
    var html =
      '<h3>🎄 Christmas drop</h3>' +
      '<p class="when">' + (leeg ? "Today's pot is gone · " : bezig ? "Live now · " : "") +
      periode(x.from, x.until) + "</p>" +
      (leeg ? '<p class="leegpot">🪙 <b>Today\u2019s drop is all gone.</b> A fresh pot opens at ' +
        "midnight CET — these are the rules for tomorrow:</p>" : "") +
      "<ul>" +
      "<li>🎁 Every buy of <b>" + x.minSol + " SOL or more</b> gets <b>" + tok(x.lo) + "–" + tok(x.hi) +
      " $SQUEEZE</b> free on top</li>" +
      "<li>🥚 With a Squeeze Squad NFT: <b>" + tok(x.nftLo) + "–" + tok(x.nftHi) + "</b></li>" +
      "<li>🪙 It lands straight in the wallet you bought with — nothing to claim</li>" +
      "<li>📅 One per wallet per day · each day has its own pot</li>" +
      // ⏳ 21 dec 2026: de pot gaat per uur open. Zonder deze regel leest "op is op" als "te laat",
      //    terwijl er elk uur weer wat bijkomt - precies wat iemand die 's middags kijkt moet weten.
      (x.perHour ? "<li>⏳ The pot opens bit by bit through the day — if this hour is gone, more comes back next hour</li>" : "") +
      // 🚪 21 dec 2026: wat de bot afdwingt, zonder getal. De bot stuurt alleen een ja/nee mee
      //    (`sellOut`); staat die rem uit, dan verdwijnt zijn regel ook hier — de site belooft nooit
      //    iets dat de bot niet doet.
      // ⚠️ DE WALLET-REGELS STAAN HIER MET OPZET NIET MEER (keuze eigenaar, 21 dec, nadat de eerste
      //    nacht door een wallet-fabriek werd leeggetrokken). Er waren er twee: een eis aan de
      //    leeftijd en een kleinere drop voor een wallet die weken stil lag. Allebei stonden ze er
      //    zonder getal, maar zelfs DAT er een wallet-eis is, is voor een farmer een aanwijzing: dan
      //    weet hij dat hij zijn wallets vooruit moet klaarzetten in plaats van ze vers te maken.
      //    De bot dwingt ze gewoon af; een echte koper merkt er niets van.
      (x.sellOut ? "<li>🚪 Sell during the drop and you're out of it — hold your tokens</li>" : "") +
      "</ul>" +
      // 🛒 op de koop-pagina zelf geen knop: het koopvak staat er direct onder, en een knop die je
      //    stuurt naar de pagina waar je al bent, laat de bezoeker twijfelen of hij goed zit.
      // ⚠️ met een lege pot mag de knop geen drop meer BELOVEN ("get yours"): die krijg je vandaag
      //    niet meer. Kopen kan natuurlijk gewoon, dus de knop blijft staan — alleen eerlijker.
      (opKoopPagina ? "" :
        '<a class="go" href="swap.html">' +
        (leeg ? "Buy $SQUEEZE anyway" : bezig ? "Buy $SQUEEZE and get yours" : "Get ready — buy $SQUEEZE") +
        "</a>") +
      '<p class="ps">' + SURPRISE + "</p>";

    for (var i = 0; i < slots.length; i++) {
      var d = document.createElement("div");
      d.className = "sqz-xmas";
      d.innerHTML = html;
      slots[i].appendChild(d);
    }
  }

  // ⚠️ Geen antwoord, actie uit, of een antwoord dat we niet snappen = NIETS tonen. Een belofte over
  //    gratis tokens die niet klopt is veel erger dan een leeg plekje op de pagina.
  var ctl = new AbortController();
  var to = setTimeout(function () { ctl.abort(); }, 4000);
  fetch(worker + "/settings", { cache: "no-store", signal: ctl.signal })
    .then(function (r) { return r.json(); })
    .then(function (d) {
      clearTimeout(to);
      var x = d && d.xmas;
      if (!x || !x.on || !x.from || !x.until || !(Number(x.lo) > 0)) return;
      toon(x);
    })
    .catch(function () { clearTimeout(to); });
})();
