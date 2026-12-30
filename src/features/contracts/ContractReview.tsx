import type { ContractDraftData } from './contract-form.model';
import type { ContractDraft } from '../../services/contracts.service';
import { formatCurrencyWithCents } from '../../utils/currency';
import { formatDate } from '../../utils/date';

type Props = {
    data: ContractDraftData;
    draft: ContractDraft | null;
    principal: File | null;
    additional: File[];
    edit: (step: number) => void;
};

export default function ContractReview({ data, draft, principal, additional, edit }: Props) {
    const { form, owners, tenants, selectedProperty } = data;
    const property = [selectedProperty?.direccion || form.address, form.floor && 'Piso ' + form.floor,
        form.unit && 'Depto. ' + form.unit].filter(Boolean).join(' · ');
    const files = [
        ...(draft?.adjuntos ?? []).filter(item => !principal || item.tipo !== 'CONTRATO_PRINCIPAL').map(item => item.nombreArchivo),
        principal?.name, ...additional.map(file => file.name)
    ].filter(Boolean);
    return <section className="space-y-3 text-sm text-slate-800 [overflow-wrap:anywhere]" aria-label="Revisión del contrato">
        <h3 className="text-base font-semibold">Revisá los datos antes de guardar</h3>
        <div className="ui-form-section">
            <h4 className="font-bold">{property || 'Falta indicar el inmueble'}</h4>
            <p>Propietarios · {owners.map(item => item.nombreCompleto).filter(Boolean).join(', ') || 'Sin definir'}</p>
            <p>Inquilinos · {tenants.map(item => item.nombreCompleto).filter(Boolean).join(', ') || 'Sin definir'}</p>
            <button type="button" className="ui-button ui-button-ghost" onClick={() => edit(0)}>Editar inmueble y personas</button>
        </div>
        <div className="ui-form-section space-y-1">
            <h4 className="font-bold">Alquiler · {form.montoAlquiler ? form.moneda + ' ' + formatCurrencyWithCents(form.montoAlquiler, form.moneda) : 'Sin definir'}</h4>
            <p>Del {formatDate(form.startDate)} al {formatDate(form.endDate)}</p>
            <p>Vencimiento · Día {form.diaVencimiento}</p>
            {form.requiereActualizacion && <p>Próximo ajuste · {formatDate(form.updateDate)}</p>}
            <p>{form.administrado ? 'Administrado' : 'Sin administración'} · Honorarios {form.porcentajeHonorarios}%</p>
            {Number(form.honorarioInicial) > 0 && <p>Honorario inicial · {form.monedaHonorarioInicial} {formatCurrencyWithCents(form.honorarioInicial, form.monedaHonorarioInicial)}{form.honorarioInicialMetodoPago && ' · ' + form.honorarioInicialMetodoPago}</p>}
            {form.serviciosGastos.map((item, index) => <p key={index}>{item.concepto} · {item.responsable}</p>)}
            <button type="button" className="ui-button ui-button-ghost" onClick={() => edit(1)}>Editar condiciones</button>
        </div>
        <div className="ui-form-section">
            <h4 className="font-bold">Documentos ({files.length})</h4>
            {files.map((name, index) => <p key={index}>{name}</p>)}
            <button type="button" className="ui-button ui-button-ghost" onClick={() => edit(2)}>Editar documentos</button>
        </div>
    </section>;
}
