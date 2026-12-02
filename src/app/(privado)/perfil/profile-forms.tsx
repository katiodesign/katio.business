"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { ChevronDown, LockKeyhole, Monitor, Moon, Sun } from "lucide-react";
import { changeMyPassword, updateMyName, updatePreferences, type ProfileFormState } from "@/lib/profile-actions";
import styles from "./profile.module.css";

const initialState: ProfileFormState = {};

function FormMessage({ state }: { state: ProfileFormState }) {
  return <>
    {state.success && <p className={styles.success} role="status">{state.success}</p>}
    {state.error && <p className="error" role="alert">{state.error}</p>}
  </>;
}

function FieldError({ id, message }: { id: string; message?: string }) {
  return message ? <p id={id} className="error" role="alert">{message}</p> : null;
}

export function PersonalDetailsForm({ name, email }: { name: string; email: string }) {
  const [state, action, pending] = useActionState(updateMyName, initialState);
  const [draft, setDraft] = useState(name);
  const error = state.fields?.name;

  return <form className={styles.form} action={action}>
    <label>Nombre visible
      <input name="name" autoComplete="name" value={draft} onChange={event => setDraft(event.target.value)}
        minLength={2} maxLength={180} required aria-invalid={!!error} aria-describedby={error ? "profile-name-error" : undefined}/>
    </label>
    <FieldError id="profile-name-error" message={error}/>
    <dl className={styles.metadata}><dt>Correo electrónico</dt><dd>{email}</dd></dl>
    <div className={styles.formActions}>
      <button className="button primary" disabled={pending || draft.trim() === name}>{pending ? "Guardando…" : "Guardar nombre"}</button>
      <FormMessage state={state}/>
    </div>
  </form>;
}

const themes = [
  { value: "system", label: "Sistema", icon: Monitor },
  { value: "light", label: "Claro", icon: Sun },
  { value: "dark", label: "Oscuro", icon: Moon },
] as const;
type Theme = typeof themes[number]["value"];

export function AppearanceForm({ theme }: { theme: Theme }) {
  const [state, action, pending] = useActionState(updatePreferences, initialState);
  const [selected, setSelected] = useState(theme);
  const error = state.fields?.theme;

  return <form className={styles.form} action={action}>
    <fieldset className={styles.themeFieldset} aria-describedby={error ? "profile-theme-error" : undefined}>
      <legend className="sr-only">Tema de la interfaz</legend>
      <div className={styles.themeOptions}>
        {themes.map(({ value, label, icon: Icon }) => <label key={value} className={styles.themeOption}>
          <input type="radio" name="theme" value={value} checked={selected === value}
            onChange={() => setSelected(value)}/>
          <Icon size={21} aria-hidden="true"/>
          <span>{label}</span>
        </label>)}
      </div>
    </fieldset>
    <FieldError id="profile-theme-error" message={error}/>
    <div className={styles.formActions}>
      <button className="button primary" disabled={pending || selected === theme}>{pending ? "Guardando…" : "Guardar apariencia"}</button>
      <FormMessage state={state}/>
    </div>
  </form>;
}

const passwordFields = [
  { name: "current", label: "Contraseña actual", autoComplete: "current-password" },
  { name: "next", label: "Nueva contraseña", autoComplete: "new-password" },
  { name: "confirm", label: "Confirmar nueva contraseña", autoComplete: "new-password" },
] as const;

export function SecurityForm() {
  const [state, action, pending] = useActionState(changeMyPassword, initialState);
  const [passwords, setPasswords] = useState({ current: "", next: "", confirm: "" });
  const details = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    function openFromLink() {
      if (window.location.hash === "#seguridad" && details.current) details.current.open = true;
    }
    openFromLink();
    window.addEventListener("hashchange", openFromLink);
    return () => window.removeEventListener("hashchange", openFromLink);
  }, []);

  return <details ref={details} id="seguridad" className={`card section-card ${styles.security}`}>
    <summary className={styles.securitySummary}>
      <LockKeyhole size={20} aria-hidden="true"/>
      <span><strong>Seguridad</strong><small>Cambiar contraseña</small></span>
      <ChevronDown size={19} className={styles.chevron} aria-hidden="true"/>
    </summary>
    <form className={styles.form} action={action}>
      <div className={styles.passwordFields}>
        {passwordFields.map(field => {
          const error = state.fields?.[field.name];
          const errorId = `profile-password-${field.name}-error`;
          const description = [field.name === "next" ? "profile-password-hint" : "", error ? errorId : ""].filter(Boolean).join(" ");
          return <div key={field.name}>
            <label>{field.label}
              <input type="password" name={field.name} autoComplete={field.autoComplete}
                minLength={field.name === "current" ? undefined : 14} maxLength={field.name === "current" ? undefined : 128}
                value={passwords[field.name]} onChange={event => setPasswords(previous => ({ ...previous, [field.name]: event.target.value }))}
                required aria-invalid={!!error} aria-describedby={description || undefined}/>
            </label>
            {field.name === "next" && <p className="muted" id="profile-password-hint">Mínimo 14 caracteres.</p>}
            <FieldError id={errorId} message={error}/>
          </div>;
        })}
      </div>
      <div className={styles.formActions}>
        <button className="button primary" disabled={pending}>{pending ? "Actualizando…" : "Cambiar contraseña y cerrar sesión"}</button>
        <FormMessage state={state}/>
      </div>
    </form>
  </details>;
}
