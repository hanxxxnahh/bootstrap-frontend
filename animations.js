// ==========================================================
// Animationen mit GSAP. Die Daten-Logik bleibt in app.js.
// ==========================================================
(function () {
  if (!window.gsap || !window.ScrollTrigger) {
    console.error("GSAP fehlt: Bitte den Pfad js/gsap-public/minified/ prüfen.");
    return;
  }
  gsap.registerPlugin(ScrollTrigger);

  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  const stack = document.querySelector(".stack");
  const scenes = gsap.utils.toArray(".scene");

  // Reihenfolge merken: damit bleibt von jeder Karte ein Rand sichtbar
  scenes.forEach(function (scene, i) { scene.style.setProperty("--i", i); });

  // Kartentitel in einzelne Wörter zerlegen
  document.querySelectorAll("[data-words]").forEach(function (el) {
    const text = el.textContent.trim();
    el.setAttribute("aria-label", text);
    el.innerHTML = text.split(" ")
      .map(function (w) { return `<span class="word" aria-hidden="true"><span>${w}</span></span>`; })
      .join(" ");
  });

  // Lichtschein auf den Karten folgt dem Zeiger
  $(".panel").on("pointermove", function (e) {
    const r = this.getBoundingClientRect();
    this.style.setProperty("--mx", `${e.clientX - r.left}px`);
    this.style.setProperty("--my", `${e.clientY - r.top}px`);
  });

  const mm = gsap.matchMedia();

  // ----------------------------------------------------------
  // Sanfte Bewegungen (nur ohne "Bewegung reduzieren")
  // ----------------------------------------------------------
  mm.add("(prefers-reduced-motion: no-preference)", function () {
    // Auftritt: Rahmen öffnet sich, Linien zeichnen sich, Text steigt auf
    const lines = gsap.utils.toArray(".contours path");
    lines.forEach(function (path) {
      const length = path.getTotalLength();
      gsap.set(path, { strokeDasharray: length, strokeDashoffset: length });
    });
    gsap.timeline({ defaults: { ease: "power3.out" } })
      .from(".hero-frame", { scale: 0.95, opacity: 0, duration: 1.2 })
      .to(lines, { strokeDashoffset: 0, duration: 2.2, stagger: 0.07, ease: "power2.inOut" }, 0.2)
      .from(".hero-panel", { y: 50, opacity: 0, duration: 1 }, 0.4)
      .from(".rise", { yPercent: 110, duration: 1.1, stagger: 0.15 }, 0.6);

    // Höhenlinien bewegen sich langsam und leicht beim Scrollen
    gsap.to(".contour-group", { rotation: 4, scale: 1.05, svgOrigin: "900 360", duration: 9, yoyo: true, repeat: -1, ease: "sine.inOut" });
    gsap.to(".contours", {
      yPercent: 18, ease: "none",
      scrollTrigger: { trigger: ".hero", start: "top top", end: "bottom top", scrub: true },
    });

    // Laufband
    gsap.to(".band-track", { xPercent: -50, duration: 40, ease: "none", repeat: -1 });

    // Jede Karte: Titel steigt wortweise auf, Ausgabebereich folgt
    scenes.forEach(function (scene) {
      gsap.timeline({ scrollTrigger: { trigger: scene, start: "top 75%", once: true }, defaults: { ease: "power3.out" } })
        .from(scene.querySelectorAll(".word > span"), { yPercent: 110, duration: 0.9, stagger: 0.07 })
        .from(scene.querySelectorAll(".panel-text p, .panel-text .btn"), { y: 24, opacity: 0, duration: 0.7, stagger: 0.1 }, 0.2)
        .from(scene.querySelector(".panel-media"), { y: 60, opacity: 0, duration: 1 }, 0.15);
    });
  });

  // Grosse Bildschirme: Karten schieben sich übereinander
  mm.add("(min-width: 992px) and (min-height: 620px)", function () {
    document.body.classList.add("is-stacked");
    return function () { document.body.classList.remove("is-stacked"); };
  });

  mm.add("(min-width: 992px) and (min-height: 620px) and (prefers-reduced-motion: no-preference)", function () {
    scenes.slice(0, -1).forEach(function (scene, i) {
      const next = scenes[i + 1];
      // Die verdeckte Karte weicht leicht zurück und wird dunkler
      gsap.timeline({
        scrollTrigger: {
          trigger: stack,
          // Start: nächste Karte erscheint unten, Ende: sie ist angekommen
          start: function () { return naturalTop(next) - window.innerHeight; },
          end: function () { return naturalTop(next) - stickyTop(next); },
          scrub: true,
          invalidateOnRefresh: true,
        },
        defaults: { ease: "none" },
      })
        .to(scene.querySelector(".panel"), { scale: 0.94 }, 0)
        .to(scene.querySelector(".shade"), { opacity: 0.55 }, 0);
    });
  });

  // ----------------------------------------------------------
  // Navigation: zur Karte scrollen und aktive Karte markieren
  // ----------------------------------------------------------
  function stickyTop(scene) {
    return parseFloat(getComputedStyle(scene).top) || 0;
  }

  // Position ohne "sticky": Höhen aller vorherigen Karten addieren
  function naturalTop(target) {
    let top = stack.getBoundingClientRect().top + window.scrollY;
    for (const scene of scenes) {
      if (scene === target) break;
      top += scene.offsetHeight + parseFloat(getComputedStyle(scene).marginBottom);
    }
    return top;
  }

  function goTo(target, smooth) {
    let top = 0;
    if (target.classList.contains("scene")) {
      const offset = document.body.classList.contains("is-stacked") ? stickyTop(target) : 80;
      top = naturalTop(target) - offset;
    }
    window.scrollTo({ top: top, behavior: smooth && !reduced.matches ? "smooth" : "auto" });
  }

  $('a[href^="#"]').on("click", function (e) {
    const target = document.querySelector(this.getAttribute("href"));
    if (!target) return;
    e.preventDefault();
    const menu = bootstrap.Collapse.getInstance(document.getElementById("navMenu"));
    if (menu) menu.hide();
    goTo(target, true);
  });

  // Tastatur: Karte mit dem fokussierten Element nach vorne holen
  $(".scene").on("focusin", function (e) {
    if (document.body.classList.contains("is-stacked") && e.target.matches(":focus-visible")) goTo(this, false);
  });

  function markActive() {
    let id = "";
    scenes.forEach(function (scene) {
      if (scene.getBoundingClientRect().top <= window.innerHeight / 2) id = scene.id;
    });
    $(".nav-link").each(function () {
      const active = this.getAttribute("href") === "#" + id;
      $(this).toggleClass("active", active).attr("aria-current", active ? "true" : null);
    });
  }
  window.addEventListener("scroll", markActive, { passive: true });
  markActive();

  // ----------------------------------------------------------
  // Neue Daten sanft einblenden
  // ----------------------------------------------------------
  $(document).on("daten:neu", function (e, type, $box) {
    if (reduced.matches) return;
    const box = $box[0];

    if (type === "cat") {
      const img = box.querySelector("img");
      gsap.set(img, { opacity: 0 });
      const show = function () {
        gsap.fromTo(img,
          { opacity: 0, scale: 1.08, clipPath: "inset(18% 18% 18% 18% round 1rem)" },
          { opacity: 1, scale: 1, clipPath: "inset(0% 0% 0% 0% round 1rem)", duration: 1.2, ease: "power3.out", clearProps: "all" });
      };
      if (img.complete && img.naturalWidth) show();
      else {
        img.addEventListener("load", show, { once: true });
        img.addEventListener("error", function () { gsap.set(img, { clearProps: "all" }); }, { once: true });
      }
    }

    // Zahlen zählen hoch
    box.querySelectorAll("[data-count]").forEach(function (el) {
      const end = Number(el.dataset.count);
      const finalText = el.textContent;
      const decimals = (el.dataset.count.split(".")[1] || "").length;
      const state = { value: 0 };
      gsap.to(state, {
        value: end,
        duration: 1.4,
        ease: "power3.out",
        onUpdate: function () {
          el.textContent = el.dataset.format
            ? formatMoney(state.value, el.dataset.format)
            : state.value.toFixed(decimals);
        },
        onComplete: function () { el.textContent = finalText; },
      });
    });

    if (type === "bitcoin" || type === "weather") {
      gsap.from(box.querySelectorAll(".big-number, .mid-number"),
        { y: 30, opacity: 0, duration: 0.8, stagger: 0.12, ease: "power3.out" });
    }
    if (type === "charging") {
      gsap.from(box.querySelectorAll("li"),
        { y: 24, opacity: 0, duration: 0.6, stagger: 0.08, ease: "power3.out" });
    }
    if (type === "map") {
      gsap.fromTo(box,
        { opacity: 0, clipPath: "inset(12% 12% 12% 12% round 1.5rem)" },
        { opacity: 1, clipPath: "inset(0% 0% 0% 0% round 1.5rem)", duration: 1, ease: "power3.inOut", clearProps: "all" });
    }
  });

  // Nach dem Laden der Schriften neu vermessen
  document.fonts.ready.then(function () { ScrollTrigger.refresh(); });
})();
