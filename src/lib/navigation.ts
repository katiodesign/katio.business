import { canAccess, type PermissionKey } from "@/lib/permissions";
export type NavigationRole = { name: string; permissions: { permission: { key: string } }[] };
export const agendaSettings = [
  { name: "Calendarios", href: "/configuracion/calendarios", permission: "work.read" },
  { name: "Disponibilidad laboral", href: "/configuracion/disponibilidad-laboral", permission: "work.update", alsoRequires: "work.read" },
  { name: "Alertas", href: "/configuracion/alertas", permission: "settings.manage" },
] as const satisfies readonly SettingsLink[];

type NavigationLink = { name: string; href: string; permission?: PermissionKey; alsoRequires?: PermissionKey };
type SettingsLink = NavigationLink & { permission: PermissionKey };
export const settingsGroups: { name: string; links: readonly SettingsLink[] }[] = [
  { name: "Agenda y avisos", links: agendaSettings },
  { name: "Facturación y catálogo", links: [
    { name: "Consecutivos", href: "/configuracion/consecutivos", permission: "settings.manage" },
    { name: "Costos y precios", href: "/configuracion/costos", permission: "settings.manage" },
    { name: "Plantilla de cotización", href: "/configuracion/plantillas/cotizacion", permission: "settings.manage" },
    { name: "Plantilla de factura", href: "/configuracion/plantillas/factura", permission: "settings.manage" },
    { name: "Métodos de pago", href: "/configuracion/metodos-pago", permission: "settings.manage" },
    { name: "Categorías", href: "/configuracion/categorias", permission: "settings.manage" },
  ] },
  { name: "Administración", links: [
    { name: "Usuarios y permisos", href: "/configuracion/usuarios", permission: "users.manage" },
    { name: "Correo electrónico", href: "/configuracion/correo", permission: "settings.manage" },
    { name: "Respaldos", href: "/configuracion/respaldos", permission: "backups.manage" },
    { name: "Auditoría", href: "/configuracion/auditoria", permission: "audit.read" },
  ] },
];

export function canOpenSettings(roles: NavigationRole[]) {
  return settingsGroups.some(group => group.links.some(link => canOpenNavigationLink(roles, link)));
}

export function canOpenNavigationLink(roles: NavigationRole[], link: NavigationLink) {
  return (!link.permission || canAccess(roles, link.permission)) && (!link.alsoRequires || canAccess(roles, link.alsoRequires));
}

export const navigation: { name: string; href: string; permission: PermissionKey; icon: string; sub: NavigationLink[] }[] = [
  {name:"Inicio",href:"/inicio",permission:"dashboard.read",icon:"home-imgIcon1.svg",sub:[{name:"Resumen",href:"/inicio"},{name:"Pendientes",href:"/inicio#pendientes"},{name:"Actividad reciente",href:"/inicio#actividad"}]},
  {name:"Cotizaciones",href:"/cotizaciones",permission:"quotes.read",icon:"home-imgIcon2.svg",sub:[{name:"Listado",href:"/cotizaciones"},{name:"Nueva cotización",href:"/cotizaciones/nueva",permission:"quotes.create"}]},
  {name:"Facturación",href:"/facturacion",permission:"invoices.read",icon:"home-imgIcon3.svg",sub:[{name:"Facturas",href:"/facturacion"},{name:"Pagos pendientes",href:"/facturacion?payment=pending"}]},
  {name:"Trabajos",href:"/trabajos",permission:"work.read",icon:"home-imgIcon4.svg",sub:[{name:"Calendario",href:"/trabajos"},{name:"Listado",href:"/trabajos/listado"},{name:"Pendientes",href:"/trabajos/listado?status=PENDING"},{name:"Terminados",href:"/trabajos/listado?status=FINISHED"}]},
  {name:"Contratos",href:"/contrataciones",permission:"subscriptions.read",icon:"home-imgIcon6.svg",sub:[{name:"Listado",href:"/contrataciones"},{name:"Nueva contratación",href:"/contrataciones/nueva",permission:"subscriptions.update"}]},
  {name:"Clientes",href:"/clientes",permission:"clients.read",icon:"home-imgIcon5.svg",sub:[{name:"Listado",href:"/clientes"},{name:"Nuevo cliente",href:"/clientes/nuevo",permission:"clients.create"}]},
  {name:"Catálogo",href:"/catalogo",permission:"catalog.read",icon:"home-imgIcon7.svg",sub:[{name:"Elementos",href:"/catalogo"},{name:"Nuevo elemento",href:"/catalogo/nuevo",permission:"catalog.create"},{name:"Importar",href:"/catalogo/importar",permission:"catalog.create"}]},
  {name:"Gastos operativos",href:"/gastos",permission:"expenses.read",icon:"home-imgIcon8.svg",sub:[{name:"Listado",href:"/gastos"},{name:"Registrar gasto",href:"/gastos/nuevo",permission:"expenses.create"}]},
  {name:"Finanzas y pagos",href:"/finanzas",permission:"finance.read",icon:"home-imgIcon9.svg",sub:[{name:"Resumen",href:"/finanzas"},{name:"Pagos",href:"/finanzas?tab=pagos"},{name:"Historial",href:"/finanzas?tab=historial"}]},
  { name: "Configuración", href: "/configuracion", permission: "settings.manage", icon: "home-imgIcon10.svg", sub: settingsGroups.flatMap(group => group.links) },
];
