import { redirect } from "next/navigation";
import WorkCalendarPage from "./work-calendar-page";
type Params = {view?:string;q?:string;status?:string;filter?:string;page?:string;from?:string;to?:string;payment?:string};
export default async function Works({searchParams}:{searchParams:Promise<Params>}) {
 const params=await searchParams;
 const keys=["q","status","filter","page","from","to","payment"] as const;
 if(params.view === "list" || keys.some(key => !!params[key])) {
  const query=new URLSearchParams(); for(const key of keys) if(params[key]) query.set(key,params[key]!);
  const suffix=query.toString(); redirect(suffix ? `/trabajos/listado?${suffix}` : "/trabajos/listado");
 }
 return <WorkCalendarPage/>;
}
