import { useMemo } from 'react';

// Boceto de la vasija, dibujado a línea (como un apunte de cuaderno): contorno con trazo
// doble, guarda pintada con zigzag y espiral, y guías de construcción punteadas.
// Usa `currentColor`, así toma el color del bloque donde se pone. Es decorativo.

const CUERPO =
  'M112 62 C108 84 100 94 86 106 C46 134 30 196 62 252 C86 296 124 318 160 318 C196 318 234 296 258 252 C290 196 274 134 234 106 C220 94 212 84 208 62';

// Curvas de la guarda (arriba y abajo), que siguen la panza de la vasija.
const yArriba = (x: number) => 148 + 24 * (1 - ((x - 160) / 118) ** 2);
const yAbajo = (x: number) => 204 + 30 * (1 - ((x - 160) / 118) ** 2);

function curva(f: (x: number) => number, x0: number, x1: number, pasos = 24) {
  return Array.from({ length: pasos + 1 }, (_, i) => {
    const x = x0 + ((x1 - x0) * i) / pasos;
    return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${f(x).toFixed(1)}`;
  }).join(' ');
}

export default function BocetoVasija({ className }: { className?: string }) {
  const { zigzag, espiral } = useMemo(() => {
    const n = 14;
    const pts = Array.from({ length: n + 1 }, (_, i) => {
      const x = 50 + (220 * i) / n;
      const y = i % 2 === 0 ? yArriba(x) + 5 : yAbajo(x) - 5;
      return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`;
    }).join(' ');
    // Espiral chica en el centro de la guarda
    const cx = 160;
    const cy = (yArriba(160) + yAbajo(160)) / 2;
    let d = `M${cx} ${cy}`;
    for (let a = 0, r = 0; a <= Math.PI * 5; a += 0.25, r += 0.55) {
      d += ` L${(cx + r * Math.cos(a)).toFixed(1)} ${(cy + r * Math.sin(a)).toFixed(1)}`;
    }
    return { zigzag: pts, espiral: d };
  }, []);

  return (
    <svg
      className={className}
      viewBox="0 0 320 360"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {/* Guías de construcción */}
      <g strokeWidth="1" strokeDasharray="3 7" opacity="0.55">
        <path d="M160 14 V346" />
        <path d="M18 62 H302" />
        <path d="M10 252 H310" />
        <path d="M70 330 H250" />
      </g>

      {/* Trazo doble, como lápiz repasado */}
      <g strokeWidth="1.2" opacity="0.4" transform="translate(2.5 1.5)">
        <path d={CUERPO} />
        <ellipse cx="160" cy="62" rx="48" ry="10" />
      </g>
      <g strokeWidth="2.4">
        <path d={CUERPO} />
        <ellipse cx="160" cy="62" rx="48" ry="10" />
        <path d="M112 62 C130 72 190 72 208 62" strokeWidth="1.4" opacity="0.7" />

        {/* Guarda pintada */}
        <path d={curva(yArriba, 46, 274)} />
        <path d={curva(yAbajo, 42, 278)} />
        <path d={zigzag} strokeWidth="2" />
        <path d={espiral} strokeWidth="1.8" />
      </g>
    </svg>
  );
}
