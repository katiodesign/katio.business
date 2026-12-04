# Informe QA de Katio Business

Fecha: 3 de diciembre de 2026. Zona de referencia: America/Bogota.

**Resultado general: aprobación parcial del funcionamiento; no aprobado para publicar una versión de producción.** Las pantallas principales cargan y los flujos de consulta probados funcionan, pero la compilación falla, hay pruebas automatizadas fallidas y se reprodujeron errores de navegación y entradas límite. La carga de una pantalla no equivale a aprobar todas sus operaciones.

## Alcance y método

El primer nivel comprende carga de pantallas, navegación, formularios, consultas y controles básicos. El segundo nivel comprende combinaciones de funciones, cálculos, paginación, entradas límite, reglas de negocio, permisos y comprobaciones técnicas.

Se usó el navegador integrado con una sesión de Superadministrador y los datos existentes. El recorrido empezó en `localhost:3000`. Al reproducir un error de compilación en correo, continuó en una instancia temporal en `localhost:3001`, con el mismo código y base de datos y compilación separada mediante `KATIO_INTEGRATION=1`. La instancia temporal se detuvo al terminar.

No se guardaron altas de clientes, cotizaciones, contratos, trabajos, gastos o pagos. El cálculo de cotización se hizo únicamente en el formulario. El calendario guarda automáticamente preferencias de vista al alternar Día, Semana y Mes; se terminó en Semana. No se ejecutaron envíos de correo, cambios de contraseña, eliminación de datos ni restauraciones. No se corrigieron los defectos encontrados.

Se intentaron 44 destinos distintos: 43 rutas de pantalla y `/api/health`. De las rutas de pantalla, 41 destinos cargaron contenido, correo falló y `/acceso` redirigió a Inicio por existir una sesión activa. Son destinos concretos, no un porcentaje de cobertura del código. El inventario del proyecto contiene 49 archivos `page.tsx` y 9 archivos `route.ts`; las rutas dinámicas pueden representar muchos registros.

## QA de primer nivel

### Pantallas principales

| Área | Qué se comprobó | Resultado y límite |
| --- | --- | --- |
| Inicio | Resumen del mes, indicadores, pendientes, actividad y enlaces | Carga correcta. No se conciliaron todos los indicadores contra la base de datos. |
| Cotizaciones | Listado con cuatro registros, estados, formulario nuevo y una ficha existente | Carga correcta. Guardado, aceptación y conversión real pendientes. |
| Facturación | Listado con cuatro registros, estados de pago y una factura existente | Carga correcta. Se encontró un fallo en el acceso lateral a pendientes. |
| Trabajos | Calendario, listado con 27 trabajos, formulario nuevo y una ficha existente | Carga correcta. No se alteraron estados, asignaciones ni pagos. |
| Reuniones y eventos | Formulario nuevo con fechas, horas, participantes, repetición y recordatorios | Carga correcta. Creación y edición de un evento real pendientes. |
| Contratos | Listado vacío y formulario nuevo con periodicidad y próximo cobro | Estado vacío correcto. No había contratos para recorrer una ficha. |
| Clientes | Listado, formulario nuevo y ficha con trabajos relacionados | Carga correcta. Credenciales no reveladas ni modificadas. |
| Catálogo | Listado de 29 elementos, detalle, elemento nuevo, combo nuevo e importación | Carga correcta. Importación aplicada y CRUD completo pendientes. |
| Gastos | Listado vacío y formulario de alta | Estado vacío correcto. Sin registros para probar detalle y pagos. |
| Finanzas | Resumen y navegación a Pagos pendientes, Historial y Métodos de pago | Navegación correcta. Conciliación integral pendiente. |
| Notificaciones | Centro, categorías y contadores | Carga correcta. No se generaron avisos ni se cambió su lectura. |
| Mi cuenta | Datos personales, rol, apariencia y sección de seguridad | Carga correcta. No se guardaron cambios. |

### Configuración

