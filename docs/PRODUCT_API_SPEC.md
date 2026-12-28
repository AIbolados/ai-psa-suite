# ERP Operacional de Proyectos de Ingeniería y CRM de Leads (`ai-psa-suite`)

> **Versión:** `0.1.0`  
> **Estado de Madurez:** `Producción`  
> **Categoría:** `Operaciones / ERP de Proyectos, Obras, Presupuestos y CRM Comercial con IA`  
> **Repositorio:** `.`  
> **Dominio / Endpoint Base:** `https://ai-psa-suite.<subdominio>.workers.dev` (custom domain objetivo: `https://app.example.com`)  
> **Fecha de Especificación:** `2026-11-23`

---

## 1. Resumen Ejecutivo y Propuesta de Valor

**`ai-psa-suite`** es un ERP vertical a medida desarrollado para **AI PSA Suite** (proyectos de ingeniería, instalaciones técnicas, obras y servicios en terreno en Chile), construido sobre **Next.js 15 + Supabase + Cloudflare Workers** con endurecimiento de seguridad de nivel productivo, validación estricta con **Zod**, pruebas automatizadas en TypeScript (`vitest`), Python (`pytest`) y PostgreSQL/RLS (`local_harness.py`).

### Qué problema resuelve
- **Control integral de cartera de proyectos y avance físico/financiero:** Centraliza clientes, órdenes de compra (`purchase_orders`), facturas (`invoices`), proyectos con numeración automática (`GT-YYYY-NNN`), etapas/fases (`project_phases`), partidas de presupuesto (`project_items`), seguimiento operativo (`project_updates`) y bitácora de eventos (`project_events`).
- **Ingesta automática de informes de terreno y presupuestos Excel:** Parsea hojas de cálculo estandarizadas ("Informe completo" del Site en `src/lib/informe-site.ts` y planillas de itemizado/presupuesto vía `scripts/importar-presupuesto.py`) en transacciones atómicas verificadas sin sobreescribir el presupuesto base.
- **Embudo comercial (CRM Leads) integrado con IA resiliente:** Gestiona prospectos en Kanban y lista (`/leads`), bandeja unificada (`/leads/bandeja`), analítica de conversión (`/leads/analitica`), webhook idempotente de captura (`/api/leads/ingest`), clasificación automática mediante cascada de **6 proveedores LLM con fallback determinista** y conversión atómica e idempotente de lead ganado a cliente (`convertir_lead_a_cliente`).

### Audiencia y casos de uso
- **Gerencia de Operaciones e Ingeniería:** Monitorear avance real por etapa, gastos de terreno (transporte, alojamiento, alimentación), alertas comerciales y documentos del proyecto (URLs firmadas privadas de 60 segundos).
- **Administración y Finanzas:** Controlar órdenes de compra, estados de facturación/pago y márgenes de costo directo.
- **Equipos Comerciales / Marketing:** Capturar leads desde web, Chatwoot o campañas pagas sin pérdida ni duplicados, priorizados por puntaje `0–100`.

### Nivel de servicio (SLA) y madurez
- **Madurez actual:** **Producción** (arquitectura fail-closed, cabeceras CSP/HSTS completas, RLS exhaustivo con 4 roles, suite de tests unitarios + SQL harness local + respaldo lógico de BD). Solo resta aprobar/apuntar el registro DNS final de `app.example.com` en Hostinger.

---

## 2. Arquitectura y Flujo de Datos

