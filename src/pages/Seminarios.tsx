import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Banknote, CalendarDays, Clock, Flame, MapPin } from 'lucide-react';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { ScrollSmoother } from 'gsap/ScrollSmoother';
import '@/styles/seminarios.css';
import SeminarioForm from '@/components/seminarios/SeminarioForm';
import BocetoVasija from '@/components/seminarios/BocetoVasija';
import { Aparece, Titular, sinMovimiento } from '@/components/seminarios/Animaciones';
import {
  fetchSeminarioPublico,
  esModoDemo,
  fechaCorta,
  fechaLarga,
  hora,
  horario,
  pesos,
  type SeminarioPublico,
} from '@/lib/seminarios';

gsap.registerPlugin(ScrollTrigger, ScrollSmoother);

const ESTILOS = ['Condorhuasi', 'Candelaria', 'Ciénaga', 'Aguada', 'Santa María'];

const MOMENTOS = [
  { titulo: 'Bienvenida con brindis y tapeo' },
  {
    titulo: 'Clase sobre estilos cerámicos del Noroeste argentino y proceso de manufactura',
    detalle: 'Condorhuasi, Candelaria, Ciénaga, Aguada y Santa María',
  },
  { titulo: 'Elección y construcción de tu propia pieza cerámica' },
  { titulo: 'Cena con menú andino' },
];

/** "Cerámica y Arqueología" → la "y" va en itálica, como en el flyer. */
function Nombre({ nombre }: { nombre: string }) {
  const partes = nombre.split(' y ');
  return (
    <>
      {partes.map((parte, i) => (
        <Fragment key={i}>
          {i > 0 && (
            <>
              {' '}
              <em>y</em>{' '}
            </>
          )}
          {parte}
        </Fragment>
      ))}
    </>
  );
}

type Estado =
  | { tipo: 'cargando' }
  | { tipo: 'error' }
  | { tipo: 'no-disponible' }
  | { tipo: 'listo'; seminario: SeminarioPublico };

