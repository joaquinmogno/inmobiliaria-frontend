import { test, expect } from '@playwright/test';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { MODULE_PERMISSIONS } from '../src/utils/permissions';

const src = resolve(process.cwd(), 'src');
const read = (name: string) => readFileSync(resolve(src, name), 'utf8');

test('la alerta de adelantos conserva el filtro al consultar liquidaciones', () => {
    expect(read('services/liquidaciones.service.ts')).toMatch(/filters\.adelantos\s*\?\s*\{\s*adelantos:\s*'true'\s*\}/);
    expect(read('pages/Liquidaciones.tsx')).toMatch(/'adelantos'/);
});

test('los permisos asignables del catálogo tienen controles en la interfaz', () => {
    const components = readdirSync(src, { recursive: true }).filter(name => name.endsWith('.tsx')).map(read).join('\n');
    for (const key of MODULE_PERMISSIONS) {
        if (/^(propiedades|usuarios|configuracion)\./.test(key)) continue;
        expect(components, key).toContain(key);
    }
});
