import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { agendaSettings, canOpenNavigationLink, type NavigationRole } from "@/lib/navigation";
import { canAccess } from "@/lib/permissions";
import styles from "./agenda-settings.module.css";

export default function AgendaSettingsNav({ current, roles }: {
  current: (typeof agendaSettings)[number]["href"];
  roles: NavigationRole[];
}) {
  return <div className={styles.navigation}>
    <nav className="filter-chips" aria-label="Ajustes de agenda">
      {agendaSettings.filter(link => canOpenNavigationLink(roles, link)).map(link => {
        const active = link.href === current;
        return <Link key={link.href} href={link.href} className={`chip ${active ? "active" : ""}`}
          aria-current={active ? "page" : undefined}>{link.name}</Link>;
      })}
    </nav>
    {canAccess(roles, "work.read") && <Link className={styles.back} href="/trabajos">
      <ArrowLeft size={16} aria-hidden="true" /> Volver a Trabajos
    </Link>}
  </div>;
}
