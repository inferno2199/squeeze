// gate.js — WAT JE NODIG HEBT OM IETS TE KUNNEN WINNEN (25 dec 2026, wens gebruiker).
//
// Aanleiding: "alles moet worden aangepast naar de nieuwe dingen, ook de website". De site legde nog
// de oude regels uit, terwijl alles wat we uitbetalen sinds vandaag door één deur gaat.
//
// EEN bron: zet <div data-gate></div> op een pagina en laad dit bestand. Zonder zo'n vak gebeurt er
// niets, dus hetzelfde script kan op elke pagina staan (les van ad.js, door.js en xmasbar.js).
//
// ⚠️ GEEN ENKEL GETAL STAAT HIER VAST. De wachttijd, het bedrag en het aantal volgers komen live uit
//    /settings, dus verzet de Chief iets in /menu → 👥 Group → 🚪 Rules to earn, dan verandert de
//    site mee. Een getal in een vaste sitetekst veroudert stil (les van burnFact).
// ⚠️ POORT UIT of antwoord onleesbaar = het blok blijft WEG. Eisen tonen die niet gelden is erger dan
//    niets tonen — precies de fout die de kerstteksten op 24 dec maakten.
(function () {
  var slots = document.querySelectorAll("[data-gate]");
  if (!slots.length) return;

  var C = window.SQUEEZE_CONFIG || {};
  var worker = (C.WORKER_URL || "https://squeeze-state.inferno2199.workers.dev").replace(/\/$/, "");

  var li = function (emoji, tekst) { return "<li>" + emoji + " " + tekst + "</li>"; };

  var ctl = new AbortController();
  setTimeout(function () { ctl.abort(); }, 8000);

  fetch(worker + "/settings", { cache: "no-store", signal: ctl.signal })
    .then(function (r) { return r.json(); })
    .then(function (d) {
      var g = d && d.gate;
      if (!g || !g.on) return;
      var rijen = [li("🪪", "A <b>verified Squeeze ID</b> — send <b>/id yourwallet</b> to the bot in private, then tap Verify")];
      if (g.waitHours) rijen.push(li("⏳", "Verified for at least <b>" + g.waitHours + " hours</b>"));
      if (g.minUsd) rijen.push(li("💰", "At least <b>$" + g.minUsd + " of $SQUEEZE</b> in that wallet"));
      if (g.needGroup) rijen.push(li("👥", "Be in the Telegram group — properly in, not still waiting at the door"));
      if (g.xFollowers || g.needFollow) {
        var x = [];
        if (g.xFollowers) x.push("<b>" + g.xFollowers + "+ followers</b>");
        if (g.needFollow) x.push("follows <b>@" + (g.handle || "SqueezeOcto") + "</b>");
        rijen.push(li("❤️", "An X account that has " + x.join(" and ")));
      }
      var html =
        '<h3 class="h2" id="earn" style="font-size:1.15rem;margin-top:1.4rem">🚪 What you need to win anything</h3>' +
        '<div class="card">' +
        "<p>Daily prizes, raid rewards, drops — they all go through the same door.</p>" +
        "<ul>" + rijen.join("") + "</ul>" +
        '<p class="note">Nothing to apply for: the bot checks it the moment something is about to be paid ' +
        "out. It is there because people were making throwaway accounts to farm the drops — every one of " +
        "these costs something real.</p></div>";
      for (var i = 0; i < slots.length; i++) slots[i].innerHTML = html;
      // ⚠️ de VERWIJZING ernaar zetten we hier ook pas neer. Stond hij vast in de HTML, dan wees hij
      //    bij een uitgezette poort naar een leeg blok - een dode link, en alleen te zien door te kijken.
      var notes = document.querySelectorAll("[data-gate-note]");
      for (var j = 0; j < notes.length; j++)
        notes[j].innerHTML = ' <b>There may be more rules</b> — see <a href="#earn">what you need to win anything</a> below.';
    })
    .catch(function () { /* onleesbaar = niets tonen */ });
})();
