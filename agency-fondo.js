/* ======================================================================================================
   Norvale Digital · fondo de pantalla: Buenos Aires en código (digital.html y digital-en.html)
   El microcentro real (edificios, calles, semáforos y diques de OpenStreetMap) en WebGL2 escrito a mano, mostrado
   con un shader de glifos monoespaciados. Tránsito simulado sobre el grafo real de calzadas. Sin librerías.
   Motor extraído del prototipo norvale/fondo-h2/index.html (bloque MOTOR). Fuentes y licencias:
   norvale/fondo-h2/FUENTES.md. Datos: © OpenStreetMap contributors, ODbL (assets/fondo/ba.bin).

   La historia la cuenta la cámara mientras bajás por las secciones reales de la página:
     la ciudad viva → tu web apagada → lo construimos (estructura) → el plano → lo hacemos crecer → todo encendido.
   Las secciones marcan el recorrido con anclas: data-fondo-p="0..1" (cuando el borde de arriba de la sección
   llega a la mitad de la pantalla, el recorrido vale p). La claqueta sale de data-fondo-n y data-fondo-name.

   DOM que usa: .wall[data-wall] (data-fondo-src = ruta de ba.bin; data-tone lo escribe agency.js),
   canvas[data-ba]; opcionales [data-ba-read], [data-ba-probe], [data-ba-n], [data-ba-name], [data-ba-bar].

   API · window.norvaleFondo (existe apenas carga este archivo; lo que se pide antes de que esté listo se guarda)
     ready             Promise<boolean>: true si la ciudad arrancó, false si quedó el poster quieto.
     status            "cargando" | "listo" | "quieto" | "error"
     setOwner(nombre)  el nombre de la web sobre "tu edificio" (lo llama el escáner). "" vuelve a "TU WEB".
     setTone(nombre)   bronce | sepia | oliva | atardecer | noche (interpola en 1,2 s).
     party(ms)         timelapse acelerado un rato.
     pause(), resume() frena y retoma el render.
     setPaused(bool)   la pausa de la persona ("Pausar fondo"): escenas fijas, sin animación. Se guarda en
                       localStorage "nowmad-fondo-pausa" y se respeta al arrancar. paused (getter) = estado.
     stats()           datos del tránsito en vivo (o null).
     obstacles         opcional: () => [DOMRect…] que frenan a los autos (además de las ventanas arrastradas).
     boost             opcional: px/s de arrastre que aceleran el timelapse (el motor lo va bajando).
     onStats           opcional: (stats) => {} cada ~90 ms.
   Eventos que escucha en document: "norvale:owner" y "norvale:tone" (detail = nombre), "norvale:pause" (detail = bool)
   y "norvale:block" (detail = la ventana que se empieza a arrastrar: frena los autos que pasan por debajo).
   Con prefers-reduced-motion (se escucha en vivo) o en pausa: una escena fija por sección, tiempo quieto, sin tránsito.
   Revisión, con prefijo para no chocar con las anclas (#propuesta, #preguntas…):
     #fondo-debug (fps, GPU) · #fondo-p=0.4 · #fondo-q=0.5 · #fondo-solid · #fondo-static (fuerza el poster)
     · #fondo-shot (sin lupa ni zona quieta: para sacar el poster)
   ====================================================================================================== */
