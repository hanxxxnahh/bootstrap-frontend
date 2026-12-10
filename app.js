// ==========================================================
// Konstanten
// ==========================================================
const LAT = 47.3769;       // Zürich
const LON = 8.5417;
const WINT_LAT = 47.4988;  // Winterthur
const WINT_LON = 8.7237;

const API = {
  cat: "https://api.thecatapi.com/v1/images/search",
  bitcoin: "https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=usd,chf",
  weather: `https://api.open-meteo.com/v1/forecast?latitude=${LAT}&longitude=${LON}` +
           `&daily=temperature_2m_max,temperature_2m_min,precipitation_sum&forecast_days=1&timezone=Europe/Zurich`,
  charging: "https://data.geo.admin.ch/ch.bfe.ladestellen-elektromobilitaet/data/oicp/ch.bfe.ladestellen-elektromobilitaet.json",
};

// ==========================================================
// Hilfsfunktionen
// ==========================================================
function showLoading($box) {
  $box.html('<div class="spinner-border text-primary" role="status"><span class="visually-hidden">Lädt…</span></div>');
}

function showError($box, message) {
  $box.empty().append($('<div class="text-danger">').text(message));
}

// ==========================================================
// a) Katzenbild
// ==========================================================
$("#cat-btn").on("click", function () {
  const $out = $("#cat-output");
  showLoading($out);

  $.getJSON(API.cat)
    .done(function (data) {
      $out.empty().append($("<img>").attr({ src: data[0].url, alt: "Zufällige Katze" }));
    })
    .fail(function () {
      showError($out, "Das Katzenbild konnte nicht geladen werden.");
    });
});

// ==========================================================
// b) Bitcoin-Preis
// ==========================================================
function formatMoney(value, currency) {
  return value.toLocaleString("de-CH", { style: "currency", currency: currency });
}

$("#bitcoin-btn").on("click", function () {
  const $out = $("#bitcoin-output");
  showLoading($out);

  $.getJSON(API.bitcoin)
    .done(function (data) {
      const price = data.bitcoin; // { usd: ..., chf: ... }
      $out.html(
        `<div>
           <div class="fs-2 fw-semibold">${formatMoney(price.usd, "USD")}</div>
           <div class="fs-2 fw-semibold">${formatMoney(price.chf, "CHF")}</div>
           <div class="small text-body-secondary mt-2">Preis für 1 BTC</div>
         </div>`
      );
    })
    .fail(function () {
      showError($out, "Der Bitcoin-Preis konnte nicht geladen werden (evtl. zu viele Anfragen, bitte kurz warten).");
    });
});

// ==========================================================
// c) Wetter
// ==========================================================
$("#weather-btn").on("click", function () {
  const $out = $("#weather-output");
  showLoading($out);

  $.getJSON(API.weather)
    .done(function (data) {
      const d = data.daily;
      const u = data.daily_units;
      $out.html(
        `<div>
           <div class="fs-5">Höchstwert: <strong>${d.temperature_2m_max[0]} ${u.temperature_2m_max}</strong></div>
           <div class="fs-5">Tiefstwert: <strong>${d.temperature_2m_min[0]} ${u.temperature_2m_min}</strong></div>
           <div class="fs-5">Niederschlag: <strong>${d.precipitation_sum[0]} ${u.precipitation_sum}</strong></div>
         </div>`
      );
    })
    .fail(function () {
      showError($out, "Die Wetterdaten konnten nicht geladen werden.");
    });
});

// ==========================================================
// d) Ladestationen
// ==========================================================
let stations = null; // Cache: die Datei ist gross, wir laden sie nur einmal

function loadStations() {
  if (stations) return $.Deferred().resolve(stations).promise();

  return $.getJSON(API.charging).then(function (data) {
    const unique = new Map(); // pro Station nur ein Eintrag

    data.EVSEData.forEach(function (operator) {
      (operator.EVSEDataRecord || []).forEach(function (rec) {
        const id = rec.ChargingStationId || rec.EvseID;
        const coords = rec.GeoCoordinates && rec.GeoCoordinates.Google;
        if (!coords || unique.has(id)) return;

        let [lat, lon] = coords.split(/[\s,]+/).map(Number);
        if (lat < 20) [lat, lon] = [lon, lat]; // Schweiz: lat ≈ 46-48, lon ≈ 6-10
        if (isNaN(lat) || isNaN(lon)) return;

        const a = rec.Address || {};
        const names = rec.ChargingStationNames;
        unique.set(id, {
          name: (names && names[0] && names[0].value) || "Ladestation",
          address: [
            [a.Street, a.HouseNum].filter(Boolean).join(" "),
            [a.PostalCode, a.City].filter(Boolean).join(" "),
          ].filter(Boolean).join(", "),
          lat: lat,
          lon: lon,
        });
      });
    });

    stations = Array.from(unique.values());
    return stations;
  });
}

// Luftlinie in km (Haversine-Formel)
function distanceKm(lat1, lon1, lat2, lon2) {
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLon = (lon2 - lon1) * rad;
  const h = Math.sin(dLat / 2) ** 2 +
            Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
}

$("#charging-btn").on("click", function () {
  const $out = $("#charging-output");
  showLoading($out);

  loadStations()
    .done(function (list) {
      const nearest = list
        .map(function (s) { return { ...s, dist: distanceKm(WINT_LAT, WINT_LON, s.lat, s.lon) }; })
        .sort(function (a, b) { return a.dist - b.dist; })
        .slice(0, 5);

      const $list = $('<ul class="list-group w-100 text-start">');
      nearest.forEach(function (s) {
        $('<li class="list-group-item">')
          .append($('<div class="fw-semibold">').text(s.name))
          .append($('<div class="small text-body-secondary">').text(`${s.address} · ${s.dist.toFixed(1)} km`))
          .appendTo($list);
      });
      $out.empty().append($list);
    })
    .fail(function () {
      showError($out, "Die Ladestationen konnten nicht geladen werden.");
    });
});

