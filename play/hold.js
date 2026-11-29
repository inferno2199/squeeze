// Squeeze Hold — houd vast, laat los vlak voordat hij knapt.
// Eerlijk: de druk loopt op TIJD (niet per beeldje), dus elke telefoon is even snel.
// Veilig: we sturen alleen de vasthoud-tijden; de server rekent de score zelf uit.
(function () {
  "use strict";

  const C = window.SQUEEZE_CONFIG || {};
  const API = (C.WORKER_URL || "").replace(/\/$/, "");

  // moet gelijk zijn aan de server (worker.js, HOLD)
  const RATE0 = 0.42;
  const RATE_UP = 1.4;
  const EASE = 1.6; // de balk versnelt binnen een ronde
  const RATE_MAX = 3.3;
  const RATE_MAX2 = 5.0, HARD_FROM = 15; // 🆙 2026-11-09: zelfde als holdNextRate in de worker
  const nextRate = (r, k) => { r = Math.min(RATE_MAX, r * RATE_UP); if (k >= HARD_FROM) r = Math.min(RATE_MAX2, RATE_MAX + 0.04 * (k - HARD_FROM + 1)); return r; };
  const MAX_COMBO = 9;
  const MIN_HOLD = 80;

  const HANDLE_RE = /^[A-Za-z0-9_]{1,15}$/;
  const WALLET_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
  const ME_KEY = "squeeze-hold-me";

  const $ = (id) => document.getElementById(id);
  const el = {
    stage: $("stage"), wrap: $("stage-wrap"), fill: $("fill"), toast: $("toast"),
    run: $("run"), combo: $("combo"), hold: $("hold"),
    badge: $("best-badge"), bestToday: $("best-today"), bestAll: $("best-all"),
    friend: $("friend"), friendImg: $("friend-img"), friendText: $("friend-text"),
    clock: $("clock"), closeLocal: $("close-local"), board: $("board"), last: $("last"),
    form: $("me-form"), handle: $("me-handle"), wallet: $("me-wallet"), saved: $("me-saved"),
    name: $("me-name"), edit: $("me-edit"), err: $("me-err"), prizeWallet: $("prize-wallet"),
  };

  const reduced = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  const sq = new window.Squeeze(el.stage, { reducedMotion: reduced });

  // ---------- spelstaat ----------
  let rate = RATE0;
  let combo = 1;
  let run = 0;
  let rounds = [];     // vasthoud-tijden (ms) van deze run
  let holding = false;
  let holdStart = 0;
  let pressure = 0;
  let sid = null;      // sessie van deze run (van de server)
  let sidPromise = null;
  let sidAt = 0;
  let sidPending = false; // sessie (mens-check) nog onderweg
  let sidFail = false;    // laatste sessie-aanvraag faalde door de verbinding (niet mens-check/pauze)
  const NO_LINK = "Can't reach the leaderboard right now. Check your connection and tap Hold again. 🐙";
  let me = loadMe();
  let bestToday = 0;    // beste run vandaag (telt voor de prijs)
  let bestAll = 0;      // beste run ooit (op dit toestel)
  let newBestShown = false;
  let serverOffset = 0; // server-tijd minus eigen klok
  let closesAt = 0;
  let today = "";

  function pressureAt(h) {
    // nooit negatief (het eerste beeldje kan net vóór het indrukken getekend zijn)
    const x = Math.max(0, Math.min(1, (rate * Math.max(0, h)) / 1000));
    return Math.pow(x, EASE);
  }
  function points(p) {
    if (p >= 1 || p < 0.75) return 0;
    if (p < 0.85) return 1;
    if (p < 0.93) return 2;
    return 3;
  }

  // ---------- Squeeze ----------
  sq.load().then(() => {
    sq.setRings(0);
    sq.setPrice(0.3);
    sq.start();
  });
  function moodFor() {
    return clamp(0.25 + (combo - 1) * 0.08, -1, 0.95);
  }
  function clamp(v, a, b) {
    return Math.max(a, Math.min(b, v));
  }

  // ---------- vasthouden en loslaten ----------
  function startSession() {
    if (!API) return null;
    const begin = () => (window.SqzHuman ? window.SqzHuman.token() : Promise.resolve(null))
      .then((turnstile) =>
        fetch(API + "/hold/start", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ turnstile }),
        })
      );
    // mens-check mislukt (403)? één keer opnieuw proberen voor we de run laten vallen
    sidAt = Date.now();
    sidPending = true;
    const ready = () => { sidPending = false; if (!holding) el.hold.textContent = "Hold"; };
    sidPromise = begin()
      .then((r) => (r.status === 403 ? begin() : r))
      .then((r) => {
        if (r.status === 503 || r.status === 403) sidFail = false;
        if (r.status === 503) showErr("Squeeze Hold is paused for a moment. Runs won't count right now. 🐙");
        else if (r.status === 403) browserBlocked();
        else if (!r.ok) { sidFail = true; showErr(NO_LINK); }
        return r.ok ? r.json() : null;
      })
      .then((d) => {
        ready();
        sid = d && d.sid ? d.sid : null;
        if (sid) sidFail = false;
        if (sid && el.err.textContent === NO_LINK) showErr("");
        return sid;
      })
      .catch(() => { ready(); sidFail = true; showErr(NO_LINK); return (sid = null); });
    return sidPromise;
  }
  // 🧑 2026-10-28 (Eddy: Says telde wel, Hold niet, zelfde browser): Hold vroeg de mens-check pas aan als je de knop al vasthield,
  // dus als Cloudflare een tik wilde, kon dat niet. Nu vooraf: bij het laden van de pagina en na elke run.
  function prefetch() {
    if (API && !sidPromise && rounds.length === 0) startSession();
  }

  function press() {
    if (holding) return;
    // eerste ronde van een nieuwe run: sessie ophalen (meestal al klaar via prefetch; ouder dan 20 min = nieuwe)
    if (rounds.length === 0 && (!sidPromise || Date.now() - sidAt > 20 * 60000)) startSession();
    // 2026-10-28 ("Bad run."): de server meet vanaf het moment dat de sessie klaar is; begon de run eerder, dan leek hij "te lang".
    // Dus een nieuwe run start pas als de mens-check/sessie klaar is (meestal al lang, dankzij prefetch).
    if (API && rounds.length === 0 && sidPending) {
      el.hold.textContent = "One sec…";
      return;
    }
    // 2026-11-08 (Johnny: 500 punten, "Couldn't reach the leaderboard"): de sessie was nooit aangekomen en de run mocht toch.
    // Nu: sessie mislukt door de verbinding = geen run (mens-check geblokkeerd of pauze: spelen mag, dat zegt de melding al); meteen opnieuw proberen, de speler tikt nog eens zodra hij er is.
    if (API && rounds.length === 0 && !sid && sidFail) {
      startSession();
      el.hold.textContent = "One sec…";
      return;
    }
    holding = true;
    holdStart = performance.now();
    el.hold.classList.add("down");
    el.hold.textContent = "Let go…";
  }

  function release() {
    if (!holding) return;
    holding = false;
    el.hold.classList.remove("down");
    el.hold.textContent = "Hold";
    const h = performance.now() - holdStart;
    sq.setSqueeze(null);
    if (h < MIN_HOLD) {
      pressure = 0;
      return; // per ongeluk getikt: telt niet
    }
    finishRound(h, false);
  }

  const MAX_ROUNDS_RUN = 100; // was 40 (2026-11-09)
  function finishRound(h, popped) {
    rounds.push(Math.round(h));
    const p = pressureAt(h);
    const pts = popped ? 0 : points(p);
    if (pts > 0) {
      const gain = pts * combo;
      run += gain;
      combo = Math.min(MAX_COMBO, combo + 1);
      rate = nextRate(rate, rounds.length);
      if (!newBestShown && bestToday > 0 && run > bestToday) {
        newBestShown = true;
        toast(`New best! ${run}  ·  +${gain}`, "good");
      } else {
        toast(`+${gain}  ·  ${Math.round(p * 100)}%${pts === 3 ? "  ·  risky!" : ""}`, "good");
      }
      sq.pop = 0.5 + pts * 0.18;
      sq.buyPulse(1);
      if (pts === 3) sq.euphoria(1.2);
      sq.setPrice(moodFor());
      // plafond: na 100 rondes is de run klaar
      if (rounds.length >= MAX_ROUNDS_RUN) {
        toast(`🏆 Max level! Final score ${run}`, "good");
        endRun();
      }
    } else {
      // nieuw record? dan is het geen verdrietig einde maar een feestje
      const record = run > 0 && run > bestToday;
      if (popped) {
        toast(record ? `POP! · New high score: ${run}` : `POP! Run over · ${run}`, record ? "good" : "bad");
        sq.inkBurst();
        sq.flinch = 1;
        sq.setPrice(record ? 0.7 : -0.8);
      } else {
        toast(
          record ? `Run over · New high score: ${run}` : `Too early (${Math.round(p * 100)}%) · Run over · ${run}`,
          record ? "good" : "bad"
        );
        sq.flinch = 0.6;
        sq.setPrice(record ? 0.7 : -0.4);
      }
      endRun();
      setTimeout(() => sq.setPrice(0.3), record ? 3200 : 1600);
    }
    pressure = 0;
    paintStats();
  }

  function endRun() {
    const done = { score: run, rounds: rounds.slice() };
    celebrate(run, !API); // met leaderboard: 'Today' pas ophogen als de server de run echt bewaard heeft
    newBestShown = false;
    const mySid = sid;
    const myPromise = sidPromise;
    rate = RATE0;
    combo = 1;
    run = 0;
    rounds = [];
    sid = null;
    sidPromise = null;
    if (done.score > 0) submit(done, mySid, myPromise);
    setTimeout(prefetch, 0); // de mens-check voor de volgende run meteen alvast doen
  }

  async function submit(done, mySid, myPromise) {
    if (!API) return;
    if (!me && !autoSave()) {
      showErr("Save your X handle and wallet to enter today's leaderboard.");
      return;
    }
    if (!mySid && myPromise) mySid = await myPromise;
    if (!mySid) {
      showErr("Couldn't reach the leaderboard. Your next run will try again.");
      return;
    }
    try {
      const r = await fetch(API + "/hold/submit", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ sid: mySid, handle: me.handle, wallet: me.wallet, rounds: done.rounds }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        showErr(`⚠️ Your run of ${done.score} wasn't saved: ` + (d.error ? cap(d.error) + "." : "please try again."));
        return;
      }
      showErr("");
      if (d.best != null) setBest(Math.max(bestToday, d.best));
      if (d.rank && d.rank <= 5) toast(`You're #${d.rank} today!`, "good");
      refresh();
    } catch {
      showErr(`⚠️ Your run of ${done.score} wasn't saved: couldn't reach the leaderboard.`);
    }
  }

  // ---------- high scores ----------
  function dayKeyLocal() {
    return today || new Date().toISOString().slice(0, 10);
  }
  function paintBest() {
    el.bestToday.textContent = bestToday;
    el.bestAll.textContent = bestAll;
  }
  function setBest(score) {
    if (score > bestToday) {
      bestToday = score;
      localStorage.setItem("squeeze-hold-best-" + dayKeyLocal(), String(bestToday));
    }
    if (score > bestAll) {
      bestAll = score;
      localStorage.setItem("squeeze-hold-alltime", String(bestAll));
    }
    paintBest();
  }

  // een vriendje komt feliciteren (elke keer een ander)
  const FRIENDS = [
    { k: "jelly", line: "New high score!" },
    { k: "dolphin", line: "Woohoo! New best!" },
    { k: "seal", line: "New high score! 👏" },
    { k: "whale", line: "That's a whale of a score!" },
    { k: "crab", line: "Okay, that's a new best." },
    { k: "fish", line: "New high score!" },
    { k: "lobster", line: "Fancy! New best!" },
    { k: "shrimp", line: "Tiny me, big score!" },
    { k: "shark", line: "Even I'm impressed." },
  ];
  let friendT = 0;
  function celebrate(score, keep = true) {
    if (score <= 0) return;
    const wasToday = bestToday;
    const wasAll = bestAll;
    if (keep) setBest(score);
    if (score <= wasToday) return;
    const allTime = score > wasAll && wasAll > 0;
    let n = Number(localStorage.getItem("squeeze-hold-friend") || 0);
    const f = FRIENDS[n % FRIENDS.length];
    localStorage.setItem("squeeze-hold-friend", String(n + 1));
    el.friendImg.src = "assets/friends/" + f.k + ".png";
    el.friendText.textContent = allTime ? `New all-time best! ${score} 🏆` : `${f.line} ${score} 🎉`;
    el.friend.hidden = false;
    el.friend.className = "friend " + (n % 2 === 0 ? "from-right" : "from-left");
    void el.friend.offsetWidth; // animatie opnieuw starten
    el.badge.classList.remove("pulse");
    void el.badge.offsetWidth;
    el.badge.classList.add("pulse");
    sq.euphoria(2.5);
    clearTimeout(friendT);
    friendT = setTimeout(() => (el.friend.hidden = true), 3500);
  }

  // ---------- elk beeldje ----------
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (holding) {
      pressure = pressureAt(performance.now() - holdStart);
      sq.setSqueeze(pressure * 0.95);
      if (pressure >= 1) {
        // te lang: knap!
        holding = false;
        el.hold.classList.remove("down");
        el.hold.textContent = "Hold";
        sq.setSqueeze(null);
        finishRound(now - holdStart, true);
      }
    } else {
      pressure = Math.max(0, pressure - dt * 3);
    }
    el.fill.style.width = (pressure * 100).toFixed(1) + "%";
    el.fill.classList.toggle("danger", pressure >= 0.93);
    tickClock();
    requestAnimationFrame(frame);
  }

  function paintStats() {
    el.run.textContent = run;
    el.combo.textContent = "x" + combo;
  }

  let toastT = 0;
  function toast(text, kind) {
    el.toast.textContent = text;
    el.toast.className = "toast show " + (kind || "");
    clearTimeout(toastT);
    toastT = setTimeout(() => (el.toast.className = "toast"), 1500);
  }
  function cap(s) {
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  // ---------- invoer: knop, het octopus-podium, of spatie ----------
  function bindHold(target) {
    target.addEventListener("pointerdown", (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      e.preventDefault();
      try {
        target.setPointerCapture(e.pointerId);
      } catch {}
      press();
    });
    target.addEventListener("pointerup", release);
    target.addEventListener("pointercancel", release);
    target.addEventListener("lostpointercapture", release);
    target.addEventListener("contextmenu", (e) => e.preventDefault());
  }
  bindHold(el.hold);
  bindHold(el.wrap);
  window.addEventListener("keydown", (e) => {
    if (e.code === "Space" && !e.repeat && document.activeElement.tagName !== "INPUT") {
      e.preventDefault();
      press();
    }
  });
  window.addEventListener("keyup", (e) => {
    if (e.code === "Space") release();
  });
  window.addEventListener("blur", release);
  document.addEventListener("visibilitychange", () => document.hidden && release());

  // ---------- jouw inschrijving ----------
  function loadMe() {
    try {
      const m = JSON.parse(localStorage.getItem(ME_KEY) || "null");
      return m && HANDLE_RE.test(m.handle) && WALLET_RE.test(m.wallet) ? m : null;
    } catch {
      return null;
    }
  }
  function paintMe() {
    if (me) {
      el.form.hidden = true;
      el.saved.hidden = false;
      el.name.textContent = "@" + me.handle;
    } else {
      el.form.hidden = false;
      el.saved.hidden = true;
    }
  }
  function showErr(text) {
    el.err.textContent = text;
    el.err.hidden = !text;
  }
  // 🌐 2026-10-28: de mens-check lukt soms niet in de ingebouwde browser van Telegram/X → zeg het duidelijk + knop om de link te kopiëren
  function browserBlocked() {
    showErr("⚠️ Your browser blocked the human check, so this run won't count. Open " + location.host + location.pathname + " in Chrome or Safari to get on the leaderboard.");
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = "📋 Copy link";
    b.style.cssText = "margin-left:.5rem;padding:.15rem .6rem;border-radius:999px;border:1px solid currentColor;background:none;color:inherit;font:inherit;cursor:pointer";
    b.onclick = () => { try { navigator.clipboard.writeText(location.origin + location.pathname); b.textContent = "✅ Copied"; } catch {} };
    el.err.appendChild(b);
  }
  // 2026-10-28: iemand vulde naam + wallet in maar tikte niet op Save → zijn topscore telde niet. Nu: geldig ingevuld = vanzelf opgeslagen.
  function autoSave() {
    if (me) return true;
    const handle = el.handle.value.trim().replace(/^@/, "");
    const wallet = el.wallet.value.trim();
    if (!HANDLE_RE.test(handle) || !WALLET_RE.test(wallet)) return false;
    me = { handle, wallet };
    try { localStorage.setItem(ME_KEY, JSON.stringify(me)); } catch {}
    paintMe();
    paintBoardMe();
    return true;
  }
  el.form.addEventListener("submit", (e) => {
    e.preventDefault();
    const handle = el.handle.value.trim().replace(/^@/, "");
    const wallet = el.wallet.value.trim();
    if (!HANDLE_RE.test(handle)) return showErr("X handle: 1–15 letters, numbers or _ (without @).");
    if (!WALLET_RE.test(wallet)) return showErr("That doesn't look like a Solana address.");
    me = { handle, wallet };
    localStorage.setItem(ME_KEY, JSON.stringify(me));
    showErr("");
    paintMe();
    paintBoardMe();
  });
  el.edit.addEventListener("click", () => {
    el.handle.value = me ? me.handle : "";
    el.wallet.value = me ? me.wallet : "";
    me = null;
    localStorage.removeItem(ME_KEY);
    paintMe();
  });

  // ---------- ranglijst ----------
  let lastRows = [];
  function paintList(ol, rows, mark) {
    ol.textContent = "";
    if (!rows || !rows.length) {
      const li = document.createElement("li");
      li.className = "empty";
      li.textContent = "No scores yet.";
      ol.appendChild(li);
      return;
    }
    rows.forEach((r, i) => {
      const li = document.createElement("li");
      if (i < 5) li.classList.add("top5");
      if (mark && me && r.handle.toLowerCase() === me.handle.toLowerCase()) li.classList.add("me");
      const n = document.createElement("b");
      n.textContent = "@" + r.handle; // altijd als tekst, nooit als HTML
      const s = document.createElement("span");
      s.className = "score";
      s.textContent = r.score;
      if (r.nc) { li.classList.add("nc"); const w = document.createElement("small"); w.className = "nc-tag"; w.textContent = " ⚠️ not counted"; n.appendChild(w); } // 🚫 verdacht: geen prijs
      li.append(n, s);
      ol.appendChild(li);
    });
  }
  function paintBoardMe() {
    paintList(el.board, lastRows, true);
    if (me) {
      const mine = lastRows.find((r) => r.handle.toLowerCase() === me.handle.toLowerCase());
      if (mine) setBest(Math.max(bestToday, mine.score));
    }
  }
  async function refresh() {
    if (!API) {
      el.board.textContent = "";
      const li = document.createElement("li");
      li.className = "empty";
      li.textContent = "Leaderboard offline.";
      el.board.appendChild(li);
      return;
    }
    try {
      const r = await fetch(API + "/hold", { cache: "no-store" });
      const d = await r.json();
      serverOffset = (d.now || Date.now()) - Date.now();
      closesAt = d.closesAt || 0;
      if (d.day && d.day !== today) {
        today = d.day;
        bestToday = Number(localStorage.getItem("squeeze-hold-best-" + today) || 0);
        paintBest();
      }
      lastRows = d.top || [];
      paintBoardMe();
      paintList(el.last, d.lastTop || [], false);
      paintMe();
      if (closesAt) {
        // CET in de winter, CEST in de zomer (Amsterdamse tijd)
        let tz = "CET";
        try {
          const part = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Amsterdam", timeZoneName: "short" })
            .formatToParts(new Date(closesAt))
            .find((x) => x.type === "timeZoneName");
          if (part && /^CES?T$/.test(part.value)) tz = part.value;
        } catch {}
        const label = "8:00 PM " + tz;
        document.querySelectorAll(".tz").forEach((n) => (n.textContent = label));
        const local = new Date(closesAt).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
        el.closeLocal.textContent = `Closes daily at ${label} (${local} your time).`;
      }
    } catch {}
  }
  function tickClock() {
    if (!closesAt) return;
    let ms = closesAt - (Date.now() + serverOffset);
    if (ms <= 0) {
      el.clock.textContent = "Closing…";
      if (ms < -3000 && !tickClock.busy) {
        tickClock.busy = true;
        refresh().finally(() => (tickClock.busy = false));
      }
      return;
    }
    const s = Math.floor(ms / 1000);
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    el.clock.textContent = `${h}h ${String(m).padStart(2, "0")}m ${String(s % 60).padStart(2, "0")}s`;
  }

  // ---------- prijzenpot ----------
  // het wallet-adres verschijnt pas als het ingesteld is; anders staat de regel er niet
  function showWallet(pw) {
    const line = $("prize-wallet-line");
    if (!el.prizeWallet || !line) return;
    if (WALLET_RE.test(pw)) {
      el.prizeWallet.textContent = pw.slice(0, 6) + "…" + pw.slice(-6);
      el.prizeWallet.title = pw;
      el.prizeWallet.href = "https://solscan.io/account/" + pw;
      line.hidden = false;
    } else {
      line.hidden = true;
    }
  }
  const fmtNum = (n) =>
    n >= 1e6 ? (n / 1e6).toFixed(2) + "M" : n >= 100 ? Math.round(n).toLocaleString("en-US") : n.toLocaleString("en-US", { maximumFractionDigits: 1 });
  const fmtUsd = (n) => (n >= 1 ? "$" + n.toLocaleString("en-US", { maximumFractionDigits: n >= 100 ? 0 : 2 }) : n > 0 ? "<$1" : "");
  async function refreshPrize() {
    if (!API) return;
    try {
      const r = await fetch(API + "/prize", { cache: "no-store" });
      const d = await r.json();
      showWallet(d.wallet || String(C.PRIZE_WALLET || ""));
      if (!d.wallet) return;
      $("pool-pump").textContent = fmtNum(d.pump || 0) + " $PUMP";
      $("pool-usd").textContent = d.usd ? "≈ " + fmtUsd(d.usd) : "";
      const items = document.querySelectorAll("#split li small");
      (d.split || []).forEach((x, i) => {
        if (items[i]) items[i].textContent = x.pump > 0 ? "≈ " + fmtNum(x.pump) : "";
      });
    } catch {}
  }
  showWallet(String(C.PRIZE_WALLET || ""));
  refreshPrize();
  setInterval(refreshPrize, 5 * 60000);

  bestAll = Number(localStorage.getItem("squeeze-hold-alltime") || 0);
  bestToday = Number(localStorage.getItem("squeeze-hold-best-" + dayKeyLocal()) || 0);

  // 🪪 2026-11-29: ben je in de app al ingelogd met je wallet? Dan weet de server wie je bent en vullen we
  // de inschrijving zelf in, zodat je het formulier nooit ziet. Kent hij je X-naam nog niet, dan staat
  // alleen de wallet al klaar en blijft die ene vraag over.
  function vanDeApp() {
    if (me || !window.SqzAppMe) return;
    window.SqzAppMe().then(function (a) {
      if (!a || me) return;
      if (a.handle) {
        me = { handle: a.handle, wallet: a.wallet };
        paintMe();
        paintList(el.board, lastRows, true);
        if (window.SqzTries) window.SqzTries.load("hold");
        return;
      }
      if (el.wallet && !el.wallet.value) {
        el.wallet.value = a.wallet;
        if (el.handle) el.handle.placeholder = "your X name — last step";
      }
    });
  }

  paintBest();
  paintMe();
  vanDeApp();
  paintStats();
  refresh();
  setInterval(refresh, 20000);
  setTimeout(prefetch, 800); // mens-check alvast, vóór de eerste druk
  requestAnimationFrame(frame);
})();
