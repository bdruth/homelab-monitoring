import { expect, test } from '@playwright/test';
import dotenv from 'dotenv';

dotenv.config();

test('Session archive application health check', async ({ page, request }) => {
  const appUrl = process.env.SESSION_ARCHIVE_APP_URL;
  const appName = process.env.SESSION_ARCHIVE_APP_NAME;
  if (!appUrl || !appName) {
    throw new Error(
      'Set SESSION_ARCHIVE_APP_URL and SESSION_ARCHIVE_APP_NAME for the archive monitor'
    );
  }

  const url = new URL(appUrl);
  const document = await page.goto(url.href, { waitUntil: 'domcontentloaded' });
  expect(document?.status(), 'The session archive page should load').toBe(200);
  expect(new URL(page.url()).origin, 'The sign-in page should stay on the archive origin').toBe(
    url.origin
  );
  await expect(page).toHaveTitle(`Authentication required · ${appName}`);
  const tokenInput = page.getByPlaceholder('Paste auth token', { exact: true });
  await expect(tokenInput).toBeVisible();
  await expect(tokenInput).toHaveAttribute('type', 'password');
  await expect(page.getByRole('button', { name: 'Authenticate', exact: true })).toBeVisible();

  const ping = await request.get(new URL('/api/ping', url).href, { maxRedirects: 0 });
  expect(ping.status(), 'The archive API should require authentication').toBe(401);
});
