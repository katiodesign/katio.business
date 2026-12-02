import { PageHeader } from "@/components/app-chrome";
import AgendaSettingsNav from "@/components/agenda-settings-nav";
import { requirePermission } from "@/lib/access";
import { getGeneralSettings } from "@/lib/app-settings";
import { saveAlertPreferences } from "@/lib/settings-actions";

export default async function Alerts() {
  const actor = await requirePermission("settings.manage");
  const settings = await getGeneralSettings();
  return <>
    <PageHeader><div><small>Configuración / Alertas</small><h1>Alertas</h1></div></PageHeader>
    <AgendaSettingsNav current="/configuracion/alertas" roles={actor.roles.map(({ role }) => role)} />
    <form action={saveAlertPreferences} className="card form-card stack">
      <h2>Alertas del sistema</h2>
      <div className="form-grid">
        <label>Entregas próximas (días de anticipación)
          <input type="number" name="workAlertDays" min="0" max="90" defaultValue={settings.workAlertDays} required/>
        </label>
        <label>Cobros próximos (días de anticipación)
          <input type="number" name="subscriptionAlertDays" min="0" max="90" defaultValue={settings.subscriptionAlertDays} required/>
        </label>
        <label>Cotizaciones enviadas sin respuesta (días)
          <input type="number" name="quoteAlertDays" min="1" max="90" defaultValue={settings.quoteAlertDays} required/>
        </label>
      </div>
      <p className="muted">Los recordatorios de reuniones y eventos se ajustan desde cada evento en Trabajos.</p>
      <div className="form-actions"><button className="button primary">Guardar preferencias</button></div>
    </form>
  </>;
}
