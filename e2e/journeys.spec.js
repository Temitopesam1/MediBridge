import { expect, test } from '@playwright/test';
import { signIn } from './helpers.js';

test('a hospital approves a doctor, then a new patient joins and books them', async ({ page, browser }) => {
  await signIn(page, 'hospital');
  await page.getByRole('button', { name: 'Approve Dr Ngozi Eze' }).click();
  await expect(page.getByText('Dr Ngozi Eze is approved.')).toBeVisible();

  const patient = await (await browser.newContext()).newPage();
  await patient.goto('/join');
  await patient.getByRole('link', { name: 'I want care' }).click();
  await patient.getByRole('button', { name: 'Continue' }).click();
  await expect(patient.getByText('Enter your full name.')).toBeVisible();
  await expect(patient.getByLabel('Your full name')).toBeFocused();
  await patient.getByLabel('Your full name').fill('Femi Cole');
  await patient.getByLabel('Email').fill('femi@example.com');
  await patient.getByLabel('Choose a password').fill('three short words');
  await patient.getByLabel('Date of birth').fill('1990-05-05');
  await patient.getByRole('button', { name: 'Continue' }).click();
  await patient.getByLabel('Text only').check();
  await patient.getByRole('textbox', { name: 'Allergies' }).fill('Nuts');
  await patient.getByRole('textbox', { name: 'Allergies' }).press('Enter');
  await patient.getByRole('button', { name: 'Create account' }).click();
  await expect(patient.getByRole('heading', { level: 1 })).toContainText('Femi');

  await patient.goto('/doctors?specialty=Diabetes');
  await patient.getByRole('link', { name: 'Dr Ngozi Eze' }).click();
  await patient.getByRole('group', { name: /^Times on/ }).locator('label').first().click();
  await patient.getByRole('button', { name: /^Ask for/ }).click();
  await expect(patient.getByText('Your visit is requested')).toBeVisible();
});

