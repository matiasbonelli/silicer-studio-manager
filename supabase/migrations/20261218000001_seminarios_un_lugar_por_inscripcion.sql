-- Cada inscripción es UN lugar. El cupo del seminario (10) es el total de lugares
-- disponibles; la persona no elige "cantidad de lugares".
--
-- Se mantiene la columna `lugares` (la usa el conteo de cupo), pero queda fija en 1:
-- ni la web ni el panel pueden cargarla con otro valor.

ALTER TABLE public.seminario_inscripciones
  ALTER COLUMN lugares SET DEFAULT 1;

ALTER TABLE public.seminario_inscripciones
  ADD CONSTRAINT seminario_inscripciones_un_lugar CHECK (lugares = 1);

-- La función de inscripción pierde el parámetro p_lugares (cambia la firma, por eso se
-- elimina la anterior).
DROP FUNCTION IF EXISTS public.submit_seminario_inscripcion(text, text, text, text, integer, boolean, text, boolean, text);

CREATE OR REPLACE FUNCTION public.submit_seminario_inscripcion(
  p_slug text,
  p_first_name text,
  p_last_name text,
  p_phone text,
  p_tiene_restricciones boolean,
  p_restricciones text,
  p_acepta_contacto boolean,
  p_website text DEFAULT NULL -- honeypot: los bots lo completan, las personas no
)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_sem public.seminarios%ROWTYPE;
  v_phone text;
  v_digits text;
  v_restricciones text;
  v_id uuid;
BEGIN
  -- Honeypot: respondemos "ok" falso para no darle pistas al bot.
  IF p_website IS NOT NULL AND trim(p_website) <> '' THEN
    RETURN json_build_object('success', true, 'inscripcion_id', gen_random_uuid());
  END IF;

  -- Bloqueamos el seminario para que dos envíos simultáneos no se pisen.
  SELECT * INTO v_sem
  FROM public.seminarios
  WHERE slug = p_slug AND activo AND starts_at > now()
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN json_build_object('success', false, 'message', 'Este seminario no está disponible');
  END IF;

  IF p_first_name IS NULL OR length(trim(p_first_name)) < 1 OR length(p_first_name) > 100 THEN
    RETURN json_build_object('success', false, 'message', 'El nombre es requerido');
  END IF;
  IF p_last_name IS NULL OR length(trim(p_last_name)) < 1 OR length(p_last_name) > 100 THEN
    RETURN json_build_object('success', false, 'message', 'El apellido es requerido');
  END IF;

  v_phone := trim(COALESCE(p_phone, ''));
  v_digits := regexp_replace(v_phone, '\D', '', 'g');
  IF length(v_digits) < 8 OR length(v_digits) > 15 THEN
    RETURN json_build_object('success', false, 'message', 'Ingresá un WhatsApp válido');
  END IF;

  IF p_acepta_contacto IS NOT TRUE THEN
    RETURN json_build_object('success', false, 'message', 'Tenés que aceptar que te contactemos por WhatsApp');
  END IF;

  v_restricciones := NULLIF(trim(COALESCE(p_restricciones, '')), '');
  IF p_tiene_restricciones IS TRUE THEN
    IF v_restricciones IS NULL THEN
      RETURN json_build_object('success', false, 'message', 'Contanos cuáles son tus alergias o restricciones');
    END IF;
    IF length(v_restricciones) > 500 THEN
      RETURN json_build_object('success', false, 'message', 'El detalle de alergias es muy largo');
    END IF;
  ELSE
    v_restricciones := NULL;
  END IF;

  -- Rate limit simple: por teléfono y global.
  IF (SELECT count(*) FROM public.seminario_inscripciones
      WHERE created_at > now() - interval '1 hour'
        AND regexp_replace(phone, '\D', '', 'g') = v_digits) >= 5 THEN
    RETURN json_build_object('success', false, 'message', 'Enviaste varias inscripciones seguidas. Escribinos por WhatsApp.');
  END IF;
  IF (SELECT count(*) FROM public.seminario_inscripciones
      WHERE created_at > now() - interval '1 hour') >= 100 THEN
    RETURN json_build_object('success', false, 'message', 'Hay muchas consultas ahora. Probá de nuevo en un rato.');
  END IF;

  -- Cupo: las inscripciones sin seña no ocupan lugar, pero si ya no queda ninguno libre
  -- no tiene sentido tomar más.
  IF v_sem.cupo - public.seminario_lugares_ocupados(v_sem.id) <= 0 THEN
    RETURN json_build_object('success', false, 'message', 'Cupo completo');
  END IF;

  INSERT INTO public.seminario_inscripciones (
    seminario_id, first_name, last_name, phone, lugares,
    tiene_restricciones, restricciones, acepta_contacto,
    precio_total, sena_total
  )
  VALUES (
    v_sem.id, trim(p_first_name), trim(p_last_name), v_phone, 1,
    p_tiene_restricciones IS TRUE, v_restricciones, true,
    v_sem.precio, v_sem.sena
  )
  RETURNING id INTO v_id;

  RETURN json_build_object('success', true, 'inscripcion_id', v_id);
END;
$$;

GRANT EXECUTE ON FUNCTION public.submit_seminario_inscripcion(text, text, text, text, boolean, text, boolean, text)
  TO anon, authenticated;
