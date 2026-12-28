import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

// /api/leads/ingest y /api/tienda/pedidos validan su propio secreto y fallan cerrados.
// /api/tienda/catalogo es lectura pública cacheada solo de productos publicados.
const PUBLIC_PATHS = [
  "/login",
  "/establecer-clave",
  "/auth/salir",
  "/api/leads/ingest",
  "/api/tienda/catalogo",
  "/api/tienda/pedidos",
];

export async function middleware(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  // Falla cerrada: sin configuración no se sirve nada (el template original dejaba pasar).
  if (!url || !publishableKey) {
    return new NextResponse("Servicio no configurado", { status: 503 });
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient(url, publishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(list) {
        for (const { name, value } of list) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of list) response.cookies.set(name, value, options);
      },
    },
  });

  // getUser() valida el JWT contra Supabase Auth (getSession() solo lee la cookie y no es confiable).
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { pathname } = request.nextUrl;
  const isPublic = PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));

  if (!user && !isPublic) {
    const loginUrl = new URL("/login", request.url);
    if (pathname !== "/") loginUrl.searchParams.set("next", pathname + request.nextUrl.search);
    return NextResponse.redirect(loginUrl);
  }
  // Solo el login redirige si ya hay sesión; /establecer-clave debe poder abrirse con la sesión del enlace.
  if (user && (pathname === "/login" || pathname.startsWith("/login/"))) {
    return NextResponse.redirect(new URL("/", request.url));
  }

  return response;
}

export const config = {
  // Incluye /api: todo requiere sesión salvo /login y los estáticos.
  matcher: ["/((?!_next/static|_next/image|brand/|favicon.ico).*)"],
};