```mermaid
flowchart TD
    Fuentes["Canales Externos (Web / Chatwoot / Google Ads)"] -->|"POST /api/leads/ingest (x-ingest-secret)"| IngestAPI["API Route /api/leads/ingest (Zod + Constant-Time Auth)"]
    IngestAPI --> LeadsSvc["src/lib/leads/servicio.ts (Idempotencia referencia_externa / 7d email)"]
    LeadsSvc -->|"Clasificación inicial"| LLMCascade["src/lib/leads/llm.ts (NIM -> OpenRouter -> Cerebras -> Mistral -> Groq -> Gemini)"]
    LLMCascade -->|"Fallback si fallan / sin keys"| Heuristica["src/lib/leads/heuristica.ts (Determinista)"]
    LeadsSvc -->|"service_role (SUPABASE_SECRET_KEY)"| SupabaseDB["Supabase PostgreSQL (23 Tablas + RLS + RPCs)"]

    Usuario["Usuario AI PSA Suite (4 Roles RBAC)"] -->|"HTTPS + JWT Supabase Auth"| Middleware["src/middleware.ts (Fail-Closed + auth.getUser)"]
    Middleware --> NextApp["Next.js 15 App (Cloudflare Worker ai-psa-suite)"]
    NextApp -->|"Server Actions (Zod + RLS)"| SupabaseDB
    NextApp -->|"ExcelJS Informe Site"| InformeParser["src/lib/informe-site.ts -> RPC aplicar_informe_site"]
    NextApp -->|"GET /proyectos/[id]/documentos/[docId]"| Storage["Supabase Storage Privado (Signed URL 60s)"]

    OpsScripts["Scripts Operativos Python / Node (importar-planilla, importar-presupuesto, respaldar-db)"] -->|"Supabase Management API"| SupabaseDB
```

### Flujos técnicos destacados
1. **Fail-Closed Auth & RBAC (`src/middleware.ts` + `src/lib/auth.ts`):** Si faltan `NEXT_PUBLIC_SUPABASE_URL` o `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, el middleware responde `503 Servicio no configurado`. Valida siempre con `supabase.auth.getUser()` (nunca `getSession()`), y `getSessionProfile()` redirige usuarios con `activo = false` a `/auth/salir` para limpiar cookies.
2. **Ingesta idempotente de Leads (`POST /api/leads/ingest`):** Limita el payload a `64 KB`, valida con `ingestSchema` (Zod), deduplica por `referencia_externa` (ej. `chatwoot:123`) o por correo en ventana de 7 días si el lead sigue abierto, registra consumo de tokens/latencia en `lead_llm_usage` y garantiza continuidad mediante heurística determinista cuando no hay llaves LLM disponibles.
3. **Descarga segura de documentos (`GET /proyectos/[id]/documentos/[docId]`):** Valida ambos UUIDs, consulta `documents` bajo RLS del usuario autenticado (excluyendo `deleted_at`) y devuelve un redirect `302` con `Cache-Control: no-store` hacia una URL firmada de 60 segundos del bucket privado.

---

## 3. Infraestructura y Topología de Despliegue

| Componente | Tecnología / Versión | Configuración Verificada | Notas |
| :--- | :--- | :--- | :--- |
| **Aplicación Full-Stack** | Next.js `15.5.28`, React `19.0.0`, Tailwind CSS `^4`, Zod `^3.25.0`, Recharts `^3.8.1`, ExcelJS `^4.4.0`, `pdf-lib ^1.17.1` | `wrangler.jsonc` (`@opennextjs/cloudflare ^1.20.13`, `wrangler ^4.148.0`) | `keep_names: false` (compatibilidad con `next-themes`), `compatibility_flags: ["nodejs_compat", "global_fetch_strictly_public"]`, `WORKER_SELF_REFERENCE`. |
| **Hosting y Dominio** | Cloudflare Workers (`ai-psa-suite`) | `ai-psa-suite.<subdominio>.workers.dev` | Sin `routes` activas hasta aprobación DNS en Hostinger para `app.example.com`. |
| **Base de Datos y Storage** | Supabase PostgreSQL + Supabase Storage privado | 7 migraciones en `supabase/migrations/` | Generación de tipos TS con `scripts/generar-tipos.py` → `src/lib/database.types.ts`. |
| **Cascada LLM (Opcional)** | Fetch nativo a APIs OpenAI-compatible (timeout `20s`, cooldown `60s` por fallo) | `src/lib/leads/llm.ts` | Orden por defecto: `nim,openrouter,cerebras,mistral,groq,gemini`. |
| **Suite de Pruebas** | Vitest `^3`, Pytest, Postgres local harness | `npm test`, `pytest scripts/test_*.py`, `uv run supabase/tests/local_harness.py` | 15 archivos `*.test.ts`, 2 suites Python y 5 suites SQL (incluyendo verificación RLS). |

---

## 4. Referencia de API, Endpoints e Interfaces

### 4.1 Endpoints HTTP

| Método y Ruta | Propósito | Autenticación | Request / Response |
| :--- | :--- | :--- | :--- |
| `POST /api/leads/ingest` | Ingesta idempotente de leads entrantes (web, Chatwoot, Google Ads) con clasificación IA/heurística | Header `x-ingest-secret` (o query `?token=`) comparado en tiempo constante contra `LEADS_INGEST_SECRET` (mín. 24 chars) | Req JSON (`ingestSchema`, máx `64 KB`) → `201 { ok: true, lead_id, creado: true }` (nuevo), `200 { ..., creado: false }` (reutilizado), `400`, `401`, `413`, `500`. |
| `GET /auth/salir` | Cierra la sesión de un usuario desactivado y limpia cookies | Sesión Supabase actual | `302` → `/login?error=inactivo`. |
| `GET /proyectos/[id]/documentos/[docId]` | Emite descarga temporal firmada (60s) de un documento de proyecto | Sesión activa + validación RLS sobre `documents` | `302 Location: <signedUrl>` (`Cache-Control: no-store`), `404`, `502`. |

#### Ejemplo `POST /api/leads/ingest`

```json
// Request (Header: x-ingest-secret: <LEADS_INGEST_SECRET>)
{
  "nombre": "Ana Pérez",
  "empresa": "ACME SpA",
  "email": "ana@acme.cl",
  "telefono": "+56911112222",
  "canal": "web",
  "asunto": "Cotización CCTV",
  "mensaje": "Requerimos instalación en bodega industrial.",
  "contenido": "Hola, buscamos cotizar 12 cámaras CCTV.",
  "referencia_externa": "web:form-2026-001",
  "metadata": { "utm_source": "google" }
}

