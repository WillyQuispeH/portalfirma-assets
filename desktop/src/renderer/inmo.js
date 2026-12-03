/* global pf, $, esc, show, toast, closeModal, api, icon, members, formatRut, validRut */
'use strict';
// PortalFirma Asset: Inicio inmobiliario, Cartera (propiedades) y Personas (CRM con RUT único).
// Los datos viven en la base local (src/inmo.js); las propiedades reales se importan desde Portalfirma.

const IM = { data: { propiedades: [], personas: [] }, ficha: null, persona: null };
const TIPO = { casa: 'Casa', departamento: 'Departamento', oficina: 'Oficina', sitio: 'Sitio', local_comercial: 'Local comercial', industrial: 'Industrial', agricola: 'Agrícola', parcela: 'Parcela', estacionamiento: 'Estacionamiento', terreno_construccion: 'Terreno', bodega: 'Bodega' };
const ESTADO = { disponible: ['Disponible', 'ok'], reservada: ['Reservada', 'res'], vendida: ['Vendida', 'end'], arrendada: ['Arrendada', 'end'], no_disponible: ['No disponible', 'off'] };
const ROL = { propietario: 'Propietario', arrendatario: 'Arrendatario', comprador: 'Comprador', codeudor: 'Codeudor', interesado: 'Interesado', proveedor: 'Proveedor' };

