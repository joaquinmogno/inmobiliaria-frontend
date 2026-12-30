import ContractParties from '../features/contracts/ContractParties';
import ContractTerms from '../features/contracts/ContractTerms';
import ContractDocuments from '../features/contracts/ContractDocuments';
import ContractReview from '../features/contracts/ContractReview';
import { useDraftProgress } from '../features/contracts/useDraftProgress';
import { useMobileLayout } from '../hooks/useMobileLayout';
import { useAuth } from '../context/AuthContext';
import { hasPermission } from '../utils/permissions';
import { useContractViewport } from '../features/contracts/useContractViewport';
import { useFieldValidation, validationMessage } from './FieldError';
import { Fragment, useState, useEffect } from "react";
import { Dialog, Transition } from "@headlessui/react";
import { XMarkIcon } from "@heroicons/react/24/outline";
import type { Property } from "../services/properties.service";
import { type Contract, type ContractDraft } from "../services/contracts.service";
import { toast } from "react-hot-toast";
import FormError, { useFormError } from "./FormError";
import { addMonthsToDateInput } from "../utils/date";
import {
    buildContractPayload,
    buildContractDraftData,
    createContractFormFromContract,
    createContractFormFromDraft,
    createEmptyContractForm,
    createRenewalContractForm,
    emptyContractParty,
    getContractFormIssues,
    getContractPhoneIssue,
    getContractPhoneUpdates,
    type ContractParty
} from "../features/contracts/contract-form.model";
const steps = ['Partes', 'Condiciones', 'Archivos', 'Revisar'];

interface NewContractModalProps {
    isOpen: boolean;
    onClose: () => void;
    onSave: (data: any) => void | Promise<void>;
    editingContract?: Contract | null;
    renewingContract?: Contract | null;
    draft?: ContractDraft | null;
    onSaveDraft?: (data: {
        datos: ReturnType<typeof buildContractDraftData>;
        principalFile: File | null;
        additionalFiles: File[];
        additionalFilesType: 'ADENDA' | 'ADJUNTO';
    }, draft: ContractDraft | null, onUploaded: (file: File) => void) => Promise<ContractDraft>;
    onDeleteDraftAttachment?: (attachmentId: number) => Promise<void>;
}

