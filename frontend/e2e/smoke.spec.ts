import { expect, test } from './fixtures/network-invariant';

const PATHS = ['/', '/passphrase', '/pin', '/check', '/en/', '/en/share', '/s/test-id'];

for (const path of PATHS) {
  test(`page ${path} renders and respects the network invariant`, async ({ page, network }) => {
    // Каркас: секрет, который не должен уйти в сеть. В Э4 сюда попадёт сгенерированный пароль.
    network.secrets.add('pg-e2e-canary-secret');
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  });
}

test('unknown route shows 404 page', async ({ page, network }) => {
  void network;
  await page.goto('/definitely-not-a-page');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/не найдена/);
});
