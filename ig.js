/* Landing /ig: arma series, destinos y tips desde ig-datos.js, el test con imagen para historias,
   la lista de espera (sin conectar) y los eventos de medición. Sin librerías. */
(function () {
  "use strict";
  var D = window.NORVALE_IG;
  if (!D) return;
  var IG = "https://www.instagram.com/" + D.instagram + "/";
  var enInstagram = /Instagram|FBAN|FBAV/i.test(navigator.userAgent);
  var faltan = [];

  /* ---------- Medición ----------
     Por ahora NO se envía a ningún lado: queda en window.dataLayer (lo lee Google Tag Manager si algún día se suma).
     Si se instala GA4 (gtag) o Plausible, los mismos eventos salen solos, sin tocar nada más.
     Eventos: seguir_click, reel_click, destino_click, test_terminado, resultado_descargado, resultado_compartido, mail_enviado */
  function track(nombre, datos) {
    datos = datos || {};
    try {
      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push(Object.assign({ event: nombre }, datos));
      if (typeof window.gtag === "function") window.gtag("event", nombre, datos);
      if (typeof window.plausible === "function") window.plausible(nombre, { props: datos });
      if (/[?&]debug\b/.test(location.search)) console.info("[ig] evento", nombre, datos);
    } catch (e) {}
  }

  // UTM en los links que salen hacia Instagram (utm_content = desde qué parte de la página).
  function utm(url, lugar) {
    try {
      var u = new URL(url);
      u.searchParams.set("utm_source", "nowmadgroup");
      u.searchParams.set("utm_medium", "landing_bio");
      u.searchParams.set("utm_campaign", "crecer_instagram");
      u.searchParams.set("utm_content", lugar);
      return u.toString();
    } catch (e) { return url; }
  }
  // Un reel sin URL real (marcador) lleva al perfil, así nunca queda un link roto.
  function reel(url, quien) {
    if (/^https:\/\/(www\.)?instagram\.com\/\S+/.test(url || "")) return url;
    faltan.push(quien);
    return IG;
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function $(sel, root) { return (root || document).querySelector(sel); }

  // Links fijos "Seguinos" del HTML
  Array.prototype.forEach.call(document.querySelectorAll("[data-ig]"), function (a) {
    a.href = utm(IG, a.getAttribute("data-ig"));
  });
  document.addEventListener("click", function (ev) {
    var a = ev.target.closest && ev.target.closest("[data-track]");
    if (!a) return;
    track(a.getAttribute("data-track"), { lugar: a.getAttribute("data-ig") || a.getAttribute("data-lugar") || "" });
  });

  /* ---------- 1. Arriba: foto pegada del último reel y día de estreno ---------- */
  (function () {
    var a = $("[data-ultimo]");
    if (a) {
      a.href = utm(reel(D.ultimoReel, "Último reel (foto de arriba)"), "hero_ultimo_reel");
      var tapa = $("[data-ultimo-tapa]");
      var titulo = D.ultimoReelTitulo || "el último capítulo";
      tapa.innerHTML = D.ultimoReelPortada
        ? '<img src="' + esc(D.ultimoReelPortada) + '" alt="" decoding="async" width="720" height="900" />'
        : '<span class="ph-media ph-diseno"><span class="ph-rec">REC</span><b><small>' + esc(D.ultimoReelSerie || "Último reel") + "</small>" + esc(titulo.replace(/^ep\.\s*\d+\s*·\s*/i, "")) + "</b></span>";
      $("[data-ultimo-titulo]").textContent = titulo;
    }
    var dia = $("[data-dia]");
    if (dia && D.nuevoCapitulo) { dia.textContent = D.nuevoCapitulo; dia.hidden = false; }
  })();

  /* ---------- 6. Series: una tarjeta por serie + "Datos reales" con los tips ---------- */
  (function () {
    var box = $("[data-series]");
    if (!box) return;
    var flecha = '<svg aria-hidden="true"><use href="#i-sale" /></svg>';
    var html = "";
    Object.keys(D.series).forEach(function (id) {
      var s = D.series[id];
      var eps = D.episodios.filter(function (e) { return e.serie === id; }).sort(function (a, b) { return a.ep - b.ep; });
      if (!eps.length) return;
      html += '<article class="serie reveal">' +
        (s.foto ? '<span class="serie-foto wipe" data-parallax><img src="' + esc(s.foto) + '" alt="' + esc(s.alt || "") + '" loading="lazy" decoding="async" width="560" height="420" /></span>' : "") +
        '<p class="label">Serie · ' + eps.length + (eps.length === 1 ? " episodio" : " episodios") + "</p>" +
        "<h3>" + esc(s.titulo) + "</h3><p>" + esc(s.bajada) + '</p><div class="eps">';
      eps.forEach(function (e) {
        var url = reel(e.url, s.titulo + " · Ep. " + e.ep);
        html += '<a href="' + esc(utm(url, "serie_" + id + "_ep" + e.ep)) + '" target="_blank" rel="noopener" data-serie="' + esc(id) + '" data-ep="' + e.ep + '">' +
          "<span>Ep. " + e.ep + "</span>" + '<b>' + esc(e.titulo) + "</b>" + flecha +
          '<i class="sr">. Ver en Instagram</i></a>';
      });
      html += "</div></article>";
    });
    if (D.tips && D.tips.length) {
      html += '<article class="serie reveal"><span class="serie-foto wipe" data-parallax><img src="assets/photos/glaciar-1100.webp" alt="Frente del glaciar Perito Moreno" loading="lazy" decoding="async" width="560" height="420" /></span>' +
        '<p class="label">Lo que el folleto no te dice</p><h3>Datos reales</h3><div>';
      D.tips.slice(0, 3).forEach(function (t) {
        html += '<p class="dato"><b>' + esc(t.lugar) + "</b>" + esc(t.texto) + "</p>";
      });
      html += "</div></article>";
    }
    box.innerHTML = html;
    box.addEventListener("click", function (ev) {
      var a = ev.target.closest("[data-ep]");
      if (a) track("reel_click", { serie: a.getAttribute("data-serie"), ep: a.getAttribute("data-ep") });
    });
  })();

  /* ---------- 4. Votación: lista de destinos ---------- */
  (function () {
    var box = $("[data-destinos]");
    if (!box) return;
    var url = utm(reel(D.ultimoReel, "Último reel (votación de destinos)"), "votar_destino");
    box.innerHTML = D.destinos.slice(0, 4).map(function (d) {
      var libre = !d.foto;
      var pill = '<span class="pill">' + (d.comentario ? "Comentá " + esc(d.comentario) : "Escribilo") + "</span>";
      return '<li><a class="lugar reveal" href="' + esc(url) + '" target="_blank" rel="noopener" data-destino="' + esc(d.nombre) + '">' +
        (libre ? '<span class="lugar-foto lugar-libre" aria-hidden="true">?</span>' : '<span class="lugar-foto wipe"><img src="' + esc(d.foto) + '" alt="' + esc(d.alt || "") + '" loading="lazy" decoding="async" width="256" height="192" /></span>') +
        '<span class="lugar-txt"><span class="lugar-nom">' + esc(d.nombre) + '</span><span class="lugar-zona">' + esc(d.zona) + "</span>" + pill + "</span>" +
        '<span class="lugar-acc">' + pill + '<span class="ir"><svg aria-hidden="true"><use href="#i-sale" /></svg></span></span>' +
        '<span class="sr">. Abre el último reel en Instagram</span></a></li>';
    }).join("");
    box.addEventListener("click", function (ev) {
      var a = ev.target.closest(".lugar");
      if (a) track("destino_click", { destino: a.getAttribute("data-destino") });
    });
  })();

  if (faltan.length) console.warn("[ig] Faltan URLs de reels (por ahora llevan al perfil):\n- " + faltan.join("\n- "));

  /* ---------- c. Test "¿Qué turista argentino sos?" ----------
     5 resultados: org (la organizadora), san (el del sánguche), eze (llegó 4 h antes), viv (se quiere quedar), cel (celu en alto).
     Cada respuesta suma un punto a un personaje. Empate: gana el de la respuesta más reciente. */
  var RES = {
    org: { emoji: "🗂️", nombre: "La organizadora de las 3 de la mañana", desc: "Mientras todos duermen, vos comparás horarios en tres pestañas. Gracias a vos el grupo llega a todos lados. Aunque nadie haya leído el Excel." },
    san: { emoji: "🥪", nombre: "El del sánguche", desc: "Mientras todos buscan dónde comer, vos ya abriste el táper. Tenés un sánguche para cada etapa del viaje y siempre convidás. Por eso te queremos." },
    eze: { emoji: "⏰", nombre: "El que llegó 4 horas antes a Ezeiza", desc: "Para vos, «llegar con tiempo» es llegar antes de que abra el check-in. Nunca perdiste un vuelo. Y nunca lo vas a perder." },
    viv: { emoji: "🏡", nombre: "El que se quiere quedar a vivir", desc: "Al segundo día ya estás mirando alquileres. Cada lugar que conocés es «el lugar para vivir». Y cada vez lo decís en serio." },
    cel: { emoji: "📱", nombre: "El del celu en alto", desc: "Ves cada lugar dos veces: una en vivo y otra en la galería. Gracias a vos hay pruebas del viaje. Tenés 2.000 fotos y no salís en ninguna." }
  };
  var PREG = [
    { q: "Faltan dos semanas para el viaje. ¿Qué estás haciendo?", o: [
      ["org", "Armo un Excel con una pestaña por día. Y otra por si llueve."],
      ["san", "Pienso qué sánguches llevo para el micro."],
      ["eze", "Calculo a qué hora salir para el aeropuerto. Ya voy por la tercera versión."],
      ["viv", "Miro cuánto sale alquilar allá. Por curiosidad, nada más."]] },
    { q: "Llegás al aeropuerto. ¿Cómo viene la cosa?", o: [
      ["san", "Ya me comí la mitad de lo que traje en la mochila."],
      ["eze", "Abrieron el check-in y ya estaba primero en la fila."],
      ["viv", "Miro el cartel de salidas y pienso: «¿y si me voy a otro lado?»"],
      ["cel", "Historia del cartel de embarque. Y de la ventanilla. Y del ala."]] },
    { q: "Primer día en el destino y llueve. ¿Qué hacés?", o: [
      ["org", "Tranqui: activo el plan B. Está en la pestaña 7."],
      ["eze", "Llego al museo dos horas antes de que abra, por las dudas."],
      ["viv", "Hasta con lluvia es hermoso. Le pregunto al del kiosco si alquila algo."],
      ["cel", "La lluvia queda bárbara en cámara lenta."]] },
    { q: "Estás frente a un paisaje increíble. ¿Qué hacés?", o: [
      ["org", "Chequeo que estemos en horario para lo que sigue."],
      ["san", "Saco el termo y unos bizcochitos. Momento perfecto."],
      ["viv", "Me imagino viviendo acá. Ya le puse nombre al perro."],
      ["cel", "Brazo arriba: 47 fotos, 3 videos y una panorámica torcida."]] },
    { q: "¿Qué no puede faltar en tu valija?", o: [
      ["org", "Una carpeta con todo impreso. Por si se cae internet. O el mundo."],
      ["san", "Un táper. Mejor dos."],
      ["eze", "Nada que me demore en el control. Viajo liviano para llegar antes."],
      ["cel", "Cargador, batería externa y otra batería externa."]] },
    { q: "Último día del viaje. ¿Qué pensás?", o: [
      ["org", "Salió todo según el plan. Bueno, casi todo."],
      ["san", "¿Me sobró algo para el viaje de vuelta?"],
      ["eze", "El vuelo sale a las 18. Salgo del hotel a las 9."],
      ["viv", "¿Y si no vuelvo? Pregunto, nomás."],
      ["cel", "Tengo que elegir 10 fotos de 2.000 para el carrusel."]] }
  ];

  var quiz = $("[data-quiz]");
  if (quiz) {
    // Arranca directo en la pregunta 1 (sin pantalla de inicio): tocar una opción ya es participar.
    var steps = { q: $('[data-step="q"]', quiz), res: $('[data-step="res"]', quiz) };
    var resp = [], idx = 0, actual = null, archivo = null, blobUrl = null;

    var show = function (k) { Object.keys(steps).forEach(function (s) { steps[s].hidden = s !== k; }); };
    var pintar = function (sinFoco) {
      var p = PREG[idx];
      // Barra en segmentos como en travel: el actual se llena a la mitad, los respondidos enteros
      var bar = $("[data-bar]", quiz);
      if (bar.children.length !== PREG.length) bar.innerHTML = PREG.map(function () { return "<li></li>"; }).join("");
      Array.prototype.forEach.call(bar.children, function (li, i) { li.classList.toggle("is-done", i < idx); li.classList.toggle("is-on", i === idx); });
      $("[data-count]", quiz).textContent = "Pregunta " + (idx + 1) + " de " + PREG.length;
      var h = $("[data-question]", quiz);
      h.textContent = p.q;
      $("[data-opts]", quiz).innerHTML = p.o.map(function (o) {
        return '<button type="button" class="opt' + (resp[idx] === o[0] ? " is-on" : "") + '" data-v="' + o[0] + '">' + esc(o[1]) + "</button>";
      }).join("");
      $("[data-back]", quiz).style.visibility = idx ? "visible" : "hidden";
      if (sinFoco === true) return;
      h.style.animation = "none"; void h.offsetWidth; h.style.animation = "";
      h.focus({ preventScroll: true });
    };
    var calcular = function () {
      var pts = {}, max = 0;
      resp.forEach(function (k) { pts[k] = (pts[k] || 0) + 1; if (pts[k] > max) max = pts[k]; });
      for (var i = resp.length - 1; i >= 0; i--) if (pts[resp[i]] === max) return resp[i];
      return "org";
    };
    var terminar = function () {
      var k = calcular();
      actual = Object.assign({ id: k }, RES[k]);
      $("[data-res-name]", quiz).textContent = actual.nombre; // el emoji va solo en la imagen
      $("[data-res-desc]", quiz).textContent = actual.desc;
      $("[data-res-hint]", quiz).hidden = !enInstagram;
      $("[data-download]", quiz).hidden = enInstagram; // en Instagram no se puede descargar: queda el aviso
      var img = $("[data-res-img]", quiz);
      img.classList.remove("is-ready");
      img.onload = function () { img.classList.add("is-ready"); };
      img.removeAttribute("src");
      img.alt = "Imagen para historias: " + actual.nombre;
      show("res");
      $("[data-res-name]", quiz).focus({ preventScroll: true });
      quiz.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
      track("test_terminado", { resultado: k });
      dibujar(actual).then(function (blob) {
        if (blobUrl) URL.revokeObjectURL(blobUrl);
        blobUrl = URL.createObjectURL(blob);
        archivo = new File([blob], "norvale-turista-" + k + ".png", { type: "image/png" });
        img.src = blobUrl;
      }).catch(function (e) { console.warn("[ig] no se pudo generar la imagen", e); });
    };

    show("q"); pintar(true);
    $("[data-opts]", quiz).addEventListener("click", function (ev) {
      var b = ev.target.closest(".opt");
      if (!b || quiz.dataset.busy) return;
      quiz.dataset.busy = "1";
      Array.prototype.forEach.call(b.parentNode.children, function (x) { x.classList.toggle("is-on", x === b); });
      resp[idx] = b.getAttribute("data-v");
      setTimeout(function () {
        delete quiz.dataset.busy;
        if (idx < PREG.length - 1) { idx++; pintar(); } else { resp.length = PREG.length; terminar(); }
      }, 260);
    });
    $("[data-back]", quiz).addEventListener("click", function () { if (idx > 0) { idx--; pintar(); } });
    $("[data-restart]", quiz).addEventListener("click", function () { resp = []; idx = 0; show("q"); pintar(); });

    $("[data-download]", quiz).addEventListener("click", function () {
      if (!blobUrl) return;
      var a = document.createElement("a");
      a.href = blobUrl; a.download = archivo.name;
      document.body.appendChild(a); a.click(); a.remove();
      track("resultado_descargado", { resultado: actual.id });
    });
    $("[data-share]", quiz).addEventListener("click", function () {
      if (!actual) return;
      var link = D.sitio + "?utm_source=whatsapp&utm_medium=compartido&utm_campaign=test_turista#test";
      var texto = "¿Sos vos? 👀 " + actual.emoji + " " + actual.nombre + ".\nHacé el test y fijate qué turista argentino sos: " + link;
      var wa = function () {
        track("resultado_compartido", { resultado: actual.id, metodo: "whatsapp_link" });
        location.href = "https://wa.me/?text=" + encodeURIComponent(texto);
      };
      // Con imagen si el celular lo permite (menú de compartir → WhatsApp); si no, solo el texto por WhatsApp.
      if (archivo && navigator.canShare && navigator.canShare({ files: [archivo] }) && !enInstagram) {
        navigator.share({ files: [archivo], text: texto }).then(function () {
          track("resultado_compartido", { resultado: actual.id, metodo: "menu_compartir" });
        }).catch(function (e) { if (e && e.name !== "AbortError") wa(); });
      } else wa();
    });
  }

  // Imagen vertical 1080×1920 para historias / estados de WhatsApp
  function dibujar(r) {
    var W = 1080, H = 1920;
    var fuentes = document.fonts ? Promise.all([
      document.fonts.load('700 90px "Sora"'), document.fonts.load('600 50px "Sora"'),
      document.fonts.load('500 42px "Manrope"'), document.fonts.load('700 30px "Manrope"')
    ]).catch(function () {}) : Promise.resolve();
    return fuentes.then(function () {
      var c = document.createElement("canvas");
      c.width = W; c.height = H;
      var x = c.getContext("2d");
      var spacing = function (v) { if ("letterSpacing" in x) x.letterSpacing = v; };

      // Fondo marino con brillo azul y anillos de brújula
      var g = x.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, "#142847"); g.addColorStop(1, "#0F1E33");
      x.fillStyle = g; x.fillRect(0, 0, W, H);
      var rg = x.createRadialGradient(860, 260, 0, 860, 260, 900);
      rg.addColorStop(0, "rgba(46,98,168,.55)"); rg.addColorStop(1, "rgba(46,98,168,0)");
      x.fillStyle = rg; x.fillRect(0, 0, W, H);
      x.strokeStyle = "rgba(238,241,245,.05)"; x.lineWidth = 2;
      for (var rr = 220; rr < 1400; rr += 70) { x.beginPath(); x.arc(540, 700, rr, 0, Math.PI * 2); x.stroke(); }

      x.textAlign = "center"; x.textBaseline = "alphabetic";
      // Pregunta
      x.fillStyle = "#E9C46A"; x.font = '700 30px "Manrope", sans-serif'; spacing("5px");
      x.fillText("¿QUÉ TURISTA ARGENTINO SOS?", W / 2, 300);
      spacing("0px");
      x.fillStyle = "rgba(238,241,245,.8)"; x.font = '500 42px "Manrope", sans-serif';
      x.fillText("Me salió:", W / 2, 400);

      // Emoji en un círculo
      x.fillStyle = "rgba(233,196,106,.12)"; x.strokeStyle = "#E9C46A"; x.lineWidth = 4;
      x.beginPath(); x.arc(W / 2, 600, 140, 0, Math.PI * 2); x.fill(); x.stroke();
      x.font = '150px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif'; x.textBaseline = "middle";
      x.fillStyle = "#fff"; x.fillText(r.emoji, W / 2, 610);
      x.textBaseline = "alphabetic";

      // Nombre del personaje
      x.fillStyle = "#fff"; x.font = '700 86px "Sora", sans-serif'; spacing("-3px");
      var y = lineas(x, r.nombre, W / 2, 870, 900, 98);
      spacing("0px");
      // Descripción
      x.fillStyle = "rgba(238,241,245,.88)"; x.font = '500 42px "Manrope", sans-serif';
      y = lineas(x, r.desc, W / 2, y + 96, 860, 62);

      // Llamado
      var by = Math.min(Math.max(y + 130, 1360), 1500), bw = 760, bh = 120;
      x.fillStyle = "#E9C46A";
      redondo(x, (W - bw) / 2, by, bw, bh, 60); x.fill();
      x.fillStyle = "#0F1E33"; x.font = '700 42px "Sora", sans-serif'; spacing("-1px"); x.textBaseline = "middle";
      x.fillText("Seguinos para ver tu episodio", W / 2, by + bh / 2 + 2);
      x.textBaseline = "alphabetic"; spacing("0px");

      // Marca chiquita
      logo(x, W / 2, 1720);
      x.fillStyle = "rgba(238,241,245,.7)"; x.font = '600 32px "Manrope", sans-serif';
      x.fillText("@" + D.instagram, W / 2, 1782);

      return new Promise(function (ok, mal) { c.toBlob(function (b) { b ? ok(b) : mal(new Error("toBlob")); }, "image/png"); });
    });
  }
  function lineas(x, txt, cx, y, maxW, lh) {
    var pal = txt.split(" "), ln = "", out = [];
    pal.forEach(function (p) {
      var prueba = ln ? ln + " " + p : p;
      if (x.measureText(prueba).width > maxW && ln) { out.push(ln); ln = p; } else ln = prueba;
    });
    if (ln) out.push(ln);
    out.forEach(function (l, i) { x.fillText(l, cx, y + i * lh); });
    return y + (out.length - 1) * lh;
  }
  function redondo(x, X, Y, w, h, r) {
    x.beginPath(); x.moveTo(X + r, Y); x.arcTo(X + w, Y, X + w, Y + h, r); x.arcTo(X + w, Y + h, X, Y + h, r);
    x.arcTo(X, Y + h, X, Y, r); x.arcTo(X, Y, X + w, Y, r); x.closePath();
  }
  // Logo Norvale: "nor" subrayado + punto + "vale", y "TRAVEL" al lado
  function logo(x, cx, base) {
    var s = 54;
    x.font = '600 ' + s + 'px "Sora", sans-serif';
    if ("letterSpacing" in x) x.letterSpacing = (-0.045 * s) + "px";
    var wN = x.measureText("nor").width, wV = x.measureText("vale").width;
    x.font = '600 20px "Manrope", sans-serif'; if ("letterSpacing" in x) x.letterSpacing = "4px";
    var wT = x.measureText("TRAVEL").width;
    var total = wN + wV + 14 + wT, x0 = cx - total / 2;
    x.textAlign = "left"; x.fillStyle = "#fff";
    x.font = '600 ' + s + 'px "Sora", sans-serif'; if ("letterSpacing" in x) x.letterSpacing = (-0.045 * s) + "px";
    x.fillText("nor", x0, base); x.fillText("vale", x0 + wN, base);
    x.fillRect(x0, base + s * 0.14, wN - s * 0.04, s * 0.055);
    x.beginPath(); x.arc(x0 + wN - s * 0.08 + s * 0.065, base + s * 0.24 - s * 0.065, s * 0.065, 0, Math.PI * 2); x.fill();
    x.font = '600 20px "Manrope", sans-serif'; if ("letterSpacing" in x) x.letterSpacing = "4px";
    x.fillStyle = "rgba(238,241,245,.85)"; x.fillText("TRAVEL", x0 + wN + wV + 14, base);
    if ("letterSpacing" in x) x.letterSpacing = "0px";
    x.textAlign = "center";
  }

  /* ---------- f. Lista de espera ----------
     SIN CONECTAR: no se inventan direcciones. Para conectarla, completar D.listaEspera.endpoint en ig-datos.js.
     - Formspree: endpoint "https://formspree.io/f/xxxxxxx" (anda tal cual con este código).
     - Netlify Forms: agregar name="lista-espera" y data-netlify="true" al <form> de ig.html,
       poner endpoint "/" y sumar el campo form-name (ver conectarLista). Activar "Form detection" en Netlify. */
  (function conectarLista() {
    var f = $("[data-wait]"), msg = $("[data-wait-msg]");
    if (!f) return;
    var decir = function (t, tipo) {
      msg.textContent = t;
      msg.className = "wait-msg" + (tipo ? " is-" + tipo : "");
      void msg.offsetWidth; msg.classList.add("is-in"); // reinicia la entrada en cada mensaje
      if (tipo === "err") { f.classList.remove("is-shake"); void f.offsetWidth; f.classList.add("is-shake"); }
    };
    f.addEventListener("animationend", function () { f.classList.remove("is-shake"); });
    f.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var mail = f.email.value.trim();
      if (f.empresa.value) { decir("¡Listo! Te avisamos.", "ok"); return; } // trampa para robots
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(mail)) { decir("Revisá el mail, parece que falta algo.", "err"); f.email.focus(); return; }
      var endpoint = (D.listaEspera && D.listaEspera.endpoint) || "";
      if (!endpoint) {
        console.warn("[ig] La lista de espera no está conectada a ningún servicio (ig-datos.js → listaEspera.endpoint).");
        decir("La lista todavía no está abierta. Mientras tanto, seguinos en Instagram y te enterás ahí primero.");
        return;
      }
      var datos = new FormData(f);
      datos.delete("empresa");
      if (f.getAttribute("data-netlify")) datos.append("form-name", f.getAttribute("name"));
      var btn = f.querySelector("button");
      btn.disabled = true;
      fetch(endpoint, {
        method: "POST",
        headers: endpoint === "/" ? { "Content-Type": "application/x-www-form-urlencoded" } : { Accept: "application/json" },
        body: endpoint === "/" ? new URLSearchParams(datos).toString() : datos
      }).then(function (r) {
        if (!r.ok) throw new Error(r.status);
        f.reset();
        decir("¡Anotado! Sos de los primeros en enterarte.", "ok");
        track("mail_enviado", {});
      }).catch(function () {
        decir("No se pudo enviar. Probá de nuevo en un rato.", "err");
      }).then(function () { btn.disabled = false; });
    });
  })();

  /* ---------- Botón flotante "Seguinos" ---------- */
  (function () {
    var dock = $("[data-dock]"), heroBtn = $(".btn-seguir"), pie = $(".pie"), lista = $("#lista"), test = $("[data-quiz]");
    if (!dock || !heroBtn || !("IntersectionObserver" in window)) return;
    var arriba = true, abajo = false, bajando = false, lastY = scrollY, tic = false;
    var upd = function () { dock.classList.toggle("is-on", !arriba && !abajo && !bajando); };
    addEventListener("scroll", function () {
      if (tic) return; tic = true;
      requestAnimationFrame(function () {
        var y = scrollY, d = y - lastY;
        if (Math.abs(d) > 6) { bajando = d > 0; lastY = y; upd(); }
        tic = false;
      });
    }, { passive: true });
    new IntersectionObserver(function (e) { arriba = e[0].isIntersecting || e[0].boundingClientRect.top > 0; upd(); }).observe(heroBtn);
    var vis = new Set();
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { e.isIntersecting ? vis.add(e.target) : vis.delete(e.target); });
      abajo = vis.size > 0; upd();
    });
    io.observe(pie); if (lista) io.observe(lista); if (test) io.observe(test);
  })();
})();
