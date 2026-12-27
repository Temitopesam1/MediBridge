import { expect } from '@playwright/test';

export async function signIn(page, who) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(`${who}@demo.medibridge.example`);
  await page.getByLabel('Password', { exact: true }).fill('medibridge-demo');
  await page.getByRole('main').getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/home/);
}

export const comfort = (target, settings) => target.addInitScript((s) => localStorage.setItem('medibridge-comfort', JSON.stringify(s)), settings);
