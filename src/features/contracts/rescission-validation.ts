import type { RescissionForm } from '../../services/contracts.service';

export function rescissionErrors(form: RescissionForm, revision: boolean) {
    const errors: Record<string, string> = {};
    if (form.motivo.trim().length < 5) errors.motivo = 'Explicá el motivo con al menos 5 caracteres.';
    if (revision && !form.motivoRevision?.trim()) errors.motivoRevision = 'Explicá por qué emitís una nueva versión.';
    if (form.multaImporte > 0 && !form.multaResponsable) errors.multaResponsable = 'Indicá quién pagó la multa.';
    if (form.depositoRetenido > 0 && !form.motivoRetencion?.trim()) errors.motivoRetencion = 'Explicá por qué se retuvo el depósito.';
    if (!form.serviciosSaldadosConfirmados) errors.serviciosSaldadosConfirmados = 'Falta confirmar los servicios y las expensas.';
    if (!form.depositoResueltoConfirmado) errors.depositoResueltoConfirmado = 'Falta confirmar el depósito y las multas.';
    if (!form.sinReclamosConfirmado) errors.sinReclamosConfirmado = 'Falta confirmar que no quedan reclamos.';
    return errors;
}