// Response (201 Created)
{
  "ok": true,
  "lead_id": "8e19f701-56a4-4f88-9b7a-7d0e1a2b3c4d",
  "creado": true
}
```

### 4.2 Server Actions Verificadas (`src/app/`)

| Módulo | Acciones Exportadas |
| :--- | :--- |
| **Autenticación (`login/actions.ts`)** | `login`, `logout` |
| **Clientes y Facturación (`clientes/actions.ts`, `clientes/[id]/actions.ts`)** | `crearCliente`, `actualizarCliente`, `cambiarActivo`, `eliminarCliente`, `crearOC`, `actualizarOC`, `crearFactura`, `marcarPagada` |
| **Proyectos, Etapas, Partidas y Documentos (`proyectos/actions.ts`, `proyectos/[id]/actions.ts`)** | `crearProyecto`, `actualizarProyecto`, `eliminarProyecto`, `registrarSeguimiento`, `editarSeguimiento`, `borrarSeguimiento`, `registrarDocumento`, `quitarDocumento`, `aplicarInformeSite`, `crearEtapa`, `renombrarEtapa`, `eliminarEtapa`, `crearItem`, `editarItem`, `registrarAvance`, `eliminarItem` |
| **Módulo Leads (`leads/actions.ts`)** | `crearLead`, `actualizarLead`, `moverEtapa`, `agregarNota`, `registrarMensaje`, `convertirLead`, `analizarConIa`, `eliminarLead`, `marcarAlertaLeida` |

### 4.3 Scripts CLI Operativos (`scripts/`)

| Script | Uso | Descripción |
| :--- | :--- | :--- |
| `scripts/respaldar-db.py` | `python3 scripts/respaldar-db.py [carpeta]` | Respaldo lógico de datos, esquema y migraciones fuera del repositorio (vía Management API). |
| `scripts/aplicar-migracion.py` | `python3 scripts/aplicar-migracion.py <archivo.sql> \| --verificar` | Aplica migración y la registra en `schema_migrations` en una sola transacción. |
| `scripts/generar-tipos.py` | `python3 scripts/generar-tipos.py` | Regenera `src/lib/database.types.ts` desde el esquema real de Supabase. |
| `scripts/crear-usuarios.py` | `python3 scripts/crear-usuarios.py [correo...]` | Crea usuarios admin iniciales y dispara enlace de definición de contraseña. |
| `scripts/definir-clave.py` | `python3 scripts/definir-clave.py <correo>` | Define contraseña por terminal (sin eco) aplicando la política de complejidad de la app. |
| `scripts/importar-planilla.py` | `uv run scripts/importar-planilla.py [--aplicar]` | Importa `Control-Temporal.xlsx` en transacción con dry-run por defecto y verificación contra `v_projects`. |
| `scripts/importar-presupuesto.py` | `uv run scripts/importar-presupuesto.py <xlsx> --proyecto GT-YYYY-NNN [--aplicar]` | Importa partidas de presupuesto (costo unitario neto) y crea etapas automáticamente. |
| `scripts/cargar-informe-site.mts` | `node --experimental-strip-types scripts/cargar-informe-site.mts <xlsx> --proyecto <cod> [--aplicar]` | Carga CLI del "Informe completo" del Site (solo actualiza filas `origen='informe'`). |

---

## 5. Modelo de Datos y Esquemas

Definido en 7 migraciones SQL (`supabase/migrations/`) con **RLS habilitado en el 100% de las tablas** (22 en `public` + 1 en `private` + políticas en `storage.objects`).

| Grupo | Tablas / Tipos | Propósito |
| :--- | :--- | :--- |
| **Enums** | `app_role` (`admin\|operaciones\|administracion\|lectura`), `estado_doc` (`ok\|pendiente\|na`), `estado_ejecucion`, `estado_pago`, `origen_documento` | Integridad referencial y de estados a nivel PostgreSQL. |
| **Seguridad y Catálogos** | `profiles`, `app_settings`, `status_catalog`, `service_types`, `document_types`, `item_categories`, `units`, `priorities`, `private.project_counters` | Perfiles RBAC, catálogos dinámicos editables sin migraciones (incluye `lead_etapa` y `lead_sentimiento`) y correlativo privado de códigos de proyecto. |
| **Clientes y Finanzas** | `clients`, `purchase_orders`, `invoices` | Ficha de clientes, órdenes de compra y facturación asociada. |
| **Proyectos y Obras** | `projects`, `project_phases`, `project_items`, `project_updates`, `documents`, `project_events` | Proyectos, fases/etapas, partidas (presupuesto vs. informe de terreno), seguimientos, documentos con soft-delete (`deleted_at`) y bitácora inmutable de eventos. |
| **CRM Leads & IA** | `lead_channels`, `leads`, `lead_messages`, `lead_events`, `lead_alerts`, `lead_llm_usage` | Embudo comercial, conversaciones, bitácora inmutable, alertas operativas y auditoría de consumo/latencia de proveedores LLM. |

### Políticas RLS Verificadas
- **Lectura:** Usuarios autenticados con perfil `activo = true`.
- **Escritura operativa:** Roles `admin`, `operaciones` y `administracion` (`lectura` queda bloqueado a nivel BD, no solo en UI).
- **Borrado definitivo y configuración crítica:** Restringido a `admin`.
- **Tablas controladas solo por servidor (`SUPABASE_SECRET_KEY`):** Mensajes entrantes de webhook, `lead_alerts` (inserción) y `lead_llm_usage`.
- **Funciones SQL críticas:** `convertir_lead_a_cliente(lead)` (atómica e idempotente) y `aplicar_informe_site(...)`.

---

## 6. Autenticación, Autorización y Seguridad

- **Registro público deshabilitado:** Solo los correos autorizados (`ALLOWED_EMAILS`) y creados vía flujo administrativo pueden acceder; roles `admin` asignados según `ADMIN_EMAILS`.
- **Cabeceras de seguridad HTTP estrictas (`next.config.ts`):**
  - `Content-Security-Policy` restrictiva (`default-src 'self'`, `connect-src` y `img-src` limitados únicamente al host Supabase configurado, `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`).
  - `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload`
  - `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`, `poweredByHeader: false`.
- **Aislamiento de secretos:** Uso explícito de `"server-only"` en módulos sensibles (`src/lib/leads/llm.ts`, `src/lib/auth.ts`), comparación en tiempo constante en `/api/leads/ingest` y prohibición de imprimir tokens en todos los scripts de mantenimiento.

### Variables de Entorno Requeridas (Solo Nombres y Propósito)

| Variable | Alcance | Propósito |
| :--- | :--- | :--- |
| `NEXT_PUBLIC_SUPABASE_URL` | Cliente + Servidor | URL del proyecto Supabase |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Cliente + Servidor | Llave pública Supabase (sujeta a RLS) |
| `SUPABASE_SECRET_KEY` | Solo Servidor | Llave privilegiada (ingesta de leads, operaciones admin) |
| `SUPABASE_PROJECT_REF`, `SUPABASE_DB_PASSWORD`, `SUPABASE_ACCESS_TOKEN` | CLI / Scripts Python | Migraciones, respaldos y generación de tipos TS |
| `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_COMPANY_NAME`, `NEXT_PUBLIC_COMPANY_LEGAL_NAME` | Cliente + Servidor | Identidad y URL base de la aplicación |
| `ALLOWED_EMAILS`, `ADMIN_EMAILS` | Servidor / Scripts | Listas blancas de acceso y rol administrador inicial |
| `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN` | Deploy CLI | Despliegue con `wrangler` |
| `LEADS_INGEST_SECRET` | Worker Secret | Secreto compartido (mín. 24 chars) para `POST /api/leads/ingest` |
| `LLM_PROVIDER_ORDER` | Worker Var (opcional) | Orden de cascada LLM (`nim,openrouter,cerebras,mistral,groq,gemini`) |
| `NIM_API_KEY`, `OPENROUTER_API_KEY`, `CEREBRAS_API_KEY`, `MISTRAL_API_KEY`, `GROQ_API_KEY`, `GEMINI_API_KEY` | Worker Secrets (opcionales) | Llaves de proveedores LLM; sin ellas opera la heurística determinista |
| `NIM_MODEL`, `OPENROUTER_MODEL`, `CEREBRAS_MODEL`, `MISTRAL_MODEL`, `GROQ_MODEL`, `GEMINI_MODEL` | Worker Vars (opcionales) | Override del modelo por proveedor |

---

## 7. Guía de Inicio Rápido (Quickstart) e Integración

### Prerrequisitos
- Node.js 22+ y `npm`
- Python 3.11+ y `uv` (para scripts de importación, respaldo y harness Postgres local)
- `wrangler` autenticado para despliegue en Cloudflare Workers

### Instalación y validación local
```bash
cd .
npm install
cp .env.example .env.local
# Completar variables en .env.local

