# Módulo Bitácora (registro conversacional por voz)

El usuario cuenta su jornada **con sus palabras** (dictado por voz o texto), la IA lo ordena en tarjetas por
proyecto o lead y el usuario **revisa y confirma** antes de guardar. Diseñado para equipos de terreno y operaciones que necesitan registrar avances rápidos por voz sin perder trazabilidad en el ERP.

Arquitectura sin migraciones adicionales sobre las tablas existentes del ERP y CRM.

## Rutas y pantallas
| Ruta / componente | Función |
|---|---|
| `/bitacora` | Micrófono + texto → «Ordenar con IA» → tarjetas editables → «Guardar todo». Abajo: pendientes para hoy y lo registrado hoy por el usuario |
| `/` (inicio) | Bloque «Pendientes para hoy» al inicio |
| Barra inferior (celular) | Inicio · Leads · **Bitácora** (botón central) · Proyectos · Clientes. En escritorio, la Bitácora está en el menú lateral |

## Flujo
1. **Dictado**: Web Speech API (`es-CL`) en el navegador, gratis y sin límite de minutos. Sesiones cortas por frase que se
   reinician solas (evitan los resultados duplicados del modo continuo en Chrome para Android). Sin soporte
   (Firefox) se usa el micrófono del teclado del celular. El texto se guarda como borrador en `localStorage`
   (no se pierde si se corta la señal) y se borra al guardar todo.
2. **Ordenar** (`interpretarBitacora`): se envía a la IA el relato + la fecha de hoy (con día de la semana, para
   resolver «mañana», «el jueves») + hasta 200 proyectos (código, nombre, cliente, estado) + hasta 150 leads abiertos
   (referencia `L<n>`). La respuesta JSON se valida con zod de forma tolerante y cada referencia se comprueba contra
   los datos reales; una referencia inexistente queda **sin asignar** y se marca para revisar.
3. **Revisar**: cada tarjeta permite cambiar el destino (proyecto, lead, lead nuevo), el resumen, el detalle, «esperando a»,
   «qué falta», el próximo paso con su fecha y el estado del trabajo. Las tarjetas dudosas se resaltan en amarillo.
4. **Guardar** (`guardarBitacora`): cada tarjeta se guarda por separado; si una falla, las demás quedan guardadas y en
   pantalla quedan solo las fallidas para corregir y reintentar (sin duplicar).

## Dónde se guarda
| Destino | Escritura |
|---|---|
| Proyecto | `project_updates` (resumen, detalle, estado, esperando, próximo paso). El trigger `apply_project_update` copia los pendientes al proyecto |
| Lead existente | `lead_events` tipo `nota` (`detalle.origen = "bitacora"`) + actualiza `leads.proximo_paso` y `leads.proximo_paso_fecha` |
| Lead nuevo | `leads` (canal `manual`, servicio `otro`, responsable = quien registra) + nota en `lead_events` |

**Regla de pendientes**: el trigger **reemplaza** los pendientes del proyecto con los del seguimiento (vacío = sin
pendiente). Por eso las tarjetas vienen **precargadas con los pendientes vigentes** y solo cambian si el relato menciona
uno nuevo. Si dice que el trabajo quedó terminado, los pendientes anteriores se dan por resueltos y el estado pasa a
«ejecutado». Lo mismo ocurre al elegir un destino a mano: si la tarjeta no tiene pendientes, se precargan los del proyecto o lead.

Todo se escribe con la sesión del usuario: aplican las políticas RLS existentes (escribir = admin / operaciones / administración).

