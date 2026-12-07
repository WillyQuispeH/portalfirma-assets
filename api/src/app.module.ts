import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import { LimiteGuard } from './comun/limite.guard';
import { archivoEnv, validarEnv } from './config/env';
import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './auth/auth.module';
import { UsuariosController } from './usuarios/usuarios.controller';
import { SaludController } from './salud/salud.controller';
import { ActividadModule } from './comun/actividad.service';
import { ActividadController } from './comun/actividad.controller';
import { PersonasController } from './personas/personas.controller';
import { PersonasService } from './personas/personas.service';
import { PropiedadesController } from './propiedades/propiedades.controller';
import { PropiedadesService } from './propiedades/propiedades.service';
import { ConvectaController, ConvectaService } from './propiedades/convecta';
import { KonverController, KonverService } from './conexiones/konver';
import { AprobacionesPiController, AprobacionesPiService } from './conexiones/aprobaciones-pi';
import { CorredoraDocController, CorredoraDocService } from './documentos/corredora-doc';
import { PlantillasDocController, PlantillasDocService } from './documentos/plantillas-doc';
import { TiposDocumentoController, TiposDocumentoService } from './documentos/tipos-documento';
import { SoporteTiposDocumentoController, SoporteTiposDocumentoService } from './soporte/soporte-tipos-documento';
import { DominioIaController, DominioIaService } from './propiedades/dominio-ia';
import { FeedsController } from './propiedades/feeds';
import { ArchivosModule } from './archivos/archivos';
import { NegociosController, NegociosService } from './negocios/negocios';
import { NegocioAccionesController, NegocioAccionesService } from './negocios/negocio-acciones';
import { EventosController, EventosService } from './agenda/eventos';
import { LeadsController, LeadsService } from './leads/leads';
import { FirmasController, FirmasService } from './firmas/firmas';
import { AgenteController, AgenteService } from './agente/agente';
import { ReglasNotarialesController, ReglasNotarialesService } from './plataforma/reglas-notariales';
import { CifradoService } from './conexiones/cifrado';
import { ConexionesController, ConexionesService } from './conexiones/conexiones';
import { PortalfirmaOAuth } from './conexiones/portalfirma.oauth';
import { PortalfirmaController, PortalfirmaService } from './conexiones/portalfirma';
import { PortalfirmaApiController, PortalfirmaApiService } from './conexiones/portalfirma-api';
import { FotoController, FotoService } from './usuarios/foto';
import { MercadoLibreOAuth } from './conexiones/mercadolibre.oauth';
import { GoogleEmpresaOAuth, GoogleOAuth } from './conexiones/google.oauth';
import { GoogleService } from './conexiones/google';
import { MercadoLibreController, MercadoLibreService } from './conexiones/mercadolibre';
import { ContadoresController, RegistrosController, RegistrosService } from './registros/registros';
import { CanalesController, WechatiaController, WechatiaService } from './whatsapp/wechatia';
import { ProgramadosController, ProgramadosService } from './whatsapp/programados';
import { AvisosController, AvisosService } from './avisos/avisos';
import { FirmasRondaController, FirmasRondaService, PortalfirmaEventosController } from './firmas/ronda';
import { IaService } from './whatsapp/ia';
import { IaAppController } from './ia/ia-app';
import { TranscripcionService } from './ia/transcripcion';
import { EnviadosController, EnviadosService } from './whatsapp/enviados';
import { EjecutivoController, EjecutivoService } from './whatsapp/ejecutivo';
import { EquipoService } from './whatsapp/equipo';
import { FotosWaService } from './whatsapp/fotos-wa';
import { OrdenVisitaController, OrdenVisitaService } from './whatsapp/orden-visita';
import { PdfService } from './documentos/pdf.service';
import { EnvioFirmaService, EnvioPdfController, PosicionesFirmaController } from './documentos/envio-firma';
import { ExtraerFirmantesController, ExtraerFirmantesService } from './documentos/extraer-firmantes';
import { LeerComprobanteController, LeerComprobanteService } from './documentos/leer-comprobante';
import { CartaOfertaController, CartaOfertaService } from './negocios/carta-oferta';
import { ContratoArriendoController, ContratoArriendoService } from './negocios/contrato-arriendo';
import { MandatoArriendoController, MandatoArriendoService } from './negocios/mandato-arriendo';
import { MandatoVentaController, MandatoVentaService } from './negocios/mandato-venta';
import { EscrituraCompraventaController, EscrituraCompraventaService } from './negocios/escritura-compraventa';
import { PromesaCompraventaController, PromesaCompraventaService } from './negocios/promesa-compraventa';
import { ActaEntregaController, ActaEntregaService } from './negocios/acta-entrega';
import { ActaPdfController, ActaPdfService } from './whatsapp/acta-pdf';
import { AyudasHerramientas } from './whatsapp/herramientas/ayudas';
import { HerramientasRegistro } from './whatsapp/herramientas/registro';
import { HerramientasNegocios } from './whatsapp/herramientas/negocios';
import { HerramientasPropiedades } from './whatsapp/herramientas/propiedades';
import { HerramientasDocumentos } from './whatsapp/herramientas/documentos';
import { HerramientasFirmas } from './whatsapp/herramientas/documentos-firmas';
import { LeadsWaService } from './whatsapp/leads-wa';
import { AvisoLeadController, AvisoLeadService } from './whatsapp/aviso-lead';
import { AvisoFirmaService } from './whatsapp/aviso-firma';
import { AvisoAprobacionService } from './whatsapp/aviso-aprobacion';
import { EnlacesCortosController, EnlacesCortosService } from './archivos/enlaces-cortos';
import { ClientesService } from './whatsapp/clientes';
import { PostventaWaService } from './whatsapp/postventa';
import { ObservadorController, ObservadorService } from './whatsapp/observador';
import { EvaluacionController, EvaluacionService } from './whatsapp/evaluacion';
import { ConfirmacionVisitaController, ConfirmacionVisitaService } from './whatsapp/confirmacion-visita';
import { RecordatorioVisitaService } from './whatsapp/recordatorio-visita';
import { SoporteController, SoporteService } from './soporte/soporte';
import { SoporteMetaController, SoporteMetaService } from './soporte/soporte-meta';
import { IncidenciasController, IncidenciasService } from './soporte/incidencias';
import { SoporteWaController, SoporteWaService } from './soporte/soporte-wa';
import { SoporteIaController, SoporteIaService } from './soporte/soporte-ia';
import { FallosWaService } from './whatsapp/fallos';
import { SoportePersonasController, SoportePersonasService } from './soporte/soporte-personas';
import { SoporteNegociosController, SoporteNegociosService } from './soporte/soporte-negocios';
import { SoportePlantillasController, SoportePlantillasService } from './soporte/soporte-plantillas';
import { SoporteDocumentosController, SoporteDocumentosService } from './soporte/soporte-documentos';
import { SoportePropiedadesController, SoportePropiedadesService } from './soporte/soporte-propiedades';
import { SoporteIntegracionesController, SoporteIntegracionesService } from './soporte/soporte-integraciones';
import {
  SoporteUsuarioIntegracionesController,
  SoporteUsuarioIntegracionesService,
} from './soporte/soporte-usuario-integraciones';
import { PublicacionAutoService } from './conexiones/publicacion-auto';
import { ChilepropiedadesController, ChilepropiedadesService } from './conexiones/chilepropiedades';
import { DocumentoRevisionService } from './whatsapp/documento-revision';
import { RevisionContratoWaService } from './whatsapp/revision-contrato';
import { ActaVisitaController, ActaVisitaService } from './whatsapp/acta-visita';
import { LectorController, LectorService } from './whatsapp/lector';
import { AsistentesConfigController, AsistentesConfigService } from './whatsapp/asistentes-config';
import { LeadsEnvioController, PuenteService } from './whatsapp/puente';
import { DictadoService } from './propiedades/dictado';
import { PropiedadesAccionesController, PropiedadesAccionesService } from './propiedades/propiedades-acciones';
import { PersonasAccionesService } from './personas/personas-acciones';
import { AgendaAccionesController, AgendaAccionesService } from './agenda/agenda-acciones';
import { LeadsAccionesController, LeadsAccionesService } from './leads/leads-acciones';
import { AnalisisLeadService } from './leads/analisis-lead';
import { SugerenciasController, SugerenciasService } from './leads/sugerencias';
import { CorredorPerfilController, CorredorPerfilService } from './usuarios/corredor-perfil';
import { PortalInmobiliarioController, PortalInmobiliarioService } from './conexiones/portal-inmobiliario';
import { CanalesEventosController, CanalesMetaController, ChannelsService } from './canales/channels';
import { ProcesarCanalesService } from './canales/procesar';
import { ChannelsHttp } from './canales/channels-http';
import { SitioWebController, SitioWebService, SoporteSitioWebController } from './sitio-web/sitio-web';
import { LlaveWebGuard, LogoWebController, PublicoWebController } from './sitio-web/publico';
import { DocsWebController } from './sitio-web/docs';
import { AdobePdfService } from './documentos/adobe-pdf';
import { NotaryController, RevisionNotarialController, RevisionNotarialService } from './documentos/revision-notarial';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: archivoEnv(), validate: validarEnv }),
    // por usuario (LimiteGuard): una app abierta pide avisos cada 3 s + sincronización; 300/min deja holgura
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 300 }]),
    PrismaModule,
    AuthModule,
    ActividadModule,
    ArchivosModule,
  ],
  controllers: [
    RevisionNotarialController,
    NotaryController,
    SoporteMetaController,
    DominioIaController,
    PlantillasDocController,
    TiposDocumentoController,
    CorredoraDocController,
    ConvectaController,
    AprobacionesPiController,
    KonverController,
    PortalfirmaApiController,
    FotoController,
    PosicionesFirmaController,
    EnvioPdfController,
    ExtraerFirmantesController,
    LeerComprobanteController,
    UsuariosController,
    SaludController,
    PropiedadesController,
    FeedsController,
    SitioWebController,
    SoporteSitioWebController,
    DocsWebController,
    LogoWebController,
    PublicoWebController,
    PersonasController,
    ActividadController,
    NegociosController,
    NegocioAccionesController,
    EventosController,
    LeadsController,
    AvisoLeadController,
    EnlacesCortosController,
    LeadsEnvioController,
    FirmasController,
    RegistrosController,
    ContadoresController,
    ConexionesController,
    PortalfirmaController,
    MercadoLibreController,
    AgenteController,
    ReglasNotarialesController,
    WechatiaController,
    CanalesController,
    IaAppController,
    ProgramadosController,
    AvisosController,
    FirmasRondaController,
    PortalfirmaEventosController,
    EnviadosController,
    EjecutivoController,
    ObservadorController,
    LectorController,
    AsistentesConfigController,
    EvaluacionController,
    OrdenVisitaController,
    CartaOfertaController,
    ContratoArriendoController,
    MandatoArriendoController,
    MandatoVentaController,
    EscrituraCompraventaController,
    PromesaCompraventaController,
    ActaEntregaController,
    ActaPdfController,
    ConfirmacionVisitaController,
    SoporteController,
    IncidenciasController,
    SoporteWaController,
    SoporteIaController,
    SoportePersonasController,
    SoporteNegociosController,
    SoportePlantillasController,
    SoporteTiposDocumentoController,
    SoporteDocumentosController,
    SoportePropiedadesController,
    SoporteIntegracionesController,
    SoporteUsuarioIntegracionesController,
    ChilepropiedadesController,
    ActaVisitaController,
    PropiedadesAccionesController,
    AgendaAccionesController,
    LeadsAccionesController,
    SugerenciasController,
    CorredorPerfilController,
    PortalInmobiliarioController,
    CanalesMetaController,
    CanalesEventosController,
  ],
  // el límite de intentos va antes que la sesión: un login fallido también cuenta
  providers: [
    { provide: APP_GUARD, useClass: LimiteGuard },
    AdobePdfService,
    RevisionNotarialService,
    PropiedadesService,
    ConvectaService,
    KonverService,
    AprobacionesPiService,
    CorredoraDocService,
    PlantillasDocService,
    TiposDocumentoService,
    DominioIaService,
    PersonasService,
    NegociosService,
    NegocioAccionesService,
    EventosService,
    LeadsService,
    FirmasService,
    RegistrosService,
    CifradoService,
    PortalfirmaOAuth,
    MercadoLibreOAuth,
    GoogleOAuth,
    GoogleEmpresaOAuth,
    GoogleService,
    ConexionesService,
    PortalfirmaService,
    PortalfirmaApiService,
    FotoService,
    MercadoLibreService,
    AgenteService,
    ReglasNotarialesService,
    WechatiaService,
    ProgramadosService,
    AvisosService,
    EquipoService,
    FotosWaService,
    OrdenVisitaService,
    PdfService,
    EnvioFirmaService,
    ExtraerFirmantesService,
    LeerComprobanteService,
    CartaOfertaService,
    ContratoArriendoService,
    MandatoArriendoService,
    MandatoVentaService,
    EscrituraCompraventaService,
    PromesaCompraventaService,
    ActaEntregaService,
    ActaPdfService,
    AyudasHerramientas,
    HerramientasRegistro,
    HerramientasNegocios,
    HerramientasPropiedades,
    HerramientasDocumentos,
    HerramientasFirmas,
    TranscripcionService,
    FirmasRondaService,
    IaService,
    EnviadosService,
    EjecutivoService,
    LeadsWaService,
    SitioWebService,
    LlaveWebGuard,
    AvisoLeadService,
    AvisoFirmaService,
    AvisoAprobacionService,
    EnlacesCortosService,
    ClientesService,
    PostventaWaService,
    ObservadorService,
    LectorService,
    AsistentesConfigService,
    PuenteService,
    EvaluacionService,
    ConfirmacionVisitaService,
    RecordatorioVisitaService,
    SoporteService,
    SoporteMetaService,
    IncidenciasService,
    SoporteWaService,
    SoporteIaService,
    FallosWaService,
    SoportePersonasService,
    SoporteNegociosService,
    SoportePlantillasService,
    SoporteTiposDocumentoService,
    SoporteDocumentosService,
    SoportePropiedadesService,
    SoporteIntegracionesService,
    SoporteUsuarioIntegracionesService,
    PublicacionAutoService,
    ChilepropiedadesService,
    DocumentoRevisionService,
    RevisionContratoWaService,
    ActaVisitaService,
    DictadoService,
    PropiedadesAccionesService,
    PersonasAccionesService,
    AgendaAccionesService,
    LeadsAccionesService,
    AnalisisLeadService,
    SugerenciasService,
    CorredorPerfilService,
    PortalInmobiliarioService,
    ChannelsService,
    ChannelsHttp,
    ProcesarCanalesService,
  ],
})
export class AppModule {}