| Pantalla | Resultado |
| --- | --- |
| Índice de configuración | Carga y enlaces visibles correctos. |
| Usuarios y permisos | Tabla y matriz visibles; no se crearon usuarios ni se modificaron permisos. |
| Respaldos | Pantalla y estado sin copias correctos; no se creó ni restauró una copia. |
| Auditoría | Historial visible; no se verificó cada tipo de evento. |
| Calendarios | Calendarios y preferencias visibles; no se modificaron sus definiciones. |
| Disponibilidad laboral | Horarios semanales, franjas y excepciones visibles; sin guardar cambios. |
| Alertas | Preferencias y límites visibles; sin guardar cambios. |
| Consecutivos | Siguientes números COT y FAC visibles; no se reiniciaron. |
| Costos y precios | Configuración, tarifa y redondeo visibles; sin guardar cambios. |
| Categorías | Catálogo y gastos visibles; no se archivaron categorías. |
| Métodos de pago | Métodos y estados visibles; no se modificaron. |
| Plantilla de cotización | Editor cargado; sin guardar ni verificar el PDF visualmente. |
| Plantilla de factura | Editor cargado; sin guardar ni verificar el PDF visualmente. |
| Correo | Falló por dependencia `nodemailer` no resuelta. Ver QA01. |

### Validaciones y acceso

| Caso | Resultado observado |
| --- | --- |
| Guardar cliente con nombre vacío | El navegador bloquea el envío y muestra «Completa este campo». |
| Guardar gasto con nombre vacío | El navegador bloquea el envío y muestra «Completa este campo». |
| Controles de fecha después de cargar la interfaz | Los controles se habilitan tras la hidratación; no se trató su estado inicial deshabilitado como un defecto. |
| Abrir acceso con sesión activa | Redirige a Inicio. No valida el inicio de sesión con contraseña. |
| Recuperar acceso | Formulario de correo visible; no se envió una solicitud real. |
| Restablecer sin token | Formulario visible; no se intentó cambiar una contraseña. |
| Salud del sistema | `/api/health` respondió `{"status":"ok","database":"ok"}`; el servidor registró HTTP 200. |

## QA de segundo nivel

### Integración funcional en navegador

| Caso | Datos y comprobación | Resultado |
| --- | --- | --- |
| Cotización con cálculo comercial | Línea manual: cantidad 2, precio unitario 100.000; subtotal 200.000; multiplicador 1,20; descuento 10 % | Subtotal ajustado 240.000; descuento 24.000; total 216.000. Correcto, sin guardar. |
| Búsqueda global | Buscar «Agente» | Devuelve coincidencias en Trabajos y Catálogo. |
| Búsqueda sin resultados | `QA_SIN_RESULTADOS_927461` en Clientes, Cotizaciones, Contratos, Gastos, Trabajos y Catálogo | Seis resultados vacíos correctos; paginador 0–0 de 0, página 1 de 1. |
| Vistas de calendario | Semana → Mes → Día → Semana | Cambian la vista y el botón seleccionado. El servidor registra consultas de rango exitosas. |
| Filtros de calendario | Abrir y cerrar el diálogo | Se muestran responsable, estado, tipo de actividad y completados. Aplicación de todas las combinaciones pendiente. |
| Pestañas de finanzas | Resumen → Pagos pendientes → Historial → Métodos | Cambian URL y contenido. No se registraron pagos. |
| Consulta de relaciones | Fichas de cotización, factura, cliente y trabajo existentes | Se muestran relaciones con origen, trabajos y pagos. No prueba por sí sola la creación de esas relaciones. |
| Cancelar agrupación | Cambiar selección y cancelar desde página 2 | Conserva `group=none&page=2`; no aplica la selección cancelada. |
| Cerrar con teclado | Escape en diálogo Agrupar | Diálogo cerrado. |
| Agrupación inválida | `group=valor-invalido` | Usa categoría como valor de respaldo. |
| Filtro y búsqueda combinados | Periodicidad + categoría Branding + búsqueda Combo | Conserva los parámetros; muestra dos resultados. |
| Limpiar filtros | Desde el caso anterior | Cierra el diálogo, elimina búsqueda y categoría, conserva periodicidad y vuelve a 29 registros. |
| Pantalla móvil | Catálogo a 390 × 844 y diálogo Agrupar | Barra de acciones reorganizada, navegación inferior y diálogo legible. Es una comprobación puntual; no certifica todas las pantallas móviles. Se restableció el tamaño del navegador. |
| Página fuera de rango | `/catalogo?page=999` | Fallo reproducido QA05. |
| Parámetro repetido | `/catalogo?q=a&q=b` | Fallo reproducido QA06, HTTP 500. |
| Acceso lateral a pagos pendientes | Menú lateral y filtro interno de facturación | Resultados diferentes; fallo QA07. |