(() => {
  "use strict";
  const $ = (s) => document.querySelector(s);
  const root = document.documentElement;
  const HASH = location.hash;
  const DEBUG = /fondo-debug/.test(HASH);
  const SOLID = /fondo-solid/.test(HASH);   // revisión: el render sólido completo, sin glifos
  const SHOT = /fondo-shot/.test(HASH);
  const HP = /fondo-p=([\d.]+)/.exec(HASH);
  const HQ = /fondo-q=([\d.]+)/.exec(HASH);
  // reduced-motion se escucha en vivo (puede cambiar con la página abierta)
  const mqRM = matchMedia("(prefers-reduced-motion: reduce)");
  let RM = mqRM.matches;
  // "Pausar fondo" (menú de la app y clic derecho, agency.js): queda guardado entre visitas
  const PAUSE_KEY = "nowmad-fondo-pausa";
  let userPaused = false;
  try { userPaused = localStorage.getItem(PAUSE_KEY) === "1"; } catch (e) { userPaused = false; }
  // quieto = reduced-motion o pausado: escenas fijas (una por sección), sin vuelo de cámara, sin derrumbe animado,
  // sin tránsito ni barrido; solo se redibuja cuando cambia lo que hay que mostrar
  const isStill = () => RM || userPaused;
  const MOBILE = matchMedia("(max-width: 760px)").matches || (matchMedia("(pointer: coarse)").matches && innerWidth < 1024);
  const EN = /^en/i.test(root.lang || "");
  const TZ = "America/Argentina/Buenos_Aires";
  const clockFmt = new Intl.DateTimeFormat("es-AR", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false });
  const hourBA = () => { const [h, m] = clockFmt.format(new Date()).split(":").map(Number); return h + m / 60; };

  const wall = $("[data-wall]");
  const CFG = {
    src: (wall && wall.dataset.fondoSrc) || "assets/fondo/ba.bin",
    // textos que calman los glifos de atrás (hasta 3 rectángulos, los más grandes a la vista)
    quiet: "[data-ba-quiet], .desk-copy, .ab-in, .say",   // el pie (.foot) no: tiene fondo propio y apagarlo oscurecía todo el final
    // interfaz: sobre esto la lupa descansa y el clic no hace onda
    ui: ".win, .menubar, .dock, .desk-icons, .desk-copy, .ab-in, .say, .lull-in, .st-copy, .phone, .foot, .spot, .ctx, .ql, .about, .trophies, .toast, .notif, .ba-credit, a, button, input, textarea, select, label, .leaflet-container",
    // ventanas que frenan el tránsito mientras se arrastran (y 1,6 s después)
    blockers: ".desk .win.is-dragged, main .win.is-held",
    anchors: "[data-fondo-p]",
  };

  // nombres de escena por defecto (la claqueta usa los de las anclas si los hay)
  const STORY = [
    { p: 0.00, n: "01", scene: EN ? "9 de Julio, live" : "La 9 de Julio, en vivo" },
    { p: 0.26, n: "02", scene: EN ? "Your site today: dark" : "Tu web hoy: apagada" },
    { p: 0.49, n: "03", scene: EN ? "We build it" : "Lo construimos" },
    { p: 0.71, n: "03", scene: EN ? "Every piece in place" : "Cada pieza, en su lugar" },
    { p: 0.87, n: "04", scene: EN ? "We make it grow" : "Lo hacemos crecer" },
    { p: 0.97, n: "04", scene: EN ? "All lit up" : "Todo encendido" },
  ];

  // ---------- API: el esqueleto existe ya; lo que llega antes de tiempo queda guardado ----------
  let readyResolve = null;
  let ready = false, failed = false, paused = false, frameReq = 0, lastStats = null;
  let wantOwner = null, wantTone = null;
  const impl = {};
  const api = window.norvaleFondo = {
    ready: new Promise((r) => { readyResolve = r; }),
    status: "cargando",
    story: STORY,
    setOwner(name) { wantOwner = name == null ? "" : String(name); return impl.setOwner ? impl.setOwner(wantOwner) : wantOwner; },
    setTone(name) { wantTone = String(name || "bronce"); if (impl.setTone) impl.setTone(wantTone); },
    party(ms) { if (impl.party) impl.party(ms); },
    pause() { paused = true; if (frameReq) cancelAnimationFrame(frameReq); frameReq = 0; },
    resume() { if (!paused) return; paused = false; if (impl.resume) impl.resume(); },
    // pausa de la persona (WCAG 2.2.2): un cuadro quieto por escena y nada más. Se guarda en localStorage.
    get paused() { return userPaused; },
    setPaused(v) {
      v = !!v;
      try { if (v) localStorage.setItem(PAUSE_KEY, "1"); else localStorage.removeItem(PAUSE_KEY); } catch (e) {}
      if (v === userPaused) return v;
      userPaused = v; if (impl.still) impl.still();
      return v;
    },
    stats() { return lastStats; },
    // juego (lo usa agency.js): ¿el punto CSS está sobre tu edificio? · "_" al lado del rótulo · dónde está el rótulo
    mineAt(x, y) { return impl.mineAt ? impl.mineAt(x, y) : false; },
    get mineHover() { return !!impl.hover && impl.hover(); },
    // ¿el edificio está AHORA bajo el último punto conocido del mouse? (recalcula; no confía en el hover guardado)
    hoverNow() { return !!impl.hoverNow && impl.hoverNow(); },
    setTyping(v, fixed) { if (impl.setTyping) impl.setTyping(v, fixed); },
    minePos() { return impl.minePos ? impl.minePos() : null; },
    obeliskPos() { return impl.obeliskPos ? impl.obeliskPos() : null; },
    obstacles: null,
    boost: 0,
    onStats: null,
  };
  document.addEventListener("norvale:owner", (e) => api.setOwner(e.detail));
  document.addEventListener("norvale:tone", (e) => api.setTone(e.detail));
  document.addEventListener("norvale:pause", (e) => api.setPaused(e.detail));
  const onRM = (e) => { RM = e.matches; if (impl.still) impl.still(); };
  if (mqRM.addEventListener) mqRM.addEventListener("change", onRM); else if (mqRM.addListener) mqRM.addListener(onRM);

  // ---------- si algo no da: queda el poster quieto (fondo de .wall en agency.css) ----------
  let cv = $("[data-ba]");
  function goStatic(status, err) {
    if (failed) return;
    failed = true; ready = false;
    if (err) console.warn("[norvale fondo] queda el fondo quieto:", err);
    api.status = status;
    if (frameReq) cancelAnimationFrame(frameReq); frameReq = 0;
    root.classList.remove("has-fondo");
    if (wall) wall.classList.add("is-static");
    if (cv) { cv.remove(); cv = null; }
    if (readyResolve) readyResolve(false);
  }
  const nav = navigator;
  const weak = !!((nav.connection && nav.connection.saveData) || (nav.deviceMemory && nav.deviceMemory <= 2) || (nav.hardwareConcurrency && nav.hardwareConcurrency <= 2));
  if (!wall || !cv || /fondo-static/.test(HASH) || weak || typeof DecompressionStream === "undefined" || typeof WebGL2RenderingContext === "undefined") { goStatic("quieto"); return; }
  // el contexto WebGL se pide recién en el arranque (boot), no al evaluar el script: no frena la carga
  let gl = null;


  // ====================================================================================================
  // Shaders
  // ====================================================================================================
  const HEAD = "#version 300 es\nprecision highp float;\nprecision highp int;\n";
  const ENC = `
    vec4 encND(vec3 n, float dist) {
      float d = clamp(sqrt(dist / 7000.0), 0.0, 1.0) * 255.0;
      return vec4(n.xz * 0.5 + 0.5, floor(d) / 255.0, fract(d));
    }
    float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
    float hash13(vec3 p3) { p3 = fract(p3 * .1031); p3 += dot(p3, p3.zyx + 31.32); return fract((p3.x + p3.y) * p3.z); }
  `;
  const FOG = `
    uniform vec3 uCam; uniform float uFogK; uniform vec3 uFogC;
    vec3 fogit(vec3 c, float dist) { float f = 1.0 - exp(-dist * uFogK); return mix(c, uFogC, f * 0.9); }
  `;

  // --- edificios (y el Obelisco, kind 2). También dibuja las aristas en modo líneas. ---
  const VS_B = HEAD + `
    layout(location=0) in vec4 aP;   // x, norte, fracción de altura (0 base, 1 techo), u (perímetro)
    layout(location=1) in vec4 aB;   // alto, alto mínimo, semilla, distancia al Obelisco
    layout(location=2) in vec4 aN;   // normal x, normal z, tipo (0 pared, 1 techo, 2 obelisco), 1 = "tu edificio"
    uniform mat4 uVP; uniform float uWave, uLine, uWire;
    uniform vec4 uMine;              // tu edificio: apagado, encendido, crecimiento propio (<0: sigue a la ola), brillo del dueño
    out vec3 vW; out vec3 vN; out vec2 vUV; out float vSeed; out float vKind; out float vGrow; out float vTop; out float vMine;
    void main() {
      float mine = step(0.5, aN.w);
      float g = clamp((uWave - aB.w) / 170.0, 0.0, 1.0); g = g * g * (3.0 - 2.0 * g);
      if (mine > 0.5 && uMine.z >= 0.0) g = uLine > 0.5 ? 1.0 : uMine.z;   // su estructura queda en pie; el volumen se imprime aparte
      float h = mix(0.4, aB.x, g), mh = aB.y * g;
      float y = mix(mh, h, aP.z);
      vW = vec3(aP.x, y, -aP.y);
      vN = aN.z > 0.5 && aN.z < 1.5 ? vec3(0.0, 1.0, 0.0) : normalize(vec3(aN.x, aN.z > 1.5 ? 0.12 : 0.0, aN.y));
      vUV = vec2(aP.w, y); vSeed = aB.z; vKind = aN.z; vGrow = g; vTop = h; vMine = mine;
      gl_Position = uVP * vec4(vW, 1.0);
      // la estructura: solo las torres (y siempre tu edificio)
      if (uLine > 0.5 && mine < 0.5 && ((aB.x < 34.0 && aN.z < 1.5) || uWire < 0.01)) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    }`;
  const FS_B = HEAD + ENC + FOG + `
    in vec3 vW; in vec3 vN; in vec2 vUV; in float vSeed; in float vKind; in float vGrow; in float vTop; in float vMine;
    uniform float uLit, uWire, uLine, uTime, uGold, uDark;
    uniform vec3 uAcc;                 // acento del tono (bronce: 0.93, 0.69, 0.35)
    uniform vec4 uMine; uniform vec3 uMineL; uniform float uMineFill;   // uMineL: color e intensidad de las aristas de tu edificio
    layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
    void main() {
      float dist = length(vW - uCam);
      vec3 n = normalize(vN);
      vec3 gold = uAcc, warm = vec3(0.96, 0.92, 0.84);
      if (uLine > 0.5) {               // aristas del modo "estructura"
        float a = uWire * (0.55 + 0.45 * exp(-dist * 0.0007));
        vec3 lc = vMine > 0.5 ? max(gold * a * 1.25, uMineL) : gold * a * 1.25;
        o0 = vec4(lc, 0.075); o1 = encND(vec3(0.0, 1.0, 0.0), dist); return;
      }
      vec3 col;
      if (vKind > 1.5) {               // Obelisco: iluminado desde la base, el más brillante de la ciudad
        float up = clamp(vW.y / 67.5, 0.0, 1.0);
        float side = 0.72 + 0.28 * max(0.0, dot(n, normalize(vec3(0.4, 0.3, 0.8))));
        col = warm * side * (1.15 - 0.35 * up) + gold * 0.25 * exp(-vW.y / 5.0);
        col *= 1.0 + 0.25 * uGold;
        o0 = vec4(fogit(col, dist * 0.5), 0.3); o1 = encND(n, dist); return;
      }
      // luz de ciudad: techos tomados por el resplandor, caras con una luz clave fija para que cada volumen se lea
      vec3 base = vec3(0.060, 0.050, 0.040);
      float key = max(0.0, dot(n, normalize(vec3(0.55, 0.65, 0.5))));
      float rim = max(0.0, dot(n, normalize(vec3(-0.7, 0.2, -0.2))));
      col = base * (0.5 + 1.6 * key + 0.5 * rim) * (vKind > 0.5 ? 1.25 : 1.0);
      // tu edificio: apagado (acto 2) o encendido en dorado (acto 4)
      float mOff = vMine * uMine.x, mOn = vMine * uMine.y;
      if (vKind < 0.5) {
        // ventanas: grilla de 3,4 m x 3,1 m sobre el perímetro real; cada una se prende según la hora de Buenos Aires
        vec2 q = vec2(vUV.x / 3.4, vUV.y / 3.1);
        vec2 cell = floor(q), f = fract(q);
        float floorBias = hash12(vec2(cell.y, vSeed * 91.0));
        float r = hash13(vec3(cell, vSeed * 57.0));
        float lit = step(r, uLit * (0.35 + 1.3 * floorBias));
        // encendido: los pisos se prenden de abajo hacia arriba
        lit = max(lit * (1.0 - 0.93 * mOff), mOn * step(cell.y * 3.1, vTop * min(1.0, uMine.y * 1.4)) * step(0.12, r));
        vec2 fw = fwidth(q);
        vec2 m2 = smoothstep(vec2(0.2) - fw, vec2(0.2) + fw, f) * (1.0 - smoothstep(vec2(0.8, 0.72) - fw, vec2(0.8, 0.72) + fw, f));
        float mask = m2.x * m2.y;
        vec3 wc = mix(gold, warm, hash12(cell + vSeed)) * (0.55 + 0.6 * hash12(cell.yx + 3.1));
        wc = mix(wc, gold * (1.05 + 0.3 * hash12(cell.yx + 9.0)), mOn);
        float far = smoothstep(0.3, 0.9, max(fw.x, fw.y));
        float litAvg = mix(uLit * (1.0 - 0.93 * mOff), 0.85, mOn);
        vec3 win = mix(wc * lit * mask, wc * litAvg * (0.3 + 0.12 * uGold), far) * (1.0 + 0.25 * uGold);
        if (cell.y < 1.0) win = gold * 0.7 * mask * step(0.35, hash12(cell + 7.0)) * (1.0 - 0.9 * mOff); // planta baja: locales
        col += win * 1.1;
        col += vec3(0.42, 0.27, 0.12) * exp(-vUV.y / 7.0) * 0.32 * (1.0 - 0.7 * mOff);   // luz de calle en la base
        col += gold * 0.07 * mOn;   // la fachada toma el dorado
      } else {
        col += vec3(0.02, 0.017, 0.013) + gold * 0.12 * mOn;
        col += vec3(0.30, 0.21, 0.11) * uGold * (0.12 + 0.2 * hash12(vec2(vSeed * 113.0, 1.7)));   // encendida: los techos toman el resplandor
        float beacon = step(90.0, vTop) * smoothstep(1.6, 0.0, length(fract(vW.xz / 900.0 + vSeed) - 0.5) * 900.0 / 4.0);
        col += vec3(0.8, 0.25, 0.12) * beacon * (0.5 + 0.5 * sin(uTime * 3.0 + vSeed * 6.0));
      }
      // al reconstruirse: la línea de "impresión" dorada en el borde que sube
      if (vGrow < 0.999) col += gold * 2.2 * smoothstep(2.5, 0.0, vTop - vW.y) * step(0.02, vGrow);
      col += gold * 0.05 * vMine * uMine.w;   // con dueño: un brillo leve
      col *= mix(1.0, 0.16, uDark * (1.0 - vMine * uMine.y));
      col += gold * 0.42 * vMine * uMineFill * (vKind > 0.5 ? 1.0 : 0.5);   // en la estructura, tu pieza se ve llena
      o0 = vec4(fogit(col, dist), 0.0);
      o1 = encND(n, dist);
    }`;

  // --- suelo, calles, agua (un programa, tres modos) ---
  const VS_G = HEAD + `
    layout(location=0) in vec4 aP;   // x, z, s (a lo largo), lateral (-1..1)
    layout(location=1) in vec2 aC;   // clase, ancho
    uniform mat4 uVP; uniform float uY;
    out vec3 vW; out vec4 vD;
    void main() { vW = vec3(aP.x, uY, aP.y); vD = vec4(aP.zw, aC); gl_Position = uVP * vec4(vW, 1.0); }`;
  const FS_G = HEAD + ENC + FOG + `
    in vec3 vW; in vec4 vD;
    uniform int uMode; uniform float uTime, uGrid, uWire; uniform vec3 uAcc;
    layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
    void main() {
      float dist = length(vW - uCam);
      vec3 gold = uAcc;
      vec3 col; float cls = 0.0;
      if (uMode == 0) {                       // suelo
        col = vec3(0.016, 0.014, 0.012);
        vec2 g = abs(fract(vW.xz / 100.0 + 0.5) - 0.5) / fwidth(vW.xz / 100.0);
        vec2 g2 = abs(fract(vW.xz / 20.0 + 0.5) - 0.5) / fwidth(vW.xz / 20.0);
        float line = 1.0 - min(min(g.x, g.y), 1.0), line2 = 1.0 - min(min(g2.x, g2.y), 1.0);
        col += gold * (line * 0.55 + line2 * 0.12) * uGrid;
      } else if (uMode == 1) {                // calles: asfalto con charcos de luz de sodio cada 32 m
        float pool = pow(0.5 + 0.5 * cos(vD.x * 6.2831 / 32.0), 3.0);
        float edge = smoothstep(0.55, 1.0, abs(vD.y));
        float k = 0.18 + 0.3 * vD.z;
        col = vec3(0.30, 0.20, 0.10) * (0.10 + 0.40 * pool + 0.22 * edge) * k;
        col = mix(col, gold * 0.5 * edge, uWire * 0.6);
        cls = 0.12;
      } else {                                // agua de los diques: reflejos que tiemblan
        vec2 p = vW.xz;
        float w = sin(p.x * 0.09 + uTime * 0.9) * sin(p.y * 0.13 - uTime * 0.7) + 0.6 * sin((p.x + p.y) * 0.05 + uTime * 0.5);
        col = vec3(0.012, 0.012, 0.014) + gold * 0.11 * smoothstep(0.6, 1.5, w);
        cls = 0.2;
      }
      o0 = vec4(fogit(col, dist), cls);
      o1 = encND(vec3(0.0, 1.0, 0.0), dist);
    }`;

  // --- cielo: la luz de la ciudad sobre el horizonte ---
  const VS_Q = HEAD + `
    const vec2 V[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
    out vec2 vUV;
    void main() { vec2 p = V[gl_VertexID]; vUV = p * 0.5 + 0.5; gl_Position = vec4(p, 0.0, 1.0); }`;
  const FS_SKY = HEAD + ENC + `
    in vec2 vUV; uniform mat4 uInv; uniform float uTime, uGold; uniform vec3 uTintR;   // uTintR: tinte del tono relativo al bronce
    layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
    void main() {
      vec4 a = uInv * vec4(vUV * 2.0 - 1.0, 1.0, 1.0); vec3 d = normalize(a.xyz / a.w);
      float h = max(d.y, 0.0);
      // el horizonte arranca del color de la bruma del suelo (sin corte) y sube hacia la noche
      vec3 col = mix(vec3(0.034, 0.025, 0.019) * (1.0 + uGold), vec3(0.010, 0.009, 0.012), pow(h, 0.45));
      col += vec3(0.03, 0.016, 0.007) * exp(-h * 9.0) * (0.75 + 0.25 * sin(d.x * 2.0 + uTime * 0.04)) * (1.0 + uGold);  // resplandor de sodio que respira
      float st = step(0.9965, hash12(floor(d.xz / (d.y + 0.2) * 260.0))) * smoothstep(0.08, 0.4, h);
      col += vec3(0.9, 0.85, 0.75) * st * 0.36;
      o0 = vec4(col * uTintR, 0.0); o1 = encND(vec3(0.0, 1.0, 0.0), 7000.0);
    }`;

  // --- tránsito: cada auto es una estela de exposición larga ---
  const VS_CAR = HEAD + `
    layout(location=0) in vec2 aQ;    // x: 0 punta .. 1 cola, y: -1..1
    layout(location=1) in vec4 aC0;   // x, z, dir x, dir z
    layout(location=2) in vec4 aC1;   // velocidad, alfa, balizas, semilla
    uniform mat4 uVP; uniform vec3 uCam; uniform float uTrail, uPix, uAspect, uTime;
    uniform vec4 uEmpty;              // alrededor de tu edificio (x, z, radio) casi no pasan autos (w: cuánto)
    out vec2 vQ; out vec3 vCol; out float vA; flat out float vAng; out float vDist;
    void main() {
      vec3 dir = vec3(aC0.z, 0.0, aC0.w);
      vec3 head = vec3(aC0.x, 1.4, aC0.y);
      float near = 1.0 - smoothstep(uEmpty.z * 0.55, uEmpty.z, length(head.xz - uEmpty.xy));
      float keep = 1.0 - uEmpty.w * near * step(aC1.w, 0.9);
      float dist = length(head - uCam);
      float len = 4.5 + aC1.x * uTrail;
      float w = max(2.4, dist * uPix * 2.6);
      vec3 side = vec3(-dir.z, 0.0, dir.x);
      vec3 p = head - dir * len * aQ.x + side * w * aQ.y;
      gl_Position = uVP * vec4(p, 1.0);
      vec4 a = uVP * vec4(head, 1.0), b = uVP * vec4(head + dir * 8.0, 1.0);
      vec2 sd = (b.xy / b.w - a.xy / a.w) * vec2(uAspect, 1.0);
      vAng = atan(sd.y, sd.x);
      float facing = dot(dir, normalize(uCam - head));
      vec3 white = vec3(1.0, 0.95, 0.86), gold = vec3(1.0, 0.66, 0.28);
      vCol = facing > 0.0 ? white : gold;
      if (aC1.z > 0.5) vCol = mix(vec3(0.9, 0.35, 0.18), gold * 1.2, step(0.5, fract(uTime * 2.2 + aC1.w)));
      vQ = aQ; vA = aC1.y * keep; vDist = dist;
    }`;
  const FS_CAR = HEAD + ENC + `
    in vec2 vQ; in vec3 vCol; in float vA; flat in float vAng; in float vDist;
    layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
    void main() {
      float I = pow(1.0 - vQ.x, 1.7) * (1.0 - vQ.y * vQ.y) * vA;
      I += smoothstep(0.12, 0.0, vQ.x) * vA * 0.8;
      if (I < 0.05) discard;
      float ang = fract(vAng / 6.2831853 + 1.0);
      o0 = vec4(vCol * min(1.0, I * 2.2), 0.5 + 0.49 * ang);
      o1 = encND(vec3(0.0, 1.0, 0.0), vDist);
    }`;

  // --- semáforos ---
  const VS_SIG = HEAD + `
    layout(location=0) in vec2 aS; layout(location=1) in float aState;
    uniform mat4 uVP; uniform vec3 uCam; uniform float uSize;
    out vec3 vCol;
    void main() {
      vec3 p = vec3(aS.x, 5.5, aS.y);
      gl_Position = uVP * vec4(p, 1.0);
      gl_PointSize = clamp(uSize * 9.0 / (length(p - uCam) * 0.004 + 0.3), 2.0, 14.0);
      vCol = aState < 0.5 ? vec3(0.95, 0.93, 0.82) : (aState < 1.5 ? vec3(1.0, 0.7, 0.3) : vec3(0.92, 0.33, 0.2));
    }`;
  const FS_SIG = HEAD + ENC + `
    in vec3 vCol; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
    void main() { vec2 c = gl_PointCoord * 2.0 - 1.0; float r = dot(c, c); if (r > 1.0) discard;
      o0 = vec4(vCol * (1.6 - r), 0.4); o1 = vec4(0.5, 0.5, 0.0, 0.0); }`;

  // --- pase "celda": una celda de texto por fragmento ---
  const FS_CELL = HEAD + ENC + `
    uniform sampler2D uCol, uND, uLab;
    uniform vec2 uRes, uCellPx; uniform float uTime, uCode, uGold, uRampK, uWireC;
    uniform vec3 uPal[5]; uniform vec3 uAcc;   // paleta del tono (bronce: 664D2B 8F6E40 B08A4F EDB05A F5F0E0)
    out vec4 o;
    // índices del atlas (ver ATLAS en JS)
    const int RAMP0 = 1, RAMPN = 12, EDGE0 = 13, ARR0 = 18, WAVE0 = 22, SIG = 24, CODE0 = 26, CODEN = 20;
    float lum(vec3 c) { return dot(c, vec3(0.3, 0.55, 0.15)); }
    float field(vec2 uv) {
      vec4 t = texture(uND, uv);
      vec2 nxz = t.xy * 2.0 - 1.0;
      float d = t.z + t.w / 255.0; d = d * d * 7000.0;
      return 100.0 / (d + 1.0);   // profundidad inversa: lineal sobre cualquier plano
    }
    vec3 pal(float l) {
      vec3 c0 = uPal[0], c1 = uPal[1], c2 = uPal[2], c3 = uPal[3], c4 = uPal[4];
      return l < 0.25 ? mix(c0, c1, l / 0.25) : l < 0.5 ? mix(c1, c2, (l - 0.25) / 0.25) : l < 0.75 ? mix(c2, c3, (l - 0.5) / 0.25) : mix(c3, c4, (l - 0.75) / 0.25);
    }
    void main() {
      ivec2 ci = ivec2(gl_FragCoord.xy);
      vec2 c0 = (vec2(ci) * uCellPx) / uRes, cs = uCellPx / uRes;
      vec3 acc = vec3(0.0); float tmax = 0.0, tang = 0.0; vec3 tcol = vec3(0.0); float water = 0.0, sig = 0.0, obel = 0.0, road = 0.0, wire = 0.0; vec2 wm = vec2(0.0); vec3 wq = vec3(0.0); vec3 scol = vec3(0.0);
      float lmax = 0.0;
      for (int j = 0; j < 4; j++) for (int i = 0; i < 4; i++) {
        vec4 s = textureLod(uCol, c0 + (vec2(i, j) + 0.5) / 4.0 * cs, 0.0);   // nivel 0: la textura tiene mipmaps (halo)
        acc += s.rgb;
        float l = lum(s.rgb); lmax = max(lmax, l);
        if (s.a >= 0.49) { if (l > tmax) { tmax = l; tang = (s.a - 0.5) / 0.49; tcol = s.rgb; } }
        else if (s.a > 0.35) { sig = 1.0; scol = s.rgb; }
        else if (s.a > 0.25) obel += 1.0 / 16.0;
        else if (s.a > 0.15) water += 1.0 / 16.0;
        else if (s.a > 0.06 && s.a < 0.09) {
          // aristas del modo estructura: momento de inercia de los puntos encendidos → orientación de la línea
          vec2 q = (vec2(i, j) - 1.5) * uCellPx; float w = l;
          wire += w; wm += q * w; wq += vec3(q.x * q.x, q.y * q.y, q.x * q.y) * w;
        }
        else if (s.a > 0.09) road += 1.0 / 16.0;
      }
      acc /= 16.0;
      float L = mix(lum(acc), lmax, 0.35);
      // bordes (Sobel sobre normal + profundidad)
      vec2 cc = c0 + cs * 0.5, e = cs * 0.6;
      float tl = field(cc + vec2(-e.x, e.y)), t = field(cc + vec2(0.0, e.y)), tr = field(cc + e);
      float l_ = field(cc + vec2(-e.x, 0.0)), r = field(cc + vec2(e.x, 0.0));
      float bl = field(cc - e), b = field(cc + vec2(0.0, -e.y)), br = field(cc + vec2(e.x, -e.y));
      float gx = (tr + 2.0 * r + br) - (tl + 2.0 * l_ + bl);
      float gy = (tl + 2.0 * t + tr) - (bl + 2.0 * b + br);
      float cC = field(cc);
      // Laplaciano relativo de la profundidad inversa: cero sobre planos (suelo, fachadas), alto en siluetas y aristas
      float edge = abs(t + b + l_ + r - 4.0 * cC) / max(cC, 1e-4) * 2.0;

      int g = 0; vec3 col = vec3(0.0);
      float lab = texelFetch(uLab, ci, 0).r * 255.0;
      float hsh = fract(sin(dot(vec2(ci), vec2(12.9898, 78.233))) * 43758.5453);
      if (lab > 0.5) {
        // +128: etiqueta destacada (tu web), en blanco cálido para que se lea sobre la ciudad dorada
        bool hi = lab > 127.5;
        g = int(lab + 0.5) - (hi ? 128 : 0); col = hi ? vec3(1.25, 1.18, 1.05) : vec3(1.0, 0.78, 0.45);
      } else if (tmax > 0.05) {
        float a = tang * 6.2831853 - 3.14159265; vec2 d = vec2(cos(a), sin(a));
        if (tmax > 0.42) g = abs(d.x) > abs(d.y) ? (d.x > 0.0 ? ARR0 : ARR0 + 1) : (d.y > 0.0 ? ARR0 + 2 : ARR0 + 3);
        else if (tmax > 0.12) g = abs(d.x) > 2.0 * abs(d.y) ? EDGE0 + 2 : (abs(d.y) > 2.0 * abs(d.x) ? EDGE0 : (d.x * d.y > 0.0 ? EDGE0 + 1 : EDGE0 + 3));
        else g = RAMP0 + 1;
        col = tcol / max(0.001, max(tcol.r, max(tcol.g, tcol.b))) * (0.55 + 0.6 * min(1.0, tmax * 1.4));
      } else if (wire > 0.12) {
        vec2 mu = wm / wire; vec3 cv = wq / wire - vec3(mu.x * mu.x, mu.y * mu.y, mu.x * mu.y);
        float a = 0.5 * atan(2.0 * cv.z, cv.x - cv.y);           // eje principal de la línea
        float k = mod(floor((a + 3.14159265 / 8.0) / (3.14159265 / 4.0)), 4.0);
        g = k < 0.5 ? EDGE0 + 2 : (k < 1.5 ? EDGE0 + 1 : (k < 2.5 ? EDGE0 : EDGE0 + 3));
        col = uAcc * clamp(0.45 + wire * 0.5, 0.0, 1.15);
      } else if (sig > 0.5) {
        g = SIG + 1; col = scol / max(scol.r, max(scol.g, scol.b)) * 1.05;
      } else if (obel > 0.12) {
        g = edge > 0.42 ? EDGE0 : RAMPN; col = vec3(0.98, 0.95, 0.88) * (0.8 + 0.25 * L);
      } else {
        float l = clamp(pow(max(0.0, L * uRampK - 0.035), 0.75), 0.0, 1.0);
        if (water > 0.5) {
          g = l > 0.09 ? WAVE0 + (lmax > 0.12 ? 1 : 0) : (hsh > 0.86 ? RAMP0 : 0);
          col = pal(0.2 + l * 0.9);
        } else if (lmax > 0.48) {
          // luces (ventanas, locales, faroles): el brillo máximo de la celda decide el glifo
          float k = clamp((lmax - 0.48) / 0.45, 0.0, 1.0);
          // glifos finos (· : + *): las ventanas brillan como puntos, no como manchas
          g = k < 0.2 ? 2 : (k < 0.45 ? 3 : (k < 0.75 ? 6 : 7));
          col = pal(0.55 + 0.45 * k);
        } else if (cC < 0.0146) {
          g = 0;                                   // cielo: vacío
        } else if (road > 0.3) {
          // calles: puntos que siguen la luz de los faroles
          g = l > 0.16 ? RAMP0 + 2 : (l > 0.05 ? RAMP0 + 1 : RAMP0);
          col = pal(0.3 + l * 0.9);
        } else if (edge > 0.42 && l > 0.01) {
          float a = atan(gy, gx);
          float k = mod(floor((a + 3.14159265 / 8.0) / (3.14159265 / 4.0)), 4.0);  // 0: gradiente horizontal → borde vertical
          g = k < 0.5 ? EDGE0 : (k < 1.5 ? EDGE0 + 3 : (k < 2.5 ? EDGE0 + 2 : EDGE0 + 1));
          col = pal(0.12 + l * 0.6) * 0.78;
        } else {
          // el cuerpo de los edificios: apenas puntos, para que la luz y los bordes manden
          float li = l * 4.5 + (hsh - 0.5) * 0.5;
          li *= 1.0 - 0.75 * uWireC;
          g = li < 1.25 ? 0 : (li < 2.1 ? RAMP0 : (li < 3.0 ? RAMP0 + 1 : RAMP0 + 2));
          col = pal(l * 0.5) * 0.7;
        }
        // la ciudad "en su código": los glifos se vuelven tokens de programa
        if (uCode > 0.01 && g > 0 && g <= RAMP0 + 2) {
          float k = hash12(vec2(ci) + floor(uTime * 2.5 + hsh * 7.0));
          if (k < uCode) { g = CODE0 + int(hash12(vec2(ci.yx) + floor(uTime * 1.3)) * float(CODEN)); col = mix(col, uAcc, 0.5); }
        }
        col *= 1.0 + 0.2 * uGold;
      }
      // profundidad: lo lejano se funde en la bruma, lo cercano manda
      if (lab < 0.5) { float dist = 100.0 / max(cC, 1e-4) - 1.0; col *= mix(0.5, 1.0, exp(-max(0.0, dist - 950.0) / 1800.0)); }
      if (g == 0) col = vec3(0.0);
      o = vec4(col, float(g) / 255.0);
    }`;

  // --- pase final: glifos + brillo + lupa de compilación ---
  const FS_FIN = HEAD + `
    uniform sampler2D uCell, uAtlas, uScene;
    uniform vec2 uRes, uCellPx; uniform float uAtlasN, uTime, uDpr;
    uniform vec4 uLupa;   // x, y, radio, intensidad (px de dispositivo)
    uniform vec4 uClick;  // x, y, edad (s), -
    uniform float uGlow, uUnder, uHot, uHaloLod;
    uniform vec3 uAcc, uBg, uTint;   // acento, fondo y tinte de la ciudad de abajo, según el tono
    uniform mat3 uHue;               // modo fiesta: giro de tono (identidad el resto del tiempo)
    uniform vec4 uQuiet[3];          // hasta 3 rectángulos de texto (px de dispositivo): ahí los glifos se calman
    out vec4 o;
    float h12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
    float isLab;
    vec3 glyph(ivec2 ci, vec2 lp, out float a) {
      vec4 cd = texelFetch(uCell, ci, 0);
      float g = floor(cd.a * 255.0 + 0.5);
      isLab = step(45.5, g);   // etiquetas (calles, cotas, tu web): no se apagan en la zona del título
      a = texture(uAtlas, vec2((g + lp.x) / uAtlasN, 1.0 - lp.y)).r;
      return cd.rgb;
    }
    void main() {
      vec2 fc = gl_FragCoord.xy;
      ivec2 ci = ivec2(fc / uCellPx);
      vec2 lp = fract(fc / uCellPx);
      float a; vec3 gc = glyph(ci, lp, a);
      vec3 bg = uBg;
      vec3 glow = textureLod(uCell, fc / uRes, 1.6).rgb;
      // la ciudad de verdad, tenue, debajo de los glifos: así se lee que son edificios y calles
      vec3 sc = textureLod(uScene, fc / uRes, 0.0).rgb; sc = sc * 1.35 / (1.0 + sc * 0.35);
      float lsc = dot(sc, vec3(0.3, 0.55, 0.15));
      vec3 under = mix(vec3(lsc), sc, 0.75) * uTint;
      // zona del título: se calma, con borde suave
      float quiet = 0.0;
      for (int i = 0; i < 3; i++) {
        vec4 Q = uQuiet[i];
        vec2 qd = max(Q.xy - fc, fc - Q.zw); float qq = max(qd.x, qd.y);
        quiet = max(quiet, (1.0 - smoothstep(0.0, 140.0 * uDpr, qq)) * step(Q.x, Q.z));
      }
      float gk = 1.0 - 0.78 * quiet;
      float qk = 1.0 - 0.85 * quiet;   // la ciudad de abajo y las luces también se apagan detrás del texto
      // barrido lento: una franja recorre la ciudad y la "recompila"; ahí manda el código y la foto se apaga
      float sx = fract(uTime / 11.0) * 1.6 - 0.3, ux = fc.x / uRes.x + (fc.y / uRes.y) * 0.18;
      float sw = smoothstep(0.14, 0.0, sx - ux) * smoothstep(-0.01, 0.0, sx - ux);   // estela que se desvanece detrás del frente
      float front = smoothstep(0.006, 0.0, abs(sx - ux));
      float codeK = 0.82 + 0.9 * sw, realK = 1.0 - 0.55 * sw;
      vec3 ascii = bg + under * uUnder * realK * qk + gc * a * codeK * max(gk, isLab) + glow * glow * uGlow * gk
                 + uAcc * front * 0.10 * gk * step(0.0146, 1.0);
      // lo que de verdad emite luz (faros, ventanas encendidas, semáforos) se suma encima, con halo:
      // así el tránsito se lee como ríos de luz y no como letras
      // halo: el promedio de la escena a ~5 px alrededor, leído de un mipmap (antes eran 8 lecturas en anillo)
      vec3 hb = textureLod(uScene, fc / uRes, uHaloLod).rgb;
      vec3 hot = max(sc - 0.32, 0.0) * 1.5 + max(hb - 0.28, 0.0) * 0.9;
      ascii += hot * uHot * qk;

      // lupa: adentro, la ciudad compilada (el render real), con un poco de aumento
      vec2 dl = fc - uLupa.xy; float d = length(dl), R = uLupa.z;
      float inside = (1.0 - smoothstep(R - 1.5 * uDpr, R, d)) * uLupa.w;
      // onda del clic
      float cr = uClick.z * 1500.0 * uDpr, cw = 70.0 * uDpr;
      float dc = length(fc - uClick.xy);
      float wave = (1.0 - smoothstep(0.0, cw, abs(dc - cr))) * (1.0 - smoothstep(0.6, 1.3, uClick.z)) * step(0.0, uClick.z);
      float m = max(inside, wave);
      vec3 col = ascii;
      if (m > 0.001) {
        float k = d / max(R, 1.0);
        vec2 suv = (uLupa.xy + dl * mix(0.72, 1.0, k * k)) / uRes;
        if (wave > inside) suv = fc / uRes;
        vec3 s = textureLod(uScene, suv, 0.0).rgb;
        s = s * 1.35 / (1.0 + s * 0.35);
        s = mix(s, s * vec3(1.04, 0.98, 0.9), 0.5);
        col = mix(ascii, s, m);
      }
      // borde de la lupa: una banda donde los glifos todavía están "compilando"
      float band = smoothstep(R + 18.0 * uDpr, R, d) * smoothstep(R - 4.0 * uDpr, R, d) * uLupa.w;
      if (band > 0.01) {
        // cambia 3 veces por segundo como mucho (antes 9-18 Hz)
        float rg = 26.0 + floor(h12(vec2(ci) + floor(uTime * 3.0)) * 20.0);
        float ra = texture(uAtlas, vec2((rg + lp.x) / uAtlasN, 1.0 - lp.y)).r;
        col = mix(col, bg + uAcc * ra * 1.1, band * step(0.35, h12(vec2(ci) * 1.7 + floor(uTime * 2.0))));
      }
      float ring = (1.0 - smoothstep(0.0, 1.2 * uDpr, abs(d - R))) * uLupa.w;
      col = mix(col, uAcc, ring * 0.9);
      // viñeta
      vec2 q = fc / uRes - 0.5;
      col *= 1.0 - dot(q, q) * 0.55;
      col += (h12(fc + fract(uTime * 13.7) * 811.0) - 0.5) * 0.022;
      o = vec4(max(uHue * col, 0.0), 1.0);
    }`;

  // Compilación en paralelo (KHR_parallel_shader_compile): se mandan a compilar y linkear todos los programas sin
  // preguntar el estado (preguntar bloquea hasta que terminan); se espera COMPLETION_STATUS_KHR cuadro a cuadro
  // mientras baja ba.bin, y recién ahí se leen los errores y los uniforms.
  function startProgs(list) {
    const out = {};
    for (const k in list) {
      const [vs, fs] = list[k], p = gl.createProgram(), sh = [];
      for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
        const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s); sh.push([s, src]);
      }
      gl.linkProgram(p);
      out[k] = { p, sh };
    }
    return out;
  }
  async function finishProgs(pend) {
    const ext = gl.getExtension("KHR_parallel_shader_compile");
    if (ext) {
      const t0 = performance.now();
      for (const k in pend) {
        while (!gl.getProgramParameter(pend[k].p, ext.COMPLETION_STATUS_KHR) && performance.now() - t0 < 20000) {
          await new Promise((r) => requestAnimationFrame(() => r()));
          if (failed) return null;
        }
      }
    }
    const P = {};
    for (const k in pend) {
      const { p, sh } = pend[k];
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
        let log = gl.getProgramInfoLog(p);
        for (const [s, src] of sh) if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) log += "\n" + gl.getShaderInfoLog(s) + "\n" + src.split("\n").map((l, i) => i + 1 + ": " + l).join("\n");
        throw new Error(log);
      }
      for (const [s] of sh) { gl.detachShader(p, s); gl.deleteShader(s); }
      const u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
      for (let i = 0; i < n; i++) { const info = gl.getActiveUniform(p, i); u[info.name.replace(/\[0\]$/, "")] = gl.getUniformLocation(p, info.name); }
      P[k] = { p, u };
    }
    return P;
  }
  let P = null;   // se compilan en el arranque (boot), no al cargar la página
  // trabajo largo del hilo principal en tramos de ~8 ms (parseo, geometría, índices): no bloquea la página
  const yieldNow = () => (window.scheduler && typeof scheduler.yield === "function") ? scheduler.yield() : new Promise((r) => setTimeout(r, 0));
  let sliceT = 0;
  const sliceStart = () => { sliceT = performance.now(); };
  const sliceOver = () => performance.now() - sliceT > 8;
  async function slice() { await yieldNow(); sliceT = performance.now(); }

  // ====================================================================================================
  // Datos: assets/fondo/ba.bin (gzip) → edificios, calles, calzadas, semáforos, nombres, agua
  // ====================================================================================================
  async function loadData() {
    const r = await fetch(CFG.src);
    if (!r.ok) throw new Error("ba.bin: HTTP " + r.status);
    let ab = await r.arrayBuffer();
    let u8 = new Uint8Array(ab);
    if (u8[0] === 0x1f && u8[1] === 0x8b) {
      ab = await new Response(new Blob([ab]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
    }
    const dv = new DataView(ab); let o = 4;
    const U8 = () => dv.getUint8(o++);
    const U16 = () => { const v = dv.getUint16(o, true); o += 2; return v; };
    const I16 = () => { const v = dv.getInt16(o, true); o += 2; return v; };
    const U32 = () => { const v = dv.getUint32(o, true); o += 4; return v; };
    const dec = new TextDecoder();
    const STR = (n) => { const s = dec.decode(new Uint8Array(ab, o, n)); o += n; return s; };
    const PTS = (n) => { const a = new Float32Array(n * 2); let x = 0, y = 0;
      for (let i = 0; i < n; i++) { const dx = I16(), dy = I16(); x = i ? x + dx : dx; y = i ? y + dy : dy; a[i * 2] = x / 4; a[i * 2 + 1] = y / 4; } return a; };
    const D = { blds: [], names: [], ways: [], cws: [], sigs: null, labels: [], water: [] };
    const nb = U32();
    sliceStart();
    for (let i = 0; i < nb; i++) { const n = U8(), h = U16() / 10, mh = U16() / 10, src = U8(); D.blds.push({ pts: PTS(n), h, mh, src }); if ((i & 63) === 63 && sliceOver()) await slice(); }
    const nn = U16(); for (let i = 0; i < nn; i++) D.names.push(STR(U8()));
    const nw = U16();
    for (let i = 0; i < nw; i++) {
      const cls = U8(), name = U16(), n = U16(), pts = PTS(n);
      const cum = new Float32Array(n); for (let k = 1; k < n; k++) cum[k] = cum[k - 1] + Math.hypot(pts[k * 2] - pts[k * 2 - 2], pts[k * 2 + 1] - pts[k * 2 - 1]);
      D.ways.push({ cls, name: name === 65535 ? null : D.names[name], pts, cum, L: cum[n - 1] });
      if ((i & 63) === 63 && sliceOver()) await slice();
    }
    const nc = U16();
    for (let i = 0; i < nc; i++) {
      const way = U16(), dir = U8(), lanes = U8(), two = U8(), nn2 = U8(), ns = U8();
      const next = []; for (let k = 0; k < nn2; k++) next.push([U16(), U16() / 4]);
      const stops = []; for (let k = 0; k < ns; k++) stops.push([U16() / 4, U16(), U8()]);
      D.cws.push({ way, dir, lanes, two, next, stops, L: D.ways[way].L, cls: D.ways[way].cls });
      if ((i & 127) === 127 && sliceOver()) await slice();
    }
    const ns = U16(); D.sigs = new Float32Array(ns * 2); for (let i = 0; i < ns; i++) { D.sigs[i * 2] = I16() / 4; D.sigs[i * 2 + 1] = I16() / 4; }
    const nl = U16(); for (let i = 0; i < nl; i++) { const x = I16() / 4, y = I16() / 4, n = U8(); D.labels.push({ x, y, t: STR(n) }); }
    const nwa = U16(); for (let i = 0; i < nwa; i++) D.water.push(PTS(U16()));
    return D;
  }

  // triangulación por recorte de orejas (polígonos simples, antihorarios)
  function earcut(P, n) {
    const idx = []; for (let i = 0; i < n; i++) idx.push(i);
    let area = 0; for (let i = 0; i < n; i++) { const j = (i + 1) % n; area += P[i * 2] * P[j * 2 + 1] - P[j * 2] * P[i * 2 + 1]; }
    if (area < 0) idx.reverse();
    const out = []; let guard = 0;
    const X = (i) => P[i * 2], Y = (i) => P[i * 2 + 1];
    while (idx.length > 3 && guard++ < 4000) {
      let cut = false;
      for (let i = 0; i < idx.length; i++) {
        const a = idx[(i + idx.length - 1) % idx.length], b = idx[i], c = idx[(i + 1) % idx.length];
        const cr = (X(b) - X(a)) * (Y(c) - Y(a)) - (Y(b) - Y(a)) * (X(c) - X(a));
        if (cr <= 1e-7) continue;
        let ok = true;
        for (const p of idx) {
          if (p === a || p === b || p === c) continue;
          const px = X(p), py = Y(p);
          const d1 = (X(b) - X(a)) * (py - Y(a)) - (Y(b) - Y(a)) * (px - X(a));
          const d2 = (X(c) - X(b)) * (py - Y(b)) - (Y(c) - Y(b)) * (px - X(b));
          const d3 = (X(a) - X(c)) * (py - Y(c)) - (Y(a) - Y(c)) * (px - X(c));
          if (d1 >= 0 && d2 >= 0 && d3 >= 0) { ok = false; break; }
        }
        if (ok) { out.push(a, b, c); idx.splice(i, 1); cut = true; break; }
      }
      if (!cut) break;
    }
    for (let i = 1; i < idx.length - 1; i++) out.push(idx[0], idx[i], idx[i + 1]);
    return out;
  }

  // ====================================================================================================
  // Geometría
  // ====================================================================================================
  function vao(attrs, index) {
    const v = gl.createVertexArray(); gl.bindVertexArray(v);
    for (const a of attrs) {
      const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, a.data, a.usage || gl.STATIC_DRAW);
      for (const f of a.fields) { gl.enableVertexAttribArray(f.loc); gl.vertexAttribPointer(f.loc, f.size, gl.FLOAT, false, a.stride * 4, f.off * 4); if (a.div) gl.vertexAttribDivisor(f.loc, a.div); }
      a.buf = b;
    }
    if (index) { const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW); }
    gl.bindVertexArray(null); return v;
  }

  async function buildCity(D) {
    D.blds[MINE].mine = true;
    sliceStart();
    let blds = D.blds;
    if (MOBILE) blds = blds.filter((b) => { const x = b.pts[0], y = b.pts[1]; return Math.hypot(x - 150, y) < 1500 && (b.h > 12 || Math.hypot(x, y) < 900); });
    let nv = 0, ni = 0, nl = 0;
    for (const b of blds) { const n = b.pts.length / 2; nv += n * 4 + n; ni += n * 6 + (n - 2) * 3; nl += n * 6; }
    nv += 4 * 4 + 5 + 4; ni += 4 * 6 + 12 + 6;   // obelisco
    const V = new Float32Array(nv * 12), I = new Uint32Array(ni), LI = new Uint32Array(nl);
    let v = 0, ii = 0, li = 0, curMine = 0, mine = null;
    const put = (x, y, hf, u, h, mh, seed, dist, nx, nz, kind) => {
      const o = v * 12; V[o] = x; V[o + 1] = y; V[o + 2] = hf; V[o + 3] = u; V[o + 4] = h; V[o + 5] = mh; V[o + 6] = seed; V[o + 7] = dist;
      V[o + 8] = nx; V[o + 9] = nz; V[o + 10] = kind; V[o + 11] = curMine; return v++;
    };
    const tall = [];
    for (let bi = 0; bi < blds.length; bi++) {
      const b = blds[bi], P = b.pts, n = P.length / 2;
      let cx = 0, cy = 0; for (let i = 0; i < n; i++) { cx += P[i * 2]; cy += P[i * 2 + 1]; } cx /= n; cy /= n;
      b.cx = cx; b.cy = cy;
      curMine = b.mine ? 1 : 0; if (b.mine) mine = b;
      const dist = Math.hypot(cx, cy) + ((bi * 7919) % 97) * 0.6;
      const seed = ((bi * 2654435761) >>> 0) / 4294967296;
      let u = 0;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n, ax = P[i * 2], ay = P[i * 2 + 1], bx = P[j * 2], by = P[j * 2 + 1];
        const L = Math.hypot(bx - ax, by - ay) || 1e-3;
        const nx = (by - ay) / L, nz = (bx - ax) / L;   // normal hacia afuera (polígono antihorario), en mundo (x, -norte)
        const b0 = put(ax, ay, 0, u, b.h, b.mh, seed, dist, nx, nz, 0), b1 = put(bx, by, 0, u + L, b.h, b.mh, seed, dist, nx, nz, 0);
        const t0 = put(ax, ay, 1, u, b.h, b.mh, seed, dist, nx, nz, 0), t1 = put(bx, by, 1, u + L, b.h, b.mh, seed, dist, nx, nz, 0);
        I[ii++] = b0; I[ii++] = b1; I[ii++] = t1; I[ii++] = b0; I[ii++] = t1; I[ii++] = t0;
        LI[li++] = b0; LI[li++] = t0; LI[li++] = t0; LI[li++] = t1; LI[li++] = b0; LI[li++] = b1;
        u += L;
      }
      const r0 = v; for (let i = 0; i < n; i++) put(P[i * 2], P[i * 2 + 1], 1, 0, b.h, b.mh, seed, dist, 0, 0, 1);
      const tri = earcut(P, n); for (const t of tri) I[ii++] = r0 + t;
      tall.push(b);
      if ((bi & 31) === 31 && sliceOver()) await slice();
    }
    curMine = 0;
    // Obelisco: 6,8 m de lado en la base, 3,5 m arriba, 63,5 m de fuste + piramidión hasta 67,5 m
    const OB = -1000, base = 3.4, top = 1.75, H = 63.5;
    const corners = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
    for (let i = 0; i < 4; i++) {
      const a = corners[i], c = corners[(i + 1) % 4];
      const nx = (a[0] + c[0]) / 2, ny = (a[1] + c[1]) / 2;
      const b0 = put(a[0] * base, a[1] * base, 0, 0, H, 0, 0.5, OB, nx, -ny, 2), b1 = put(c[0] * base, c[1] * base, 0, 0, H, 0, 0.5, OB, nx, -ny, 2);
      const t0 = put(a[0] * top, a[1] * top, 1, 0, H, 0, 0.5, OB, nx, -ny, 2), t1 = put(c[0] * top, c[1] * top, 1, 0, H, 0, 0.5, OB, nx, -ny, 2);
      I[ii++] = b0; I[ii++] = b1; I[ii++] = t1; I[ii++] = b0; I[ii++] = t1; I[ii++] = t0;
    }
    const apex = put(0, 0, 1, 0, 67.5, 0, 0.5, OB, 0, 0, 2);
    const tq = []; for (let i = 0; i < 4; i++) tq.push(put(corners[i][0] * top, corners[i][1] * top, 1, 0, H, 0, 0.5, OB, corners[i][0], -corners[i][1], 2));
    for (let i = 0; i < 4; i++) { I[ii++] = tq[i]; I[ii++] = tq[(i + 1) % 4]; I[ii++] = apex; }
    const geo = vao([{ data: V.subarray(0, v * 12), stride: 12, fields: [{ loc: 0, size: 4, off: 0 }, { loc: 1, size: 4, off: 4 }, { loc: 2, size: 4, off: 8 }] }], I.subarray(0, ii));
    // aristas: mismo buffer de vértices, otro índice
    gl.bindVertexArray(geo); const tb = gl.getParameter(gl.ELEMENT_ARRAY_BUFFER_BINDING); const lb = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, lb); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, LI, gl.STATIC_DRAW); gl.bindVertexArray(null);
    tall.sort((a, b) => b.h - a.h);
    return { geo, nTri: ii, lineBuf: lb, nLine: li, triBuf: tb, blds, tall, mine };
  }

  function buildGround(D) {
    // suelo
    const S = 9000;
    const ground = vao([{ data: new Float32Array([-S, -S, 0, 0, 0, 0, S, -S, 0, 0, 0, 0, S, S, 0, 0, 0, 0, -S, S, 0, 0, 0, 0]), stride: 6,
      fields: [{ loc: 0, size: 4, off: 0 }, { loc: 1, size: 2, off: 4 }] }], new Uint32Array([0, 1, 2, 0, 2, 3]));
    // calles: cintas con el ancho de sus carriles
    const lanesOf = new Float32Array(D.ways.length);
    for (const c of D.cws) lanesOf[c.way] += c.lanes;
    const verts = [], idx = [];
    D.ways.forEach((w, wi) => {
      const n = w.pts.length / 2; if (n < 2) return;
      const half = Math.max(2.6, lanesOf[wi] * 3.3 / 2 + 0.6);
      const base = verts.length / 6;
      for (let k = 0; k < n; k++) {
        const a = Math.max(0, k - 1), b = Math.min(n - 1, k + 1);
        let dx = w.pts[b * 2] - w.pts[a * 2], dy = w.pts[b * 2 + 1] - w.pts[a * 2 + 1]; const L = Math.hypot(dx, dy) || 1; dx /= L; dy /= L;
        const x = w.pts[k * 2], y = w.pts[k * 2 + 1];
        verts.push(x + dy * half, -(y - dx * half), w.cum[k], 1, w.cls, half, x - dy * half, -(y + dx * half), w.cum[k], -1, w.cls, half);
        if (k) idx.push(base + k * 2 - 2, base + k * 2 - 1, base + k * 2, base + k * 2 - 1, base + k * 2 + 1, base + k * 2);
      }
    });
    const roads = vao([{ data: new Float32Array(verts), stride: 6, fields: [{ loc: 0, size: 4, off: 0 }, { loc: 1, size: 2, off: 4 }] }], new Uint32Array(idx));
    // agua
    const wv = [], wi = [];
    for (const P of D.water) {
      const n = P.length / 2, b = wv.length / 6;
      for (let i = 0; i < n; i++) wv.push(P[i * 2], -P[i * 2 + 1], 0, 0, 0, 0);
      for (const t of earcut(P, n)) wi.push(b + t);
    }
    const water = vao([{ data: new Float32Array(wv), stride: 6, fields: [{ loc: 0, size: 4, off: 0 }, { loc: 1, size: 2, off: 4 }] }], new Uint32Array(wi));
    return { ground, roads, nRoad: idx.length, water, nWater: wi.length };
  }

  // ====================================================================================================
  // Tránsito: seguimiento vehicular sobre el grafo real de calzadas + semáforos de OSM
  // ====================================================================================================
  function makeTraffic(D, N) {
    const CW = D.cws, W = D.ways;
    const V0 = [5, 8.5, 11, 13, 15.5, 19];
    const CLW = [0.3, 0.55, 1.0, 2.2, 4.5, 7.0];
    // probabilidad de seguir derecho: elegir el "siguiente" más alineado
    const tmp = { x: 0, y: 0, dx: 0, dy: 0 };
    function locate(ci, s, lane, out) {
      const c = CW[ci], w = W[c.way], P = w.pts, S = w.cum;
      let ss = c.dir ? w.L - s : s; ss = Math.min(Math.max(ss, 0), w.L);
      let lo = 0, hi = S.length - 1;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (S[m] <= ss) lo = m; else hi = m; }
      const t = (ss - S[lo]) / ((S[hi] - S[lo]) || 1);
      const ax = P[lo * 2], ay = P[lo * 2 + 1], bx = P[hi * 2], by = P[hi * 2 + 1];
      let dx = bx - ax, dy = by - ay; const L = Math.hypot(dx, dy) || 1; dx /= L; dy /= L;
      if (c.dir) { dx = -dx; dy = -dy; }
      const off = c.two ? (lane + 0.5) * 3.3 : (lane - (c.lanes - 1) / 2) * 3.3;
      out.x = ax + (bx - ax) * t + dy * off; out.y = ay + (by - ay) * t - dx * off; out.dx = dx; out.dy = dy;
    }
    for (let ci = 0; ci < CW.length; ci++) {
      const c = CW[ci];
      locate(ci, c.L - 0.5, 0, tmp); const ex = tmp.dx, ey = tmp.dy;
      let best = -1, bd = -2;
      c.next.forEach(([cj, s0], k) => { locate(cj, s0 + 0.5, 0, tmp); const d = tmp.dx * ex + tmp.dy * ey; if (d > bd) { bd = d; best = k; } });
      c.straight = best;
    }
    const wsum = []; let acc = 0;
    CW.forEach((c) => { acc += c.L * c.lanes * CLW[c.cls]; wsum.push(acc); });
    const pickCw = () => { const r = Math.random() * acc; let lo = 0, hi = wsum.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (wsum[m] < r) lo = m + 1; else hi = m; } return lo; };

    const cw = new Int32Array(N), lane = new Uint8Array(N), s = new Float32Array(N), v = new Float32Array(N), v0 = new Float32Array(N), age = new Float32Array(N);
    const haz = new Uint8Array(N), seed = new Float32Array(N), key = new Float64Array(N);
    const order = Array.from({ length: N }, (_, i) => i);
    const inst = new Float32Array(N * 8);
    function spawn(i, anywhere) {
      const c = pickCw(); cw[i] = c; lane[i] = Math.floor(Math.random() * CW[c].lanes);
      s[i] = anywhere ? Math.random() * CW[c].L : 0; v0[i] = V0[CW[c].cls] * (0.82 + Math.random() * 0.36); v[i] = v0[i] * Math.random();
      age[i] = anywhere ? 5 : 0; seed[i] = Math.random();
    }
    for (let i = 0; i < N; i++) spawn(i, true);

    // semáforos: ciclo de 44 s simulados con onda verde aproximada según la posición
    const NS = D.sigs.length / 2, sigOff = new Float32Array(NS), sigState = new Float32Array(NS);
    const C = 44;
    for (let k = 0; k < NS; k++) sigOff[k] = ((D.sigs[k * 2] * 0.35 - D.sigs[k * 2 + 1] * 0.9) / 12 % C + C) % C;
    const light = (si, g, T) => { let ph = ((T + sigOff[si]) % C) / C; if (g) ph = (ph + 0.5) % 1; return ph < 0.44 ? 0 : ph < 0.5 ? 1 : 2; };

    // "le llevamos tráfico": un destino (tu edificio) que atrae a los autos. bias 0..1: en cada esquina doblan hacia él
    // y una parte de los autos lejanos reaparece en las calles de alrededor (con fundido).
    let tgtX = 0, tgtY = 0, bias = 0, nearNow = 0, respawnAcc = 0;
    const endD = new Float32Array(CW.length), nearCw = [];
    function setTarget(x, y) {
      tgtX = x; tgtY = y; nearCw.length = 0;
      CW.forEach((c, ci) => {
        locate(ci, c.L, 0, tmp); endD[ci] = Math.hypot(tmp.x - x, tmp.y - y);
        locate(ci, c.L * 0.5, 0, tmp); if (Math.hypot(tmp.x - x, tmp.y - y) < 260 && c.cls >= 1) nearCw.push(ci);
      });
    }

    let T = 0, stopped = 0, vmean = 0, held = 0;
    const stats = { get cars() { return N; }, get stopped() { return stopped; }, get vmean() { return vmean; }, get near() { return nearNow; }, get held() { return held; }, sigs: NS, active: N };

    function step(dt, block, active) {
      T += dt;
      stats.active = active;
      for (let k = 0; k < NS; k++) sigState[k] = light(k, 0, T);
      for (let i = 0; i < N; i++) key[i] = (cw[i] * 8 + lane[i]) * 1e5 + s[i];
      order.sort((a, b) => key[a] - key[b]);
      let st = 0, vs = 0, hz = 0;
      for (let k = 0; k < N; k++) {
        const i = order[k];
        if (i >= active) { age[i] = 0; continue; }
        const c = CW[cw[i]];
        let gap = 1e9;
        if (k + 1 < N) { const j = order[k + 1]; if (j < active && cw[j] === cw[i] && lane[j] === lane[i]) gap = s[j] - s[i] - 6.5; }
        for (const [ss, si, g] of c.stops) {
          if (ss < s[i] - 0.5) continue;
          if (ss - s[i] > 160) break;
          const L = light(si, g, T);
          if (L === 2 || (L === 1 && ss - s[i] > v[i] * v[i] / 10 + 3)) gap = Math.min(gap, ss - s[i]);
          break;
        }
        haz[i] = 0;
        if (block && block(i)) { gap = Math.min(gap, 1.0); haz[i] = 1; hz++; }
        const vSafe = Math.sqrt(Math.max(0, 2 * 4.2 * (gap - 1.0)));
        const vDes = Math.min(v0[i], vSafe);
        const dv = vDes - v[i];
        v[i] += dv > 0 ? Math.min(dv, 2.8 * dt) : Math.max(dv, -11 * dt);
        if (v[i] < 0) v[i] = 0;
        s[i] += v[i] * dt; age[i] += dt;
        if (s[i] >= c.L) {
          const over = s[i] - c.L;
          if (c.next.length) {
            let k2 = Math.random() < 0.72 && c.straight >= 0 ? c.straight : Math.floor(Math.random() * c.next.length);
            if (bias > 0 && Math.random() < bias * 0.75) { let bd = 1e9; c.next.forEach(([nc], k) => { if (endD[nc] < bd) { bd = endD[nc]; k2 = k; } }); }
            const [nc, s0] = c.next[k2];
            cw[i] = nc; s[i] = s0 + over; lane[i] = Math.min(lane[i], CW[nc].lanes - 1);
            v0[i] = V0[CW[nc].cls] * (0.82 + seed[i] * 0.36);
          } else spawn(i, false);
        }
        if (v[i] < 0.6) st++;
        vs += v[i];
      }
      stopped = st; vmean = vs / Math.max(1, active); held = hz;
      // reaparecen cerca del destino, hasta un tope (para que no se arme un tapón)
      if (bias > 0.01 && nearCw.length && nearNow < 140 + 260 * bias) {
        respawnAcc += bias * active * dt * 0.02;
        while (respawnAcc >= 1) {
          respawnAcc -= 1;
          const i = Math.floor(Math.random() * active);
          locate(cw[i], s[i], lane[i], tmp);
          if (Math.hypot(tmp.x - tgtX, tmp.y - tgtY) < 600) continue;
          const c = nearCw[Math.floor(Math.random() * nearCw.length)];
          cw[i] = c; lane[i] = Math.floor(Math.random() * CW[c].lanes); s[i] = Math.random() * CW[c].L * 0.6;
          v0[i] = V0[CW[c].cls] * (0.82 + seed[i] * 0.36); v[i] = v0[i] * 0.5; age[i] = 0;
        }
      } else respawnAcc = 0;
    }
    function fill() {
      let nn = 0;
      for (let i = 0; i < N; i++) {
        locate(cw[i], s[i], lane[i], tmp);
        if (i < stats.active && Math.abs(tmp.x - tgtX) < 260 && Math.abs(tmp.y - tgtY) < 260) nn++;
        const o = i * 8;
        inst[o] = tmp.x; inst[o + 1] = -tmp.y; inst[o + 2] = tmp.dx; inst[o + 3] = -tmp.dy;
        inst[o + 4] = v[i]; inst[o + 5] = i < stats.active ? Math.min(1, age[i] / 1.2) : 0; inst[o + 6] = haz[i]; inst[o + 7] = seed[i];
      }
      nearNow = nn;
      return inst;
    }
    return { step, fill, stats, sigState, inst, N, setTarget, get T() { return T; }, get bias() { return bias; }, set bias(b) { bias = b; } };
  }

  // ====================================================================================================
  // Cámara
  // ====================================================================================================
  const M4 = {
    // el último argumento (opcional) es la matriz de salida: el cuadro reusa las suyas y no genera basura
    persp(fy, asp, n, f, sx, sy, r = new Float32Array(16)) {
      const t = 1 / Math.tan(fy / 2); r.fill(0);
      r[0] = t / asp; r[5] = t; r[10] = (f + n) / (n - f); r[11] = -1; r[14] = 2 * f * n / (n - f);
      r[8] = -sx; r[9] = -sy; return r;
    },
    look(e, c, up = [0, 1, 0], r = new Float32Array(16)) {
      let zx = e[0] - c[0], zy = e[1] - c[1], zz = e[2] - c[2]; let l = Math.hypot(zx, zy, zz); zx /= l; zy /= l; zz /= l;
      let xx = up[1] * zz - up[2] * zy, xy = up[2] * zx - up[0] * zz, xz = up[0] * zy - up[1] * zx; l = Math.hypot(xx, xy, xz); xx /= l; xy /= l; xz /= l;
      const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
      r[0] = xx; r[1] = yx; r[2] = zx; r[3] = 0; r[4] = xy; r[5] = yy; r[6] = zy; r[7] = 0; r[8] = xz; r[9] = yz; r[10] = zz; r[11] = 0;
      r[12] = -(xx * e[0] + xy * e[1] + xz * e[2]); r[13] = -(yx * e[0] + yy * e[1] + yz * e[2]); r[14] = -(zx * e[0] + zy * e[1] + zz * e[2]); r[15] = 1;
      return r;
    },
    mul(a, b, r = new Float32Array(16)) { for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k]; r[i * 4 + j] = s; } return r; },
    inv(m, r = new Float32Array(16)) {
      const a = m;
      const b00 = a[0] * a[5] - a[1] * a[4], b01 = a[0] * a[6] - a[2] * a[4], b02 = a[0] * a[7] - a[3] * a[4], b03 = a[1] * a[6] - a[2] * a[5];
      const b04 = a[1] * a[7] - a[3] * a[5], b05 = a[2] * a[7] - a[3] * a[6], b06 = a[8] * a[13] - a[9] * a[12], b07 = a[8] * a[14] - a[10] * a[12];
      const b08 = a[8] * a[15] - a[11] * a[12], b09 = a[9] * a[14] - a[10] * a[13], b10 = a[9] * a[15] - a[11] * a[13], b11 = a[10] * a[15] - a[11] * a[14];
      const d = 1 / (b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06);
      r[0] = (a[5] * b11 - a[6] * b10 + a[7] * b09) * d; r[1] = (a[2] * b10 - a[1] * b11 - a[3] * b09) * d; r[2] = (a[13] * b05 - a[14] * b04 + a[15] * b03) * d; r[3] = (a[10] * b04 - a[9] * b05 - a[11] * b03) * d;
      r[4] = (a[6] * b08 - a[4] * b11 - a[7] * b07) * d; r[5] = (a[0] * b11 - a[2] * b08 + a[3] * b07) * d; r[6] = (a[14] * b02 - a[12] * b05 - a[15] * b01) * d; r[7] = (a[8] * b05 - a[10] * b02 + a[11] * b01) * d;
      r[8] = (a[4] * b10 - a[5] * b08 + a[7] * b06) * d; r[9] = (a[1] * b08 - a[0] * b10 - a[3] * b06) * d; r[10] = (a[12] * b04 - a[13] * b02 + a[15] * b00) * d; r[11] = (a[9] * b02 - a[8] * b04 - a[11] * b00) * d;
      r[12] = (a[5] * b07 - a[4] * b09 - a[6] * b06) * d; r[13] = (a[0] * b09 - a[1] * b07 + a[2] * b06) * d; r[14] = (a[13] * b01 - a[12] * b03 - a[14] * b00) * d; r[15] = (a[8] * b03 - a[9] * b01 + a[10] * b00) * d;
      return r;
    },
  };
  // "Tu edificio": el protagonista de la historia. Un edificio real frente a la 9 de Julio, sobre Cerrito entre
  // Viamonte y Av. Córdoba (66,8 m, altura de OSM). Índice en assets/ba.bin; centro en (-96,6 E, 409,7 N).
  const MINE = 165, MX = -96.6, MZ = -409.7;
  // recorrido: [p, posición, objetivo] (x = este, y = alto, z = −norte)
  const KEYS = [
    [0.00, [4, 270, 830], [-4, -40, -250]],      // 1 · la ciudad viva: la 9 de Julio desde el aire, mirando al norte
    [0.26, [12, 50, -262], [-97, 34, -410]],    // 2 · baja hasta tu edificio, apagado, desde la mitad de la avenida
    [0.49, [250, 360, -60], [-97, 18, -410]],    // 3 · lo construimos: se desarma en su estructura
    [0.61, [150, 820, 40], [-50, 0, -330]],      // 3 · sube sin perderlo de vista mientras la ciudad se desarma
    [0.72, [240, 1350, 270], [240, 0, -110]],    // 3b · plano casi cenital
    [1.00, [430, 290, -150], [-97, 26, -410]],   // 4 · lo hacemos crecer: el tránsito va hacia él, todo encendido
  ];
  const cr = (p0, p1, p2, p3, t) => { const t2 = t * t, t3 = t2 * t; return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3); };
  function camAt(p) {
    let k = 0; while (k < KEYS.length - 2 && p > KEYS[k + 1][0]) k++;
    let t = (p - KEYS[k][0]) / (KEYS[k + 1][0] - KEYS[k][0]); t = Math.min(1, Math.max(0, t)); t = t * t * (3 - 2 * t);
    const g = (i) => KEYS[Math.max(0, Math.min(KEYS.length - 1, i))];
    const out = [[], []];
    for (const w of [1, 2]) for (let c = 0; c < 3; c++) out[w - 1][c] = cr(g(k - 1)[w][c], g(k)[w][c], g(k + 1)[w][c], g(k + 2)[w][c], t);
    return out;
  }
  const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

  // ====================================================================================================
  // Atlas de glifos (JetBrains Mono, la mono de la agency, en un canvas 2D)
  // JetBrains Mono (subconjunto de assets/fonts) no trae "●" ni "≈": el semáforo usa "•" (sí está) y el agua
  // "~" y "=" para que todo el atlas salga de la misma fuente.
  // ====================================================================================================
  const RAMP = " .·:-=+*xo%#@";               // 0..12
  const ATLAS = RAMP + "|/-\\_" + "><^v" + "~=" + "o•" + "{}[]();=*/+01<>!?#&$" + "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789ÁÉÍÓÚÑÜ.,-:'°mh=+/()·";
  const LABEL0 = 46;
  const labelIdx = new Map(); for (let i = LABEL0; i < ATLAS.length; i++) if (!labelIdx.has(ATLAS[i])) labelIdx.set(ATLAS[i], i);
  const UNDER = ATLAS.indexOf("_");   // el "_" del rótulo editable (no es un carácter válido para el nombre)
  let atlasTex = null;   // se crea en el arranque
  let atlasCanvas = null;
  function buildAtlas(cw, ch) {
    const c = atlasCanvas = document.createElement("canvas"); c.width = cw * ATLAS.length; c.height = ch;
    const x = c.getContext("2d");
    const fs = Math.min(cw / 0.6, ch * 0.86);
    x.fillStyle = "#000"; x.fillRect(0, 0, c.width, c.height);
    x.fillStyle = "#fff"; x.textAlign = "center"; x.textBaseline = "middle";
    x.font = `400 ${fs}px "JetBrains Mono", ui-monospace, Consolas, monospace`;
    for (let i = 0; i < ATLAS.length; i++) x.fillText(ATLAS[i], i * cw + cw / 2, ch * 0.54);
    if (!atlasTex) atlasTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, atlasTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  // ====================================================================================================
  // Framebuffers
  // ====================================================================================================
  function tex(w, h, filter, fmt = gl.RGBA8, f2 = gl.RGBA) {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, fmt, w, h, 0, f2, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter === gl.LINEAR_MIPMAP_LINEAR ? gl.LINEAR : filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }
  const R = { W: 0, H: 0, dpr: 1, sw: 0, sh: 0, cols: 0, rows: 0, cpx: 0, cpy: 0, scale: 1 };
  let sceneFB, sceneCol, sceneND, sceneDepth, cellFB, cellTex, labTex, labBuf;
  // Calidad adaptativa: escalones de [DPR del pase final, escala de la escena]. Con el equipo que llega queda el
  // primero (DPR completo). Si no llega, baja primero el DPR (2 → 1,5 → 1,25) y recién después la escena (hasta 0,55).
  // Si después sobra, vuelve a subir de a un escalón (y si al subir vuelve a no llegar, espera cada vez más).
  const DPR0 = () => Math.min(devicePixelRatio || 1, MOBILE ? 1.5 : 2);
  let QL = [], qi = 0;
  function buildLevels() {
    const d0 = DPR0(), L = [];
    for (const d of [d0, 1.5, 1.25]) if (d <= d0 + 1e-3 && !L.some((l) => Math.abs(l.dpr - d) < 0.01)) L.push({ dpr: d, scale: 1 });
    const dl = L[L.length - 1].dpr;
    for (let k = 0.82; k >= 0.55; k *= 0.82) L.push({ dpr: dl, scale: k });
    QL = L; qi = Math.min(qi, QL.length - 1);
  }
  function resize() {
    if (!QL.length || Math.abs(QL[0].dpr - DPR0()) > 0.01) buildLevels();
    const dpr = HQ ? DPR0() : QL[qi].dpr;
    if (!HQ) R.scale = QL[qi].scale;
    const cssW = innerWidth, cssH = innerHeight;
    // celda: 7 × 13 px en escritorio, 8 × 14 en celular (más grande = menos trabajo y más legible)
    const cwCss = MOBILE ? 8 : 7, chCss = MOBILE ? 14 : 13;
    R.cpx = Math.round(cwCss * dpr); R.cpy = Math.round(chCss * dpr);
    R.W = Math.round(cssW * dpr); R.H = Math.round(cssH * dpr); R.dpr = dpr; R.cssW = cssW; R.cssH = cssH;
    cv.width = R.W; cv.height = R.H;
    R.cols = Math.ceil(R.W / R.cpx); R.rows = Math.ceil(R.H / R.cpy);
    allocScene();
    if (cellTex) { gl.deleteTexture(cellTex); gl.deleteTexture(labTex); gl.deleteFramebuffer(cellFB); }
    cellTex = tex(R.cols, R.rows, gl.LINEAR_MIPMAP_LINEAR);
    cellFB = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, cellFB); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, cellTex, 0);
    labTex = tex(R.cols, R.rows, gl.NEAREST, gl.R8, gl.RED); labBuf = new Uint8Array(R.cols * R.rows);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    buildAtlas(R.cpx, R.cpy);
  }
  function allocScene() {
    // la escena se dibuja a ~1 px CSS (o menos si el equipo no llega): los glifos no necesitan más
    const sc = R.scale * (MOBILE ? 0.85 : Math.min(1, 1.15 / R.dpr) * R.dpr);
    R.sw = Math.max(64, Math.round(R.cssW * sc)); R.sh = Math.max(64, Math.round(R.cssH * sc));
    if (sceneFB) { gl.deleteTexture(sceneCol); gl.deleteTexture(sceneND); gl.deleteRenderbuffer(sceneDepth); gl.deleteFramebuffer(sceneFB); }
    sceneCol = tex(R.sw, R.sh, gl.LINEAR_MIPMAP_LINEAR); sceneND = tex(R.sw, R.sh, gl.NEAREST);   // mipmaps: el halo del pase final
    sceneDepth = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, sceneDepth); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, R.sw, R.sh);
    sceneFB = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, sceneFB);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, sceneCol, 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, sceneND, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, sceneDepth);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  // ====================================================================================================
  // Tonos del fondo: la paleta del shader (bronce = el original)
  // ====================================================================================================
  const hx = (h) => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
  const TONES = {
    // marca: la paleta oficial de Norvale (sepia → bronce #8B6A3E → bronce claro #C9A877 → crema #F3EADC) sobre sepia muy oscuro.
    // Es el tono por defecto de la página (data-tone de .wall y agency.js).
    marca:     { pal: ["#4D3826", "#6E5234", "#8B6A3E", "#C9A877", "#F3EADC"], acc: "#C9A877", bg: "#120C08", tint: [1, 0.94, 0.86] },
    bronce:   { pal: ["#664D2B", "#8F6E40", "#B08A4F", "#EDB05A", "#F5F0E0"], acc: "#EDB05A", bg: "#0A0908", tint: [1, 0.92, 0.80] },
    sepia:     { pal: ["#4A3F33", "#6E5E4C", "#937F67", "#C4AC8A", "#F1E8D8"], acc: "#C9A77C", bg: "#0B0A09", tint: [1, 0.95, 0.88], hot: 0.85 },
    oliva:     { pal: ["#3A4024", "#555E33", "#6B7A3A", "#A9B860", "#EEF0D8"], acc: "#B5C26A", bg: "#090A07", tint: [0.93, 1, 0.82] },
    atardecer: { pal: ["#5A2A1E", "#8A3F2A", "#C2583C", "#F08A5D", "#FBE9D9"], acc: "#F08A5D", bg: "#0C0807", tint: [1, 0.85, 0.72], litMin: 0.32 },
    noche:     { pal: ["#1E2633", "#2E3B52", "#4A5F80", "#8FB0D9", "#E6EEF8"], acc: "#EDB05A", bg: "#05070A", tint: [0.80, 0.88, 1], litFix: 1, glow: 1.2 },
  };
  // vector: pal(15) acc(3) bg(3) tint(3) hot glow litMin litFix = 28
  function toneVec(name) {
    const t = TONES[name] || TONES.bronce, v = new Float32Array(28);
    t.pal.forEach((c, i) => v.set(hx(c), i * 3));
    v.set(hx(t.acc), 15); v.set(hx(t.bg), 18); v.set(t.tint, 21);
    v[24] = t.hot || 1; v[25] = t.glow || 1; v[26] = t.litMin || 0; v[27] = t.litFix || 0;
    return v;
  }
  const TINT0 = TONES.bronce.tint;
  let toneName = "bronce", toneCur = toneVec("bronce"), toneFrom = toneCur.slice(), toneTo = toneCur.slice(), toneT0 = -1e9;
  impl.setTone = (name) => {
    if (!TONES[name]) name = "bronce";
    if (name === toneName && toneT0 > -1e9) return;
    toneName = name; toneFrom = toneCur.slice(); toneTo = toneVec(name); toneT0 = performance.now();
    if (isStill() || !ready) { toneCur = toneTo.slice(); toneT0 = 0; }
    requestFrame();
  };
  function stepTone(now) {
    const k = Math.min(1, Math.max(0, (now - toneT0) / 1200)), e = k * k * (3 - 2 * k);
    for (let i = 0; i < 28; i++) toneCur[i] = toneFrom[i] + (toneTo[i] - toneFrom[i]) * e;
    return k < 1;
  }

  // ====================================================================================================
  // Estado de la página
  // ====================================================================================================
  const slateN = $("[data-ba-n]"), slateName = $("[data-ba-name]"), slateBar = $("[data-ba-bar]"), readEl = $("[data-ba-read]");
  const probe = $("[data-ba-probe]");
  let pTarget = 0, pNow = 0, curScrollY = 0, lastScrollY = 0, scrollVel = 0;
  const maxScroll = () => Math.max(1, document.documentElement.scrollHeight - innerHeight);

  // recorrido por tramos entre anclas: [y de scroll, p]
  let track = [[0, 0], [1, 1]], scenes = STORY.map((s) => ({ p: s.p, n: s.n, name: s.scene }));
  const quietEls = [...document.querySelectorAll(CFG.quiet)];
  let quietDoc = [];
  function measure() {
    const max = maxScroll(), sy = curScrollY = scrollY, h = innerHeight;
    const pts = [[0, 0]], sc = [];
    for (const el of document.querySelectorAll(CFG.anchors)) {
      const p = parseFloat(el.getAttribute("data-fondo-p"));
      if (!(p >= 0 && p <= 1)) continue;
      const r = el.getBoundingClientRect();
      if (!r.height && !r.width) continue;
      const y = Math.max(0, Math.min(max, r.top + sy - h * 0.5));
      const last = pts[pts.length - 1];
      if (y > last[0] + 1 && p >= last[1]) pts.push([y, p]);
      const name = el.getAttribute("data-fondo-name");
      if (name) sc.push({ p, n: el.getAttribute("data-fondo-n") || "", name });
    }
    const last = pts[pts.length - 1];
    if (max > last[0] + 1) pts.push([max, 1]); else last[1] = 1;
    track = pts;
    if (sc.length) scenes = sc.sort((a, b) => a.p - b.p);
    // zonas quietas: sus rectángulos en coordenadas de la página (cada cuadro solo les resta el scroll)
    quietDoc = [];
    for (const el of quietEls) {
      const r = el.getBoundingClientRect();
      if (r.width < 8 || r.height < 8) continue;
      quietDoc.push([r.left, r.top + sy, r.right, r.bottom + sy]);
    }
  }
  function readP() {
    const y = curScrollY; let p = 1;
    for (let i = 1; i < track.length; i++) {
      const a = track[i - 1], b = track[i];
      if (y <= b[0]) { p = a[1] + (b[1] - a[1]) * (y - a[0]) / Math.max(1, b[0] - a[0]); break; }
    }
    pTarget = Math.min(1, Math.max(0, p));
  }
  let measureReq = 0;
  function remeasure() {
    if (measureReq || !ready) return;   // antes de arrancar no hace falta: boot() mide
    measureReq = requestAnimationFrame(() => { measureReq = 0; measure(); readP(); requestFrame(); });
  }
  addEventListener("scroll", () => { curScrollY = scrollY; readP(); if (ready && isStill()) requestFrame(); }, { passive: true });
  if ("ResizeObserver" in window) new ResizeObserver(remeasure).observe(document.body);
  // la página avisa cuando mueve bloques sin cambiar el tamaño (Mostrar escritorio): se vuelven a medir las zonas quietas
  document.addEventListener("norvale:layout", remeasure);
  addEventListener("load", remeasure);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(remeasure);

  const mouse = { x: -1, y: -1, t: -1e9, ui: false };
  addEventListener("pointermove", (e) => {
    if (e.pointerType === "touch") return;
    mouse.x = e.clientX; mouse.y = e.clientY; mouse.t = performance.now();
    mouse.ui = !!(e.target && e.target.closest && e.target.closest(CFG.ui));
  }, { passive: true });
  root.addEventListener("mouseleave", () => { mouse.t = -1e9; });
  let click = { x: 0, y: 0, t: -10 };
  addEventListener("pointerdown", (e) => {
    if (!e.target || !e.target.closest || e.target.closest(CFG.ui)) return;
    playDown(e);
    if (isStill()) return;
    click = { x: e.clientX, y: e.clientY, t: performance.now() / 1000 };
    if (e.pointerType === "touch") { mouse.x = e.clientX; mouse.y = e.clientY; mouse.t = performance.now(); }
  }, { passive: true });

  // ---------- juego con la ciudad (todo decorativo; la interfaz siempre gana: CFG.ui) ----------
  // G · el Obelisco: 5 toques seguidos (menos de 1,5 s entre uno y otro) → evento "norvale:obelisco"
  // A · imán de visitas: mantener apretado sobre la ciudad lleva el tránsito a ese punto (re-apunta cada 300 ms)
  // C · tu edificio: hover (cada ~90 ms) para que agency.js sepa si se puede escribir el rótulo; "_" mientras tanto
  const pa = { x: 0, y: 0, ok: false, w: 1 }, pb = { x: 0, y: 0, ok: false, w: 1 }, pc = { x: 0, y: 0, ok: false, w: 1 };
  let obN = 0, obT = 0, hold = null, magnet = false, aimT = 0, aimDirty = false, mineHover = false, typing = false, caretFixed = false, hoverT = 0, lastMineA = 0;
  let ptrX = -1, ptrY = -1, liveCls = false;   // último punto conocido del mouse (no táctil)
  function mineLabelText() { return owner || (EN ? "YOUR SITE" : "TU WEB"); }
  // ---------- tu edificio en obra: baja a los cimientos y sube un piso por tramo de scroll ----------
  const BUILD0 = 0.40, BUILD1 = MOBILE ? 0.44 : 0.45, BUILD2 = MOBILE ? 0.51 : 0.56;   // sube mientras pasás por "Lo construimos.", con la ciudad sola (en celular termina antes de cruzarse con el texto)
  let mineFloor = null, mineTopK = 1;   // { f, n } mientras está en obra · alto actual (0-1) para el rótulo
  function mineFloors() { const mb = city && city.mine; return mb ? Math.max(8, Math.min(30, Math.round(mb.h / 3.2))) : 12; }
  function mineBuildK(p) {
    mineFloor = null;
    if (p < BUILD0 || p >= BUILD2) return (mineTopK = 1);
    if (p < BUILD1) return (mineTopK = Math.max(0.04, 1 - sstep(BUILD0, BUILD1 - 0.01, p)));
    const n = mineFloors(), x = (p - BUILD1) / (BUILD2 - BUILD1) * n, f = Math.min(n - 1, Math.floor(x));
    mineFloor = { f: f + 1, n };
    // el piso nuevo sube al final de su tramo: se ve aparecer de a uno
    return (mineTopK = Math.max(0.04, (f + sstep(0.5, 1, x - f)) / n));
  }
  function mineAt(x, y) {
    if (!ready || failed || !VP || !city || !city.mine || lastMineA < 0.3) return false;
    const mb = city.mine;
    if (!proj(mb.cx, mb.h + 5, -mb.cy, pa).ok || !proj(mb.cx, 0, -mb.cy, pb).ok) return false;
    const wTxt = (mineLabelText().length + 3) * R.cpx / R.dpr;
    // caja = rótulo + el edificio entero (todas las esquinas proyectadas, arriba y abajo): de cerca el edificio es ancho
    let x0 = Math.min(pa.x, pb.x) - 30, x1 = Math.max(pa.x + 8 + wTxt, pb.x + 30), y0 = pa.y - 18, y1 = Math.max(pb.y, pa.y + 18);
    const P = mb.pts || [];
    for (let i = 0; i + 1 < P.length; i += 2) {
      for (const hh of [0, mb.h]) {
        if (!proj(P[i], hh, -P[i + 1], pc).ok) continue;
        if (pc.x < x0) x0 = pc.x; if (pc.x > x1) x1 = pc.x; if (pc.y < y0) y0 = pc.y; if (pc.y > y1) y1 = pc.y;
      }
    }
    return x >= x0 && x <= x1 && y >= y0 && y <= y1;
  }
  function obeliskAt(x, y) {
    if (!ready || failed || !VP) return false;
    const g = groundAt(x, y);
    if (g && Math.hypot(g[0], g[1]) < 8) return true;
    if (!proj(0, 0, 0, pa).ok || !proj(0, 67.5, 0, pb).ok) return false;
    const dx = pb.x - pa.x, dy = pb.y - pa.y, L2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((x - pa.x) * dx + (y - pa.y) * dy) / L2));
    return Math.hypot(pa.x + dx * t - x, pa.y + dy * t - y) < 12;
  }
  function aimMagnet() {
    if (!hold || !traffic) return;
    const g = groundAt(hold.x, hold.y);
    if (g) traffic.setTarget(g[0], -g[1]);
    aimT = performance.now();
  }
  function playDown(e) {
    if (e.button > 0 || !ready || failed) return;
    const now = performance.now();
    if (obeliskAt(e.clientX, e.clientY)) {
      obN = now - obT < 1500 ? obN + 1 : 1; obT = now;
      if (obN >= 5) { obN = 0; proj(0, 40, 0, pa); document.dispatchEvent(new CustomEvent("norvale:obelisco", { detail: { x: pa.ok ? pa.x : e.clientX, y: pa.ok ? pa.y : e.clientY } })); }
      return;
    }
    // sin tránsito (reduced-motion o pausa) el imán no hace nada
    if (isStill() || !traffic) return;
    playUp();
    hold = { id: e.pointerId, x: e.clientX, y: e.clientY, timer: setTimeout(() => { if (!hold) return; magnet = true; aimMagnet(); requestFrame(); }, 220) };
  }
  function playUp() {
    if (hold) clearTimeout(hold.timer);
    hold = null;
    if (magnet) { magnet = false; if (traffic) traffic.setTarget(MX, -MZ); }
  }
  addEventListener("pointermove", (e) => {
    const now = performance.now();
    if (hold && e.pointerId === hold.id) { hold.x = e.clientX; hold.y = e.clientY; if (magnet && !aimDirty) { aimDirty = true; requestFrame(); } }   // se apunta en el cuadro, no en el evento
    if (e.pointerType === "touch") return;
    ptrX = e.clientX; ptrY = e.clientY;
    if (now - hoverT < 90) return;
    hoverT = now;
    const ui = mouse.ui;   // ya lo calculó el otro listener de pointermove (corre antes)
    const h = !ui && !overlayOpen() && mineAt(e.clientX, e.clientY);
    if (h !== mineHover) { mineHover = h; root.classList.toggle("fondo-mine", h); requestFrame(); }
    const live = ready && !failed && !isStill();
    if (live !== liveCls) { liveCls = live; root.classList.toggle("fondo-live", live); }
  }, { passive: true });
  addEventListener("pointerup", playUp, { passive: true });
  addEventListener("pointercancel", playUp, { passive: true });
  addEventListener("blur", playUp);
  function dropHover() { if (mineHover) { mineHover = false; requestFrame(); } root.classList.remove("fondo-mine"); }
  root.addEventListener("mouseleave", () => { ptrX = ptrY = -1; dropHover(); });
  // al scrollear o cambiar el tamaño, el edificio se mueve bajo el mouse quieto: el hover guardado ya no vale
  addEventListener("scroll", dropHover, { passive: true });
  addEventListener("resize", dropHover, { passive: true });
  impl.hoverNow = () => {
    if (ptrX < 0 || overlayOpen()) return false;
    const el = document.elementFromPoint(ptrX, ptrY);
    if (el && el.closest && el.closest(CFG.ui)) return false;
    const h = mineAt(ptrX, ptrY);
    if (h !== mineHover) { mineHover = h; root.classList.toggle("fondo-mine", h); requestFrame(); }
    return h;
  };
  impl.mineAt = mineAt;
  impl.hover = () => mineHover;
  impl.setTyping = (v, fixed) => { typing = !!v; caretFixed = !!v && !!fixed; requestFrame(); };
  impl.obeliskPos = () => (VP && proj(0, 30, 0, pa).ok ? { x: pa.x, y: pa.y } : null);
  impl.minePos = () => { const mb = city && city.mine; return mb && VP && proj(mb.cx, mb.h + 5, -mb.cy, pa).ok ? { x: pa.x + 8, y: pa.y } : null; };

  let D, city, grd, traffic, carVao, carBuf, sigVao, sigBuf, sigStateBuf;
  let lupa = { x: 0, y: 0, r: 0, a: 0 };
  let VP, VPinv, cam = [0, 0, 0];
  let timeScale = 2.6, partyUntil = 0;
  let partyT0 = 0;
  impl.party = (ms) => { const n = performance.now(); if (n >= partyUntil) partyT0 = n; partyUntil = n + (+ms || 8000); requestFrame(); };
  impl.resume = () => { lastT = performance.now(); requestFrame(); };
  let gpuName = "?";   // solo con #fondo-debug (se lee en el arranque)

  // proyección de un punto del mundo a px CSS
  function proj(x, y, z, out) {
    const m = VP; const cx = m[0] * x + m[4] * y + m[8] * z + m[12], cy = m[1] * x + m[5] * y + m[9] * z + m[13], cw = m[3] * x + m[7] * y + m[11] * z + m[15];
    if (cw <= 0.5) { out.ok = false; return out; }
    out.x = (cx / cw * 0.5 + 0.5) * R.cssW; out.y = (1 - (cy / cw * 0.5 + 0.5)) * R.cssH; out.ok = true; out.w = cw; return out;
  }
  // rayo desde un px CSS hasta el suelo
  function groundAt(px, py) {
    const nx = px / R.cssW * 2 - 1, ny = 1 - py / R.cssH * 2;
    const a = mulV(VPinv, nx, ny, -1), b = mulV(VPinv, nx, ny, 1);
    const dy = b[1] - a[1]; if (Math.abs(dy) < 1e-6) return null;
    const t = -a[1] / dy; if (t < 0) return null;
    return [a[0] + (b[0] - a[0]) * t, a[2] + (b[2] - a[2]) * t];
  }
  function mulV(m, x, y, z) { const w = m[3] * x + m[7] * y + m[11] * z + m[15]; return [(m[0] * x + m[4] * y + m[8] * z + m[12]) / w, (m[1] * x + m[5] * y + m[9] * z + m[13]) / w, (m[2] * x + m[6] * y + m[10] * z + m[14]) / w]; }

  // índice espacial de edificios y calles para la lectura de la lupa
  const bGrid = new Map(), wGrid = new Map();
  const GK = 60, gk = (x, y) => Math.floor(x / GK) + "," + Math.floor(y / GK);
  async function indexAll() {
    sliceStart();
    for (let i = 0; i < city.blds.length; i++) { const P = city.blds[i].pts; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      for (let k = 0; k < P.length; k += 2) { x0 = Math.min(x0, P[k]); x1 = Math.max(x1, P[k]); y0 = Math.min(y0, P[k + 1]); y1 = Math.max(y1, P[k + 1]); }
      for (let gx = Math.floor(x0 / GK); gx <= Math.floor(x1 / GK); gx++) for (let gy = Math.floor(y0 / GK); gy <= Math.floor(y1 / GK); gy++) { const k = gx + "," + gy; if (!bGrid.has(k)) bGrid.set(k, []); bGrid.get(k).push(i); }
      if ((i & 255) === 255 && sliceOver()) await slice(); }
    for (let i = 0; i < D.ways.length; i++) { const w = D.ways[i]; if (!w.name) continue; for (let k = 0; k < w.pts.length; k += 2) { const key = gk(w.pts[k], w.pts[k + 1]); if (!wGrid.has(key)) wGrid.set(key, new Set()); wGrid.get(key).add(i); }
      if ((i & 255) === 255 && sliceOver()) await slice(); }
  }
  function pip(x, y, P) { let c = false; for (let i = 0, j = P.length / 2 - 1; i < P.length / 2; j = i++) { const xi = P[i * 2], yi = P[i * 2 + 1], xj = P[j * 2], yj = P[j * 2 + 1]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; }
  function probeAt(x, y) {
    let bld = null; for (const i of bGrid.get(gk(x, y)) || []) if (pip(x, y, city.blds[i].pts)) { bld = city.blds[i]; break; }
    let best = null, bd = 60;
    for (let gx = -1; gx <= 1; gx++) for (let gy = -1; gy <= 1; gy++) {
      const set = wGrid.get((Math.floor(x / GK) + gx) + "," + (Math.floor(y / GK) + gy)); if (!set) continue;
      for (const wi of set) { const w = D.ways[wi], P = w.pts;
        for (let k = 0; k + 3 < P.length; k += 2) { const ax = P[k], ay = P[k + 1], bx = P[k + 2], by = P[k + 3]; const dx = bx - ax, dy = by - ay; const L2 = dx * dx + dy * dy || 1;
          const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L2)); const d = Math.hypot(ax + dx * t - x, ay + dy * t - y); if (d < bd) { bd = d; best = w.name; } } }
    }
    return { bld, street: best };
  }
  const LAT0 = -34.6037155, LON0 = -58.38162162, KX = 111320 * Math.cos(LAT0 * Math.PI / 180), KY = 110574;
  const W_ = EN ? "W" : "O";
  const dms = (v, pos, neg) => { const s = v < 0 ? neg : pos; v = Math.abs(v); const d = Math.floor(v), m = Math.floor((v - d) * 60), sec = ((v - d) * 60 - m) * 60; return `${d}°${String(m).padStart(2, "0")}′${sec.toFixed(1).padStart(4, "0")}″ ${s}`; };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

  // ---------- el dueño de "tu edificio" (lo pasa el escáner) ----------
  let owner = "", ownerK = 0;
  function cleanOwner(name) {
    let s = String(name == null ? "" : name).trim().replace(/^[a-z][a-z0-9+.-]*:\/\//i, "").replace(/^www\./i, "").replace(/[/?#].*$/, "").toUpperCase();
    s = [...s].filter((ch) => ch === " " || labelIdx.has(ch)).join("").replace(/\s+/g, " ").trim();
    return s.slice(0, 26);
  }
  impl.setOwner = (name) => { owner = cleanOwner(name); if (ready) requestFrame(); return owner; };

  // ---------- etiquetas escritas en la grilla de glifos ----------
  const tp = { x: 0, y: 0, ok: false, w: 1 };
  function writeLabels(alpha, t, mineA) {
    labBuf.fill(0);
    if (alpha <= 0.01 && mineA <= 0.01) return;
    const cols = R.cols, rows = R.rows;
    const put = (cssX, cssY, text, anchorMark, a = alpha, hi = 0) => {
      const n = Math.floor(text.length * Math.min(1, a * 1.4));
      if (n <= 0) return false;
      const wpx = (text.length + 1) * R.cpx / R.dpr;
      for (const q of quietCss) if (cssX + wpx > q[0] && cssX - 8 < q[2] && cssY + 8 > q[1] && cssY - 8 < q[3]) return false;
      let c = Math.round(cssX * R.dpr / R.cpx), r = rows - 1 - Math.floor(cssY * R.dpr / R.cpy);
      if (r < 1 || r >= rows - 1 || c < 1 || c + text.length + 2 >= cols) return false;
      for (let k = -1; k <= text.length + 1; k++) if (labBuf[r * cols + c + k] || labBuf[(r + 1) * cols + c + k] || labBuf[(r - 1) * cols + c + k]) return false;
      if (anchorMark) labBuf[r * cols + c - 1] = labelIdx.get("+") + hi;
      for (let k = 0; k < n; k++) { const g = labelIdx.get(text[k]) || (text[k] === "_" ? UNDER : 0); if (g) labBuf[r * cols + c + k] = g + hi; }
      return true;
    };
    // tu edificio primero (con el nombre de tu web si lo pasaste), después el Obelisco, cotas y calles
    const mb = city.mine;
    lastMineA = mineA;
    // mientras se puede escribir el nombre: un "_" que titila (fijo con reduced-motion o en pausa)
    const caret = (mineHover || typing) && (isStill() || caretFixed || Math.floor(t * 2.2) % 2 === 0) ? "_" : "";
    const obra = mineFloor ? (EN ? " · FLOOR " : " · PISO ") + mineFloor.f + "/" + mineFloor.n : "";
    // en celular el rótulo entero puede no entrar: en obra queda al menos el contador de pisos
    if (mineA > 0.01 && mb && proj(mb.cx, 0.4 + (mb.h - 0.4) * mineTopK + 5, -mb.cy, tp).ok && !put(tp.x + 8, tp.y, mineLabelText() + caret + obra, true, mineA, 128) && obra) put(tp.x + 8, tp.y, obra.slice(3), true, mineA, 128);
    if (alpha <= 0.01) return;
    if (proj(0, 70, 0, tp).ok) put(tp.x + 10, tp.y, EN ? "OBELISK h=67.5m" : "OBELISCO h=67,5m", true);
    let nC = 0;
    for (const b of city.tall) { if (nC > 12) break; if (b.h < 70) break;
      if (proj(b.cx, b.h * hScale(b), -b.cy, tp).ok && tp.x > 0 && tp.x < R.cssW) { const hs = b.h.toFixed(1); if (put(tp.x + 6, tp.y, "h=" + (EN ? hs : hs.replace(".", ",")) + "m" + (b.src === 2 ? "" : "·"), true)) nC++; } }
    for (const l of D.labels) { if (proj(l.x, 2, -l.y, tp).ok) put(tp.x - l.t.length * R.cpx / R.dpr / 2, tp.y, l.t, false); }
    // coordenadas del borde, como en un plano
    const g = groundAt(R.cssW * 0.5, R.cssH * 0.5);
    if (g) { const lat = LAT0 + (-g[1]) / KY, lon = LON0 + g[0] / KX; put(R.cssW - 300, R.cssH - 64, `${(-lat).toFixed(5)}S ${(-lon).toFixed(5)}${W_}`, false); }
  }
  let waveNow = 1e5;
  const hScale = (b) => { const d = Math.hypot(b.cx, b.cy); const g = Math.min(1, Math.max(0, (waveNow - d) / 170)); return g * g * (3 - 2 * g); };

  // ---------- zona quieta: hasta 3 rectángulos de texto (los más grandes a la vista) ----------
  const quietU = new Float32Array(12);
  let quietCss = [];   // en px CSS (origen arriba): ahí no se escriben etiquetas
  function quietRects() {
    quietCss = []; for (let i = 0; i < 3; i++) quietU.set([1, 1, 0, 0], i * 4);
    if (SHOT) return;
    const list = [], sy = curScrollY;
    for (const q of quietDoc) {
      const left = q[0], right = q[2], top = q[1] - sy, bottom = q[3] - sy;
      const x0 = Math.max(0, left), x1 = Math.min(R.cssW, right), y0 = Math.max(0, top), y1 = Math.min(R.cssH, bottom);
      if (x1 - x0 < 8 || y1 - y0 < 8) continue;
      list.push([(x1 - x0) * (y1 - y0), left, top, right, bottom]);
    }
    list.sort((a, b) => b[0] - a[0]);
    for (let i = 0; i < Math.min(3, list.length); i++) {
      const [, l, t, r, b] = list[i];
      quietCss.push([l - 12, t - 12, r + 12, b + 12]);
      quietU.set([(l - 24) * R.dpr, (R.cssH - b - 24) * R.dpr, (r + 24) * R.dpr, (R.cssH - t + 24) * R.dpr], i * 4);
    }
  }

  // ---------- ventanas que frenan el tránsito: las que se arrastran y 1,6 s después ----------
  // agency.js avisa con el evento "norvale:block" (detail = la ventana) cuando empieza a arrastrar una
  const lastSeen = new Map(), lastCenter = new Map(), dragging = new Set();
  document.addEventListener("norvale:block", (e) => { const el = e.detail; if (el && el.nodeType === 1) { dragging.add(el); requestFrame(); } });
  function blockRects(now) {
    for (const el of dragging) { if (el.isConnected && el.matches(CFG.blockers)) lastSeen.set(el, now); else dragging.delete(el); }
    const out = [];
    if (!lastSeen.size && typeof api.obstacles !== "function") return out;
    for (const [el, t] of lastSeen) {
      if (now - t > 1600 || !el.isConnected) { lastSeen.delete(el); lastCenter.delete(el); continue; }
      const r = el.getBoundingClientRect(), cx = (r.left + r.right) / 2, cy = (r.top + r.bottom) / 2, prev = lastCenter.get(el);
      if (prev && now - prev[2] > 4) api.boost = Math.max(+api.boost || 0, Math.hypot(cx - prev[0], cy - prev[1]) / (now - prev[2]) * 1000);
      lastCenter.set(el, [cx, cy, now]);
      if (r.bottom > 0 && r.top < R.cssH && r.right > 0 && r.left < R.cssW) out.push(r);
    }
    if (typeof api.obstacles === "function") {
      try { for (const r of api.obstacles() || []) if (r && r.bottom > 0 && r.top < R.cssH) out.push(r); } catch (e) { /* la página decide */ }
    }
    return out;
  }
  // la lectura de la lupa no se muestra con la interfaz encima
  const overlayOpen = () => root.classList.contains("is-marquee") || root.classList.contains("is-dragging") || !!document.querySelector(".spot:not([hidden]), .ql:not([hidden]), .about:not([hidden])");

  // ====================================================================================================
  // Cuadro
  // ====================================================================================================
  // tope de cuadros: 30 en celular, 60 en escritorio (en pantallas de 120/144 Hz no hace falta el doble)
  const FPS_CAP = MOBILE ? 1000 / 30 : 1000 / 60;
  const HALO_K = 0.5;   // ajuste del nivel de mipmap del halo: el más parecido al anillo de 8 lecturas (comparado por píxel y a ojo)
  let lastT = performance.now(), capDue = 0, fpsAcc = 0, fpsN = 0, fpsShow = 0, msAcc = 0, slowN = 0, fastN = 0, upNeed = 12, upT = -1e9;
  function applyQ() { R.scale = QL[qi].scale; if (Math.abs(QL[qi].dpr - R.dpr) > 0.01) resize(); else allocScene(); }
  // con reduced-motion o en pausa: una escena fija por sección (sin derrumbe ni reconstrucción a medias)
  const stillOf = (sp) => sp < 0.13 ? 0 : sp < 0.40 ? 0.26 : sp < 0.62 ? 0.49 : sp < 0.74 ? 0.72 : sp < 0.95 ? 0.93 : 1;
  // las anclas con nombre están en el centro de las pausas: la escena fija cambia un poco antes, cuando la pausa entra
  function stillP(pt) { let sp = 0; for (const sc of scenes) if (pt >= sc.p - 0.03) sp = sc.p; return stillOf(sp); }
  impl.still = () => { if (!ready) return; lastT = performance.now(); if (isStill()) { toneCur = toneTo.slice(); toneT0 = 0; } requestFrame(); };
  // la hora de Buenos Aires se lee cada 15 s (Intl.format en cada cuadro genera basura)
  let hourC = 0, hourT = -1e9;
  const hourNow = (now) => { if (now - hourT > 15000 || now < hourT) { hourC = hourBA(); hourT = now; } return hourC; };
  // matrices del cuadro, reusadas
  const mP = new Float32Array(16), mV = new Float32Array(16), mVP = new Float32Array(16), mVPi = new Float32Array(16);

  // ---------- encuadre que esquiva: el protagonista (el Obelisco o tu edificio) no queda debajo de una ventana ----------
  // Cada vez que cambia el scroll se miden las ventanas a la vista y, si tapan al protagonista, la lente se corre
  // (corrimiento de lente: no gira la cámara, desliza la imagen) hasta el hueco libre más cercano. Se mueve suave.
  const OCC = ".desk .win, main .win, .dock, .menubar, .desk-copy, .lull-in, .say, .ab-in, .st-copy, .phone, .foot";
  const occSeen = new Set();
  let occIO = null, occRects = [], occAt = -1, occY = NaN;
  function occInit() {
    if (occIO || !("IntersectionObserver" in window)) return;
    occIO = new IntersectionObserver((es) => { for (const e of es) { if (e.isIntersecting) occSeen.add(e.target); else occSeen.delete(e.target); } occAt = -1; });
    document.querySelectorAll(OCC).forEach((el) => occIO.observe(el));
  }
  function occNow(now) {
    if (curScrollY === occY && now - occAt < 400) return occRects;
    occY = curScrollY; occAt = now; occRects = [];
    for (const el of occIO ? occSeen : document.querySelectorAll(OCC)) {
      const r = el.getBoundingClientRect();
      if (r.width > 4 && r.height > 4 && r.bottom > 0 && r.top < R.cssH && r.right > 0 && r.left < R.cssW) occRects.push(r);
    }
    return occRects;
  }
  const dP = new Float32Array(16), dV = new Float32Array(16), dVP = new Float32Array(16), dA = {}, dB = {};
  function projM(m, x, y, z, out) {
    const cx = m[0] * x + m[4] * y + m[8] * z + m[12], cy = m[1] * x + m[5] * y + m[9] * z + m[13], cw = m[3] * x + m[7] * y + m[11] * z + m[15];
    if (cw <= 0.5) { out.ok = false; return out; }
    out.x = (cx / cw * 0.5 + 0.5) * R.cssW; out.y = (1 - (cy / cw * 0.5 + 0.5)) * R.cssH; out.ok = true; return out;
  }
  // quién es el protagonista en cada tramo de la historia
  const focusOf = (p) => (p < 0.18 || (p >= 0.6 && p < 0.72) || p >= 0.97 ? "ob" : "mine");
  let dodgeX = 0, dodgeY = 0, wantX = 0, wantY = 0, wantAt = -1, wantY0 = NaN, wantFocus = "";
  function dodgeShift(p, fov, asp, pos, tgt, sx, sy, still, dt, now) {
    const W = R.cssW, H = R.cssH, focus = focusOf(p);
    if (curScrollY !== wantY0 || focus !== wantFocus || now - wantAt > 400) {
      wantY0 = curScrollY; wantFocus = focus; wantAt = now;
      const mb = city && city.mine;
      M4.persp(fov, asp, 2, 9000, sx, sy, dP); M4.look(pos, tgt, UP, dV); M4.mul(dP, dV, dVP);
      let ok = false;
      if (focus === "ob") ok = projM(dVP, 0, 0, 0, dA).ok && projM(dVP, 0, 70, 0, dB).ok;
      else if (mb) ok = projM(dVP, mb.cx, 0, -mb.cy, dA).ok && projM(dVP, mb.cx, mb.h + 5, -mb.cy, dB).ok;
      if (!ok) { wantX = wantY = 0; }
      else {
        // la caja del protagonista: de la base a la punta, con aire a los costados y lugar para su rótulo a la derecha
        const padX = MOBILE ? 26 : 40, label = MOBILE ? 70 : 170;
        const x0 = Math.min(dA.x, dB.x) - padX, x1 = Math.max(dA.x, dB.x) + padX + label;
        const y0 = Math.min(dA.y, dB.y) - 22, y1 = Math.max(dA.y, dB.y) + 14;
        const rects = occNow(now), top = MOBILE ? 58 : 60, bot = H - (MOBILE ? 92 : 84);
        const cost = (dx, dy) => {
          const a0 = x0 + dx, a1 = x1 + dx, b0 = y0 + dy, b1 = y1 + dy;
          let ov = 0;
          for (const r of rects) {
            const w = Math.min(a1, r.right + 10) - Math.max(a0, r.left - 10), h = Math.min(b1, r.bottom + 10) - Math.max(b0, r.top - 10);
            if (w > 0 && h > 0) ov += w * h;
          }
          // fuera de pantalla (o bajo la barra y la botonera) también cuenta como tapado
          const vis = Math.max(0, Math.min(a1, W - 8) - Math.max(a0, 8)) * Math.max(0, Math.min(b1, bot) - Math.max(b0, top));
          return ov + ((a1 - a0) * (b1 - b0) - vis) * 1.2;
        };
        let best = cost(0, 0), bx = 0, by = 0;
        if (best > 1) {
          const prev = cost(wantX, wantY);   // histéresis: si el hueco de antes sigue libre, se queda
          const score0 = best;
          best = score0;
          const mx = W * (MOBILE ? 0.3 : 0.42), my = H * (MOBILE ? 0.32 : 0.26), stx = W / 36, sty = H / 28;
          for (let dy = -my; dy <= my + 0.1; dy += sty) for (let dx = -mx; dx <= mx + 0.1; dx += stx) {
            const sc = cost(dx, dy) + 0.0005 * (dx * dx + dy * dy);
            if (sc < best) { best = sc; bx = dx; by = dy; }
          }
          if (prev + 0.0005 * (wantX * wantX + wantY * wantY) <= best + 400) { bx = wantX; by = wantY; }
        }
        wantX = bx; wantY = by;
      }
    }
    const k = still ? 1 : 1 - Math.exp(-dt * 2.4);
    dodgeX += (wantX - dodgeX) * k; dodgeY += (wantY - dodgeY) * k;
    if (Math.abs(wantX - dodgeX) > 0.5 || Math.abs(wantY - dodgeY) > 0.5) requestFrame();
    return [dodgeX / (W / 2), -dodgeY / (H / 2)];
  }
  const mSV = new Float32Array(16), mSVP = new Float32Array(16), mSI = new Float32Array(16), UP = [0, 1, 0], O3 = [0, 0, 0], skyT = [0, 0, 0];
  // modo fiesta: giro de tono dentro del shader (antes era filter: hue-rotate en CSS sobre el canvas)
  const hueM = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
  function setHue(a) {
    const c = Math.cos(a), s = Math.sin(a);   // la misma matriz que hue-rotate() de CSS, por columnas
    hueM[0] = 0.213 + c * 0.787 - s * 0.213; hueM[3] = 0.715 - c * 0.715 - s * 0.715; hueM[6] = 0.072 - c * 0.072 + s * 0.928;
    hueM[1] = 0.213 - c * 0.213 + s * 0.143; hueM[4] = 0.715 + c * 0.285 + s * 0.140; hueM[7] = 0.072 - c * 0.072 - s * 0.283;
    hueM[2] = 0.213 - c * 0.213 - s * 0.787; hueM[5] = 0.715 - c * 0.715 + s * 0.715; hueM[8] = 0.072 + c * 0.928 + s * 0.072;
  }
  let lastBar = "", lastRead = "", lastProbe = "";
  const dbg = DEBUG ? Object.assign(document.body.appendChild(document.createElement("div")), { className: "ba-fps" }) : null;
  let termT = 0, moved = false, fixP = HP ? +HP[1] : null;
  function requestFrame() { if (!frameReq && ready && !paused && !failed) frameReq = requestAnimationFrame(frame); }

  function frame(now, force) {
    frameReq = 0;
    if (!ready || failed) return;
    const still = isStill();
    if (!still && !force) {
      if (now < capDue - 1.5) { if (!document.hidden && !paused) requestFrame(); return; }
      capDue = Math.max(capDue + FPS_CAP, now);
    }
    const t0 = performance.now();
    const dtR = Math.min(0.1, Math.max(0.001, (now - lastT) / 1000)); lastT = now;
    // scroll suavizado; quieto (reduced-motion o pausa): la escena fija de la sección, sin vuelo de cámara
    pNow = still ? stillP(pTarget) : pNow + (pTarget - pNow) * (1 - Math.exp(-dtR * 5));
    const sy = curScrollY; scrollVel = scrollVel * 0.9 + Math.abs(sy - lastScrollY) / dtR * 0.1; lastScrollY = sy;
    const p = fixP != null && !moved ? fixP : pNow;
    const time = still || SHOT ? 0.5 : now / 1000;   // quieto (y el poster): tiempo quieto, con el barrido fuera de cuadro
    const toning = stepTone(now);
    const T = toneCur;

    // escenas
    const wire = sstep(0.36, 0.48, p) * (1 - sstep(0.74, 0.84, p));
    const code = sstep(0.38, 0.5, p) * (1 - sstep(0.62, 0.7, p)) * 0.18;
    const grid = sstep(0.4, 0.55, p) * (1 - sstep(0.8, 0.9, p));
    const gold = sstep(0.76, 0.97, p);
    // portada: las torres dibujadas con líneas, como en el plano; al bajar quedan solo las de tu edificio
    const outline = 0.5 * (1 - sstep(0.08, 0.2, p)), lineK = Math.max(wire, outline);
    // derrumbe hacia el centro (0.6 → 0.71) y reconstrucción desde el Obelisco (0.74 → 0.93)
    const fall = sstep(0.58, 0.71, p), rise = sstep(0.74, 0.93, p);
    waveNow = p < 0.58 ? 1e5 : (rise > 0 ? -200 + rise * 3600 : 3300 - fall * 3500);
    // tu edificio: 2 apagado y sin autos · 3 queda su estructura y se imprime de nuevo · 4 se enciende y le llega tráfico
    const mineOff = sstep(0.1, 0.22, p) * (1 - sstep(0.42, 0.52, p));
    const mineOn = sstep(0.76, 0.9, p);
    // tu edificio se construye piso por piso mientras bajás ("Lo construimos" → "Lo hacemos crecer"); subiendo se desarma
    const mineGrow = mineBuildK(still ? pTarget : p);   // quieto: las escenas son fijas, pero la obra sigue al scroll (la mueve quien scrollea, no se anima sola)
    ownerK += ((owner ? 1 : 0) - ownerK) * (still ? 1 : 1 - Math.exp(-dtR * 3));
    const mineLabel = sstep(0.1, 0.2, p);
    const acc = [T[15], T[16], T[17]];
    const mL = [0, 0, 0];
    for (let c = 0; c < 3; c++) mL[c] = Math.max([0.62, 0.56, 0.46][c] * mineOff * (0.75 + 0.35 * ownerK), [1.0, 0.86, 0.58][c] * 1.6 * wire,
      [1.0, 0.9, 0.72][c] * 1.15 * mineOn, acc[c] * 0.6 * ownerK * mineLabel);
    // mientras se desarma, las demás torres bajan un poco: manda tu edificio
    const othersK = 1 - 0.5 * sstep(0.38, 0.46, p) * (1 - sstep(0.56, 0.64, p));
    const mineLk = Math.max(mL[0], mL[1], mL[2]);
    if (magnet && aimDirty && now - aimT >= 300) { aimDirty = false; aimMagnet(); } else if (aimDirty && !magnet) aimDirty = false;
    if (aimDirty) requestFrame();
    traffic.bias = magnet ? 1 : sstep(0.8, 0.94, p);
    const hour = hourNow(now);
    let nightLit = hour >= 19 || hour < 1 ? 0.46 : hour < 6 ? 0.26 : hour < 8 ? 0.2 : hour < 17 ? 0.17 : 0.32;
    nightLit = Math.max(nightLit, T[26]); nightLit += (0.46 - nightLit) * T[27];
    const lit = nightLit + (0.72 - nightLit) * gold;
    const tintR = [T[21] / TINT0[0], T[22] / TINT0[1], T[23] / TINT0[2]];

    // cámara
    const [pos, tgt] = camAt(p);
    const sway = still ? 0 : 1;
    pos[0] += Math.sin(time * 0.07) * 18 * sway; pos[2] += Math.cos(time * 0.05) * 12 * sway;
    if (mouse.t > 0 && !MOBILE && !still) { const mx = mouse.x / R.cssW - 0.5, my = mouse.y / R.cssH - 0.5; pos[0] += mx * 22; pos[1] += -my * 10; }
    cam = pos;
    const asp = R.cssW / R.cssH;
    const shiftX = MOBILE ? 0.5 * sstep(0.62, 0.7, p) * (1 - sstep(0.86, 0.95, p)) : 0.34 * (1 - sstep(0.55, 0.9, p)) + 0.1 + 0.16 * sstep(0.86, 1, p);
    // celular: el texto va abajo, así que tu edificio sube a la mitad de arriba de la pantalla
    const shiftY = MOBILE ? -0.22 * (1 - sstep(0.06, 0.2, p)) + 0.3 * sstep(0.1, 0.24, p) * (1 - sstep(0.42, 0.52, p))
      - 0.3 * sstep(0.48, 0.56, p) * (1 - sstep(0.64, 0.72, p)) + 0.25 * sstep(0.86, 1, p) : 0;
    const fov = (MOBILE ? 58 : 44) * Math.PI / 180;
    occInit();
    const dodge = dodgeShift(p, fov, asp, pos, tgt, shiftX, shiftY, still, dtR, now);
    const Pm = M4.persp(fov, asp, 2, 9000, shiftX + dodge[0], shiftY + dodge[1], mP);
    const Vm = M4.look(pos, tgt, UP, mV);
    VP = M4.mul(Pm, Vm, mVP); VPinv = M4.inv(VP, mVPi);

    // lupa: sigue al mouse; si nadie la mueve, descansa sobre el protagonista
    const idle = still || now - mouse.t > 3500;   // quieto: la lupa descansa (no sigue al mouse)
    let lx, ly;
    if (idle || mouse.t < 0 || mouse.ui) {
      const mk = sstep(0.08, 0.2, p), mb = city.mine;
      proj(mb.cx * mk, 34 + (mb.h * 0.5 - 34) * mk, -mb.cy * mk, tp); lx = tp.ok ? tp.x : R.cssW * 0.66; ly = tp.ok ? tp.y : R.cssH * 0.5;
    } else { lx = mouse.x; ly = mouse.y; }
    const k = still ? 1 : 1 - Math.exp(-dtR * (idle || mouse.ui ? 2.5 : 18));
    if (lupa.r === 0) { lupa.x = lx; lupa.y = ly; }
    lupa.x += (lx - lupa.x) * k; lupa.y += (ly - lupa.y) * k;
    const rT = (MOBILE ? 74 : 132) * (idle || mouse.ui ? 0.9 : 1);
    lupa.r += (rT - lupa.r) * (still ? 1 : 1 - Math.exp(-dtR * 6));
    // en la portada descansa sobre el Obelisco; después, quieta, se guarda para no tapar a tu edificio
    const showLupa = SHOT ? 0 : idle || mouse.t < 0 || mouse.ui ? 1 - sstep(0.06, 0.14, p) : 1.0;
    // escribiendo el nombre de tu edificio, la lupa se corre: no tapa el rótulo
    lupa.a += (showLupa * (mineHover || typing ? 0 : 1) * (1 - 0.6 * wire) - lupa.a) * (still || SHOT ? 1 : 1 - Math.exp(-dtR * 4));

    // tránsito
    const blocks = blockRects(now);
    if (now < partyUntil) api.boost = Math.max(+api.boost || 0, 2400);
    api.boost = (+api.boost || 0) * Math.exp(-dtR * 2.2);
    const wantTS = 2.6 + Math.min(14, api.boost / 140) + Math.min(5, scrollVel / 500);
    timeScale += (wantTS - timeScale) * (1 - Math.exp(-dtR * 3));
    const dens = hour >= 7 && hour < 21 ? 1 : hour < 1 || hour >= 21 ? 0.8 : 0.55;
    const active = Math.round(traffic.N * dens);
    if (!still) {
      let block = null;
      if (blocks.length) {
        const pt = { x: 0, y: 0, ok: false }, inst = traffic.inst;
        block = (i) => {
          const o = i * 8, x = inst[o], z = inst[o + 1], dx = inst[o + 2], dz = inst[o + 3];
          proj(x + dx * 10, 1, z + dz * 10, pt); if (!pt.ok) return false;
          for (const r of blocks) if (pt.x > r.left - 4 && pt.x < r.right + 4 && pt.y > r.top - 4 && pt.y < r.bottom + 4) {
            proj(x, 1, z, pt); return !(pt.ok && pt.x > r.left && pt.x < r.right && pt.y > r.top && pt.y < r.bottom);
          }
          return false;
        };
      }
      // como mucho 3 pasos por cuadro: si un cuadro llega tarde se descarta el resto (no entra en espiral)
      const sim = dtR * timeScale, n = Math.min(3, Math.ceil(sim / 0.12)), h = Math.min(0.12, sim / n);
      for (let s = 0; s < n; s++) traffic.step(h, block, active);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, carBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, traffic.fill());
    gl.bindBuffer(gl.ARRAY_BUFFER, sigStateBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, traffic.sigState);

    // ---------- 1 · escena ----------
    gl.bindFramebuffer(gl.FRAMEBUFFER, sceneFB);
    gl.viewport(0, 0, R.sw, R.sh);
    gl.disable(gl.BLEND);
    gl.depthMask(true); gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(P.sky.p);
    skyT[0] = tgt[0] - pos[0]; skyT[1] = tgt[1] - pos[1]; skyT[2] = tgt[2] - pos[2];
    gl.uniformMatrix4fv(P.sky.u.uInv, false, M4.inv(M4.mul(Pm, M4.look(O3, skyT, UP, mSV), mSVP), mSI));
    gl.uniform1f(P.sky.u.uGold, gold); gl.uniform1f(P.sky.u.uTime, time); gl.uniform3fv(P.sky.u.uTintR, tintR);
    gl.bindVertexArray(null); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
    const fogK = 0.00042 * (1 - 0.4 * sstep(0.4, 0.75, p));
    const fogC = [(0.05 + 0.05 * gold) * tintR[0], (0.034 + 0.03 * gold) * tintR[1], (0.024 + 0.01 * gold) * tintR[2]];
    // suelo, agua, calles
    gl.useProgram(P.g.p);
    gl.uniformMatrix4fv(P.g.u.uVP, false, VP); gl.uniform3fv(P.g.u.uCam, pos); gl.uniform1f(P.g.u.uFogK, fogK); gl.uniform3fv(P.g.u.uFogC, fogC);
    gl.uniform1f(P.g.u.uTime, time); gl.uniform1f(P.g.u.uGrid, grid); gl.uniform1f(P.g.u.uWire, wire); gl.uniform3fv(P.g.u.uAcc, acc);
    gl.uniform1i(P.g.u.uMode, 0); gl.uniform1f(P.g.u.uY, 0); gl.bindVertexArray(grd.ground); gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_INT, 0);
    gl.uniform1i(P.g.u.uMode, 2); gl.uniform1f(P.g.u.uY, 0.05); gl.bindVertexArray(grd.water); gl.drawElements(gl.TRIANGLES, grd.nWater, gl.UNSIGNED_INT, 0);
    gl.uniform1i(P.g.u.uMode, 1); gl.uniform1f(P.g.u.uY, 0.1); gl.bindVertexArray(grd.roads); gl.drawElements(gl.TRIANGLES, grd.nRoad, gl.UNSIGNED_INT, 0);
    // edificios
    gl.useProgram(P.b.p);
    gl.uniformMatrix4fv(P.b.u.uVP, false, VP); gl.uniform3fv(P.b.u.uCam, pos); gl.uniform1f(P.b.u.uFogK, fogK); gl.uniform3fv(P.b.u.uFogC, fogC);
    gl.uniform1f(P.b.u.uWave, waveNow); gl.uniform1f(P.b.u.uLit, lit); gl.uniform1f(P.b.u.uWire, lineK * othersK); gl.uniform1f(P.b.u.uDark, wire); gl.uniform1f(P.b.u.uTime, time); gl.uniform1f(P.b.u.uGold, gold);
    gl.uniform3fv(P.b.u.uAcc, acc);
    gl.uniform1f(P.b.u.uLine, 0);
    gl.uniform4f(P.b.u.uMine, mineOff, mineOn, mineGrow, ownerK * mineLabel); gl.uniform3f(P.b.u.uMineL, mL[0], mL[1], mL[2]);
    gl.uniform1f(P.b.u.uMineFill, wire * (1 - mineOn));
    gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1, 1);
    gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);
    gl.bindVertexArray(city.geo);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, city.triBuf); gl.drawElements(gl.TRIANGLES, city.nTri, gl.UNSIGNED_INT, 0);
    gl.disable(gl.CULL_FACE); gl.disable(gl.POLYGON_OFFSET_FILL);
    if (lineK > 0.01 || mineLk > 0.01) {
      gl.uniform1f(P.b.u.uLine, 1); gl.depthMask(false);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, city.lineBuf); gl.drawElements(gl.LINES, city.nLine, gl.UNSIGNED_INT, 0);
      gl.depthMask(true);
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, city.triBuf);
    gl.bindVertexArray(null);
    // tránsito y semáforos (encima, sin escribir profundidad)
    gl.depthMask(false);
    gl.useProgram(P.car.p);
    gl.uniformMatrix4fv(P.car.u.uVP, false, VP); gl.uniform3fv(P.car.u.uCam, pos); gl.uniform1f(P.car.u.uTrail, 1.9 * Math.min(2.2, timeScale / 2.6));
    gl.uniform1f(P.car.u.uPix, 2 * Math.tan(fov / 2) / R.sh); gl.uniform1f(P.car.u.uAspect, asp); gl.uniform1f(P.car.u.uTime, time);
    gl.uniform4f(P.car.u.uEmpty, MX, MZ, 230, 0.93 * mineOff);
    gl.bindVertexArray(carVao); gl.drawElementsInstanced(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0, traffic.N);
    gl.useProgram(P.sig.p);
    gl.uniformMatrix4fv(P.sig.u.uVP, false, VP); gl.uniform3fv(P.sig.u.uCam, pos); gl.uniform1f(P.sig.u.uSize, R.sh / 900);
    gl.bindVertexArray(sigVao); gl.drawArrays(gl.POINTS, 0, traffic.stats.sigs);
    gl.bindVertexArray(null); gl.depthMask(true); gl.disable(gl.DEPTH_TEST);

    // ---------- 2 · celdas ----------
    quietRects();
    writeLabels(wire * (1 - sstep(0.6, 0.66, p)) + sstep(0.62, 0.66, p) * (1 - sstep(0.72, 0.78, p)) * 0.999, time, mineLabel);
    gl.bindTexture(gl.TEXTURE_2D, labTex); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, R.cols, R.rows, gl.RED, gl.UNSIGNED_BYTE, labBuf);
    gl.bindFramebuffer(gl.FRAMEBUFFER, cellFB); gl.viewport(0, 0, R.cols, R.rows);
    gl.useProgram(P.cell.p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, sceneCol); gl.uniform1i(P.cell.u.uCol, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, sceneND); gl.uniform1i(P.cell.u.uND, 1);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, labTex); gl.uniform1i(P.cell.u.uLab, 2);
    gl.uniform2f(P.cell.u.uRes, R.W, R.H); gl.uniform2f(P.cell.u.uCellPx, R.cpx, R.cpy);
    gl.uniform1f(P.cell.u.uTime, time); gl.uniform1f(P.cell.u.uCode, code); gl.uniform1f(P.cell.u.uWireC, Math.max(wire, outline * 0.6)); gl.uniform1f(P.cell.u.uGold, gold); gl.uniform1f(P.cell.u.uRampK, 2.9 + 0.6 * gold);
    gl.uniform3fv(P.cell.u.uPal, T.subarray(0, 15)); gl.uniform3fv(P.cell.u.uAcc, acc);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // ---------- 3 · pantalla ----------
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, R.W, R.H);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, cellTex); gl.generateMipmap(gl.TEXTURE_2D);
    gl.bindTexture(gl.TEXTURE_2D, sceneCol); gl.generateMipmap(gl.TEXTURE_2D);   // para el halo
    gl.useProgram(P.fin.p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, cellTex); gl.uniform1i(P.fin.u.uCell, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, atlasTex); gl.uniform1i(P.fin.u.uAtlas, 1);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, sceneCol); gl.uniform1i(P.fin.u.uScene, 2);
    gl.uniform2f(P.fin.u.uRes, R.W, R.H); gl.uniform2f(P.fin.u.uCellPx, R.cpx, R.cpy); gl.uniform1f(P.fin.u.uAtlasN, ATLAS.length);
    gl.uniform1f(P.fin.u.uTime, time); gl.uniform1f(P.fin.u.uDpr, R.dpr); gl.uniform1f(P.fin.u.uGlow, (0.13 + 0.12 * gold) * (1 - 0.7 * wire) * T[25]);
    gl.uniform1f(P.fin.u.uHot, (0.75 + 0.3 * gold) * T[24]);
    // nivel de mipmap equivalente al anillo de 5 px del halo original
    gl.uniform1f(P.fin.u.uHaloLod, Math.max(0, Math.log2(5 * R.dpr * R.sw / R.W) + HALO_K));
    if (!still && now < partyUntil) setHue((now - partyT0) / 1200 * 6.2831853); else setHue(0);
    gl.uniformMatrix3fv(P.fin.u.uHue, false, hueM);
    gl.uniform1f(P.fin.u.uUnder, 0.66 * (1 - 0.75 * wire) + 0.15 * gold);
    gl.uniform3fv(P.fin.u.uAcc, acc); gl.uniform3fv(P.fin.u.uBg, T.subarray(18, 21)); gl.uniform3fv(P.fin.u.uTint, T.subarray(21, 24));
    gl.uniform4fv(P.fin.u.uQuiet, quietU);
    if (SOLID) gl.uniform4f(P.fin.u.uLupa, R.W / 2, R.H / 2, R.W * 2, 1);
    else gl.uniform4f(P.fin.u.uLupa, lupa.x * R.dpr, (R.cssH - lupa.y) * R.dpr, lupa.r * R.dpr, lupa.a);
    gl.uniform4f(P.fin.u.uClick, click.x * R.dpr, (R.cssH - click.y) * R.dpr, still ? -1 : time - click.t, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // ---------- interfaz ----------
    let si = 0; for (let i = 0; i < scenes.length; i++) if (p >= scenes[i].p - 0.002) si = i;
    const sc = scenes[si];
    if (sc && slateName && slateName.textContent !== sc.name) { slateName.textContent = sc.name; if (slateN) slateN.textContent = sc.n; }
    // solo se escribe en el DOM si cambió (la barra va con transform: no fuerza layout)
    const bar = p.toFixed(3);
    if (slateBar && bar !== lastBar) { lastBar = bar; slateBar.style.transform = "scaleX(" + bar + ")"; }
    const ro = (1 - 0.5 * sstep(0.2, 0.3, p) * (1 - sstep(0.85, 0.95, p))).toFixed(3);
    if (readEl && ro !== lastRead) { lastRead = ro; readEl.style.opacity = ro; }
    // lectura de la lupa: coordenadas reales del punto, calle más cercana y altura del edificio
    if (probe && now - termT > 90) {
      if (!MOBILE && lupa.a > 0.3 && !overlayOpen()) {
        const g = groundAt(lupa.x, lupa.y);
        if (g) {
          const x = g[0], y = -g[1], pr = probeAt(x, y);
          const lat = LAT0 + y / KY, lon = LON0 + x / KX;
          let s = `<b>${dms(lat, "N", "S")}  ${dms(lon, "E", W_)}</b>\n`;
          const hs = pr.bld ? pr.bld.h.toFixed(1) : "";
          s += (pr.street ? esc(pr.street.toUpperCase()) : "—") + (pr.bld ? `  ·  h ${EN ? hs : hs.replace(".", ",")} m ${pr.bld.src === 2 ? "(OSM)" : pr.bld.src === 1 ? (EN ? "(OSM floors)" : "(pisos OSM)") : (EN ? "(estimated)" : "(estimada)")}` : "");
          if (s !== lastProbe) { lastProbe = s; probe.innerHTML = s; }
          const left = Math.min(R.cssW - 260, lupa.x + lupa.r * 0.74 + 8), top = lupa.y + lupa.r * 0.7;
          probe.style.transform = `translate(${left.toFixed(0)}px, ${top.toFixed(0)}px)`;
          probe.classList.add("on");
        } else probe.classList.remove("on");
      } else probe.classList.remove("on");
    }
    if (now - termT > 90) {
      termT = now;
      const st = traffic.stats;
      lastStats = { cars: st.cars, active: st.active, stopped: st.stopped, vmean: st.vmean, sigs: st.sigs, near: st.near,
        calzadas: D.cws.length, timeScale, blocked: blocks.length > 0, held: st.held, magnet, p, tone: toneName, owner };
      if (typeof api.onStats === "function") { try { api.onStats(lastStats); } catch (e) { console.warn("norvaleFondo.onStats", e); } }
    }

    // rendimiento
    const ms = performance.now() - t0;
    fpsAcc += dtR; fpsN++; msAcc += ms;
    if (fpsAcc > 0.5) {
      fpsShow = fpsN / fpsAcc;
      if (dbg) dbg.textContent = `${fpsShow.toFixed(0)} fps · cpu ${(msAcc / fpsN).toFixed(1)} ms\n${gpuName}\ndpr ${R.dpr} · escena ${R.sw}×${R.sh} · celdas ${R.cols}×${R.rows}\nautos ${traffic.N} · edificios ${city.blds.length}\np ${p.toFixed(3)} · ${toneName}${still ? " · quieto" : ""}`;
      if (DEBUG) window.__ba = { fps: fpsShow, cpu: msAcc / fpsN, gpu: gpuName, scene: [R.sw, R.sh], cells: [R.cols, R.rows], p, scale: R.scale, dpr: R.dpr, q: qi, still };
      // calidad adaptativa (ver buildLevels): baja si no llega 1,5 s seguidos; sube si sobra un rato
      if (!HQ && !still && !document.hidden && QL.length > 1) {
        const lo = MOBILE ? 26 : 50, hi = MOBILE ? 29 : 57;
        if (fpsShow < lo) {
          fastN = 0;
          if (++slowN >= 3 && qi < QL.length - 1) { if (now - upT < 8000) upNeed = Math.min(240, upNeed * 2); qi++; applyQ(); slowN = 0; }
        } else {
          slowN = 0;
          if (fpsShow >= hi && qi > 0) { if (++fastN >= upNeed) { qi--; applyQ(); upT = now; fastN = 0; } } else fastN = 0;
        }
      } else { slowN = 0; fastN = 0; }
      fpsAcc = 0; fpsN = 0; msAcc = 0;
    }
    if ((!still || toning) && !document.hidden) requestFrame();
  }

  // ---------- revisión (#fondo-debug / #fondo-shot) ----------
  if (DEBUG) {
    window.__cell = (x, y) => { const px = new Uint8Array(4); const c = Math.floor(x * R.dpr / R.cpx), r = Math.floor((R.cssH - y) * R.dpr / R.cpy);
      gl.bindFramebuffer(gl.FRAMEBUFFER, cellFB); gl.readPixels(c, r, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); return [c, r, [...px]]; };
    window.__grid = () => { const px = new Uint8Array(R.cols * R.rows * 4); gl.bindFramebuffer(gl.FRAMEBUFFER, cellFB); gl.readPixels(0, 0, R.cols, R.rows, gl.RGBA, gl.UNSIGNED_BYTE, px); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      let out = ""; for (let r = R.rows - 1; r >= 0; r--) { for (let c = 0; c < R.cols; c++) out += ATLAS[px[(r * R.cols + c) * 4 + 3]] || "?"; out += "\n"; } return out; };
    window.__dbg = { get D() { return D; }, get city() { return city; }, get traffic() { return traffic; }, get track() { return track; }, get scenes() { return scenes; },
      proj: (x, y, z) => proj(x, y, z, {}), setP(v) { fixP = v; moved = false; requestFrame(); }, atlas: () => atlasCanvas && atlasCanvas.toDataURL() };
  }
  if (DEBUG || SHOT) {
    // dibuja un cuadro ya mismo y devuelve la imagen del canvas (para el poster)
    window.__fondoShot = (type = "image/webp", q = 0.82) => {
      if (!ready) return null;
      if (frameReq) cancelAnimationFrame(frameReq); frameReq = 0;
      frame(performance.now(), true); const url = cv.toDataURL(type, q); requestFrame(); return url;
    };
  }
  addEventListener("wheel", () => { moved = true; }, { passive: true });
  addEventListener("touchmove", () => { moved = true; }, { passive: true });
  addEventListener("keydown", () => { moved = true; });

  document.addEventListener("visibilitychange", () => { if (!document.hidden && ready) { lastT = performance.now(); requestFrame(); } });
  let lastW = innerWidth, lastH = innerHeight;
  addEventListener("resize", () => {
    remeasure();
    if (!ready) return;
    const w = innerWidth, h = innerHeight;
    // celular: la barra del navegador que aparece y se va cambia solo el alto; no vale rehacer todo
    if (MOBILE && w === lastW && Math.abs(h - lastH) < 120) return;
    lastW = w; lastH = h; resize(); requestFrame();
  });

  // ====================================================================================================
  // Arranque: después de "load" y con el navegador libre; el poster cubre el hueco
  // ====================================================================================================
  const idle = (ms) => new Promise((r) => ("requestIdleCallback" in window ? requestIdleCallback(r, { timeout: ms }) : setTimeout(r, 16)));
  async function boot() {
    try {
      if (failed) return;
      gl = cv.getContext("webgl2", { antialias: false, alpha: false, depth: false, stencil: false, premultipliedAlpha: false, powerPreference: "default" });
      if (!gl) { goStatic("quieto"); return; }
      cv.addEventListener("webglcontextlost", (e) => { e.preventDefault(); goStatic("error", "se perdió el contexto WebGL"); });
      if (DEBUG) { try { const e = gl.getExtension("WEBGL_debug_renderer_info"); gpuName = e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER); } catch (e) { gpuName = "?"; } }
      // los shaders compilan en paralelo mientras baja y se lee ba.bin
      const pend = startProgs({
        b: [VS_B, FS_B], g: [VS_G, FS_G], sky: [VS_Q, FS_SKY], car: [VS_CAR, FS_CAR],
        sig: [VS_SIG, FS_SIG], cell: [VS_Q, FS_CELL], fin: [VS_Q, FS_FIN],
      });
      const fontReady = Promise.race([document.fonts ? document.fonts.load('400 20px "JetBrains Mono"') : null, new Promise((r) => setTimeout(r, 2500))]);
      const dataP = loadData();
      dataP.catch(() => {});
      P = await finishProgs(pend);
      D = await dataP;
      await fontReady;
      if (failed || !P) return;
      if (HQ) R.scale = Math.max(0.3, Math.min(1, +HQ[1]));
      await idle(500);
      city = await buildCity(D);
      await slice();
      grd = buildGround(D);
      await slice();
      await indexAll();
      await idle(500);
      const N = MOBILE ? 1400 : 3200;
      traffic = makeTraffic(D, N);
      traffic.setTarget(MX, -MZ);
      // auto: un quad instanciado
      carVao = gl.createVertexArray(); gl.bindVertexArray(carVao);
      const qb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, qb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, -1, 1, -1, 1, 1, 0, 1]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      carBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, carBuf); gl.bufferData(gl.ARRAY_BUFFER, traffic.inst.byteLength, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 0); gl.vertexAttribDivisor(1, 1);
      gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 32, 16); gl.vertexAttribDivisor(2, 1);
      const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array([0, 1, 2, 0, 2, 3]), gl.STATIC_DRAW);
      gl.bindVertexArray(null);
      // semáforos
      sigVao = gl.createVertexArray(); gl.bindVertexArray(sigVao);
      const sp = new Float32Array(D.sigs.length); for (let i = 0; i < D.sigs.length; i += 2) { sp[i] = D.sigs[i]; sp[i + 1] = -D.sigs[i + 1]; }
      sigBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, sigBuf); gl.bufferData(gl.ARRAY_BUFFER, sp, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      sigStateBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, sigStateBuf); gl.bufferData(gl.ARRAY_BUFFER, traffic.sigState.byteLength, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 0, 0);
      gl.bindVertexArray(null);
      // la ciudad ya venía andando: se simulan unos segundos antes del primer cuadro, en ratos libres
      const warm = MOBILE ? 60 : 160;
      for (let done = 0; done < warm;) {
        await idle(300);
        const end = performance.now() + 10;
        do { traffic.step(0.25, null, traffic.N); done++; } while (done < warm && performance.now() < end);
      }
      if (failed) return;
      root.classList.add("has-fondo");
      resize();
      measure(); lastScrollY = curScrollY;
      readP(); pNow = HP ? +HP[1] : isStill() ? stillP(pTarget) : pTarget;
      ready = true;
      // lo que la página pidió antes de que estuviera listo
      impl.setTone(wantTone || wall.getAttribute("data-tone") || "bronce");
      let own = wantOwner;
      if (own == null) own = window.__norvaleOwner || null;
      if (own == null) { try { own = localStorage.getItem("nowmad-escaneo"); } catch (e) { own = null; } }
      impl.setOwner(own || "");
      api.status = "listo";
      cv.classList.add("on");
      lastT = performance.now();
      requestFrame();
      readyResolve(true);
    } catch (err) {
      goStatic("error", err);
    }
  }
  const start = () => { idle(1500).then(boot); };
  if (document.readyState === "complete") start(); else addEventListener("load", start, { once: true });
})();
