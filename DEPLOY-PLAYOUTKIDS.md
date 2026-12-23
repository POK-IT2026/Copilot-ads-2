# Despliegue · PlayOut Kids

Notas de operación del fork de PlayOut Kids. El resto del repo es upstream de Raúl.

## Dónde vive

| Ambiente | Path en el VPS | Contenedor | Puerto |
|---|---|---|---|
| Sandbox | `/var/www/media-sandbox.playoutkids.com` | `campaign-copilot-sandbox` | `127.0.0.1:3005` |
| Producción | `/var/www/media.playoutkids.com` | `campaign-copilot-prod` | `127.0.0.1:3006` |

**No hay sitio propio en nginx.** La Media Suite se sirve como `/media` dentro de
la configuración del ERP (`/etc/nginx/sites-available/erp.playoutkids.com`), con
tres bloques `location` que hacen proxy al puerto de arriba, detrás de Basic Auth.

Consecuencia práctica: **actualizar la Media Suite no requiere tocar nginx.** Es
cambiar el contenedor que escucha en ese puerto.

## Los overrides de compose no son opcionales

El `docker-compose.yml` base es upstream y publica en `3000:3000`. Si levantas sin
override, el contenedor queda en `0.0.0.0:3000` y nginx **no lo alcanza**, porque
apunta a `127.0.0.1:3005` o `:3006`.

```
sudo docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build
```

`ports: !override` reemplaza el array del base. Con `!reset` se borraría la key sin
definir la nueva, que no es lo que queremos. Requiere Compose 2.24 o superior.

## La base de datos

SQLite en `./db`, montada como volumen. **Es el dato real**: ahí está el histórico
de sincronizaciones de campañas. No vive en la imagen.

Dos cosas que ya costaron un incidente:

1. **El dueño tiene que ser `1001:1001`.** El contenedor corre como `nextjs` uid
   1001. Si el directorio queda como `deploy`, la app arranca pero falla al
   escribir con *"attempt to write a readonly database"* — y solo se nota al
   guardar un filtro o actualizar fuentes, no al cargar la página.
2. **Está en modo WAL.** Al copiarla hay que llevar los tres archivos: `.db`,
   `-shm` y `-wal`. Copiar solo el `.db` pierde las escrituras que estén en el WAL.
   Mejor aún: detener el contenedor antes de copiar.

## Migración V0 → V1 · producción, 15-sep-2026

Producción corría el repo viejo `POK-IT2026/CopilotADS`. Ahora corre
`POK-IT2026/Copilot-ads-2`, rama `playoutkids-integration`, commit `f091181` — el
mismo que el sandbox llevaba tres días ejecutando y que ya estaba validado.

El método, por si hay que repetirlo: clonar el V1 **en paralelo**, probarlo en un
puerto temporal con una copia de la base de producción mientras el V0 sigue
sirviendo, y solo entonces hacer el cambio. La ventana de indisponibilidad fue de
un par de minutos, la que tarda el build.

Verificar el contenedor **directo**, no a través de nginx: el Basic Auth se evalúa
antes del `proxy_pass`, así que un `401` desde afuera no prueba que el contenedor
esté vivo.

```
curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1:3006/media
```

Next tarda unos segundos en escuchar. Un `000` recién levantado es normal;
repetir a los diez segundos.

### Vuelta atrás

El V0 sigue en disco mientras nadie lo borre:

- `/var/www/media.playoutkids.com.v0-retirado` — el que estaba sirviendo
- `/var/www/media.playoutkids.com.v0-backup-20260915` — copia previa al cambio

```
cd /var/www/media.playoutkids.com
sudo docker compose -f docker-compose.yml -f docker-compose.prod.yml down
cd /var/www
sudo mv media.playoutkids.com media-v1
sudo mv media.playoutkids.com.v0-retirado media.playoutkids.com
cd /var/www/media.playoutkids.com
sudo docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d
```

Borrar esos dos directorios cuando haya pasado tiempo suficiente sin incidentes.
Ocupan poco, así que no urge.

## Remotes

El naming difiere entre máquinas y confundirlo hace perder tiempo:

- **Mac** `~/Herd/media-suite/CopilotADS`: `fork` es el nuestro, `raul` es el repo
  actual de Raúl (`raulquinatzi-stack/CopilotADS`, desde dic-2026), `upstream` es su
  repo anterior (`traficker-Herstyler/Copilit-ads-2`) y `v0` es el repo viejo.
- **VPS**: `origin` es el nuestro.

## Sync con Raúl · 15-dic-2026 (`raul/main` 10a2ccc)

Su repo nuevo parte del 2-sep: no trae sus commits del 17-sep (portafolios, metas,
curva y pronóstico del Budget Navigator). El merge conserva los dos.

- Lo nuevo: gasto de ChatGPT Ads (`/chatgpt-ads`), editor de campañas (`/editor`) y
  análisis con IA por OpenRouter (se quita `@anthropic-ai/sdk`).
