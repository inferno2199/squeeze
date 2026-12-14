// door.js — DE DEUR naar $SQUEEZE (2026-12-14, wens gebruiker).
// Aanleiding, gemeten: 428 octopussen gemaakt, 96 houders. De enige vraag die we ooit stelden was een NFT van
// 0,3 SOL (±$50) aan iemand die net een gratis plaatje kreeg; de goedkope trede werd NERGENS aangeboden.
// Deze deur staat op elke plek waar iemand net iets van ons gebruikt heeft.
//
// EEN bron voor elke pagina: twee teksten over hetzelfde lopen altijd een keer uit elkaar (les van fmtTok).
// Zet <div data-door></div> op de pagina en laad dit bestand; zonder zo'n vak gebeurt er niets.
// Geen pop-up, geen kader, geen kruisje: een regel en een knop, zoals de rest van de site.
(function () {
  var slots = document.querySelectorAll("[data-door]");
  if (!slots.length) return;

  // de tekst. Eén regel, en alleen dingen die waar zijn: geen koersbelofte, geen "100x", geen advies.
  var LINE = "🐙 Made by $SQUEEZE — daily games with real prizes, and the creator fee goes to holders.";
  var LABEL = "🐙 Get $SQUEEZE";
  // swap.html haalt het contractadres zelf bij de bot op, dus deze link werkt ook als de CA ooit verandert
  var HREF = "swap.html";

  var css = document.createElement("style");
  css.textContent =
    ".sqz-door{margin:1.2rem auto 0;max-width:min(100%,520px);text-align:center;position:relative;z-index:2}" +
    ".sqz-door p{margin:0 0 .6rem;color:#f3f7f2;font:600 1rem ui-rounded,system-ui,sans-serif;line-height:1.45;" +
    "text-shadow:0 1px 12px rgba(0,0,0,.9)}" +
    ".sqz-door a{display:inline-block;padding:.55rem 1.1rem;border-radius:999px;background:var(--green,#7cff6b);" +
    "color:#052b07;font:800 1rem ui-rounded,system-ui,sans-serif;text-decoration:none}" +
    ".sqz-door a:hover{filter:brightness(1.08)}";
  document.head.appendChild(css);

  Array.prototype.forEach.call(slots, function (slot) {
    var box = document.createElement("div");
    box.className = "sqz-door";
    var p = document.createElement("p");
    p.textContent = LINE;
    var a = document.createElement("a");
    a.href = HREF;
    a.textContent = LABEL;
    box.appendChild(p);
    box.appendChild(a);
    slot.appendChild(box);
  });
})();