export default function Seminarios() {
  const { slug } = useParams();
  const [estado, setEstado] = useState<Estado>({ tipo: 'cargando' });
  const inscripcionRef = useRef<HTMLElement>(null);

  const cargar = useCallback(async () => {
    setEstado({ tipo: 'cargando' });
    try {
      const seminario = await fetchSeminarioPublico(slug);
      setEstado(seminario ? { tipo: 'listo', seminario } : { tipo: 'no-disponible' });
    } catch {
      setEstado({ tipo: 'error' });
    }
  }, [slug]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  // Título y descripción propios (para la pestaña y para buscadores). Para el link que se
  // comparte en WhatsApp/Instagram, que no ejecutan JavaScript, ver public/seminarios/compartir.html.
  const nombre = estado.tipo === 'listo' ? estado.seminario.nombre : null;
  useEffect(() => {
    const titleAnterior = document.title;
    const metaDesc = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    const descAnterior = metaDesc?.content;

    document.title = nombre ? `${nombre} · Seminario en Silicer` : 'Seminario · Silicer';
    if (metaDesc) {
      metaDesc.content =
        'Una noche para conocer los estilos cerámicos del Noroeste argentino y su proceso de manufactura, elegir y construir tu propia pieza y cerrar con una cena andina. En Silicer, Río Cuarto.';
    }
    return () => {
      document.title = titleAnterior;
      if (metaDesc && descAnterior !== undefined) metaDesc.content = descAnterior;
    };
  }, [nombre]);

  // Scroll suave, igual que en la landing. Se crea cuando la página ya está dibujada.
  const smootherRef = useRef<ScrollSmoother | null>(null);
  const listo = estado.tipo === 'listo';
  useEffect(() => {
    if (!listo || sinMovimiento()) return;
    window.scrollTo(0, 0);
    const smoother = ScrollSmoother.create({
      wrapper: '#sem-wrapper',
      content: '#sem-content',
      smooth: 1.2,
      effects: false,
    });
    smootherRef.current = smoother;
    ScrollTrigger.refresh();
    return () => {
      smoother.kill();
      smootherRef.current = null;
    };
  }, [listo]);

  const irAlFormulario = (e: React.MouseEvent<HTMLAnchorElement>) => {
    const destino = inscripcionRef.current;
    if (!destino) return;
    e.preventDefault();
    if (smootherRef.current) {
      smootherRef.current.scrollTo(destino, true, 'top top');
    } else {
      destino.scrollIntoView({ behavior: sinMovimiento() ? 'auto' : 'smooth', block: 'start' });
    }
    destino.focus({ preventScroll: true });
  };

  if (estado.tipo !== 'listo') {
    return (
      <div className="seminarios-page">
        <div className="sem-estado" role={estado.tipo === 'cargando' ? 'status' : undefined} aria-busy={estado.tipo === 'cargando'}>
          <img className="sem-logo" src="/logo.svg" alt="Silicer" width={120} height={31} />
          {estado.tipo === 'cargando' && <p>Cargando…</p>}
          {estado.tipo === 'error' && (
            <>
              <h1>No pudimos cargar el seminario</h1>
              <p>Revisá tu conexión e intentá de nuevo.</p>
              <button type="button" className="sem-boton" onClick={cargar}>
                Reintentar
              </button>
            </>
          )}
          {estado.tipo === 'no-disponible' && (
            <>
              <h1>Este seminario no está disponible</h1>
              <p>Puede que ya se haya realizado o que todavía no esté publicado.</p>
              <Link className="sem-boton" to="/">
                Ir al inicio
              </Link>
            </>
          )}
        </div>
      </div>
    );
  }

  const s = estado.seminario;
  const completo = s.lugares_disponibles <= 0;

  return (
    <main className="seminarios-page">
      {/* Solo en desarrollo con ?demo: avisa que nada de lo que se envíe se guarda. */}
      {esModoDemo() && (
        <p className="sem-demo" role="status">
          Modo demo: los datos son de ejemplo y las inscripciones NO se guardan.
        </p>
      )}

      <div id="sem-wrapper">
        <div id="sem-content">
      {/* 1. Portada */}
      <header className="sem-portada">
        <div className="sem-container">
          <img className="sem-logo" src="/logo.svg" alt="Silicer" width={120} height={31} />

          <div className="sem-portada-grid">
            <div className="sem-portada-texto">
              <p className="sem-antetitulo sem-aparece" style={{ ['--sem-delay' as string]: '0s' }}>
                Seminario · {fechaCorta(s.starts_at)} · {hora(s.starts_at)} h
              </p>
              <h1 className="sem-titulo sem-aparece" style={{ ['--sem-delay' as string]: '0.08s' }}>
                <Nombre nombre={s.nombre} />
              </h1>
              {s.bajada && (
                <p className="sem-bajada sem-aparece" style={{ ['--sem-delay' as string]: '0.16s' }}>
                  {s.bajada}
                </p>
              )}
              <a
                className="sem-boton sem-aparece"
                style={{ ['--sem-delay' as string]: '0.24s' }}
                href="#inscripcion"
                onClick={irAlFormulario}
              >
                Quiero inscribirme
              </a>
              <p className="sem-cupo-aviso sem-aparece" style={{ ['--sem-delay' as string]: '0.3s' }}>
                {completo
                  ? 'Cupo completo'
                  : `Cupo limitado: ${s.lugares_disponibles} ${s.lugares_disponibles === 1 ? 'lugar disponible' : 'lugares disponibles'}`}
              </p>
            </div>

            <div className="sem-arco-wrap sem-aparece" style={{ ['--sem-delay' as string]: '0.2s' }}>
              <span className="sem-circulo" aria-hidden="true" />
              <div className="sem-arco">
                <img
                  src="/seminarios/vasija-864.webp"
                  srcSet="/seminarios/vasija-480.webp 480w, /seminarios/vasija-864.webp 864w"
                  sizes="(min-width: 900px) 460px, min(100vw - 48px, 440px)"
                  width={864}
                  height={1037}
                  alt="Vasija de cerámica con una guarda pintada en rojo y negro, sobre una mesa de taller"
                  // React 18 solo reconoce el atributo en minúsculas
                  {...({ fetchpriority: 'high' } as Record<string, string>)}
                />
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* 2. La propuesta — bloque violeta, con el boceto de la vasija */}
      <section className="sem-bloque sem-bloque--violeta" aria-labelledby="propuesta-titulo">
        <Aparece className="sem-container sem-propuesta">
          <BocetoVasija className="sem-boceto" />
          <div className="sem-propuesta-cuerpo">
            <h2 id="propuesta-titulo" className="sem-antetitulo">
              La propuesta
            </h2>
            <p className="sem-propuesta-texto">
              Una noche para conocer los estilos cerámicos del Noroeste argentino y su proceso de manufactura, elegir y
              construir tu propia pieza y cerrar con una cena andina. No hace falta experiencia previa.
            </p>
          </div>
        </Aparece>

        <div className="sem-cinta">
          <p className="sem-solo-lectores">Los cinco estilos: {ESTILOS.join(', ')}.</p>
          <div className="sem-cinta-pista" aria-hidden="true">
            {[0, 1, 2].map(n => (
              <ul key={n}>
                {ESTILOS.map(e => (
                  <li key={e}>{e}</li>
                ))}
              </ul>
            ))}
          </div>
        </div>
      </section>

      {/* 3. La noche en 4 momentos — crema, con borde curvo y el detalle de la guarda */}
      <section className="sem-bloque sem-bloque--crema" aria-labelledby="momentos-titulo">
        <div className="sem-container">
          <img
            className="sem-detalle"
            src="/seminarios/vasija-detalle.webp"
            width={520}
            height={520}
            loading="lazy"
            alt="Detalle de la guarda pintada de una vasija: triángulos escalonados y espirales en rojo y negro"
          />
          <p className="sem-antetitulo">{s.nombre}</p>
          <h2 id="momentos-titulo" className="sem-h2">
            <Titular texto="Una noche en" />
            <br />
            <Titular texto="4 momentos" />
          </h2>
          <ol className="sem-momentos">
            {MOMENTOS.map((m, i) => (
              <Aparece as="li" key={m.titulo} delay={i * 120}>
                <span className="sem-momento-titulo">
                  {m.titulo}
                  {m.detalle && <span className="sem-momento-detalle">{m.detalle}</span>}
                </span>
              </Aparece>
            ))}
          </ol>
        </div>
      </section>

      <section className="sem-bloque sem-bloque--banda" aria-labelledby="pieza-titulo">
        <div className="sem-container">
          <h2 id="pieza-titulo" className="sem-banda-texto">
            <Titular texto="Elegís y construís tu propia vasija" />
          </h2>
        </div>
      </section>

      {/* 4. Quiénes lo dictan — bloque terracota, solo texto */}
      <section className="sem-bloque sem-bloque--crema-2" aria-labelledby="dictan-titulo">
        <div className="sem-container">
          <h2 id="dictan-titulo" className="sem-h2">
            <Titular texto="Quiénes lo dictan" />
          </h2>
          <div className="sem-personas">
            <Aparece as="article" className="sem-persona">
              <h3>Carola Del Bel</h3>
              <p className="sem-persona-rol">Ceramista y dueña de Silicer</p>
              <p>Guía la parte práctica de la noche.</p>
            </Aparece>
            <Aparece as="article" className="sem-persona" delay={150}>
              <h3>Dr. Ezequiel Del Bel</h3>
              <p className="sem-persona-rol">Doctor en arqueología</p>
              <p>Da la clase sobre los estilos cerámicos y su contexto.</p>
            </Aparece>
          </div>
        </div>
      </section>

      {/* 5. Info práctica — foto en duotono violeta con una tarjeta crema encima */}
      <section className="sem-bloque sem-bloque--foto" aria-labelledby="info-titulo">
        <div className="sem-container">
          <Aparece className="sem-tarjeta">
            <h2 id="info-titulo" className="sem-antetitulo">
              Info práctica
            </h2>
            <dl className="sem-info">
              <div className="sem-info-item">
                <span className="sem-icono" aria-hidden="true">
                  <CalendarDays />
                </span>
                <dt>Fecha</dt>
                <dd>{fechaLarga(s.starts_at)}</dd>
              </div>
              <div className="sem-info-item">
                <span className="sem-icono" aria-hidden="true">
                  <Clock />
                </span>
                <dt>Horario</dt>
                <dd>{horario(s.starts_at, s.ends_at)} h</dd>
              </div>
              <div className="sem-info-item">
                <span className="sem-icono" aria-hidden="true">
                  <MapPin />
                </span>
                <dt>Lugar</dt>
                <dd>
                  Silicer
                  <small>Amadeo Mozart 169, Río Cuarto, Córdoba</small>
                </dd>
              </div>
              <div className="sem-info-item">
                <span className="sem-icono" aria-hidden="true">
                  <Banknote />
                </span>
                <dt>Precio</dt>
                <dd>
                  {pesos(s.precio)} por persona
                  <small>Reservás tu lugar con una seña de {pesos(s.sena)}.</small>
                </dd>
              </div>
            </dl>
            <div className="sem-retiro">
              <span className="sem-icono" aria-hidden="true">
                <Flame />
              </span>
              <p>Tu pieza pasa por el horno y la retirás unas 2 semanas después. Te avisamos por WhatsApp.</p>
            </div>
          </Aparece>
        </div>
      </section>

      {/* 6. Inscripción + pie — crema con borde curvo y la acuarela rosada */}
      <div className="sem-bloque sem-bloque--crema-3 sem-final">
        <section id="inscripcion" ref={inscripcionRef} tabIndex={-1} aria-labelledby="inscripcion-titulo">
          <div className="sem-container">
            <p className="sem-antetitulo">Inscripción</p>
            <h2 id="inscripcion-titulo" className="sem-h2 sem-form-titulo">
              <Titular texto="Reservá tu lugar" />
            </h2>
            <Aparece>
              <SeminarioForm seminario={s} />
            </Aparece>
          </div>
        </section>

        <footer className="sem-pie sem-container">
          <img className="sem-logo" src="/logo.svg" alt="Silicer" width={110} height={29} />
          <p>
            Amadeo Mozart 169, Río Cuarto, Córdoba ·{' '}
            <Link to="/">silicer.com.ar</Link>
          </p>
        </footer>
      </div>
        </div>
      </div>
    </main>
  );
}
