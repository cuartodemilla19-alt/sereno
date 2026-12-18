# Conectar Sereno a la nube (cuentas y proyectos compartidos)

Con la nube activada:

- Cada persona **inicia sesión con su correo**: recibe un código de 6 cifras y no necesita contraseña.
- Tus tareas se **sincronizan** entre el iPhone y la web.
- Desde cualquier proyecto puedes pulsar **Compartir** y enviar un enlace. Quien lo abra se une con **su propia cuenta**, ve los objetivos, requisitos y tareas, y **marca su propio avance**. Solo el dueño puede cambiar el proyecto, y ve el avance de cada participante.

Se usa **Supabase**, que tiene plan gratuito. Se configura una sola vez y se tarda unos 10 minutos.

## 1. Crear el proyecto

1. Entra en <https://supabase.com> y crea una cuenta (puedes usar tu cuenta de GitHub).
2. Pulsa **New project**:
   - Nombre: `sereno`.
   - Contraseña de la base de datos: invéntala y guárdala, aunque Sereno no la necesita.
   - Región: la más cercana a ti.
   - Plan: **Free**.
3. Espera uno o dos minutos a que termine de crearse.

## 2. Crear las tablas y los permisos

1. En el menú de la izquierda abre **SQL Editor** y pulsa **New query**.
2. Copia todo el contenido de [`supabase/schema.sql`](../supabase/schema.sql), pégalo y pulsa **Run**.
3. Debe aparecer «Success. No rows returned».

Este archivo crea las tablas y también los permisos: cada persona solo puede leer y cambiar lo suyo, y solo el dueño puede editar un proyecto compartido.

## 3. Que el correo lleve el código

Por defecto Supabase envía un enlace, pero Sereno necesita el **código**.

1. Ve a **Authentication → Emails** (en algunas versiones se llama **Email Templates**).
2. En las plantillas **Magic Link** y **Confirm signup**, cambia el asunto y el cuerpo por algo así:
   - Asunto: `Tu código de Sereno`
   - Cuerpo:
     ```html
     <h2>Tu código de Sereno</h2>
     <p>Escribe este código en la app para entrar:</p>
     <p style="font-size:28px;letter-spacing:6px"><b>{{ .Token }}</b></p>
     <p>Si no lo has pedido tú, ignora este correo.</p>
     ```
3. Guarda los cambios.

> **Importante:** el servidor de correo gratuito de Supabase solo envía unos pocos correos por hora y está pensado para pruebas. Si van a usar Sereno varias personas, configura tu propio servidor de correo en **Authentication → Emails → SMTP Settings**. Por ejemplo, [Resend](https://resend.com) tiene un plan gratuito.

## 4. Copiar la dirección y la clave pública

1. Ve a **Project Settings → API**. En las versiones nuevas es **Project Settings → Data API** para la dirección y **API Keys** para la clave.
2. Copia estos dos datos:
   - **Project URL**, del tipo `https://abcdefgh.supabase.co`.
   - La clave pública: **anon public** o **publishable** (`sb_publishable_…`).

   **Nunca** uses la clave `service_role` ni la `secret`: esas dan acceso total.
3. Pon los dos datos en [`web/config.js`](../web/config.js):
   ```js
   window.SERENO_CLOUD = {
     url: 'https://abcdefgh.supabase.co',
     key: 'tu-clave-publica',
     site: 'https://cuartodemilla19-alt.github.io/sereno/',
   };
   ```
4. Sube el cambio a GitHub. La web se actualiza sola y GitHub Actions genera un IPA nuevo.

La clave pública puede ir en el código sin problema, porque quien decide qué puede hacer cada usuario son los permisos del paso 2.

## Cómo se usa

- **Iniciar sesión:** Ajustes → Cuenta y nube → Iniciar sesión. Escribe tu nombre y tu correo, y después el código que recibas.
- **Compartir:** abre un proyecto y pulsa el icono de compartir, arriba a la derecha (o ··· → Compartir con un enlace). Copia el enlace o envíalo. En esa misma ventana ves a los participantes con su barra de avance, puedes quitar a alguien o dejar de compartir.
- **Unirse:** abre el enlace, inicia sesión y el proyecto aparece en **Compartidos conmigo**. Marca tus tareas y los pasos de cada una; tu avance es solo tuyo. Con ··· puedes actualizar, reiniciar tu avance o salir del proyecto.
- **Varios dispositivos:** inicia sesión con el mismo correo en el iPhone y en la web. La primera vez Sereno pregunta si quieres usar los datos de tu cuenta o los del dispositivo.
