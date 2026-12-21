// Mirror de MESSAGE_TEMPLATES en src/lib/messageTemplates.ts — las edge functions no pueden
// importar de src/, así que este mapping se mantiene sincronizado a mano. Si se agrega o
// cambia una plantilla en Meta, actualizar ambos archivos.
//
// `bodyTemplate` es el texto real aprobado en Meta (con {variable} en vez de {{n}}) — se usa
// para armar el campo `content` que le mandamos a Chatwoot junto con `template_params`. Sin
// `content`, Chatwoot no tiene nada que mostrar en su propia pantalla (aunque el mensaje real
// sí le llegue bien a WhatsApp vía template_params) y la conversación queda como "sin
// contenido disponible".

export interface MetaTemplateDef {
  metaTemplateName: string;
  metaTemplateLang: string;
  category: 'UTILITY' | 'MARKETING' | 'AUTHENTICATION';
  paramOrder: string[];
  bodyTemplate: string;
  /** Solo para plantillas aprobadas en Meta con una imagen en el encabezado: nombre de la
   * variable de entorno (secret de Supabase) que tiene la URL pública de esa imagen. Si la
   * plantilla no tiene encabezado, no se define y el envío es el de siempre. */
  headerImageEnv?: string;
}

export const META_TEMPLATES: Record<string, MetaTemplateDef> = {
  msg_reminder_pago: {
    metaTemplateName: 'recordatorio_cuota_pendiente',
    metaTemplateLang: 'es_AR',
    category: 'UTILITY',
    paramOrder: ['nombre', 'mes', 'monto'],
    bodyTemplate:
      'Hola {nombre}, te recordamos que tenés la cuota del mes de {mes} pendiente en Silicer (valor: ${monto}). Si ya transferiste o pagaste en efectivo, recordanos o envíanos el comprobante. ¡Cualquier consulta escribinos!\n\n_Esto es un mensaje automático._',
  },
  msg_recordatorio_cuota_mora: {
    metaTemplateName: 'recordatorio_cuota_mora',
    metaTemplateLang: 'es_AR',
    category: 'UTILITY',
    paramOrder: ['nombre', 'mes', 'monto', 'porcentaje'],
    bodyTemplate:
      'Hola {nombre}, tu cuota de {mes} sigue pendiente. Por la fecha, el valor actual es ${monto} (incluye {porcentaje}% de recargo).\n\n' +
      'Si ya transferiste o pagaste en efectivo anteriormente, recordanos o envíanos el comprobante. ¡Cualquier consulta escribinos!\n\n' +
      'Podés pagarla hoy para no seguir acumulando recargo. Gracias.',
  },
  msg_pedido_listo: {
    metaTemplateName: 'pedido_listo_retirar',
    metaTemplateLang: 'es_AR',
    category: 'UTILITY',
    paramOrder: ['nombre', 'producto', 'cantidad', 'saldo'],
    bodyTemplate:
      'Hola {nombre}, tu pedido está listo para retirar en Silicer!\n\n📦 Producto: {producto}\n🔢 Cantidad: {cantidad}\n💰 Saldo pendiente: {saldo}\n\n¡Cualquier consulta escribinos!',
  },
  msg_pedido_listo_pagado: {
    metaTemplateName: 'pedido_listo_retirar_pagado',
    metaTemplateLang: 'es_AR',
    category: 'UTILITY',
    paramOrder: ['nombre', 'producto', 'cantidad'],
    bodyTemplate:
      'Hola {nombre}, tu pedido está listo para retirar en Silicer!\n\n📦 Producto: {producto}\n🔢 Cantidad: {cantidad}\n\n¡Cualquier consulta escribinos!',
  },
  msg_cumpleanos: {
    metaTemplateName: 'saludo_cumpleanos',
    // Quedó aprobada en "English (en)" por error de carga (mismo caso que las de niños)
    // — el texto real sigue en español, es solo la etiqueta de idioma.
    metaTemplateLang: 'en',
    // Es un saludo de vínculo, no transaccional — Meta la clasifica como Marketing.
    category: 'MARKETING',
    paramOrder: ['nombre'],
    bodyTemplate:
      'Muy feliz cumple años {nombre} 🥳, esperemos que disfrutes en tu hermoso día 💫. Te saluda Caro y todo el equipo de Silicer 💖',
  },
  msg_confirmacion_inscripcion_senia: {
    metaTemplateName: 'confirmacion_inscripcion_senia',
    metaTemplateLang: 'es_AR',
    category: 'UTILITY',
    paramOrder: ['monto', 'dia', 'horario'],
    bodyTemplate:
      'Hola de nuevo!\n\nRegistramos tu pago de inscripción por un valor de ${monto} en Silicer 🎉. Podés abonar el saldo restante el día de tu primera clase.\n\n' +
      'Te recordamos tu turno:\nDía: {dia}\nHorario: {horario}\n\n¡Te esperamos en tu primera clase!',
  },
  msg_confirmacion_inscripcion_pago_total: {
    metaTemplateName: 'confirmacion_inscripcion_pago_total',
    metaTemplateLang: 'es_AR',
    category: 'UTILITY',
    paramOrder: ['dia', 'horario'],
    bodyTemplate:
      'Hola de nuevo!\n\nRegistramos el pago total de tu inscripción en Silicer 🎉\n\n' +
      'Te recordamos tu turno:\nDía: {dia}\nHorario: {horario}\n\n¡Te esperamos en tu primera clase!',
  },
  msg_seguimiento_preinscripcion: {
    metaTemplateName: 'seguimiento_preinscripcion',
    metaTemplateLang: 'es_AR',
    // Es un recontacto sin evento transaccional reciente, como preinscripcion_recibida
    // — mismo motivo por el que Meta las clasifica como Marketing, no Utilidad.
    category: 'MARKETING',
    paramOrder: ['nombre'],
    bodyTemplate:
      '¡Hola {nombre}! Queríamos saber qué te pareció la información que te mandamos sobre nuestro taller en Silicer. ¿Seguís interesado/a en sumarte? Si tenés alguna duda o consulta, no dudes en escribirnos🏺',
  },
  msg_preinscripcion_recibida_adultos_1: {
    metaTemplateName: 'preinscripcion_recibida_adultos_1',
    metaTemplateLang: 'es_AR',
    // Meta clasifica este mensaje (info de pago + pedido de transferencia) como Marketing,
    // no Utilidad — lo rechaza si se manda como Utilidad. Ver historial de esta decisión.
    category: 'MARKETING',
    paramOrder: ['nombre'],
    bodyTemplate:
      '¡Hola {nombre}! Nos alegra mucho que te hayas preinscripto para sumarte a SILICER. ✨\n\n' +
      'Te paso la información y datos bancarios para concretar tu reserva y asegurar tu lugar en el taller:\n\n' +
      '💳 Valor de la cuota mensual: $40.000 (los materiales y las horneadas se abonan aparte).\n\n' +
      '📅 La cuota se abona del 1 al 10 de cada mes. Pasada esa fecha incluye recargo por mora (11 al 15: $44.000 | 16 al 20: $48.000 | 21 en adelante: $52.000).\n\n' +
      '📍 Para reservar tu lugar: es necesario abonar el 50% de seña ($20.000) o el total de la cuota. La seña no posee devolución.\n\n' +
      'Podés transferir a:\n' +
      '📌 Alias: silicer\n' +
      '📌 CVU: 0000003100056515034890\n' +
      '📌 Nombre: Flavia Carola Del Bel\n' +
      '📌 Mercado Pago',
  },
  msg_preinscripcion_recibida_adultos_2: {
    metaTemplateName: 'preinscripcion_recibida_adultos_2',
    metaTemplateLang: 'es_AR',
    // Meta también la aprobó como Marketing, no Utilidad (confirmado en WhatsApp Manager).
    category: 'MARKETING',
    paramOrder: [],
    bodyTemplate:
      '⚠️ Condiciones importantes:\n\n' +
      '🔖 Reserva de lugar: si un mes completo no podés asistir pero querés conservar tu lugar y horario para el mes siguiente, debés abonar el 50% de la cuota ($20.000) de ese mes antes de que empiece. Si no, el cupo se libera para la lista de espera.\n\n' +
      '👋 En caso de no asistir más, avisanos con un mínimo de 15 días de anticipación para organizar la lista de espera.\n\n' +
      '🔁 Las clases se recuperan dentro del mismo mes en curso, o durante la primera semana del mes siguiente según disponibilidad. Los feriados no se dictan ni se recuperan.\n\n' +
      '🙏 Por favor, en cuanto hagas la transferencia, enviame el comprobante por acá indicando tu nombre para confirmar la vacante.\n\n' +
      '📍 Te esperamos en Amadeo Mozart 169, Banda Norte.\n\n' +
      '¡Cualquier duda decime! Estamos con muchas ganas de empezar. 🏺🧉',
  },
  msg_preinscripcion_recibida_ninos_clase_1: {
    metaTemplateName: 'preinscripcion_recibida_ninos_clase_1',
    metaTemplateLang: 'es_AR',
    category: 'MARKETING',
    paramOrder: ['nombre'],
    bodyTemplate:
      '¡Hola {nombre}! Nos alegra mucho que te hayas preinscripto para sumarte a SILICER. ✨\n\n' +
      'Te paso la información y datos bancarios para reservar el lugar de tu hijo/a en el taller:\n\n' +
      '💳 Las clases para niños son los sábados y se abonan por clase: $18.000 cada una (los materiales y horneadas se abonan aparte).\n\n' +
      '📍 Para reservar el lugar: es necesario abonar $18.000 (el valor de una clase). Con ese pago queda reservado el cupo, sin saldo pendiente.\n\n' +
      'Podés transferir a:\n' +
      '📌 Alias: silicer\n' +
      '📌 CVU: 0000003100056515034890\n' +
      '📌 Nombre: Flavia Carola Del Bel\n' +
      '📌 Mercado Pago',
  },
  msg_preinscripcion_recibida_ninos_clase_2: {
    metaTemplateName: 'preinscripcion_recibida_ninos_clase_2',
    metaTemplateLang: 'es_AR',
    category: 'MARKETING',
    paramOrder: [],
    bodyTemplate:
      '⚠️ Condiciones importantes:\n\n' +
      '🚫 La seña no posee devolución.\n\n' +
      '🔖 Reserva de lugar: si tu hijo/a va a faltar varias semanas pero querés mantener su horario, podés abonar $18.000 para reservarlo. Si no, el cupo se libera para la lista de espera.\n\n' +
      '👋 En caso de no asistir más, avisanos con un mínimo de 15 días de anticipación para organizar la lista de espera.\n\n' +
      '🔁 Los feriados no se dictan clases ni se recuperan.\n\n' +
      '🙏 Por favor, en cuanto hagas la transferencia, enviame el comprobante por acá indicando tu nombre y el de tu hijo/a para confirmar la vacante.\n\n' +
      '📍 Te esperamos en Amadeo Mozart 169, Banda Norte.\n\n' +
      '¡Cualquier duda decime! Estamos con muchas ganas de empezar. 🏺🧉',
  },
  // Seminarios (ver supabase/functions/whatsapp-send-seminario). El encabezado es una imagen
  // con información extra (menú, estilos cerámicos, etc.), no el flyer del seminario.
  // A propósito no está en src/lib/messageTemplates.ts: no es un mensaje editable desde Admin.
  msg_seminario_inscripcion_recibida: {
    metaTemplateName: 'seminario_inscripcion_recibida',
    metaTemplateLang: 'es_AR',
    // Lleva datos de pago: Meta clasifica así a las de preinscripción (ver arriba).
    category: 'MARKETING',
    paramOrder: ['nombre', 'seminario', 'fecha', 'horario', 'valor', 'sena'],
    headerImageEnv: 'SEMINARIO_WHATSAPP_HEADER_IMAGE_URL',
    bodyTemplate:
      '¡Hola {nombre}! Nos alegra mucho que te hayas inscripto al seminario {seminario}. ✨\n\n📅 {fecha} · {horario} h\n📍 Amadeo Mozart 169, Banda Norte, Río Cuarto\n💰 Valor: {valor} por persona\n\nPara reservar tu lugar abonás una seña de {sena} (la mitad). El cupo es limitado y tu lugar queda confirmado cuando registremos la seña. La seña no posee devolución.\n\nPodés abonar:\n💳 Con tarjeta de crédito (5% de recargo): avisanos por acá y te pasamos cómo.\n🏦 Por transferencia:\n📌 Alias: silicer\n📌 CVU: 0000003100056515034890\n📌 Nombre: Flavia Carola Del Bel\n📌 Mercado Pago\n\nEl resto se abona el día del seminario, con el método que prefieras (con tarjeta, 5% de recargo).',
  },
  msg_seminario_inscripcion_info: {
    metaTemplateName: 'seminario_inscripcion_info',
    metaTemplateLang: 'es_AR',
    category: 'MARKETING',
    paramOrder: [],
    bodyTemplate:
      '🙏 En cuanto abones la seña, enviame el comprobante por acá indicando tu nombre para confirmar tu lugar.\n\n🍷 Qué vas a vivir esa noche:\n🥂 Bienvenida con una copa de sidra y tapeo: brochettes de quesos, aceitunas y más.\n🏺 Clase sobre estilos cerámicos del Noroeste argentino y su proceso de manufactura.\n✋ Elección y construcción de tu propia pieza cerámica.\n🍽️ Cena con menú andino: causa peruana con copa de vino y soda.\n\n🍹 Vamos a tener bebida disponible para consumo extra, con costo aparte.\n\n🔥 Tu pieza pasa por el horno y la retirás unas 2 semanas después. Te avisamos por acá.\n\n¡Cualquier duda, escribinos! Te esperamos. 🏺',
  },
};

export function renderTemplate(template: string, vars: Record<string, string>): string {
  return Object.entries(vars).reduce(
    (msg, [key, value]) => msg.split(`{${key}}`).join(value),
    template,
  );
}
