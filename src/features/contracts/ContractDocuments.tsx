import { XMarkIcon } from '@heroicons/react/24/outline';
import AppSelect from '../../components/AppSelect';
import LocalizedFilePicker from '../../components/LocalizedFilePicker';
import type { ContractDraft } from '../../services/contracts.service';
import {
    ATTACHMENT_ACCEPT, ATTACHMENT_FORMATS_LABEL, MAIN_CONTRACT_ACCEPT, MAIN_CONTRACT_FORMATS_LABEL,
    validateAttachmentFile, validateMainContractFile
} from '../../utils/documentFiles';
import type { ContractFields } from './contract-fields';

interface Props extends ContractFields {
    draft: ContractDraft | null;
    isSubmitting: boolean;
    busy: boolean;
    onDeleteDraftAttachment?: (attachmentId: number) => Promise<void>;
}

export default function ContractDocuments({ formData, setFormData, handleChange, validation, draft, isSubmitting, busy, onDeleteDraftAttachment }: Props) {
    const handleFileSelection = (files: File[]) => {
        validation.clear('contract-main-file');
        setFormData(prev => ({ ...prev, file: files[0] || null }));
    };

    const handleAdditionalFilesSelection = (files: File[]) => {
        validation.clear('contract-additional-files');
        setFormData(prev => ({
            ...prev,
            additionalFiles: files,
        }));
    };

    const removeAdditionalFile = (index: number) => {
        setFormData((prev) => ({
            ...prev,
            additionalFiles: prev.additionalFiles.filter((_, i) => i !== index),
        }));
    };

    return <>
        {/* ─── Archivos ─── */}
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <LocalizedFilePicker
                id="contract-main-file"
                errorMessage={validation.errors['contract-main-file']}
                label="Contrato principal"
                accept={MAIN_CONTRACT_ACCEPT}
                formatsLabel={MAIN_CONTRACT_FORMATS_LABEL}
                selectedFiles={formData.file ? [formData.file] : []}
                onFilesSelected={handleFileSelection}
                validateFile={validateMainContractFile}
                onValidationError={message => validation.showErrors({ 'contract-main-file': message })}
                disabled={isSubmitting}
            />
            <LocalizedFilePicker
                id="contract-additional-files"
                errorMessage={validation.errors['contract-additional-files']}
                label="Archivos adicionales"
                accumulate
                accept={ATTACHMENT_ACCEPT}
                formatsLabel={ATTACHMENT_FORMATS_LABEL}
                selectedFiles={formData.additionalFiles}
                onFilesSelected={handleAdditionalFilesSelection}
                validateFile={validateAttachmentFile}
                onValidationError={message => validation.showErrors({ 'contract-additional-files': message })}
                multiple
                disabled={isSubmitting}
            />
        </div>

        {(formData.file || draft?.adjuntos.some(attachment => attachment.tipo === 'CONTRATO_PRINCIPAL')) && (
            <div>
                <label htmlFor="contract-document-observation" className="block text-xs font-medium text-gray-700 mb-1">
                    Observación de esta versión (opcional)
                </label>
                <textarea
                    id="contract-document-observation"
                    name="observacionDocumento"
                    rows={2}
                    className="ui-field"
                    placeholder="Ej.: Reemplaza el contrato firmado el 01/03/2026"
                    value={formData.observacionDocumento}
                    onChange={handleChange}
                />
                <p className="mt-1 text-xs text-gray-500">
                    Al reemplazar el contrato principal, la versión anterior se conserva en el historial.
                </p>
            </div>
        )}

        {/* Lista de archivos adicionales seleccionados */}
        {formData.additionalFiles.length > 0 && (
            <div className="bg-gray-50 rounded-lg p-3">
                <div className="mb-3 max-w-sm">
                    <label className="mb-1 block text-xs font-medium text-gray-700">
                        Tipo de archivos adicionales
                    </label>
                    <AppSelect
                        value={formData.tipoArchivosAdicionales}
                        onChange={value => setFormData(prev => ({
                            ...prev,
                            tipoArchivosAdicionales: value as 'ADENDA' | 'ADJUNTO'
                        }))}
                        options={[
                            { value: 'ADJUNTO', label: 'Adjuntos', description: 'Documentación complementaria.' },
                            { value: 'ADENDA', label: 'Adendas', description: 'Modifican o complementan el contrato.' }
                        ]}
                        ariaLabel="Tipo de archivos adicionales"
                        disabled={isSubmitting}
                    />
                </div>
                <h5 className="text-xs font-medium text-gray-700 mb-2">
                    Archivos adicionales seleccionados:
                </h5>
                <ul className="space-y-2">
                    {formData.additionalFiles.map((file, index) => (
                        <li
                            key={index}
                            className="flex items-center justify-between text-sm bg-white p-2 rounded border border-gray-200"
                        >
                            <span className="truncate text-gray-600">
                                {file.name}
                            </span>
                            <button
                                type="button"
                                onClick={() => removeAdditionalFile(index)}
                                className="text-red-500 hover:text-red-700"
                            >
                                <XMarkIcon className="w-4 h-4" />
                            </button>
                        </li>
                    ))}
                </ul>
            </div>
        )}

        {draft && draft.adjuntos.length > 0 && (
            <div className="rounded-lg border border-indigo-100 bg-indigo-50 p-3" aria-label="Documentos guardados en el borrador">
                <p className="text-xs font-semibold text-indigo-900">Documentos guardados en el borrador</p>
                <p className="mt-1 text-xs text-indigo-800">Se incorporarán al contrato al finalizarlo.</p>
                <ul className="mt-2 space-y-2">
                    {draft.adjuntos.map(attachment => (
                        <li key={attachment.id} className="flex items-center justify-between gap-3 rounded bg-white px-3 py-2 text-sm text-gray-700">
                            <span className="min-w-0 truncate">{attachment.nombreArchivo} <span className="text-xs text-gray-500">({attachment.tipo === 'CONTRATO_PRINCIPAL' ? 'principal' : attachment.tipo.toLowerCase()})</span></span>
                            <button
                                type="button"
                                disabled={busy}
                                onClick={() => void onDeleteDraftAttachment?.(attachment.id)}
                                className="shrink-0 text-xs font-semibold text-red-600 hover:text-red-800 disabled:opacity-50"
                            >
                                Quitar
                            </button>
                        </li>
                    ))}
                </ul>
            </div>
        )}
    </>;
}
