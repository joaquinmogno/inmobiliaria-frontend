import { useState, type Dispatch, type SetStateAction } from 'react';
import { MagnifyingGlassIcon, PlusCircleIcon } from '@heroicons/react/24/outline';
import AutocompleteSelector from '../../components/AutocompleteSelector';
import FieldError from '../../components/FieldError';
import { propertiesService, type Property } from '../../services/properties.service';
import type { Persona } from '../../services/personas.service';
import ContractPartyFields from './ContractPartyFields';
import { emptyContractParty, selectExistingParty, type ContractParty } from './contract-form.model';
import type { ContractFields } from './contract-fields';

interface Props extends ContractFields {
    editingContract: boolean;
    renewingContract: boolean;
    canEditExistingPhone: boolean;
    selectedProperty: Property | null;
    setSelectedProperty: Dispatch<SetStateAction<Property | null>>;
    owners: ContractParty[];
    tenants: ContractParty[];
    setOwners: Dispatch<SetStateAction<ContractParty[]>>;
    setTenants: Dispatch<SetStateAction<ContractParty[]>>;
}

export default function ContractParties({ formData, setFormData, handleChange, validation, editingContract, renewingContract,
    canEditExistingPhone, selectedProperty, setSelectedProperty, owners, setOwners, tenants, setTenants }: Props) {
    // false = manual entry (default); true = searching existing
    const [searchingExistingProperty, setSearchingExistingProperty] = useState(false);
    const [searchingExistingOwner, setSearchingExistingOwner] = useState(false);
    const [searchingExistingTenant, setSearchingExistingTenant] = useState(false);
    const handlePropertySelect = (property: Property | null) => {
        setSelectedProperty(property);
        if (property) {
            setFormData(prev => ({
                ...prev,
                address: property.direccion,
                floor: property.piso || "",
                unit: property.departamento || "",
            }));
        }
    };

    const addOwner = (owner: Persona | null) => {
        validation.clear('contract-owner-group');
        if (owner) {
            setOwners(prev => selectExistingParty(prev, owner));
        } else {
            setOwners(prev => [...prev, emptyContractParty()]);
        }
        setSearchingExistingOwner(false);
    };

    const updateOwner = (index: number, field: string, value: string) => {
        validation.clear('contract-owner-group');
        setOwners(prev => {
            const next = [...prev];
            next[index] = { ...next[index], [field]: value };
            return next;
        });
    };

    const removeOwner = (index: number) => {
        validation.clear('contract-owner-group');
        setOwners(prev => prev.filter((_, i) => i !== index));
    };

    const addTenant = (tenant: Persona | null) => {
        validation.clear('contract-tenant-group');
        if (tenant) {
            setTenants(prev => selectExistingParty(prev, tenant));
        } else {
            setTenants(prev => [...prev, emptyContractParty()]);
        }
        setSearchingExistingTenant(false);
    };

    const updateTenant = (index: number, field: string, value: string) => {
        validation.clear('contract-tenant-group');
        setTenants(prev => {
            const next = [...prev];
            next[index] = { ...next[index], [field]: value };
            return next;
        });
    };

    const removeTenant = (index: number) => {
        validation.clear('contract-tenant-group');
        setTenants(prev => prev.filter((_, i) => i !== index));
    };

    return <>
        <div><h3 className="text-base font-semibold text-slate-900">Datos principales del contrato</h3></div>
        {/* ─── Sección Inmueble ─── */}
        <div className="ui-form-section">
            <div className="flex justify-between items-center mb-3">
                <h4 className="text-sm font-semibold text-indigo-900 uppercase tracking-wide">
                    Datos del Inmueble
                </h4>
                {!editingContract && !renewingContract && (
                    <button
                        type="button"
                        onClick={() => {
                            setSearchingExistingProperty(v => !v);
                            setSelectedProperty(null);
                            setFormData(prev => ({ ...prev, address: "", floor: "", unit: "" }));
                        }}
                        className="flex items-center gap-1 text-xs text-indigo-600 hover:text-indigo-800 font-semibold"
                    >
                        {searchingExistingProperty
                            ? <><PlusCircleIcon className="w-4 h-4" /> Ingresar manualmente</>
                            : <><MagnifyingGlassIcon className="w-4 h-4" /> Buscar inmueble existente</>
                        }
                    </button>
                )}
            </div>

            {searchingExistingProperty && !editingContract && !renewingContract ? (
                <AutocompleteSelector<Property>
                    label="Buscar Propiedad"
                    placeholder="Buscar por dirección..."
                    onSearch={propertiesService.search}
                    onSelect={handlePropertySelect}
                    renderItem={(p) => `${p.direccion}${p.piso ? ` ${p.piso}°` : ""}${p.departamento ? ` ${p.departamento}` : ""}`}
                    renderSelection={(p) => `${p.direccion}${p.piso ? ` ${p.piso}°` : ""}${p.departamento ? ` ${p.departamento}` : ""}`}
                    idField="id"
                    value={selectedProperty}
                />
            ) : (
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
                    <div className="sm:col-span-8">
                        <label htmlFor="contract-property-address" className="block text-xs font-medium text-gray-700 mb-1">
                            Dirección *
                        </label>
                        <input
                            {...validation.inputProps('contract-property-address')}
                            type="text"
                            name="address"
                            required
                            className="ui-field"
                            placeholder="Ej: Av. Corrientes 1234"
                            value={selectedProperty ? `${selectedProperty.direccion}` : formData.address}
                            onChange={handleChange}
                            disabled={!!selectedProperty || !!editingContract || !!renewingContract}
                        />
                        <FieldError id="contract-property-address" message={validation.errors['contract-property-address']} />
                    </div>
                    <div className="sm:col-span-2">
                        <label htmlFor="contract-property-floor" className="block text-xs font-medium text-gray-700 mb-1">
                            Piso
                        </label>
                        <input
                            id="contract-property-floor"
                            type="text"
                            name="floor"
                            className="ui-field"
                            placeholder="Ej: 3"
                            value={formData.floor}
                            onChange={handleChange}
                            disabled={!!selectedProperty || !!editingContract || !!renewingContract}
                        />
                    </div>
                    <div className="sm:col-span-2">
                        <label htmlFor="contract-property-unit" className="block text-xs font-medium text-gray-700 mb-1">
                            Depto
                        </label>
                        <input
                            id="contract-property-unit"
                            type="text"
                            name="unit"
                            className="ui-field"
                            placeholder="Ej: B"
                            value={formData.unit}
                            onChange={handleChange}
                            disabled={!!selectedProperty || !!editingContract || !!renewingContract}
                        />
                        </div>
                </div>
                    )}
        </div>

        {/* ─── Propietarios & Inquilinos ─── */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <ContractPartyFields
                validation={validation}
                kind="owner"
                parties={owners}
                editing={!!editingContract}
                canEditExistingPhone={canEditExistingPhone}
                searching={searchingExistingOwner}
                onSearchingChange={setSearchingExistingOwner}
                onAdd={addOwner}
                onUpdate={updateOwner}
                onRemove={removeOwner}
            />
            <ContractPartyFields
                validation={validation}
                kind="tenant"
                parties={tenants}
                editing={!!editingContract || !!renewingContract}
                canEditExistingPhone={canEditExistingPhone}
                searching={searchingExistingTenant}
                onSearchingChange={setSearchingExistingTenant}
                onAdd={addTenant}
                onUpdate={updateTenant}
                onRemove={removeTenant}
            />
        </div>
        {renewingContract && <p className="mt-2 rounded-lg bg-violet-50 p-3 text-xs text-violet-900">La renovación conserva al mismo inquilino. Si va a ocupar el inmueble otra persona, elegí «Nuevo contrato · otro inquilino» para mantener separados ambos historiales.</p>}
    </>;
}