### Agrupación y paginación del catálogo

Se recorrieron las dos páginas para cada opción. Todas muestran 25 registros en la primera y 4 en la segunda; la unión de los enlaces de los registros contiene exactamente 29 identificadores distintos.

| Agrupación | Separadores en página 1 | Separadores en página 2 | Resultado |
| --- | --- | --- | --- |
| Categoría | Automatización, Branding, Infraestructura, Papelería | Redes sociales | Correcto |
| Tipo | Individual | Individual, Combo | Correcto |
| Contratación | Único | Único | Correcto para los datos existentes |
| Periodicidad | Sin periodicidad | Sin periodicidad | Correcto para los datos existentes |
| Sin agrupar | Ninguno | Ninguno | Correcto |

No había elementos recurrentes con periodicidad mensual, trimestral y anual en este conjunto; sus separadores con datos reales quedan pendientes. Al aplicar una nueva agrupación desde la segunda página, la navegación vuelve a la primera.

### Pruebas automatizadas y calidad

| Comprobación ejecutada | Resultado |
| --- | --- |
| `pnpm test` | 26 archivos: 24 aprobados, 1 con pruebas fallidas y 1 que no pudo cargarse. De 86 pruebas ejecutadas, 84 aprobaron y 2 fallaron. |
| Suite `security.test.ts` | No se ejecutaron sus 3 casos porque la importación de `yauzl` falla. No se cuentan como aprobados. |
| `pnpm lint` | Falló: 2 errores y 33 advertencias. |
| `pnpm typecheck` | Falló: 6 errores, relacionados con `nodemailer`, `yauzl` y tipos implícitos en el validador XLSX. |
| `$env:KATIO_INTEGRATION='1'; pnpm build` | Falló al compilar `gmail.ts` por falta de `nodemailer`. Compilación separada de la instancia original. |

Las 84 pruebas aprobadas cubren reglas de dinero y redondeo, descuentos y distribución del abono, cotizaciones y revisiones, relación con clientes, pagos parciales y duplicados, documentos PDF a nivel de generación, importación y exportación CSV/XLSX a nivel de biblioteca, precios del catálogo, permisos, perfil, cifrado, fechas de Bogotá, planificación de trabajos y pagos a colaboradores. Algunas acciones usan simulaciones de base de datos y permisos; no constituyen flujos completos contra PostgreSQL ni envío real de correo. La generación de PDF aprobada no incluye inspección visual de cada página.

## Incidencias confirmadas

### QA01 Dependencia de correo bloquea compilación

Prioridad alta. Abrir `/configuracion/correo` en desarrollo muestra `Module not found: Can't resolve 'nodemailer'`. El error llegó a impedir la navegación posterior en la instancia original. El build de producción reproduce el mismo fallo. `package.json` no declara ese paquete. Corregir la dependencia y sus tipos y repetir carga, typecheck y build.

### QA02 Suite de seguridad bloqueada por dependencia XLSX

