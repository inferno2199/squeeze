// newyear.js — DE WERELD ROLT HET NIEUWE JAAR IN (2026-12-28, idee eigenaar).
//
// Zijn woorden: "misschien kunnen we een aftelling erbij zetten, of een soort bar die aftelt wanneer
// we 2027 ingaan in de verschillende tijdzones". Dat is leuker dan een gewone countdown: een gewone
// is na JOUW middernacht meteen nutteloos, deze vult zich 26 uur lang en geeft een reden om terug
// te komen kijken.
//
// EEN bron: zet <div data-newyear></div> op een pagina en laad dit bestand. Zonder zo'n vak gebeurt
// er niets, dus hetzelfde script mag op elke pagina staan (les van ad.js, door.js en xmasbar.js).
//
// ⚠️ HET JAARTAL STAAT NERGENS VAST. Het wordt uitgerekend uit de datum, dus volgend jaar zegt deze
//    balk vanzelf 2028. Een jaartal in een vaste tekst veroudert stil (les van burnFact).
//
// ⚠️ GEMETEN 28 dec 2026: de browser kan de Date-header van onze bot NIET lezen (hij geeft null; die
//    header staat niet op de CORS-safelist en de worker stuurt geen Access-Control-Expose-Headers),
//    en er zit geen tijdveld in /settings. Dus rekenen we met de klok van de bezoeker.
//    Dat is hier veilig: Date.now() telt in UTC-milliseconden, dus een verkeerd gezette TIJDZONE
//    verandert er niets aan - alleen een verkeerd gezette KLOK, en die komt van het netwerk.
//    Probeer dit dus niet opnieuw met de Date-header; het is nagemeten en het kan niet.
//
// 🚪 De SERVER beslist of de balk er staat (seizoen "newyear" uit /api/info, dezelfde bron als het
//    feesthoedje op zijn kop). Staat het seizoen uit, dan zie je niets, hoe scheef je klok ook staat.
(function () {
  var slots = document.querySelectorAll("[data-newyear]");
  if (!slots.length) return;

  var C = window.SQUEEZE_CONFIG || {};
  var GEN = (C.GENERATOR_URL || "https://generator.squeezeocto.com").replace(/\/$/, "");

  // ⚠️ Tijdzones zijn GEEN 24 nette blokken: er zijn halve (India +5:30, Nepal +5:45) en zelfs +14.
  //    Dit zijn de 26 HELE uren die echt in gebruik zijn, van de eerste naar de laatste. De balk heet
  //    daarom "26 time zones" en nergens "de hele wereld" - dat zou gewoon onwaar zijn.
  var ZONES = [
    [14, "Kiritimati"], [13, "Apia"], [12, "Auckland"], [11, "Noumea"], [10, "Sydney"],
    [9, "Tokyo"], [8, "Singapore"], [7, "Bangkok"], [6, "Dhaka"], [5, "Karachi"],
    [4, "Dubai"], [3, "Moscow"], [2, "Athens"], [1, "Amsterdam"], [0, "London"],
    [-1, "Azores"], [-2, "South Georgia"], [-3, "Sao Paulo"], [-4, "Santiago"], [-5, "New York"],
    [-6, "Mexico City"], [-7, "Denver"], [-8, "Los Angeles"], [-9, "Anchorage"],
    [-10, "Honolulu"], [-11, "Pago Pago"]
  ];

  // Welk jaar rollen we in? In december het volgende, in januari het lopende.
  function doelJaar(nu) {
    var d = new Date(nu);
    return d.getUTCMonth() === 11 ? d.getUTCFullYear() + 1 : d.getUTCFullYear();
  }
  // Zone met offset o slaat om op 1 januari 00:00 LOKAAL = 1 januari 00:00 UTC min die offset.
  function omslag(jaar, o) { return Date.UTC(jaar, 0, 1) - o * 3600000; }

  function wacht(ms) {
    var s = Math.max(0, Math.round(ms / 1000));
    var d = Math.floor(s / 86400), u = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
    if (d) return d + "d " + u + "h";
    if (u) return u + "h " + m + "m";
    if (m) return m + "m " + (s % 60) + "s";
    return s + "s";
  }

  var css = document.createElement("style");
  css.textContent =
    // 🎆 28 dec: BOVEN Squeeze en over de VOLLE breedte (wens eigenaar: "groter en in het midden").
    //    Op desktop is `main` een grid van twee kolommen, dus `grid-column: 1 / -1` pakt allebei -
    //    dezelfde truc die .ad-slot al gebruikt. Daarbuiten is main een flex-kolom en zet `order`
    //    hem boven de octopus (.stage-wrap staat op order 0).
    "[data-newyear]{order:-1;width:100%;grid-column:1 / -1}" +
    ".sqz-ny{margin:0 auto .9rem;position:relative;z-index:2;text-align:center;width:100%;max-width:720px}" +
    ".sqz-ny .ny-head{display:flex;justify-content:center;align-items:baseline;gap:.7rem;margin:0 0 .5rem}" +
    ".sqz-ny .ny-title{font:800 .95rem ui-rounded,system-ui,sans-serif;color:#cfe3d2;" +
    "text-transform:uppercase;letter-spacing:.06em}" +
    ".sqz-ny .ny-count{font:900 1.15rem ui-rounded,system-ui,sans-serif;color:#7cff6b;white-space:nowrap}" +
    ".sqz-ny .ny-bar{display:flex;gap:3px;height:26px}" +
    ".sqz-ny .ny-bar i{flex:1 1 0;border-radius:4px;background:rgba(124,255,107,.13);transition:background .5s,box-shadow .5s}" +
    ".sqz-ny .ny-bar i.on{background:linear-gradient(180deg,#ffe07a,#ffcf33);box-shadow:0 0 10px rgba(255,207,51,.6)}" +
    ".sqz-ny .ny-bar i.next{background:rgba(124,255,107,.4);animation:nyPulse 1.6s ease-in-out infinite}" +
    // jouw eigen zone krijgt een randje, zodat je jezelf terugvindt in de balk
    ".sqz-ny .ny-bar i.me{outline:2px solid rgba(255,255,255,.8);outline-offset:1px}" +
    "@keyframes nyPulse{0%,100%{opacity:.45}50%{opacity:1}}" +
    ".sqz-ny .ny-next{margin:.5rem 0 0;font:700 1rem ui-rounded,system-ui,sans-serif;color:#eaf6ea}" +
    ".sqz-ny .ny-next b{color:#7cff6b}" +
    // 📱 op een telefoon is 26 vakjes naast elkaar krap: iets smallere spleten en een lagere balk
    "@media (max-width:560px){.sqz-ny .ny-bar{gap:2px;height:20px}" +
    ".sqz-ny .ny-title{font-size:.8rem}.sqz-ny .ny-count{font-size:1rem}.sqz-ny .ny-next{font-size:.9rem}}" +
    // 🐙 het podium precies de hoogte van de balk korter, anders zakt Squeeze uit beeld. Alleen op de
    //    brede indeling, want daar is de hoogte vastgezet; op een telefoon staat alles toch onder elkaar.
    "@media (min-width:900px) and (orientation:landscape){" +
    // ⚠️ alleen de HOOGTE, niet de max-height: op een gewoon scherm (1440x1080 nagemeten) bindt die
    //    laatste toch al en verandert er dus niets; alleen op een krap venster wint deze.
    "body.ny-on .stage-wrap{height:calc(100dvh - 7rem - 5.5rem)}}";
  document.head.appendChild(css);

  function bouw(slot) {
    var box = document.createElement("div");
    box.className = "sqz-ny";
    var head = document.createElement("div");
    head.className = "ny-head";
    var titel = document.createElement("span");
    titel.className = "ny-title";
    var teller = document.createElement("span");
    teller.className = "ny-count";
    head.appendChild(titel); head.appendChild(teller);
    var bar = document.createElement("div");
    bar.className = "ny-bar";
    var vakjes = ZONES.map(function () {
      var i = document.createElement("i");
      bar.appendChild(i);
      return i;
    });
    var next = document.createElement("div");
    next.className = "ny-next";
    box.appendChild(head); box.appendChild(bar); box.appendChild(next);
    slot.appendChild(box);
    return { titel: titel, teller: teller, vakjes: vakjes, next: next };
  }

  // In welk vakje zit de bezoeker zelf? getTimezoneOffset() is minuten ACHTER UTC, dus omgekeerd teken.
  var mijnUur = Math.round(-new Date().getTimezoneOffset() / 60);
  var mijnIdx = -1;
  for (var z = 0; z < ZONES.length; z++) if (ZONES[z][0] === mijnUur) mijnIdx = z;

  function tick(ui) {
    var nu = Date.now(), jaar = doelJaar(nu), klaar = 0, volgende = -1;
    for (var i = 0; i < ZONES.length; i++) {
      var om = omslag(jaar, ZONES[i][0]);
      var aan = nu >= om;
      if (aan) klaar++; else if (volgende < 0) volgende = i;
      ui.vakjes[i].className = aan ? "on" : (volgende === i ? "next" : "");
      if (i === mijnIdx) ui.vakjes[i].className += " me";
      ui.vakjes[i].title = ZONES[i][1] + (aan ? " — in " + jaar : "");
    }
    ui.titel.textContent = "🎆 The world rolls into " + jaar;
    ui.teller.textContent = klaar + " / " + ZONES.length;
    if (volgende < 0) {
      ui.next.innerHTML = "🎉 Every time zone is in <b>" + jaar + "</b>. See you on the chart.";
    } else if (klaar === 0) {
      ui.next.innerHTML = "First into " + jaar + ": <b>" + ZONES[volgende][1] + "</b> in " +
        wacht(omslag(jaar, ZONES[volgende][0]) - nu);
    } else {
      ui.next.innerHTML = "🎊 Next: <b>" + ZONES[volgende][1] + "</b> in " +
        wacht(omslag(jaar, ZONES[volgende][0]) - nu);
    }
    // 🎊 Slaat er een zone om TERWIJL je kijkt, dan roept hij dat om: Squeeze wordt uitgelaten en er
    //    knalt confetti (squeeze.js en life.js luisteren hiernaar).
    // ⚠️ Bij het LADEN van de pagina mag dat niet gebeuren - anders vuurt hij 's avonds in één keer
    //    veertien feestjes af voor zones die uren geleden omsloegen. Daarom pas vanaf de tweede meting.
    if (ui.vorig != null && klaar > ui.vorig) {
      try {
        window.dispatchEvent(new CustomEvent("sqz-newyear-zone", {
          detail: { zone: ZONES[klaar - 1][1], done: klaar, total: ZONES.length, year: jaar }
        }));
      } catch (e) {}
    }
    ui.vorig = klaar;

    // vlak voor een omslag per seconde, anders rustig: dat scheelt werk op een telefoon
    var over = volgende < 0 ? 1e9 : omslag(jaar, ZONES[volgende][0]) - nu;
    return over < 120000 ? 1000 : 15000;
  }

  function start() {
    // ⚠️ Vangrail: ook als het seizoen per ongeluk in maart aan zou staan, telt deze balk nergens
    //    naartoe. Alleen tonen rond de jaarwisseling zelf.
    var m = new Date().getUTCMonth(), d = new Date().getUTCDate();
    if (!((m === 11 && d >= 20) || (m === 0 && d <= 5))) return;
    // ⚠️ GEMETEN: de balk duwt de octopus op een laag scherm 103px verder uit beeld (hij viel er al
    //    145px af, dus dat werd 248). Met dit vlaggetje krijgt het podium op desktop precies die
    //    ruimte minder, en zonder balk verandert er niets.
    try { document.body.classList.add("ny-on"); } catch (e) {}
    Array.prototype.forEach.call(slots, function (slot) {
      var ui = bouw(slot);
      (function lus() { setTimeout(lus, tick(ui)); })();
    });
  }

  var ctl = new AbortController();
  var to = setTimeout(function () { ctl.abort(); }, 4000);
  fetch(GEN + "/api/info", { cache: "no-store", signal: ctl.signal })
    .then(function (r) { return r.json(); })
    .then(function (j) {
      clearTimeout(to);
      if (j && j.season === "newyear") start();
    })
    .catch(function () { clearTimeout(to); });
})();
