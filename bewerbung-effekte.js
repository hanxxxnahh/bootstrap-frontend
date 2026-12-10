// ==========================================================
// Bewerbungsseite: ruhige visuelle Ebene (nur Optik)
// Bewusst viel dezenter als auf der Startseite:
//   - Three.js: feine, langsam treibende Partikel (kein Blob, kein Warp)
//   - GSAP:     sanfter Auftritt, Scroll-Fortschritt, Navigation
//   - kein eigener Cursor, kein Intro-Vorhang, kein Partikel-Burst
// Die Formular-Logik steht unverändert in bewerbung.js.
// ==========================================================
(function () {
  "use strict";

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const hasGsap = typeof window.gsap !== "undefined";
  const hasST   = hasGsap && typeof window.ScrollTrigger !== "undefined";
  const clamp   = (v, a, b) => Math.min(b, Math.max(a, v));

  if (hasST) gsap.registerPlugin(ScrollTrigger);

  // ----------------------------------------------------------
  // Navigation: wird beim Scrollen etwas deckender
  // ----------------------------------------------------------
  function initNav() {
    const nav = document.querySelector(".app-navbar");
    function onScroll() {
      if (nav) nav.classList.toggle("is-scrolled", window.scrollY > 24);
    }
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
  }

  // ----------------------------------------------------------
  // GSAP: sanfter Auftritt der Navigation und der linken Karte,
  // dünner Fortschrittsbalken oben
  // ----------------------------------------------------------
  function initMotion() {
    if (!hasGsap || reduceMotion) return;

    gsap.from(".app-navbar", { y: -24, opacity: 0, duration: 0.8, ease: "power3.out" });
    gsap.from(".apply-aside > *", {
      y: 16, opacity: 0, duration: 0.8, ease: "power3.out", stagger: 0.07, delay: 0.1, clearProps: "all",
    });

    const bar = document.querySelector(".scroll-progress");
    if (bar && hasST) {
      gsap.to(bar, {
        scaleX: 1, ease: "none",
        scrollTrigger: { trigger: document.documentElement, start: "top top", end: "bottom bottom", scrub: 0.3 },
      });
    }
  }

  // ----------------------------------------------------------
  // Three.js: feine Partikel im Hintergrund
  // ----------------------------------------------------------
  async function initThree() {
    const mount = document.getElementById("bg3d");
    if (!mount) return;

    let THREE;
    try {
      THREE = await import("https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js");
    } catch (err) {
      return; // ohne 3D funktioniert die Seite genauso
    }

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: false, powerPreference: "low-power" });
    } catch (err) {
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setClearColor(0x000000, 0);
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 100);
    camera.position.set(0, 0, 9);

    // weicher Punkt als Textur
    const sc = document.createElement("canvas");
    sc.width = sc.height = 64;
    const sg = sc.getContext("2d");
    const grad = sg.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, "rgba(255,255,255,1)");
    grad.addColorStop(0.4, "rgba(255,255,255,0.3)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    sg.fillStyle = grad;
    sg.fillRect(0, 0, 64, 64);
    const sprite = new THREE.CanvasTexture(sc);

    const small = window.innerWidth < 768;
    const COUNT = small ? 500 : 1100;
    const pos = new Float32Array(COUNT * 3);
    const col = new Float32Array(COUNT * 3);
    const cTeal = new THREE.Color("rgb(62,224,207)");
    const cViolet = new THREE.Color("rgb(124,140,255)");
    const tmp = new THREE.Color();
    for (let i = 0; i < COUNT; i++) {
      pos[i * 3]     = (Math.random() - 0.5) * 44;
      pos[i * 3 + 1] = 8 - Math.random() * 26;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 30 - 4;
      tmp.copy(cTeal).lerp(cViolet, Math.random());
      col[i * 3] = tmp.r; col[i * 3 + 1] = tmp.g; col[i * 3 + 2] = tmp.b;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    const mat = new THREE.PointsMaterial({
      size: 0.09, map: sprite, vertexColors: true, transparent: true,
      opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true,
    });
    const points = new THREE.Points(geo, mat);
    scene.add(points);

    function resize() {
      renderer.setSize(window.innerWidth, window.innerHeight, false);
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
    }
    resize();
    window.addEventListener("resize", resize);

    // Maus und Scroll wirken nur ganz leicht
    const mouse = { x: 0, y: 0, tx: 0, ty: 0 };
    window.addEventListener("pointermove", function (e) {
      mouse.tx = (e.clientX / window.innerWidth) * 2 - 1;
      mouse.ty = (e.clientY / window.innerHeight) * 2 - 1;
    }, { passive: true });

    const scroll = { p: 0, target: 0 };
    function readScroll() {
      const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      scroll.target = clamp(window.scrollY / max, 0, 1);
    }
    window.addEventListener("scroll", readScroll, { passive: true });
    readScroll();

    function frame(time) {
      mouse.x += (mouse.tx - mouse.x) * 0.03;
      mouse.y += (mouse.ty - mouse.y) * 0.03;
      scroll.p += (scroll.target - scroll.p) * 0.05;

      points.rotation.y = time * 0.008 + mouse.x * 0.1;
      points.rotation.x = mouse.y * 0.04;
      camera.position.y = -scroll.p * 9;
      camera.position.x = mouse.x * 0.3;
      camera.lookAt(0, camera.position.y, 0);
      renderer.render(scene, camera);
    }

    if (reduceMotion) {
      frame(2);
      window.addEventListener("resize", function () { frame(2); });
      return;
    }

    if (hasGsap) {
      gsap.ticker.add(function (time) { frame(time); });
      gsap.from(renderer.domElement, { opacity: 0, duration: 2, ease: "power2.out" });
    } else {
      (function loop(now) { frame(now / 1000); requestAnimationFrame(loop); })(performance.now());
    }
  }

  function safe(fn) { try { fn(); } catch (e) { console.warn("[effekte]", e); } }

  safe(initNav);
  safe(initMotion);
  safe(function () { initThree(); });
})();
