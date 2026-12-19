# Sereno en la nube: cuentas y proyectos compartidos

Sereno usa **Supabase** (plan gratuito) para tres cosas:

- **Cuentas:** cada persona crea su cuenta con correo y contraseña.
- **Sincronización:** las mismas tareas en el iPhone y en la web.
- **Proyectos compartidos con un enlace:** quien abre el enlace se une con **su propia cuenta**, ve los objetivos, requisitos y tareas, y marca **su propio avance**. Solo el dueño puede cambiar el proyecto, y ve el avance de cada participante.

## Cómo está configurado

| Qué | Valor |
| --- | --- |
| Proyecto de Supabase | `sereno` (organización «Sereno», plan Free, región Europa) |
| Dirección | `https://yfocpztfongpvqddbzrg.supabase.co` |
| Clave en la app | la clave **publishable** (pública), en [`web/config.js`](../web/config.js) |
| Tablas y permisos | [`supabase/schema.sql`](../supabase/schema.sql), ya ejecutado |
| Acceso | correo y contraseña, sin confirmación por correo |

- **La clave pública** puede estar en el código. Lo que decide qué puede hacer cada usuario es la seguridad por filas de la base de datos:
  - Cada persona solo ve sus propios datos.
  - Un participante solo puede marcar su avance, no editar el proyecto ni el avance de otros.
  - Quien no está en un proyecto no ve nada de él.
- **La clave secreta** (`sb_secret_…`) nunca debe ir en la app ni compartirse.
- **Por qué no se confirma el correo:** el plan gratuito no deja personalizar los correos y solo envía unos pocos por hora. Por eso no se manda ninguno. Si algún día configuras un servidor de correo propio (Authentication → Emails → SMTP Settings), puedes volver a activar «Confirm email» en Authentication → Sign In / Providers.

## Cómo se usa

- **Crear cuenta o entrar:** Ajustes → Cuenta y nube → «Crear cuenta o entrar».
- **Compartir:**
  1. Abre un proyecto y pulsa el icono de compartir, arriba a la derecha (o ··· → «Compartir con un enlace»).
  2. Copia o envía el enlace.
  3. En esa misma ventana ves a cada participante con su barra de avance, puedes quitar a alguien o dejar de compartir.
- **Unirse:**
  1. Abre el enlace y crea tu cuenta o entra.
  2. El proyecto aparece en «Compartidos conmigo».
  3. Marca tus tareas y sus pasos; tu avance es solo tuyo.
  4. Con ··· puedes actualizar, reiniciar tu avance o salir del proyecto.
- **Varios dispositivos:** entra con la misma cuenta. La primera vez Sereno pregunta si quieres usar los datos de tu cuenta o los del dispositivo.

## Administrar

- **Ver usuarios:** Supabase → Authentication → Users.
- **Ver los datos:** Supabase → Table Editor. Las tablas son `profiles`, `user_data`, `shared_projects`, `members` y `progress`.
- **Contraseña olvidada:** de momento no hay recuperación automática. Desde Authentication → Users puedes borrar la cuenta para que la persona la vuelva a crear (perderá lo que tuviera sincronizado), o configurar SMTP para enviar correos de recuperación.
- **Plan gratuito:** si un proyecto no tiene actividad durante una semana, Supabase lo pausa. Se reactiva desde el panel con un clic.