export default function NewContractModal({
    isOpen,
    onClose,
    onSave,
    editingContract,
    renewingContract,
    draft = null,
    onSaveDraft,
    onDeleteDraftAttachment
}: NewContractModalProps) {
    const { user } = useAuth();
    const canEditExistingPhone = Boolean(editingContract) && hasPermission(user, 'personas.editar');
    const [selectedProperty, setSelectedProperty] = useState<Property | null>(null);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const validation = useFieldValidation();
    const { error: formError, setError: setFormError, reportError, formRef } = useFormError();

    const [owners, setOwners] = useState<ContractParty[]>([emptyContractParty()]);
    const [tenants, setTenants] = useState<ContractParty[]>([emptyContractParty()]);
    const [formData, setFormData] = useState(createEmptyContractForm);
    useEffect(() => { validation.reset(); setFormError(''); }, [isOpen, editingContract?.id]);

    const mobile = useMobileLayout();
    const stepped = mobile;
    useContractViewport(isOpen && mobile, formRef);
    const [step, setStep] = useState(0);
    const [initializedForm, setInitializedForm] = useState(false);
    const saveDraft = !editingContract && !renewingContract && onSaveDraft;
    const draftData = buildContractDraftData(formData, selectedProperty, owners, tenants);
    const pendingFiles = formData.additionalFiles.length + Number(Boolean(formData.file));
    const progress = useDraftProgress({
        ready: isOpen && initializedForm,
        snapshot: JSON.stringify(draftData),
        pendingFiles,
        submitting: isSubmitting,
        onClose,
        autosave: saveDraft ? async () => {
            await saveDraft({
                datos: draftData, principalFile: null, additionalFiles: [],
                additionalFilesType: formData.tipoArchivosAdicionales
            }, draft, () => undefined);
        } : undefined
    });
    const moveTo = (next: number) => {
        setStep(next);
        if (formRef.current) formRef.current.scrollTop = 0;
    };
    const showField = (field: HTMLElement | null) => {
        const details = field?.closest('details');
        if (details) details.open = true;
        const target = field?.closest<HTMLElement>('[data-step]');
        if (stepped && target) moveTo(Number(target.dataset.step));
    };

    // Initialize only on opening. Saving metadata or attachments must not reset
    // unsaved edits or clear pending files in this same editing session.
    useEffect(() => {
        if (!isOpen) { setInitializedForm(false); return; }
        if (initializedForm) return;
        setInitializedForm(true);
        setStep(0);
        if (isOpen && editingContract) {
            setSelectedProperty(editingContract.propiedad as any);
            setOwners(editingContract.propietarios.map(p => ({
                id: p.persona.id,
                nombreCompleto: p.persona.nombreCompleto,
                telefono: p.persona.telefono || ""
            })));
            setTenants(editingContract.inquilinos.map(i => ({
                id: i.persona.id,
                nombreCompleto: i.persona.nombreCompleto,
                telefono: i.persona.telefono || ""
            })));

            setFormData(createContractFormFromContract(editingContract));
        } else if (isOpen && renewingContract) {
            setSelectedProperty(renewingContract.propiedad as Property);
            setOwners(renewingContract.propietarios.map(p => ({
                id: p.persona.id,
                nombreCompleto: p.persona.nombreCompleto,
                telefono: p.persona.telefono || ""
            })));
            setTenants(renewingContract.inquilinos.map(i => ({
                id: i.persona.id,
                nombreCompleto: i.persona.nombreCompleto,
                telefono: i.persona.telefono || ""
            })));
            setFormData(createRenewalContractForm(renewingContract));
        } else if (isOpen && draft) {
            const restored = createContractFormFromDraft(draft.datos);
            setFormData(restored.form);
            setSelectedProperty(restored.selectedProperty);
            setOwners(restored.owners);
            setTenants(restored.tenants);
        } else if (isOpen && !editingContract) {
            setFormData(createEmptyContractForm());
            setSelectedProperty(null);
            setOwners([emptyContractParty()]);
            setTenants([emptyContractParty()]);
        }
    }, [isOpen, initializedForm, editingContract, renewingContract, draft]);

    // Suggest a date only in response to an explicit schedule edit. Restoring
    // a draft must preserve its saved date, including a manually chosen one.
    const suggestUpdateDate = (next: typeof formData) => {
        const months = Number(next.frecuenciaActualizacion);
        if (!editingContract && next.requiereActualizacion && next.startDate && Number.isInteger(months) && months > 0) {
            return { ...next, updateDate: addMonthsToDateInput(next.startDate, months) };
        }
        return next;
    };

    const handleChange = (
        e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
    ) => {
        const { name, value } = e.target;
        setFormData(prev => {
            const next = { ...prev, [name]: value };
            return name === 'startDate' ? suggestUpdateDate(next) : next;
        });
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (progress.busy) return;
        if (stepped && !editingContract && step < 3) { moveTo(step + 1); return; }
        setFormError('');
        const errors: Record<string, string> = {};
        const form = formRef.current;
        const invalid = form?.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input:invalid, textarea:invalid');
        for (const field of invalid ?? []) {
            if (field.id) errors[field.id] = validationMessage(field);
        }
        const issues = getContractFormIssues(formData, owners, tenants);
        const phone = editingContract && getContractPhoneIssue(editingContract, owners, tenants);
        if (phone) issues.push(phone);
        for (const issue of issues) {
            if (issue.field.endsWith('-group') && Object.keys(errors).some(id => issue.field.includes(id.split('-')[0]) && id.endsWith('-name'))) continue;
            errors[issue.field] ??= issue.message;
        }
        // Follow document order even for accordions, controls outside the active step and custom selects.
        const ordered: Record<string, string> = {};
        for (const field of form?.querySelectorAll<HTMLElement>('[id]') ?? []) {
            if (!Object.prototype.hasOwnProperty.call(errors, field.id)) continue;
            ordered[field.id] = errors[field.id];
        }
        if (Object.keys(errors).length) {
            const fields = { ...ordered, ...errors };
            const first = document.getElementById(Object.keys(fields)[0]);
            showField(first);
            validation.showErrors(fields);
            return;
        }

        validation.reset();
        const dataToSave = {
            ...buildContractPayload(formData, selectedProperty, owners, tenants),
            ...(editingContract ? { telefonosPersonas: getContractPhoneUpdates(editingContract, owners, tenants) } : {}),
            ...(renewingContract ? { contratoAnteriorId: renewingContract.id } : {}),
            ...(draft ? { borradorId: draft.id, borradorVersion: draft.version } : {})
        };

        setIsSubmitting(true);
        try {
            await onSave(dataToSave);
            setSelectedProperty(null);
            setOwners([emptyContractParty()]);
            setTenants([emptyContractParty()]);
            onClose();
        } catch (error) {
            reportError(error, "No se pudo guardar el contrato");
        } finally {
            setIsSubmitting(false);
        }
    };

    const handleSaveDraft = async () => {
        if (progress.busy || !saveDraft) return;
        const invalidNumber = Array.from(formRef.current?.querySelectorAll<HTMLInputElement>('input') || []).find(input => input.validity.customError);
        if (invalidNumber) { showField(invalidNumber); requestAnimationFrame(() => invalidNumber.reportValidity()); return; }
        setFormError("");
        setIsSubmitting(true);
        try {
            await saveDraft({
                datos: draftData,
                principalFile: formData.file,
                additionalFiles: formData.additionalFiles,
                additionalFilesType: formData.tipoArchivosAdicionales
            }, draft, uploaded => {
                setFormData(prev => ({
                    ...prev,
                    file: prev.file === uploaded ? null : prev.file,
                    additionalFiles: prev.additionalFiles.filter(file => file !== uploaded)
                }));
            });
            progress.markSaved();
            toast.success('Borrador guardado. Podés retomarlo cuando quieras.');
        } catch (error) {
            reportError(error, 'No se pudo guardar el borrador');
        } finally {
            setIsSubmitting(false);
        }
    };

    const fields = { formData, setFormData, handleChange, validation };
    return (
        <Transition appear show={isOpen} as={Fragment}>
            {/* onClose={() => {}} prevents accidental close on backdrop click */}
            <Dialog as="div" className="relative z-50" onClose={() => {}}>
                <Transition.Child
                    as={Fragment}
                    enter="ui-modal-enter-transition"
                    enterFrom="opacity-0"
                    enterTo="opacity-100"
                    leave="ui-modal-leave-transition"
                    leaveFrom="opacity-100"
                    leaveTo="opacity-0"
                >
                    <div className="fixed inset-0 bg-black/30 backdrop-blur-sm" />
                </Transition.Child>

                <div className="fixed inset-0 overflow-hidden">
                    <div className="flex h-full min-h-0 items-end justify-center text-center sm:items-center sm:p-4">
                        <Transition.Child
                            as={Fragment}
                            enter="ui-modal-enter-transition"
                            enterFrom="opacity-0 scale-[0.98]"
                            enterTo="opacity-100 scale-100"
                            leave="ui-modal-leave-transition"
                            leaveFrom="opacity-100 scale-100"
                            leaveTo="opacity-0 scale-[0.98]"
                        >
                            <Dialog.Panel data-contract-panel className="flex max-h-[100dvh] w-full max-w-4xl transform flex-col overflow-hidden rounded-t-2xl bg-white text-left align-middle shadow-xl transition-all sm:max-h-[90dvh] sm:rounded-2xl">
                                <div className="shrink-0 flex justify-between items-center border-b border-gray-100 px-4 py-1 sm:p-5">
                                    <Dialog.Title
                                        as="h3"
                                        className="text-xl font-bold leading-6 text-gray-900"
                                    >
                                        {editingContract ? 'Editar contrato' : renewingContract ? `Renovar contrato #${renewingContract.id}` : draft ? 'Continuar borrador' : 'Nuevo contrato'}
                                    </Dialog.Title>
                                    <button
                                        aria-label="Cerrar contrato"
                                        onClick={progress.close}
                                        disabled={progress.busy}
                                        className="ui-icon-button min-w-11"
                                    >
                                        <XMarkIcon className="w-6 h-6" />
                                    </button>
                                </div>

                                {stepped && <nav aria-label="Pasos del contrato" className="flex shrink-0 border-b border-gray-200 px-1">
                                    {steps.map((title, index) => <button type="button" key={title} onClick={() => moveTo(index)}
                                        aria-label={'Paso ' + (index + 1) + ' · ' + title} aria-current={index === step ? 'step' : undefined}
                                        className={'min-h-11 grow border-b-2 px-1 text-xs font-semibold ' + (step === index ? 'border-indigo-600 text-indigo-800' : 'border-transparent text-slate-600')}>
                                        {title}
                                    </button>)}
                                </nav>}
                                <form id="contract-form" noValidate ref={formRef} onSubmit={handleSubmit} className="modal-scroll flex-1 p-4 sm:p-5 space-y-4">
                                    <FormError message={formError} />
                                    {renewingContract && (!stepped || step === 0) && (
                                        <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-4 text-sm text-indigo-950">
                                            <p className="font-semibold">Renovación guiada del contrato #{renewingContract.id}</p>
                                            <p className="mt-1 text-indigo-800">Se copiaron el inmueble, las partes y las condiciones comerciales. Revisá las fechas e importes antes de guardar; no se trasladan liquidaciones, pagos, cuotas ni documentos.</p>
                                        </div>
                                    )}
                                    <div data-step="0" hidden={stepped && step !== 0} className="space-y-4">
                                        <ContractParties {...fields} editingContract={!!editingContract} renewingContract={!!renewingContract}
                                            selectedProperty={selectedProperty} setSelectedProperty={setSelectedProperty}
                                            owners={owners} setOwners={setOwners} tenants={tenants} setTenants={setTenants}
                                            canEditExistingPhone={canEditExistingPhone} />
                                    </div>
                                    <div data-step="1" hidden={stepped && step !== 1} className="space-y-4">
                                        <ContractTerms {...fields} editingContract={!!editingContract} suggestUpdateDate={suggestUpdateDate} />
                                    </div>
                                    <div data-step="2" hidden={stepped && step !== 2} className="space-y-4">
                                        <ContractDocuments {...fields} isSubmitting={isSubmitting} busy={progress.busy} draft={draft}
                                            onDeleteDraftAttachment={onDeleteDraftAttachment} />
                                    </div>
                                    {stepped && step === 3 && <ContractReview data={draftData} draft={draft} principal={formData.file}
                                        additional={formData.additionalFiles} edit={moveTo} />}
                                </form>
                                    {saveDraft && <div role="status" aria-label="Estado del borrador" className="shrink-0 border-t border-gray-100 bg-slate-50 px-4 py-1 text-xs text-slate-700">
                                        {progress.saving ? 'Guardando datos…' : progress.failed && progress.changed
                                            ? 'No se pudo confirmar el guardado automático. Revisá el borrador antes de reintentar.'
                                            : progress.changed ? 'Cambios pendientes de guardar'
                                                : draft ? 'Datos guardados a las ' + new Date(draft.fechaActualizacion).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })
                                                    : 'Guardado automático de datos activado'}
                                        {pendingFiles > 0 && <p className="font-medium text-amber-900">Archivos pendientes ({pendingFiles}). Usá «Guardar borrador» para incluirlos.</p>}
                                    </div>}
                                    <div className="contract-actions grid shrink-0 grid-cols-2 gap-2 border-t border-gray-100 bg-white p-2 sm:p-4 sm:flex sm:justify-end sm:px-6">
                                        <button
                                            type="button"
                                            onClick={progress.close}
                                            disabled={progress.busy}
                                            className="min-h-[var(--ui-control-height)] flex-1 px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 sm:flex-none"
                                        >
                                            Cancelar
                                        </button>
                                        {saveDraft && (
                                            <button
                                                type="button"
                                                onClick={handleSaveDraft}
                                                disabled={progress.busy}
                                                className="min-h-[var(--ui-control-height)] flex-1 rounded-lg border border-indigo-200 bg-indigo-50 px-1 sm:px-4 py-2 text-sm font-medium text-indigo-700 hover:bg-indigo-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 disabled:opacity-50 sm:flex-none"
                                            >
                                                {isSubmitting ? 'Guardando...' : 'Guardar borrador'}
                                            </button>
                                        )}
                                        {stepped && !editingContract && step < 3 ? <button key="next" type="button" className="ui-button ui-button-primary col-span-2"
                                            onClick={() => moveTo(step + 1)}>Siguiente · {steps[step + 1]}</button> : <button key="submit"
                                            type="submit"
                                            form="contract-form"
                                            disabled={progress.busy}
                                            className={`ui-button ui-button-primary ${!editingContract && !renewingContract && onSaveDraft ? 'col-span-2' : ''} sm:flex-none`}
                                        >
                                            {isSubmitting ? 'Guardando...' : editingContract ? 'Guardar cambios' : 'Guardar contrato'}
                                        </button>}
                                    </div>
                            </Dialog.Panel>
                        </Transition.Child>
                    </div>
                </div>
            </Dialog>
        </Transition>
    );
}
