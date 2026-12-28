import { defineCloudflareConfig } from "@opennextjs/cloudflare";

// App 100% dinámica y autenticada: sin caché incremental (evita crear R2).
export default defineCloudflareConfig();
