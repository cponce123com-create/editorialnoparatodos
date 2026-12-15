# No Para Todos

Primera versión funcional de la editorial. Servicio Node.js 24, Express 5, PostgreSQL, Prisma 6 y Cloudinary. La interfaz conserva el diseño del prototipo sin requerir un servidor de frontend separado.

## Despliegue en Render

1. En Neon crea un proyecto de PostgreSQL para la editorial. En Connect copia dos cadenas de la misma base, rama, usuario y región. Usa el formato de URL de Prisma con SSL. Conserva las contraseñas codificadas en la URL.
2. En Cloudinary copia la URL de acceso de API desde la consola de credenciales. No compartas el secreto ni lo guardes en GitHub.
3. En Render elige New → Blueprint, conecta este repositorio en main y selecciona render.yaml. Completa los seis valores pendientes de la tabla. El servicio recibe su URL automáticamente de Render.
4. Al terminar, abre /healthz y comprueba que devuelve {"ok":true}. Visita /api/catalog para comprobar la consulta a Neon. Abre la página y entra por Acceder.
5. Cambia la contraseña inicial desde Mi panel. Después del primer inicio correcto puedes retirar SUPERADMIN_PASSWORD del entorno. La aplicación solo usa esas credenciales para crear el primer superadmin cuando aún no existe. Cambiar la variable posteriormente no cambia la clave guardada.
6. Crea las cuentas de escritores desde el panel. Envía las claves iniciales por un canal privado y pide que las cambien. No hay registro público de administradores.

Si utilizas New → Web Service, configura estos valores manualmente.

| Campo             | Valor                              |
| ----------------- | ---------------------------------- |
| Name              | editorialnoparatodos               |
| Branch            | main                               |
| Runtime           | Node                               |
| Root Directory    | Vacío                              |
| Instance          | Free                               |
| Build Command     | npm ci --omit=dev && npm run build |
| Start Command     | npm start                          |
| Health Check Path | /healthz                           |

El arranque aplica las migraciones pendientes antes de abrir el puerto. Render proporciona PORT. No necesitas disco persistente. Evita ejecutar migraciones de desarrollo en producción.

| Variable             | Valor                                                                                                                                                                |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| DATABASE_URL         | Neon con pooling activado, host con -pooler, por ejemplo postgresql://USER:PASSWORD@ep-example-pooler.region.aws.neon.tech/neondb?sslmode=require&connection_limit=3 |
| DIRECT_URL           | Neon con pooling desactivado para migraciones, por ejemplo postgresql://USER:PASSWORD@ep-example.region.aws.neon.tech/neondb?sslmode=require                         |
| CLOUDINARY_URL       | cloudinary://API_KEY:API_SECRET@CLOUD_NAME                                                                                                                           |
| WHATSAPP_NUMBER      | Número internacional sin + ni espacios, por ejemplo 51 seguido de nueve dígitos para Perú                                                                            |
| SUPERADMIN_EMAIL     | Tu correo privado de acceso                                                                                                                                          |
| SUPERADMIN_PASSWORD  | Contraseña única de 14 a 200 caracteres. Usa un gestor para generarla                                                                                                |
| NODE_ENV             | production                                                                                                                                                           |
| SEED_DEMO            | false en producción                                                                                                                                                  |
| PUBLIC_URL           | URL HTTPS del dominio final, sin ruta ni barra final. El servidor compara el encabezado Origin con esta URL.                                                         |
| BREVO_API_KEY        | Clave de envío de Brevo.                                                                                                                                             |
| MAIL_FROM            | Remitente verificado en Brevo.                                                                                                                                       |
| GOOGLE_CLIENT_ID     | Identificador OAuth de Google.                                                                                                                                       |
| GOOGLE_CLIENT_SECRET | Secreto OAuth de Google.                                                                                                                                             |
| BACKUP_KEY           | Clave hexadecimal de 32 bytes para respaldos. Guarda una copia fuera del servicio.                                                                                   |

Estas seis variables se declaran con `sync: false` en render.yaml y se configuran en el entorno privado de Render.

No incluyas comillas ni el nombre de la variable dentro del valor. En Blueprint los dos valores fijos están preconfigurados. Si sustituyes un dominio actualiza PUBLIC_URL para que coincida con el origen desde el que usas la web.

## Contenido y operación

- SEED_DEMO=true inserta seis libros y cuatro textos de muestra con autores ficticios. Usa una base de pruebas separada. Desactivarlo evita nuevas inserciones y conserva las publicaciones que ya existen.
- Perfil permite actualizar nombre público, biografía y foto. Cloudinary recibe fotos y portadas públicas, hasta 5 MB. Evita subir originales comerciales.
- Un escritor puede guardar borradores propios y enviarlos a revisión. El superadmin revisa y puede publicar, destacar, calificar, ocultar o devolver a borrador. Devolver una publicación la retira del catálogo hasta que vuelva a aprobarse.
- Precio 0 habilita lectura completa y PDF generado desde texto. En un libro de pago coloca SOLO el prólogo y fragmentos autorizados. Separa las páginas de muestra con una línea de tres guiones. Todo el contenido introducido queda accesible cuando se publica. Puedes importar muestras locales según la sección Revista. No hay almacenamiento de originales de pago.
- La compra crea un pedido iniciado y abre WhatsApp con su código. Verifica el pago por separado, registra Pagado, envía manualmente el PDF y EPUB y marca Entregado. Un clic no acredita una venta.
- El voto se actualiza por cookie del navegador. Las publicaciones tienen URLs públicas y metadatos para compartir. Las herramientas Escribiendo y Lee.pe se presentan como referencias, sin cuentas conectadas.

## Desarrollo y pruebas

Usa Node 24 y npm. Copia .env.example a .env y completa los valores de desarrollo. Exporta las variables en la terminal antes de ejecutar los comandos. Nunca confirmes el archivo .env en Git.

