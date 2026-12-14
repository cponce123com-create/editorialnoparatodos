# Plan de trabajo: editorial y blog

## Estado de esta entrega

Cambios en preparación. Esta rama no está aprobada para fusión ni acredita un despliegue en Render.

Se preparan paneles diferenciados para libros y blog, publicación directa de Opinión y Panfleto para escritores autorizados, firma opcional con seudónimo en panfletos, formulario de opiniones con correo privado y mejoras del editor. Los libros conservan su revisión editorial. Los comentarios conservan la moderación previa.

La comprobación del sitio público mostró la pantalla de arranque de Render. No se ha confirmado la causa ni que sirva la última compilación.

## Fases, en orden

| Fase | Alcance | Criterio de cierre |
| --- | --- | --- |
| 1 | Diagnóstico, inventario de módulos, versión publicada y comparación con Medium | Informe con evidencia, gravedad y diferencias priorizadas; compilación pública comprobada |
| 2 | Separar editorial y blog en navegación, paneles y permisos; publicación directa de panfletos y columnas; seudónimo opcional en panfletos | Pruebas de autoría, publicación, retirada e historial; revisión de identidad en páginas, API, perfiles y descargas |
| 3 | Editor: párrafos, selección, formato, enlaces, imágenes, YouTube, borradores y vista previa | Insertar, guardar y reabrir conserva contenido; verificación en escritorio y móvil |
| 4 | Opiniones sin cuenta con correo privado | Moderación previa, rechazo de datos inválidos, límites de envío y ausencia del correo en respuestas públicas |
| 5 | Seguridad, rendimiento, accesibilidad y operación | Permisos y originales protegidos, recorridos móviles y accesibles; correo y recuperación comprobados según configuración disponible |
| 6 | Pruebas completas y revisión en producción | Integración y navegador aprobados, despliegue comprobado e informe de cierre con límites y pendientes |

Los fallos críticos se atienden al detectarlos. Se respeta la decisión previa de no automatizar respaldos diarios ni almacenamiento externo.

## Validación realizada sobre esta copia

- `git diff --check`: aprobado.
- Comprobaciones de sintaxis de los archivos JavaScript modificados: aprobadas.
- `npm run build`: aprobado.
- Selección de pruebas locales sin PostgreSQL: **44 aprobadas, 0 fallidas** (archivos de libros, credenciales, recursos generados, Google, metadatos, operación, robustez, muestras, sitemap, TOTP, interfaz y visitor).

Las 99 pruebas del lote anterior no se presentan como resultado de esta rama.

## Pendientes antes de fusionar

- Completar el inventario y la matriz de equivalencia funcional con Medium.
- Ejecutar y adaptar la integración con PostgreSQL para los nuevos campos de firma y correo; las pruebas existentes de comentarios de invitados aún necesitan enviar correo.
- Añadir regresiones de publicación directa, concurrencia, permisos, retirada, privacidad de firma y contacto del lector.
- Completar la recuperación local de borradores con firma y revisar todos los puntos públicos que puedan vincular una firma con la cuenta real.
- Probar el editor real en Chrome y móvil, incluidos selección, enlaces, imágenes, YouTube y reapertura.
- Revisar navegación, catálogo, paneles, accesibilidad y separación de ventas del blog.
- Revisar y aplicar la migración `202612140017_blog_signatures` en una base desechable antes de producción.
- Verificar versión publicada, salud, base de datos y permisos en Render.

Los cambios están disponibles para revisión como borrador; no representan el cierre de las seis fases.