# Validación completa (typecheck + lint + tests unitarios)
npm run typecheck
npm run lint
npm test

# Pruebas de migraciones y políticas RLS en PostgreSQL embebido (sin tocar producción)
uv run supabase/tests/local_harness.py

# Pruebas de importadores Python
uv run --with pytest --with openpyxl pytest scripts/test_importar.py scripts/test_importar_presupuesto.py

# Servidor local
npm run dev
```

### Respaldo previo y despliegue a Cloudflare Workers
```bash
# Respaldo lógico obligatorio antes de migraciones
python3 scripts/respaldar-db.py

# Cargar secretos críticos en el Worker
npx wrangler secret put SUPABASE_SECRET_KEY
npx wrangler secret put LEADS_INGEST_SECRET

# Build + Deploy
npm run cf:deploy
```

---

## 8. Operación, Observabilidad y Troubleshooting

### Observabilidad disponible
- **Consumo de IA:** La tabla `lead_llm_usage` y la vista `/leads/analitica` registran cada intento por proveedor (`proveedor`, `modelo`, `ok`, `latenciaMs`, `tokensEntrada`, `tokensSalida`).
- **Trazabilidad operativa:** Bitácoras inmutables `project_events` y `lead_events` para auditoría de cambios.
- **Verificación de migraciones:** `python3 scripts/aplicar-migracion.py --verificar`.

### Errores comunes y recuperación
| Síntoma | Causa | Solución |
| :--- | :--- | :--- |
| Respuesta `503 Servicio no configurado` | Faltan `NEXT_PUBLIC_SUPABASE_URL` o `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (comportamiento fail-closed). | Verificar `.env.local` antes de `npm run cf:build` y variables del Worker. |
| `POST /api/leads/ingest` responde `401` | `LEADS_INGEST_SECRET` no configurado, tiene `< 24` caracteres o no coincide el header `x-ingest-secret`. | Configurar un secreto aleatorio `>= 24` chars con `wrangler secret put LEADS_INGEST_SECRET`. |
| Leads se clasifican sin IA | Proveedores LLM en pausa por fallo (`60s` cooldown en memoria) o sin API keys configuradas. | Revisar `lead_llm_usage` y configurar al menos una API key; la heurística determinista mantiene la operación sin caída. |
| Error `InformeError` al subir Excel del Site | Faltan hojas requeridas (`Actividades`, `Materiales`, `Gastos`), supera `500` filas o falta encabezado `Descripción` en filas `1..15`. | Validar plantilla contra `docs/ESTANDAR-INFORME-SITE.md` y probar primero con `scripts/cargar-informe-site.mts` en modo dry-run. |

