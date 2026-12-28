// Valores de identidad que vienen del entorno (nunca fijos en componentes).
// Parámetros de negocio (plazos, prefijos, catálogos, etiquetas) viven en la base: tablas
// app_settings, status_catalog, service_types, document_types, item_categories y units.
export const companyName = process.env.NEXT_PUBLIC_COMPANY_NAME ?? "";
export const companyLegalName = process.env.NEXT_PUBLIC_COMPANY_LEGAL_NAME ?? "";
