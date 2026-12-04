import { normalizeSearchParams, type SearchParams } from "@/lib/search-params";
import { Fragment } from "react";
import Form from "next/form";
import {refreshCatalogPrices} from "@/lib/catalog-refresh";
import FilterDialog from "@/components/filter-dialog";
import CatalogGroupDialog from "@/components/catalog-group-dialog";
import { catalogGrouping, catalogGroupOrder, catalogGroupLabel } from "@/lib/catalog-grouping";
import { PageHeader } from "@/components/app-chrome";
import Link from "next/link";
import { Plus, Upload, Download } from "lucide-react";
import { requirePermission } from "@/lib/access";
import { canAccess } from "@/lib/permissions";
import { db } from "@/lib/db";
import { cop, periodicity } from "@/lib/format";
import TablePager,{PAGE_SIZE,pageNumber} from "@/components/table-pager";
import type { ContractType } from "@/generated/prisma/client";
export default async function Catalog({searchParams}:{searchParams: Promise<SearchParams>}) {
 const actor=await requirePermission("catalog.read"),params=normalizeSearchParams(await searchParams),roles=actor.roles.map(r=>r.role);
 await refreshCatalogPrices();
 const q=(params.q||"").trim().slice(0,100),type=params.type==="ONE_TIME"||params.type==="RECURRING"?params.type as ContractType:undefined,category=(params.category||"").slice(0,100),active=params.active==="true"?true:params.active==="false"?false:undefined;
 const group=catalogGrouping(params.group);
 const filters={q,category,type:type||"",active:params.active||"",group};
 const where={...(q?{OR:[{name:{contains:q,mode:"insensitive" as const}},{id:{contains:q.replace(/^CAT-/i,""),mode:"insensitive" as const}}]}:{}),...(type?{contractType:type}:{}),...(category?{category}:{}),...(active===undefined?{}:{active})};
 const [total,categories]=await Promise.all([db.catalogItem.count({where}),db.catalogItem.findMany({select:{category:true},distinct:["category"],orderBy:{category:"asc"}})]);
 const page=pageNumber(params.page,total);
 const rows=await db.catalogItem.findMany({where,orderBy:catalogGroupOrder(group),skip:(page-1)*PAGE_SIZE,take:PAGE_SIZE});
 const canExport=canAccess(roles,"catalog.export")&&canAccess(roles,"finance.read"),canImport=canAccess(roles,"catalog.create")&&canAccess(roles,"catalog.update")&&canAccess(roles,"finance.read");
 return <><PageHeader><div><small>Inicio / Catálogo</small><h1>Catálogo</h1></div></PageHeader><div className="module-toolbar"><Form action="/catalogo"><label><span className="sr-only">Buscar</span><input name="q" defaultValue={q} placeholder="Buscar por nombre o ID"/></label>{Object.entries({category,type:type||"",active:params.active||"",group}).map(([key,value])=>value&&<input key={key} type="hidden" name={key} value={value}/>)}</Form><FilterDialog base="/catalogo" clearHref={`/catalogo?group=${group}`} preserved={{q,group}} values={{category,type:type||"",active:params.active||""}} fields={[{name:"category",label:"Categoría",options:categories.map(c=>({value:c.category,label:c.category}))},{name:"type",label:"Contratación",options:[{value:"ONE_TIME",label:"Única"},{value:"RECURRING",label:"Recurrente"}]},{name:"active",label:"Estado",options:[{value:"true",label:"Activo"},{value:"false",label:"Inactivo"}]}]}/><CatalogGroupDialog group={group} filters={filters}/><div className="toolbar-primary form-actions"><div className="form-actions">{canExport&&<details className="export-menu"><summary className="button highlight"><Download size={16}/>Exportar</summary><div className="export-options"><a href="/api/catalogo/exportar?format=csv">Exportar CSV</a><a href="/api/catalogo/exportar?format=xlsx">Exportar XLSX</a></div></details>}{canImport&&<Link className="button highlight" href="/catalogo/importar"><Upload size={16}/>Importar</Link>}{canAccess(roles,"catalog.create")&&<Link className="button primary" href="/catalogo/compuesto"><Plus size={16}/>Nuevo combo</Link>}{canAccess(roles,"catalog.create")&&<Link className="button primary" href="/catalogo/nuevo"><Plus size={16}/>Nuevo elemento</Link>}</div></div></div><div className="card table-card catalog-table"><table><thead><tr><th>Elemento</th><th>Categoría</th><th>Tipo</th><th>Contratación</th><th>Periodicidad</th><th>Precio ref. COP</th><th>Estado</th></tr></thead><tbody>{rows.map((row,index)=><Fragment key={row.id}>{(group!=="none"&&(index===0||catalogGroupLabel(rows[index-1],group)!==catalogGroupLabel(row,group)))&&<tr className="catalog-category-row"><th scope="rowgroup" colSpan={7}>{catalogGroupLabel(row,group)}</th></tr>}<tr><td><small title={row.id}>CAT-{row.id.slice(-8).toUpperCase()}</small><Link href={`/catalogo/${row.id}`}>{row.name}</Link></td><td><small>Categoría</small>{row.category}</td><td><small>Tipo de elemento</small><span className={`badge ${row.isBundle?"purple":""}`}>{row.isBundle?"Combo":"Individual"}</span></td><td><small>Contratación</small><span className={`badge ${row.contractType==="ONE_TIME"?"info":"purple"}`}>{row.contractType==="ONE_TIME"?"Único":"Recurrente"}</span></td><td><small>Periodicidad</small>{row.periodicity?periodicity(row.periodicity):"—"}</td><td><small>Precio ref. COP</small>{cop(row.price.toString())}</td><td><small>Estado</small><span className={`badge ${row.active?"success":""}`}>{row.active?"Activo":"Inactivo"}</span></td></tr></Fragment>)}</tbody></table>{!rows.length&&<p className="empty" style={{padding:24}}>No hay elementos para estos filtros.</p>}<TablePager page={page} total={total} base="/catalogo" filters={filters}/></div><p className="muted" style={{marginTop:16}}>Importar y exportar CSV/XLSX · Incluye identificadores estables y desgloses de paquetes.</p></>;
}