```sh
npm ci
npm run build
npm start
```

Para pruebas usa otra base PostgreSQL desechable vacía. Configura DATABASE_URL y DIRECT_URL hacia esa base en una terminal independiente. Las pruebas insertan datos ficticios y se detienen si ya existen usuarios.

```sh
npx prisma migrate deploy
TEST_DATABASE=yes npm test
npm audit --omit=dev
```

Antes del lanzamiento prueba las cargas reales de Cloudinary, el enlace de WhatsApp y la entrega. Revisa autorizaciones de publicación, condiciones de venta, privacidad y respaldo de Neon.

## Revista y operación editorial

- /revista ofrece lecturas recientes y populares, búsqueda, temas y seguimiento local de autores. El navegador conserva guardados y citas. El nombre de quien responde es público y no está verificado. Las respuestas esperan aprobación del superadmin. El aplauso es reversible y se cuenta una vez por cookie y publicación.
- En el editor puedes escribir subtítulos con ##, citas con > y énfasis con asteriscos. El texto se respalda en la pestaña actual. Guarda el borrador en el servidor antes de salir. La galería admite hasta cuatro imágenes públicas y la primera sirve de contraportada.
- El importador procesa PDF con texto y EPUB XHTML sin DRM en el navegador. Límites de 20 MB, 600 páginas PDF y 80 000 caracteres de texto final. No realiza OCR ni reproduce la maquetación original. Define el precio antes de importar. Con precio cero se importa el texto completo. Para libros de pago revisa la muestra automática, que depende de los encabezados y del presupuesto de palabras. El archivo de origen no se envía. La entrega comercial sigue siendo manual.
- El panel registra aperturas por pestaña, solicitudes de PDF y ventas confirmadas. No son lectores únicos certificados. Las liquidaciones registran importes ya abonados al autor sobre pedidos entregados. No transfieren fondos. Confirma el acuerdo antes de registrar cada importe.
- El superadmin puede restablecer el acceso de un escritor tras verificar su identidad. Entrega la clave por un canal privado. Si pierdes el acceso de superadmin, en una terminal privada del proyecto con DATABASE_URL y SUPERADMIN_EMAIL configurados define RECOVERY_PASSWORD temporalmente y ejecuta node recover.js. Quita esa variable después. Se cierran las sesiones del usuario. No ejecutes este comando en cada arranque.
- Las variables opcionales ESCRIBIENDO_URL y LEE_URL habilitan enlaces HTTPS en Herramientas. No comparten datos de usuarios.
- npm start aplica automáticamente la migración aditiva de la revista. Las lecturas históricas antes de la migración no se contabilizan. La restauración debe incluir Neon y los recursos de Cloudinary.

## Lectores y recuperación de acceso

El registro es opcional. Acceder → Crear cuenta de lector abre una biblioteca privada. Los lectores no pueden acceder al panel editorial, subir archivos ni publicar obras. El registro no verifica la propiedad del correo. Usa una dirección propia y comprueba que esté bien escrita.

- Visitantes sin cuenta conservan favoritos, citas y seguimientos en el navegador. La opción Importar lecturas copia esos datos a la cuenta de forma explícita y deja intactos los originales locales. Evita importar datos en un dispositivo compartido.
- Las cuentas sincronizan guardados, autores seguidos, temas, citas y avance. El avance se registra al dejar de hacer scroll por un instante. Los cambios se recuperan al abrir la biblioteca, al volver a la pestaña y con Sincronizar. Para ti prioriza autores seguidos y temas elegidos, y puntúa afinidades con las obras guardadas, citadas y leídas.
- Avisos internos por publicaciones y respuestas aprobadas. Los autores también ven devoluciones a borrador. Se muestran los 60 últimos. Puedes pausarlos o marcarlos como leídos. No son notificaciones push.
- Guarda el código privado de un solo uso que aparece al registrarte, cambiar la clave o recuperarla. Puedes reemplazarlo en Biblioteca con tu contraseña actual. La recuperación revoca las sesiones anteriores y los códigos previos.
- El despliegue sigue usando npm start. La migración 202612140003_readers conserva los usuarios y las publicaciones existentes.

## Acceso con Google

1. Crea en Google Cloud un cliente de OAuth de tipo aplicación web. Configura la pantalla de consentimiento y los usuarios de prueba si la aplicación está en modo de pruebas.
2. Registra como URI de redirección autorizada exactamente https://editorialnoparatodos.onrender.com/auth/google/callback . Si usas otro dominio cambia también PUBLIC_URL en Render. Para desarrollo local usa http://localhost:3000/auth/google/callback .
3. Añade GOOGLE_CLIENT_ID y GOOGLE_CLIENT_SECRET al entorno privado del servicio y reinícialo. No se necesita proveedor de correo para acceder ni para usar el código de respaldo. Si faltan credenciales, el botón de Google permanece oculto.
4. Las cuentas locales se vinculan desde Mi biblioteca → Vincular Google tras confirmar la contraseña y seleccionar el mismo correo. Si el correo ya existe nunca se fusionan cuentas automáticamente. Las altas por Google crean lectores y se recuperan con Google. El sitio solo solicita identidad básica y no almacena tokens de acceso.
5. Para las cuentas con contraseña se mantiene /#recuperar con un código de respaldo de un solo uso. Las cuentas de Google no tienen contraseña local.

## Columnas y panfletos

En Mi panel → Escribir columna elige el formato y tema. Añade título, bajada y portada, con su descripción, pie y crédito. La portada se envía al guardar, incluido el autoguardado. Las imágenes interiores se suben al insertarlas, incluso si abandonas el borrador. Utiliza únicamente imágenes autorizadas para su publicación. Admite JPG, PNG y WebP de hasta 5 MB.

