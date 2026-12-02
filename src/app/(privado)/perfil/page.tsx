import { PageHeader } from "@/components/app-chrome";
import { requireUser } from "@/lib/access";
import { AppearanceForm, PersonalDetailsForm, SecurityForm } from "./profile-forms";
import styles from "./profile.module.css";

const roleLabels = { SUPER_ADMIN: "Superadministrador", ADMIN: "Administrador", USER: "Usuario" } as const;

export default async function Profile() {
  const actor = await requireUser();
  const initials = actor.name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join("").toUpperCase();
  const roles = actor.roles.map(({ role }) => roleLabels[role.name]);
  const theme = actor.theme === "dark" || actor.theme === "light" ? actor.theme : "system";

  return <>
    <PageHeader><div><small>Inicio / Mi cuenta</small><h1>Mi cuenta</h1></div></PageHeader>
    <div className={styles.profile}>
      <header className={styles.identity}>
        <span className={`avatar ${styles.avatar}`} aria-hidden="true">{initials}</span>
        <div>
          <h2>{actor.name}</h2>
          <div className={styles.roles} aria-label="Roles de la cuenta">
            {roles.map(role => <span key={role} className="badge info">{role}</span>)}
          </div>
        </div>
      </header>
      <div className={styles.sections}>
        <section className={`card section-card ${styles.section}`} aria-labelledby="profile-personal-title">
          <h3 id="profile-personal-title">Datos personales</h3>
          <PersonalDetailsForm name={actor.name} email={actor.email}/>
        </section>
        <section className={`card section-card ${styles.section}`} aria-labelledby="profile-appearance-title">
          <h3 id="profile-appearance-title">Apariencia</h3>
          <AppearanceForm theme={theme}/>
        </section>
        <SecurityForm/>
      </div>
    </div>
  </>;
}
