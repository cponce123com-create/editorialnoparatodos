# Revisión previa al lanzamiento · Lote G

La revisión abarca el código de la editorial, sus pruebas con PostgreSQL desechable y los recorridos de interacción en Chromium. Las operaciones de prueba usan datos ficticios.

| Área                      | Control verificado                                                 | Resultado de la revisión                                                                                                                      |
| ------------------------- | ------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------- |
| A · Versiones y comunidad | Restauración, edición simultánea, series y perfiles públicos       | Se filtran las obras retiradas en perfiles públicos. Se impide cobrar una entrega si el formulario omite la serie.                            |
| B · Mesa de producción    | Roles, versiones, muestras y archivos comerciales                  | Se mantienen los permisos de lectura, las pruebas de venta de libros de la mesa y la protección de originales.                                |
| C · Difusión              | Alcance de métricas, citas y ventas por campaña                    | Las notas personales quedan fuera de las citas populares. La campaña conserva el vínculo con el pedido.                                       |
| D · Intercambio           | Orden de capítulos, rechazo de EPUB incompletos, descarga gratuita | Las pruebas cubren archivos e importación web. No incluyen la app nativa Android.                                                             |
| E · Operación             | Datos estructurados, origen, caché, fechas y dependencias          | Se incorporan índices por estado y obra para consultas cronológicas. El listado comercial usa paginación. La caché privada sigue desactivada. |
| F · Lectura               | Anotaciones de autor y lector, moderación y lectura sin conexión   | La comprobación del navegador apaga el servidor aislado antes de abrir la copia local.                                                        |
| G · Gestión               | Accesos por rol, referencias, liquidaciones concurrentes, portada  | Se prueba el rechazo de duplicados, el aislamiento entre autores, las versiones simultáneas y el recorrido móvil de venta.                    |

## Verificación reproducible

Usa una base vacía de prueba, instala con npm ci, ejecuta npm run build y npx prisma migrate deploy. Con TEST_DATABASE=yes, ejecuta npm test. El flujo de GitHub Actions crea un esquema separado para checks/management.mjs y checks/reading.mjs y comprueba la versión pública después de la fusión.

## Límites

La revisión no certifica capacidad bajo carga, restauración de copias de seguridad externas, disponibilidad de servicios de terceros, cumplimiento fiscal ni pagos reales. Los informes se basan en registros confirmados manualmente. Las liquidaciones quedan cerradas al confirmar y la interfaz no incluye reembolsos. Antes de operar con cobros reales, verifica el porcentaje de cada obra y las condiciones pactadas con el autor.