// ==========================================================
// e) Karte (Leaflet)
// ==========================================================
let map = null;

$("#map-btn").on("click", function () {
  if (!map) {
    // Platzhalter ersetzen und Karte einmalig erstellen
    $("#map-output").empty().append('<div id="leaflet-map"></div>');
    map = L.map("leaflet-map");
    L.tileLayer(
      "https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.pixelkarte-farbe/default/current/3857/{z}/{x}/{y}.jpeg",
      { maxZoom: 18, attribution: "&copy; swisstopo" }
    ).addTo(map);
    L.marker([LAT, LON]).addTo(map).bindPopup("Zürich");
  }
  map.setView([LAT, LON], 14); // Ausschnitt auf Zürich zentrieren
});


// ==========================================================
// f) Panther: GET-Anfrage an die Google-Bildersuche (neues Fenster)
// ==========================================================
const PANTHER_URL = "https://www.google.com/search?q=schwarzer+Panther+Tier&udm=2";

$("#panther-btn").on("click", function () {
  window.open(PANTHER_URL, "_blank", "noopener");
});


// ==========================================================
// ==========================================================
//  VISUELLE EBENE (nur Optik – keine Änderung an Inhalt/Logik)
//  GSAP     → Intro, Scroll-Animationen, Cursor, Scramble, Count-up, Burst
//  Three.js → Shader-Blob, Partikel, Wireframe-Ringe (3D-Hintergrund)
//  p5.js    → Flow-Field mit Sternbild-Linien und Klick-Wellen im Header
// ==========================================================
// ==========================================================
(function () {
  "use strict";

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const finePointer  = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
  const hasGsap      = typeof window.gsap !== "undefined";
  const hasST        = hasGsap && typeof window.ScrollTrigger !== "undefined";
  const isSmall      = () => window.innerWidth < 768;
  const clamp        = (v, a, b) => Math.min(b, Math.max(a, v));

  const TEAL   = [62, 224, 207];
  const VIOLET = [124, 140, 255];
  const PINK   = [255, 107, 189];

  if (hasST) gsap.registerPlugin(ScrollTrigger);

  // Zustand, den mehrere Ebenen teilen
  const state = { introDone: false, scrollVel: 0 };

  // ----------------------------------------------------------
  // Hilfsfunktionen
  // ----------------------------------------------------------
  function splitChars(el) {
    const text = el.textContent.trim();
    el.setAttribute("aria-label", text);
    el.textContent = "";
    const words = text.split(/\s+/);
    words.forEach(function (word, i) {
      const w = document.createElement("span");
      w.className = "word";
      w.setAttribute("aria-hidden", "true");
      Array.from(word).forEach(function (ch) {
        const c = document.createElement("span");
        c.className = "char";
        c.textContent = ch;
        w.appendChild(c);
      });
      el.appendChild(w);
      if (i < words.length - 1) el.appendChild(document.createTextNode(" "));
    });
    return Array.from(el.querySelectorAll(".char"));
  }

  // Text "entschlüsseln": zufällige Zeichen werden nach und nach zum echten Text
  const GLYPHS = "!<>-_\\/[]{}=+*^?#%&";
  function scramble(el, duration) {
    const final = el.textContent;
    el.setAttribute("aria-label", final);
    el.style.minHeight = el.offsetHeight + "px"; // verhindert Layout-Springen
    const o = { p: 0 };
    gsap.to(o, {
      p: 1, duration: duration, ease: "none",
      onUpdate: function () {
        const n = Math.floor(o.p * final.length);
        let s = "";
        for (let i = 0; i < final.length; i++) {
          const ch = final[i];
          s += (i < n || ch === " ") ? ch : GLYPHS[Math.floor(Math.random() * GLYPHS.length)];
        }
        el.textContent = s;
      },
      onComplete: function () { el.textContent = final; el.style.minHeight = ""; },
    });
  }

  // Zahlen hochzählen – am Ende steht exakt derselbe Text wie vorher
  function countUp(root) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach(function (node) {
      const txt = node.nodeValue;
      const m = txt.match(/\d[\d'’,.]*\d|\d/);
      if (!m) return;
      const tok = m[0];
      const pre = txt.slice(0, m.index);
      const post = txt.slice(m.index + tok.length);
      const sepM = tok.match(/['’]/);
      const sep = sepM ? sepM[0] : "";
      const dotIdx = tok.lastIndexOf(".");
      const dec = dotIdx >= 0 ? tok.length - dotIdx - 1 : 0;
      const val = parseFloat(tok.replace(/['’,]/g, ""));
      if (!isFinite(val)) return;
      const o = { v: 0 };
      gsap.to(o, {
        v: val, duration: 1.5, ease: "power3.out",
        onUpdate: function () {
          const parts = o.v.toFixed(dec).split(".");
          let int = parts[0];
          if (sep) int = int.replace(/\B(?=(\d{3})+(?!\d))/g, sep);
          node.nodeValue = pre + int + (parts[1] ? "." + parts[1] : "") + post;
        },
        onComplete: function () { node.nodeValue = txt; },
      });
    });
  }

  // ----------------------------------------------------------
  // GSAP: Intro (Vorhang) + Hero-Reveal + Welle unter der Maus
  // ----------------------------------------------------------
  function initIntro() {
    const pre = document.querySelector(".preloader");
    const h1 = document.querySelector(".hero h1");
    const lead = document.querySelector(".hero .lead");
    if (!h1) { if (pre) pre.remove(); return; }

    const chars = splitChars(h1);

    // Farbverlauf weiss → Türkis → Violett über die Buchstaben
    chars.forEach(function (c, i) {
      const t = chars.length > 1 ? i / (chars.length - 1) : 0;
      c.style.color = hasGsap
        ? (t < 0.6 ? gsap.utils.interpolate("#ffffff", "#7ef0e0", t / 0.6)
                   : gsap.utils.interpolate("#7ef0e0", "#a9b4ff", (t - 0.6) / 0.4))
        : "#fff";
    });

    if (!hasGsap || reduceMotion) {
      if (pre) pre.remove();
      h1.classList.add("is-ready");
      state.introDone = true;
      return;
    }

    const heroTl = gsap.timeline({
      defaults: { ease: "power4.out" },
      onComplete: function () { h1.classList.add("is-ready"); state.introDone = true; },
    });
    heroTl
      .from(".app-navbar", { yPercent: -100, opacity: 0, duration: 0.9 })
      .from(chars, {
        yPercent: 120, rotate: 12, opacity: 0, duration: 1.2,
        stagger: { each: 0.03, from: "start" },
      }, 0.05)
      .from(lead, { y: 28, opacity: 0, duration: 1 }, 0.6)
      .from("#hero-p5", { opacity: 0, duration: 1.8, ease: "power2.out" }, 0.2);

    const master = gsap.timeline({
      onComplete: function () { document.documentElement.classList.add("loaded"); if (pre) pre.remove(); },
    });
    if (pre) {
      master
        .fromTo(".pl-line", { scaleX: 0 }, { scaleX: 1, duration: 1.1, ease: "power3.inOut" })
        .to(".pl-line", { opacity: 0, scaleY: 6, duration: 0.3, ease: "power2.in" })
        .to(".pl-top",    { yPercent: -100, duration: 1, ease: "power4.inOut" }, "-=0.05")
        .to(".pl-bottom", { yPercent: 100,  duration: 1, ease: "power4.inOut" }, "<");
    }
    master.add(heroTl, pre ? "-=0.65" : 0);

    initHeroWave(chars);
    initHeroParallax();
  }

  // Buchstaben "wellen" sich weg von der Maus
  function initHeroWave(chars) {
    if (!finePointer || reduceMotion) return;
    const hero = document.querySelector(".hero");
    if (!hero) return;
    let active = false;

    function reset() {
      active = false;
      gsap.to(chars, { y: 0, scale: 1, rotate: 0, duration: 0.9, ease: "elastic.out(1, 0.5)", overwrite: "auto" });
    }

    window.addEventListener("pointermove", function (e) {
      if (!state.introDone) return;
      const hr = hero.getBoundingClientRect();
      if (e.clientY < hr.top - 80 || e.clientY > hr.bottom + 80) { if (active) reset(); return; }
      active = true;
      chars.forEach(function (c) {
        const r = c.getBoundingClientRect();
        const cx = r.left + r.width / 2;
        const cy = r.top + r.height / 2 - (gsap.getProperty(c, "y") || 0);
        const dx = e.clientX - cx;
        const dy = e.clientY - cy;
        const inf = Math.max(0, 1 - Math.hypot(dx, dy) / 230);
        gsap.to(c, {
          y: -inf * 28,
          scale: 1 + inf * 0.28,
          rotate: clamp(-dx / 22, -1, 1) * inf * 10,
          duration: 0.5, ease: "power3.out", overwrite: "auto",
        });
      });
    }, { passive: true });
    document.addEventListener("mouseleave", reset);
  }

  // Titel schiebt sich beim Scrollen langsamer und blendet aus
  function initHeroParallax() {
    if (!hasST || reduceMotion) return;
    gsap.to(".hero-inner", {
      yPercent: 28, opacity: 0.15, ease: "none",
      scrollTrigger: { trigger: ".hero", start: "top top", end: "bottom top", scrub: true },
    });
  }

  // ----------------------------------------------------------
  // GSAP: Navigation, Scroll-Fortschritt, Scroll-Tempo → Karten-Skew
  // ----------------------------------------------------------
  function initNavAndProgress() {
    const nav = document.querySelector(".app-navbar");
    const bar = document.querySelector(".scroll-progress");

    function onScroll() {
      if (nav) nav.classList.toggle("is-scrolled", window.scrollY > 24);
    }
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();

    if (!hasST) return;

    if (bar && !reduceMotion) {
      gsap.to(bar, {
        scaleX: 1, ease: "none",
        scrollTrigger: { trigger: document.documentElement, start: "top top", end: "bottom bottom", scrub: 0.3 },
      });
    }

    // aktiver Menüpunkt je nach Abschnitt (nur einer gleichzeitig)
    const links = Array.from(document.querySelectorAll('.app-navbar .nav-link[href^="#"]'));
    const activeIds = new Set();
    let forced = null, forcedTimer = null;

    function renderActive() {
      const firstActive = links.find(function (l) { return activeIds.has(l.getAttribute("href")); });
      const current = forced || (firstActive ? firstActive.getAttribute("href") : null);
      links.forEach(function (l) {
        const on = l.getAttribute("href") === current;
        l.classList.toggle("active", on);
        if (on) l.setAttribute("aria-current", "true"); else l.removeAttribute("aria-current");
      });
    }

    links.forEach(function (link) {
      const id = link.getAttribute("href");
      const sec = id.length > 1 ? document.querySelector(id) : null;
      if (!sec) return;
      ScrollTrigger.create({
        trigger: sec, start: "top 55%", end: "bottom 45%",
        onToggle: function (self) {
          if (self.isActive) activeIds.add(id); else activeIds.delete(id);
          renderActive();
        },
      });
      link.addEventListener("click", function () {
        forced = id;
        clearTimeout(forcedTimer);
        forcedTimer = setTimeout(function () { forced = null; renderActive(); }, 1500);
        renderActive();
      });
    });

    // Scroll-Tempo: Karten neigen sich leicht (Skew) und der 3D-Hintergrund "warpt"
    const cards = gsap.utils.toArray(".feature-card");
    const skew = gsap.quickTo(cards, "skewY", { duration: 0.6, ease: "power3" });
    ScrollTrigger.create({
      onUpdate: function (self) {
        const v = self.getVelocity();
        state.scrollVel = v;
        if (!reduceMotion) skew(clamp(v / -350, -3, 3));
      },
    });
    ScrollTrigger.addEventListener("scrollEnd", function () { state.scrollVel = 0; if (!reduceMotion) skew(0); });
  }

  // ----------------------------------------------------------
  // GSAP: Karten – Reveal, Titel-Scramble, Spotlight, Tilt, Magnet, Burst
  // ----------------------------------------------------------
  function initCards() {
    const cards = gsap.utils.toArray(".feature-card");

    if (hasST && !reduceMotion) {
      gsap.set(cards, { autoAlpha: 0 });
      ScrollTrigger.batch(cards, {
        start: "top 92%",
        once: true,
        onEnter: function (batch) {
          gsap.fromTo(batch,
            { autoAlpha: 0, y: 90, scale: 0.92, rotationX: -14, transformPerspective: 900,
              clipPath: "inset(18% 8% 18% 8% round 26px)" },
            { autoAlpha: 1, y: 0, scale: 1, rotationX: 0, duration: 1.2, ease: "power4.out",
              clipPath: "inset(0% 0% 0% 0% round 26px)",
              stagger: 0.15, overwrite: "auto",
              onComplete: function () { gsap.set(batch, { clearProps: "clipPath" }); } });
          batch.forEach(function (card, i) {
            const title = card.querySelector(".card-title");
            if (title) gsap.delayedCall(0.25 + i * 0.15, function () { scramble(title, 0.9); });
          });
        },
      });
    }

    cards.forEach(function (card) {
      const isMap = !!card.closest("#map");

      card.addEventListener("pointermove", function (e) {
        const r = card.getBoundingClientRect();
        const x = e.clientX - r.left;
        const y = e.clientY - r.top;
        card.style.setProperty("--mx", x + "px");
        card.style.setProperty("--my", y + "px");

        if (finePointer && !isMap && !reduceMotion) {
          gsap.to(card, {
            rotationX: (y / r.height - 0.5) * -7,
            rotationY: (x / r.width - 0.5) * 7,
            transformPerspective: 900,
            duration: 0.5, ease: "power2.out", overwrite: "auto",
          });
        }
      });

      card.addEventListener("pointerleave", function () {
        if (finePointer && !isMap && !reduceMotion) {
          gsap.to(card, { rotationX: 0, rotationY: 0, duration: 1, ease: "elastic.out(1, 0.6)", overwrite: "auto" });
        }
      });
    });

    if (reduceMotion) return;

    // Magnetische Buttons (nur Maus)
    if (finePointer) {
      document.querySelectorAll(".btn-primary").forEach(function (btn) {
        btn.addEventListener("pointermove", function (e) {
          const r = btn.getBoundingClientRect();
          const dx = e.clientX - (r.left + r.width / 2);
          const dy = e.clientY - (r.top + r.height / 2);
          gsap.to(btn, { x: dx * 0.1, y: dy * 0.35, duration: 0.35, ease: "power2.out", overwrite: "auto" });
        });
        btn.addEventListener("pointerleave", function () {
          gsap.to(btn, { x: 0, y: 0, duration: 0.9, ease: "elastic.out(1, 0.4)", overwrite: "auto" });
        });
      });
    }

    // Partikel-Burst bei Klick auf einen Button
    document.addEventListener("click", function (e) {
      const btn = e.target.closest(".btn-primary");
      if (!btn) return;
      let x = e.clientX, y = e.clientY;
      if (e.detail === 0) { // per Tastatur ausgelöst
        const r = btn.getBoundingClientRect();
        x = r.left + r.width / 2; y = r.top + r.height / 2;
      }
      const colors = [TEAL, VIOLET, PINK];
      for (let i = 0; i < 18; i++) {
        const c = colors[i % 3];
        const d = document.createElement("span");
        d.className = "burst-dot";
        d.style.left = x + "px";
        d.style.top = y + "px";
        d.style.background = "rgb(" + c.join(",") + ")";
        d.style.color = "rgb(" + c.join(",") + ")";
        document.body.appendChild(d);
        const ang = (i / 18) * Math.PI * 2 + Math.random() * 0.4;
        const dist = 50 + Math.random() * 70;
        gsap.to(d, {
          x: Math.cos(ang) * dist, y: Math.sin(ang) * dist - 10,
          scale: 0.2 + Math.random() * 0.6, opacity: 0,
          duration: 0.7 + Math.random() * 0.4, ease: "power3.out",
          onComplete: function () { d.remove(); },
        });
      }
    });
  }

  // ----------------------------------------------------------
  // GSAP: Eigener Cursor (Punkt + Ring)
  // ----------------------------------------------------------
  function initCursor() {
    if (!finePointer || !hasGsap || reduceMotion) return;
    const dot = document.querySelector(".cursor-dot");
    const ring = document.querySelector(".cursor-ring");
    if (!dot || !ring) return;

    document.documentElement.classList.add("has-cursor");
    gsap.set([dot, ring], { xPercent: -50, yPercent: -50 });
    const dx = gsap.quickTo(dot,  "x", { duration: 0.08, ease: "power3" });
    const dy = gsap.quickTo(dot,  "y", { duration: 0.08, ease: "power3" });
    const rx = gsap.quickTo(ring, "x", { duration: 0.5,  ease: "power3" });
    const ry = gsap.quickTo(ring, "y", { duration: 0.5,  ease: "power3" });
    let shown = false;

    window.addEventListener("pointermove", function (e) {
      if (!shown) {
        shown = true;
        gsap.set([dot, ring], { x: e.clientX, y: e.clientY });
        gsap.to([dot, ring], { opacity: 1, duration: 0.3 });
      }
      dx(e.clientX); dy(e.clientY); rx(e.clientX); ry(e.clientY);
    }, { passive: true });

    document.addEventListener("pointerover", function (e) {
      const link = e.target.closest("a, button, .navbar-toggler");
      const card = e.target.closest(".feature-card");
      ring.classList.toggle("is-link", !!link);
      ring.classList.toggle("is-card", !link && !!card);
    });
    document.addEventListener("pointerdown", function () { ring.classList.add("is-down"); });
    document.addEventListener("pointerup",   function () { ring.classList.remove("is-down"); });
    document.addEventListener("mouseleave",  function () { gsap.to([dot, ring], { opacity: 0, duration: 0.2 }); shown = false; });
  }

  // ----------------------------------------------------------
  // GSAP: Ergebnisse animiert einblenden (beobachtet die Ausgabeboxen,
  // ohne den bestehenden Lade-Code anzufassen)
  // ----------------------------------------------------------
  function initResultAnimations() {
    if (reduceMotion || typeof MutationObserver === "undefined") return;

    function animateBox(box) {
      const spinner = box.querySelector(".spinner-border");
      if (spinner) {
        gsap.fromTo(spinner, { scale: 0.2, opacity: 0, rotate: -90 }, { scale: 1, opacity: 1, rotate: 0, duration: 0.45, ease: "back.out(2)" });
        return;
      }
      const items = box.querySelectorAll(".list-group-item");
      const img = box.querySelector("img");
      const map = box.querySelector("#leaflet-map");

      if (items.length) {
        gsap.from(items, { x: -40, opacity: 0, rotationX: -40, transformPerspective: 600, duration: 0.8, ease: "power4.out", stagger: 0.1, clearProps: "all" });
      } else if (img) {
        gsap.fromTo(img,
          { clipPath: "circle(0% at 50% 50%)", scale: 1.25, opacity: 0 },
          { clipPath: "circle(75% at 50% 50%)", scale: 1, opacity: 1, duration: 1.2, ease: "power3.out", clearProps: "all" });
      } else if (map) {
        // nur Deckkraft/Clip, damit Leaflet seine Grösse korrekt berechnet
        gsap.fromTo(map,
          { opacity: 0, clipPath: "inset(0 100% 0 0 round 14px)" },
          { opacity: 1, clipPath: "inset(0 0% 0 0 round 14px)", duration: 1.1, ease: "power3.inOut", clearProps: "opacity,clipPath" });
      } else if (box.firstElementChild) {
        const wrap = box.firstElementChild;
        const kids = wrap.children.length ? wrap.children : wrap;
        gsap.from(kids, { y: 26, opacity: 0, skewX: 8, duration: 0.8, ease: "power4.out", stagger: 0.12, clearProps: "all" });
        wrap.querySelectorAll(".fs-2, strong").forEach(countUp);
      }
    }

    const observer = new MutationObserver(function (mutations) {
      const seen = new Set();
      mutations.forEach(function (m) {
        const box = m.target;
        if (!seen.has(box) && m.addedNodes.length) { seen.add(box); animateBox(box); }
      });
    });
    document.querySelectorAll(".output-box").forEach(function (box) {
      observer.observe(box, { childList: true });
    });
  }

  // ----------------------------------------------------------
  // Three.js: Shader-Blob + Partikel + Wireframe-Ringe
  // ----------------------------------------------------------
  const NOISE_GLSL = `
    vec3 mod289(vec3 x){ return x - floor(x * (1.0/289.0)) * 289.0; }
    vec4 mod289(vec4 x){ return x - floor(x * (1.0/289.0)) * 289.0; }
    vec4 permute(vec4 x){ return mod289(((x*34.0)+1.0)*x); }
    vec4 taylorInvSqrt(vec4 r){ return 1.79284291400159 - 0.85373472095314 * r; }
    float snoise(vec3 v){
      const vec2 C = vec2(1.0/6.0, 1.0/3.0);
      const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
      vec3 i  = floor(v + dot(v, C.yyy));
      vec3 x0 = v - i + dot(i, C.xxx);
      vec3 g = step(x0.yzx, x0.xyz);
      vec3 l = 1.0 - g;
      vec3 i1 = min(g.xyz, l.zxy);
      vec3 i2 = max(g.xyz, l.zxy);
      vec3 x1 = x0 - i1 + C.xxx;
      vec3 x2 = x0 - i2 + C.yyy;
      vec3 x3 = x0 - D.yyy;
      i = mod289(i);
      vec4 p = permute(permute(permute(
                i.z + vec4(0.0, i1.z, i2.z, 1.0))
              + i.y + vec4(0.0, i1.y, i2.y, 1.0))
              + i.x + vec4(0.0, i1.x, i2.x, 1.0));
      float n_ = 0.142857142857;
      vec3 ns = n_ * D.wyz - D.xzx;
      vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
      vec4 x_ = floor(j * ns.z);
      vec4 y_ = floor(j - 7.0 * x_);
      vec4 x = x_ * ns.x + ns.yyyy;
      vec4 y = y_ * ns.x + ns.yyyy;
      vec4 h = 1.0 - abs(x) - abs(y);
      vec4 b0 = vec4(x.xy, y.xy);
      vec4 b1 = vec4(x.zw, y.zw);
      vec4 s0 = floor(b0)*2.0 + 1.0;
      vec4 s1 = floor(b1)*2.0 + 1.0;
      vec4 sh = -step(h, vec4(0.0));
      vec4 a0 = b0.xzyw + s0.xzyw*sh.xxyy;
      vec4 a1 = b1.xzyw + s1.xzyw*sh.zzww;
      vec3 p0 = vec3(a0.xy, h.x);
      vec3 p1 = vec3(a0.zw, h.y);
      vec3 p2 = vec3(a1.xy, h.z);
      vec3 p3 = vec3(a1.zw, h.w);
      vec4 norm = taylorInvSqrt(vec4(dot(p0,p0), dot(p1,p1), dot(p2,p2), dot(p3,p3)));
      p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
      vec4 m = max(0.6 - vec4(dot(x0,x0), dot(x1,x1), dot(x2,x2), dot(x3,x3)), 0.0);
      m = m * m;
      return 42.0 * dot(m*m, vec4(dot(p0,x0), dot(p1,x1), dot(p2,x2), dot(p3,x3)));
    }
  `;

  const BLOB_VERT = `
    uniform float uTime;
    uniform float uAmp;
    varying vec3 vN;
    varying vec3 vV;
    varying float vD;
    ${NOISE_GLSL}
    float disp(vec3 p){
      return snoise(p * 0.9 + vec3(0.0, uTime * 0.30, uTime * 0.15)) * 0.55
           + snoise(p * 2.2 - vec3(uTime * 0.25)) * 0.18;
    }
    vec3 displace(vec3 p){ return p * (1.0 + disp(p) * uAmp); }
    void main(){
      vec3 p  = position;
      vec3 n0 = normalize(p);
      vec3 t  = normalize(cross(n0, abs(n0.y) < 0.99 ? vec3(0.0,1.0,0.0) : vec3(1.0,0.0,0.0)));
      vec3 b  = normalize(cross(n0, t));
      float e = 0.02;
      vec3 d0 = displace(p);
      vec3 d1 = displace(p + t * e);
      vec3 d2 = displace(p + b * e);
      vec3 nn = normalize(cross(d1 - d0, d2 - d0));
      vD = disp(p);
      vec4 mv = modelViewMatrix * vec4(d0, 1.0);
      vN = normalize(normalMatrix * nn);
      vV = normalize(-mv.xyz);
      gl_Position = projectionMatrix * mv;
    }
  `;

  const BLOB_FRAG = `
    uniform float uOpacity;
    varying vec3 vN;
    varying vec3 vV;
    varying float vD;
    void main(){
      vec3 N = normalize(vN);
      vec3 V = normalize(vV);
      float f = pow(1.0 - max(dot(N, V), 0.0), 2.2);
      vec3 teal = vec3(0.243, 0.878, 0.812);
      vec3 vio  = vec3(0.486, 0.549, 1.0);
      vec3 pink = vec3(1.0, 0.42, 0.74);
      vec3 c = mix(teal, vio, smoothstep(-0.35, 0.45, vD));
      c = mix(c, pink, smoothstep(0.35, 0.9, vD) * 0.85);
      vec3 col = c * (0.18 + f * 1.4) + vec3(f * 0.25);
      float a = clamp(0.16 + f * 0.85, 0.0, 1.0) * uOpacity;
      gl_FragColor = vec4(col, a);
    }
  `;

  async function initThree() {
    const mount = document.getElementById("bg3d");
    if (!mount) return;

    let THREE;
    try {
      THREE = await import("https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js");
    } catch (err) {
      return; // Seite funktioniert auch ohne 3D
    }

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: "high-performance" });
    } catch (err) {
      return; // kein WebGL
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x000000, 0);
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 100);
    camera.position.set(0, 0, 9);
    scene.add(camera);

    const cTeal   = new THREE.Color("rgb(" + TEAL.join(",") + ")");
    const cViolet = new THREE.Color("rgb(" + VIOLET.join(",") + ")");
    const cPink   = new THREE.Color("rgb(" + PINK.join(",") + ")");

    // weicher runder Punkt als Textur
    const sc = document.createElement("canvas");
    sc.width = sc.height = 64;
    const sg = sc.getContext("2d");
    const grad = sg.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, "rgba(255,255,255,1)");
    grad.addColorStop(0.4, "rgba(255,255,255,0.35)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    sg.fillStyle = grad;
    sg.fillRect(0, 0, 64, 64);
    const sprite = new THREE.CanvasTexture(sc);

    // --- Partikelfeld (türkis / violett / pink) ---
    const COUNT = isSmall() ? 1000 : 2600;
    const pos = new Float32Array(COUNT * 3);
    const col = new Float32Array(COUNT * 3);
    const tmp = new THREE.Color();
    for (let i = 0; i < COUNT; i++) {
      pos[i * 3]     = (Math.random() - 0.5) * 48;
      pos[i * 3 + 1] = 8 - Math.random() * 32;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 32 - 4;
      const r = Math.random();
      tmp.copy(cTeal).lerp(r < 0.75 ? cViolet : cPink, Math.random());
      col[i * 3] = tmp.r; col[i * 3 + 1] = tmp.g; col[i * 3 + 2] = tmp.b;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    pGeo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    const pMat = new THREE.PointsMaterial({
      size: 0.12, map: sprite, vertexColors: true, transparent: true,
      opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true,
    });
    const points = new THREE.Points(pGeo, pMat);
    scene.add(points);

    // --- Hero-Gruppe, an die Kamera gebunden (bleibt beim Scrollen im Bild) ---
    const hero = new THREE.Group();
    camera.add(hero);
    hero.position.z = -9;

    // Shader-Blob
    const blobMat = new THREE.ShaderMaterial({
      vertexShader: BLOB_VERT,
      fragmentShader: BLOB_FRAG,
      uniforms: { uTime: { value: 0 }, uAmp: { value: 0.5 }, uOpacity: { value: 0.75 } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const blob = new THREE.Mesh(new THREE.IcosahedronGeometry(1.7, isSmall() ? 20 : 40), blobMat);
    hero.add(blob);

    // Wireframe-Hülle
    const shell = new THREE.Mesh(
      new THREE.IcosahedronGeometry(2.55, 2),
      new THREE.MeshBasicMaterial({ color: cTeal, wireframe: true, transparent: true, opacity: 0.1 })
    );
    hero.add(shell);

    // Ringe in verschiedenen Neigungen
    const rings = [];
    [[3.0, cTeal, 0.4], [3.5, cViolet, 0.3], [4.0, cPink, 0.2]].forEach(function (cfg, i) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(cfg[0], 0.01, 8, 200),
        new THREE.MeshBasicMaterial({ color: cfg[1], transparent: true, opacity: cfg[2] })
      );
      ring.rotation.set(Math.PI / (2.2 + i * 0.5), i * 0.7, 0);
      hero.add(ring);
      rings.push(ring);
    });

    // kleine Satelliten, die auf den Ringen kreisen
    const sats = [];
    for (let i = 0; i < 3; i++) {
      const sat = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.11, 0),
        new THREE.MeshBasicMaterial({ color: i === 0 ? cTeal : i === 1 ? cViolet : cPink })
      );
      hero.add(sat);
      sats.push(sat);
    }

    // --- Grösse, Maus, Scroll ---
    function resize() {
      const W = window.innerWidth, H = window.innerHeight;
      renderer.setSize(W, H, false);
      camera.aspect = W / H;
      camera.updateProjectionMatrix();
    }
    resize();
    window.addEventListener("resize", resize);

    const mouse = { x: 0, y: 0, tx: 0, ty: 0, speed: 0 };
    window.addEventListener("pointermove", function (e) {
      const nx = (e.clientX / window.innerWidth) * 2 - 1;
      const ny = (e.clientY / window.innerHeight) * 2 - 1;
      mouse.speed = Math.min(1, mouse.speed + Math.hypot(nx - mouse.tx, ny - mouse.ty) * 2.2);
      mouse.tx = nx; mouse.ty = ny;
    }, { passive: true });

    const scroll = { p: 0, target: 0, vel: 0 };
    function readScroll() {
      const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      scroll.target = clamp(window.scrollY / max, 0, 1);
    }
    window.addEventListener("scroll", readScroll, { passive: true });
    readScroll();

    let baseFov = 55;

    function frame(time, deltaMs) {
      const dt = Math.min((deltaMs || 16) / 1000, 0.05);
      const t = time || 0;

      mouse.x += (mouse.tx - mouse.x) * 0.05;
      mouse.y += (mouse.ty - mouse.y) * 0.05;
      mouse.speed *= 0.94;
      const prevP = scroll.p;
      scroll.p += (scroll.target - scroll.p) * 0.06;
      scroll.vel += ((scroll.p - prevP) * 60 - scroll.vel) * 0.15;

      const wide = camera.aspect > 1.1;

      // Blob wandert beim Scrollen von rechts nach links
      hero.position.x = wide ? 3.4 - scroll.p * 6.8 : 0;
      hero.position.y = 0.4 - scroll.p * 0.8;
      const s = 1 + Math.sin(scroll.p * Math.PI) * 0.4;
      hero.scale.setScalar(s * (wide ? 1 : 0.72));

      // Shader: Zeit, Verformung (Maus-Tempo + Scroll-Tempo machen ihn "wilder")
      blobMat.uniforms.uTime.value = t;
      blobMat.uniforms.uAmp.value = clamp(0.42 + Math.sin(t * 0.6) * 0.08 + mouse.speed * 0.9 + Math.abs(scroll.vel) * 1.2, 0.3, 1.25);
      blobMat.uniforms.uOpacity.value = wide ? 0.78 : 0.5;

      blob.rotation.y += dt * 0.15;
      blob.rotation.x = mouse.y * 0.3;
      shell.rotation.x -= dt * 0.05;
      shell.rotation.y += dt * 0.08;
      rings.forEach(function (r, i) { r.rotation.z += dt * (0.12 + i * 0.07) * (i % 2 ? -1 : 1); });
      sats.forEach(function (sat, i) {
        const a = t * (0.5 + i * 0.22) + i * 2.1;
        const R = 3.0 + i * 0.5;
        const ring = rings[i];
        const v = new THREE.Vector3(Math.cos(a) * R, Math.sin(a) * R, 0).applyEuler(ring.rotation);
        sat.position.copy(v);
        sat.rotation.x += dt * 2; sat.rotation.y += dt * 1.5;
      });

      points.rotation.y = t * 0.014 + mouse.x * 0.3;
      points.rotation.x = mouse.y * 0.1;
      camera.position.y = -scroll.p * 16;
      camera.position.x = mouse.x * 0.7;
      camera.lookAt(camera.position.x * 0.3, camera.position.y, 0);

      // Warp: beim schnellen Scrollen weitet sich das Sichtfeld
      const fov = baseFov + clamp(Math.abs(scroll.vel) * 40, 0, 16);
      if (Math.abs(fov - camera.fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }

      renderer.render(scene, camera);
    }

    if (reduceMotion) {
      frame(1.5, 16); // einmal statisch zeichnen
      window.addEventListener("resize", function () { frame(1.5, 16); });
      return;
    }

    if (hasGsap) {
      gsap.ticker.add(function (time, deltaTime) { frame(time, deltaTime); });
      gsap.from(renderer.domElement, { opacity: 0, duration: 2.4, delay: 1.2, ease: "power2.out" });
    } else {
      let last = performance.now();
      (function loop(now) {
        frame(now / 1000, now - last);
        last = now;
        requestAnimationFrame(loop);
      })(last);
    }
  }

  // ----------------------------------------------------------
  // p5.js: Flow-Field + Sternbild-Linien + Klick-Wellen (Instanzmodus)
  // ----------------------------------------------------------
  function initP5() {
    const mount = document.getElementById("hero-p5");
    if (!mount || typeof window.p5 === "undefined" || reduceMotion) return;

    new p5(function (p) {
      const TRAIL = 18;
      const LINK = 85;                 // Abstand, bis zu dem Linien gezogen werden
      let parts = [], ripples = [];
      let w = 0, h = 0, t = 0;

      function measure() {
        w = Math.max(1, mount.clientWidth);
        h = Math.max(1, mount.clientHeight);
      }

      function Particle() { this.reset(); }
      Particle.prototype.reset = function () {
        this.x = p.random(w);
        this.y = p.random(h);
        this.trail = [];
        this.life = p.random(160, 380);
        this.speed = p.random(0.7, 1.7);
        const r = p.random();
        this.c = r < 0.55 ? TEAL : r < 0.88 ? VIOLET : PINK;
      };
      Particle.prototype.update = function () {
        const n = p.noise(this.x * 0.0021, this.y * 0.0021, t);
        let a = n * p.TWO_PI * 2.2;

        // Maus: Partikel werden in einen Wirbel gelenkt
        const dx = this.x - p.mouseX;
        const dy = this.y - p.mouseY;
        const d2 = dx * dx + dy * dy;
        if (d2 < 180 * 180) {
          const f = 1 - Math.sqrt(d2) / 180;
          a += Math.atan2(dy, dx) * f * 0.9 + f * 1.4;
        }

        // Klick-Wellen stossen Partikel nach aussen
        for (let i = 0; i < ripples.length; i++) {
          const r = ripples[i];
          const rx = this.x - r.x, ry = this.y - r.y;
          const dist = Math.sqrt(rx * rx + ry * ry);
          if (Math.abs(dist - r.r) < 36) {
            this.x += (rx / (dist || 1)) * 2.4;
            this.y += (ry / (dist || 1)) * 2.4;
          }
        }

        this.x += Math.cos(a) * this.speed;
        this.y += Math.sin(a) * this.speed;
        this.trail.push(this.x, this.y);
        if (this.trail.length > TRAIL * 2) this.trail.splice(0, 2);
        this.life--;

        if (this.life <= 0 || this.x < -20 || this.x > w + 20 || this.y < -20 || this.y > h + 20) this.reset();
      };
      Particle.prototype.draw = function () {
        const tr = this.trail;
        const segs = tr.length / 2 - 1;
        for (let i = 0; i < segs; i++) {
          const k = (i + 1) / segs;
          p.stroke(this.c[0], this.c[1], this.c[2], 160 * k * k);
          p.line(tr[i * 2], tr[i * 2 + 1], tr[i * 2 + 2], tr[i * 2 + 3]);
        }
      };

      function populate() {
        const count = isSmall() ? 55 : Math.min(150, Math.round(w / 9));
        parts = [];
        for (let i = 0; i < count; i++) parts.push(new Particle());
      }

      p.setup = function () {
        measure();
        const cnv = p.createCanvas(w, h);
        cnv.parent(mount);
        p.pixelDensity(1);
        p.noFill();
        p.strokeWeight(1.3);
        p.noiseDetail(3, 0.5);
        populate();

        if ("IntersectionObserver" in window) {
          new IntersectionObserver(function (entries) {
            entries.forEach(function (en) { en.isIntersecting ? p.loop() : p.noLoop(); });
          }).observe(mount);
        }
      };

      p.draw = function () {
        p.clear();
        p.blendMode(p.ADD);
        t += 0.0035;

        for (let i = 0; i < parts.length; i++) { parts[i].update(); parts[i].draw(); }

        // Sternbild: nahe Partikel werden durch feine Linien verbunden
        p.strokeWeight(0.8);
        for (let i = 0; i < parts.length; i++) {
          for (let j = i + 1; j < parts.length; j++) {
            const dx = parts[i].x - parts[j].x;
            const dy = parts[i].y - parts[j].y;
            const d = dx * dx + dy * dy;
            if (d < LINK * LINK) {
              const a = (1 - Math.sqrt(d) / LINK) * 70;
              p.stroke(TEAL[0], TEAL[1], TEAL[2], a);
              p.line(parts[i].x, parts[i].y, parts[j].x, parts[j].y);
            }
          }
        }
        p.strokeWeight(1.3);

        // Klick-Wellen
        for (let i = ripples.length - 1; i >= 0; i--) {
          const r = ripples[i];
          r.r += 5.5;
          const a = 200 * (1 - r.r / r.max);
          if (a <= 0) { ripples.splice(i, 1); continue; }
          p.stroke(PINK[0], PINK[1], PINK[2], a);
          p.circle(r.x, r.y, r.r * 2);
          p.stroke(TEAL[0], TEAL[1], TEAL[2], a * 0.6);
          p.circle(r.x, r.y, r.r * 1.6);
        }
      };

      // Klick im Header-Bereich löst eine Welle aus
      p.mousePressed = function () {
        if (p.mouseX >= 0 && p.mouseX <= w && p.mouseY >= 0 && p.mouseY <= h) {
          ripples.push({ x: p.mouseX, y: p.mouseY, r: 0, max: 360 });
        }
      };

      p.windowResized = function () {
        measure();
        p.resizeCanvas(w, h);
        populate();
      };
    }, mount);
  }

  // ----------------------------------------------------------
  // Start (jede Ebene einzeln abgesichert: ein Fehler darf nie die App stören)
  // ----------------------------------------------------------
  function safe(fn) { try { fn(); } catch (e) { console.warn("[visuals]", e); } }

  safe(initIntro);
  safe(initNavAndProgress);
  if (hasGsap) {
    safe(initCards);
    safe(initCursor);
    safe(initResultAnimations);
  }
  safe(initP5);
  safe(function () { initThree(); });

  // Sicherheitsnetz: Intro-Vorhang nie dauerhaft stehen lassen
  setTimeout(function () {
    const pre = document.querySelector(".preloader");
    if (pre) pre.remove();
    document.documentElement.classList.add("loaded");
  }, 6000);
})();
