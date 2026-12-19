# Sereno

Gestor de tareas personal para iPhone, iPad y navegador: bandeja de entrada, Hoy (con «Esta noche»),
Próximo, Cuando sea, Algún día, Registro y Papelera; áreas, proyectos con encabezados y progreso,
etiquetas con filtros, listas de comprobación, fechas límite, recordatorios, tareas que se repiten,
búsqueda rápida, selección múltiple, arrastrar y soltar, deshacer, modo oscuro y copias de seguridad.
Los datos se guardan solo en el dispositivo.

## Estructura

- `web/` — la app (HTML, CSS y JavaScript sin dependencias). Funciona sola como web app instalable.
- `ios/` — envoltorio nativo en Swift (WKWebView) con notificaciones locales, número en el icono,
  vibración y exportación por la hoja de compartir. `project.yml` genera el proyecto de Xcode con XcodeGen.
- `.github/workflows/build-ipa.yml` — compila el `.ipa` sin firmar en un Mac de GitHub Actions.
- `.github/workflows/pages.yml` — publica `web/` en GitHub Pages.
- `tools/serve.js` — servidor local: `node tools/serve.js` y abre http://localhost:5173

## Cuentas y proyectos compartidos

Sereno puede iniciar sesión con correo, sincronizar dispositivos y compartir proyectos con un enlace (cada participante lleva su propio avance). Funciona con un proyecto gratuito de Supabase ya configurado: detalles en [docs/NUBE.md](docs/NUBE.md).

## Instalar en el iPhone

### Opción A: web app (sin Mac ni cuenta de desarrollador)
1. Publica `web/` en GitHub Pages (lo hace el flujo `pages.yml`).
2. En el iPhone, abre la dirección en Safari → Compartir → «Añadir a pantalla de inicio».

### Opción B: archivo .ipa
1. Sube el repositorio a GitHub. El flujo «Compilar IPA» genera `Sereno.ipa` y lo publica en Releases.
2. En Windows, instala Sideloadly (o AltStore), conecta el iPhone por cable, arrastra el `.ipa`
   e inicia sesión con tu Apple ID: la herramienta lo firma y lo instala.
3. En el iPhone: Ajustes → General → VPN y gestión de dispositivos → confía en tu Apple ID.
   En iOS 16 o posterior activa también Ajustes → Privacidad y seguridad → Modo de desarrollador.

Con un Apple ID gratuito la firma caduca a los 7 días (vuelve a firmarla con Sideloadly);
con el Apple Developer Program (99 USD/año) dura un año y permite TestFlight y la App Store.

### Compilar en un Mac
```
brew install xcodegen
cd ios && xcodegen generate && open Sereno.xcodeproj
```
Elige tu equipo en «Signing & Capabilities» y pulsa Run con el iPhone conectado.
