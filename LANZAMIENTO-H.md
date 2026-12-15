# Preparación de lanzamiento

El panel /#lanzamiento muestra el estado de configuración y cuenta las obras de demostración, las reales y las que están en revisión. La configuración de una clave no acredita que el servicio externo funcione.

## Identidad y catálogo

En Portada puedes configurar el lema y la presentación de la editorial, además de sus colores y selección. El superadmin revisa y publica el catálogo real desde la mesa editorial. Oculta las demostraciones antes del anuncio público. No se eliminan libros automáticamente. El dominio y los originales definitivos requieren los datos del propietario.

## Correo sin Resend

Se implementa Brevo por API HTTPS. Configura BREVO_API_KEY y MAIL_FROM en Render con un remitente verificado en Brevo. Desde Lanzamiento solicita una prueba a tu cuenta. La recuperación envía un código de un solo uso que caduca a los 15 minutos. La respuesta pública evita confirmar qué correos están registrados. Google mantiene su recuperación de cuenta propia. Los avisos de publicaciones y comunidad continúan en la biblioteca de la web. El lector puede pedir que se envíen sus diez últimos avisos pendientes a su correo desde la biblioteca. Este envío se hace bajo solicitud.

No se han enviado correos reales durante las pruebas. El envío real requiere validar el remitente y la entrega desde la cuenta del propietario.

## Dominio

Agrega el dominio elegido en Render, configura los registros que Render indique y espera el certificado HTTPS. Actualiza PUBLIC_URL a https://tu-dominio y configura la redirección autorizada de Google con esa misma dirección seguida de /auth/google/callback. Comprueba el sitemap, los enlaces de recuperación y el acceso de Google en el nuevo dominio.

## Respaldos y restauración

Instala un cliente PostgreSQL de la misma versión o posterior a Neon en una máquina de confianza. Configura DIRECT_URL y BACKUP_KEY con una clave aleatoria hexadecimal de 64 caracteres. Guarda la clave separada del archivo y de GitHub.

Ejecuta node scripts/backup.mjs save archivo.nptbackup. El archivo incluye la base completa, incluidos datos privados, y se cifra con AES-256-GCM. El programa evita sobrescribir archivos. Para restaurar, apunta DIRECT_URL a una base vacía y ejecuta RESTORE_CONFIRM=EMPTY_DATABASE node scripts/backup.mjs restore archivo.nptbackup. La restauración es transaccional y se detiene ante errores. Mantén respaldos externos con la frecuencia que requiera la operación. Este lote no configura un almacenamiento remoto ni una programación de respaldos reales.

GitHub Actions prueba guardar y restaurar en otra base con datos ficticios. Cloudinary requiere su propia estrategia de conservación de originales, porque el respaldo PostgreSQL contiene referencias a las imágenes.

## Monitoreo y capacidad

Con PUBLIC_URL configurado ejecuta node scripts/monitor.mjs desde un monitor externo. /healthz verifica que el proceso responda y /readyz comprueba acceso a PostgreSQL. Render Free puede suspenderse. La comprobación no evita la suspensión.

La prueba automatizada de carga realiza 25 consultas del catálogo con concurrencia 5 y límite de p95 de 5 segundos sobre una instancia local. El resultado no representa la capacidad de Render Free. La revisión de accesibilidad incluye nombres de controles, etiquetas, imágenes y atributos ARIA del catálogo, además de cuatro anchos de pantalla. No reemplaza una auditoría manual con lector de pantalla.

## Activación pendiente

El correo real, los DNS, la restauración de un respaldo real y el anuncio con catálogo definitivo requieren sus datos externos. El código y los ensayos de este lote permiten prepararlos y comprobarlos.

## Seguimiento del lanzamiento desde el panel

En `/#lanzamiento`, el superadmin puede revisar obras de pago publicadas sin muestra, pedidos pagados pendientes de entrega y entregas sin liquidar. El recuento omite obras con identificador que comienza por `demo`. El registro de ventas enlazado incluye también esas pruebas. Los pedidos siguen contando si se retira la obra. Comprueba las reservas y su fecha antes de enviar archivos.

Antes de anunciar una obra, revisa su muestra pública y comprueba el destinatario y el importe del mensaje de WhatsApp. Verifica los archivos PDF y EPUB por separado. El panel no certifica los archivos, el pago ni la recepción de mensajes.

La medición local conserva las últimas 500 respuestas finalizadas de la API en memoria por proceso. Incluye errores 5xx y el percentil 95 de duración en milisegundos, con un desglose de las solicitudes al catálogo que están en esa ventana. Una muestra pequeña puede variar mucho. Al reiniciar Render se pierden las mediciones. Se excluyen tiempos de red del lector, respuestas de la caché externa y arranque previo al servidor. Si aumentan los errores, revisa los registros de Render y la disponibilidad de Neon.
