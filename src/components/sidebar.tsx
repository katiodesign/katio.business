"use client";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useState } from "react";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { canAccess } from "@/lib/permissions";
import { canOpenNavigationLink, canOpenSettings, navigation, type NavigationRole } from "@/lib/navigation";
export default function Sidebar({name,roles,onNavigate,collapsed=false,onToggle}:{name:string;roles:NavigationRole[];onNavigate?:()=>void;collapsed?:boolean;onToggle?:()=>void}) {
  const path=usePathname(),search=useSearchParams();const active=navigation.find(s=>path.startsWith(s.href));
  const [manual,setManual]=useState<{path:string;section:string}|null>(null);
  const expanded=manual?.path===path?manual.section:active?.href||"";
  const current=`${path}${search.size?`?${search.toString()}`:""}`;
  const workStatus = search.get("status");
  const selectedHref = path === "/trabajos/listado" ? (workStatus === "PENDING" || workStatus === "FINISHED" ? `${path}?status=${workStatus}` : path) : current;
  return <aside className={`sidebar${collapsed?" sidebar-collapsed":""}`}><div className="sidebar-heading">{onToggle&&<button type="button" className="sidebar-toggle" onClick={onToggle} aria-expanded={!collapsed} aria-label={collapsed?"Desplegar menú":"Replegar menú"} title={collapsed?"Desplegar menú":"Replegar menú"}>{collapsed?<PanelLeftOpen size={20}/>:<PanelLeftClose size={20}/>}</button>}<Link href="/inicio" className="side-logo" onClick={onNavigate} aria-label="Katio Business, inicio"><img className="side-logo-light" src="/logo_app_p.svg" alt="Katio Business"/><img className="side-logo-dark" src="/logo_app_n.svg" alt="" aria-hidden="true"/></Link></div><nav aria-label="Navegación principal">{navigation.filter(s=>s.href==="/configuracion"?canOpenSettings(roles):canAccess(roles,s.permission)).map(s=><div key={s.href}><div className={`nav-row ${active?.href===s.href?"selected":""}`}><Link href={s.href} onClick={onNavigate} title={collapsed?s.name:undefined} aria-label={s.name}><img src={`/figma/${s.icon}`} alt=""/><span className="nav-label">{s.name}</span></Link><button title={`${expanded===s.href?"Cerrar":"Desplegar"} ${s.name}`} aria-label={`${expanded===s.href?"Cerrar":"Desplegar"} ${s.name}`} aria-expanded={expanded===s.href} onClick={()=>setManual({path,section:expanded===s.href?"":s.href})}><img src={`/figma/home-imgIconChevron${expanded===s.href?"Down":"Right"}.svg`} alt=""/></button></div>{expanded===s.href&&<div className="submenu">{s.sub.filter(sub=>canOpenNavigationLink(roles,sub)).map(sub=><Link key={sub.href} href={sub.href} aria-current={(s.href==="/configuracion"?path:selectedHref)===sub.href?"page":undefined} onClick={onNavigate}>{sub.name}</Link>)}{active?.href===s.href&&!s.sub.some(sub=>sub.href===path)&&path!==s.href&&<Link href={current} aria-current="page" onClick={onNavigate}>{path.endsWith("/editar")?"Editar":"Detalle"}</Link>}</div>}</div>)}</nav><div className="profile"><Link href="/perfil" className="avatar" title="Mi perfil" aria-label="Mi perfil" onClick={onNavigate}>{name.trim().split(/\s+/).slice(0,2).map(x=>x[0]).join("").toUpperCase()}</Link><span><Link href="/perfil" onClick={onNavigate}><strong>{name}</strong></Link></span></div></aside>;
}

