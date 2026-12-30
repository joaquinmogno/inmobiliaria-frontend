import OptionalTerms from './OptionalTerms';
import { useEffect, useState } from 'react';
import { BanknotesIcon, PlusCircleIcon, XMarkIcon } from '@heroicons/react/24/outline';
import FieldError from '../../components/FieldError';
import NumericInput from '../../components/NumericInput';
import AppSelect from '../../components/AppSelect';
import { formatCurrency, MONEDA_LABELS, type Moneda } from '../../utils/currency';
import { PAYMENT_METHOD_OPTIONS } from '../../services/pagos.service';
import { cuentasBancariasService, type CuentaBancaria } from '../../services/cuentas-bancarias.service';
import { CONTRACT_SERVICE_EXPENSE_SUGGESTIONS, type ContractFormData, type ContractServiceExpense } from './contract-form.model';
import type { ContractFields } from './contract-fields';

interface Props extends ContractFields {
    editingContract: boolean;
    suggestUpdateDate: (next: ContractFormData) => ContractFormData;
}

export default function ContractTerms({ formData, setFormData, handleChange, validation, editingContract, suggestUpdateDate }: Props) {
    const handleCurrencyChange = (moneda: Moneda) => {
        setFormData(prev => ({
            ...prev,
            moneda,
            cuentaCobroAcordadaId: moneda === prev.moneda ? prev.cuentaCobroAcordadaId : '',
            ...(!editingContract && moneda === "USD" ? {
                requiereActualizacion: false,
                updateDate: "",
                tipoAjuste: "",
                porcentajeActualizacion: ""
            } : {}),
            ...(!editingContract && moneda === "ARS" ? { requiereActualizacion: true, ...(!prev.requiereActualizacion ? { updateDate: suggestUpdateDate({ ...prev, requiereActualizacion: true }).updateDate } : {}) } : {})
        }));
    };

    const isSuggestedServiceExpense = (concepto: string) =>
        CONTRACT_SERVICE_EXPENSE_SUGGESTIONS.includes(concepto.trim().toLocaleUpperCase('es-AR') as typeof CONTRACT_SERVICE_EXPENSE_SUGGESTIONS[number]);

    const addServiceExpense = () => {
        setFormData(prev => ({
            ...prev,
            serviciosGastos: [...prev.serviciosGastos, { concepto: '', responsable: 'INQUILINO' }]
        }));
    };

    const updateServiceExpense = (index: number, changes: Partial<ContractServiceExpense>) => {
        validation.clear('contract-services');
        setFormData(prev => ({
            ...prev,
            serviciosGastos: prev.serviciosGastos.map((serviceExpense, currentIndex) =>
                currentIndex === index ? { ...serviceExpense, ...changes } : serviceExpense
            )
        }));
    };

    const removeServiceExpense = (index: number) => {
        validation.clear('contract-services');
        setFormData(prev => ({
            ...prev,
            serviciosGastos: prev.serviciosGastos.filter((_, currentIndex) => currentIndex !== index)
        }));
    };

    const monthlyRent = Number(formData.montoAlquiler);
    const [rateValid, setRateValid] = useState(true);
    const managementFeeRate = Number(formData.porcentajeHonorarios);
    const hasValidMonthlyRent = Number.isFinite(monthlyRent) && monthlyRent > 0;
    const hasValidManagementFeeRate = Number.isFinite(managementFeeRate)
        && managementFeeRate >= 0
        && managementFeeRate <= 100;
    const monthlyManagementFee = rateValid && hasValidMonthlyRent && hasValidManagementFeeRate
        ? monthlyRent * managementFeeRate / 100
        : null;

    const [cuentasBancarias, setCuentasBancarias] = useState<CuentaBancaria[]>([]);

    useEffect(() => {
        void cuentasBancariasService.getAll().then(setCuentasBancarias).catch(() => setCuentasBancarias([]));
    }, []);

    return <>
        {/* ─── Condiciones Económicas ─── */}
        <div className="ui-form-section">
            <h4 className="text-sm font-semibold text-indigo-900 mb-3 uppercase tracking-wide">
                Condiciones Económicas
            </h4>
                <div className="grid grid-cols-1 md:grid-cols-[220px_1fr] gap-4">
                    <div>
                        <label htmlFor="contract-currency" className="block text-xs font-medium text-gray-700 mb-1">
                            Moneda *
                        </label>
                        <AppSelect
                            id="contract-currency"
                            name="moneda"
                            required
                            ariaLabel="Moneda del contrato"
                            value={formData.moneda}
                            onChange={(value) => handleCurrencyChange(value as Moneda)}
                            options={[
                                { value: "ARS", label: `ARS — ${MONEDA_LABELS.ARS}`, description: "Moneda local" },
                                { value: "USD", label: `USD — ${MONEDA_LABELS.USD}`, description: "Moneda extranjera" }
                            ]}
                        />
                        {editingContract && (
                            <p className="mt-1 text-xs text-content-muted">
                                Si el contrato ya tiene liquidaciones, pagos o caja asociada, no se puede modificar.
                            </p>
                        )}
                    </div>
                    <div>
                        <label htmlFor="contract-rent-amount" className="block text-xs font-medium text-gray-700 mb-1">
                            Alquiler Mensual *
                    </label>
                    <NumericInput
                        {...validation.inputProps('contract-rent-amount')}
                        name="montoAlquiler"
                        required
                        className="ui-field"
                        value={formData.montoAlquiler}
                        onChange={(val) => setFormData(prev => ({ ...prev, montoAlquiler: val.toString() }))}
                        icon={<BanknotesIcon className="w-5 h-5 text-gray-600" />}
                    />
                    <FieldError id="contract-rent-amount" message={validation.errors['contract-rent-amount']} />
                </div>
            </div>
            <div className="mt-4 rounded-xl border border-indigo-100 bg-indigo-50 p-3 sm:p-4">
                <label htmlFor="contract-management-fee-rate" className="block text-sm font-bold text-indigo-950">Honorarios mensuales de gestión (%)</label>
                <p className="hidden sm:block mt-1 text-xs text-indigo-900">Los abona siempre el propietario. Se calculan únicamente sobre el alquiler mensual vigente y se descuentan de su liquidación.</p>
                <NumericInput
                    {...validation.inputProps('contract-management-fee-rate')}
                    name="porcentajeHonorarios"
                    required
                    min="0"
                    max="100"
                    value={formData.porcentajeHonorarios}
                    onValidityChange={setRateValid}
                    onEmpty={() => setFormData(current => ({ ...current, porcentajeHonorarios: '' }))}
                    onChange={value => setFormData(current => ({ ...current, porcentajeHonorarios: String(value), pagaHonorarios: 'PROPIETARIO' }))}
                    className="mt-3 min-h-[var(--ui-control-height)] w-full max-w-40 rounded-lg border border-indigo-200 bg-white px-3 text-sm font-bold text-gray-900"
                />
                <FieldError id="contract-management-fee-rate" message={validation.errors['contract-management-fee-rate']} />
                <output
                    aria-live="polite"
                    className="mt-3 block rounded-lg border border-indigo-200 bg-white px-3 py-2 text-sm text-indigo-950"
                >
                    {monthlyManagementFee === null
                        ? 'Ingresá el alquiler mensual y un porcentaje válido para ver el importe.'
                        : <>Honorarios mensuales de gestión: <strong>{formatCurrency(monthlyManagementFee, formData.moneda)}</strong></>}
                </output>
            </div>
        </div>

        {/* ─── Administración ─── */}
        <div className="ui-form-section flex items-center justify-between">
            <div>
                <h4 className="text-sm font-semibold text-indigo-900 uppercase tracking-wide">
                    Administración
                </h4>
                <p className="hidden sm:block text-xs text-content-muted">¿La inmobiliaria administra este contrato mensualmente?</p>
            </div>
            <div className="flex items-center">
                <span className={`mr-3 text-xs font-bold ${!formData.administrado ? 'text-indigo-600' : 'text-gray-600'}`}>NO</span>
                <button
                    type="button"
                    aria-label="La inmobiliaria administra el contrato"
                    aria-pressed={formData.administrado}
                    onClick={() => setFormData(prev => ({ ...prev, administrado: !prev.administrado }))}
                    className={`contract-toggle relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 ${formData.administrado ? 'bg-indigo-600' : 'bg-gray-200'}`}
                >
                    <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${formData.administrado ? 'translate-x-6' : 'translate-x-1'}`}
                    />
                </button>
                <span className={`ml-3 text-xs font-bold ${formData.administrado ? 'text-indigo-600' : 'text-gray-600'}`}>SÍ</span>
            </div>
        </div>

        {/* ─── Vigencia y Fechas ─── */}
        <div className="ui-form-section">
            <h4 className="text-sm font-semibold text-indigo-900 mb-3 uppercase tracking-wide">
                Vigencia y Fechas *
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                    <label htmlFor="contract-start-date" className="block text-xs font-medium text-gray-700 mb-1">
                        Fecha Inicio *
                    </label>
                    <input
                        {...validation.inputProps('contract-start-date')}
                        type="date"
                        name="startDate"
                        required
                        className="ui-field"
                        value={formData.startDate}
                        onChange={handleChange}
                    />
                    <FieldError id="contract-start-date" message={validation.errors['contract-start-date']} />
                </div>
                <div>
                    <label htmlFor="contract-end-date" className="block text-xs font-medium text-gray-700 mb-1">
                        Fecha Fin *
                    </label>
                    <input
                        {...validation.inputProps('contract-end-date')}
                        type="date"
                        name="endDate"
                        required
                        className="ui-field"
                        value={formData.endDate}
                        onChange={handleChange}
                    />
                    <FieldError id="contract-end-date" message={validation.errors['contract-end-date']} />
                </div>
                </div>
                <div className="mt-4 flex items-center justify-between rounded-lg border border-gray-200 bg-white px-2 py-2 sm:px-4 sm:py-3">
                    <div>
                        <p className="text-sm font-semibold text-gray-800">Actualización de alquiler</p>
                        <p className="hidden sm:block text-xs text-content-muted">Define si este contrato tendrá una actualización programada.</p>
                    </div>
                    <div className="flex items-center">
                        <span className={`mr-3 text-xs font-bold ${!formData.requiereActualizacion ? 'text-indigo-600' : 'text-gray-600'}`}>NO</span>
                        <button
                            type="button"
                            aria-label="El contrato tiene actualización programada"
                            aria-pressed={formData.requiereActualizacion}
                            onClick={() => setFormData(prev => suggestUpdateDate({
                                ...prev,
                                requiereActualizacion: !prev.requiereActualizacion,
                                updateDate: prev.requiereActualizacion ? "" : prev.updateDate,
                                tipoAjuste: prev.requiereActualizacion ? "" : prev.tipoAjuste,
                                porcentajeActualizacion: prev.requiereActualizacion ? "" : prev.porcentajeActualizacion
                            }))}
                            className={`contract-toggle relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 ${formData.requiereActualizacion ? 'bg-indigo-600' : 'bg-gray-200'}`}
                        >
                            <span
                                className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${formData.requiereActualizacion ? 'translate-x-6' : 'translate-x-1'}`}
                            />
                        </button>
                        <span className={`ml-3 text-xs font-bold ${formData.requiereActualizacion ? 'text-indigo-600' : 'text-gray-600'}`}>SÍ</span>
                    </div>
                </div>
                {formData.requiereActualizacion && (
                    <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                            <label htmlFor="contract-update-frequency" className="block text-xs font-medium text-gray-700 mb-1">
                                Frecuencia Actualiz. (Meses) *
                            </label>
                            <NumericInput
                                {...validation.inputProps('contract-update-frequency')}
                                decimalPlaces={0}
                                min={1}
                                className="ui-field"
                                required
                                placeholder="Ej: 3"
                                value={formData.frecuenciaActualizacion}
                                onChange={(val) => setFormData(prev => suggestUpdateDate({ ...prev, frecuenciaActualizacion: val.toString() }))}
                            />
                            <FieldError id="contract-update-frequency" message={validation.errors['contract-update-frequency']} />
                        </div>
                        <div>
                            <label htmlFor="contract-next-update" className="block text-xs font-medium text-gray-700 mb-1">
                                Próxima Actualización *
                            </label>
                            <input
                                {...validation.inputProps('contract-next-update')}
                                type="date"
                                name="updateDate"
                                required
                                className="ui-field"
                                value={formData.updateDate}
                                onChange={handleChange}
                            />
                            <FieldError id="contract-next-update" message={validation.errors['contract-next-update']} />
                        </div>
                    </div>
                )}
                    </div>

                {/* ─── Tipo de Ajuste ─── */}
            {formData.requiereActualizacion && <div className="ui-form-section">
                <h4 className="text-sm font-semibold text-indigo-900 mb-3 uppercase tracking-wide">
                    Tipo de Ajuste
            </h4>
            <div>
                <label htmlFor="contract-adjustment-type" className="block text-xs font-medium text-gray-700 mb-1">
                    Tipo de Ajuste (Ej: IPC trimestral) *
                </label>
                <input
                    {...validation.inputProps('contract-adjustment-type')}
                    type="text"
                    name="tipoAjuste"
                    required
                    className="ui-field"
                    placeholder="Ej: IPC trimestral, ICL semestral..."
                    value={formData.tipoAjuste}
                        onChange={handleChange}
                    />
                    <FieldError id="contract-adjustment-type" message={validation.errors['contract-adjustment-type']} />
                </div>
            </div>}

        <h3 className="border-t border-slate-200 pt-4 text-base font-semibold text-slate-900">Acuerdos e información opcional</h3>
        <OptionalTerms title="Cobro y entrega" summary={['Vence el día ' + formData.diaVencimiento,
            formData.modalidadCobroInquilino, formData.modalidadPagoPropietario].filter(Boolean).join(' · ')}>
        <section className="rounded-xl border border-gray-200 bg-white p-4">
            <h4 className="text-sm font-semibold uppercase tracking-wide text-indigo-900">Pago del alquiler y entrega al propietario</h4>
            <p className="mt-1 text-xs text-gray-600">Estas modalidades son las acordadas. Cada cobro y entrega conservará el medio realmente utilizado.</p>
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
                <label className="text-sm font-medium text-gray-800">Día de vencimiento
                    <NumericInput {...validation.inputProps('contract-due-day')} decimalPlaces={0} min="1"  max="31" value={formData.diaVencimiento} onChange={value => setFormData(current => ({ ...current, diaVencimiento: String(value) }))} className="mt-1 w-full rounded-lg border-gray-300" />
                    <FieldError id="contract-due-day" message={validation.errors['contract-due-day']} />
                </label>
                <div><label className="text-sm font-medium text-gray-800">Cobro acordado con inquilino</label><AppSelect ariaLabel="Cobro acordado con inquilino" value={formData.modalidadCobroInquilino} onChange={value => setFormData(current => ({ ...current, modalidadCobroInquilino: value, cuentaCobroAcordadaId: value === 'TRANSFERENCIA' ? current.cuentaCobroAcordadaId : '' }))} options={[{ value: '', label: 'Sin acordar' }, ...PAYMENT_METHOD_OPTIONS]} className="mt-1" /></div>
                <div><label className="text-sm font-medium text-gray-800">Pago acordado con propietario</label><AppSelect ariaLabel="Pago acordado con propietario" value={formData.modalidadPagoPropietario} onChange={value => setFormData(current => ({ ...current, modalidadPagoPropietario: value }))} options={[{ value: '', label: 'Sin acordar' }, ...PAYMENT_METHOD_OPTIONS]} className="mt-1" /></div>
            </div>
            {formData.modalidadCobroInquilino === 'TRANSFERENCIA' && <div className="mt-3"><label className="text-sm font-medium text-gray-800">Cuenta acordada para recibir la transferencia</label><AppSelect {...validation.ariaProps('contract-agreed-account')} ariaLabel="Cuenta acordada para recibir la transferencia" value={formData.cuentaCobroAcordadaId} onChange={value => { validation.clear('contract-agreed-account'); setFormData(current => ({ ...current, cuentaCobroAcordadaId: value })); }} options={[{ value: '', label: 'Seleccionar cuenta bancaria' }, ...cuentasBancarias.filter(account => account.activa && account.moneda === formData.moneda).map(account => ({ value: String(account.id), label: `${account.banco} · ${account.nombre}` }))]} className="mt-1" /><p className="mt-1 text-xs text-gray-600">Se mostrará por nombre y banco en la liquidación y el comprobante.</p><FieldError id="contract-agreed-account" message={validation.errors['contract-agreed-account']} /></div>}
        </section>
        </OptionalTerms>

        {/* ─── Servicios y gastos ─── */}
        <OptionalTerms title="Servicios y gastos" summary={formData.serviciosGastos.length ? formData.serviciosGastos.length + ' conceptos' : 'Sin conceptos'}>
        <section className="rounded-xl border border-indigo-100 bg-indigo-50/40 p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                    <h4 id="contract-services" tabIndex={-1} className="text-sm font-semibold uppercase tracking-wide text-indigo-900">Servicios y gastos</h4><FieldError id="contract-services" message={validation.errors['contract-services']} />
                    <p className="mt-1 text-xs text-indigo-800">Indicá a quién corresponde cada concepto según el contrato. Es sólo una referencia: no genera importes ni movimientos.</p>
                </div>
                <button
                    type="button"
                    onClick={addServiceExpense}
                    className="inline-flex min-h-10 shrink-0 items-center gap-1 rounded-lg border border-indigo-200 bg-white px-3 text-xs font-semibold text-indigo-700 hover:bg-indigo-50"
                >
                    <PlusCircleIcon className="h-4 w-4" />
                    Agregar concepto
                </button>
            </div>

            {formData.serviciosGastos.length > 0 && (
                <div className="mt-4 space-y-3">
                    {formData.serviciosGastos.map((serviceExpense, index) => {
                        const isSuggested = isSuggestedServiceExpense(serviceExpense.concepto);
                        return (
                            <div key={index} className="grid grid-cols-1 gap-3 rounded-lg border border-indigo-100 bg-white p-3 sm:grid-cols-[minmax(0,1fr)_minmax(10rem,0.7fr)_auto] sm:items-start">
                                <div>
                                    <label htmlFor={`contract-service-expense-${index}`} className="sr-only">Servicio o gasto</label>
                                    <AppSelect
                                        id={`contract-service-expense-${index}`}
                                        ariaLabel={`Servicio o gasto ${index + 1}`}
                                        value={isSuggested ? serviceExpense.concepto.trim().toLocaleUpperCase('es-AR') : '__OTRO__'}
                                        onChange={value => updateServiceExpense(index, { concepto: value === '__OTRO__' ? '' : value })}
                                        options={[
                                            ...CONTRACT_SERVICE_EXPENSE_SUGGESTIONS.map(concepto => ({ value: concepto, label: concepto })),
                                            { value: '__OTRO__', label: 'Otro concepto…' }
                                        ]}
                                        buttonClassName="border-gray-300 bg-white font-medium"
                                    />
                                    {!isSuggested && (
                                        <input
                                            aria-label={`Otro servicio o gasto ${index + 1}`}
                                            value={serviceExpense.concepto}
                                            onChange={event => updateServiceExpense(index, { concepto: event.target.value })}
                                            maxLength={120}
                                            placeholder="Ej.: mantenimiento de pileta"
                                            className="mt-2 min-h-[var(--ui-control-height)] w-full rounded-lg border border-gray-300 px-3 text-sm text-gray-900 focus:border-indigo-500 focus:ring-indigo-500"
                                        />
                                    )}
                                </div>
                                <div>
                                    <label htmlFor={`contract-service-expense-owner-${index}`} className="sr-only">Responsable</label>
                                    <AppSelect
                                        id={`contract-service-expense-owner-${index}`}
                                        ariaLabel={`Responsable de ${serviceExpense.concepto || 'servicio o gasto'}`}
                                        value={serviceExpense.responsable}
                                        onChange={value => updateServiceExpense(index, { responsable: value as ContractServiceExpense['responsable'] })}
                                        options={[
                                            { value: 'INQUILINO', label: 'Inquilino' },
                                            { value: 'PROPIETARIO', label: 'Propietario' }
                                        ]}
                                        buttonClassName="border-gray-300 bg-white font-medium"
                                    />
                                </div>
                                <button
                                    type="button"
                                    onClick={() => removeServiceExpense(index)}
                                    className="flex min-h-[var(--ui-control-height)] items-center justify-center rounded-lg border border-red-200 px-3 text-sm font-medium text-red-700 hover:bg-red-50"
                                    aria-label={`Quitar ${serviceExpense.concepto || 'servicio o gasto'}`}
                                >
                                    <XMarkIcon className="h-4 w-4" />
                                </button>
                            </div>
                        );
                    })}
                </div>
            )}
        </section>
        </OptionalTerms>

        {/* ─── Honorarios por Alta de Contrato ─── */}
        {!editingContract && (
            <OptionalTerms title="Honorario inicial" summary={Number(formData.honorarioInicial) > 0
                ? formData.monedaHonorarioInicial + ' ' + formatCurrency(Number(formData.honorarioInicial), formData.monedaHonorarioInicial)
                : 'Sin cobro inicial'}>
            <div className="bg-green-50 p-4 rounded-xl border border-green-100">
                <h4 className="text-sm font-semibold text-green-900 mb-3 uppercase tracking-wide">
                    Honorarios por Alta de Contrato
                </h4>
                <p className="text-xs text-green-700 mb-3">
                    Si se cobra un honorario único por firmar este contrato, regístralo aquí. Se sumará automáticamente a Gestión financiera.
                </p>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    <div>
                        <label htmlFor="contract-initial-fee" className="block text-xs font-medium text-green-800 mb-1">
                            Monto Honorario de Alta
                        </label>
                        <NumericInput
                            {...validation.inputProps('contract-initial-fee')}
                            name="honorarioInicial"
                            className="w-full rounded-lg border-green-300 bg-white shadow-sm focus:border-green-500 focus:ring-green-500 sm:text-sm py-2 px-3"
                            placeholder="Monto a cobrar hoy..."
                            value={formData.honorarioInicial}
                            onChange={val => {
                                if (!val) {
                                    validation.clear('contract-initial-fee-method');
                                    validation.clear('contract-initial-fee-bank');
                                }
                                setFormData(prev => ({ ...prev, honorarioInicial: val.toString() }));
                            }}
                            icon={<span className="text-sm font-semibold text-green-700">{formData.monedaHonorarioInicial === 'USD' ? 'US$' : '$'}</span>}
                        />
                        <FieldError id="contract-initial-fee" message={validation.errors['contract-initial-fee']} />
                    </div>
                    <div>
                        <label htmlFor="contract-initial-fee-currency" className="block text-xs font-medium text-green-800 mb-1">
                            Moneda del honorario
                        </label>
                        <AppSelect
                            id="contract-initial-fee-currency"
                            name="monedaHonorarioInicial"
                            ariaLabel="Moneda del honorario de alta"
                            value={formData.monedaHonorarioInicial}
                            onChange={(value) => setFormData(prev => ({ ...prev, monedaHonorarioInicial: value as Moneda, honorarioInicialCuentaBancariaId: '' }))}
                            options={[
                                { value: 'ARS', label: `ARS — ${MONEDA_LABELS.ARS}` },
                                { value: 'USD', label: `USD — ${MONEDA_LABELS.USD}` }
                            ]}
                            buttonClassName="border-green-300 focus-visible:border-green-500 focus-visible:ring-green-100 data-open:border-green-500 data-open:ring-green-100"
                        />
                    </div>
                    <div>
                        <label htmlFor="contract-initial-fee-method" className="block text-xs font-medium text-green-800 mb-1">
                            Método de Pago *
                        </label>
                        <AppSelect
                            {...validation.ariaProps('contract-initial-fee-method')}
                            name="honorarioInicialMetodoPago"
                            required
                            ariaLabel="Método de pago del honorario inicial"
                            value={formData.honorarioInicialMetodoPago}
                            onChange={value => {
                                validation.clear('contract-initial-fee-method');
                                if (value === 'EFECTIVO') validation.clear('contract-initial-fee-bank');
                                setFormData(prev => ({ ...prev, honorarioInicialMetodoPago: value, honorarioInicialCuentaBancariaId: value === 'EFECTIVO' ? '' : prev.honorarioInicialCuentaBancariaId }));
                            }}
                            options={[
                                { value: "", label: "Seleccionar un método…", disabled: true },
                                ...PAYMENT_METHOD_OPTIONS
                            ]}
                            buttonClassName="border-green-300 focus-visible:border-green-500 focus-visible:ring-green-100 data-open:border-green-500 data-open:ring-green-100"
                        />
                        <FieldError id="contract-initial-fee-method" message={validation.errors['contract-initial-fee-method']} />
                    </div>
                </div>
                {formData.honorarioInicialMetodoPago && formData.honorarioInicialMetodoPago !== 'EFECTIVO' && <div className="mt-4">
                    <label htmlFor="contract-initial-fee-bank" className="block text-xs font-medium text-green-800 mb-1">Banco / cuenta donde ingresó *</label>
                    <AppSelect
                        {...validation.ariaProps('contract-initial-fee-bank')}
                        ariaLabel="Cuenta bancaria del honorario inicial"
                        required
                        value={formData.honorarioInicialCuentaBancariaId}
                        onChange={value => { validation.clear('contract-initial-fee-bank'); setFormData(prev => ({ ...prev, honorarioInicialCuentaBancariaId: value })); }}
                        options={[{ value: '', label: cuentasBancarias.some(cuenta => cuenta.moneda === formData.monedaHonorarioInicial) ? 'Seleccionar cuenta' : 'No hay cuentas activas para esta moneda' }, ...cuentasBancarias.filter(cuenta => cuenta.moneda === formData.monedaHonorarioInicial).map(cuenta => ({ value: String(cuenta.id), label: `${cuenta.banco} — ${cuenta.nombre}` }))]}
                        buttonClassName="border-green-300 focus-visible:border-green-500 focus-visible:ring-green-100"
                    />
                    <FieldError id="contract-initial-fee-bank" message={validation.errors['contract-initial-fee-bank']} />
                </div>}
            </div>
            </OptionalTerms>
        )}

        {/* ─── Observaciones ─── */}
        <OptionalTerms title="Observaciones" summary={formData.observations.trim().slice(0, 55) || 'Sin observaciones'}>
        <div>
            <label htmlFor="contract-observations" className="block text-xs font-medium text-gray-700 mb-1">
                Observaciones (opcional)
            </label>
            <textarea
                id="contract-observations"
                name="observations"
                rows={3}
                className="ui-field"
                placeholder="Ingresá cualquier observación relevante..."
                value={formData.observations}
                onChange={handleChange}
            />
        </div>
        </OptionalTerms>
    </>;
}
