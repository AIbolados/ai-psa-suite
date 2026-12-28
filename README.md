# AI PSA Suite — Operational ERP & AI CRM Platform

**Plataforma integral de Professional Services Automation (PSA) que unifica en una sola arquitectura el ciclo completo de una empresa de ingeniería y servicios B2B: ingesta y calificación de leads con IA, conversión atómica a cliente, gestión de proyectos por etapas, bitácora operativa por voz con IA, generación de informes y catálogo/pedidos vía API.**

Construida con **Next.js 15 (App Router)**, **TypeScript estricto**, **Supabase (PostgreSQL + RLS + Storage)** y **Cloudflare Workers (OpenNext)**, con **146 pruebas unitarias**, arnés de verificación SQL/RLS en PostgreSQL embebido y pipeline CI de seguridad (Gitleaks + Semgrep SAST + `npm audit`).

---

## Ciclo Operativo Unificado

```mermaid
flowchart LR
  subgraph Acquisition["1. Adquisición & AI CRM"]
    CH["Web / Webhooks / Ads / Manual"] --> ING["POST /api/leads/ingest<br/>Idempotente + Fail-closed"]
    ING --> LLM["Cascada Multi-LLM<br/>(6 proveedores + fallback heurístico)"]
    LLM --> KANBAN["Embudo Kanban + Bandeja<br/>+ Alertas + Analítica IA"]
  end

  subgraph Conversion["2. Conversión Atómica"]
    KANBAN --> RPC["RPC convertir_lead_a_cliente()<br/>Atómica e idempotente (RUT / nombre)"]
  end

  subgraph Delivery["3. ERP Operativo (Proyectos & Terreno)"]
    RPC --> CLI["Ficha Cliente<br/>(trazabilidad de leads y obras)"]
    CLI --> PRJ["Proyectos por Etapas<br/>Curva de avance · Documentos · Informes PDF/Excel"]
    VOZ["Bitácora por Voz (Web Speech API)<br/>Relato libre → Tarjetas IA validadas"] --> PRJ
    VOZ --> KANBAN
  end

  subgraph Commerce["4. Storefront API"]
    STORE["Catálogo ERP (/tienda)"] --> API["GET /api/tienda/catalogo<br/>POST /api/tienda/pedidos"]
  end
```

---

## Módulos Principales

### 1. CRM de Leads con IA (`/leads`, `/leads/bandeja`, `/leads/analitica`)
- **Ingesta omnicanal idempotente (`POST /api/leads/ingest`):** autenticada con secreto dedicado (`x-ingest-secret`, fail-closed sin `LEADS_INGEST_SECRET`). Deduplica por `referencia_externa` o por ventana de 7 días para el mismo correo.
- **Cascada Multi-LLM con resiliencia ante rate-limits (`src/lib/leads/llm.ts`):** rotación automática configurable (`LLM_PROVIDER_ORDER`: NVIDIA NIM, OpenRouter, Cerebras, Mistral, Groq, Gemini) con validación estricta con **Zod** contra catálogos activos (`service_types`) y registro de consumo (`lead_llm_usage`).
- **Fallback determinista garantizado (`src/lib/leads/heuristica.ts`):** si no hay claves LLM o todos los proveedores fallan, la clasificación de servicio, urgencia y sentimiento se ejecuta localmente de forma determinista — el flujo comercial nunca se detiene.
- **Embudo Kanban + Bandeja + Analítica:** gestión por etapas configurables sin migraciones (`status_catalog`), timeline inmutable (`lead_events`), alertas y métricas de conversión + consumo de IA.
- **Conversión atómica Lead → Cliente:** función SQL `convertir_lead_a_cliente(lead)` que enlaza por RUT o nombre y conserva trazabilidad completa en la ficha del cliente.

### 2. Bitácora Operativa por Voz con IA (`/bitacora`)
- **Dictado en terreno sin costo (`Web Speech API es-CL`):** sesiones cortas con persistencia de borrador en `localStorage` para tolerar cortes de señal en terreno.
- **Estructuración asistida y validación contra datos reales:** el motor (`src/lib/bitacora/nucleo.ts`) cruza el relato libre con proyectos y leads activos, resuelve fechas relativas ("mañana", "el jueves"), detecta duplicados previos y resalta asignaciones dudosas antes de confirmar.
- **Guardado transaccional por tarjeta:** actualiza `project_updates` (propagando pendientes vía trigger) o registra notas/próximos pasos en `lead_events` y `leads` bajo las políticas RLS del usuario autenticado.

