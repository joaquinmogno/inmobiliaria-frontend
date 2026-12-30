# Frontend de PropControl

Aplicación React + TypeScript + Vite servida por Nginx. En producción consume la API desde el mismo origen bajo `/api`.

## Desarrollo

```sh
npm ci
npm run dev
```

La única variable de compilación requerida es `VITE_API_URL`; en producción debe ser `/api`. La autenticación utiliza email, contraseña y cookies seguras administradas por el backend.

## Validación

```sh
npm run lint
npm run build
npm run e2e
```

Las rutas y acciones de negocio usan permisos entregados por el rol del usuario. Esto mejora la experiencia de navegación, pero la autorización definitiva siempre se realiza en el backend.

## Verificación de cambios

Con Node 24, instalá las dependencias mediante `npm ci`. Para comprobar los flujos de escritorio y teléfono junto con la compilación y el análisis estático, usá los siguientes comandos.

```sh
npx playwright install --with-deps chromium webkit
PLAYWRIGHT_WEBKIT=1 VITE_API_URL=/api npm run test:ci
```

Playwright sirve la aplicación compilada en `127.0.0.1:4175`. La página de prueba de los diálogos se compila aparte y queda fuera del paquete que sirve Nginx. La suite usa respuestas simuladas. El perfil Pixel 5 utiliza Chromium y el perfil iPhone 13 utiliza WebKit. Para comprobar solo los recorridos táctiles, ejecutá `PLAYWRIGHT_WEBKIT=1 npm run e2e -- --project=mobile-chromium --project=mobile-webkit`.

La [integración continua](.github/workflows/checks.yml) ejecuta la suite al actualizar una solicitud de cambios o la rama principal. Además, el constructor Docker corre `npm run test:release` antes de entregar los archivos a Nginx. Un fallo de compilación, análisis o pruebas críticas impide terminar la imagen. Chromium solo se instala durante la construcción.

### Recorridos con la API

Usá una instalación local descartable con PostgreSQL, API y Nginx. Compilá con `VITE_API_URL=/api`, serví la aplicación en `http://127.0.0.1:4180` y enviá las peticiones de `/api/` al backend local. Configurá `FRONTEND_URL` en el backend con ese origen. Definí `INTEGRATION_ADMIN_EMAIL` e `INTEGRATION_ADMIN_PASSWORD` con las credenciales de prueba.

```sh
npm run e2e:recovery
```

Estos escenarios escriben en la base local. Cubren interrupciones en Caja, transferencias, movimientos internos, borradores, documentos, cobros y liquidaciones. Para repetir el ciclo completo, usá otra instalación de prueba limpia.

### Aceptación en teléfonos físicos

En una instalación de prueba servida por HTTPS, repetí la lista en Safari de iPhone y Chrome de Android. Registrá versión del sistema, navegador, orientación, rol y resultado. Usá documentos ficticios y mantené la misma pestaña al recargar. Los identificadores pendientes se guardan en la sesión de esa pestaña. Las fotos y los archivos locales se vuelven a seleccionar cuando el servidor todavía no los recibió.

| Perfil y recorrido | Resultado esperado |
|---|---|
| Operador de contratos | Crear y renovar con el teclado abierto. Pasar por los cuatro pasos y comprobar foco, desplazamiento, corrección de errores, fechas e importes. |
| Operador de contratos | Sacar una foto, adjuntar un PDF, interrumpir la conexión durante el guardado y recargar. Recuperar un único borrador y subir solo los adjuntos pendientes. |
| Operador de contratos | Registrar entrega de llaves y revisar una rescisión con depósito retenido. Al omitir el motivo debe abrirse el grupo de importes y enfocarse el campo correspondiente. |
| Operador de Caja | Probar ARS y USD, pegar importes con miles y centavos, interrumpir la respuesta y verificar el resultado. Cancelar un envío pendiente sin el archivo y comprobar el listado. |
| Responsable de cierres | Cambiar de mes cuando la red está lenta. Sin respuesta de cierres no deben aparecer cuentas operables. Probar reintento, cierre y reapertura con motivo. |
| Operador financiero | Registrar cobro, pago al propietario y ajuste. Abrir, descargar y compartir el comprobante con el menú nativo. Volver al listado sin perder filtros. |
| Solo lectura | Consultar listados, saldos y documentos autorizados. Confirmar que no se puede crear, cerrar, reabrir o anular. |

La emulación comprueba tamaños e interacción táctil. La cámara, el teclado nativo, la selección de archivos y el menú de compartir requieren la verificación en los equipos físicos.
