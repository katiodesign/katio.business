import { Check } from "lucide-react";
import styles from "./work-detail-drawer.module.css";

const calendarPalette = [
  { value: "#4a72ff", label: "Azul" },
  { value: "#8254e8", label: "Violeta" },
  { value: "#d54789", label: "Rosa" },
  { value: "#e64b55", label: "Rojo" },
  { value: "#d98627", label: "Naranja" },
  { value: "#479954", label: "Verde" },
  { value: "#1b9a9c", label: "Turquesa" },
];

export default function CalendarColorOptions({ color, calendarColor, disabled, onChange }: {
  color?: string | null;
  calendarColor?: string | null;
  disabled?: boolean;
  onChange?: (color: string | null) => void;
}) {
  const currentColor = color?.toLowerCase() ?? null;
  const defaultColor = calendarColor?.toLowerCase() || "#4a72ff";
  const palette = [...calendarPalette];
  if (!palette.some(color => color.value === defaultColor)) palette.unshift({ value: defaultColor, label: "Color del calendario" });
  if (currentColor && !palette.some(color => color.value === currentColor)) palette.push({ value: currentColor, label: "Color personalizado actual" });

  return onChange ? <div role="group" aria-label="Color en el calendario" className={styles.colorOptions}>
        {palette.map(color => {
          const selected = (currentColor ?? defaultColor) === color.value;
          return <button type="button" key={color.value} className={`${styles.swatch} ${styles.colorOption}`}
            style={{ backgroundColor: color.value }} title={color.label} aria-label={color.label} aria-pressed={selected}
            disabled={disabled} onClick={() => onChange(color.value === defaultColor ? null : color.value)}>
            {selected && <Check size={15} aria-hidden="true" />}
          </button>;
        })}
      </div> : <div role="img" aria-label={currentColor ? "Color personalizado" : "Color del calendario"}
        className={`${styles.swatch} ${styles.colorOption}`} style={{ backgroundColor: currentColor || defaultColor }}><Check size={15} aria-hidden="true" /></div>;
}
