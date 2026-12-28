// Generado por scripts/generar-tipos.py: no editar a mano.
export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      app_settings: {
        Row: {
          descripcion: string | null
          key: string
          updated_at: string
          updated_by: string | null
          value: Json
        }
        Insert: {
          descripcion?: string | null
          key: string
          updated_at?: string
          updated_by?: string | null
          value: Json
        }
        Update: {
          descripcion?: string | null
          key?: string
          updated_at?: string
          updated_by?: string | null
          value?: Json
        }
        Relationships: [
          {
            foreignKeyName: "app_settings_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      clients: {
        Row: {
          activo: boolean
          contacto_email: string | null
          contacto_nombre: string | null
          contacto_telefono: string | null
          created_at: string
          created_by: string | null
          deleted_at: string | null
          id: string
          nombre: string
          notas: string | null
          rut: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          activo?: boolean
          contacto_email?: string | null
          contacto_nombre?: string | null
          contacto_telefono?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          id?: string
          nombre: string
          notas?: string | null
          rut?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          activo?: boolean
          contacto_email?: string | null
          contacto_nombre?: string | null
          contacto_telefono?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          id?: string
          nombre?: string
          notas?: string | null
          rut?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "clients_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clients_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      document_types: {
        Row: {
          activo: boolean
          code: string
          label: string
          orden: number
        }
        Insert: {
          activo?: boolean
          code: string
          label: string
          orden?: number
        }
        Update: {
          activo?: boolean
          code?: string
          label?: string
          orden?: number
        }
        Relationships: []
      }
      documents: {
        Row: {
          created_at: string
          created_by: string | null
          deleted_at: string | null
          id: string
          mime_type: string
          nombre: string
          origen: Database["public"]["Enums"]["origen_documento"]
          project_id: string
          size_bytes: number
          storage_path: string
          template_key: string | null
          tipo: string
          version: number
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          id?: string
          mime_type: string
          nombre: string
          origen?: Database["public"]["Enums"]["origen_documento"]
          project_id: string
          size_bytes: number
          storage_path: string
          template_key?: string | null
          tipo: string
          version?: number
        }
        Update: {
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          id?: string
          mime_type?: string
          nombre?: string
          origen?: Database["public"]["Enums"]["origen_documento"]
          project_id?: string
          size_bytes?: number
          storage_path?: string
          template_key?: string | null
          tipo?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "documents_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documents_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documents_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "v_project_costs"
            referencedColumns: ["project_id"]
          },
          {
            foreignKeyName: "documents_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "v_project_informe"
            referencedColumns: ["project_id"]
          },
          {
            foreignKeyName: "documents_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "v_project_progress"
            referencedColumns: ["project_id"]
          },
          {
            foreignKeyName: "documents_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "v_projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documents_tipo_fkey"
            columns: ["tipo"]
            isOneToOne: false
            referencedRelation: "document_types"
            referencedColumns: ["code"]
          },
        ]
      }
      invoices: {
        Row: {
          client_id: string
          created_at: string
          created_by: string | null
          estado_pago: Database["public"]["Enums"]["estado_pago"]
          fecha: string | null
          fecha_pago: string | null
          id: string
          notas: string | null
          numero: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          client_id: string
          created_at?: string
          created_by?: string | null
          estado_pago?: Database["public"]["Enums"]["estado_pago"]
          fecha?: string | null
          fecha_pago?: string | null
          id?: string
          notas?: string | null
          numero?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          client_id?: string
          created_at?: string
          created_by?: string | null
          estado_pago?: Database["public"]["Enums"]["estado_pago"]
          fecha?: string | null
          fecha_pago?: string | null
          id?: string
          notas?: string | null
          numero?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "invoices_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "v_client_overview"
            referencedColumns: ["client_id"]
          },
          {
            foreignKeyName: "invoices_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      item_categories: {
        Row: {
          activo: boolean
          code: string
          label: string
          orden: number
        }
        Insert: {
          activo?: boolean
          code: string
          label: string
          orden?: number
        }
        Update: {
          activo?: boolean
          code?: string
          label?: string
          orden?: number
        }
        Relationships: []
      }
      lead_alerts: {
        Row: {
          created_at: string
          id: string
          lead_id: string
          leida: boolean
          mensaje: string
          tipo: string
        }
        Insert: {
          created_at?: string
          id?: string
          lead_id: string
          leida?: boolean
          mensaje: string
          tipo: string
        }
        Update: {
          created_at?: string
          id?: string
          lead_id?: string
          leida?: boolean
          mensaje?: string
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "lead_alerts_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_channels: {
        Row: {
          activo: boolean
          code: string
          label: string
          orden: number
        }
        Insert: {
          activo?: boolean
          code: string
          label: string
          orden?: number
        }
        Update: {
          activo?: boolean
          code?: string
          label?: string
          orden?: number
        }
        Relationships: []
      }
      lead_events: {
        Row: {
          actor: string
          actor_id: string | null
          created_at: string
          detalle: Json
          id: string
          lead_id: string
          tipo: string
        }
        Insert: {
          actor?: string
          actor_id?: string | null
          created_at?: string
          detalle?: Json
          id?: string
          lead_id: string
          tipo: string
        }
        Update: {
          actor?: string
          actor_id?: string | null
          created_at?: string
          detalle?: Json
          id?: string
          lead_id?: string
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "lead_events_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_events_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_llm_usage: {
        Row: {
          created_at: string
          id: string
          latencia_ms: number | null
          lead_id: string | null
          modelo: string
          ok: boolean
          proveedor: string
          tokens_entrada: number
          tokens_salida: number
        }
        Insert: {
          created_at?: string
          id?: string
          latencia_ms?: number | null
          lead_id?: string | null
          modelo: string
          ok?: boolean
          proveedor: string
          tokens_entrada?: number
          tokens_salida?: number
        }
        Update: {
          created_at?: string
          id?: string
          latencia_ms?: number | null
          lead_id?: string | null
          modelo?: string
          ok?: boolean
          proveedor?: string
          tokens_entrada?: number
          tokens_salida?: number
        }
        Relationships: [
          {
            foreignKeyName: "lead_llm_usage_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_messages: {
        Row: {
          autor_id: string | null
          canal: string | null
          contenido: string
          created_at: string
          direccion: string
          id: string
          lead_id: string
          referencia_externa: string | null
        }
        Insert: {
          autor_id?: string | null
          canal?: string | null
          contenido: string
          created_at?: string
          direccion: string
          id?: string
          lead_id: string
          referencia_externa?: string | null
        }
        Update: {
          autor_id?: string | null
          canal?: string | null
          contenido?: string
          created_at?: string
          direccion?: string
          id?: string
          lead_id?: string
          referencia_externa?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "lead_messages_autor_id_fkey"
            columns: ["autor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_messages_canal_fkey"
            columns: ["canal"]
            isOneToOne: false
            referencedRelation: "lead_channels"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "lead_messages_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      leads: {
        Row: {
          asunto: string | null
          canal: string
          client_id: string | null
          convertido_at: string | null
          created_at: string
          created_by: string | null
          deleted_at: string | null
          email: string | null
          empresa: string | null
          etapa: string
          ia: Json
          id: string
          mensaje: string | null
          metadata: Json
          nombre: string
          origen: string | null
          presupuesto: string | null
          proximo_paso: string | null
          proximo_paso_fecha: string | null
          referencia_externa: string | null
          responsable_id: string | null
          resumen: string | null
          rut: string | null
          score: number
          sentimiento: string
          servicio: string
          telefono: string | null
          ultimo_contacto_at: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          asunto?: string | null
          canal?: string
          client_id?: string | null
          convertido_at?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          email?: string | null
          empresa?: string | null
          etapa?: string
          ia?: Json
          id?: string
          mensaje?: string | null
          metadata?: Json
          nombre: string
          origen?: string | null
          presupuesto?: string | null
          proximo_paso?: string | null
          proximo_paso_fecha?: string | null
          referencia_externa?: string | null
          responsable_id?: string | null
          resumen?: string | null
          rut?: string | null
          score?: number
          sentimiento?: string
          servicio?: string
          telefono?: string | null
          ultimo_contacto_at?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          asunto?: string | null
          canal?: string
          client_id?: string | null
          convertido_at?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          email?: string | null
          empresa?: string | null
          etapa?: string
          ia?: Json
          id?: string
          mensaje?: string | null
          metadata?: Json
          nombre?: string
          origen?: string | null
          presupuesto?: string | null
          proximo_paso?: string | null
          proximo_paso_fecha?: string | null
          referencia_externa?: string | null
          responsable_id?: string | null
          resumen?: string | null
          rut?: string | null
          score?: number
          sentimiento?: string
          servicio?: string
          telefono?: string | null
          ultimo_contacto_at?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "leads_canal_fkey"
            columns: ["canal"]
            isOneToOne: false
            referencedRelation: "lead_channels"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "leads_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leads_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "v_client_overview"
            referencedColumns: ["client_id"]
          },
          {
            foreignKeyName: "leads_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leads_responsable_id_fkey"
            columns: ["responsable_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leads_servicio_fkey"
            columns: ["servicio"]
            isOneToOne: false
            referencedRelation: "service_types"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "leads_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      priorities: {
        Row: {
          activo: boolean
          code: string
          label: string
          orden: number
        }
        Insert: {
          activo?: boolean
          code: string
          label: string
          orden?: number
        }
        Update: {
          activo?: boolean
          code?: string
          label?: string
          orden?: number
        }
        Relationships: []
      }
      profiles: {
        Row: {
          activo: boolean
          created_at: string
          email: string
          id: string
          nombre: string | null
          role: Database["public"]["Enums"]["app_role"]
          updated_at: string
        }
        Insert: {
          activo?: boolean
          created_at?: string
          email: string
          id: string
          nombre?: string | null
          role?: Database["public"]["Enums"]["app_role"]
          updated_at?: string
        }
        Update: {
          activo?: boolean
          created_at?: string
          email?: string
          id?: string
          nombre?: string | null
          role?: Database["public"]["Enums"]["app_role"]
          updated_at?: string
        }
        Relationships: []
      }
      project_events: {
        Row: {
          actor_id: string | null
          created_at: string
          detalle: Json
          id: number
          project_id: string
          tipo: string
        }
        Insert: {
          actor_id?: string | null
          created_at?: string
          detalle?: Json
          id?: never
          project_id: string
          tipo: string
        }
        Update: {
          actor_id?: string | null
          created_at?: string
          detalle?: Json
          id?: never
          project_id?: string
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_events_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_events_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_events_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "v_project_costs"
            referencedColumns: ["project_id"]
          },
          {
            foreignKeyName: "project_events_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "v_project_informe"
            referencedColumns: ["project_id"]
          },
          {
            foreignKeyName: "project_events_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "v_project_progress"
            referencedColumns: ["project_id"]
          },
          {
            foreignKeyName: "project_events_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "v_projects"
            referencedColumns: ["id"]
          },
        ]
      }
      project_items: {
        Row: {
          avance_pct: number
          cantidad: number
          cantidad_devuelta: number | null
          cantidad_real: number | null
          cantidad_recibida: number | null
          categoria: string
          clave_externa: string | null
          codigo: string | null
          comprobante: string | null
          costo_real: number | null
          costo_unitario: number
          created_at: string
          created_by: string | null
          cuenta_avance: boolean
          descripcion: string
          factura_proveedor: string | null
          fecha: string | null
          fecha_fin_prog: string | null
          fecha_fin_real: string | null
          fecha_inicio_prog: string | null
          fecha_inicio_real: string | null
          id: string
          notas: string | null
          origen: string
          phase_id: string | null
          project_id: string
          proveedor: string | null
          unidad: string
          updated_at: string
          updated_by: string | null
          valor: number | null
        }
        Insert: {
          avance_pct?: number
          cantidad: number
          cantidad_devuelta?: number | null
          cantidad_real?: number | null
          cantidad_recibida?: number | null
          categoria?: string
          clave_externa?: string | null
          codigo?: string | null
          comprobante?: string | null
          costo_real?: number | null
          costo_unitario: number
          created_at?: string
          created_by?: string | null
          cuenta_avance?: boolean
          descripcion: string
          factura_proveedor?: string | null
          fecha?: string | null
          fecha_fin_prog?: string | null
          fecha_fin_real?: string | null
          fecha_inicio_prog?: string | null
          fecha_inicio_real?: string | null
          id?: string
          notas?: string | null
          origen?: string
          phase_id?: string | null
          project_id: string
          proveedor?: string | null
          unidad?: string
          updated_at?: string
          updated_by?: string | null
          valor?: number | null
        }
        Update: {
          avance_pct?: number
          cantidad?: number
          cantidad_devuelta?: number | null
          cantidad_real?: number | null
          cantidad_recibida?: number | null
          categoria?: string
          clave_externa?: string | null
          codigo?: string | null
          comprobante?: string | null
          costo_real?: number | null
          costo_unitario?: number
          created_at?: string
          created_by?: string | null
          cuenta_avance?: boolean
          descripcion?: string
          factura_proveedor?: string | null
          fecha?: string | null
          fecha_fin_prog?: string | null
          fecha_fin_real?: string | null
          fecha_inicio_prog?: string | null
          fecha_inicio_real?: string | null
          id?: string
          notas?: string | null
          origen?: string
          phase_id?: string | null
          project_id?: string
          proveedor?: string | null
          unidad?: string
          updated_at?: string
          updated_by?: string | null
          valor?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "project_items_categoria_fkey"
            columns: ["categoria"]
            isOneToOne: false
            referencedRelation: "item_categories"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "project_items_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_items_phase_fk"
            columns: ["phase_id", "project_id"]
            isOneToOne: false
            referencedRelation: "project_phases"
            referencedColumns: ["id", "project_id"]
          },
          {
            foreignKeyName: "project_items_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_items_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "v_project_costs"
            referencedColumns: ["project_id"]
          },
          {
            foreignKeyName: "project_items_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "v_project_informe"
            referencedColumns: ["project_id"]
          },
          {
            foreignKeyName: "project_items_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "v_project_progress"
            referencedColumns: ["project_id"]
          },
          {
            foreignKeyName: "project_items_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "v_projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_items_unidad_fkey"
            columns: ["unidad"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "project_items_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      project_phases: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          nombre: string
          orden: number
          project_id: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          nombre: string
          orden?: number
          project_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          nombre?: string
          orden?: number
          project_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "project_phases_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_phases_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_phases_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "v_project_costs"
            referencedColumns: ["project_id"]
          },
          {
            foreignKeyName: "project_phases_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "v_project_informe"
            referencedColumns: ["project_id"]
          },
          {
            foreignKeyName: "project_phases_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "v_project_progress"
            referencedColumns: ["project_id"]
          },
          {
            foreignKeyName: "project_phases_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "v_projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_phases_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      project_updates: {
        Row: {
          created_at: string
          created_by: string | null
          detalle: string | null
          esperando_a: string | null
          esperando_motivo: string | null
          estado_despues: Database["public"]["Enums"]["estado_ejecucion"] | null
          fecha: string
          fecha_original: string | null
          id: string
          project_id: string
          proximo_paso: string | null
          proximo_paso_fecha: string | null
          resumen: string
          traspaso_a: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          detalle?: string | null
          esperando_a?: string | null
          esperando_motivo?: string | null
          estado_despues?:
            | Database["public"]["Enums"]["estado_ejecucion"]
            | null
          fecha?: string
          fecha_original?: string | null
          id?: string
          project_id: string
          proximo_paso?: string | null
          proximo_paso_fecha?: string | null
          resumen: string
          traspaso_a?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          detalle?: string | null
          esperando_a?: string | null
          esperando_motivo?: string | null
          estado_despues?:
            | Database["public"]["Enums"]["estado_ejecucion"]
            | null
          fecha?: string
          fecha_original?: string | null
          id?: string
          project_id?: string
          proximo_paso?: string | null
          proximo_paso_fecha?: string | null
          resumen?: string
          traspaso_a?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "project_updates_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_updates_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_updates_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "v_project_costs"
            referencedColumns: ["project_id"]
          },
          {
            foreignKeyName: "project_updates_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "v_project_informe"
            referencedColumns: ["project_id"]
          },
          {
            foreignKeyName: "project_updates_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "v_project_progress"
            referencedColumns: ["project_id"]
          },
          {
            foreignKeyName: "project_updates_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "v_projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_updates_traspaso_a_fkey"
            columns: ["traspaso_a"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      projects: {
        Row: {
          anio: number
          client_id: string
          codigo: string
          codigo_externo: string | null
          cotizacion_fecha: string | null
          cotizacion_nro: string | null
          created_at: string
          created_by: string | null
          deleted_at: string | null
          descripcion: string | null
          esperando_a: string | null
          esperando_motivo: string | null
          estado_ejecucion: Database["public"]["Enums"]["estado_ejecucion"]
          id: string
          invoice_id: string | null
          iva: number | null
          last_activity_at: string | null
          monto_manual: boolean
          nombre: string
          observaciones: string | null
          override_cotizacion: Database["public"]["Enums"]["estado_doc"] | null
          override_oc: Database["public"]["Enums"]["estado_doc"] | null
          override_probe: Database["public"]["Enums"]["estado_doc"] | null
          plazo_oc_dias: number
          prioridad: string
          probe_nro: string | null
          proximo_paso: string | null
          proximo_paso_fecha: string | null
          purchase_order_id: string | null
          responsable_id: string | null
          tipo_servicio: string
          updated_at: string
          updated_by: string | null
          valor_neto: number | null
          valor_total: number | null
        }
        Insert: {
          anio: number
          client_id: string
          codigo: string
          codigo_externo?: string | null
          cotizacion_fecha?: string | null
          cotizacion_nro?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          descripcion?: string | null
          esperando_a?: string | null
          esperando_motivo?: string | null
          estado_ejecucion?: Database["public"]["Enums"]["estado_ejecucion"]
          id?: string
          invoice_id?: string | null
          iva?: number | null
          last_activity_at?: string | null
          monto_manual?: boolean
          nombre: string
          observaciones?: string | null
          override_cotizacion?: Database["public"]["Enums"]["estado_doc"] | null
          override_oc?: Database["public"]["Enums"]["estado_doc"] | null
          override_probe?: Database["public"]["Enums"]["estado_doc"] | null
          plazo_oc_dias: number
          prioridad?: string
          probe_nro?: string | null
          proximo_paso?: string | null
          proximo_paso_fecha?: string | null
          purchase_order_id?: string | null
          responsable_id?: string | null
          tipo_servicio?: string
          updated_at?: string
          updated_by?: string | null
          valor_neto?: number | null
          valor_total?: number | null
        }
        Update: {
          anio?: number
          client_id?: string
          codigo?: string
          codigo_externo?: string | null
          cotizacion_fecha?: string | null
          cotizacion_nro?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          descripcion?: string | null
          esperando_a?: string | null
          esperando_motivo?: string | null
          estado_ejecucion?: Database["public"]["Enums"]["estado_ejecucion"]
          id?: string
          invoice_id?: string | null
          iva?: number | null
          last_activity_at?: string | null
          monto_manual?: boolean
          nombre?: string
          observaciones?: string | null
          override_cotizacion?: Database["public"]["Enums"]["estado_doc"] | null
          override_oc?: Database["public"]["Enums"]["estado_doc"] | null
          override_probe?: Database["public"]["Enums"]["estado_doc"] | null
          plazo_oc_dias?: number
          prioridad?: string
          probe_nro?: string | null
          proximo_paso?: string | null
          proximo_paso_fecha?: string | null
          purchase_order_id?: string | null
          responsable_id?: string | null
          tipo_servicio?: string
          updated_at?: string
          updated_by?: string | null
          valor_neto?: number | null
          valor_total?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "projects_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "projects_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "v_client_overview"
            referencedColumns: ["client_id"]
          },
          {
            foreignKeyName: "projects_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "projects_invoice_fk"
            columns: ["invoice_id", "client_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id", "client_id"]
          },
          {
            foreignKeyName: "projects_oc_fk"
            columns: ["purchase_order_id", "client_id"]
            isOneToOne: false
            referencedRelation: "purchase_orders"
            referencedColumns: ["id", "client_id"]
          },
          {
            foreignKeyName: "projects_prioridad_fkey"
            columns: ["prioridad"]
            isOneToOne: false
            referencedRelation: "priorities"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "projects_responsable_id_fkey"
            columns: ["responsable_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "projects_tipo_servicio_fkey"
            columns: ["tipo_servicio"]
            isOneToOne: false
            referencedRelation: "service_types"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "projects_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      purchase_orders: {
        Row: {
          client_id: string
          created_at: string
          created_by: string | null
          fecha: string | null
          id: string
          notas: string | null
          numero: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          client_id: string
          created_at?: string
          created_by?: string | null
          fecha?: string | null
          id?: string
          notas?: string | null
          numero: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          client_id?: string
          created_at?: string
          created_by?: string | null
          fecha?: string | null
          id?: string
          notas?: string | null
          numero?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "purchase_orders_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_orders_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "v_client_overview"
            referencedColumns: ["client_id"]
          },
          {
            foreignKeyName: "purchase_orders_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_orders_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      service_types: {
        Row: {
          activo: boolean
          code: string
          label: string
          orden: number
        }
        Insert: {
          activo?: boolean
          code: string
          label: string
          orden?: number
        }
        Update: {
          activo?: boolean
          code?: string
          label?: string
          orden?: number
        }
        Relationships: []
      }
      status_catalog: {
        Row: {
          codigo: string
          etiqueta: string
          grupo: string
          orden: number
          tono: string
        }
        Insert: {
          codigo: string
          etiqueta: string
          grupo: string
          orden?: number
          tono?: string
        }
        Update: {
          codigo?: string
          etiqueta?: string
          grupo?: string
          orden?: number
          tono?: string
        }
        Relationships: []
      }
      units: {
        Row: {
          activo: boolean
          code: string
          label: string
          orden: number
        }
        Insert: {
          activo?: boolean
          code: string
          label: string
          orden?: number
        }
        Update: {
          activo?: boolean
          code?: string
          label?: string
          orden?: number
        }
        Relationships: []
      }
      store_orders: {
        Row: {
          cliente_email: string
          cliente_empresa: string | null
          cliente_nombre: string
          cliente_rut: string | null
          cliente_telefono: string | null
          codigo: string
          created_at: string
          estado_pago: string
          id: string
          items: Json
          lead_id: string | null
          metodo_pago: string
          notas: string | null
          total_clp: number
          updated_at: string
        }
        Insert: {
          cliente_email: string
          cliente_empresa?: string | null
          cliente_nombre: string
          cliente_rut?: string | null
          cliente_telefono?: string | null
          codigo: string
          created_at?: string
          estado_pago?: string
          id?: string
          items?: Json
          lead_id?: string | null
          metodo_pago?: string
          notas?: string | null
          total_clp: number
          updated_at?: string
        }
        Update: {
          cliente_email?: string
          cliente_empresa?: string | null
          cliente_nombre?: string
          cliente_rut?: string | null
          cliente_telefono?: string | null
          codigo?: string
          created_at?: string
          estado_pago?: string
          id?: string
          items?: Json
          lead_id?: string | null
          metodo_pago?: string
          notas?: string | null
          total_clp?: number
          updated_at?: string
        }
        Relationships: []
      }
      store_products: {
        Row: {
          categoria: string
          created_at: string
          created_by: string | null
          deleted_at: string | null
          descripcion_en: string
          descripcion_es: string
          destacado: boolean
          en_stock: boolean
          especificaciones_en: string[]
          especificaciones_es: string[]
          estado: string
          garantia_dias: number
          id: string
          imagen_principal: string
          imagenes: Json
          orden: number
          precio_clp: number
          sku: string
          slug: string
          stock: number
          subtitulo_en: string
          subtitulo_es: string
          titulo_en: string
          titulo_es: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          categoria: string
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          descripcion_en?: string
          descripcion_es?: string
          destacado?: boolean
          en_stock?: boolean
          especificaciones_en?: string[]
          especificaciones_es?: string[]
          estado?: string
          garantia_dias?: number
          id?: string
          imagen_principal?: string
          imagenes?: Json
          orden?: number
          precio_clp: number
          sku: string
          slug: string
          stock?: number
          subtitulo_en?: string
          subtitulo_es?: string
          titulo_en?: string
          titulo_es: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          categoria?: string
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          descripcion_en?: string
          descripcion_es?: string
          destacado?: boolean
          en_stock?: boolean
          especificaciones_en?: string[]
          especificaciones_es?: string[]
          estado?: string
          garantia_dias?: number
          id?: string
          imagen_principal?: string
          imagenes?: Json
          orden?: number
          precio_clp?: number
          sku?: string
          slug?: string
          stock?: number
          subtitulo_en?: string
          subtitulo_es?: string
          titulo_en?: string
          titulo_es?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
    }
    Views: {
      v_client_overview: {
        Row: {
          activo: boolean | null
          client_id: string | null
          monto_por_cobrar: number | null
          nombre: string | null
          pasos_vencidos: number | null
          proyectos: number | null
          proyectos_abiertos: number | null
          ultima_actividad: string | null
          valor_total: number | null
        }
        Relationships: []
      }
      v_items_avance: {
        Row: {
          avance_pct: number | null
          created_at: string | null
          descripcion: string | null
          id: string | null
          phase_id: string | null
          project_id: string | null
        }
        Insert: {
          avance_pct?: number | null
          created_at?: string | null
          descripcion?: string | null
          id?: string | null
          phase_id?: string | null
          project_id?: string | null
        }
        Update: {
          avance_pct?: number | null
          created_at?: string | null
          descripcion?: string | null
          id?: string | null
          phase_id?: string | null
          project_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "project_items_phase_fk"
            columns: ["phase_id", "project_id"]
            isOneToOne: false
            referencedRelation: "project_phases"
            referencedColumns: ["id", "project_id"]
          },
          {
            foreignKeyName: "project_items_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_items_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "v_project_costs"
            referencedColumns: ["project_id"]
          },
          {
            foreignKeyName: "project_items_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "v_project_informe"
            referencedColumns: ["project_id"]
          },
          {
            foreignKeyName: "project_items_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "v_project_progress"
            referencedColumns: ["project_id"]
          },
          {
            foreignKeyName: "project_items_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "v_projects"
            referencedColumns: ["id"]
          },
        ]
      }
      v_phase_progress: {
        Row: {
          avance_pct: number | null
          items: number | null
          nombre: string | null
          orden: number | null
          phase_id: string | null
          project_id: string | null
        }
        Relationships: []
      }
      v_project_costs: {
        Row: {
          client_id: string | null
          codigo: string | null
          costo_total: number | null
          items: number | null
          margen_pct: number | null
          project_id: string | null
          utilidad_estimada: number | null
          valor_neto: number | null
        }
        Relationships: [
          {
            foreignKeyName: "projects_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "projects_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "v_client_overview"
            referencedColumns: ["client_id"]
          },
        ]
      }
      v_project_informe: {
        Row: {
          actividades: number | null
          actividades_atrasadas: number | null
          actividades_terminadas: number | null
          costo_previsto: number | null
          costo_real: number | null
          desviacion: number | null
          gastos_sin_comprobante: number | null
          items: number | null
          mo_sin_horas_reales: number | null
          previsto_gastos: number | null
          previsto_mano_obra: number | null
          previsto_materiales: number | null
          project_id: string | null
          real_gastos: number | null
          real_mano_obra: number | null
          real_materiales: number | null
        }
        Relationships: []
      }
      v_project_progress: {
        Row: {
          avance_pct: number | null
          etapas: number | null
          items: number | null
          project_id: string | null
        }
        Relationships: []
      }
      v_projects: {
        Row: {
          anio: number | null
          client_id: string | null
          cliente_nombre: string | null
          codigo: string | null
          cotizacion_fecha: string | null
          cotizacion_nro: string | null
          created_at: string | null
          descripcion: string | null
          dias_sin_oc: number | null
          esperando_a: string | null
          esperando_motivo: string | null
          est_cotizacion: string | null
          est_facturacion: string | null
          est_oc: string | null
          est_pago: string | null
          est_probe: string | null
          estado_ejecucion:
            | Database["public"]["Enums"]["estado_ejecucion"]
            | null
          estado_general: string | null
          factura_numero: string | null
          hoy: string | null
          id: string | null
          invoice_id: string | null
          iva: number | null
          monto_por_cobrar: number | null
          nombre: string | null
          observaciones: string | null
          oc_numero: string | null
          plazo_oc_dias: number | null
          prioridad: string | null
          probe_nro: string | null
          proximo_paso: string | null
          proximo_paso_fecha: string | null
          proximo_paso_vencido: boolean | null
          purchase_order_id: string | null
          responsable_id: string | null
          responsable_nombre: string | null
          tipo_servicio: string | null
          ultima_actividad: string | null
          ultimo_seguimiento: string | null
          ultimo_seguimiento_fecha: string | null
          updated_at: string | null
          valor_neto: number | null
          valor_total: number | null
        }
        Relationships: [
          {
            foreignKeyName: "projects_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "projects_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "v_client_overview"
            referencedColumns: ["client_id"]
          },
          {
            foreignKeyName: "projects_invoice_fk"
            columns: ["invoice_id", "client_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id", "client_id"]
          },
          {
            foreignKeyName: "projects_oc_fk"
            columns: ["purchase_order_id", "client_id"]
            isOneToOne: false
            referencedRelation: "purchase_orders"
            referencedColumns: ["id", "client_id"]
          },
          {
            foreignKeyName: "projects_prioridad_fkey"
            columns: ["prioridad"]
            isOneToOne: false
            referencedRelation: "priorities"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "projects_responsable_id_fkey"
            columns: ["responsable_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "projects_tipo_servicio_fkey"
            columns: ["tipo_servicio"]
            isOneToOne: false
            referencedRelation: "service_types"
            referencedColumns: ["code"]
          },
        ]
      }
    }
    Functions: {
      aplicar_informe_site: {
        Args: { p_payload: Json; p_project_id: string }
        Returns: Json
      }
      convertir_lead_a_cliente: { Args: { p_lead_id: string }; Returns: string }
    }
    Enums: {
      app_role: "admin" | "operaciones" | "administracion" | "lectura"
      estado_doc: "ok" | "pendiente" | "na"
      estado_ejecucion:
        | "pendiente"
        | "en_ejecucion"
        | "ejecutado"
        | "suspendido"
        | "na"
      estado_pago: "pendiente" | "pagado"
      origen_documento: "subido" | "generado"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "operaciones", "administracion", "lectura"],
      estado_doc: ["ok", "pendiente", "na"],
      estado_ejecucion: [
        "pendiente",
        "en_ejecucion",
        "ejecutado",
        "suspendido",
        "na",
      ],
      estado_pago: ["pendiente", "pagado"],
      origen_documento: ["subido", "generado"],
    },
  },
} as const
