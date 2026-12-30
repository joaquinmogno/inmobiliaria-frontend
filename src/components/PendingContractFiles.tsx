import { useRef, useState } from 'react';
import { toast } from 'react-hot-toast';
import { contractsService } from '../services/contracts.service';
import { ATTACHMENT_ACCEPT, ATTACHMENT_FORMATS_LABEL, validateAttachmentFile } from '../utils/documentFiles';
import LocalizedFilePicker from './LocalizedFilePicker';

type AttachmentType = 'ADENDA' | 'ADJUNTO';
type PendingFile = { key: string; name: string; size: number; file?: File };
type Batch = {
  contractId: number;
  type: AttachmentType;
  files: PendingFile[];
  uploading?: boolean;
  error?: string;
};

export function useContractFiles(userId?: number) {
  const storage = 'pc-contract-files:' + userId;
  const [batches, setBatches] = useState<Batch[]>(() => {
    try { return JSON.parse(sessionStorage.getItem(storage) || '[]'); }
    catch { return []; }
  });
  const latest = useRef(batches);

  // Store only metadata and request IDs. Files remain in memory until the
  // operator navigates away, then can be reselected without repeating the save.
  const persist = (next: Batch[]) => {
    latest.current = next;
    setBatches(next);
    try {
      if (next.length) sessionStorage.setItem(storage, JSON.stringify(next, (field, value) =>
        ['file', 'uploading', 'error'].includes(field) ? undefined : value));
      else sessionStorage.removeItem(storage);
    } catch {
      toast.error('No se pudo conservar la lista de archivos para una recarga. Mantené abierta esta pantalla.');
    }
  };

  const replace = (batch: Batch, next?: Batch) => {
    persist(latest.current.flatMap(item => item !== batch ? [item] : next ? [next] : []));
  };

  const upload = async (batch: Batch) => {
    if (batch.uploading || !latest.current.includes(batch)) return;
    let current = { ...batch, uploading: true, error: undefined };
    replace(batch, current);
    try {
      while (current.files.length) {
        const [first, ...remaining] = current.files;
        if (!first.file) throw new Error('Volvé a seleccionar los archivos pendientes.');
        await contractsService.addAttachment(current.contractId, first.file, undefined, current.type, first.key);
        const next = { ...current, files: remaining };
        replace(current, remaining.length ? next : undefined);
        current = next;
      }
      toast.success('Archivos del contrato guardados.');
    } catch (error) {
      replace(current, { ...current, uploading: false, error: error instanceof Error ? error.message : 'No se pudo confirmar la carga.' });
    }
  };

  const enqueue = (contractId: number, files: File[], type: AttachmentType) => {
    if (!files?.length) return;
    const batch = { contractId, type, files: files.map(file => ({
      file, name: file.name, size: file.size, key: crypto.randomUUID()
    })) };
    persist([...latest.current, batch]);
    void upload(batch);
  };

  const notices = batches.map(batch => {
    const missing = batch.files.filter(item => !item.file);
    const id = batch.files[0].key;
    return <section key={id} role="status" className="min-w-0 space-y-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
      <p className="font-bold">Contrato #{batch.contractId} guardado · {batch.files.length === 1 ? '1 archivo pendiente' : batch.files.length + ' archivos pendientes'}</p>
      <ul className="break-words">{batch.files.map(item => <li key={item.key}>{item.name}</li>)}</ul>
      {batch.error && <p>{batch.error}</p>}
      {missing.length > 0 && <LocalizedFilePicker id={'resume-' + id} label="Volvé a seleccionar los archivos pendientes"
        accept={ATTACHMENT_ACCEPT} formatsLabel={ATTACHMENT_FORMATS_LABEL} multiple selectedFiles={[]}
        validateFile={validateAttachmentFile} onValidationError={message => toast.error(message)}
        onFilesSelected={files => {
          const available = [...files];
          const restored = batch.files.map(item => {
            if (item.file) return item;
            const index = available.findIndex(file => file.name === item.name && file.size === item.size);
            return index < 0 ? item : { ...item, file: available.splice(index, 1)[0] };
          });
          replace(batch, { ...batch, files: restored, error: restored.some(item => !item.file) ? 'Faltan archivos de la lista original.' : undefined });
        }} />}
      <button type="button" disabled={batch.uploading || !!missing.length} onClick={() => void upload(batch)}
        className="ui-button ui-button-secondary w-full disabled:opacity-50 sm:w-auto">
        {batch.uploading ? 'Subiendo archivos…' : 'Reintentar archivos pendientes'}
      </button>
    </section>;
  });
  return { enqueue, notices };
}
