import { supabase } from '@/integrations/supabase/client';

/** Datos públicos de un seminario (lo que devuelve la función get_seminario_publico).
 * Nunca incluye datos de inscriptos. */
export interface SeminarioPublico {
  id: string;
  slug: string;
  nombre: string;
  bajada: string | null;
  starts_at: string;
  ends_at: string;
  precio: number;
  sena: number;
  cupo: number;
  lugares_disponibles: number;
}

// Las funciones de seminarios son nuevas y todavía no están en los tipos generados de
// Supabase (src/integrations/supabase/types.ts); este wrapper las llama sin tipar el nombre.
type RpcResult = Promise<{ data: unknown; error: { message: string } | null }>;
const rpc = supabase.rpc.bind(supabase) as unknown as (fn: string, args?: Record<string, unknown>) => RpcResult;

/** Sin slug devuelve el próximo seminario activo con fecha futura (lo usa la barra de la
 * landing). Con slug, ese seminario si está activo. Devuelve null si no hay ninguno. */
export async function fetchSeminarioPublico(slug?: string): Promise<SeminarioPublico | null> {
  // Solo en desarrollo (`npm run dev`): con ?demo=1 en la URL se muestra un seminario de
  // ejemplo, para poder ver la página aunque el seminario real todavía esté inactivo. En
  // producción este bloque no existe (import.meta.env.DEV es false y el build lo descarta).
  if (import.meta.env.DEV && new URLSearchParams(window.location.search).has('demo')) {
    return {
      id: 'demo',
      slug: slug ?? 'ceramica-y-arqueologia',
      nombre: 'Cerámica y Arqueología',
      bajada: 'Un viaje al pasado',
      starts_at: '2027-01-07T18:00:00-03:00',
      ends_at: '2027-01-07T22:00:00-03:00',
      precio: 75000,
      sena: 37500,
      cupo: 10,
      lugares_disponibles: 10,
    };
  }

  const { data, error } = await rpc('get_seminario_publico', { p_slug: slug ?? null });
  if (error) throw new Error(error.message);
  return (data as SeminarioPublico | null) ?? null;
}

const TZ = 'America/Argentina/Cordoba';

const capitalizar = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "Jueves 7 de enero" (sin año). */
export function fechaCorta(iso: string): string {
  const parts = new Intl.DateTimeFormat('es-AR', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' })
    .formatToParts(new Date(iso));
  const get = (type: string) => parts.find(p => p.type === type)?.value ?? '';
  return `${capitalizar(get('weekday'))} ${get('day')} de ${get('month')}`;
}

/** "Jueves 7 de enero de 2027". */
export function fechaLarga(iso: string): string {
  const year = new Intl.DateTimeFormat('es-AR', { timeZone: TZ, year: 'numeric' }).format(new Date(iso));
  return `${fechaCorta(iso)} de ${year}`;
}

/** "18:00" */
export function hora(iso: string): string {
  return new Intl.DateTimeFormat('es-AR', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false })
    .format(new Date(iso));
}

/** "18:00 a 22:00" */
export function horario(startsAt: string, endsAt: string): string {
  return `${hora(startsAt)} a ${hora(endsAt)}`;
}

/** "$75.000" */
export function pesos(amount: number): string {
  return `$${Math.round(amount).toLocaleString('es-AR')}`;
}
