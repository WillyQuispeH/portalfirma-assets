// EquipoService.reintentar: vuelve la conversación al punto del fallo, vuelve a armar lo confirmado y repite el mensaje.
import { PrismaClient } from '@prisma/client';
import { EquipoService } from '../src/whatsapp/equipo';

const ok = (c: unknown, m: string) => { if (!c) throw new Error('FALLÓ: ' + m); console.log('  ✔ ' + m); };
(async () => {
  const db = new PrismaClient();
  const u = await db.usuario.findFirstOrThrow({ select: { id: true, corredoraId: true } });
  const tenia = await db.waVinculo.findUnique({ where: { usuarioId: u.id } });
  await db.waVinculo.upsert({
    where: { usuarioId: u.id },
    create: { usuarioId: u.id, corredoraId: u.corredoraId, telefono: '56900000000', contactId: 'k-prueba', activo: true },
    update: { activo: true },
  });
  try {
    const eq: any = new EquipoService(db as never, null as never, null as never, null as never, null as never, null as never, null as never);
    const llamadas: any[] = [];
    let atendido: any = null;
    eq.ejecutar = async (c: any, _v: unknown, n: string, a: any) => { llamadas.push({ n, a, texto: c.texto }); return { ok: true }; };
    eq.atender = async (_w: unknown, v: any, cv: any, nuevos: any[]) => {
      const vv = await db.waVinculo.findUniqueOrThrow({ where: { usuarioId: v.usuarioId } });
      atendido = { hilos: (vv.datos as any).hilos, persona: (vv.datos as any).persona, nuevos, contactId: cv.contactId };
      return true;
    };
    const hilo = [
      { role: 'user', content: 'prepárame la orden' },
      { role: 'assistant', content: '¿La envío?' },
      { role: 'user', content: 'sí' },
    ];
    const f: any = { id: 99n, corredoraId: u.corredoraId, usuarioId: u.id, persona: 'pedro', herramienta: 'orden_visita', args: { codigo_propiedad: 'PF-1', confirmado: true }, texto: 'sí', adjuntos: ['https://x/foto.jpg'], hilo };
    const v = await db.waVinculo.findUniqueOrThrow({ where: { usuarioId: u.id } });
    await eq.reintentar({}, f, v);
    ok(llamadas.length === 1 && llamadas[0].n === 'orden_visita' && llamadas[0].a.confirmado === false && llamadas[0].a.codigo_propiedad === 'PF-1', 'lo ya confirmado se arma de nuevo SIN confirmar (mismos datos)');
    ok(atendido.hilos.pedro.length === 2 && atendido.hilos.pedro[1].content === '¿La envío?', 'el hilo vuelve a justo antes del «sí» fallido');
    ok(atendido.nuevos.length === 1 && atendido.nuevos[0].texto === 'sí' && atendido.nuevos[0].adjuntos[0] === 'https://x/foto.jpg', 'se repite el mensaje del corredor (con sus archivos)');
    ok(atendido.persona === 'pedro', 'sigue con el mismo asistente');

    // lo que no estaba confirmado (una lectura que cayó) no se arma de nuevo
    llamadas.length = 0;
    await eq.reintentar({}, { ...f, args: { q: 'x' }, herramienta: 'resumen' }, v);
    ok(llamadas.length === 0, 'una herramienta sin confirmación no repite nada antes (solo el mensaje)');

    // si armarlo de nuevo falla, se avisa y no se responde nada
    atendido = null;
    eq.ejecutar = async () => ({ error: 'No encontré la propiedad PF-1.' });
    await eq.reintentar({}, f, v).then(() => ok(false, 'debía fallar'), (e: Error) => ok(/No encontré la propiedad/.test(e.message), 'si no se puede armar de nuevo, falla con el motivo'));
    ok(atendido === null, '…y no le responde nada al corredor');
  } finally {
    if (!tenia) await db.waVinculo.deleteMany({ where: { usuarioId: u.id, contactId: 'k-prueba' } });
    else await db.waVinculo.update({ where: { usuarioId: u.id }, data: { datos: tenia.datos as never, activo: tenia.activo } });
    await db.$disconnect();
  }
  console.log('fallos-reintento-unit OK');
})().catch((e) => { console.error(e.message); process.exit(1); });
