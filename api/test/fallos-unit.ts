// Prueba de los fallos del asistente de WhatsApp (wa_fallos) contra asset_dev, con equipo y wechatia falsos:
//  node -r ts-node/register test/fallos-unit.ts   (con DATABASE_URL de asset_dev; crea y borra sus propias filas)
import { PrismaClient } from '@prisma/client';
import { EquipoService } from '../src/whatsapp/equipo';
import { FallosWaService } from '../src/whatsapp/fallos';

const ok = (c: unknown, m: string) => {
  if (!c) throw new Error('FALLÓ: ' + m);
  console.log('  ✔ ' + m);
};
(async () => {
  const db = new PrismaClient();
  const u = await db.usuario.findFirstOrThrow({ select: { id: true, corredoraId: true } });
  const tenia = await db.waVinculo.findUnique({ where: { usuarioId: u.id } });
  const hilo = [{ role: 'user', content: 'sí' }];
  const limpiar = () => db.waFallo.deleteMany({ where: { usuarioId: u.id, herramienta: { startsWith: 'prueba_' } } });
  await limpiar();
  try {
    // ---- anotar fallos
    const eq: any = new EquipoService(
      db as never,
      null as never,
      null as never,
      null as never,
      null as never,
      null as never,
      null as never,
    );
    const c = { corredoraId: u.corredoraId, usuarioId: u.id, nombre: 'T', admin: true, texto: 'sí', adjuntos: [] };
    const turno = { persona: 'pedro', hilo, texto: 'sí', adjuntos: [] };
    eq.ejecutar = async (_c: unknown, _v: unknown, n: string, a: any) => {
      if (n === 'prueba_excepcion') throw new Error('Read failed');
      if (n === 'prueba_error') return { error: 'Portalfirma no respondió' };
      if (n === 'prueba_estado') return { error: 'Primero hay que preparar la orden' };
      return { ok: true, a };
    };
    await eq.ejecutarAnotando(c, {}, 'prueba_excepcion', { confirmado: true }, turno).catch(() => null);
    await eq.ejecutarAnotando(c, {}, 'prueba_excepcion', { confirmado: true }, turno).catch(() => null);
    const n = await db.waFallo.findMany({ where: { usuarioId: u.id, herramienta: 'prueba_excepcion' } });
    ok(n.length === 1 && n[0].intentos === 2, 'una excepción repetida en el mismo turno deja UNA fila (2 intentos)');
    await eq.ejecutarAnotando(c, {}, 'prueba_error', { confirmado: true }, turno);
    ok(
      (await db.waFallo.count({ where: { herramienta: 'prueba_error' } })) === 1,
      'un error al ejecutar lo confirmado queda anotado',
    );
    await eq.ejecutarAnotando(c, {}, 'prueba_error', { confirmado: false }, { ...turno, texto: 'otro' });
    ok(
      (await db.waFallo.count({ where: { herramienta: 'prueba_error' } })) === 1,
      'un error al preparar (sin confirmar) NO es un fallo',
    );
    await eq.ejecutarAnotando(c, {}, 'prueba_estado', { confirmado: true }, turno);
    ok(
      (await db.waFallo.count({ where: { herramienta: 'prueba_estado' } })) === 0,
      'falta de preparación/confirmación NO es un fallo',
    );

    // ---- reintentar / descartar
    await db.waVinculo.upsert({
      where: { usuarioId: u.id },
      create: {
        usuarioId: u.id,
        corredoraId: u.corredoraId,
        telefono: '56900000000',
        contactId: 'k-prueba',
        activo: true,
      },
      update: { activo: true, contactId: tenia?.contactId || 'k-prueba' },
    });
    let modo: 'bien' | 'otra' | 'cae' = 'bien';
    const equipoFalso = {
      reintentar: async (_w: unknown, f: any) => {
        await new Promise((r) => setTimeout(r, 150));
        if (modo === 'cae') throw new Error('El asistente no pudo responder');
        if (modo === 'otra')
          await db.waFallo.create({
            data: {
              corredoraId: f.corredoraId,
              usuarioId: f.usuarioId,
              persona: 'pedro',
              herramienta: f.herramienta,
              args: {},
              texto: 'sí',
              hilo: [],
              error: 'sigue fallando',
            },
          });
      },
    };
    const s = new FallosWaService(db as never, equipoFalso as never, { cliente: async () => ({}) } as never);
    const id = String(n[0].id);
    const lista = await s.lista(u.corredoraId);
    ok(
      lista.some((x) => x.id === id && x.estado === 'pendiente' && x.asistente === 'pedro'),
      'la lista muestra el fallo pendiente',
    );

    modo = 'cae';
    await s.reintentar(u.corredoraId, id, 'soporte@x').then(
      () => ok(false, 'debía fallar'),
      (e) => ok(/no pudo responder/.test(e.message), 'si el reintento cae, avisa'),
    );
    ok(
      (await db.waFallo.findUnique({ where: { id: BigInt(id) } }))!.estado === 'pendiente',
      '…y el fallo sigue pendiente para volver a intentar',
    );

    modo = 'bien';
    const dos = await Promise.allSettled([s.reintentar(u.corredoraId, id, 'a'), s.reintentar(u.corredoraId, id, 'b')]);
    ok(
      dos.filter((x) => x.status === 'fulfilled').length === 1 &&
        dos.filter((x) => x.status === 'rejected').length === 1,
      'dos clics a la vez: solo uno reintenta',
    );
    const f1 = await db.waFallo.findUnique({ where: { id: BigInt(id) } });
    ok(
      f1!.estado === 'resuelto' && !!f1!.reintentadoEn && !!f1!.reintentadoPor,
      'reintento exitoso: queda «resuelto» con quién y cuándo',
    );
    await s.reintentar(u.corredoraId, id, 'c').then(
      () => ok(false, 'debía rechazar'),
      (e) => ok(/ya se atendió/.test(e.message), 'un fallo resuelto no se reintenta de nuevo'),
    );

    modo = 'otra';
    const id2 = String((await db.waFallo.findFirstOrThrow({ where: { herramienta: 'prueba_error' } })).id);
    const r = await s.reintentar(u.corredoraId, id2, 'a');
    ok(
      r.resuelto === false && r.error === 'sigue fallando',
      'si vuelve a fallar, lo dice y queda el fallo nuevo pendiente',
    );
    ok(
      (await s.lista(u.corredoraId)).filter((x) => x.herramienta === 'prueba_error' && x.estado === 'pendiente')
        .length === 1,
      'la lista no repite el fallo viejo',
    );

    const nuevo = (await s.lista(u.corredoraId)).find(
      (x) => x.herramienta === 'prueba_error' && x.estado === 'pendiente',
    )!;
    await s.descartar(u.corredoraId, nuevo.id, 'a');
    ok(
      (await db.waFallo.findUnique({ where: { id: BigInt(nuevo.id) } }))!.estado === 'descartado',
      'descartar lo da por atendido',
    );
    await s.reintentar('00000000-0000-4000-8000-000000000000', id, 'a').then(
      () => ok(false, 'debía rechazar'),
      (e) => ok(/No encontré/.test(e.message), 'un fallo de otra corredora no se toca'),
    );
  } finally {
    await limpiar();
    if (!tenia) await db.waVinculo.deleteMany({ where: { usuarioId: u.id, contactId: 'k-prueba' } });
    await db.$disconnect();
  }
  console.log('fallos-unit OK');
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
