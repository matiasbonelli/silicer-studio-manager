import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';

// Las tablas de seminarios son nuevas y todavía no están en los tipos generados de Supabase
// (src/integrations/supabase/types.ts), así que se usa el cliente sin tipos de tablas.
const db = supabase as unknown as SupabaseClient;

export interface SeminarioAdmin {
  id: string;
  slug: string;
  nombre: string;
  starts_at: string;
  ends_at: string;
  precio: number;
  sena: number;
  cupo: number;
  activo: boolean;
}

export type EstadoInscripcion = 'pending' | 'contacted' | 'confirmed' | 'cancelled';
export type EstadoPago = 'pending' | 'deposit' | 'paid';

export interface InscripcionAdmin {
  id: string;
  seminario_id: string;
  first_name: string;
  last_name: string;
  phone: string;
  tiene_restricciones: boolean;
  restricciones: string | null;
  precio_total: number;
  sena_total: number;
  status: EstadoInscripcion;
  payment_status: EstadoPago;
  payment_amount: number;
  payment_date: string | null;
  payment_notes: string | null;
  notes: string | null;
  whatsapp_status: 'pending' | 'sent' | 'failed';
  whatsapp_error: string | null;
  created_at: string;
}

export async function listarSeminarios(): Promise<SeminarioAdmin[]> {
  const { data, error } = await db.from('seminarios').select('*').order('starts_at', { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []) as SeminarioAdmin[];
}

export async function listarInscripciones(seminarioId: string): Promise<InscripcionAdmin[]> {
  const { data, error } = await db
    .from('seminario_inscripciones')
    .select('*')
    .eq('seminario_id', seminarioId)
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as InscripcionAdmin[];
}

/** Actualiza una inscripción. El cupo se valida en la base (trigger): si no entra, devuelve el mensaje. */
export async function actualizarInscripcion(
  id: string,
  cambios: Partial<Omit<InscripcionAdmin, 'id' | 'seminario_id' | 'created_at'>>,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const { error } = await db.from('seminario_inscripciones').update(cambios).eq('id', id);
  return error ? { ok: false, message: error.message } : { ok: true };
}

/** Reintenta el WhatsApp de una inscripción (solo un admin puede: la función lo verifica). */
export async function reintentarWhatsApp(id: string): Promise<{ ok: true } | { ok: false; message: string }> {
  const { data, error } = await db.functions.invoke('whatsapp-send-seminario', { body: { inscripcion_id: id } });
  if (error || data?.success === false) {
    return { ok: false, message: data?.error ?? error?.message ?? 'No se pudo enviar el WhatsApp' };
  }
  return { ok: true };
}
