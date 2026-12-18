import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { X } from 'lucide-react';
import { fetchSeminarioPublico, fechaCorta, type SeminarioPublico } from '@/lib/seminarios';

const CLAVE_CERRADO = 'silicer-aviso-seminario-cerrado';

/** Barra fina arriba de la landing que anuncia el próximo seminario. Solo aparece si hay un
 * seminario activo, con fecha futura y con lugares. Se puede cerrar y no vuelve a aparecer
 * durante esa visita. Si algo falla al consultarlo, no se muestra nada (la landing sigue igual). */
export default function AvisoSeminario() {
  const [seminario, setSeminario] = useState<SeminarioPublico | null>(null);
  const [cerrado, setCerrado] = useState(() => {
    try {
      return sessionStorage.getItem(CLAVE_CERRADO) === '1';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (cerrado) return;
    let activo = true;
    fetchSeminarioPublico()
      .then(s => {
        if (activo) setSeminario(s);
      })
      .catch(() => {});
    return () => {
      activo = false;
    };
  }, [cerrado]);

  if (cerrado || !seminario) return null;
  if (new Date(seminario.starts_at).getTime() <= Date.now()) return null;
  if (seminario.lugares_disponibles <= 0) return null;

  const cerrar = () => {
    try {
      sessionStorage.setItem(CLAVE_CERRADO, '1');
    } catch {
      /* sin sessionStorage: se cierra igual hasta recargar */
    }
    setCerrado(true);
  };

  return (
    <div className="landing-aviso" role="region" aria-label="Próximo seminario">
      <p className="landing-aviso-texto">
        <span className="landing-aviso-nombre">Seminario {seminario.nombre}</span>
        <span className="landing-aviso-sep" aria-hidden="true">
          ·
        </span>
        <span>{fechaCorta(seminario.starts_at)}</span>
        <span className="landing-aviso-extra">
          <span className="landing-aviso-sep" aria-hidden="true">
            ·
          </span>
          Cupo limitado
        </span>
        <Link to="/seminarios" className="landing-aviso-link">
          Inscribite →
        </Link>
      </p>
      <button type="button" className="landing-aviso-cerrar" onClick={cerrar} aria-label="Cerrar aviso">
        <X size={14} aria-hidden="true" />
      </button>

      <style>{`
        .landing-aviso {
          position: relative;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 0.45rem 2.5rem;
          background-color: var(--landing-primary);
          color: #fff;
          font-family: var(--landing-font-body);
          font-size: var(--landing-text-small);
          line-height: 1.3;
          text-align: center;
        }
        .landing-aviso .landing-aviso-texto {
          margin: 0;
          color: #fff;
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          justify-content: center;
          gap: 0.15rem 0.5rem;
        }
        .landing-aviso-nombre { font-weight: 700; }
        .landing-aviso .landing-aviso-link {
          color: #fff;
          font-weight: 700;
          text-decoration: underline;
          text-underline-offset: 3px;
        }
        .landing-aviso-link:focus-visible,
        .landing-aviso-cerrar:focus-visible {
          outline: 2px solid currentColor;
          outline-offset: 3px;
          border-radius: 2px;
        }
        .landing-aviso-cerrar {
          position: absolute;
          right: 0.6rem;
          top: 50%;
          transform: translateY(-50%);
          display: grid;
          place-items: center;
          width: 28px;
          height: 28px;
          background: none;
          border: none;
          color: inherit;
          cursor: pointer;
          opacity: 0.85;
        }
        .landing-aviso-cerrar:hover { opacity: 1; }
        @media (max-width: 640px) {
          .landing-aviso-extra { display: none; }
        }
      `}</style>
    </div>
  );
}
