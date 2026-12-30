// Local, dependency-free SVG pictograms. Only fixed paths; no user-supplied markup.
const paths=Object.freeze({
 home:'M3 10 12 3l9 7v11h-6v-7H9v7H3z',
 exam:'M6 3h12v18H6z M9 8h6 M9 12h6 M9 16h3',
 training:'M2 9 12 4l10 5-10 5z M6 11v6c3 3 9 3 12 0v-6 M22 9v7',
 review:'M9 4H5v17h14V4h-4 M9 2h6v5H9z M8 13l2 2 5-5 M8 18h8',
 people:'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M9 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8 M22 21v-2a4 4 0 0 0-4-4 M16 3a4 4 0 0 1 0 8',
 audit:'M12 2 3 6v6c0 5 4 8 9 10 5-2 9-5 9-10V6z M8 12l3 3 5-6',
 card:'M3 5h18v14H3z M3 10h18 M7 15h4',
 fuel:'M3 21h13 M5 21V4h9v17 M5 10h9 M14 13h2a2 2 0 0 1 2 2v3a2 2 0 0 0 4 0V9l-3-3 M19 6v5h3',
 video:'M3 5h13v14H3z M16 10l5-3v10l-5-3',
 calendar:'M3 5h18v16H3z M7 2v6 M17 2v6 M3 11h18',
 phone:'M5 3h4l2 5-3 2a13 13 0 0 0 6 6l2-3 5 2v4c0 1-1 2-2 2C10 21 3 14 3 5c0-1 1-2 2-2z',
 chat:'M3 4h18v13H9l-6 4z M7 9h10 M7 13h6',
 user:'M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8 M4 21v-3a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v3',
 tools:'M4 4h6v6H4z M14 4h6v6h-6z M4 14h6v6H4z M14 14h6v6h-6z',
 menu:'M3 6h18 M3 12h18 M3 18h18',
 logout:'M10 3H4v18h6 M10 12h11 M17 8l4 4-4 4',
 arrow:'M7 17 17 7 M7 7h10v10',
 chevron:'m6 9 6 6 6-6',
 moon:'M20 15a8 8 0 0 1-11-11 9 9 0 1 0 11 11z',
 sun:'M12 2v2 M12 20v2 M2 12h2 M20 12h2 M5 5l2 2 M17 17l2 2 M5 19l2-2 M17 7l2-2 M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10',
 monitor:'M3 4h18v13H3z M8 21h8 M12 17v4',
 search:'M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14 M15 15l6 6',
});
const moduleIcons=Object.freeze({'examen':'exam','capacitacion-nuevos':'training','revision-encargados':'review','evaluacion-promotores':'people','auditoria-estacion':'audit','inventarios-combustible':'fuel','cobranza':'review','cobranza-estadisticas':'monitor','cobranza-monitoreo':'monitor','flotillas-vencimientos':'card','scanner-tickets':'review','scanner-bitacora':'review','facturacion-monitor':'monitor','reuniones':'video','chatgpt-contabilidad':'chat'});
export const iconForModule=id=>Object.hasOwn(moduleIcons,id)?moduleIcons[id]:'tools';
export function iconSvg(name){
 const d=Object.hasOwn(paths,name)?paths[name]:paths.tools;
 return '<svg class="ary-ui-icon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="'+d+'"/></svg>';
}