---

## 9. Límites, Escalabilidad y Brechas para Comercialización

### Límites técnicos actuales
- **Single-tenant por instancia:** Las tablas no poseen columna `tenant_id` / `organization_id`; cada cliente comercial requiere su propia instancia desplegada (arquitectura dedicada).
- **Límites del parser de Informes Site:** `MAX_FILAS = 500` y `MAX_COLUMNAS = 40` por hoja en `src/lib/informe-site.ts`.
- **Cooldown LLM en memoria por isolate:** El `Map` `enPausa` en `src/lib/leads/llm.ts` vive por instancia de Worker (no compartido entre PoPs de Cloudflare).
- **Ingesta pública de leads:** Acepta `?token=` en query string como fallback (riesgo de quedar registrado en access logs si el emisor usa query en lugar de header `x-ingest-secret`).

### Brechas para empaquetado comercial / SaaS
1. **Dominio personalizado y adaptadores de canales:** Activar custom domain `app.example.com` en `wrangler.jsonc` y construir adaptadores dedicados para webhook de **Chatwoot**, Meta Lead Ads y Google Ads hacia `/api/leads/ingest` (documentado como pendiente en `docs/MODULO-LEADS.md`).
2. **Notificaciones salientes y preferencias de alertas:** Agregar envío por correo/WhatsApp y preferencias por usuario para alertas de nuevos leads y vencimientos de proyectos.
3. **White-labeling y multi-tenancy (opcional):** Si se vende a otras empresas de ingeniería/construcción, parametrizar prefijo de proyecto (`GT-`), assets en `public/brand/` y catálogo de servicios en una plantilla replicable o agregar `organization_id` con RLS multi-tenant.
4. **Rate limiting en `/api/leads/ingest`:** Agregar Cloudflare WAF Rate Limiting frente al endpoint público de ingesta.