Prioridad alta por cobertura de seguridad bloqueada. `security.test.ts` no puede cargar `validate-xlsx.ts` porque falta `yauzl`. Sus tres casos —token inexistente, fórmulas en CSV y expansión XLSX— quedan sin ejecutar. Corregir dependencia y tipos y repetir la suite. Que otras pruebas de importación pasen no aprueba estos controles.

### QA03 Recuperación de acceso no coincide con las pruebas

Prioridad media, con validación funcional pendiente. Fallan los dos casos de `recovery-actions.test.ts`: esperan `{sent:true}` y reciben un error de envío. La revisión muestra que las pruebas simulan Gmail, mientras `requestRecovery` escribe un mensaje cifrado en `private-storage/buzon-local` y no llama a Gmail. La interfaz promete recibir un enlace. Alinear el comportamiento esperado, las pruebas y el mecanismo de entrega. No se verificó recepción real ni se atribuye el fallo únicamente a SMTP.

### QA04 Errores de calidad en componentes compartidos

Prioridad media. ESLint reporta `react-hooks/set-state-in-effect` en `src/components/app-chrome.tsx:17` y `react-hooks/immutability` en `src/components/work-note-document.tsx:46`, además de 33 advertencias. Son fallos del chequeo técnico; no se reprodujo una corrupción de notas ni un fallo visual atribuible a ellos.

### QA05 Paginador acepta páginas mayores que el total

Prioridad media. Abrir `/catalogo?page=999` con 29 elementos. Se observa «Mostrando 24951–29 de 29» y «Página 999 de 2», con resultados vacíos. Se esperaba ajustar la página al rango o mostrar un estado fuera de rango coherente. Revisar también los módulos que usan `src/components/table-pager.tsx`.

### QA06 Parámetros de búsqueda repetidos provocan error

Prioridad media. Abrir `/catalogo?q=a&q=b`. Se muestra «No se pudo completar la operación». El servidor registra HTTP 500 y `TypeError: (params.q || "").trim is not a function`, en `src/app/(privado)/catalogo/page.tsx:19`. Normalizar parámetros que pueden llegar como arreglos antes de tratarlos como texto. Revisar otras pantallas con el mismo patrón.

### QA07 Menú lateral de pendientes no aplica el filtro

Prioridad media. En Facturación, pulsar el enlace lateral «Pagos pendientes» abre `payment=PENDING` y muestra las cuatro facturas, incluidas pagadas. Pulsar el filtro interno «Pago pendiente 0» abre `payment=pending` y muestra cero registros, que coincide con el contador. `src/lib/navigation.ts` emite mayúsculas y la pantalla solo admite minúsculas. Unificar el valor del parámetro.

## Observaciones de seguridad por revisión de código

Estas observaciones no se cuentan como ataques reproducidos ni como pruebas aprobadas:

- `readCatalogFile` carga el XLSX con ExcelJS sin llamar al helper `validateXlsx`. Verificar e integrar el control de tamaño descomprimido antes de procesar archivos no confiables; no se ejecutó una prueba de agotamiento de memoria sobre la aplicación.
- La ruta de exportación añade `catalogExportValues` directamente al libro y genera CSV. Revisar neutralización de celdas que empiezan por `=`, `+` o `@`; el caso automatizado existente está en la suite bloqueada. No se abrió un archivo con fórmulas en Excel.
- `resetPassword` calcula bcrypt antes de consultar la validez del token en la base de datos. El caso que exige evitar ese cálculo para tokens inexistentes está bloqueado. Revisar el orden y probar limitación de solicitudes; no se realizó una prueba de carga contra el restablecimiento.

## Qué falta por probar

