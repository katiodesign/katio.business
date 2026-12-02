import "server-only";
import { db } from "@/lib/db";
import { getMonthlyPricingExpenses } from "@/lib/pricing-expenses";
import { hourlyCost, suggestedPrice, pricingSettingsSchema } from "@/lib/pricing";

/** Commercial hourly rate, using the same expenses and markup as the catalog. */
export async function getQuoteHourlyRate() {
  const setting = await db.appSetting.findUnique({ where: { key: "PRICING" } });
  const parsed = pricingSettingsSchema.safeParse(setting?.value);
  if (!parsed.success) return null;
  const cost = hourlyCost({
    ...parsed.data,
    monthlyExpenses: await getMonthlyPricingExpenses(),
  }).toDecimalPlaces(2);
  return suggestedPrice(cost, parsed.data.markupPercent).toString();
}