test('a patient adds a medicine, takes it, and undoes it', async ({ page }) => {
  await signIn(page, 'patient');
  await page.goto('/medicines');
  await page.getByRole('button', { name: 'Add a medicine' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add a medicine' });
  await dialog.getByRole('textbox', { name: 'Medicine' }).fill('Folic acid');
  await dialog.getByLabel('Dose').fill('400 mcg');
  await dialog.getByLabel('Time 1').fill('07:15');
  await dialog.getByLabel('How many are left?').fill('5');
  await dialog.getByRole('button', { name: 'Add medicine' }).click();
  await expect(page.getByText('Folic acid: 5 doses left')).toBeVisible();
  await page.getByRole('button', { name: /Take Folic acid at/ }).click();
  await expect(page.getByText('Folic acid: 4 doses left')).toBeVisible();
  await page.getByRole('button', { name: /Undo Folic acid/ }).click();
  await expect(page.getByText('Folic acid: 5 doses left')).toBeVisible();
});

test('a doctor writes, publishes, edits and deletes an article', async ({ page }) => {
  await signIn(page, 'tunde');
  await page.goto('/articles/new');
  await page.getByLabel('Title').fill('Drinking enough water');
  await page.getByLabel('Topic').selectOption('Everyday health');
  await page.getByLabel('Short summary').fill('How much is enough.');
  await page.getByRole('textbox', { name: 'Article' }).fill('## Why it matters\n\nWater helps. <img src=x onerror=alert(1)>');
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.getByText('Draft', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Edit' }).click();
  await page.getByRole('button', { name: 'Publish' }).click();
  await expect(page.getByRole('heading', { name: 'Why it matters' })).toBeVisible();
  await expect(page.getByText('Draft', { exact: true })).toHaveCount(0);
  await expect(page.locator('.prose img')).toHaveCount(0);
  await page.getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('button', { name: 'Delete article' }).click();
  await expect(page).toHaveURL(/\/articles$/);
  await expect(page.getByRole('link', { name: 'Drinking enough water' })).toHaveCount(0);
});

test('video call: both people see each other, share captions and chat', async ({ browser }) => {
  const contexts = await Promise.all([browser.newContext(), browser.newContext()]);
  // Stands in for the browser's speech recognition, which needs a real voice and an online service.
  for (const c of contexts) await c.addInitScript(() => {
    window.SpeechRecognition = class { start() { setTimeout(() => this.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: 'Take one tablet each morning' }], { isFinal: true })] }), 200); } stop() {} };
  });
  const [patient, doctor] = await Promise.all(contexts.map((c) => c.newPage()));
  await signIn(patient, 'patient');
  await signIn(doctor, 'tunde');
  await patient.goto('/messages');
  await patient.getByRole('link', { name: /Dr Tunde Bakare \(online now\)/ }).click();
  await patient.getByRole('button', { name: 'Video call' }).click();
  await expect(doctor.getByText('Ada Johnson is calling you')).toBeVisible();
  await doctor.getByRole('button', { name: 'Answer' }).click();

  for (const [page, name] of [[patient, 'Dr Tunde Bakare'], [doctor, 'Ada Johnson']]) {
    const video = page.getByLabel(`Video of ${name}`);
    await expect(video).toBeVisible();
    await expect.poll(() => video.evaluate((v) => v.videoWidth > 0 && v.currentTime > 0), { timeout: 15_000 }).toBe(true);
  }

  await patient.getByRole('button', { name: 'Captions' }).click();
  await expect(doctor.getByText('Ada Johnson needs captions.')).toBeVisible();
  await doctor.getByRole('button', { name: 'Turn on captions' }).click();
  await expect(patient.getByRole('log', { name: /is saying/ })).toContainText('Take one tablet each morning');
  if (process.env.SHOTS) await patient.screenshot({ path: `${process.env.SHOTS}/call.png` });

  await patient.getByRole('button', { name: 'Chat', exact: true }).click();
  await patient.getByRole('dialog', { name: /Video call with/ }).getByLabel('Message to Dr Tunde Bakare').fill('Is that before food?');
  await patient.getByRole('dialog', { name: /Video call with/ }).getByLabel('Message to Dr Tunde Bakare').press('Enter');
  await expect(patient.getByRole('dialog', { name: /Video call with/ }).getByRole('log', { name: 'Messages' })).toContainText('Is that before food?');
  await doctor.getByRole('button', { name: 'Chat', exact: true }).click();
  await expect(doctor.getByRole('log', { name: 'Messages' })).toContainText('Is that before food?');

  if (process.env.SHOTS) await patient.screenshot({ path: `${process.env.SHOTS}/call-chat.png` });
  await doctor.getByRole('button', { name: 'End call' }).click();
  await expect(patient.getByRole('dialog', { name: /Video call with/ })).toHaveCount(0);
  await expect(patient.getByText(/Video call, 1 minute/).first()).toBeVisible();
  await Promise.all(contexts.map((c) => c.close()));
});

test('a page left open during an update still works', async ({ page }) => {
  await page.goto('/');
  // After an update, the files the open page would ask for no longer exist.
  let missing = 0;
  await page.route('**/assets/Articles-*.js', (route) => (missing++ ? route.continue() : route.fulfill({ status: 404 })));
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Articles' }).click();
  await expect(page.getByRole('heading', { name: 'Health articles' })).toBeVisible();
  expect(missing).toBeGreaterThan(1);
});

test('a page that cannot be fetched says so and offers another try', async ({ page }) => {
  await page.goto('/');
  await page.route('**/assets/Articles-*.js', (route) => route.abort());
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Articles' }).click();
  await expect(page.getByRole('heading', { name: "This page didn't load" })).toBeVisible();
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Doctors' }).click();
  await expect(page.getByRole('heading', { name: 'Find a doctor' })).toBeVisible();
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Articles' }).click();
  await expect(page.getByRole('heading', { name: "This page didn't load" })).toBeVisible();
  await page.unroute('**/assets/Articles-*.js');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('heading', { name: 'Health articles' })).toBeVisible();
});

test('a missing app file is reported as missing', async ({ request }) => {
  expect((await request.get('/assets/gone.js')).status()).toBe(404);
});