| Área pendiente | Prueba requerida y condición |
| --- | --- |
| Acceso y sesiones | Inicio válido e inválido, bloqueo tras intentos, Recordarme, expiración, salida, revocación y cuenta inactiva. Usar cuentas de QA; no cerrar la sesión del usuario para probarlo. |
| Permisos completos | Recorrer UI, URLs directas, API y acciones como Administrador y Usuario con distintas asignaciones. Las pruebas unitarias de permisos aprobadas no cubren toda la matriz. |
| Recuperación | Entrega real o mecanismo local acordado, enlace válido, vencido y reutilizado, contraseñas incompatibles e invalidación de sesiones. Resolver QA01–QA03 primero. |
| Flujo comercial completo | Crear cliente/prospecto y cotización, guardar/reabrir, editar, generar PDF, aceptar, convertir en factura/trabajo, abonar, liquidar y comprobar finanzas y auditoría. Requiere datos y base de QA aislados. |
| CRUD y concurrencia | Altas, edición, duplicación, archivo, eliminación y formularios desactualizados en todos los módulos; dos sesiones simultáneas e idempotencia de pagos. |
| Contratos | Crear contratos con las tres periodicidades; configurar, pausar, cancelar, renovar y facturar sin duplicados, con fechas de fin de mes y año bisiesto. No había contratos en los datos observados. |
| Gastos | Crear únicos y recurrentes, registrar pagos, modificar, archivar y comprobar efecto en tarifa y finanzas. No había gastos existentes. |
| Catálogo | Guardar individuales y combos; componentes, cambios de tarifa y uso en documentos; importación con vista previa y aplicación real; datos recurrentes y grandes volúmenes. |
| Calendario | Guardar y editar eventos y recurrencias, arrastrar bloques, solapamientos, disponibilidad, excepciones, responsables, tareas y recordatorios con distintas sesiones. |
| Documentos y adjuntos | Descargar PDFs reales, renderizar cada página, comprobar saltos, tildes, fuentes, totales y plantillas; permisos de adjuntos, límites, formatos y archivos dañados. |
| Seguridad de archivos | Ejecutar los tres casos de la suite bloqueada, archivos comprimidos hostiles y fórmulas CSV en un entorno aislado. |
| Respaldos | Crear y descargar copia cifrada, restaurarla en otra base/directorio y comprobar integridad, claves erróneas y recuperación ante fallos. No restaurar sobre la base actual. |
| Notificaciones y correo | Generación por vencimientos, lectura, permisos, ventanas de recordatorio y SMTP real, sin duplicación. |
| Interfaz y accesibilidad | Todas las pantallas a anchos móvil/tableta/escritorio, tema claro, teclado, foco, lector de pantalla, contraste y distintos navegadores. Solo se revisó puntualmente el catálogo móvil. |
| Rendimiento y producción | Carga y consultas con miles de registros, memoria de importación/PDF, errores de red y base de datos, despliegue HTTPS, migración desde una versión anterior y recuperación. El build actual no permite aprobar un despliegue. |
| Casos límite adicionales | Parámetros repetidos, páginas inválidas, fechas incorrectas, límites monetarios y cadenas extensas en todos los listados. Los fallos reproducidos corresponden al catálogo. |

No se encontró una suite E2E de Playwright ni configuración de Playwright en los archivos del proyecto, aunque existe el script `test:e2e`. El recorrido de navegador de esta revisión no queda convertido en una suite E2E repetible.

## Orden recomendado para cerrar el QA

1. Resolver las dependencias de correo y XLSX y conseguir un build y typecheck correctos.
2. Alinear recuperación de acceso y ejecutar los casos de seguridad actualmente bloqueados.
3. Corregir el filtro lateral, la normalización de parámetros, la paginación fuera de rango y los dos errores de ESLint.
4. Repetir los casos fallidos y el recorrido básico; después ejecutar los flujos persistentes con datos de QA aislados y distintos roles.
5. Verificar PDFs, respaldos, integraciones, accesibilidad y rendimiento antes de aprobar producción.

Los resultados describen el estado observado durante esta revisión. No se dispone de un repositorio Git en esta carpeta para asociarlos a un commit. Next.js generó archivos auxiliares de tipos y `AGENTS.md` al iniciar la instancia temporal; no se modificó la lógica de negocio para hacer pasar las pruebas.
