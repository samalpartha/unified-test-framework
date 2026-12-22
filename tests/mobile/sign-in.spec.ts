import { test, expect } from '@mobilewright/test';
import { env } from '../../src/config/env';

/**
 * Mobile sign-in. Uses Mobilewright's own `test`/`expect` (they wrap the screen fixture).
 * Replace the labels and text with your app's values.
 */
test('can sign in', async ({ screen }) => {
  await screen.getByLabel('Email').fill(process.env.MOBILE_USER ?? 'user@example.com');
  await screen.getByLabel('Password').fill(process.env.MOBILE_PASSWORD ?? 'password123');
  await screen.getByRole('button', { name: 'Sign In' }).tap();

  await expect(screen.getByText('Welcome back')).toBeVisible();
});

test('shows the configured environment', () => {
  expect(env.environment).toBeTruthy();
});
