import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import dotenv from 'dotenv';

dotenv.config();

test('Short links application health check', async ({ request }) => {
  const publicUrl = process.env.SHORT_LINKS_PUBLIC_URL;
  const managementUrl = process.env.SHORT_LINKS_MANAGEMENT_URL;
  const signInUrl = process.env.SHORT_LINKS_SIGN_IN_URL;
  if (!publicUrl || !managementUrl || !signInUrl) {
    throw new Error(
      'Configure the public, management, and sign-in URLs for the short-link monitor'
    );
  }

  const management = new URL(managementUrl);
  const missingSlug = new URL(`/monitoring-check-${randomUUID()}`, publicUrl);
  const options = { maxRedirects: 0, timeout: 8000 };
  const [missing, publicManagement, privateManagement] = await Promise.all([
    request.get(missingSlug.href, options),
    request.get(new URL('/api/create', publicUrl).href, options),
    request.get(management.href, options),
  ]);

  expect(missing.status(), 'The application should answer a missing short link').toBe(404);
  expect(
    (await missing.text()).includes('id="__NEXT_DATA__"'),
    'The missing link should reach the application'
  ).toBe(true);
  expect(publicManagement.status(), 'The public host should hide link creation').toBe(404);
  expect(privateManagement.status(), 'Link management should redirect anonymous visitors').toBe(
    302
  );

  const redirect = new URL(privateManagement.headers().location ?? '', management);
  expect(
    redirect.origin === new URL(signInUrl).origin,
    'Link management should use the configured sign-in'
  ).toBe(true);
  expect(
    redirect.searchParams.get('rd') === management.href,
    'Sign-in should return to link management'
  ).toBe(true);
});
