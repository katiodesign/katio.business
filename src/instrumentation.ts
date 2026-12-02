export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.KATIO_CALENDAR_REMINDERS === "1") {
    const { startCalendarReminderWorker } = await import("./lib/calendar-reminder-worker");
    startCalendarReminderWorker();
  }
}
