import { test, expect } from '@playwright/test';

const protectedRoutes = [
  '/adm/painel',
  '/adm/orcamento-3d',
  '/adm/vendas',
  '/adm/gastos',
  '/adm/infinitepay',
];

test('the public catalog responds without a JavaScript crash', async ({ page }) => {
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));

  await page.goto('/');
  await expect(page.locator('#root')).toBeVisible();
  await expect(page).toHaveTitle(/CAN Group/);
  expect(pageErrors).toEqual([]);
});

test('the administrative login screen is available', async ({ page }) => {
  await page.goto('/adm');

  await expect(page.getByRole('heading', { name: 'Área administrativa' })).toBeVisible();
  await expect(page.getByLabel('E-mail')).toBeVisible();
  await expect(page.getByLabel('Senha')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Entrar com segurança' })).toBeVisible();
});

for (const route of protectedRoutes) {
  test(`blocks unauthenticated access to ${route}`, async ({ page }) => {
    await page.goto(route);

    await expect(page).toHaveURL(/\/adm$/);
    await expect(page.getByRole('heading', { name: 'Área administrativa' })).toBeVisible();
  });
}

test('shows a friendly message when login credentials are invalid', async ({ page }) => {
  await page.goto('/adm');
  await page.getByLabel('E-mail').fill('e2e-invalid-user@example.invalid');
  await page.getByLabel('Senha').fill('invalid-test-password');
  await page.getByRole('button', { name: 'Entrar com segurança' }).click();

  await expect(page.getByText('Não foi possível entrar. Confira o e-mail e a senha.')).toBeVisible();
});