- Variables nuevas en `.env.production` del VPS (el `env_file` del compose): `OPENAI_ADS_API_KEY` (ChatGPT Ads),
  `OPENROUTER_API_KEY`, `OPENROUTER_MODEL`, `OPENROUTER_MODELS`. Sin ellas esas
  secciones quedan apagadas; `ANTHROPIC_*` ya no se usa.
- **El editor escribe en las cuentas reales** (estado, presupuesto diario, nombre y
  fecha de fin) con los tokens del `.env.production`. Si el sandbox tiene los mismos tokens,
  toca las mismas cuentas: ahí solo se prueba la lectura y la vista previa.
- Ajustes nuestros: `apiFetch` en lo nuevo (basePath `/media`), Sidebar con
  Portfolios + Editor + ChatGPT Ads, y `/api/editor/apply` solo acepta
  `application/json` (un formulario de otro sitio no puede aplicar cambios).
- 23-dic-2026: la sync de ChatGPT Ads pide los campos con su nombre canónico (`campaign.spend`, `metadata.readable_time`) y sin
  `conversions`, que la API no le acepta a la cuenta (respondía 400): las conversiones de ChatGPT Ads salen en 0. Falta que Raúl
  lo lleve a su repo.
- Tablas nuevas en SQLite (`chatgpt_ads_*`, `campaign_change_log`) y columna
  `budget_navigator_state.chatgpt_ads_spend`: las crea la app al arrancar.

## Rediseño de toda la suite · 23-dic-2026 (rama `rediseno-suite`, solo sandbox)

Emmanuel: "a nivel de UX-UI lo veo mal, desfases de KPIs, campos sin diseño, tablas con scroll".
Mockup aprobado: `Mockup_Media_Suite_Rediseno.html`, opción B. Producción sigue en
`playoutkids-integration` hasta que se valide en sandbox.

- **Piezas**: todo en `components/suite/` y `app/suite.css` (prefijo `ms-`). Una sola pieza por cosa:
  encabezado (`PageHero`), filtros (`FilterBar`), tabla (`EntityTable`), gráfica (`MetricChart`),
  cajón (`Drawer`), campos (`Fields`). Pantalla nueva: se arma con esas, sin utilidades sueltas.
- **Una pantalla sin desplazamiento** desde 1280 × 620: las tablas llevan seis columnas con el dato
  secundario debajo y páginas según el alto (`usePages`); las listas pintan solo lo que cabe (`FitList`).
- **Título = nombre del menú**, una sola vez. Las rutas no cambiaron; `/alertas` es nueva y ahí
  redirigen las tres de alertas y recomendaciones.
- **Alertas** (`lib/alerts.ts`, textos en `lib/alertRules.ts`): los avisos se juntan por campaña y se
  atienden todos a la vez. Lo que se marca hecho o descartado no vuelve en 7 días (antes la
  sincronización lo regeneraba cada hora). Las campañas que traen conversiones sin valor van en una sola
  alerta de medición, no como "retorno bajo". Lo pausado se cuenta aparte.
- **Detalle de la alerta con evidencia** (`lib/alertEvidence.ts`, `components/suite/AlertEvidence.tsx`;
  `Mockup_Media_Suite_Alertas_Logos.html`, opción A): 8 semanas, contra las demás campañas, palabras clave
  o anuncios (primero lo que gastó dos contactos sin traer ninguno) y qué pasa si se baja o se pausa, o lo
  que ya se cambió. Todo sale de la base, sin llamadas nuevas. Las estimaciones suponen el mismo costo por
  contacto; no se da cifra si el dinero que se mueve pasa de la mitad de lo que gasta la otra campaña.
- **Sin valor** (`withoutValue`): Google manda $0 o $1 por contacto (el valor con el que se crea una
  conversión). Es medición, no retorno. De Meta la suite no lee ventas para las alertas, así que ahí no sale
  "retorno bajo". `AlertMeasure` saca el valor a partir de la venta promedio (se recuerda en el navegador).
- **Logos** en `public/logos` (SVG Logos, CC0). Facebook, Instagram y WhatsApp van sumados como Meta: la
  sincronización no pide el desglose por red.
- **Un solo periodo** (`lib/period.ts`) en hora de Monterrey y comparado siempre contra el mismo
  número de días. Los dos overrides de compose ponen `TZ: America/Monterrey`.
- **Contacto** = leads + mensajes de Meta + conversiones de Google. ChatGPT Ads no reporta
  conversiones: sale "Sin medir", nunca 0.
- Fallas corregidas de paso: "Cambiar puja" no leía la puja (le faltaba el basePath); "Pausar" volvía a
  encender lo que ya estaba pausado; el cierre estimado del mes no incluía a ChatGPT Ads; el estado de una
  campaña salía del mayor alfabéticamente y no del último día.
- Se quitaron `/api/budget-navigator/curve` y `/simulate` (el simulador se calcula al abrir la página) y
  `PATCH /api/recommendations/{id}` (ahora `PATCH /api/recommendations` con varios `ids`).
- Al traer cambios de Raúl: sus componentes viejos ya no existen aquí; lo suyo se pasa a estas piezas.

En el VPS, sandbox: `git fetch origin && git checkout rediseno-suite && git pull` y levantar con su override.
