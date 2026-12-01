/* Grupo Norvale · portada: aparición al bajar, el trayecto que se dibuja y la barra con borde al scrollear. */
(function () {
  "use strict";
  function safe(fn, name) { try { fn(); } catch (err) { console.warn("[norvale] " + name, err); } }

  safe(function () {
    var y = document.querySelector("[data-year]");
    if (y) y.textContent = new Date().getFullYear();
  }, "year");

  safe(function () {
    var top = document.querySelector("[data-top]");
    if (!top) return;
    function upd() { top.classList.toggle("is-scrolled", window.scrollY > 8); }
    upd();
    window.addEventListener("scroll", upd, { passive: true });
  }, "top");

  safe(function () {
    var items = document.querySelectorAll(".reveal, [data-steps], .foot-cta > .trayecto");
    if (!("IntersectionObserver" in window)) {
      items.forEach(function (el) { el.classList.add("is-in"); });
      return;
    }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (!e.isIntersecting) return;
        e.target.classList.add("is-in");
        io.unobserve(e.target);
      });
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.12 });
    items.forEach(function (el) { io.observe(el); });
  }, "reveal");
})();
