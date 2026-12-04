import { normalizeSearchParams, type SearchParams } from "@/lib/search-params";
import { AccessShell } from "@/components/access-shell";
import RecoveryForm from "../recovery-form";
export default async function ResetPage({searchParams}:{searchParams: Promise<SearchParams>}) { const {token} = normalizeSearchParams(await searchParams); return <AccessShell><RecoveryForm token={token || "invalid"}/></AccessShell>; }
