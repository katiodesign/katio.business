"use server";

import { requirePermission } from "@/lib/access";
import { db } from "@/lib/db";
import { workCalendarPreferences, type WorkCalendarPreferences } from "@/lib/work-calendar-preferences";

export async function saveWorkCalendarPreferences(input: WorkCalendarPreferences) {
  const user = await requirePermission("work.read");
  const preferences = workCalendarPreferences.parse(input);
  await db.calendarUserPreference.upsert({
    where: { userId: user.id },
    create: { userId: user.id, ...preferences },
    update: preferences,
  });
}
