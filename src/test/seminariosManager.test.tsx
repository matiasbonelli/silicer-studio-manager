import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { InscripcionAdmin, SeminarioAdmin } from '@/lib/seminariosAdmin';

const seminario: SeminarioAdmin = {
  id: 's1',
  slug: 'ceramica-y-arqueologia',
  nombre: 'Cerámica y Arqueología',
  starts_at: '2099-01-07T21:00:00Z',
  ends_at: '2099-01-08T01:00:00Z',
  precio: 75000,
  sena: 37500,
  cupo: 10,
  activo: true,
};

const base: InscripcionAdmin = {
  id: 'i0',
  seminario_id: 's1',
  first_name: 'Ana',
  last_name: 'Gómez',
  phone: '3584111111',
  tiene_restricciones: false,
  restricciones: null,
  precio_total: 75000,
  sena_total: 37500,
  status: 'pending',
  payment_status: 'pending',
  payment_amount: 0,
  payment_date: null,
  payment_notes: null,
  notes: null,
  whatsapp_status: 'sent',
  whatsapp_error: null,
  created_at: '2026-12-18T15:00:00Z',
};

const inscripciones: InscripcionAdmin[] = [
  { ...base, id: 'i1', first_name: 'Lucía', last_name: 'Pérez', tiene_restricciones: true, restricciones: 'Celiaquía', whatsapp_status: 'failed' },
  { ...base, id: 'i2', first_name: 'Beto', last_name: 'Ruiz', status: 'confirmed', payment_status: 'deposit', payment_amount: 37500 },
  { ...base, id: 'i3', first_name: 'Cami', last_name: 'Soto', status: 'cancelled', payment_status: 'deposit', payment_amount: 37500 },
];

const mocks = vi.hoisted(() => ({
  listarSeminarios: vi.fn(),
  listarInscripciones: vi.fn(),
  actualizarInscripcion: vi.fn(),
  reintentarWhatsApp: vi.fn(),
  enviarConfirmacionPago: vi.fn(),
}));

vi.mock('@/lib/seminariosAdmin', () => mocks);
vi.mock('@/lib/whatsapp', () => ({ getChatwootLink: vi.fn() }));

import SeminariosManager from '@/components/admin/SeminariosManager';

beforeEach(() => {
  vi.clearAllMocks();
  mocks.listarSeminarios.mockResolvedValue([seminario]);
  mocks.listarInscripciones.mockResolvedValue(inscripciones);
  mocks.actualizarInscripcion.mockResolvedValue({ ok: true });
  mocks.enviarConfirmacionPago.mockResolvedValue({ ok: true });
  mocks.reintentarWhatsApp.mockResolvedValue({ ok: true });
});

describe('SeminariosManager', () => {
  it('cuenta solo las inscripciones con seña no canceladas como lugares ocupados', async () => {
    render(<SeminariosManager />);
    await screen.findAllByText('Lucía Pérez');

    // 1 con seña (Beto), 1 sin seña (Lucía); la cancelada no cuenta en ningún lado.
    const conSena = screen.getByText('Con seña').parentElement!;
    expect(within(conSena).getByText('1')).toBeInTheDocument();
    const sinSena = screen.getByText('Sin seña').parentElement!;
    expect(within(sinSena).getByText('1')).toBeInTheDocument();
    const disp = screen.getByText('Disponibles').parentElement!;
    expect(within(disp).getByText('9')).toBeInTheDocument();
  });

  it('muestra las restricciones completas y el envío fallido de WhatsApp', async () => {
    render(<SeminariosManager />);
    await screen.findAllByText('Lucía Pérez');
    expect(screen.getAllByText('Celiaquía').length).toBeGreaterThan(0);
    expect(screen.getAllByText('WhatsApp no enviado').length).toBeGreaterThan(0);
  });

  it('reintenta el WhatsApp fallido', async () => {
    render(<SeminariosManager />);
    await screen.findAllByText('Lucía Pérez');
    fireEvent.click(screen.getAllByLabelText('Reintentar envío de WhatsApp')[0]);
    expect(mocks.reintentarWhatsApp).toHaveBeenCalledWith('i1');
  });

  it('registrar la seña confirma el lugar con el monto de la seña', async () => {
    render(<SeminariosManager />);
    await screen.findAllByText('Lucía Pérez');
    // Lucía (sin pago) → "Registrar seña"
    fireEvent.click(screen.getAllByLabelText('Registrar seña')[0]);
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByDisplayValue('37500')).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(mocks.actualizarInscripcion).toHaveBeenCalled());
    const [id, cambios] = mocks.actualizarInscripcion.mock.calls[0];
    expect(id).toBe('i1');
    expect(cambios).toMatchObject({ payment_status: 'deposit', payment_amount: 37500, status: 'confirmed' });
    await waitFor(() => expect(mocks.enviarConfirmacionPago).toHaveBeenCalledTimes(1));
    expect(mocks.enviarConfirmacionPago.mock.calls[0][2]).toEqual({ tipo: 'deposit', monto: 37500 });
  });

  it('cancelar pide confirmación y deja la seña registrada (solo cambia el estado)', async () => {
    render(<SeminariosManager />);
    await screen.findAllByText('Beto Ruiz');
    fireEvent.click(screen.getAllByLabelText('Cancelar inscripción')[1]); // Beto
    expect(await screen.findByText('¿Cancelar la inscripción?')).toBeInTheDocument();
    expect(mocks.actualizarInscripcion).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar inscripción' }));
    await waitFor(() => expect(mocks.actualizarInscripcion).toHaveBeenCalledWith('i2', { status: 'cancelled' }));
  });

  it('si la base rechaza la seña por falta de cupo, muestra el aviso y no cierra', async () => {
    mocks.actualizarInscripcion.mockResolvedValue({ ok: false, message: 'No quedan lugares suficientes: quedan 0 de 10' });
    render(<SeminariosManager />);
    await screen.findAllByText('Lucía Pérez');
    fireEvent.click(screen.getAllByLabelText('Registrar seña')[0]);
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(mocks.actualizarInscripcion).toHaveBeenCalled());
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});
