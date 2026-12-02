import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
async function main() {
  const count = await db.userRole.count({ where: { role: { name: "SUPER_ADMIN" } } });
  console.log(count);
}
main().catch(() => { console.error("No se pudo comprobar la cuenta inicial."); process.exitCode = 1; }).finally(() => db.$disconnect());
