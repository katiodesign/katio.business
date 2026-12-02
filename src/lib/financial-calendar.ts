import { bogotaDay } from "./operations";

export type FinancialPeriodicity = "MONTHLY" | "QUARTERLY" | "YEARLY";
export type SubscriptionForCalendar = {
  id: string;
  name: string;
  status: string;
  paymentStatus: string;
  periodicity: FinancialPeriodicity;
  nextDueAt: Date;
  price: { toString(): string };
  client: { name: string };
};
export type FinancialCalendarReminder = {
  id: string;
  calendarKey: "monthly" | "quarterly" | "yearly";
  clientName: string;
  serviceName: string;
  subscriptionId: string;
  periodicity: FinancialPeriodicity;
  amount: string;
  date: string;
  paymentStatus: string;
  href: string;
  allDay: true;
};

/** Project only the next real due date; never guess future payments or mutate a contract. */
export function financialCalendarReminders(subscriptions: SubscriptionForCalendar[]): FinancialCalendarReminder[] {
  const calendarKeys = { MONTHLY: "monthly", QUARTERLY: "quarterly", YEARLY: "yearly" } as const;
  return subscriptions.filter(s => s.status !== "CANCELLED" && s.status !== "PAUSED").map(s => ({
    id: `subscription:${s.id}:${bogotaDay(s.nextDueAt)}`,
    calendarKey: calendarKeys[s.periodicity],
    clientName: s.client.name,
    serviceName: s.name,
    subscriptionId: s.id,
    periodicity: s.periodicity,
    amount: s.price.toString(),
    date: bogotaDay(s.nextDueAt),
    paymentStatus: s.paymentStatus,
    href: `/contrataciones/${encodeURIComponent(s.id)}`,
    allDay: true,
  }));
}
