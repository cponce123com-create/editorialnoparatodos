# Plan de trabajo: editorial y blog

## Revisión del 15 de diciembre de 2026

La base es el PR #10. Su [validación en producción](https://github.com/cponce123com-create/editorialnoparatodos/actions/runs/49473748990) terminó correctamente. La rama de los lotes A–E requiere su propia comprobación después de la fusión.

| Área            | Evidencia de revisión                                                                                                                                                                                                                                                              | Alcance pendiente                                                                                                                                                                                                  |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| A · Edición     | composer.js, studio.js, checks/blog.mjs y server.test.js. Importación de TXT y extracción de texto DOCX, formato, enlaces, tablas, galería y YouTube. Prueba de dos escrituras simultáneas y recuperación de la revisión anterior.                                                 | La importación de Word extrae texto. El recorrido de navegador usa TXT y simula el almacenamiento de imágenes.                                                                                                     |
| B · Firmas      | blog.js, publishing.js, reach.js y migración 018. Identificadores aleatorios persistentes, perfiles y comentarios, restricción de versiones, separación de series y seguimiento. Migración ensayada en PostgreSQL con seguidores, estadísticas, versión y vista previa anteriores. | Las URL de perfiles antiguos dejan de ser válidas. Los datos que alguien guardó antes, créditos y enlaces personales pueden revelar identidad. No se garantiza anonimato absoluto.                                 |
| C · Operación   | operations.js, server.js y panel de lanzamiento. Prueba restringida de subida y borrado en Cloudinary, contador de publicaciones vencidas y estado del token. Cobertura de permisos, recuperación, fallos y concurrencia del cron.                                                 | Sin credenciales externas en el entorno de pruebas. Falta verificar entrega y recuperación reales, subida real, OAuth y ejecución programada externa. El formulario de producción no mostró Google en la revisión. |
| D · Interfaz    | public/app.js, boot.js y extra.css. Carga lenta, recuperación, navegación sin JS, transición reducida y pruebas de giro mediante teclado y botones entre 320 y 1366 px.                                                                                                            | Las pruebas usan Chrome con ventanas redimensionadas. El servidor gratuito puede tardar en despertar antes de entregar HTML.                                                                                       |
| E · Publicación | server.js, legal.js y checks/deployment.mjs. Canonical de /revista hacia /blog, textos alternativos en redes, permisos de panel, catálogo público y comprobación de versión.                                                                                                       | Completar identidad y contacto del proveedor, plazos, devoluciones y Libro de Reclamaciones operativo. Mantener el aviso de revisión jurídica.                                                                     |

## Comparación funcional con Medium

Referencia de alcance para la experiencia de escritura y publicación — [guía de Medium](https://help.medium.com/hc/en-us/articles/225168768-Writing-and-publishing-your-first-story). La tabla indica qué puede hacer un autor aquí y cómo se valida. La comparación se limita al flujo editorial.

| Tarea del autor                 | No Para Todos                                                              | Prioridad de validación                                              |
| ------------------------------- | -------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| Escribir y recuperar borradores | Guardado con versión, copia de pestaña e historial privado                 | Alta. Conflicto 409, conservar el contenido y permitir restauración. |
| Aplicar formato a la selección  | Barra flotante, encabezados, citas, listas, enlaces y retirada del formato | Alta. Revisar teclado y selección táctil en dispositivos físicos.    |
| Ilustrar un texto               | Portada, créditos, pie, descripción, galería y vídeo                       | Alta. Confirmar subida externa y revisar los derechos de imágenes.   |
| Publicar y distribuir           | Opinión y panfleto directos, libros con revisión, enlace público y redes   | Alta. Verificar página y perfil después del despliegue.              |
| Crear comunidad                 | Seguimiento por firma, aplausos, respuestas moderadas y avisos             | Media. Verificar los correos con el remitente definitivo.            |

## Pruebas de esta rama

La batería local aprobó 104 pruebas sin omisiones con PostgreSQL vacío y 18 migraciones. Compilación correcta y cero vulnerabilidades en dependencias de producción. Se verificó por separado la actualización de firmas con datos sintéticos. Las pruebas de navegador y el respaldo se ejecutan también en GitHub Actions. El control público de Render se ejecuta tras la fusión en main.

## Antecedentes del proyecto

## Fases, en orden

| Fase | Alcance                                                                                                                                  | Criterio de cierre                                                                                                                  |
| ---- | ---------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| 1    | Diagnóstico, inventario de módulos, versión publicada y comparación con Medium                                                           | Informe con evidencia, gravedad y diferencias priorizadas; compilación pública comprobada                                           |
| 2    | Separar editorial y blog en navegación, paneles y permisos; publicación directa de panfletos y columnas; seudónimo opcional en panfletos | Pruebas de autoría, publicación, retirada e historial; revisión de identidad en páginas, API, perfiles y descargas                  |
| 3    | Editor: párrafos, selección, formato, enlaces, imágenes, YouTube, borradores y vista previa                                              | Insertar, guardar y reabrir conserva contenido; verificación en escritorio y móvil                                                  |
| 4    | Opiniones sin cuenta con correo privado                                                                                                  | Moderación previa, rechazo de datos inválidos, límites de envío y ausencia del correo en respuestas públicas                        |
| 5    | Seguridad, rendimiento, accesibilidad y operación                                                                                        | Permisos y originales protegidos, recorridos móviles y accesibles; correo y recuperación comprobados según configuración disponible |
| 6    | Pruebas completas y revisión en producción                                                                                               | Integración y navegador aprobados, despliegue comprobado e informe de cierre con límites y pendientes                               |

Los fallos críticos se atienden al detectarlos. Se respeta la decisión previa de no automatizar respaldos diarios ni almacenamiento externo.

## Corrección del CI después del PR #7

Las cuatro subpruebas fallaban porque sus datos y expectativas seguían usando el catálogo mixto y los comentarios de invitados sin correo. Ahora cada área de listado usa sus propios datos y se verifica la paginación en /catalogo, /revista y /blog. Los comentarios de invitados incluyen un correo válido. Las reseñas siguen reservadas a lectores con cuenta.

Se corrige además la recuperación del tipo de firma y seudónimo desde la copia local, el guardado pendiente al volver al panel del blog, el selector de áreas oculto en móvil, la selección aleatoria limitada al catálogo de libros y la navegación sin red en /blog. No se añaden dependencias, variables ni migraciones.

La integración comprueba publicación directa, denegación a visitantes y lectores, revisión conservada para libros y ensayos, retirada concurrente, versiones obsoletas, historial, notificaciones, firma pública en metadatos y EPUB, correo privado y moderación. No se envían correos reales.

El nuevo checks/blog.mjs recorre el editor a 390 píxeles, párrafos, selección para enlaces, conversión de YouTube, imagen con pie y crédito, recuperación del seudónimo, guardado, reapertura y publicación. La subida a Cloudinary se simula y no acredita el servicio real.

## Validación de esta corrección

- npm test con TEST_DATABASE=yes y PostgreSQL vacío: 102 pruebas aprobadas.
- npm run build y npm audit --omit=dev: compilación aprobada y cero vulnerabilidades.
- Checks de Chrome: carga inicial, administración, accesibilidad con axe, blog y lectura sin conexión.
- git diff --check y formato Prettier de los archivos modificados.
