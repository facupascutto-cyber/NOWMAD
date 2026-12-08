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

  /* ---------- 4. Datos de viajero: cada destino se abre y muestra sus datos ---------- */
  (function () {
    var box = $("[data-destinos]");
    if (!box) return;
    var flecha = '<span class="ir"><svg aria-hidden="true"><use href="#i-abajo" /></svg></span>';
    box.innerHTML = D.destinos.map(function (d) {
      if (!d.foto) {
        return '<li><a class="lugar lugar-pregunta reveal" href="https://ig.me/m/' + esc(D.instagram) + '" target="_blank" rel="noopener" data-track="pregunta_click" data-lugar="datos">' +
          '<span class="lugar-foto lugar-libre" aria-hidden="true">?</span>' +
          '<span class="lugar-txt"><span class="lugar-nom">' + esc(d.nombre) + '</span><span class="lugar-zona">' + esc(d.zona) + '</span></span>' +
          '<span class="lugar-acc"><span class="pill">Preguntanos</span><span class="ir"><svg aria-hidden="true"><use href="#i-sale" /></svg></span></span>' +
          '<span class="sr">. Abre un mensaje en Instagram</span></a></li>';
      }
      return '<li><details class="dato-lugar"><summary class="lugar reveal" data-destino="' + esc(d.nombre) + '">' +
        '<span class="lugar-foto wipe"><img src="' + esc(d.foto) + '" alt="' + esc(d.alt || "") + '" loading="lazy" decoding="async" width="256" height="192" /></span>' +
        '<span class="lugar-txt"><span class="lugar-nom">' + esc(d.nombre) + '</span><span class="lugar-zona">' + esc(d.zona) + '</span></span>' +
        '<span class="lugar-acc"><span class="pill">' + (d.datos || []).length + ' datos</span>' + flecha + '</span></summary>' +
        '<ul class="lugar-datos">' + (d.datos || []).map(function (x) { return "<li>" + esc(x) + "</li>"; }).join("") + '</ul></details></li>';
    }).join("");
    box.addEventListener("toggle", function (ev) {
      var det = ev.target;
      if (det.open) track("destino_click", { destino: det.querySelector(".lugar").getAttribute("data-destino") });
    }, true);
  })();

  if (faltan.length) console.warn("[ig] Faltan URLs de reels (por ahora llevan al perfil):\n- " + faltan.join("\n- "));

  /* ---------- c. Test "¿Qué viajero sos?" (página test.html) ----------
     5 resultados: pla (planifica todo), exp (explora sin mapa), doc (lo documenta todo), loc (se quiere quedar), ant (llega con mucha anticipación).
     Cada respuesta suma un punto a un perfil. Empate: gana el de la respuesta más reciente.
     Cada resultado trae un "dato de viajero": algo para que el próximo viaje salga mejor. */
  var RES = {
    pla: { emoji: "🗂️", nombre: "El que tiene todo planeado", desc: "Mientras todos duermen, vos comparás horarios en tres pestañas. Gracias a vos el grupo llega a todos lados, aunque nadie haya leído la planilla.",
      tip: "Dejá una tarde entera sin plan. Lo que pase ahí probablemente sea lo que más vas a contar." },
    exp: { emoji: "🧭", nombre: "El explorador sin mapa", desc: "Doblás donde nadie dobla y preguntás lo que nadie pregunta. A veces te perdés, pero siempre volvés con la mejor historia.",
      tip: "Bajate el mapa sin conexión antes de salir. Perderse está buenísimo; quedarse sin batería y sin señal, no tanto." },
    doc: { emoji: "📸", nombre: "El que lo documenta todo", desc: "Ves cada lugar dos veces: una en vivo y otra en la galería. Gracias a vos hay pruebas del viaje, aunque no salgas en ninguna foto.",
      tip: "En cada lugar, primero mirá cinco minutos sin el celular. Después sacá la foto: te va a salir mejor." },
    loc: { emoji: "🏡", nombre: "El que se quiere quedar a vivir", desc: "Al segundo día ya estás mirando alquileres. Cada lugar es «el lugar para vivir», y cada vez lo decís en serio.",
      tip: "Comé donde comen los que viven ahí: alejate dos cuadras de lo turístico y preguntá. Ahí empieza el viaje de verdad." },
    ant: { emoji: "⏰", nombre: "El que llega con cuatro horas de anticipación", desc: "Para vos, «llegar con tiempo» es llegar antes de que abra el check-in. Nunca perdiste un vuelo, y nunca lo vas a perder.",
      tip: "Usá ese tiempo de sobra: el aeropuerto también es parte del viaje. Llevá un libro, o hablá con quien tengas al lado." }
  };
  var PREG = [
    { q: "Faltan dos semanas para el viaje. ¿Qué estás haciendo?", o: [
      ["pla", "Armo una planilla con una pestaña por día. Y otra por si llueve."],
      ["exp", "Nada. Saqué el pasaje y el resto se ve allá."],
      ["ant", "Calculo a qué hora salir para el aeropuerto. Ya voy por la tercera versión."],
      ["loc", "Miro cuánto sale alquilar allá. Por curiosidad, nada más."]] },
    { q: "Llegás al aeropuerto. ¿Cómo viene la cosa?", o: [
      ["ant", "Todavía no abrió el check-in, pero ya estoy primero en la fila."],
      ["doc", "Historia del cartel de embarque. Y de la ventanilla. Y del ala."],
      ["exp", "Miro el cartel de salidas y pienso: «¿y si me voy a otro lado?»"],
      ["pla", "Tengo todo impreso en una carpeta. Por si se cae internet. O el mundo."]] },
    { q: "Primer día en el destino y llueve. ¿Qué hacés?", o: [
      ["pla", "Tranqui: activo el plan B. Está en la pestaña 7."],
      ["exp", "Salgo igual. Con lluvia se encuentran los mejores bares."],
      ["loc", "Hasta con lluvia es hermoso. Le pregunto al del kiosco si alquila algo."],
      ["doc", "La lluvia queda bárbara en cámara lenta."]] },
    { q: "Estás frente a un paisaje increíble. ¿Qué hacés?", o: [
      ["pla", "Chequeo que estemos en horario para lo que sigue."],
      ["doc", "Brazo arriba: 47 fotos, 3 videos y una panorámica torcida."],
      ["loc", "Me imagino viviendo acá. Ya le puse nombre al perro."],
      ["exp", "Busco el caminito que no sale en el folleto para verlo desde otro lado."]] },
    { q: "Hora de comer en un lugar que no conocés. ¿Dónde terminás?", o: [
      ["pla", "En el que reservé hace un mes, con las mejores reseñas."],
      ["exp", "Donde haya más gente del lugar y ningún menú en inglés."],
      ["loc", "En el mismo bodegón de ayer. Ya me saludan por el nombre."],
      ["ant", "En el primero que encuentro, así llego temprano a lo que sigue."]] },
    { q: "¿Qué no puede faltar en tu valija?", o: [
      ["pla", "Una lista de lo que tiene que haber en la valija. Tachada."],
      ["doc", "Cargador, batería externa y otra batería externa."],
      ["ant", "Nada que me demore en el control. Viajo liviano para llegar antes."],
      ["exp", "Lugar libre. Siempre vuelvo con algo que no pensaba traer."]] },
    { q: "Último día del viaje. ¿Qué pensás?", o: [
      ["pla", "Salió todo según el plan. Bueno, casi todo."],
      ["ant", "El vuelo sale a las 18. Salgo del hotel a las 9."],
      ["loc", "¿Y si no vuelvo? Pregunto, nomás."],
      ["doc", "Tengo que elegir 10 fotos de 2.000 para el carrusel."],
      ["exp", "Ya estoy pensando a dónde voy después."]] }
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
      return "pla";
    };
    var terminar = function () {
      var k = calcular();
      actual = Object.assign({ id: k }, RES[k]);
      $("[data-res-name]", quiz).textContent = actual.nombre; // el emoji va solo en la imagen
      $("[data-res-desc]", quiz).textContent = actual.desc;
      var tipEl = $("[data-res-tip]", quiz); if (tipEl) tipEl.textContent = actual.tip || "";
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
        archivo = new File([blob], "norvale-viajero-" + k + ".png", { type: "image/png" });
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
      var link = (D.sitioTest || D.sitio) + "?utm_source=whatsapp&utm_medium=compartido&utm_campaign=test_viajero";
      var texto = "¿Sos vos? 👀 " + actual.emoji + " " + actual.nombre + ".\nHacé el test y fijate qué viajero sos: " + link;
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
      x.fillText("¿QUÉ VIAJERO SOS?", W / 2, 300);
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
      x.fillText("Hacé el test: @" + D.instagram, W / 2, by + bh / 2 + 2);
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
