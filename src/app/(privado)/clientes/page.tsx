import { normalizeSearchParams, type SearchParams } from "@/lib/search-params";
import FilterDialog from "@/components/filter-dialog";
import { PageHeader } from "@/components/app-chrome";
import Link from "next/link";
import { Plus, ChevronRight } from "lucide-react";
import { requirePermission } from "@/lib/access";
import { canAccess } from "@/lib/permissions";
import { db } from "@/lib/db";
import TablePager,{PAGE_SIZE,pageNumber} from "@/components/table-pager";
export default async function Clients({searchParams}:{searchParams: Promise<SearchParams>}) {
 const actor=await requirePermission("clients.read"),params=normalizeSearchParams(await searchParams),q=(params.q||"").trim().slice(0,100),contracts=params.contracts==="yes"||params.contracts==="no"?params.contracts:"";
 const canSubscriptions=canAccess(actor.roles.map(r=>r.role),"subscriptions.read"),canWork=canAccess(actor.roles.map(r=>r.role),"work.read");
 const where={archivedAt:null,OR:[{name:{contains:q,mode:"insensitive" as const}},{identification:{contains:q,mode:"insensitive" as const}}],...(canSubscriptions&&contracts==="yes"?{subscriptions:{some:{}}}:canSubscriptions&&contracts==="no"?{subscriptions:{none:{}}}:{})};
 const total=await db.client.count({where});
 const page=pageNumber(params.page,total);
 const rows=await db.client.findMany({where,include:{_count:{select:{subscriptions:true,workItems:true}}},orderBy:{name:"asc"},skip:(page-1)*PAGE_SIZE,take:PAGE_SIZE});
 return <><PageHeader><div><small>Inicio / Clientes</small><h1>Clientes</h1></div></PageHeader><div className="module-toolbar"><form><label><span className="sr-only">Buscar</span><input name="q" defaultValue={q} placeholder="Buscar cliente o identificación…"/></label>{contracts&&<input type="hidden" name="contracts" value={contracts}/>}</form>{canSubscriptions&&<FilterDialog base="/clientes" preserved={{q}} values={{contracts}} fields={[{name:"contracts",label:"Contrataciones",options:[{value:"yes",label:"Con contrataciones"},{value:"no",label:"Sin contrataciones"}]}]}/>}<div className="toolbar-primary form-actions">{canAccess(actor.roles.map(r=>r.role),"clients.create")&&<Link href="/clientes/nuevo" className="button primary"><Plus size={16}/>Nuevo cliente</Link>}</div></div><div className="card table-card catalog-table"><table><thead><tr><th>Cliente</th><th>Identificación</th><th>Correo</th><th>Teléfono</th><th>Contrataciones</th><th>Acciones</th></tr></thead><tbody>{rows.map(row=><tr key={row.id}><td><small>Cliente</small><div className="quote-customer"><span className="avatar">{row.name.trim().split(/\s+/).slice(0,2).map(s=>s[0]).join("").toUpperCase()}</span><Link href={`/clientes/${row.id}`}>{row.name}</Link></div></td><td><small>NIT · identificación</small>{row.identification||"—"}</td><td><small>Correo</small>{row.email||"—"}</td><td><small>Teléfono</small>{row.phone||"—"}</td><td><small>Contrataciones</small>{canSubscriptions?`${row._count.subscriptions} recurrentes`:""}{canSubscriptions&&canWork?" · ":""}{canWork?`${row._count.workItems} trabajos`:""}{!canSubscriptions&&!canWork?"—":""}</td><td><small>Acciones</small><Link href={`/clientes/${row.id}`} className="row-icon" title="Ver cliente" aria-label={`Ver ${row.name}`}><ChevronRight size={20}/></Link></td></tr>)}</tbody></table>{!rows.length&&<div className="empty" style={{padding:24}}>No hay clientes para mostrar. {canAccess(actor.roles.map(r=>r.role),"clients.create")&&<Link className="text-link" href="/clientes/nuevo">Crear cliente</Link>}</div>}<TablePager page={page} total={total} base="/clientes" filters={{q,contracts}}/></div></>;
}
