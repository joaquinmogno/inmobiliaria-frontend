import type { ChangeEventHandler, Dispatch, SetStateAction } from 'react';
import type { useFieldValidation } from '../../components/FieldError';
import type { ContractFormData } from './contract-form.model';

export interface ContractFields {
    formData: ContractFormData;
    setFormData: Dispatch<SetStateAction<ContractFormData>>;
    handleChange: ChangeEventHandler<HTMLInputElement | HTMLTextAreaElement>;
    validation: ReturnType<typeof useFieldValidation>;
}
