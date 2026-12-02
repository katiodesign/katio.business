"use client";

import type { FinancialCalendarReminder } from "@/lib/financial-calendar";
import FinancialCalendarReminders from "./financial-calendar-reminders";
import WorkCalendarContainer, { type WorkCalendarContainerProps } from "./work-calendar-container";

export type WorkCalendarWithFinancialRemindersProps = WorkCalendarContainerProps & {
  /** The caller supplies authorized reminders for the selected period. */
  financialReminders?: readonly FinancialCalendarReminder[];
};

/** Keeps contract reminders read-only; the caller owns their range and permissions. */
export default function WorkCalendarWithFinancialReminders({ financialReminders, ...calendarProps }: WorkCalendarWithFinancialRemindersProps) {
  return <>
    {financialReminders !== undefined && <section aria-label="Recordatorios financieros">
      <h2>Recordatorios de contratos</h2>
      <FinancialCalendarReminders reminders={financialReminders}/>
    </section>}
    <WorkCalendarContainer {...calendarProps}/>
  </>;
}