### 3. ERP de Clientes, Proyectos, Informes y Documentos (`/clientes`, `/proyectos`)
- **Proyectos y etapas con curva de avance:** seguimiento de hitos, responsables, pendientes del día (`/`) y gráficas de progreso (`Recharts`).
- **Informes técnicos y exportación:** generación de reportes estructurados (PDF vía `pdf-lib` y Excel vía `exceljs`) y almacenamiento seguro de documentos con descarga autenticada (`/proyectos/[id]/documentos/[docId]`).
- **Configuración y gobierno (`/configuracion`):** administración de usuarios/roles (`admin`, `operaciones`, `administracion`) y control de acceso sin registro público abierto.

### 4. Módulo Tienda & Storefront API (`/tienda`, `/api/tienda/*`)
- Gestión de catálogo en el ERP y exposición controlada vía `GET /api/tienda/catalogo` (CORS por lista blanca) y `POST /api/tienda/pedidos` (autenticación HMAC/shared secret para desacoplar el storefront público del ERP).

---

## Arquitectura de Seguridad

- **Autenticación verificada en servidor:** uso estricto de `supabase.auth.getUser()` (nunca `getSession()` para decisiones de autorización). Middleware fail-closed en todas las rutas privadas.
- **Row Level Security (RLS) exhaustivo:** 8 migraciones incrementales en [`supabase/migrations/`](./supabase/migrations/) con políticas granulares por rol; la `SUPABASE_SECRET_KEY` está confinada exclusivamente a `src/lib/supabase/admin.ts` (`import "server-only"`).
- **Endurecimiento HTTP:** cabeceras CSP, HSTS y `public/_headers` + validación de redirecciones seguras (`src/lib/safe-redirect.ts`).
- **DevSecOps en CI:** workflows separados para calidad ([`.github/workflows/ci.yml`](./.github/workflows/ci.yml): lint, typecheck, 146 tests, build) y seguridad ([`.github/workflows/security.yml`](./.github/workflows/security.yml): Gitleaks, Semgrep SAST y `npm audit`).

---

## Stack Tecnológico

| Capa | Tecnología |
| --- | --- |
| Framework & UI | Next.js 15.5 (App Router), React 19, TypeScript 5, Tailwind CSS v4, Recharts, Lucide |
| Validación & Docs | Zod 4, `pdf-lib`, `exceljs` |
| Base de Datos & Auth | Supabase (PostgreSQL, RLS, Triggers/RPCs, Storage, SSR Auth) |
| IA / LLM | Cascada multi-proveedor (Gemini, Groq, Mistral, Cerebras, OpenRouter, NVIDIA NIM) + fallback heurístico |
| Edge Runtime | Cloudflare Workers vía `@opennextjs/cloudflare` + Wrangler |
| Testing & Security | Vitest (19 suites / 146 tests), Python SQL/RLS harness, Gitleaks, Semgrep |

---

## Estructura del Repositorio

```text
├── src/
│   ├── app/
│   │   ├── (app)/              # Dashboard, Leads (Kanban/Bandeja/Analítica), Bitácora IA, Clientes, Proyectos, Tienda, Config
│   │   ├── api/leads/ingest/   # Webhook idempotente de ingesta de leads
│   │   └── api/tienda/         # API desacoplada de catálogo y pedidos
│   ├── components/             # DataTable, KPIs, Sidebar, MobileNav, StatusBadge, Tabs
│   └── lib/
│       ├── leads/              # Cascada LLM, heurística determinista, embudo, analítica, schemas, timeline + tests
│       ├── bitacora/           # Motor de interpretación de relatos/voz, anti-duplicados + tests
│       ├── schemas/            # Validaciones Zod (clientes, proyectos, etapas, informes, documentos)
│       └── supabase/           # Clientes SSR, navegador y admin (`server-only`)
├── supabase/
│   ├── migrations/             # 8 migraciones SQL (esquema, hardening RLS, fases, informes, leads, tienda)
│   └── tests/                  # Suite SQL + arnés local en Postgres embebido (`local_harness.py`)
├── docs/                       # Especificación funcional y API (Leads, Bitácora, Product API)
└── scripts/                    # Utilidades CLI de migración, importación de presupuestos y respaldo DB
```

---

## Arranque y Verificación Local

1. **Instalar dependencias y configurar entorno:**
   ```bash
   cp .env.example .env.local
   npm install
   ```
2. **Ejecutar en desarrollo:**
   ```bash
   npm run dev
   ```
3. **Suite completa de verificación:**
   ```bash
   npm run lint
   npm run typecheck
   npm test
   npm run build
   ```
4. **Tests de esquema SQL y políticas RLS (sin tocar producción):**
   ```bash
   uv run supabase/tests/local_harness.py
   ```
5. **Despliegue en Cloudflare Workers:**
   ```bash
   npm run cf:build
   wrangler deploy --keep-vars
   ```
