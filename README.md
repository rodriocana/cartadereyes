# Carta de Reyes

Aplicación estática HTML/CSS/JavaScript para dos personas. Se publica en Vercel y usa Supabase para autenticación y base de datos.

## 1. Crear el proyecto Supabase

1. Crea un proyecto en https://supabase.com/.
2. En **SQL Editor**, crea una consulta nueva, pega el contenido de `supabase/schema.sql` y ejecútala.
3. En **Project Settings > API**, copia:
   - Project URL
   - `anon` / `publishable` public key (según la interfaz de tu proyecto).
4. Abre `js/config.js` y sustituye los dos valores de ejemplo:

```js
export const SUPABASE_URL = "https://TU-PROYECTO.supabase.co";
export const SUPABASE_ANON_KEY = "TU_CLAVE_PUBLICA_ANON";
```

La clave pública/anon se puede incluir en el navegador porque las tablas están protegidas con RLS. **Nunca pongas aquí la `service_role` key ni ninguna clave secreta.**

## 2. Ajustes de autenticación

En Supabase entra en **Authentication > URL Configuration**:
- Site URL: la URL de producción de Vercel, por ejemplo `https://tu-carta.vercel.app`.
- Redirect URLs: añade también `http://localhost:3000/**` para pruebas locales y la URL de producción.

En **Authentication > Providers > Email**, puedes mantener la confirmación de correo activada. Si está activada, cada usuario debe confirmar su email antes de iniciar sesión.

## 3. Probar en local

Necesitas un servidor estático local (no abras `index.html` directamente como archivo). Con Node instalado:

```bash
npx serve .
```

Abre la dirección que indique el comando. Alternativamente puedes usar la extensión Live Server de VS Code.

## 4. Publicar en Vercel

1. Sube esta carpeta a un repositorio privado de GitHub.
2. Entra en https://vercel.com/ y selecciona **Add New > Project**.
3. Importa el repositorio.
4. Framework Preset: **Other**.
5. Build Command: déjalo vacío.
6. Output Directory: `.` (raíz del proyecto).
7. Pulsa Deploy.

No necesitas variables de entorno de Vercel para esta versión: la URL y la clave pública se configuran en `js/config.js`. Si prefieres gestionarlas como variables de entorno, habría que añadir un paso de build porque esta versión es HTML estático puro.

## 5. Crear las dos cuentas y vincularlas

1. Cada persona abre la URL publicada y pulsa **Crear cuenta** con su propio correo y contraseña.
2. La primera persona inicia sesión y pulsa **Crear carta compartida**.
3. Comparte el código que aparece con la segunda persona.
4. La segunda inicia sesión y escribe ese código en **Ya tengo un código**.
5. ¡Listo! Los dos veréis los deseos de ambos desde cualquier dispositivo.

## Privacidad de las compras

Las marcas de compra se guardan en `wish_purchases`, separadas de la tabla de deseos. Las políticas RLS solo permiten que cada usuario lea sus propias marcas. Por eso quien añadió un deseo no ve si su pareja lo ha marcado como comprado.

## Estructura

```text
carta-de-reyes/
├── index.html
├── css/styles.css
├── js/app.js
├── js/config.js
├── supabase/schema.sql
└── README.md
```

## Notas y límites de esta primera versión

- El nombre, enlace, precio y categoría se guardan; la aplicación no extrae automáticamente la imagen ni el precio desde las tiendas.
- El propietario puede eliminar sus deseos. La edición y la carga de imágenes se pueden añadir en una siguiente versión.
- El código de invitación es para compartirlo solo con la otra persona. No publiques el código.
- Las políticas RLS son la barrera de seguridad principal. No publiques ni compartas nunca una clave `service_role`.
- Para un uso real, conviene activar confirmación de correo y usar contraseñas únicas.