const fmtN = (n) => Number(n).toLocaleString('es-CL', { maximumFractionDigits: 2 });
const precio = (p) => (!p || p.valor == null ? '' : p.moneda === 'CLP' ? '$' + fmtN(p.valor) : p.moneda === 'USD' ? 'US$ ' + fmtN(p.valor) : 'UF ' + fmtN(p.valor));
const fecha = (iso, hora) => { try { const d = new Date(iso); return d.toLocaleDateString('es-CL', { day: '2-digit', month: 'short', year: 'numeric' }) + (hora ? ' · ' + d.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' }) : ''); } catch { return ''; } };
const pill = (e, op) => { if (!e) return ''; const [l, c] = ESTADO[e] || [e, '']; return `<span class="im-st ${c}">${op ? `<i>${op}</i>` : ''}${l}</span>`; };
const per = (id) => IM.data.personas.find((x) => x.id === id);
const prop = (id) => IM.data.propiedades.find((x) => x.id === id);
const dirTxt = (p) => [(p.direccion || '') + (p.direccion && p.unidad ? ', depto. ' + p.unidad : ''), p.comuna].filter((x) => x && x.trim()).join(' · ');
const foto = (p) => (p.fotos?.length ? `<img class="im-img" src="${esc(p.fotos[0])}" alt="" loading="lazy" />` : `<span class="im-noph">${icon('house', 34)}</span>`);
// Foto que no carga (sin conexión o URL vencida): se reemplaza por el ícono (sin manejadores en línea, por la CSP)
document.addEventListener('error', (e) => { const t = e.target; if (t.tagName === 'IMG' && t.classList.contains('im-th')) { t.style.display = 'none'; return; }
  if (t.tagName === 'IMG' && t.classList.contains('im-img')) { const s = document.createElement('span'); s.className = 'im-noph'; s.innerHTML = icon('house', 34); t.replaceWith(s); } }, true);
const specs = (p) => [p.dormitorios != null && `${icon('bed', 14)}${p.dormitorios}`, p.banos != null && `${icon('bath', 14)}${p.banos}`, p.estacionamientos && `${icon('car', 14)}${p.estacionamientos}`, (p.supUtil || p.supTotal) && `${icon('ruler', 14)}${fmtN(p.supUtil || p.supTotal)} m²`].filter(Boolean).map((x) => `<span>${x}</span>`).join('');

async function cargar() { IM.data = await api('inmoListar'); IM.capt = await api('etCaptaciones').catch(() => ({})); IM.acc = await api('accEstado').catch(() => null); if (IM.acc) { document.body.classList.toggle('perfil-corredor', !IM.acc.esAdmin); window.PERFIL = IM.acc; } }

// ---------- vistas y navegación ----------
const INMO_VIEWS = ['inicio', 'cartera', 'personas'];
function ir(v) { IM.tok = (IM.tok || 0) + 1; show(v); document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.view === (v === 'actividad' ? 'inicio' : v)));  return IM.tok; }

// ---------- Inicio ----------
async function inicio() {
  if (window.Oficina && window.Oficina.pref.get() !== 'clasica') return window.Oficina.abrir(); // 0.16: «La oficina» con el equipo
  if (window.Hoy) return window.Hoy.abrir(); // 0.15: «Hoy» (etapas, logrados / pendientes / no logrados)
  const tok = ir('inicio');
  let r; try { r = await api('inmoResumen'); } catch (e) { liberar($('#view-inicio')).innerHTML = `<p class="error">${esc(e.message)}</p>`; return; }
  if (tok !== IM.tok) return; // el usuario ya navegó a otra pantalla
  const h = new Date().getHours(); const saludo = h < 12 ? 'Buenos días' : h < 20 ? 'Buenas tardes' : 'Buenas noches';
  const kpi = (id, ic, n, t, sub) => `<button class="im-kpi" data-go="${id}"><span class="im-kic">${icon(ic, 20)}</span><b>${n}</b><span>${t}</span>${sub ? `<small>${sub}</small>` : ''}</button>`;
  const aten = [
    ['leads', 'users', r.conLeads, 'con interesados nuevos desde portales', 'Contáctalos: llegaron por WhatsApp, preguntas o solicitudes de visita'],
    ['sinProp', 'user', r.sinPropietario, 'sin propietario registrado', 'Vincula al dueño para firmar mandatos y liquidar'],
    ['reservadas', 'key', r.venta.reservada + r.arriendo.reservada, 'reservadas', 'Prepara la promesa o el contrato'],
    ['sinFotos', 'image', r.sinFotos, 'sin fotos', 'Las fichas con fotos se publican mejor'],
  ].filter((x) => x[2] > 0);
  const negs = (await api('negListar').catch(() => ({ negocios: [] }))).negocios.filter((n) => n.estado === 'abierto');
  if (tok !== IM.tok) return;
  const negAten = [[negs.filter((n) => n.vencida).length, 'clock', 'con la próxima acción vencida', 'Revisa qué quedó pendiente con cada cliente'], [negs.filter((n) => n.firmas?.[n.etapa]?.operacion && n.firmas[n.etapa].estado !== 'firmado').length, 'sign', 'esperando firmas', 'Avanzan solos cuando se firme el documento'], [negs.filter((n) => /^Listo/.test(n.siguiente || '')).length, 'check', 'listos para pasar de etapa', 'Ya está todo hecho en su etapa actual']].filter((x) => x[0] > 0);
  const hoyISO = new Date().toISOString().slice(0, 10);
  const evHoy = (await api('agendaListar', { desde: hoyISO, hasta: hoyISO }).catch(() => [])).filter((e) => e.estado !== 'cancelado');
  if (tok !== IM.tok) return;
  const vacio = !r.propiedades;
  liberar($('#view-inicio')).innerHTML = `<div class="im-wrap">
    <div class="im-hero"><div><small>${esc(new Date().toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long' }))}</small><h1>${saludo}</h1><p>Tu cartera, tus clientes y cada documento firmado, en un solo lugar.</p></div>
      <form class="hub-agent im-ag" id="inAg"><span class="ha-ic">${icon('sparkle', 16)}</span><input id="inAgQ" placeholder="Pregúntale al Agente: «¿qué departamentos tengo en arriendo en Providencia?»" autocomplete="off" /><button class="primary small" type="submit">Preguntar</button></form></div>
    ${vacio ? `<div class="im-empty"><span class="im-eic">${icon('house', 40)}</span><h2>Trae tu cartera</h2><p>Importa tus propiedades desde Convecta (cada una queda a nombre del corredor con el mismo correo) o crea la primera.</p>
      <div class="row" style="justify-content:center"><button class="primary" data-do="importar">${icon('download', 15)} Importar desde Convecta</button><button class="secondary" data-do="nuevaProp">${icon('plus', 15)} Nueva propiedad</button><button class="ghost" data-do="aprende">${icon('compass', 15)} Aprende a usarla</button></div></div>` : `
    <div class="im-kpis">
      ${kpi('todas', 'house', r.propiedades, 'propiedades activas')}
      ${kpi('venta', 'tag', r.venta.disponible, 'en venta disponibles', r.venta.reservada ? r.venta.reservada + ' reservadas' : '')}
      ${kpi('arriendo', 'key', r.arriendo.disponible, 'en arriendo disponibles', r.arriendo.arrendada ? r.arriendo.arrendada + ' arrendadas' : '')}
      ${kpi('negocios', 'briefcase', negs.length, 'negocios abiertos', negs.filter((n) => n.vencida).length ? negs.filter((n) => n.vencida).length + ' con acción vencida' : '')}
    </div>
    <div class="im-cols">
      <div class="im-box"><div class="im-bh"><h3>Requieren atención</h3></div>
        ${negAten.map(([n, ic, t, d]) => `<button class="im-at" data-negs="1"><span class="im-aic ng">${icon(ic, 17)}</span><span><b>${n} ${n === 1 ? 'negocio' : 'negocios'} ${t}</b><small>${d}</small></span>${icon('chevR', 16)}</button>`).join('')}
        ${aten.length || negAten.length ? aten.map(([k, ic, n, t, d]) => `<button class="im-at" data-esp="${k}"><span class="im-aic">${icon(ic, 17)}</span><span><b>${n} ${n === 1 ? 'propiedad' : 'propiedades'} ${t}</b><small>${d}</small></span>${icon('chevR', 16)}</button>`).join('') : `<p class="muted im-ok">${icon('check', 16)} Todo en orden.</p>`}
        <div class="im-bh" style="margin-top:14px"><h3>Atajos</h3></div>
        <div class="im-quick"><button class="secondary" data-do="nuevaProp">${icon('plus', 15)} Propiedad</button><button class="secondary" data-do="nuevaPer">${icon('user', 15)} Persona</button><button class="secondary" data-do="enviar">${icon('sign', 15)} Enviar a firmar</button><button class="secondary" data-do="importar">${icon('download', 15)} Actualizar desde Portalfirma</button><button class="secondary" data-do="aprende">${icon('compass', 15)} Aprende a usarla</button><button class="secondary" data-do="portales">${icon('link', 15)} Portales${r.enPortal ? ` · ${r.enPortal} en Portal Inmobiliario` : ''}</button></div>
        ${r.ultimaImportacion ? `<p class="muted small" style="margin:10px 2px 0">Última importación: ${fecha(r.ultimaImportacion.fecha, true)}</p>` : ''}
      </div>
      <div><div class="im-box"><div class="im-bh"><h3>Agenda de hoy</h3><button class="ghost small" data-do="agenda">Ver agenda</button></div>
        ${evHoy.length ? evHoy.map((e) => `<div class="in-ev"><b>${esc(e.hora || '—')}</b><span>${esc(e.titulo)}<small>${esc(e.lugar || '')}</small></span>${e.tipo === 'visita' ? (e.orden?.operacion ? `<i class="im-st ok">Orden ${e.orden.operacion}</i>` : '<i class="im-st res">Sin orden</i>') : ''}</div>`).join('') : '<p class="muted small">Nada agendado para hoy. Pídele al Agente: «agenda una visita…».</p>'}</div>
      <div class="im-box"><div class="im-bh"><h3>Actividad reciente</h3>${r.actividad.length ? '<button class="ghost small" data-do="actividad">Ver toda</button>' : ''}</div>
        ${r.actividad.length ? `<ul class="im-act">${r.actividad.slice(0, 4).map((a) => `<li data-ref="${esc(a.ref)}"><i></i><span><b>${esc(a.nombre)}</b> ${esc(a.texto)}<small>${fecha(a.fecha, true)}</small></span></li>`).join('')}</ul>` : '<p class="muted">Aún no hay actividad.</p>'}
      </div></div>
    </div>`}</div>`;
  const host = $('#view-inicio');
  host.onclick = (e) => {
    const k = e.target.closest('[data-go]'); if (k) { const g = k.dataset.go; if (g === 'personas') return personas(); if (g === 'negocios') return window.Negocios.abrir(); return cartera({ op: g === 'todas' ? 'todas' : g, especial: '' }); }
    const at = e.target.closest('[data-esp]'); if (at) return cartera({ especial: at.dataset.esp, op: 'todas' });
    if (e.target.closest('[data-negs]')) return window.Negocios.abrir();
    const li = e.target.closest('[data-ref]'); if (li) { const id = li.dataset.ref; if (id.startsWith('p')) return abrirFicha(id); if (id.startsWith('c')) return abrirPersona(id); }
    const d = e.target.closest('[data-do]')?.dataset.do;
    if (d === 'actividad') return window.Actividad.abrir(); if (d === 'importar') importar(); if (d === 'portales') portales(); if (d === 'agenda') window.Agenda.abrir(); if (d === 'aprende') window.Aprende.abrir(); if (d === 'nuevaProp') formProp(); if (d === 'nuevaPer') formPersona();
    if (d === 'enviar') { window.studio.goHome(); document.querySelector('[data-act="send"]')?.click(); }
  };
  $('#inAg').onsubmit = (e) => { e.preventDefault(); const t = $('#inAgQ').value.trim(); members(() => { window.Agente.vista(); if (t) window.Agente.enviar(t); }, 'El Agente Portalfirma trabaja con tu cuenta. Inicia sesión para usarlo.'); };
}

// ---------- Cartera ----------
// La lista está en React: src/ui/components/functional/cartera/Cartera.tsx. Se vuelve a montar al abrirla,
// así los datos siempre están al día; los filtros quedan en el store (los que llegan aquí se aplican encima).
// La ficha, el detalle de la persona y Portales se dibujan en el mismo contenedor: antes desmontan React (liberar).
const liberar = (host) => { window.ReactUI?.desmontar(host); return host; };
async function cartera(filtros) {
  IM.ficha = null; ir('cartera');
  const el = $('#view-cartera'); liberar(el); window.ReactUI.montar('Cartera', el, { filtros });
  try { await cargar(); } catch {} // IM.data para la ficha y los formularios
}

// ---------- Ficha de la propiedad ----------
// La ficha está en React: src/ui/components/functional/ficha/FichaPropiedad.tsx. Se monta en el mismo contenedor
// que la lista. Volver a abrir la misma ficha (o renderFicha, después de un formulario de aquí) no la desmonta:
// solo sube `vez` y React la recarga, así no salta el scroll. La pestaña elegida queda en el store de React.
function montarFicha() {
  const el = $('#view-cartera'); IM.vez = (IM.vez || 0) + 1;
  if (!el.querySelector('.im-ficha')) liberar(el); // venía de la lista, de Portales o de otra ficha recién montada
  window.ReactUI.montar('FichaPropiedad', el, { id: IM.ficha, vez: IM.vez });
}
async function abrirFicha(id) { ir('cartera'); IM.ficha = id; montarFicha(); try { await cargar(); } catch {} } // IM.data para los formularios
function renderFicha() { if (IM.ficha) montarFicha(); }
async function dropFiles(paths) {
  if (!IM.ficha) return toast('Abre una propiedad para agregarle documentos.');
  try { await api('inmoDocAgregar', IM.ficha, paths); toast(paths.length === 1 ? 'Documento agregado.' : paths.length + ' documentos agregados.'); await cargar(); renderFicha(); } catch (e) { toast(e.message, 4000); }
}

// ---------- Formulario de propiedad ----------
function formProp(p, opt = {}) {
  const n = !p; p = p || { tipo: 'departamento', venta: true, arriendo: false, precioVenta: { moneda: 'UF' }, precioArriendo: { moneda: 'CLP' } };
  // la ventana está en React (ventanas/inmo/Propiedad.tsx): devuelve lo escrito y aquí se arma y se guarda la propiedad
  window.Ventanas.abrir('inmo.propiedad', { p, nuevo: n, tipos: TIPO, alGuardar: async (val) => {
    const o = { id: p.id, titulo: val.titulo.trim(), tipo: val.tipo, venta: val.venta, arriendo: val.arriendo,
      precioVenta: { valor: val.precioVenta, moneda: val.precioVentaM }, precioArriendo: { valor: val.precioArriendo, moneda: val.precioArriendoM },
      amoblado: val.amoblado, descripcion: val.descripcion, notasInternas: val.notasInternas };
    for (const k of ['direccion', 'unidad', 'comuna', 'region', 'rol', 'supTotal', 'supUtil', 'dormitorios', 'banos', 'estacionamientos', 'bodegas', 'gastosComunes']) o[k] = val[k].trim();
    Object.assign(o, val.geo); // coordenadas de la dirección elegida (geolocalización)
    if (val.codigo.trim()) o.codigo = val.codigo.trim();
    if (o.venta && !p.venta) o.estadoVenta = 'disponible'; if (o.arriendo && !p.arriendo) o.estadoArriendo = 'disponible';
    if (!o.venta) o.estadoVenta = null; if (!o.arriendo) o.estadoArriendo = null;
    const r = await api('inmoPropGuardar', o); closeModal(); toast(n ? 'Propiedad creada.' : 'Ficha guardada.'); opt.despues ? opt.despues(r) : abrirFicha(r.id); // si falla, la ventana muestra el error en #pfErr
  } }, { clave: 'modal-26', ancho: true });
}

// ---------- Personas ----------
// La lista está en React: src/ui/components/functional/personas/Personas.tsx (los filtros quedan en el store).
async function personas() {
  IM.persona = null; ir('personas');
  const el = $('#view-personas'); liberar(el); window.ReactUI.montar('Personas', el);
  try { await cargar(); } catch {}
}
// El detalle de la persona está en React: src/ui/components/functional/persona/FichaPersona.tsx (mismo contenedor).
async function abrirPersona(id) {
  ir('personas'); const el = $('#view-personas'); IM.vez = (IM.vez || 0) + 1;
  if (!(IM.persona === id && el.querySelector('.im-ficha'))) liberar(el);
  IM.persona = id; window.ReactUI.montar('FichaPersona', el, { id, vez: IM.vez });
  try { await cargar(); } catch {}
}
// Nueva / Editar persona: en React (src/ui/components/functional/personas/FormPersona.tsx). Se mantiene esta función
// porque la llaman Leads, Negocios y «Gestionar una propiedad».
function formPersona(c, opt = {}) { window.__formPersona(c || null, opt); }

// ---------- Importar desde Convecta (único origen; lo hace el servidor) ----------
async function importar() {
  const espera = (texto) => window.Ventanas.abrir('inmo.espera', { titulo: 'Importando tu cartera', texto, idTexto: 'impTx', icono: 'download' }, { clave: 'modal-27' });
  espera('Leyendo propiedades de Convecta…');
  const off = (x) => { if (x.i && $('#modalCard').dataset.clave === 'modal-27') espera(`Propiedad ${x.i} de ${x.total}…`); }; IM._prog = off;
  try {
    const r = await api('inmoImportar');
    window.Ventanas.abrir('inmo.importada', { r, alVerCartera: () => { closeModal(); cartera({ op: 'todas', especial: '' }); } }, { clave: 'modal-28' });
  } catch (e) { closeModal(); toast('No se pudo importar: ' + e.message, 5000); }
  finally { IM._prog = null; }
}
pf.onInmoProgreso((x) => IM._prog?.(x));

// ---------- Portal Inmobiliario (Mercado Libre) ----------
// El bloque de la ficha está en React (Paneles.tsx); aquí quedan el formulario «Publicar» (Inmo.publicarPI),
// la pantalla Portales y «Vincular avisos existentes», que también se abren desde otras pantallas.
const TIPO_AVISO = { free: 'Gratuita', silver: 'Plata', gold: 'Oro', gold_premium: 'Oro Premium' };
async function publicarModal(p, op, opts = {}) {
  window.Ventanas.abrir('inmo.espera', { titulo: 'Publicar en Portal Inmobiliario', texto: 'Revisando la ficha para Portal Inmobiliario…', icono: 'search' }, { clave: 'modal-29' });
  let r; try { r = await api('mlRevisar', p.id, op, opts); } catch (e) { closeModal(); return toast(e.message, 5000); }
  const sinConexion = r.errores.some((e) => /Conecta la cuenta|WhatsApp de contacto/.test(e));
  const barrioSel = opts.barrio !== undefined ? opts.barrio?.id : p.portalBarrio?.id;
  // la ventana está en React (ventanas/inmo/PortalInmobiliario.tsx); actuales = { tituloPortal, barrio, tipoAviso }
  window.Ventanas.abrir('inmo.publicarPI', { p, op, r, opts, tiposAviso: TIPO_AVISO, barrioSel, sinConexion,
    alCambiarTipo: (actuales) => publicarModal(p, op, actuales),
    alIrPortales: () => { closeModal(); portales(); },
    // falta el WhatsApp de los avisos: se guarda aquí mismo (sin tocar el resto del contacto) y se vuelve a revisar
    alGuardarWhatsApp: async (wa, actuales) => { const est = await api('mlEstado'); await api('mlContacto', { ...(est.contacto || {}), whatsapp: wa }, est.tipoAviso); toast('WhatsApp de los avisos guardado.'); publicarModal(p, op, actuales); },
    alPublicar: async (actuales) => { const r = await api('mlPublicar', p.id, op, actuales); closeModal(); toast(r?.pendiente ? 'Quedó pendiente: el administrador debe aprobar la publicación.' : 'Publicada en Portal Inmobiliario.', r?.pendiente ? 5000 : undefined); await cargar(); renderFicha(); }, // si falla, la ventana muestra el error en #piErr
  }, { clave: 'modal-30', ancho: true });
}

// Pantalla «Portales»: está en React (src/ui/components/functional/cartera/PortalesCartera.tsx), en el mismo contenedor de la lista
async function portales() {
  IM.ficha = null; ir('cartera');
  const el = liberar($('#view-cartera')); window.ReactUI.montar('PortalesCartera', el);
  window.Ayuda?.onView('portales');
  try { await cargar(); } catch {}
}
async function existentesModal() {
  window.Ventanas.abrir('inmo.espera', { titulo: 'Avisos existentes en Portal Inmobiliario', texto: 'Buscando los avisos activos de la cuenta…', icono: 'link' }, { clave: 'modal-31' });
  let l; try { l = await api('mlExistentes'); } catch (e) { closeModal(); return toast(e.message, 5000); }
  const props = IM.data.propiedades.filter((p) => !p.archivada);
  // la ventana está en React (ventanas/inmo/PortalInmobiliario.tsx); filas[i] = { propId, op, ok } de cada aviso
  window.Ventanas.abrir('inmo.avisosExistentes', { l, propiedades: props, alVincular: async (filas) => {
    const sel = l.map((x, i) => ({ ...x, propId: filas[i].propId, op: filas[i].op, ok: filas[i].ok })).filter((x) => x.ok && x.propId);
    const n = await api('mlVincular', sel); closeModal(); toast(`${n} ${n === 1 ? 'aviso vinculado' : 'avisos vinculados'}.`); portales();
  } }, { clave: 'modal-32', ancho: true });
}
pf.onInmoPortal((m) => { toast(m.join(' '), 5000); if (IM.ficha && !$('#view-cartera').classList.contains('hidden')) cargar().then(renderFicha); });

window.Inmo = { existentes: existentesModal, fichaTab: (k) => { if (IM.ficha) window.__ficha?.tab(IM.ficha, k); }, portales, publicarPI: publicarModal, cargar, inicio, cartera, personas, abrirFicha, abrirPersona, dropFiles, importar, formProp, formPersona, VIEWS: INMO_VIEWS, _IM: IM, fichaAbierta: () => !!IM.ficha && !$('#view-cartera').classList.contains('hidden') };
