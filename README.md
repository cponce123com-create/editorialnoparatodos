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

| Campo | Valor |
| --- | --- |
| Name | editorialnoparatodos |
| Branch | main |
| Runtime | Node |
| Root Directory | Vacío |
| Instance | Free |
| Build Command | npm ci --omit=dev && npm run build |
| Start Command | npm start |
| Health Check Path | /healthz |

El arranque aplica las migraciones pendientes antes de abrir el puerto. Render proporciona PORT. No necesitas disco persistente. Evita ejecutar migraciones de desarrollo en producción.

| Variable | Valor |
| --- | --- |
| DATABASE_URL | Neon con pooling activado, host con -pooler, por ejemplo postgresql://USER:PASSWORD@ep-example-pooler.region.aws.neon.tech/neondb?sslmode=require&connection_limit=3 |
| DIRECT_URL | Neon con pooling desactivado para migraciones, por ejemplo postgresql://USER:PASSWORD@ep-example.region.aws.neon.tech/neondb?sslmode=require |
| CLOUDINARY_URL | cloudinary://API_KEY:API_SECRET@CLOUD_NAME |
| WHATSAPP_NUMBER | Número internacional sin + ni espacios, por ejemplo 51 seguido de nueve dígitos para Perú |
| SUPERADMIN_EMAIL | Tu correo privado de acceso |
| SUPERADMIN_PASSWORD | Contraseña única de 14 a 200 caracteres. Usa un gestor para generarla |
| NODE_ENV | production |
| SEED_DEMO | false en producción |
| PUBLIC_URL | Opcional. Solo si cambias a dominio propio, usa la URL HTTPS exacta sin barra final y accede desde ese dominio |

No incluyas comillas ni el nombre de la variable dentro del valor. En Blueprint los dos valores fijos están preconfigurados. Si sustituyes un dominio actualiza PUBLIC_URL para que coincida con el origen desde el que usas la web.

## Contenido y operación

- SEED_DEMO=true inserta seis libros y cuatro textos de muestra con autores ficticios. Usa una base de pruebas separada. Desactivarlo evita nuevas inserciones y conserva las publicaciones que ya existen.
- Perfil permite actualizar nombre público, biografía y foto. Cloudinary recibe fotos y portadas públicas, hasta 5 MB. Evita subir originales comerciales.
- Un escritor puede guardar borradores propios y enviarlos a revisión. El superadmin revisa y puede publicar, destacar, calificar, ocultar o devolver a borrador. Devolver una publicación la retira del catálogo hasta que vuelva a aprobarse.
- Precio 0 habilita lectura completa y PDF generado desde texto. En un libro de pago coloca SOLO el prólogo y fragmentos autorizados. Separa las páginas de muestra con una línea de tres guiones. Todo el contenido introducido queda accesible cuando se publica. No existe extracción automática de páginas ni almacenamiento de archivos de pago.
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
