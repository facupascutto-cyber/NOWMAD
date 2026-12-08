/*
  DATOS DE LA LANDING /ig (link de la bio de Instagram)
  -----------------------------------------------------
  Este es el único archivo que hay que tocar para sumar episodios, destinos o tips.
  No hace falta saber programar: copiá un bloque { ... }, pegalo debajo y cambiá los textos.
  Cuidá las comas entre bloques y las comillas.

  URL de reels: pegá el link tal cual lo copiás en Instagram ("Copiar enlace"),
  por ejemplo "https://www.instagram.com/reel/ABC123xyz/".
  Mientras diga "PEGAR_URL_DEL_REEL", la tarjeta lleva al perfil (no queda un link roto)
  y la consola del navegador avisa cuáles faltan.

  Portadas: van en assets/ig/portadas/ (ver LEEME.txt ahí adentro).
  Mientras "portada" esté vacío ("") se muestra una portada de diseño con el título.
*/
window.NORVALE_IG = {
  instagram: "norvaletravel",

  // El reel más nuevo: ahí se vota "¿Qué destino comparamos?" comentando.
  ultimoReel: "PEGAR_URL_DEL_REEL",
  // Lo que se ve en la foto pegada de arriba (la del último reel).
  ultimoReelTitulo: "ep. 1 · el argentino en Ezeiza",
  ultimoReelSerie: "Documental del viajero",
  // Portada del último reel (vertical u horizontal, se recorta 4:5). Vacío = tapa de diseño con el título.
  ultimoReelPortada: "assets/ig/portada-ultimo-reel.jpg",

  // Texto a mano al lado del botón de votar, por ejemplo "nuevo capítulo cada jueves".
  // Vacío = no se muestra nada.
  nuevoCapitulo: "",

  // Dirección pública de esta página (se usa en el mensaje de WhatsApp y en Open Graph).
  sitio: "https://nowmadgroup.com/ig",

  // Lista de espera: SIN CONECTAR a propósito. Cuando elijan servicio, poner acá su dirección
  // de envío (por ejemplo la de Formspree, "https://formspree.io/f/xxxxxxx").
  // Para Netlify Forms ver el comentario en ig.js (función conectarLista).
  listaEspera: { endpoint: "" },

  series: {
    documental: { titulo: "Documental del viajero", bajada: "El viajero argentino en su hábitat natural.", foto: "assets/video/trekking-poster.webp", alt: "Viajeros caminando entre la niebla en la Patagonia" },
    expectativa: { titulo: "Expectativa vs. realidad", bajada: "Lo que esperás. Lo que te encontrás.", foto: "assets/photos/iguazu-1100.webp", alt: "Garganta del Diablo, en las cataratas del Iguazú" }
  },

  // EJEMPLO: los títulos son de muestra. Reemplazalos por los de los reels reales.
  episodios: [
    { serie: "documental", ep: 1, titulo: "El argentino en Ezeiza", portada: "", url: "PEGAR_URL_DEL_REEL" },
    { serie: "documental", ep: 2, titulo: "La migración del termo", portada: "", url: "PEGAR_URL_DEL_REEL" },
    { serie: "documental", ep: 3, titulo: "El ritual del sánguche en ruta", portada: "", url: "PEGAR_URL_DEL_REEL" },
    { serie: "expectativa", ep: 1, titulo: "Glaciar Perito Moreno", portada: "", url: "PEGAR_URL_DEL_REEL" },
    { serie: "expectativa", ep: 2, titulo: "Cataratas del Iguazú", portada: "", url: "PEGAR_URL_DEL_REEL" }
  ],

  // "¿Qué destino comparamos?": de 3 a 4. Todos llevan al último reel (ultimoReel).
  // "foto" vacía = tarjeta sin foto (sirve para el comodín).
  destinos: [
    { nombre: "Ushuaia", zona: "Tierra del Fuego · El fin del mapa", comentario: "USHUAIA", foto: "assets/photos/beagle-1100.webp", alt: "Canal Beagle y las montañas de Ushuaia" },
    { nombre: "Mendoza", zona: "Cuyo · Cordillera y bodegas", comentario: "MENDOZA", foto: "assets/photos/aconcagua-1100.webp", alt: "Cerro Aconcagua, en Mendoza" },
    // Comodín: sin foto. "comentario" vacío = la pastilla dice "Escribilo".
    { nombre: "Otro destino", zona: "Proponelo vos en los comentarios", comentario: "", foto: "", alt: "" }
  ],

  // "Lo que el folleto no te dice": datos reales que salen de los reels (tarjeta "Datos reales", se muestran hasta 3).
  // "icono" ya no se usa en la página nueva; se puede dejar.
  tips: [
    { lugar: "Glaciar Perito Moreno", icono: "🧊", texto: "Abrigo en capas y anteojos de sol. Sí, anteojos: el hielo refleja muchísimo la luz.", url: "PEGAR_URL_DEL_REEL" },
    { lugar: "Cataratas del Iguazú", icono: "🐾", texto: "Cuidá tu comida de los coatíes. Y no les des nada, aunque te pongan cara de pena: no se los alimenta.", url: "PEGAR_URL_DEL_REEL" },
    { lugar: "Cataratas del Iguazú", icono: "💦", texto: "Llevá ropa que se pueda mojar. Hay miradores donde salís empapado, y es parte de la gracia.", url: "PEGAR_URL_DEL_REEL" }
  ]
};
