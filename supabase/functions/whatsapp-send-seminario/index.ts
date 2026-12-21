import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

// Van en este orden: primero datos y pago, después la info de la noche.
const TEMPLATE_KEYS = ['msg_seminario_inscripcion_recibida', 'msg_seminario_inscripcion_info']
const TZ = 'America/Argentina/Cordoba'
// Chatwoot entrega en segundo plano: si los dos mensajes salen pegados, el segundo (más
// corto) puede llegar antes. Esta pausa le da tiempo al primero.
const PAUSA_ENTRE_MENSAJES_MS = 8000

// Esta función la invoca la web pública (anon) justo después de guardar una inscripción, y
// el admin para reintentar un envío fallido. Igual que whatsapp-send-enrollment-confirmation,
// no acepta teléfono ni textos: solo el id de una inscripción ya creada, y arma todo acá
// con los datos de la base. Las restricciones alimentarias NUNCA van en el mensaje.

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

const pesos = (n: number) => `$${Math.round(n).toLocaleString('es-AR')}`

function fechaCorta(iso: string): string {
  const parts = new Intl.DateTimeFormat('es-AR', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' })
    .formatToParts(new Date(iso))
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? ''
  return `${get('weekday')} ${get('day')} de ${get('month')}` // ej. "jueves 7 de enero"
}

function hora(iso: string): string {
  return new Intl.DateTimeFormat('es-AR', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false })
    .format(new Date(iso))
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  )

  let inscripcionId: string | undefined
  let claimed = false

  try {
    const body = await req.json()
    inscripcionId = body.inscripcion_id
    if (!inscripcionId) return json({ success: false, error: 'inscripcion_id es requerido' }, 400)

    const { data: insc, error: fetchError } = await supabase
      .from('seminario_inscripciones')
      .select('id, first_name, last_name, phone, precio_total, sena_total, status, whatsapp_status, created_at, seminario:seminarios(nombre, starts_at, ends_at)')
      .eq('id', inscripcionId)
      .maybeSingle()

    if (fetchError || !insc) return json({ success: false, error: 'Inscripción no encontrada' }, 404)
    if (insc.whatsapp_status === 'sent') return json({ success: true, already_sent: true })
    if (insc.status === 'cancelled') return json({ success: false, error: 'La inscripción está cancelada' }, 409)

    // Quién llama: la web pública solo puede disparar el primer envío (y dentro de las 24 hs
    // de creada la inscripción). Reintentar uno fallido es solo para administradores.
    if (insc.whatsapp_status === 'failed' || Date.now() - new Date(insc.created_at).getTime() > 24 * 3600 * 1000) {
      const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
      const { data: userData } = await supabase.auth.getUser(token)
      const userId = userData?.user?.id
      const { data: role } = userId
        ? await supabase.from('user_roles').select('role').eq('user_id', userId).eq('role', 'admin').maybeSingle()
        : { data: null }
      if (!role) return json({ success: false, error: 'Solo un administrador puede reintentar este envío' }, 403)
    }

    // Reserva el envío de forma atómica: si dos llamadas llegan a la vez, solo una lo hace.
    // (whatsapp_sent_at hace de "candado" mientras se envía; si una llamada anterior se cortó
    // a mitad de camino, el candado se considera vencido a los 5 minutos.)
    const now = new Date()
    const { data: claim } = await supabase
      .from('seminario_inscripciones')
      .update({ whatsapp_sent_at: now.toISOString(), whatsapp_error: null })
      .eq('id', inscripcionId)
      .in('whatsapp_status', ['pending', 'failed'])
      .or(`whatsapp_sent_at.is.null,whatsapp_sent_at.lt.${new Date(now.getTime() - 5 * 60 * 1000).toISOString()}`)
      .select('id')
    if (!claim || claim.length === 0) return json({ success: true, already_in_progress: true })
    claimed = true

    const sem = insc.seminario as { nombre: string; starts_at: string; ends_at: string }

    // Si un intento anterior mandó el primer mensaje y falló el segundo, el reintento
    // no repite el que ya salió.
    const { data: enviados } = await supabase
      .from('whatsapp_message_log')
      .select('template_key')
      .eq('related_entity_id', insc.id)
      .eq('status', 'sent')
    const yaEnviados = new Set((enviados ?? []).map((e) => e.template_key))

    for (const templateKey of TEMPLATE_KEYS) {
      if (yaEnviados.has(templateKey)) continue
      if (templateKey !== TEMPLATE_KEYS[0] && !yaEnviados.has(TEMPLATE_KEYS[0])) {
        await new Promise((r) => setTimeout(r, PAUSA_ENTRE_MENSAJES_MS))
      }
      const sendRes = await supabase.functions.invoke('whatsapp-send', {
        body: {
          phone: insc.phone,
          template_key: templateKey,
          contact_name: [insc.first_name, insc.last_name].filter(Boolean).join(' '),
          variables: {
            nombre: insc.first_name,
            seminario: sem.nombre,
            fecha: fechaCorta(sem.starts_at),
            horario: `${hora(sem.starts_at)} a ${hora(sem.ends_at)}`,
            valor: pesos(Number(insc.precio_total)),
            sena: pesos(Number(insc.sena_total)),
          },
          related_entity_type: 'seminario_inscripcion',
          related_entity_id: insc.id,
        },
      })

      if (sendRes.error || sendRes.data?.success === false) {
        throw new Error(sendRes.data?.error ?? sendRes.error?.message ?? 'No se pudo enviar el WhatsApp')
      }
    }

    await supabase
      .from('seminario_inscripciones')
      .update({ whatsapp_status: 'sent', whatsapp_error: null })
      .eq('id', inscripcionId)

    return json({ success: true })
  } catch (error) {
    console.error('whatsapp-send-seminario error:', error)
    // La inscripción ya está guardada: solo se marca el envío como fallido (el admin
    // lo ve como "WhatsApp no enviado" y puede reintentar).
    if (inscripcionId && claimed) {
      await supabase
        .from('seminario_inscripciones')
        .update({ whatsapp_status: 'failed', whatsapp_error: String(error.message ?? error).slice(0, 500), whatsapp_sent_at: null })
        .eq('id', inscripcionId)
    }
    return json({ success: false, error: error.message }, 502)
  }
})
