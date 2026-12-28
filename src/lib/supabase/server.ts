import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { getSupabaseEnv } from "./env";
import type { Database } from "@/lib/database.types";

// Cliente para Server Components, Server Actions y Route Handlers (sesión del usuario, respeta RLS).
export async function createClient() {
  const { url, publishableKey } = getSupabaseEnv();
  const cookieStore = await cookies();

  return createServerClient<Database>(url, publishableKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(list) {
        try {
          for (const { name, value, options } of list) cookieStore.set(name, value, options);
        } catch {
          // Se invoca desde un Server Component (solo lectura): el middleware refresca la sesión.
        }
      },
    },
  });
}