---

## 10. Inventario de Archivos Clave Verificados

| Archivo | Propósito Verificado |
| :--- | :--- |
| `./wrangler.jsonc` | Configuración de despliegue Cloudflare Workers (`@opennextjs/cloudflare`), `keep_names: false` y binding de assets. |
| `./next.config.ts` | Cabeceras de seguridad HTTP estrictas (CSP ligada al host Supabase, HSTS, X-Frame-Options DENY). |
| `./src/middleware.ts` | Middleware fail-closed con validación JWT server-side (`auth.getUser()`). |
| `./src/app/api/leads/ingest/route.ts` | Webhook público de ingesta idempotente de leads con validación Zod y secreto en tiempo constante. |
| `./src/lib/leads/llm.ts` | Cascada de 6 proveedores LLM OpenAI-compatible con cooldown y registro de telemetría. |
| `./src/lib/informe-site.ts` | Parser ExcelJS y validador del contrato de "Informe completo" del Site. |
| `./src/app/(app)/proyectos/[id]/documentos/[docId]/route.ts` | Descarga segura con verificación RLS y URL firmada efímera (60s) desde Supabase Storage privado. |
| `./supabase/migrations/20261109130000_leads.sql` | Migración aditiva del módulo CRM Leads con RLS granular y RPC `convertir_lead_a_cliente`. |
