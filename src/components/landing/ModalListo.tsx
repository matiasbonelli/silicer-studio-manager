import { useEffect, useRef } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import '@/styles/landing.css';

interface Props {
  abierto: boolean;
  onCerrar: () => void;
  titulo: string;
  texto: string;
}

/** Modal de "¡Listo!" que comparten la preinscripción a talleres y la inscripción a
 * seminarios. Se cierra solo a los 15 segundos. */
export default function ModalListo({ abierto, onCerrar, titulo, texto }: Props) {
  const cerrarRef = useRef(onCerrar);
  cerrarRef.current = onCerrar;

  useEffect(() => {
    if (!abierto) return;
    const timer = setTimeout(() => cerrarRef.current(), 15000);
    return () => clearTimeout(timer);
  }, [abierto]);

  return (
    <Dialog open={abierto} onOpenChange={v => !v && onCerrar()}>
      <DialogContent className="sm:max-w-md landing-page">
        <div className="flex flex-col items-center justify-center text-center py-6">
          <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mb-4">
            <CheckCircle2 className="w-10 h-10 text-green-600" />
          </div>
          <DialogTitle className="text-2xl font-normal leading-tight text-[var(--landing-ink)] mb-3">
            {titulo}
          </DialogTitle>
          <DialogDescription className="text-base text-[var(--landing-muted)] leading-relaxed max-w-sm">
            {texto}
          </DialogDescription>
          <Button
            onClick={onCerrar}
            className="mt-6 bg-[var(--landing-primary)] hover:bg-[var(--landing-primary-hover)] text-[var(--landing-primary-foreground)] rounded-[var(--landing-radius-md)] px-8"
          >
            Entendido
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
