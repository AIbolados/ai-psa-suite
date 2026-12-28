# Módulo Leads (embudo comercial integrado al ERP)

Los leads viven en la **misma base de datos** que clientes y proyectos. Un lead ganado se convierte en cliente
y desde el cliente se crean sus proyectos; la ficha del cliente muestra los leads de origen y el dashboard
resume el embudo.

## Rutas
| Ruta | Función |
|---|---|
| `/leads` | Embudo (Kanban por etapa) y lista, búsqueda, indicadores |
| `/leads/nuevo` | Alta manual |
| `/leads/[id]` | Ficha: datos, conversación, notas, historial, análisis IA, conversión a cliente |
| `/leads/bandeja` | Conversaciones recientes y alertas pendientes |
| `/leads/analitica` | Leads por día, etapa, servicio, canal y conversión; consumo de IA |
| `POST /api/leads/ingest` | Entrada de leads (formulario web, Chatwoot, Google Ads…) |

## Base de datos (`20261109130000_leads.sql`, solo aditiva)
- Tablas: `leads`, `lead_messages`, `lead_events` (bitácora inmutable), `lead_alerts`, `lead_llm_usage`, `lead_channels`.
- Etapas y sentimiento: `status_catalog` (grupos `lead_etapa`, `lead_sentimiento`); servicios: `service_types`. Editables sin migraciones.
- RLS: leer = usuario activo; escribir = admin / operaciones / administración; borrar definitivo = admin.
  Los mensajes entrantes, el consumo de IA y las alertas solo los escribe el servidor (secret key).
- `convertir_lead_a_cliente(lead)`: atómica e idempotente; enlaza por RUT y luego por nombre, completa solo campos vacíos del cliente.

## Ingesta
`POST /api/leads/ingest` con el secreto en el encabezado `x-ingest-secret` (o `?token=` si el origen no permite encabezados).
Falla cerrado sin `LEADS_INGEST_SECRET`. Idempotente por `referencia_externa` (p. ej. `chatwoot:123`); sin ella, el mismo
correo en 7 días reutiliza el lead abierto. La IA corre solo al crear el lead.

```json
{ "nombre": "Ana Pérez", "empresa": "ACME SpA", "email": "ana@acme.cl", "telefono": "+56911112222",
  "canal": "web", "asunto": "Cotización CCTV", "mensaje": "…", "contenido": "primer mensaje",
  "mensaje_referencia": "msg-1", "referencia_externa": "web:form-2026-001", "metadata": { "utm_source": "google" } }
```

## IA
Cascada de proveedores con capa gratuita (`LLM_PROVIDER_ORDER`; claves en el entorno). Sin claves o ante un fallo, se usa la
clasificación determinista (`src/lib/leads/heuristica.ts`): el flujo nunca depende de la IA. Las respuestas se validan con zod y
el servicio solo puede ser uno activo de `service_types`.

## Pruebas
- `uv run supabase/tests/local_harness.py`: migraciones + RLS + sección [6] del módulo (Postgres embebido, no toca Supabase).
- `npm test`: esquemas, heurística, analítica y línea de tiempo.
- Antes de aplicar cambios de esquema a la base real: `python3 scripts/respaldar-db.py` (respaldo fuera del repo).

## Pendiente
Integración con Chatwoot (adaptador del webhook de Chatwoot hacia `/api/leads/ingest`), notificaciones por correo y
preferencias de alertas por usuario.
