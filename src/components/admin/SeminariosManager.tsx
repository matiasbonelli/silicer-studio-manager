import { useCallback, useEffect, useMemo, useState } from 'react';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import {
  AlertTriangle,
  DollarSign,
  GraduationCap,
  Loader2,
  MessageCircle,
  Pencil,
  RefreshCw,
  Search,
  XCircle,
} from 'lucide-react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Skeleton } from '@/components/ui/skeleton';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { useToast } from '@/hooks/use-toast';
import { getChatwootLink } from '@/lib/whatsapp';
import { formatCurrency } from '@/lib/format';
import {
  actualizarInscripcion,
  enviarConfirmacionPago,
  listarInscripciones,
  listarSeminarios,
  reintentarWhatsApp,
  type EstadoPago,
  type InscripcionAdmin,
  type SeminarioAdmin,
} from '@/lib/seminariosAdmin';

// Mismos estados y nombres que las inscripciones a talleres (EnrollmentsManager).
const ESTADO_LABELS: Record<string, string> = {
  pending: 'Pendiente',
  contacted: 'Contactado',
  confirmed: 'Confirmado',
  cancelled: 'Cancelado',
};

const PAGO_LABELS: Record<string, string> = {
  pending: 'Sin pago',
  deposit: 'Señado',
  paid: 'Pagado',
};

const PAGO_COLORS: Record<string, 'default' | 'secondary' | 'destructive' | 'outline'> = {
  pending: 'destructive',
  deposit: 'secondary',
  paid: 'default',
};

const ocupaLugar = (i: InscripcionAdmin) => i.status !== 'cancelled' && i.payment_status !== 'pending';

const saldoDe = (i: InscripcionAdmin) =>
  i.payment_status === 'pending' ? i.precio_total : Math.max(i.precio_total - Number(i.payment_amount || 0), 0);

function seminarioPorDefecto(lista: SeminarioAdmin[]): SeminarioAdmin | undefined {
  const ahora = Date.now();
  return lista.find(s => new Date(s.starts_at).getTime() >= ahora) ?? lista[lista.length - 1];
}

