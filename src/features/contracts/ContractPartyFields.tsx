import FieldError, { useFieldValidation } from '../../components/FieldError';
import { MagnifyingGlassIcon, XMarkIcon } from '@heroicons/react/24/outline';
import AutocompleteSelector from '../../components/AutocompleteSelector';
import { personasService, type Persona } from '../../services/personas.service';
import type { ContractParty } from './contract-form.model';

type Props = {
    validation: ReturnType<typeof useFieldValidation>;
    kind: 'owner' | 'tenant';
    parties: ContractParty[];
    editing: boolean;
    canEditExistingPhone?: boolean;
    searching: boolean;
    onSearchingChange: (searching: boolean) => void;
    onAdd: (person: Persona | null) => void;
    onUpdate: (index: number, field: 'nombreCompleto' | 'telefono', value: string) => void;
    onRemove: (index: number) => void;
};

export default function ContractPartyFields({
    validation, kind, parties, editing, canEditExistingPhone = false, searching, onSearchingChange, onAdd, onUpdate, onRemove
}: Props) {
    const owner = kind === 'owner';
    const title = owner ? 'Propietarios' : 'Inquilinos';
    const singular = owner ? 'propietario' : 'inquilino';
    const searchLabel = owner ? 'Buscar Propietario' : 'Buscar Inquilino';

    return (
        <section id={`contract-${kind}-group`} tabIndex={-1} aria-describedby={validation.errors[`contract-${kind}-group`] ? `contract-${kind}-group-error` : undefined} className="ui-form-section">
            <div className="mb-3 flex items-center justify-between">
                <h4 className="text-sm font-semibold uppercase tracking-wide text-indigo-900">{title} *</h4>
                {!editing && <button type="button" onClick={() => onAdd(null)} className="min-h-11 text-xs font-medium text-indigo-700 hover:text-indigo-900">+ AGREGAR OTRO</button>}
            </div>
            <FieldError id={`contract-${kind}-group`} message={validation.errors[`contract-${kind}-group`]} />
            <div className="space-y-3">
                {parties.map((party, index) => (
                    <div key={`${party.id || 'manual'}-${index}`} className="relative rounded-lg border border-gray-200 bg-white p-3">
                        {parties.length > 1 && !editing && (
                            <button type="button" onClick={() => onRemove(index)} className="absolute right-2 top-2 text-red-500 hover:text-red-700" aria-label={`Quitar ${singular} ${index + 1}`}>
                                <XMarkIcon className="h-4 w-4" />
                            </button>
                        )}
                        <p className="mb-2 text-xs font-bold text-status-accent">
                            {index === 0 ? `${singular.toUpperCase()} PRINCIPAL` : `${owner ? 'CO-PROPIETARIO' : 'CO-INQUILINO'} ${index}`}
                            {party.id && <span className="ml-2 text-status-success">(existente)</span>}
                        </p>
                        <div className="space-y-2">
                            <label className="sr-only" htmlFor={`${owner ? 'owner' : 'tenant'}-${index}-name`}>Nombre completo de {singular.toLowerCase()} {index + 1}</label>
                            <input {...validation.inputProps(`${kind}-${index}-name`)} type="text" placeholder="Nombre Completo *" required className="ui-field" value={party.nombreCompleto} onChange={event => onUpdate(index, 'nombreCompleto', event.target.value)} disabled={!!party.id || editing} />
                            <FieldError id={`${kind}-${index}-name`} message={validation.errors[`${kind}-${index}-name`]} />
                            <label className="sr-only" htmlFor={`${owner ? 'owner' : 'tenant'}-${index}-phone`}>Teléfono de {singular.toLowerCase()} {index + 1}</label>
                            <input {...validation.inputProps(`${kind}-${index}-phone`)} type="tel" maxLength={40} placeholder="Teléfono" className="ui-field" value={party.telefono} onChange={event => onUpdate(index, 'telefono', event.target.value)} disabled={(!!party.id || editing) && !canEditExistingPhone} />
                            <FieldError id={`${kind}-${index}-phone`} message={validation.errors[`${kind}-${index}-phone`]} />
                        </div>
                    </div>
                ))}
                {!editing && (!searching ? (
                    <button type="button" onClick={() => onSearchingChange(true)} className="mt-1 flex items-center gap-1 text-xs font-semibold text-status-accent hover:text-indigo-900">
                        <MagnifyingGlassIcon className="h-4 w-4" />¿Buscar {singular} existente?
                    </button>
                ) : (
                    <div>
                        <AutocompleteSelector<Persona>
                            label={searchLabel}
                            placeholder="Nombre o DNI..."
                            onSearch={personasService.search}
                            onSelect={onAdd}
                            renderItem={person => `${person.nombreCompleto} ${person.dni ? `(${person.dni})` : ''}`}
                            renderSelection={() => ''}
                            idField="id"
                            value={null}
                        />
                        <button type="button" onClick={() => onSearchingChange(false)} className="mt-1 text-xs text-gray-600 hover:text-gray-700">Cancelar búsqueda</button>
                    </div>
                ))}
            </div>
        </section>
    );
}
