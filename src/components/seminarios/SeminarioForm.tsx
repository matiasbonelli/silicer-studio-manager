import { useEffect, useId, useRef, useState } from 'react';
import { z } from 'zod';
import { enviarInscripcion, pedirWhatsApp, pesos, type SeminarioPublico } from '@/lib/seminarios';

// Mismo número que el botón de consultas de la landing.
const WHATSAPP_ESTUDIO = '5493585737156';

const digitos = (s: string) => s.replace(/\D/g, '');

type Campos = {
  firstName: string;
  lastName: string;
  phone: string;
  lugares: string;
  tieneRestricciones: boolean;
  restricciones: string;
  aceptaContacto: boolean;
};

const INICIAL: Campos = {
  firstName: '',
  lastName: '',
  phone: '',
  lugares: '1',
  tieneRestricciones: false,
  restricciones: '',
  aceptaContacto: false,
};

function crearSchema(disponibles: number) {
  return z
    .object({
      firstName: z.string().trim().min(1, 'Contanos tu nombre').max(100, 'Es muy largo'),
      lastName: z.string().trim().min(1, 'Contanos tu apellido').max(100, 'Es muy largo'),
      phone: z
        .string()
        .trim()
        .refine(v => digitos(v).length >= 8 && digitos(v).length <= 15, 'Ingresá un WhatsApp válido, con código de área'),
      lugares: z
        .number({ invalid_type_error: 'Elegí cuántos lugares' })
        .int()
        .min(1, 'Elegí cuántos lugares')
        .max(Math.max(disponibles, 1), `Quedan ${disponibles} lugares`),
      tieneRestricciones: z.boolean(),
      restricciones: z.string().trim().max(500, 'Máximo 500 caracteres'),
      aceptaContacto: z.boolean().refine(v => v, 'Necesitamos tu permiso para escribirte por WhatsApp'),
    })
    .superRefine((v, ctx) => {
      if (v.tieneRestricciones && v.restricciones.length === 0) {
        ctx.addIssue({ code: 'custom', path: ['restricciones'], message: 'Contanos cuáles son tus alergias o restricciones' });
      }
    });
}

type Errores = Partial<Record<keyof Campos, string>>;

interface Props {
  seminario: SeminarioPublico;
}