El editor visual usa Tiptap y se carga solo al escribir. La barra incluye títulos, citas, enlaces, listas, separadores y formato de texto. Selecciona texto para abrir la barra flotante. Puedes pegar, arrastrar o insertar una imagen y pulsarla para cambiar sus metadatos, presentación o eliminarla del artículo. La copia de pestaña conserva texto y referencias a imágenes ya subidas. Vuelve a seleccionar la portada local si aún no se había subido al recuperar la copia. La versión web muestra las ilustraciones. El PDF gratuito sigue siendo una edición de texto con créditos.

El comando npm run build genera el cliente Prisma y el módulo público del editor. La migración aditiva conserva artículos anteriores y sus versiones de texto simple.

## Autoguardado y bloques

Los cambios de texto y portada se guardan en el servidor tras 2,5 segundos de pausa. Espera la confirmación antes de cerrar. La galería del libro se aplica solo al guardar manualmente o enviar a revisión. Si otra pestaña cambia el borrador, descarga tu copia JSON para consultar el texto y vuelve a abrir la última versión antes de integrar cambios. Los borradores incompletos permanecen privados.

En una línea vacía pulsa / o usa + Bloque para insertar un video de YouTube, audio con URL HTTPS directa, un enlace o un libro del catálogo. Pulsa el bloque para editarlo o eliminarlo. YouTube se carga al pulsar reproducir. El libro muestra la portada y el precio vigentes.

## Perfiles y redes

Desde el panel puedes añadir ciudad, web HTTPS y banner. La página /autor/ID está disponible al publicar la primera obra. La revista muestra en portada el texto destacado o el más reciente.

En una obra publicada pulsa Crear para redes. Puedes seleccionar una cita antes de abrir el diseñador, editar el texto, elegir formato cuadrado o historia y descargar un PNG o un ZIP con tres piezas. El QR lleva al enlace público de la obra. Para un carrusel usa un fragmento en la segunda pieza. Revisa los permisos de uso de imágenes antes de compartir.

El comando de compilación genera también public/social.js. El inicio aplica automáticamente la migración 202612140005_profiles. No se requieren nuevas variables en Render.

## Lote A · Edición, comunidad y series

En el panel, abre una columna y despliega **Herramientas de escritura**. El modo enfoque oculta los metadatos. El diccionario del navegador proporciona la corrección ortográfica. El importador de Word agrega el texto de un .docx local de hasta 5 MB, sin estilos ni archivos incrustados. La galería acepta de dos a seis imágenes. Revisa los créditos y descripciones al pulsar cada foto. El índice se genera a partir de los subtítulos. Las notas al pie se agregan al final, con llamadas numeradas.

**Edición, historial y publicación por entregas** permite comparar el texto actual con las últimas 30 versiones y restaurar el borrador. Los enlaces de lectura privada comparten una instantánea con quien tenga el enlace durante siete días. Al generar otro, revocarlo, publicar u ocultar la obra se invalida el anterior. El autor y la dirección editorial ven las observaciones privadas por fragmento. En la revisión selecciona texto y pulsa **Anotar selección**. El autor puede resolver o reabrir cada observación.

En **Mi biblioteca** se pueden organizar lecturas por estado y colección, fijar el reto anual y descargar su resumen. El año se calcula con la hora de Perú. Marcar una obra como terminada cuenta una vez por año. Los minutos son estimaciones de las obras terminadas. El perfil público es opcional y muestra nombre, estados, favoritos y colecciones. Las citas, el avance y las metas son privados. Solo se puede recomendar una obra a alguien que siga al remitente y tenga perfil público. Las reseñas y sus respuestas requieren aprobación y se pueden marcar como spoiler.

Crea la serie desde la edición de una obra. Asigna temporada y entrega únicas. Las entregas son gratuitas y cada una conserva sus comentarios y progreso. Al aprobar una entrega en revisión, la dirección puede programar una fecha y hora local. El servidor procesa pendientes cada 30 segundos y al arrancar. Si Render está suspendido, se publican al despertar y no se garantiza el minuto exacto. Los avisos son internos y respetan las preferencias de la cuenta.

**Compilar libro** crea un borrador gratuito con el texto de las entregas publicadas en orden. El límite es de 80 000 caracteres. Revisa la edición antes de publicar. Para vender el libro reemplaza el texto íntegro por una muestra autorizada y conserva los originales fuera de la web.

Render mantiene los comandos actuales. La migración 202612140006_lote_a se aplica al iniciar. No se requieren variables nuevas.

## Lote B · Mesa editorial

Desde **Mi panel → Mesa editorial** crea un original privado o copia un borrador de libro. Para libros de pago importa el original en la mesa, nunca en el campo de lectura pública del editor anterior. La publicación rápida de columnas y libros sigue disponible. La mesa usa guardado explícito. Conserva los últimos cinco textos anteriores y comprueba la versión del expediente en cada escritura. Mantén una copia independiente del original.

1. Importa texto de Word o TXT o pega el contenido. Usa líneas que comiencen con `## ` para cada capítulo. Límite de 80 000 caracteres y 150 capítulos.
2. Configura firma, créditos, licencia, biografía, dedicatoria, colección, portada y precio. Guarda la edición. Un precio de cero publica el texto completo y habilita ambas descargas. Para las ventas, revisa la muestra generada o escribe una selección autorizada de hasta 4 500 caracteres y el 22 % del original.
3. Envía a evaluación. El superadministrador asigna especialidades en **Equipo editorial** y responsables en cada expediente. Conservan los permisos de escritor y solo acceden a las obras propias o asignadas. La dirección cubre los puestos vacantes. La conformidad final corresponde a la cuenta autora.
4. El editor puede pedir cambios, rechazar o aprobar. El corrector revisa el original y el diseñador prepara la presentación. Revisa el PDF antes de dar conformidad. El editor publica la versión aprobada. La dirección puede retirarla.
5. Descarga PDF, EPUB 3, portada, contraportada, QR, muestra y ficha comercial. En libros de pago entrega manualmente los archivos al comprador después de verificar el pago. Los archivos se generan bajo demanda. Los originales y las ilustraciones de la mesa se guardan en PostgreSQL. Los libros se maquetan a partir de texto, sin trasladar estilos ni ilustraciones interiores del DOCX. El QR abre la ficha cuando el libro se publica.

