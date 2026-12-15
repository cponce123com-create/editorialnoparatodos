# Plan de trabajo: editorial y blog

## Estado de esta entrega

El PR #7 fue fusionado con pruebas de integración pendientes. Esta corrección adapta la integración y añade regresiones sobre los flujos nuevos. No acredita el estado de la versión publicada en Render.

Se preparan paneles diferenciados para libros y blog, publicación directa de Opinión y Panfleto para escritores autorizados, firma opcional con seudónimo en panfletos, formulario de opiniones con correo privado y mejoras del editor. Los libros conservan su revisión editorial. Los comentarios conservan la moderación previa.

Los registros de Render facilitados por el propietario mostraron un fallo de arranque por VISITOR_SECRET ausente o insuficiente. Ese problema de configuración es distinto del fallo de npm test corregido en esta entrega. No se ha vuelto a comprobar aquí el estado del despliegue público.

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

## Pendientes del plan general

- Completar el inventario y la matriz de equivalencia funcional con Medium.
- Ampliar la revisión de privacidad de firmas en relaciones, series, historial y otros canales públicos. Las comprobaciones de esta entrega cubren las rutas y flujos indicados.
- Ampliar el editor en escritorio y móvil con los demás tipos de bloques e importación.
- Comprobar entrega real por Brevo y subida real a Cloudinary con la configuración del propietario.
- Revisar la separación completa de métricas y ventas entre las áreas.
- Verificar versión publicada, salud, base de datos y permisos en Render tras el despliegue.

La corrección del CI no representa el cierre de las seis fases.