export default function SeminarioForm({ seminario }: Props) {
  const uid = useId();
  const id = (name: string) => `${uid}-${name}`;

  const [campos, setCampos] = useState<Campos>(INICIAL);
  const [errores, setErrores] = useState<Errores>({});
  const [errorServidor, setErrorServidor] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [website, setWebsite] = useState(''); // campo trampa
  const [exito, setExito] = useState<{ lugares: number } | null>(null);
  const [avisoLector, setAvisoLector] = useState('');

  const colapsoRef = useRef<HTMLDivElement>(null);
  const refs = useRef<Partial<Record<keyof Campos, HTMLElement | null>>>({});

  const disponibles = seminario.lugares_disponibles;
  const lugares = Number(campos.lugares) || 0;
  const total = seminario.precio * lugares;
  const sena = seminario.sena * lugares;

  // El campo de alergias queda fuera del alcance del teclado y del lector de pantalla
  // mientras está cerrado (inert), y se anuncia cuando se abre.
  useEffect(() => {
    const el = colapsoRef.current as (HTMLDivElement & { inert?: boolean }) | null;
    if (el) el.inert = !campos.tieneRestricciones;
  }, [campos.tieneRestricciones]);

  const cambiar = <K extends keyof Campos>(campo: K, valor: Campos[K]) => {
    setCampos(prev => ({ ...prev, [campo]: valor }));
    setErrores(prev => (prev[campo] ? { ...prev, [campo]: undefined } : prev));
  };

  const alternarRestricciones = (marcado: boolean) => {
    // Al desmarcar, se oculta el campo y se borra lo escrito.
    setCampos(prev => ({ ...prev, tieneRestricciones: marcado, restricciones: marcado ? prev.restricciones : '' }));
    setErrores(prev => ({ ...prev, restricciones: undefined }));
    setAvisoLector(marcado ? 'Se abrió un campo para que cuentes tus alergias o restricciones.' : 'Se cerró el campo de alergias.');
  };

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (enviando) return;
    setErrorServidor(null);

    const parsed = crearSchema(disponibles).safeParse({ ...campos, lugares });
    if (!parsed.success) {
      const nuevos: Errores = {};
      for (const issue of parsed.error.issues) {
        const campo = issue.path[0] as keyof Campos;
        if (!nuevos[campo]) nuevos[campo] = issue.message;
      }
      setErrores(nuevos);
      // Lleva el foco al primer campo con error, en el orden en que aparecen.
      const orden: (keyof Campos)[] = ['firstName', 'lastName', 'phone', 'lugares', 'restricciones', 'aceptaContacto'];
      const primero = orden.find(c => nuevos[c]);
      if (primero) refs.current[primero]?.focus();
      return;
    }
    setErrores({});

    setEnviando(true);
    const resultado = await enviarInscripcion(seminario.slug, {
      firstName: campos.firstName.trim(),
      lastName: campos.lastName.trim(),
      phone: campos.phone.trim(),
      lugares,
      tieneRestricciones: campos.tieneRestricciones,
      restricciones: campos.restricciones.trim(),
      aceptaContacto: campos.aceptaContacto,
      website,
    });
    setEnviando(false);

    if (!resultado.ok) {
      // No se pierde nada de lo escrito: el formulario sigue como estaba.
      setErrorServidor(resultado.message);
      return;
    }

    pedirWhatsApp(resultado.inscripcionId);
    setExito({ lugares });
  };

  // ---- Cupo completo ----
  if (disponibles <= 0) {
    const texto = `Hola! Quiero consultar por el seminario ${seminario.nombre}. Vi que el cupo está completo.`;
    return (
      <div className="sem-form-estado">
        <p className="sem-form-estado-titulo">Cupo completo</p>
        <p>Escribinos por WhatsApp y te avisamos si se libera un lugar.</p>
        <a
          className="sem-boton"
          href={`https://wa.me/${WHATSAPP_ESTUDIO}?text=${encodeURIComponent(texto)}`}
          target="_blank"
          rel="noopener noreferrer"
        >
          Consultar por WhatsApp
        </a>
      </div>
    );
  }

  // ---- Inscripción guardada ----
  if (exito) {
    return (
      <div className="sem-form-estado" role="status">
        <p className="sem-form-estado-titulo">Recibimos tu inscripción</p>
        <p>
          Tu lugar queda confirmado cuando registremos la seña. Te escribimos por WhatsApp con los datos para
          abonarla.
        </p>
        <p className="sem-form-resumen">
          {exito.lugares} {exito.lugares === 1 ? 'lugar' : 'lugares'} · Total {pesos(seminario.precio * exito.lugares)} · Seña{' '}
          {pesos(seminario.sena * exito.lugares)}
        </p>
      </div>
    );
  }

  const error = (campo: keyof Campos) =>
    errores[campo] ? (
      <p className="sem-error" id={id(`${campo}-error`)}>
        {errores[campo]}
      </p>
    ) : null;

  const describe = (campo: keyof Campos, extra?: string) =>
    [extra, errores[campo] ? id(`${campo}-error`) : undefined].filter(Boolean).join(' ') || undefined;

  return (
    <form className="sem-form" onSubmit={enviar} noValidate>
      <div className="sem-campos-fila">
        <div className="sem-campo">
          <label htmlFor={id('firstName')}>Nombre</label>
          <input
            id={id('firstName')}
            ref={el => (refs.current.firstName = el)}
            type="text"
            autoComplete="given-name"
            value={campos.firstName}
            onChange={e => cambiar('firstName', e.target.value)}
            aria-invalid={!!errores.firstName}
            aria-describedby={describe('firstName')}
            maxLength={100}
          />
          {error('firstName')}
        </div>
        <div className="sem-campo">
          <label htmlFor={id('lastName')}>Apellido</label>
          <input
            id={id('lastName')}
            ref={el => (refs.current.lastName = el)}
            type="text"
            autoComplete="family-name"
            value={campos.lastName}
            onChange={e => cambiar('lastName', e.target.value)}
            aria-invalid={!!errores.lastName}
            aria-describedby={describe('lastName')}
            maxLength={100}
          />
          {error('lastName')}
        </div>
      </div>

      <div className="sem-campo">
        <label htmlFor={id('phone')}>WhatsApp</label>
        <input
          id={id('phone')}
          ref={el => (refs.current.phone = el)}
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          value={campos.phone}
          onChange={e => cambiar('phone', e.target.value)}
          aria-invalid={!!errores.phone}
          aria-describedby={describe('phone', id('phone-ayuda'))}
          maxLength={30}
        />
        <p className="sem-ayuda" id={id('phone-ayuda')}>
          Te escribimos a este número para confirmar tu lugar.
        </p>
        {error('phone')}
      </div>

      <div className="sem-campo">
        <label htmlFor={id('lugares')}>Cantidad de lugares</label>
        <select
          id={id('lugares')}
          ref={el => (refs.current.lugares = el)}
          value={campos.lugares}
          onChange={e => cambiar('lugares', e.target.value)}
          aria-invalid={!!errores.lugares}
          aria-describedby={describe('lugares', id('totales'))}
        >
          {Array.from({ length: disponibles }, (_, i) => i + 1).map(n => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
        <p className="sem-totales" id={id('totales')} aria-live="polite">
          Total <strong>{pesos(total)}</strong> · Seña para reservar <strong>{pesos(sena)}</strong>
        </p>
        {error('lugares')}
      </div>

      <div className="sem-campo sem-campo-check">
        <input
          id={id('tieneRestricciones')}
          type="checkbox"
          checked={campos.tieneRestricciones}
          onChange={e => alternarRestricciones(e.target.checked)}
          aria-expanded={campos.tieneRestricciones}
          aria-controls={id('restricciones-panel')}
        />
        <label htmlFor={id('tieneRestricciones')}>Tengo alergias o restricciones alimentarias</label>
      </div>

      <div
        id={id('restricciones-panel')}
        ref={colapsoRef}
        className="sem-colapso"
        data-abierto={campos.tieneRestricciones}
      >
        <div className="sem-colapso-interior">
          <div className="sem-campo">
            <label htmlFor={id('restricciones')}>Contanos cuáles</label>
            <textarea
              id={id('restricciones')}
              ref={el => (refs.current.restricciones = el)}
              rows={3}
              value={campos.restricciones}
              onChange={e => cambiar('restricciones', e.target.value)}
              aria-invalid={!!errores.restricciones}
              aria-describedby={describe('restricciones', id('restricciones-ayuda'))}
              maxLength={500}
            />
            <p className="sem-ayuda" id={id('restricciones-ayuda')}>
              Por ejemplo: celiaquía, vegetarianismo o alergia a los frutos secos. Si venís con alguien, aclaranos de
              quién se trata.
            </p>
            {error('restricciones')}
          </div>
        </div>
      </div>
      <p className="sem-solo-lectores" role="status">
        {avisoLector}
      </p>

      <div className="sem-campo sem-campo-check">
        <input
          id={id('aceptaContacto')}
          ref={el => (refs.current.aceptaContacto = el)}
          type="checkbox"
          checked={campos.aceptaContacto}
          onChange={e => cambiar('aceptaContacto', e.target.checked)}
          aria-invalid={!!errores.aceptaContacto}
          aria-describedby={describe('aceptaContacto')}
        />
        <label htmlFor={id('aceptaContacto')}>Acepto que Silicer me contacte por WhatsApp por esta inscripción</label>
      </div>
      {error('aceptaContacto')}

      {/* Campo trampa: invisible para las personas; los bots suelen completarlo. */}
      <div className="sem-trampa" aria-hidden="true">
        <label htmlFor={id('website')}>Sitio web</label>
        <input
          id={id('website')}
          type="text"
          tabIndex={-1}
          autoComplete="off"
          value={website}
          onChange={e => setWebsite(e.target.value)}
        />
      </div>

      {errorServidor && (
        <p className="sem-error sem-error-servidor" role="alert">
          {errorServidor}
        </p>
      )}

      <button type="submit" className="sem-boton sem-form-boton" disabled={enviando}>
        {enviando ? 'Enviando…' : 'Quiero inscribirme'}
      </button>
    </form>
  );
}
