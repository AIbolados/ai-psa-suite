import Link from "next/link";
import { redirect } from "next/navigation";
import { getSessionProfile } from "@/lib/auth";
import { getCatalogs } from "@/lib/catalogs";
import { getCanales } from "@/lib/leads/catalogos";
import { getResponsables } from "@/lib/people";
import { crearLead } from "../actions";
import { LEAD_VACIO, LeadForm } from "../lead-form";

export const metadata = { title: "Nuevo lead" };

export default async function NuevoLeadPage() {
  const { canWrite } = await getSessionProfile();
  if (!canWrite) redirect("/leads");
  const [{ serviceTypes }, canales, responsables] = await Promise.all([getCatalogs(), getCanales(), getResponsables()]);

  return (
    <div className="space-y-6">
      <header>
        <Link href="/leads" className="text-sm text-brand-text hover:underline">← Leads</Link>
        <h1 className="mt-1 text-2xl font-semibold">Nuevo lead</h1>
      </header>
      <LeadForm
        action={crearLead}
        lead={LEAD_VACIO}
        canales={canales.filter((c) => c.activo)}
        servicios={serviceTypes.filter((s) => s.activo)}
        responsables={responsables}
        etiquetaBoton="Crear lead"
      />
    </div>
  );
}
