# phenotype — reglas para agentes

- Las reglas globales, de stack y de seguridad las aporta devos (harness) al lanzar cada tarea. Este fichero recoge solo lo específico de phenotype.
- No hagas push ni despliegues: los despliegues salen en las ventanas programadas o a mano.
- No modifiques wrangler.*, workflows, ficheros de entorno ni costguard sin autorización explícita.

## Específico de este proyecto
- Sitio estático sin dependencias ni código de Worker: `wrangler.toml` solo sirve `./public` como assets. Todo corre en el navegador; la foto nunca se sube.
- Verificar: `npm test` (aritmética de la escala en `public/js/app/score.js`) y `npm run dev` (http://localhost:5300; `?debug=1`, `?demo=1`, `?nogl=1`, `?nomatte=1`).
- `public/index.html`, `public/como-funciona.html` y `public/en/*` se generan con `node tools/build-pages.mjs` desde `tools/*.template.html`: edita las plantillas, no la salida. Las plantillas ES y EN deben tener la misma estructura (el build lo comprueba).
- Cada texto de la interfaz va en los dos idiomas a la vez (`L(es, en)` en `js/app/i18n.js`).
- Concepto KERN: los puntos son el análisis; el resultado es la foto real recortada de su fondo. Nunca se dibuja nada encima de una cara terminada (ver README).
- Modelos, datos de calibración y fotos del caso son CC BY-NC 4.0 (MEBeauty, `DATA-LICENSE.md`); las imágenes de MEBeauty no se versionan.
- El despliegue cubre dos destinos: Worker (`npm run deploy`, el que usa el workflow central) y Pages `fenotipo` (`npm run deploy:pages`, solo a mano).
