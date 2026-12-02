import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { forbidden } from "next/navigation";
import { PageHeader } from "@/components/app-chrome";
import { requireUser } from "@/lib/access";
import { canOpenNavigationLink, canOpenSettings, settingsGroups } from "@/lib/navigation";
import styles from "@/components/agenda-settings.module.css";

export default async function Settings() {
  const actor = await requireUser();
  const roles = actor.roles.map(({ role }) => role);
  if (!canOpenSettings(roles)) forbidden();

  return <>
    <PageHeader><div><small>Inicio / Configuración</small><h1>Configuración</h1></div></PageHeader>
    <div className={styles.settingsGrid}>
      {settingsGroups.map(group => {
        const links = group.links.filter(link => canOpenNavigationLink(roles, link));
        return links.length > 0 && <section className="card section-card" key={group.name}>
          <h2>{group.name}</h2>
          <ul className={styles.settingsList}>{links.map(link => <li key={link.href}>
            <Link href={link.href}>{link.name}<ChevronRight size={16} aria-hidden="true" /></Link>
          </li>)}</ul>
        </section>;
      })}
    </div>
  </>;
}
