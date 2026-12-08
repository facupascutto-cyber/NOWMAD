/* Animaciones de /ig: las mismas de travel.html (explorers-glass.js), adaptadas a esta página.
   - Títulos que suben palabra por palabra ([data-words])
   - Aparición al llegar (.reveal) y fotos que se abren (.wipe)
   - "Quiénes somos": el título se enciende palabra por palabra a medida que bajás ([data-scrub]),
     la línea del rótulo crece y las curvas de nivel se desplazan
   - Fotos que se desplazan apenas con el scroll ([data-parallax]) y barra de progreso arriba
   - Cursor brújula (solo con mouse)
   - Paso 02: el comentario se escribe solo
   Se carga después de ig.js, así ya están armadas la votación y las series. */
(function () {
  "use strict";
  var REDUCIR = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  var COARSE = window.matchMedia && matchMedia("(pointer: coarse)").matches;
  function safe(fn, name) { try { fn(); } catch (e) { console.warn("[ig] animación " + name, e); } }
  function all(sel) { return Array.prototype.slice.call(document.querySelectorAll(sel)); }
  function clamp(v) { return Math.max(0, Math.min(1, v)); }

  // Parte los títulos en palabras para que suban una detrás de otra
  function initWords() {
    all("[data-words]").forEach(function (title) {
      var n = 0;
      function walk(node) {
        Array.prototype.slice.call(node.childNodes).forEach(function (child) {
          if (child.nodeType === 1) { if (child.tagName !== "BR" && !child.hasAttribute("data-nosplit")) walk(child); return; }
          if (child.nodeType !== 3) return;
          var frag = document.createDocumentFragment();
          child.textContent.split(/(\s+)/).forEach(function (part) {
            if (!part) return;
            if (/^\s+$/.test(part)) { frag.appendChild(document.createTextNode(" ")); return; }
            var w = document.createElement("span"), wi = document.createElement("span");
            w.className = "w"; wi.className = "wi";
            wi.style.setProperty("--i", n++);
            wi.textContent = part;
            w.appendChild(wi);
            frag.appendChild(w);
          });
          node.replaceChild(frag, child);
        });
      }
      walk(title);
      title.classList.add("is-split");
    });
  }

  // Aparición al llegar: de a tandas, 140 ms entre uno y otro
  function initReveal() {
    var items = all(".reveal, .wipe:not(.lugar-foto)");
    function show(el) { el.classList.add("is-visible"); el.dispatchEvent(new Event("visible")); }
    if (!("IntersectionObserver" in window)) { items.forEach(show); return; }
    var io = new IntersectionObserver(function (entries) {
      var batch = 0;
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        io.unobserve(entry.target);
        setTimeout(show, batch++ * 140, entry.target);
      });
    }, { threshold: 0.05 });
    items.forEach(function (el) { io.observe(el); });
    // travel muestra todo a los 6 s "por las dudas"; acá solo si la pestaña quedó en segundo plano,
    // así lo que está más abajo sigue animándose cuando llegás.
    setTimeout(function () { if (document.visibilityState === "hidden") items.forEach(show); }, 6000);
  }

  // Scroll: barra de progreso, título que se enciende, curvas de nivel y fotos que se desplazan
  function initScroll() {
    var bar = document.querySelector(".progress");
    var hero = document.querySelector(".hero"), content = document.querySelector("[data-hero-content]");
    var reel = document.querySelector("[data-reel]"), top = document.querySelector(".top");
    var scrub = document.querySelector("[data-scrub]");
    var scrubs = all("[data-scrub]");
    var about = document.querySelector(".about");
    var frames = all("[data-parallax]");
    var ticking = false;
    function update() {
      ticking = false;
      var vh = window.innerHeight;
      if (bar) {
        var max = document.documentElement.scrollHeight - vh;
        bar.style.setProperty("--scroll", max > 0 ? clamp(window.scrollY / max).toFixed(4) : "0");
      }
      // Inicio: el contenido se va y la hoja de papel se cierra como una ventana (como el video de travel)
      if (hero && !REDUCIR) {
        var s = clamp(window.scrollY / vh);
        if (content) { content.style.opacity = (1 - s * 1.5).toFixed(3); content.style.transform = "translate3d(0," + (s * -60).toFixed(1) + "px,0)"; }
        if (top) top.style.opacity = clamp(1 - s * 2.5).toFixed(3);
        if (reel) {
          var e = s * s * (3 - 2 * s);
          reel.style.clipPath = "inset(" + (e * 5).toFixed(2) + "% " + (e * 6).toFixed(2) + "% " + (e * 12).toFixed(2) + "% round " + (e * 36).toFixed(1) + "px)";
          reel.style.setProperty("--zoom", (1 + e * 0.14).toFixed(4));
        }
      }
      if (scrub) {
        // todos los [data-scrub] se encienden como una sola frase, en orden
        var words = []; scrubs.forEach(function (el) { if (el.classList.contains("is-split")) words = words.concat(Array.prototype.slice.call(el.querySelectorAll(".wi"))); });
        var r = scrub.getBoundingClientRect();
        var prog = clamp((vh * 0.9 - r.top) / (vh * 0.7));
        var t = prog * (words.length + 2);
        for (var k = 0; k < words.length; k++) words[k].style.setProperty("--o", (0.14 + 0.86 * clamp(t - k)).toFixed(3));
        if (about) {
          about.style.setProperty("--line", clamp(prog * 1.6).toFixed(3));
          if (r.top < vh * 1.5 && r.bottom > -vh * 0.5) about.style.setProperty("--topo", (r.top * -0.12).toFixed(1) + "px");
        }
      }
      if (REDUCIR) return;
      frames.forEach(function (el) {
        var q = el.getBoundingClientRect();
        if (q.bottom < 0 || q.top > vh) return;
        var p = (q.top + q.height / 2 - vh / 2) / vh;
        el.style.setProperty("--py", (p * -5).toFixed(2) + "%");
      });
    }
    function request() { if (!ticking) { ticking = true; requestAnimationFrame(update); } }
    update();
    window.addEventListener("scroll", request, { passive: true });
    window.addEventListener("resize", request);
  }

  // Cursor brújula: sigue al mouse con un poco de inercia y la aguja apunta hacia donde se mueve
  function initCompass() {
    if (COARSE || !matchMedia("(pointer: fine)").matches) return;
    var el = document.querySelector(".compass-cursor");
    if (!el) return;
    var x = -100, y = -100, cx = -100, cy = -100, angle = 0, raf = 0;
    function loop() {
      cx += (x - cx) * 0.22;
      cy += (y - cy) * 0.22;
      el.style.transform = "translate3d(" + cx.toFixed(1) + "px," + cy.toFixed(1) + "px,0)";
      if (Math.abs(x - cx) + Math.abs(y - cy) > 0.3) raf = requestAnimationFrame(loop); else raf = 0;
    }
    document.addEventListener("mousemove", function (e) {
      var dx = e.clientX - x, dy = e.clientY - y;
      if (dx * dx + dy * dy > 9) {
        var target = Math.atan2(dx, -dy) * 180 / Math.PI;
        angle += ((target - angle + 540) % 360) - 180;
        el.style.setProperty("--angle", angle.toFixed(1) + "deg");
      }
      x = e.clientX; y = e.clientY;
      el.classList.add("is-on");
      el.classList.toggle("is-link", !!(e.target.closest && e.target.closest("a, button, input")));
      if (!raf) raf = requestAnimationFrame(loop);
    }, { passive: true });
    document.addEventListener("mouseleave", function () { el.classList.remove("is-on"); });
  }

  // Paso 02: cuando aparecen los pasos, el comentario se escribe letra por letra
  function initTipeo() {
    var box = document.querySelector("[data-tipeo]"), track = document.querySelector(".steps-track");
    if (!box || !track) return;
    var txt = box.getAttribute("data-tipeo");
    if (REDUCIR) return;
    box.textContent = "";
    track.addEventListener("visible", function () {
      var i = 0;
      setTimeout(function paso() {
        box.textContent = txt.slice(0, ++i);
        if (i < txt.length) setTimeout(paso, 90 + Math.random() * 70);
        else track.classList.add("is-typed");
      }, 1700);
    }, { once: true });
  }

  // La barra del navegador del celular toma el color de la sección que está arriba
  function initThemeColor() {
    var meta = document.querySelector('meta[name="theme-color"]');
    if (!meta) return;
    var secs = all(".hero, .sec, .pie"), hero = document.querySelector(".hero"), actual = "";
    if (!secs.length) return;
    function colorDe(el) {
      if (el === hero) return window.scrollY < 40 ? "#EFE8DA" : "#0F1E33";
      return el.classList.contains("claro") ? "#FBFAF7" : "#0F1E33";
    }
    function upd() {
      var c = "#0F1E33";
      for (var i = 0; i < secs.length; i++) {
        var r = secs[i].getBoundingClientRect();
        if (r.top <= 1 && r.bottom > 1) { c = colorDe(secs[i]); break; }
      }
      if (c !== actual) { actual = c; meta.setAttribute("content", c); }
    }
    window.addEventListener("scroll", upd, { passive: true });
    upd();
  }

  function boot() {
    safe(initWords, "palabras");
    safe(initReveal, "aparición");
    safe(initScroll, "scroll");
    safe(initCompass, "brújula");
    safe(initTipeo, "tipeo");
    safe(initThemeColor, "color barra");
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
