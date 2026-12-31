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
    // 🎆 31 dec 2026 (wens eigenaar: *een grote boodschap happy new year en misschien een beetje
    //    vuurwerk rond happy new year*). De kop staat BOVEN de balk, met het vuurwerk erachter.
    // ⚠️ Het jaartal komt uit dezelfde berekening als de balk, dus het veroudert niet.
    // 🎉 31 dec 2026 (wens eigenaar: *ik wil dat happy new year tevoorschijn komt wanneer er
    //    ergens happy new year wordt gemeld, en erbij zetten waar het is*). Een vaste kop is behang;
    //    bij elke omslag met de plaatsnaam erbij is het een gebeurtenis. Dus standaard dicht.
    ".sqz-ny .ny-party{position:relative;margin:0;padding:0;max-height:0;opacity:0;overflow:hidden;transition:max-height .5s ease,opacity .5s ease,margin .5s ease,padding .5s ease}" +
    ".sqz-ny .ny-party.on{max-height:260px;opacity:1;margin:0 0 .55rem;padding:.35rem 0 .15rem}" +
    ".sqz-ny .ny-fw{position:absolute;left:-10px;top:-18px;width:calc(100% + 20px);height:calc(100% + 26px);pointer-events:none}" +
    ".sqz-ny .ny-big{position:relative;margin:0;font:900 clamp(1.5rem,5.2vw,2.6rem)/1.05 ui-rounded,system-ui,sans-serif;letter-spacing:.01em;background:linear-gradient(180deg,#ffffff,#ffe07a 55%,#ffcf33);-webkit-background-clip:text;background-clip:text;color:transparent;text-shadow:0 0 26px rgba(255,207,51,.45)}" +
    ".sqz-ny .ny-place{position:relative;display:block;font:900 clamp(1.9rem,7.4vw,3.4rem)/1.05 ui-rounded,system-ui,sans-serif;color:#7cff6b;text-shadow:0 0 30px rgba(124,255,107,.65),0 0 60px rgba(124,255,107,.3);letter-spacing:.01em}" +
    ".sqz-ny .ny-year{position:relative;display:block;margin-top:.1rem;font:900 clamp(1.1rem,3.4vw,1.6rem)/1 ui-rounded,system-ui,sans-serif;color:#ffcf33;letter-spacing:.22em;opacity:.95}" +
    ".sqz-ny .ny-big em{font-style:normal;animation:nyPop 2.4s ease-in-out infinite}" +
    "@keyframes nyPop{0%,100%{transform:scale(1)}50%{transform:scale(1.18)}}" +
    // ⚠️ wie bewegende beelden heeft uitgezet (prefers-reduced-motion) krijgt geen vuurwerk en
    //    geen pulserende sterretjes - dezelfde regel als in life.js.
    "@media (prefers-reduced-motion:reduce){.sqz-ny .ny-fw{display:none}.sqz-ny .ny-big em{animation:none}}" +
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
    // 🎆 de grote boodschap, met het vuurwerk erachter
    var party = document.createElement("div");
    party.className = "ny-party";
    var fw = document.createElement("canvas");
    fw.className = "ny-fw";
    fw.setAttribute("aria-hidden", "true");
    var big = document.createElement("p");
    big.className = "ny-big";
    party.appendChild(big);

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
    box.appendChild(fw); box.appendChild(party); box.appendChild(head); box.appendChild(bar); box.appendChild(next);
    slot.appendChild(box);
    return { titel: titel, teller: teller, vakjes: vakjes, next: next, big: big, fw: fw, party: party };
  }

  // 🎉 DE BOODSCHAP, zolang een omslag vers is. "Happy New Year, Sydney!" zegt meer dan een kale
  //    kop: je ziet WAAR het zojuist gebeurd is, en 26 keer op een dag is dat 26 keer nieuws.
  // ⚠️ Hij blijft PARTY_MS staan en vervaagt dan. Dat is dezelfde 10 seconden als de confetti in
  //    life.js, plus twee tellen zodat de tekst niet weg is terwijl het nog sneeuwt.
  var PARTY_MS = 12000;
  var VERS_MS = 3 * 60000;
  function roepOm(ui, zone, jaar) {
    if (!ui.big || !ui.party) return;
    ui.big.innerHTML = "<em>✨</em> Happy New Year <em>✨</em><span class='ny-place'>" +
      String(zone || "").replace(/[<>&]/g, "") + "</span><span class='ny-year'>" + jaar + "</span>";
    ui.party.className = "ny-party on";
    if (ui.weg) clearTimeout(ui.weg);
    ui.weg = setTimeout(function () { ui.party.className = "ny-party"; }, PARTY_MS);
    if (ui.vuur) ui.vuur(PARTY_MS);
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
      roepOm(ui, ZONES[klaar - 1][1], jaar);
    } else if (ui.vorig == null && klaar > 0) {
      // ⚠️ WIE NET BINNENKOMT ZIET ANDERS NOOIT IETS. Er rolt er ongeveer een per uur om, dus
      //    negen van de tien bezoekers vallen tussen twee omslagen in. Was de laatste minder dan
      //    VERS_MS geleden, dan staat de boodschap er alsnog - dat is geen gok maar een meting.
      //    Het EVENT wordt hier met opzet NIET afgevuurd: dat zou veertien oude feestjes op een rij
      //    geven (de les van 28 dec), en dit is alleen de kop.
      if (nu - omslag(jaar, ZONES[klaar - 1][0]) < VERS_MS) {
        roepOm(ui, ZONES[klaar - 1][1], jaar);
        // één verse omslag is geen inhaalslag: dan hoort de confetti en de uitgelaten Squeeze er
        // gewoon bij, anders staat de kop er zonder dat er iets gebeurt.
        try {
          window.dispatchEvent(new CustomEvent("sqz-newyear-zone", {
            detail: { zone: ZONES[klaar - 1][1], done: klaar, total: ZONES.length, year: jaar }
          }));
        } catch (e) {}
      }
    }
    ui.vorig = klaar;

    // vlak voor een omslag per seconde, anders rustig: dat scheelt werk op een telefoon
    var over = volgende < 0 ? 1e9 : omslag(jaar, ZONES[volgende][0]) - nu;
    return over < 120000 ? 1000 : 15000;
  }

  // 🎆 VUURWERK achter de grote boodschap. Raketjes stijgen op en spatten uiteen; geen plaatjes,
  //    geen library, alleen een paar honderd stipjes - dat kost een telefoon vrijwel niets.
  // ⚠️ Wie bewegende beelden heeft uitgezet krijgt NIETS (zelfde regel als life.js), en zodra het
  //    tabblad onzichtbaar is staat de lus stil: anders loopt hij de hele dag door op de achtergrond.
  var RAKET = ["#7cff6b", "#ffcf33", "#ffffff", "#5ad1ff", "#ff4f7a", "#c08bff"];
  function vuurwerk(cv) {
    try {
      if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    } catch (e) {}
    var ctx = cv.getContext("2d");
    if (!ctx) return;
    var W = 0, H = 0, DPR = 1, deel = [], raket = [], vorig = 0, wacht = 0, tot = 0;
    function meet() {
      DPR = Math.min(2, window.devicePixelRatio || 1);
      W = cv.clientWidth || 1; H = cv.clientHeight || 1;
      cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    }
    meet();
    window.addEventListener("resize", meet);
    // ⚠️ 31 dec 2026 GEMETEN: bij het opstarten was het canvas INTERN 77px hoog terwijl het er 237
    //    beslaat - meet() liep voordat de grote tekst gerenderd was, en een layout-wijziging geeft
    //    geen resize van het VENSTER. Alles werd dus drie keer uitgerekt en wazig. Een ResizeObserver
    //    meet opnieuw zodra het vak zelf van maat verandert (zelfde vangrail als het podium in
    //    squeeze.js); zonder die API meten we elke beurt na, dat kost bijna niets.
    if (window.ResizeObserver) { try { new ResizeObserver(meet).observe(cv); } catch (e) {} }
    function knal(x, y, kleur) {
      var n = 30 + ((Math.random() * 16) | 0);
      for (var i = 0; i < n; i++) {
        var h = (i / n) * Math.PI * 2 + Math.random() * 0.2;
        var v = 55 + Math.random() * 95;
        deel.push({ x: x, y: y, vx: Math.cos(h) * v, vy: Math.sin(h) * v, leef: 0, duur: 0.7 + Math.random() * 0.6, c: kleur });
      }
    }
    function lus(nu) {
      requestAnimationFrame(lus);
      if (document.hidden) { vorig = nu; return; }
      var dt = Math.min(0.05, (nu - vorig) / 1000 || 0); vorig = nu;
      if (!window.ResizeObserver && (cv.clientWidth !== W || cv.clientHeight !== H)) meet();
      ctx.clearRect(0, 0, W, H);
      // ⚠️ alleen NIEUWE raketjes zolang het feest duurt; wat al in de lucht hangt mag gewoon
      //    uitdoven. Abrupt afbreken ziet er kapot uit (zelfde regel als de confetti in life.js).
      wacht -= dt;
      if (nu < tot && wacht <= 0 && raket.length < 4) {
        wacht = 0.35 + Math.random() * 0.75;
        raket.push({ x: W * (0.12 + Math.random() * 0.76), y: H + 6, vy: -(H * 0.9 + Math.random() * H * 0.5),
          doel: H * (0.08 + Math.random() * 0.34), c: RAKET[(Math.random() * RAKET.length) | 0] });
      }
      for (var r = raket.length - 1; r >= 0; r--) {
        var k = raket[r];
        k.y += k.vy * dt;
        ctx.globalAlpha = 0.9;
        ctx.fillStyle = k.c;
        ctx.shadowColor = k.c; ctx.shadowBlur = 8;
        ctx.fillRect(k.x - 1.2, k.y, 2.4, 9);
        ctx.shadowBlur = 0;
        if (k.y <= k.doel) { knal(k.x, k.y, k.c); raket.splice(r, 1); }
      }
      for (var i = deel.length - 1; i >= 0; i--) {
        var d = deel[i];
        d.leef += dt;
        if (d.leef >= d.duur) { deel.splice(i, 1); continue; }
        d.x += d.vx * dt; d.y += d.vy * dt; d.vy += 55 * dt; d.vx *= 0.985; d.vy *= 0.985;
        ctx.globalAlpha = Math.max(0, 1 - d.leef / d.duur);
        ctx.fillStyle = d.c;
        ctx.shadowColor = d.c; ctx.shadowBlur = 10;
        ctx.beginPath(); ctx.arc(d.x, d.y, 2.1, 0, Math.PI * 2); ctx.fill();
        ctx.shadowBlur = 0;
      }
      ctx.globalAlpha = 1;
    }
    requestAnimationFrame(lus);
    // geeft terug hoe je hem laat knallen: ms vanaf nu
    return function (ms) { tot = performance.now() + (ms || 0); };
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
      if (ui.fw) ui.vuur = vuurwerk(ui.fw);
      // 🧪 Zo is een omslag te bekijken zonder er een uur op te wachten:
      //    ?nyparty=Sydney (of ?nyparty=1 voor de eerstvolgende zone). Alleen voor ons; hij doet
      //    niets aan de balk, stuurt geen event en telt nergens mee.
      try {
        var proef = new URLSearchParams(location.search).get("nyparty");
        if (proef) {
          var nu0 = Date.now(), jaar0 = doelJaar(nu0), naam0 = proef === "1" ? ZONES[0][1] : proef;
          setTimeout(function () { roepOm(ui, naam0, jaar0); }, 600);
          setInterval(function () { roepOm(ui, naam0, jaar0); }, 15000);
        }
      } catch (e) {}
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