En **Publica con nosotros → Convocatorias** la dirección puede abrir convocatorias, concursos y antologías. Cada cuenta envía una propuesta por convocatoria y confirma las bases. Solo la dirección ve los originales enviados. El cierre anuncia títulos y firmas. Un concurso o convocatoria individual genera un expediente privado para la cuenta seleccionada sin darle permisos generales de escritor. En una antología la dirección se encarga de la compilación, validación y gestión de permisos con los autores. La selección no publica automáticamente el libro.

La migración 202612140007_production es aditiva. Se mantienen los comandos de Render. Para comprobar un EPUB descargado con EPUBCheck instalado usa `java -jar epubcheck.jar libro.epub`. El servidor de producción no requiere Java.

## Lote C

En Lectores y difusión (/#difusion), selecciona una obra publicada para crear campañas con enlaces y QR, definir temas, personajes y estado de ánimo o anunciar un lanzamiento. La preventa requiere un libro de pago ya publicado y deja visible la muestra. Al llegar la fecha, el mensaje de WhatsApp pasa a compra. El equipo confirma el pago y coordina la entrega manualmente. El estudio permite exportar piezas PNG y el kit de prensa. El perfil admite país y enlaces públicos opcionales.

El panel permite comparar 7, 30 o 90 días. La actividad comienza a registrarse desde la instalación. Los identificadores seudónimos por navegador y autor aproximan lectores únicos. Tiempo visible y desplazamiento estiman lectura y finalización, incluida solo la muestra en títulos de pago. Compartir registra la acción en la web sin comprobar la entrega. La actividad de más de 90 días se depura al registrar actividad nueva. Los fragmentos destacados requieren coincidencias con texto público y al menos tres lectores.

El catálogo busca dentro de obras gratuitas publicadas mediante PostgreSQL en español. Las sugerencias y los filtros usan los metadatos del catálogo. La migración 202612140008_reach se aplica con npm start. Se mantienen las variables de entorno existentes.

## Lote D · Intercambio con Escribiendo y Lee.pe

En /#herramientas, accede como escritor e importa un EPUB exportado por Escribiendo. Revisa el índice y pulsa Usar este manuscrito. El archivo se procesa en el navegador y se guarda el texto al crear el expediente privado. Se importan el título y los capítulos en orden de lectura. Revisa las notas, imágenes y formato por separado. El autor del archivo se muestra como referencia y no cambia la cuenta. Se admiten hasta 5 MB y 80 000 caracteres. DOCX y TXT importan texto plano.

Las obras gratuitas ofrecen PDF y EPUB. Si no existe una edición maquetada, el EPUB se genera con el texto público y una cubierta de colección. En Android, importa el archivo desde Descargas en Lee.pe. Los libros de pago siguen entregándose por WhatsApp. El intercambio es manual y no sincroniza cuentas ni posiciones. ESCRIBIENDO_URL y LEE_URL siguen siendo opcionales.

## Lote E · Descubrimiento y operación

La portada, /catalogo, /revista, los autores y las obras ofrecen HTML público, URL canónica y datos JSON-LD. /sitemap.xml incluye fechas de actualización de obras. /feed.xml distribuye las últimas 30 publicaciones con su sinopsis y enlace. Usa PUBLIC_URL con la dirección pública definitiva si conectas un dominio propio. El posicionamiento y el rastreo dependen del buscador.

La programación se comprueba al arrancar, al revisar una obra y al vencer el siguiente plazo. Si Render suspende el servicio, las entregas vencidas se procesan cuando vuelva a arrancar. La agenda está pensada para una instancia. El catálogo usa variantes de hasta 520 px para las miniaturas de Cloudinary con versión. La primera transformación de cada recurso puede consumir cuota.

Para validar un despliegue, comprueba /healthz, /catalogo, /revista, /sitemap.xml y /feed.xml. Verifica que la API del panel requiera sesión, que las descargas comerciales permanezcan privadas y que una lectura gratuita abra desde un dispositivo móvil.

## Lote F · Lectura y comunidad

En una lectura selecciona hasta 400 caracteres y pulsa Subrayar y anotar. Las notas son privadas y se guardan por cuenta o localmente para visitantes. El menú Aa ajusta tipografía, tamaño, interlineado y fondo en el dispositivo. Las citas anteriores siguen disponibles.

En /#clubes y /#ediciones, el superadmin crea borradores, ordena hasta 40 publicaciones y publica o retira la selección. El primer título aporta la cubierta. Las ediciones reúnen enlaces y firmas, respetando los precios y permisos de cada obra. Los miembros de un club pueden enviar mensajes con su nombre. Solo los aprobados aparecen públicamente. Los clubes se ordenan por afiliación, afinidad y miembros. No se incluyen clubes ni números ficticios.

La aplicación instalable requiere HTTPS o localhost y un navegador compatible. La opción Guardar sin conexión conserva texto gratuito en IndexedDB del navegador. El servicio de caché solo guarda la interfaz de lectura sin conexión. La copia de texto permanece al cerrar sesión o retirar la publicación, como una descarga. Se actualiza manualmente y se elimina en /offline.html o borrando los datos del sitio. El navegador también puede liberar espacio. Cambia la versión en public/sw.js cuando modifiques la interfaz local.

Se aplica la migración 202612140009_folios mediante npm start sin variables adicionales.

## Lote G · Dirección editorial

En /#panel, el superadmin elige qué accesos rápidos se muestran en este navegador y filtra obras por título, autor y estado. Los contadores de revisión excluyen la mesa privada y las entregas ya programadas.

En /#ventas, filtra por estado, mes de creación del pedido en Lima o texto. Se muestran 25 registros por página. Los importes del resumen corresponden a toda la selección. Solo el superadmin establece acuerdos y registra pagos, cancelaciones, entregas y liquidaciones. Cada autor consulta las ventas de sus obras. Las referencias de operación son privadas para la dirección. Puedes dejar la referencia de pago vacía. Si la usas, debe ser única para el pedido.

El porcentaje por obra, expresado con dos decimales, se fija al crear el pedido. El cálculo se redondea al céntimo más próximo y propone un importe. Registra el importe efectivamente pagado. Los pedidos anteriores conservan sus datos y no reciben porcentajes ni fechas inventadas. Las constancias PDF son registros internos. El pago y la entrega por WhatsApp continúan siendo manuales.

En /#portada, elige obra, paleta, aviso, título y cantidad de novedades, cinta y revista. La vista previa no cambia el sitio. Publicar crea una versión. Puedes abrir una de las diez últimas versiones o el diseño original y volver a publicarlo. Los cambios simultáneos se rechazan cuando la versión ya cambió.

La migración 202612140010_management se aplica con npm start y no requiere nuevas variables. Consulta AUDITORIA-G.md para el alcance de la revisión y las pruebas.

## Auditoría · Punto 1

Los libros de pago usan Work.sampleText para su muestra pública, con un máximo de 1.500 palabras. Work.content y articleHtml no se entregan como original comercial por la lectura pública. La migración 202612140011_paid_samples deja vacías las muestras de los libros existentes. Deben confirmarse desde la revisión editorial o publicarse de nuevo desde la mesa. Se conserva el material anterior. Las publicaciones gratuitas mantienen la lectura íntegra y la descarga. El lector señala las muestras pendientes de confirmación.

## Auditoría · Puntos 2 y 3

El respaldo es manual y cifrado. El flujo de GitHub solo admite ejecución manual en repositorios privados. En este repositorio público usa los comandos locales del lote S.

Las rutas /privacidad, /terminos y /cookies contienen borradores marcados para revisar con abogado. Deben completarse la identidad legal, el contacto, los plazos, las condiciones comerciales y el Libro de Reclamaciones. El aviso de visitor es informativo. Entendido cierra el aviso y no expresa consentimiento para otros usos.

Fuentes para la revisión del borrador

- https://www.gob.pe/institucion/anpd/normas-legales/6554453-n-016-2024-jus
- https://consumidor.gob.pe/libro-de-reclamaciones/

## Auditoría · Punto 10

VISITOR_SECRET firma las cookies visitor y debe mantenerse privado y estable entre despliegues. Genera al menos 32 bytes aleatorios y configúralo en Render antes de desplegar. El blueprint puede generar su valor. Las cookies anteriores se renuevan mediante /api/session. Cada IP y obra admite cinco navegadores distintos por día de Lima. Los navegadores admitidos pueden cambiar su voto. VoteOrigin conserva una firma diaria de IP, nunca la IP en claro. Las conexiones compartidas comparten el límite. Una cookie firmada no impide que alguien solicite otras cookies legítimas, por lo que se aplica también el límite diario.

## Auditoría · Punto 11

Los clics de compra de un mismo navegador y obra reutilizan el pedido durante la misma hora. Un bloqueo transaccional evita crear duplicados simultáneos. El pedido conserva precio, autor, campaña y regalía originales. Las métricas cuentan el pedido almacenado, no cada clic. Los pedidos previos a la migración 202612140013_order_requests no se agrupan retrospectivamente porque no incluyen un identificador de visitante.

## Auditoría · Punto 12

TOTP es obligatorio para SUPERADMIN y ADMIN y opcional para lectores. Tras cinco fallos de contraseña, la cuenta espera 30 segundos. Cada nuevo fallo posterior a la espera la duplica hasta 15 minutos. El acceso correcto reinicia el contador. Al siguiente acceso, las cuentas de dirección deben configurar o verificar su autenticador antes de usar las rutas de gestión. Usa seis dígitos y períodos de 30 segundos. Cada código aceptado se consume para impedir su reutilización.

TOTP_ENCRYPTION_KEY debe ser una clave hexadecimal aleatoria de 64 caracteres, guardada de forma estable en Render. Los secretos del autenticador se cifran con AES-256-GCM y los ocho códigos de respaldo se guardan como hashes. Esos códigos solo se muestran al configurar el autenticador. Para recuperar el segundo factor, inicia sesión con contraseña o Google y usa un código de respaldo. Se cerrarán las otras sesiones y se invalidarán los códigos anteriores. Debes configurar un nuevo autenticador antes de entrar al panel de dirección. El código de recuperación de contraseña no desactiva TOTP.

## Auditoría · Punto 13

Los lectores existentes conservan su acceso. Los registros nuevos se guardan en PendingReader y se activan después de verificar un código de correo de un solo uso, válido durante 15 minutos. La respuesta de registro no confirma si existe una cuenta. Una dirección pendiente no reserva una cuenta activa ni bloquea Google. El acceso con Google usa su validación de correo y elimina el registro pendiente. Las cuentas de lectores nuevas creadas por correo requieren BREVO_API_KEY y MAIL_FROM configurados y el remitente verificado. Las pruebas simulan el envío, sin correos reales.

## Auditoría · Puntos 15 y 16

Las sesiones tienen índices por userId y expires. El proceso elimina las caducadas al arrancar y cada hora, sin hacerlo en cada login. Las fechas updated inválidas devuelven 400. SIGTERM y SIGINT detienen el servidor y sus temporizadores y después desconectan Prisma, dejando hasta diez segundos para terminar conexiones.

SENTRY_DSN es opcional por entorno. El reporte usa el protocolo HTTPS de sobres de Sentry mediante fetch nativo, sin añadir dependencias. Se registran mensaje y traza con secretos de entorno redactados. No se adjuntan solicitudes, cookies ni cuerpos. SENTRY_ENVIRONMENT distingue el entorno. Si el envío falla, se conserva el registro local y la respuesta al cliente sigue siendo genérica.

## Auditoría · Punto 17

La interfaz usa acciones declaradas en public/actions.js y delegación por data-action. Los datos variables se serializan como JSON y se escapan antes de entrar en los atributos. No se evalúa código de atributos. public/events.js administra los listeners directos de controles dinámicos mediante addEventListener y retira los anteriores cuando se sustituyen. La CSP declara script-src-attr 'none'. Las portadas, fotos y direcciones de galería se escapan como atributos.

## Auditoría · Punto 18

Los PDF, EPUB, portadas y QR generados se reutilizan en memoria durante cinco minutos con claves que incluyen la obra, sus fechas de actualización, revisión y formato. La caché tiene un máximo de 8 MiB y 16 entradas. Comparte la generación simultánea de un mismo archivo y admite hasta ocho generaciones distintas en curso. Los permisos se comprueban antes de consultar la caché. Los archivos mayores que el presupuesto se entregan sin conservarse.

## Auditoría · Punto 19

npm run build agrupa el cliente con esbuild y genera public/assets/manifest.json. El HTML del servidor usa los nombres con hash del cliente, el arranque y el CSS. Los módulos del editor, las imágenes, las fuentes y las utilidades tienen archivos versionados. Los recursos con hash reciben Cache-Control public, max-age=31536000, immutable. Las rutas estables se revalidan o redirigen al recurso versionado. Nunca se aplica caché inmutable a una dirección cuyo contenido puede cambiar.

Se añade compression porque la auditoría pide compresión HTTP mediante middleware y Express no la incluye. El service worker se sirve con revalidación y cambia su versión cuando cambian sus archivos locales. checks/deployment.mjs compara la compilación publicada y sus archivos con la compilación probada antes de confirmar el despliegue.

## Auditoría · Punto 20

/api/catalog solo devuelve información pública y permite s-maxage=60. No consulta sesiones ni emite cookies. /api/session devuelve la cuenta actual y emite visitor con Cache-Control private, no-store. El cliente consulta ambos recursos por separado. Una caché compartida puede tardar hasta un minuto en reflejar una nueva publicación o puntuación.

## Auditoría · Punto 22

POST /api/release-due ejecuta releaseDue con Authorization Bearer y PUBLICATION_TOKEN de al menos 32 caracteres aleatorios. Requiere también X-Editorial: 1. El cuerpo puede ser un JSON vacío. La ruta permanece desactivada sin configurar el token.

El workflow release-due.yml se ejecuta cada 15 minutos y manualmente desde GitHub Actions. Configura el mismo token como secreto PUBLICATION_TOKEN en GitHub y Render. La variable de GitHub EDITORIAL_PUBLIC_URL permite cambiar el dominio. Los registros no incluyen el token. También puedes configurar cron-job.org con esa URL, método POST y las mismas cabeceras. El cron puede despertar un servicio suspendido y puede sufrir demoras del proveedor. Las publicaciones vencidas se procesan en lotes y su confirmación evita duplicados simultáneos.

## Cierre de la auditoría

[AUDITORIA-ESTADO.md](AUDITORIA-ESTADO.md) detalla los 29 puntos, los archivos de cada cambio, las seis migraciones y la configuración de Render. Los respaldos diarios se omiten por decisión del propietario.

Los diálogos devuelven el foco a quien los abrió. Si cambia la ruta o desaparece ese control, el foco vuelve al título principal. La navegación anuncia sus cambios y respeta el foco durante actualizaciones de la misma vista.

## Despliegue de los lotes A–E

El arranque habitual con `npm start` aplica la migración `202612140018_private_signatures`. Antes de desplegar conviene guardar el respaldo manual cifrado descrito en la guía de lanzamiento. La migración asigna un identificador aleatorio por cuenta y seudónimo y actualiza obras, versiones, vistas previas, seguidores y métricas. Los enlaces antiguos de perfiles seudónimos caducan. Comparte el nuevo enlace desde la firma de cada publicación. Los enlaces de las obras siguen vigentes. No reviertas solo el código a la versión que genera firmas deterministas.

En **Preparar lanzamiento** verifica el estado de los servicios. La prueba de Cloudinary usa una imagen PNG sintética de 8 × 8 y solicita su eliminación. Si hay un error de red durante la limpieza, revisa los recursos con prefijo `editorial/diagnostico-`. La prueba de correo se dirige al superadministrador. Para validar recuperación usa una cuenta de prueba con contraseña y revisa la entrega en el buzón. Verifica Google con un lector de prueba, sin vincular la cuenta de administración. Para el cron, compara el token de Render con el secreto de GitHub sin mostrarlo en registros y confirma que el paso de publicación no aparezca omitido. El contador de publicaciones vencidas ayuda a detectar retrasos.

La operación no requiere nuevas variables, paquetes ni respaldos automáticos. Consulta [el informe de revisión](PLAN-EDITORIAL-BLOG.md).

## Descubrimiento y lectura · lotes C y D

El inicio habitual con `npm start` ejecuta `prisma migrate deploy`. La migración `202612150019_discovery` añade las funciones de PostgreSQL `npt_fold` y `npt_close` y un índice parcial para obras publicadas. No requiere extensiones, paquetes adicionales ni nuevas variables de entorno.

El catálogo consulta `POST /api/discover` con filtros y orden, en páginas de 12 resultados. La búsqueda admite tildes y una edición o transposición adyacente en palabras de cuatro o más caracteres. Solo se busca en el cuerpo de las obras gratuitas publicadas. Para comprobar la integración con los datos de demostración, busca «Herbaroi» y verifica que aparezca «Herbario» como coincidencia aproximada.

La opción «Autores por descubrir» envía, solo al seleccionarla, hasta 2.000 identificadores de autores seguidos y 2.000 de obras conocidas para excluirlos de los resultados. Las recomendaciones y el buscador de notas se calculan en el navegador con los datos disponibles. La búsqueda privada de la biblioteca no envía la consulta al servidor.

En el lector, «Concentración» oculta la conversación y los elementos sociales. El índice aparece cuando hay subtítulos en el texto disponible. La tecla Escape cierra primero el índice abierto y después permite salir del modo de concentración.

## Accesibilidad y regresión visual

En Chrome, las pruebas de `checks/management.mjs`, `checks/launch.mjs` y `checks/blog.mjs` usan `checks/quality.mjs` para revisar las páginas públicas, la biblioteca, el panel y el editor a 390 y 1280 px. Comprueban desbordes y ejecutan axe con reglas WCAG A y AA hasta 2.2 y buenas prácticas. Los resultados incompletos se registran para revisión manual, especialmente el contraste sobre imágenes y degradados. Conviene recorrer también los flujos con lector de pantalla.

Las 16 referencias de `checks/visual-reference.json` guardan dimensiones y el color medio de 96 zonas por componente. El control admite una diferencia media RGB de hasta 14, variaciones de ancho de hasta el mayor entre 8 px y 9 %, y de alto de hasta el mayor entre 10 px y 16 %. Puede pasar por alto cambios de detalle.

Para renovar las referencias tras revisar un cambio de diseño, reproduce desde la raíz la etapa de Chrome de `.github/workflows/editorial.yml` con base aislada y datos de demostración. Usa `UPDATE_VISUALS=yes` solo en esa ejecución local, revisa el diff y repite sin la variable. En CI las referencias son de solo lectura.

## Importar artículos de Medium

Desde **Mi blog → Importar publicaciones** (`/#importar-medium`), los escritores y el superadmin pueden abrir su exportación ZIP. El navegador examina los HTML de `posts/`. El archivo completo permanece en el dispositivo. La comprobación inicial envía huellas del ZIP y los artículos para recuperar el progreso y detectar duplicados de esa cuenta.

1. Revisa los artículos y desmarca los que no quieras importar. Abre cada vista previa para cambiar formato, tema, etiquetas, fecha y portada. El seudónimo está disponible para panfletos. Las fotos remotas se representan mediante marcadores hasta que se importan.
2. Pulsa **Importar como borradores**. Mantén abierta la pestaña. La cola procesa una imagen o un artículo por vez. Cada artículo terminado se guarda como borrador gratuito, sin publicar ni notificar a seguidores.
3. Para pausar, espera a que termine la operación en curso. Si cierras la página, vuelve a elegir el mismo ZIP. Se recuperan la última selección enviada y las obras guardadas. Revisa los avisos y vuelve a intentar los pendientes. Si otra pestaña inicia el mismo lote, revisa de nuevo las opciones antes de continuar.
4. Si no se puede descargar una imagen, puedes dejar el artículo pendiente o aceptar un marcador con su descripción y crédito para reemplazarlo en el editor. Las últimas 12 importaciones de la cuenta aparecen debajo del importador. Revisa firmas, imágenes, enlaces y fechas antes de publicar.

### Alcance y límites

- ZIP de hasta 50 MB, 5000 entradas y 60 MB de archivos admitidos extraídos. Hasta 250 artículos, 1 MB por HTML, 50 imágenes por artículo. El editor admite hasta 80 000 caracteres de texto y 200 000 de HTML. Los artículos que excedan los límites requieren edición previa.
- El identificador de Medium, o en su defecto la URL o el contenido, sirve para reconocer un artículo por cuenta. Volver a importarlo conserva la versión ya guardada. Eliminar la obra permite volver a importarla.
- Se conservan los formatos compatibles con el editor, la URL y la fecha de origen cuando se identifican. No se copian seguidores, respuestas ni aplausos. Algunos bloques incrustados pasan a enlaces o requieren revisión. Los HTML no se ejecutan como páginas.
- Imágenes JPEG, PNG y WebP del archivo o descargadas por HTTPS desde `miro.medium.com` y `cdn-images-N.medium.com`, sin redirecciones. Hasta 5 MB y 16 megapíxeles por foto. Sharp las convierte a WebP de hasta 1200 × 1800. El servidor aplica un límite de 300 peticiones de imágenes por IP cada diez minutos. Si lo alcanzas, espera y continúa con el mismo ZIP.
- Las fotos en Cloudinary tienen URL pública incluso antes de publicar. El tamaño estimado es orientativo. Los archivos se reutilizan por huella SHA-256 y cuenta. Una pausa o eliminación de la obra no borra las imágenes ya subidas, que podrían estar compartidas entre varios borradores.
- En Render se mantienen los comandos actuales y la variable existente `CLOUDINARY_URL`. La migración `202612150020_medium` crea `ImportJob`, `ImportItem` e `ImportAsset`. No hace falta un proceso adicional.

## Portabilidad del archivo editorial

**Panel → Exportar publicaciones** (`/#exportar`) prepara un ZIP en el navegador. Incluye los libros y artículos publicados de la cuenta activa y, si se marca la casilla, sus borradores. El filtro usa la fecha de creación y días completos en horario de Perú. Los textos en revisión y las obras ocultas quedan fuera. El superadmin solo puede exportar su propia autoría con esta función.

Descomprime el archivo y abre `index.html`. Cada carpeta de publicación contiene una página HTML, una versión Markdown y un JSON con los textos y metadatos. Las imágenes disponibles, incluidas portadas y galerías, se guardan una vez por URL. Revisa las descargas pendientes en `indice.json`. Si un recurso de Cloudinary dejó de estar disponible o bloqueó la descarga, el documento conserva un marcador y el JSON conserva su referencia. El límite es de 10 MB por imagen y 150 MB antes de comprimir. Para colecciones más grandes, divide por fechas. Guarda el ZIP de forma privada porque contiene originales de pago y puede incluir seudónimos, enlaces de origen y borradores. El ZIP editorial sirve como archivo personal y no se reconoce como exportación de Medium.

### Otros formatos de entrada

En **Mi blog → Importar publicaciones** se elige un archivo por lote. Todos los formatos usan la misma selección, vista previa, reanudación y creación de borradores que Medium.

| Formato                | Contenido que se procesa                                                                                                                                                             |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| WordPress XML o WXR    | Entradas de tipo post, extractos, categorías, etiquetas, fecha, enlaces e imagen destacada enlazada como adjunto. Se omiten páginas, comentarios, papelera y borradores automáticos. |
| Substack ZIP           | Fichas de posts.csv asociadas a posts/*.html por identificador. No se importan listas de suscriptores.                                                                               |
| Word DOCX              | Texto, formato compatible e imágenes incrustadas. Hasta 30 MB extraídos. Se omiten objetos externos.                                                                                 |
| Markdown MD o MARKDOWN | Un artículo de hasta 1 MB. Se toma como título el primer encabezado principal o el nombre del archivo.                                                                               |

Para WordPress y Substack se permiten también descargas HTTPS sin redirección desde `*.files.wordpress.com`, `i0.wp.com` a `i3.wp.com`, `substackcdn.com` y `substack-post-media.s3.amazonaws.com`. Para otros alojamientos o rutas locales abre **Vista previa y opciones → Adjuntar o reemplazar imágenes**. Los reemplazos manuales se deben elegir de nuevo tras cerrar la pestaña. Revisa las entradas privadas, firmas, enlaces, bloques y fotografías antes de publicar.

Se reutilizan las tablas del importador de Medium. No hay migraciones ni variables adicionales. Los módulos de conversión se cargan solo al abrir la herramienta correspondiente. Turndown convierte el HTML en Markdown, Marked interpreta los bloques Markdown y Papa Parse maneja campos CSV entrecomillados y multilínea. Word utiliza Mammoth y los ZIP usan fflate.

## Ventas y entregas privadas · Lote R

En **Ventas y regalías**, filtra por estado, mes de creación del pedido o texto. El superadmin también puede seleccionar un escritor. El CSV incluye todas las páginas de la consulta aplicada, con importes en soles y fechas de Lima. No incluye referencias bancarias ni claves de descarga. La cifra por liquidar suma los pedidos entregados sin liquidar según el acuerdo vigente al comprar. Los pedidos sin porcentaje pactado se cuentan aparte.

Tras registrar el cobro de una edición comercial publicada y disponible, el superadmin puede crear un enlace privado para PDF y EPUB. Cópialo en ese momento y envíalo al comprador por WhatsApp. Quien tenga el enlace puede descargar ambos formatos durante 48 horas. Regenerarlo invalida el anterior. Revocarlo impide nuevas descargas, pero no retira archivos ya descargados. Las obras sin edición completa conservan la entrega manual. Una preventa necesita alcanzar su fecha de lanzamiento.

El historial muestra las fechas del pedido y del enlace más reciente, y el último envío de cada formato desde el servidor. No acredita recepción ni lectura. Confirma la entrega y registra el pago de regalías por separado. La migración `202612150023_delivery` añade la tabla Delivery y se aplica mediante `npm start`. Solo se almacena el resumen criptográfico de la clave. El dominio de `PUBLIC_URL` debe corresponder al servicio HTTPS publicado.

## Recursos y respaldo manual · Lote S

En **Preparar lanzamiento → Consultar consumo**, el superadmin puede consultar el tamaño de la base PostgreSQL actual, la memoria residente y el tiempo de actividad del proceso, las cachés, los errores HTTP recientes y el consumo que informa Cloudinary. Los datos de Cloudinary se reutilizan durante cinco minutos y solo se solicitan al pulsar el botón. Si faltan permisos o el proveedor no responde, los demás indicadores siguen disponibles. Los paneles de los proveedores siguen siendo necesarios para consultar horas de cómputo, facturación y cuotas globales.

Para guardar la base en tu equipo instala las utilidades de PostgreSQL compatibles con tu servidor y configura `DIRECT_URL` y `BACKUP_KEY` en la terminal. Usa una clave aleatoria de 64 caracteres hexadecimales y consérvala separada del archivo. Guarda cada copia con un nombre nuevo.

```sh
node scripts/backup.mjs save editorial.nptbackup
node scripts/backup.mjs verify editorial.nptbackup
```

El guardado verifica el archivo automáticamente. Para repetir la comprobación en otro equipo solo necesitas Node, el script, la copia y su clave. El modo `verify` comprueba el formato NPT1, la autenticación AES-256-GCM de todo el archivo y la firma PGDMP en memoria. Funciona sin red y sin extraer el volcado a disco. La copia incluye la base de datos y las referencias a imágenes, pero los archivos de Cloudinary requieren una copia aparte.

Para comprobar la restauración completa usa exclusivamente una base de prueba vacía y configura `DIRECT_URL` con la conexión directa a esa base. Comprueba el destino antes de ejecutar en Bash lo siguiente.

```sh
RESTORE_CONFIRM=EMPTY_DATABASE node scripts/backup.mjs restore editorial.nptbackup
```

Verifica los recuentos de obras y pedidos en la base de prueba. Conserva también las claves de cifrado de la aplicación en un lugar seguro. No publiques archivos de respaldo ni claves en GitHub.