## Código
| Archivo | Contenido |
|---|---|
| `src/lib/bitacora/nucleo.ts` | Lógica pura: prompt, parseo tolerante, resolución de referencias, fechas, esquema de guardado |
| `src/lib/bitacora/nucleo.test.ts` | 22 pruebas |
| `src/lib/bitacora/servidor.ts` | Carga de proyectos y leads, llamada a la IA y modo sin IA |
| `src/app/(app)/bitacora/actions.ts` | Server actions `interpretarBitacora` y `guardarBitacora` |
| `src/app/(app)/bitacora/page.tsx` | Página (servidor) |
| `src/app/(app)/bitacora/bitacora-cliente.tsx` | Dictado, tarjetas editables y guardado |
| `src/app/(app)/pendientes-hoy.tsx` | Próximos pasos vencidos o para hoy (proyectos y leads abiertos) |
| `src/components/mobile-nav.tsx` | Barra inferior para celular |
| `src/lib/leads/llm.ts` | Cascada LLM compartida: se agregó `maxTokens` y el modelo Gemini por defecto |

## IA
- Usa la misma cascada de proveedores que Leads (`src/lib/leads/llm.ts`). Hoy está configurado **Gemini**:
  secreto `GEMINI_API_KEY` en el Worker. Con la clave cargada, la clasificación de leads también usa Gemini.
- Modelo por defecto: **`gemini-3.5-flash-lite`** (estable). Para cambiarlo sin tocar código, define la variable `GEMINI_MODEL`
  (por ejemplo `gemini-3.8-flash` si asigna mal los proyectos; es más lento y su razonamiento interno puede cortar la respuesta).
- **Sin IA** (sin clave o si falla): una sola tarjeta con el texto completo; si menciona exactamente un código de
  proyecto, queda asignada a ese proyecto.
- Costo estimado (capa pagada): unos 7.000 tokens de entrada y 1.000 de salida por relato ≈ **USD 0,005**, unos USD 0,30 al mes con 2 relatos al día.
- **Privacidad**: en la capa gratuita, Google usa el contenido para mejorar sus productos (incluye nombres de clientes
  y montos). Se recomienda la capa pagada.

Análisis de modelos disponibles (2026-12-02, documentación oficial de Gemini):

| Modelo | Estado | Capa gratuita | Precio pagado (USD por 1M tokens, entrada / salida) |
|---|---|---|---|
| `gemini-3.5-flash-lite` | Estable | Sí | 0,30 / 2,50 |
| `gemini-3.8-flash` | Estable | Sí | 0,75 / 3,75 (1,50 / 7,50 desde el 1-1-2027) |
| `gemini-3.6-flash` | Estable | Sí | igual que 3.8 Flash |
| `gemini-4-carbon` / `gemini-4-neon` | — | No | — |
| `gemini-2.5-flash` | Deprecado (se redirige a 3.5 Flash-Lite) | — | — |

## Configuración y operación
```bash
# Clave de la IA: correrlo en una terminal propia (pide el valor de forma interactiva; no funciona bien con «!» dentro de Claude Code)
cd ~/Proyectos/AI PSA Suite/ai-psa-suite
npx wrangler secret put GEMINI_API_KEY
npx wrangler secret list            # solo muestra nombres

# Local (npm run dev): agregar GEMINI_API_KEY=... en .env.local
```
- `Permissions-Policy`: `microphone=(self)` en `next.config.ts` y `public/_headers` (antes `microphone=()` bloqueaba el dictado).
- Verificación: `npm run lint && npm run typecheck && npm test && npm run build`, luego `npm run cf:build` y
  `python3 -I ~/Tools/web-security-baseline/seguridad_web.py build .open-next/assets`.

## Límites
- Relato: máx. 8.000 caracteres. Tarjetas: máx. 30 por guardado.
- Campos: resumen 500, detalle 4.000, esperando a 200, qué falta 500, próximo paso 500.
- Fechas del próximo paso propuestas por la IA: solo entre 30 días atrás y un año adelante.

## Pendientes
- Probar con sesión real en producción (la extracción con Gemini no se ha probado en runtime).
- Probar el dictado en su celular (en Android suena un aviso en cada reinicio de frase; en iOS no está confirmado).
- Decidir la capa pagada de Gemini.
- Futuro: registrar el consumo de IA de la bitácora (hoy `lead_llm_usage` es solo de leads); guardar audio original si se requiere.
