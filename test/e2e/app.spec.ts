import { _electron as electron, expect, test } from '@playwright/test';
import fs from 'node:fs';

test('starts at app://newtab and search navigates to google', async () => {
  if (!fs.existsSync('dist-electron/electron/main.js')) {
    test.skip(true, 'Build artifacts are missing. Run npm run build:electron first.');
  }

  const app = await electron.launch({ args: ['dist-electron/electron/main.js'] });
  const page = await app.firstWindow();

  await expect
    .poll(async () => page.getByLabel('Address bar').inputValue(), {
      timeout: 20_000
    })
    .toBe('app://newtab');

  await page.getByLabel('Address bar').fill('playwright testing');
  await page.keyboard.press('Enter');

  await expect
    .poll(async () => page.getByLabel('Address bar').inputValue(), {
      timeout: 20_000
    })
    .toContain('https://www.google.com/search?q=playwright%20testing');

  await app.close();
});
