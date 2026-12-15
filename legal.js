export const legalPages = {
  "/privacidad": {
    title: "Privacidad",
    body: `<h2>Responsable y contacto</h2><p>Pendiente de completar la identidad legal, RUC, domicilio y correo para ejercer derechos sobre los datos personales.</p><h2>Datos y finalidades</h2><p>La editorial trata los datos de cuenta, perfil, manuscritos, actividad de lectura, mensajes, pedidos y operaciones registradas para prestar sus servicios. El acceso con Google y el correo de recuperación son opcionales cuando están configurados. Las notas privadas solo están disponibles para su cuenta. Los perfiles públicos y las intervenciones aprobadas son visibles para los visitantes.</p><h2>Firmas y comentarios</h2><p>El seudónimo sustituye al nombre del autor en la ficha pública del panfleto. La editorial conserva la relación con la cuenta. El texto, los enlaces, las imágenes y sus créditos pueden revelar la identidad del autor. Los comentarios de visitantes requieren correo privado y pasan por moderación antes de mostrarse.</p><h2>Proveedores y conservación</h2><p>Render, Neon y Cloudinary participan en el alojamiento y almacenamiento. Si se activa el correo, Brevo participa en el envío. Las compras se coordinan en WhatsApp. Deben revisarse sus condiciones, las transferencias internacionales, las bases de tratamiento y los plazos de conservación antes de aprobar esta política.</p><h2>Derechos</h2><p>La versión definitiva debe indicar cómo solicitar acceso, rectificación, cancelación y oposición, revocar el consentimiento cuando corresponda y contactar a la Autoridad Nacional de Protección de Datos Personales. Se debe revisar la Ley N.º 29733 y su reglamento aprobado por el D.S. N.º 016-2024-JUS.</p><p>Los visitantes menores de edad y el tratamiento de sus datos requieren condiciones específicas que están pendientes de revisión.</p>`,
  },
  "/terminos": {
    title: "Términos de uso",
    body: `<h2>Lectura y publicación</h2><p>Las publicaciones gratuitas pueden leerse en la web. Los libros de pago ofrecen una muestra autorizada. Los autores deben tener los derechos de los textos e imágenes que entregan y las condiciones de publicación deben acordarse con la editorial.</p><h2>Compra y entrega</h2><p>El botón de compra abre WhatsApp para coordinar el pago y la entrega manual. La confirmación de pago, los formatos disponibles, la fecha de entrega y cualquier preventa deben verificarse antes de pagar. Los acuerdos de regalías se pactan con cada autor.</p><h2>Condiciones pendientes</h2><p>La identidad del proveedor, las condiciones de devolución, la atención de incidencias y las licencias de uso de archivos deben completarse y revisarse conforme a los derechos del consumidor. Este borrador no establece una renuncia a derechos legales.</p><h2 id="reclamaciones">Libro de Reclamaciones</h2><p>Pendiente de habilitar el Libro de Reclamaciones virtual y su enlace permanente, identificar al proveedor y establecer el procedimiento de atención. Esta sección no recibe reclamaciones ni reemplaza el libro. Debe revisarse el Código de Protección y Defensa del Consumidor y la regulación aplicable antes de iniciar ventas.</p>`,
  },
  "/cookies": {
    title: "Cookies y almacenamiento",
    body: `<h2>Identificador de visitante</h2><p>La cookie visitor identifica este navegador para puntuaciones, aplausos y registros de actividad. Se conserva hasta un año. La emite el servidor con HttpOnly y SameSite=Lax. En producción se marca Secure. Puede borrarse desde la configuración del navegador.</p><h2>Sesión y preferencias</h2><p>La cookie sid mantiene el acceso a una cuenta. Se utilizan cookies temporales para el acceso con Google. El navegador guarda preferencias de lectura, citas de visitantes, borradores y la confirmación de este aviso en su almacenamiento local. Las lecturas sin conexión se guardan en IndexedDB y se eliminan desde Mis copias o borrando los datos del sitio.</p><h2>Aviso</h2><p>El botón Entendido solo cierra el aviso informativo. No representa consentimiento general para finalidades adicionales. Debe revisarse qué mecanismos de elección y bases jurídicas corresponden a cada tratamiento antes de aprobar esta política.</p>`,
  },
};
export function staticPage(
  template,
  { title, body, path, base, escape, status = 200 },
  s,
) {
  const page = template
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, "")
    .replace(
      "<title>No Para Todos — Editorial independiente</title>",
      () =>
        `<title>${escape(title)} · No Para Todos</title><link rel="canonical" href="${escape(base + path)}"><meta name="robots" content="noindex"><meta name="description" content="${escape(title)} de Editorial No Para Todos.">`,
    )
    .replace(
      /<nav\b[^>]*><\/nav>/,
      '<nav aria-label="Navegación principal"><a href="/">Inicio</a><a href="/catalogo">Catálogo</a><a href="/blog">Blog</a></nav>',
    )
    .replace(
      /<button\b[^>]*class="mobile"[^>]*>[\s\S]*?<\/button>/g,
      '<a class="mobile" href="/catalogo">Catálogo</a>',
    )
    .replace(
      /<button\b[^>]*>(Acceder[\s\S]*?|Panel editorial[\s\S]*?)<\/button>/g,
      '<a href="/#panel">$1</a>',
    )
    .replace(/<button\b[^>]*id="installNpt"[^>]*>[\s\S]*?<\/button>/g, "")
    .replace(
      /<main[^>]*>[\s\S]*?<\/main>/,
      () =>
        `<main id="contenido" tabindex="-1"><article class="wrap legal"><h1>${escape(title)}</h1>${body}</article></main>`,
    );
  s.status(status).type("html").send(page);
}
export function legalRoutes({ app, template, base, escape }) {
  app.get(Object.keys(legalPages), (r, s) => {
    const p = legalPages[r.path.replace(/\/$/, "")];
    staticPage(
      template,
      {
        ...p,
        path: r.path.replace(/\/$/, ""),
        base,
        escape,
        body:
          '<p class="legalDraft"><strong>Borrador · revisar con abogado</strong></p>' +
          p.body,
      },
      s,
    );
  });
}
