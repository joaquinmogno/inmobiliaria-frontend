import { expect, type Page } from '@playwright/test';

export async function signIn(page: Page) {
  const { INTEGRATION_ADMIN_EMAIL: email, INTEGRATION_ADMIN_PASSWORD: password } = process.env;
  if (!email || !password) throw new Error('Definí INTEGRATION_ADMIN_EMAIL e INTEGRATION_ADMIN_PASSWORD para la base de prueba.');
  await page.goto('/login');
  await page.getByPlaceholder('ejemplo@correo.com').fill(email);
  await page.getByPlaceholder('••••••••').fill(password);
  const login = page.waitForResponse(r => r.url().endsWith('/api/auth/login'));
  await page.getByRole('button', { name: /Ingresar a mi cuenta/ }).click();
  const { csrfToken } = await (await login).json();
  await expect(page).toHaveURL(/\/home$/);
  const api = async (path: string, method = 'GET', data?: unknown) => {
    const result = await page.evaluate(async ({ path, method, data, csrfToken }) => {
      const response = await fetch(`/api${path}`, { method, credentials: 'include', headers: { 'content-type': 'application/json', 'x-csrf-token': csrfToken, 'Idempotency-Key': crypto.randomUUID() }, ...(data === undefined ? {} : { body: JSON.stringify(data) }) });
      return { status: response.status, data: await response.json() };
    }, { path, method, data, csrfToken });
    expect(result.status, JSON.stringify(result.data)).toBeLessThan(300); return result.data;
  };
  return api;
}

export async function setup(page: Page, confirm = true, moneda: 'ARS' | 'USD' = 'ARS') {
  const api = await signIn(page);
  const name = `Reintento ${Date.now()}`;
  const contract = await api('/contratos', 'POST', { propiedad: { direccion: name }, propietarios: [{ nombreCompleto: `Dueño ${name}` }], inquilinos: [{ nombreCompleto: `Inquilino ${name}` }], fechaInicio: '2026-01-01', fechaFin: '2028-12-31', montoAlquiler: 100000, moneda, porcentajeHonorarios: 0, requiereActualizacion: false });
  const liq = await api('/liquidaciones', 'POST', { contratoId: contract.id, periodo: '2026-11-01' });
  if (confirm) await api(`/liquidaciones/${liq.id}/confirmar`, 'PATCH', { expectedVersion: liq.version });
  return { api, contract, liq };
}