export default function SeminariosManager() {
  const { toast } = useToast();
  const [seminarios, setSeminarios] = useState<SeminarioAdmin[]>([]);
  const [seminarioId, setSeminarioId] = useState('');
  const [inscripciones, setInscripciones] = useState<InscripcionAdmin[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [ocupado, setOcupado] = useState<string | null>(null); // id+accion en curso

  // Diálogos
  const [pagoDe, setPagoDe] = useState<InscripcionAdmin | null>(null);
  const [pagoForm, setPagoForm] = useState<{ status: EstadoPago; amount: string; notes: string }>({
    status: 'deposit',
    amount: '',
    notes: '',
  });
  const [notasDe, setNotasDe] = useState<InscripcionAdmin | null>(null);
  const [notasTexto, setNotasTexto] = useState('');
  const [cancelarA, setCancelarA] = useState<InscripcionAdmin | null>(null);

  const seminario = useMemo(() => seminarios.find(s => s.id === seminarioId), [seminarios, seminarioId]);

  const cargarInscripciones = useCallback(async (id: string) => {
    setLoading(true);
    setError(null);
    try {
      setInscripciones(await listarInscripciones(id));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudieron cargar las inscripciones');
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    listarSeminarios()
      .then(lista => {
        setSeminarios(lista);
        const elegido = seminarioPorDefecto(lista);
        if (elegido) setSeminarioId(elegido.id);
        else setLoading(false);
      })
      .catch(e => {
        setError(e instanceof Error ? e.message : 'No se pudieron cargar los seminarios');
        setLoading(false);
      });
  }, []);

  useEffect(() => {
    if (seminarioId) cargarInscripciones(seminarioId);
  }, [seminarioId, cargarInscripciones]);

  // ---- Resumen: lugares con seña, sin seña y disponibles sobre el cupo ----
  const vigentes = inscripciones.filter(i => i.status !== 'cancelled');
  const conSena = vigentes.filter(i => i.payment_status !== 'pending').length;
  const sinSena = vigentes.length - conSena;
  const cupo = seminario?.cupo ?? 0;
  const disponibles = Math.max(cupo - conSena, 0);

  const filtradas = inscripciones.filter(i => {
    const q = search.trim().toLowerCase();
    const coincide =
      !q || `${i.first_name} ${i.last_name}`.toLowerCase().includes(q) || i.phone.replace(/\D/g, '').includes(q.replace(/\D/g, '') || '§');
    const estado = statusFilter === 'all' || i.status === statusFilter;
    return coincide && estado;
  });

  // ---- Acciones ----
  const abrirPago = (i: InscripcionAdmin) => {
    // Sin pago → propone registrar la seña; señado → propone registrar el saldo.
    const status: EstadoPago = i.payment_status === 'pending' ? 'deposit' : i.payment_status === 'deposit' ? 'paid' : 'paid';
    const monto = status === 'deposit' ? i.sena_total : i.precio_total;
    setPagoForm({ status, amount: String(monto), notes: i.payment_notes ?? '' });
    setPagoDe(i);
  };

  const cambiarEstadoPago = (status: EstadoPago) => {
    if (!pagoDe) return;
    const monto = status === 'pending' ? 0 : status === 'deposit' ? pagoDe.sena_total : pagoDe.precio_total;
    setPagoForm(p => ({ ...p, status, amount: String(monto) }));
  };

  const guardarPago = async () => {
    if (!pagoDe) return;
    const sinPago = pagoForm.status === 'pending';
    setOcupado(`${pagoDe.id}:pago`);
    const res = await actualizarInscripcion(pagoDe.id, {
      payment_status: pagoForm.status,
      payment_amount: sinPago ? 0 : Number(pagoForm.amount) || 0,
      payment_date: sinPago ? null : new Date().toISOString(),
      payment_notes: pagoForm.notes.trim() || null,
      // Registrar la seña confirma el lugar; volver a "sin pago" lo devuelve a pendiente.
      status: sinPago ? (pagoDe.status === 'confirmed' ? 'pending' : pagoDe.status) : 'confirmed',
    });
    setOcupado(null);
    if (!res.ok) {
      // Si no quedan lugares, la base lo rechaza y el mensaje lo explica.
      toast({ title: 'No se pudo registrar el pago', description: res.message, variant: 'destructive' });
      return;
    }
    toast({ title: sinPago ? 'Pago quitado' : pagoForm.status === 'deposit' ? 'Seña registrada: lugar confirmado' : 'Pago total registrado' });
    // Se avisa solo cuando el pago avanza (se registra la seña o se completa el total), no al
    // corregir un dato de un pago ya registrado.
    const avanzo = !sinPago && pagoForm.status !== pagoDe.payment_status && pagoDe.payment_status !== 'paid';
    if (avanzo && seminario) {
      const envio = await enviarConfirmacionPago(seminario, pagoDe, {
        tipo: pagoForm.status === 'deposit' ? 'deposit' : 'paid',
        monto: Number(pagoForm.amount) || 0,
      });
      if (!envio.ok) {
        toast({ title: 'El pago quedó registrado, pero el WhatsApp no salió', description: envio.message, variant: 'destructive' });
      }
    }
    setPagoDe(null);
    if (seminarioId) cargarInscripciones(seminarioId);
  };

  const guardarNotas = async () => {
    if (!notasDe) return;
    setOcupado(`${notasDe.id}:notas`);
    const res = await actualizarInscripcion(notasDe.id, { notes: notasTexto.trim() || null });
    setOcupado(null);
    if (!res.ok) {
      toast({ title: 'No se pudieron guardar las notas', description: res.message, variant: 'destructive' });
      return;
    }
    setNotasDe(null);
    if (seminarioId) cargarInscripciones(seminarioId);
  };

  const confirmarCancelacion = async () => {
    if (!cancelarA) return;
    setOcupado(`${cancelarA.id}:cancelar`);
    const res = await actualizarInscripcion(cancelarA.id, { status: 'cancelled' });
    setOcupado(null);
    if (!res.ok) {
      toast({ title: 'No se pudo cancelar', description: res.message, variant: 'destructive' });
      return;
    }
    toast({ title: 'Inscripción cancelada', description: 'El lugar quedó libre.' });
    setCancelarA(null);
    if (seminarioId) cargarInscripciones(seminarioId);
  };

  const abrirChat = async (i: InscripcionAdmin) => {
    setOcupado(`${i.id}:chat`);
    // La ventana se abre ya (por el bloqueo de ventanas emergentes) y después se le pone la URL.
    const ventana = window.open('about:blank', '_blank');
    const url = await getChatwootLink(i.phone, `${i.first_name} ${i.last_name}`);
    setOcupado(null);
    if (url && ventana) {
      ventana.location.href = url;
    } else {
      ventana?.close();
      toast({ title: 'No se pudo abrir el chat', description: 'Probá de nuevo en un momento.', variant: 'destructive' });
    }
  };

  const reintentar = async (i: InscripcionAdmin) => {
    setOcupado(`${i.id}:wsp`);
    const res = await reintentarWhatsApp(i.id);
    setOcupado(null);
    if (!res.ok) {
      toast({ title: 'No se pudo enviar el WhatsApp', description: res.message, variant: 'destructive' });
    } else {
      toast({ title: 'WhatsApp enviado' });
    }
    if (seminarioId) cargarInscripciones(seminarioId);
  };

  // ---- Piezas compartidas entre la tabla (escritorio) y las tarjetas (celular) ----
  const BadgeWhatsApp = ({ i }: { i: InscripcionAdmin }) =>
    i.whatsapp_status === 'sent' ? null : (
      <div className="flex items-center gap-1.5">
        <Badge variant={i.whatsapp_status === 'failed' ? 'destructive' : 'outline'} title={i.whatsapp_error ?? undefined}>
          {i.whatsapp_status === 'failed' ? 'WhatsApp no enviado' : 'WhatsApp pendiente'}
        </Badge>
        <Button
          size="sm"
          variant="ghost"
          className="h-7 px-2"
          aria-label="Reintentar envío de WhatsApp"
          disabled={ocupado === `${i.id}:wsp`}
          onClick={() => reintentar(i)}
        >
          {ocupado === `${i.id}:wsp` ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
        </Button>
      </div>
    );

  const Restricciones = ({ i }: { i: InscripcionAdmin }) =>
    i.tiene_restricciones ? (
      <div className="flex items-start gap-1.5 rounded-md border border-amber-300 bg-amber-50 px-2 py-1.5 text-sm text-amber-900">
        <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" aria-label="Alergias o restricciones" />
        <span className="whitespace-pre-wrap break-words">{i.restricciones}</span>
      </div>
    ) : null;

  const Acciones = ({ i }: { i: InscripcionAdmin }) => {
    const cancelada = i.status === 'cancelled';
    const etiquetaPago = i.payment_status === 'pending' ? 'Registrar seña' : i.payment_status === 'deposit' ? 'Registrar saldo' : 'Editar pago';
    return (
      <div className="flex items-center justify-center gap-1">
        {!cancelada && (
          <Button size="sm" variant="ghost" aria-label={etiquetaPago} title={etiquetaPago} onClick={() => abrirPago(i)}>
            <DollarSign className="w-4 h-4" />
          </Button>
        )}
        <Button
          size="sm"
          variant="ghost"
          aria-label="Notas internas"
          title="Notas internas"
          onClick={() => {
            setNotasDe(i);
            setNotasTexto(i.notes ?? '');
          }}
        >
          <Pencil className="w-4 h-4" />
        </Button>
        <Button
          size="sm"
          variant="ghost"
          className="text-green-600 hover:text-green-700"
          aria-label="Abrir chat de WhatsApp"
          title="Abrir chat de WhatsApp"
          disabled={ocupado === `${i.id}:chat`}
          onClick={() => abrirChat(i)}
        >
          {ocupado === `${i.id}:chat` ? <Loader2 className="w-4 h-4 animate-spin" /> : <MessageCircle className="w-4 h-4" />}
        </Button>
        {!cancelada && (
          <Button
            size="sm"
            variant="ghost"
            className="text-destructive hover:text-destructive"
            aria-label="Cancelar inscripción"
            title="Cancelar inscripción"
            onClick={() => setCancelarA(i)}
          >
            <XCircle className="w-4 h-4" />
          </Button>
        )}
      </div>
    );
  };

  const EstadoBadges = ({ i }: { i: InscripcionAdmin }) => (
    <div className="flex flex-wrap items-center gap-1.5">
      <Badge
        variant={i.status === 'confirmed' ? 'default' : i.status === 'cancelled' ? 'destructive' : i.status === 'contacted' ? 'secondary' : 'outline'}
      >
        {ESTADO_LABELS[i.status] ?? i.status}
      </Badge>
      <Badge variant={PAGO_COLORS[i.payment_status] ?? 'destructive'}>{PAGO_LABELS[i.payment_status] ?? 'Sin pago'}</Badge>
    </div>
  );

  // ---- Render ----
  if (!loading && seminarios.length === 0 && !error) {
    return (
      <div className="rounded-lg border bg-card py-16 text-center text-muted-foreground">
        <GraduationCap className="mx-auto h-10 w-10 opacity-30" />
        <p className="mt-3 font-medium">Todavía no hay seminarios cargados</p>
        <p className="text-sm">Los seminarios se cargan en la base de datos.</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {error && (
        <div role="alert" className="rounded-lg border border-destructive/50 bg-destructive/5 p-3 text-sm text-destructive">
          {error}
        </div>
      )}

      {/* Selector + filtros */}
      <div className="flex flex-col gap-3 sm:flex-row">
        <Select value={seminarioId} onValueChange={setSeminarioId}>
          <SelectTrigger className="w-full sm:w-[320px]" aria-label="Seminario">
            <SelectValue placeholder="Elegí un seminario" />
          </SelectTrigger>
          <SelectContent>
            {seminarios.map(s => (
              <SelectItem key={s.id} value={s.id}>
                {s.nombre} · {format(new Date(s.starts_at), "d 'de' MMM yyyy", { locale: es })}
                {s.activo ? '' : ' (inactivo)'}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Buscar por nombre o teléfono..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="pl-10"
          />
        </div>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-full sm:w-[180px]" aria-label="Estado">
            <SelectValue placeholder="Estado" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos los estados</SelectItem>
            <SelectItem value="pending">Pendiente</SelectItem>
            <SelectItem value="confirmed">Confirmado</SelectItem>
            <SelectItem value="cancelled">Cancelado</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Resumen */}
      <div className="grid grid-cols-3 gap-3 sm:gap-4">
        <div className="rounded-lg border bg-card p-4">
          <p className="text-sm text-muted-foreground">Con seña</p>
          <p className="text-2xl font-bold text-green-500">
            {conSena}
            <span className="text-base font-normal text-muted-foreground"> / {cupo}</span>
          </p>
        </div>
        <div className="rounded-lg border bg-card p-4">
          <p className="text-sm text-muted-foreground">Sin seña</p>
          <p className="text-2xl font-bold text-orange-500">{sinSena}</p>
          <p className="text-xs text-muted-foreground">no ocupan lugar</p>
        </div>
        <div className="rounded-lg border bg-card p-4">
          <p className="text-sm text-muted-foreground">Disponibles</p>
          <p className="text-2xl font-bold">
            {disponibles}
            <span className="text-base font-normal text-muted-foreground"> / {cupo}</span>
          </p>
        </div>
      </div>

      {/* Escritorio: tabla */}
      <div className="hidden overflow-x-auto rounded-lg border bg-card md:block">
        <Table className="min-w-[900px]">
          <TableHeader>
            <TableRow>
              <TableHead>Inscripto</TableHead>
              <TableHead>WhatsApp</TableHead>
              <TableHead className="text-right">Total</TableHead>
              <TableHead className="text-right">Seña</TableHead>
              <TableHead className="text-right">Saldo</TableHead>
              <TableHead className="text-center">Estado</TableHead>
              <TableHead className="text-center">Acciones</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              Array.from({ length: 4 }).map((_, n) => (
                <TableRow key={n}>
                  {Array.from({ length: 7 }).map((__, m) => (
                    <TableCell key={m}>
                      <Skeleton className="h-4 w-full" />
                    </TableCell>
                  ))}
                </TableRow>
              ))
            ) : filtradas.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="py-16">
                  <div className="flex flex-col items-center gap-3 text-muted-foreground">
                    <GraduationCap className="h-10 w-10 opacity-30" />
                    <p className="font-medium">
                      {search || statusFilter !== 'all' ? 'No se encontraron inscripciones' : 'Todavía no hay inscripciones'}
                    </p>
                    <p className="text-sm">Cuando alguien se inscriba desde /seminarios, aparecerá acá.</p>
                  </div>
                </TableCell>
              </TableRow>
            ) : (
              filtradas.map(i => (
                <TableRow key={i.id} className={i.status === 'cancelled' ? 'opacity-50 bg-muted/30' : ''}>
                  <TableCell className="max-w-[320px]">
                    <p className="font-medium">
                      {i.first_name} {i.last_name}
                    </p>
                    <p className="text-xs text-muted-foreground">{format(new Date(i.created_at), "d/MM/yy HH:mm", { locale: es })}</p>
                    <div className="mt-1.5 space-y-1.5">
                      <Restricciones i={i} />
                      <BadgeWhatsApp i={i} />
                      {i.notes && <p className="text-xs italic text-muted-foreground">Nota: {i.notes}</p>}
                    </div>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-sm">{i.phone}</TableCell>
                  <TableCell className="text-right whitespace-nowrap">{formatCurrency(i.precio_total)}</TableCell>
                  <TableCell className="text-right whitespace-nowrap">
                    {formatCurrency(i.sena_total)}
                    {i.payment_status !== 'pending' && (
                      <div className="text-[11px] text-muted-foreground">cobrado {formatCurrency(Number(i.payment_amount))}</div>
                    )}
                  </TableCell>
                  <TableCell className="text-right whitespace-nowrap">{formatCurrency(saldoDe(i))}</TableCell>
                  <TableCell className="text-center">
                    <div className="flex justify-center">
                      <EstadoBadges i={i} />
                    </div>
                  </TableCell>
                  <TableCell>
                    <Acciones i={i} />
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      {/* Celular: tarjetas */}
      <div className="space-y-3 md:hidden">
        {loading ? (
          Array.from({ length: 3 }).map((_, n) => <Skeleton key={n} className="h-36 w-full rounded-lg" />)
        ) : filtradas.length === 0 ? (
          <div className="rounded-lg border bg-card py-12 text-center text-muted-foreground">
            <GraduationCap className="mx-auto h-10 w-10 opacity-30" />
            <p className="mt-3 font-medium">
              {search || statusFilter !== 'all' ? 'No se encontraron inscripciones' : 'Todavía no hay inscripciones'}
            </p>
          </div>
        ) : (
          filtradas.map(i => (
            <div key={i.id} className={`space-y-2 rounded-lg border bg-card p-3 ${i.status === 'cancelled' ? 'opacity-50' : ''}`}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-medium">
                    {i.first_name} {i.last_name}
                  </p>
                  <p className="text-sm text-muted-foreground">{i.phone}</p>
                </div>
                <EstadoBadges i={i} />
              </div>
              <p className="text-sm">
                Total {formatCurrency(i.precio_total)} · Seña {formatCurrency(i.sena_total)} · Saldo{' '}
                <strong>{formatCurrency(saldoDe(i))}</strong>
              </p>
              <Restricciones i={i} />
              <BadgeWhatsApp i={i} />
              {i.notes && <p className="text-xs italic text-muted-foreground">Nota: {i.notes}</p>}
              <p className="text-xs text-muted-foreground">Inscripto el {format(new Date(i.created_at), "d/MM/yy HH:mm", { locale: es })}</p>
              <Acciones i={i} />
            </div>
          ))
        )}
      </div>

      {/* Registrar pago (seña / saldo) */}
      <Dialog open={!!pagoDe} onOpenChange={open => !open && setPagoDe(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {pagoDe?.payment_status === 'pending' ? 'Registrar seña' : pagoDe?.payment_status === 'deposit' ? 'Registrar saldo' : 'Editar pago'}
            </DialogTitle>
          </DialogHeader>
          {pagoDe && (
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">
                {pagoDe.first_name} {pagoDe.last_name} · Total {formatCurrency(pagoDe.precio_total)} · Seña {formatCurrency(pagoDe.sena_total)}
              </p>
              <div>
                <Label>Estado de pago</Label>
                <Select value={pagoForm.status} onValueChange={v => cambiarEstadoPago(v as EstadoPago)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="pending">Sin pago</SelectItem>
                    <SelectItem value="deposit">Señado</SelectItem>
                    <SelectItem value="paid">Pagado</SelectItem>
                  </SelectContent>
                </Select>
                <p className="mt-1 text-xs text-muted-foreground">
                  Con seña o pago total el lugar queda confirmado y ocupa cupo.
                </p>
              </div>
              {pagoForm.status !== 'pending' && (
                <div>
                  <Label>Total cobrado hasta ahora</Label>
                  <Input
                    type="number"
                    inputMode="decimal"
                    value={pagoForm.amount}
                    onChange={e => setPagoForm(p => ({ ...p, amount: e.target.value }))}
                  />
                  <p className="mt-1 text-xs text-muted-foreground">
                    Saldo que queda: {formatCurrency(Math.max(pagoDe.precio_total - (Number(pagoForm.amount) || 0), 0))}
                  </p>
                </div>
              )}
              <div>
                <Label>Notas</Label>
                <Textarea
                  placeholder="Notas sobre el pago..."
                  value={pagoForm.notes}
                  onChange={e => setPagoForm(p => ({ ...p, notes: e.target.value }))}
                />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setPagoDe(null)}>
              Cancelar
            </Button>
            <Button onClick={guardarPago} disabled={!!pagoDe && ocupado === `${pagoDe.id}:pago`}>
              {pagoDe && ocupado === `${pagoDe.id}:pago` ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Guardar'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Notas internas */}
      <Dialog open={!!notasDe} onOpenChange={open => !open && setNotasDe(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Notas internas</DialogTitle>
          </DialogHeader>
          <Textarea rows={5} value={notasTexto} onChange={e => setNotasTexto(e.target.value)} placeholder="Solo las ves vos en el panel." />
          <DialogFooter>
            <Button variant="outline" onClick={() => setNotasDe(null)}>
              Cancelar
            </Button>
            <Button onClick={guardarNotas} disabled={!!notasDe && ocupado === `${notasDe.id}:notas`}>
              Guardar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Cancelar (con confirmación) */}
      <AlertDialog open={!!cancelarA} onOpenChange={open => !open && setCancelarA(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Cancelar la inscripción?</AlertDialogTitle>
            <AlertDialogDescription>
              {cancelarA?.first_name} {cancelarA?.last_name} deja de ocupar lugar y se libera para otra persona.
              {cancelarA && cancelarA.payment_status !== 'pending' && ' La seña no se devuelve: queda registrada en la inscripción.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Volver</AlertDialogCancel>
            <AlertDialogAction onClick={confirmarCancelacion}>Cancelar inscripción</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
