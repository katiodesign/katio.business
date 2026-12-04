import { normalizeSearchParams, type SearchParams } from "@/lib/search-params";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/access";
import { safeDestination } from "@/lib/safe-destination";
import ReferenceLogin from "./reference-login";
export default async function LoginPage({searchParams}:{searchParams: Promise<SearchParams>}) {
  const {callbackUrl}=normalizeSearchParams(await searchParams);const destination=safeDestination(callbackUrl);
  if(await currentUser())redirect(destination);
  return <ReferenceLogin destination={destination}/>;
}
