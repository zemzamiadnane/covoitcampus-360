// Parcours principal du mandat, dans un vrai navigateur, avec trois personnes en parallèle :
// une conductrice publie, un passager cherche et réserve, la conductrice accepte,
// le passager voit les coordonnées et confirme, l'administratrice consulte le tableau de bord
// et exporte le CSV, puis la conductrice annule et le passager est notifié.
import { expect, test } from '@playwright/test';

const PASSWORD = 'Secret123';
const RUN = Date.now();
const MEETING_POINT = `Devant la bibliothèque (E2E ${RUN})`;

async function register(page, { firstName, lastName, email, driver = false }) {
  await page.goto('/inscription');
  await page.getByLabel('Prénom', { exact: true }).fill(firstName);
  await page.getByLabel('Nom', { exact: true }).fill(lastName);
  await page.getByLabel('Courriel', { exact: true }).fill(email);
  await page.getByLabel('Mot de passe', { exact: true }).fill(PASSWORD);
  if (driver) await page.getByLabel('Je veux aussi offrir des trajets comme conducteur').check();
  await page.getByRole('button', { name: 'Créer mon compte' }).click();
}

async function login(page, email, password) {
  await page.goto('/connexion');
  await page.getByLabel('Courriel', { exact: true }).fill(email);
  await page.getByLabel('Mot de passe', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Se connecter' }).click();
}

test('parcours complet : publier, chercher, réserver, accepter, mesurer, annuler', async ({ browser }) => {
  const driver = await (await browser.newContext()).newPage();
  const passenger = await (await browser.newContext()).newPage();
  const admin = await (await browser.newContext()).newPage();
  let tripPath;

  await test.step('la conductrice s\'inscrit et déclare son véhicule', async () => {
    await register(driver, { firstName: 'Inès', lastName: 'Test', email: `ines-${RUN}@covoit.test`, driver: true });
    await expect(driver).toHaveURL(/\/profil$/);
    await driver.getByLabel('Marque', { exact: true }).fill('Mazda');
    await driver.getByLabel('Modèle', { exact: true }).fill('3');
    await driver.getByLabel('Couleur', { exact: true }).fill('Rouge');
    await driver.getByLabel('Plaque', { exact: true }).fill('E2E 001');
    await driver.getByLabel('Places passagers', { exact: true }).fill('3');
    await driver.getByRole('button', { name: 'Déclarer mon véhicule' }).click();
    await expect(driver.getByText('Véhicule enregistré')).toBeVisible();
  });

  await test.step('elle publie un trajet ; une erreur de saisie est signalée sous le champ', async () => {
    await driver.getByRole('link', { name: 'Publier', exact: true }).click();
    await driver.getByLabel('Départ', { exact: true }).selectOption({ label: 'Village du Lac' });
    await driver.getByLabel('Destination', { exact: true }).selectOption({ label: 'Village du Lac' });
    await driver.getByLabel('Point de rencontre précis').fill(MEETING_POINT);
    await driver.getByRole('button', { name: 'Publier le trajet' }).click();
    await expect(driver.getByText("La destination doit être différente de l'origine.")).toBeVisible();

    await driver.getByLabel('Destination', { exact: true }).selectOption({ label: 'Campus' });
    await driver.getByRole('button', { name: 'Publier le trajet' }).click();
    await expect(driver).toHaveURL(/\/trajets\/\d+$/);
    await expect(driver.getByText('Trajet publié.')).toBeVisible();
    tripPath = new URL(driver.url()).pathname;
  });

  await test.step('un passager trouve le trajet par la recherche, sans voir les coordonnées', async () => {
    await register(passenger, { firstName: 'Paul', lastName: 'Essai', email: `paul-${RUN}@covoit.test` });
    await expect(passenger.getByRole('heading', { name: 'Trouver un trajet' })).toBeVisible();
    await passenger.getByLabel('Départ', { exact: true }).selectOption({ label: 'Village du Lac' });
    await passenger.getByLabel('Destination', { exact: true }).selectOption({ label: 'Campus' });
    await passenger.getByRole('button', { name: 'Rechercher' }).click();
    const result = passenger.locator(`a[href="${tripPath}"]`);
    await expect(result).toBeVisible();
    await result.click();
    await expect(passenger.getByText(/s'affichent une fois votre réservation acceptée/)).toBeVisible();
    await expect(passenger.getByText(MEETING_POINT)).toHaveCount(0);
  });

  await test.step('il demande une place', async () => {
    await passenger.getByRole('button', { name: 'Demander une place' }).click();
    await expect(passenger.getByText('Demande envoyée.', { exact: false })).toBeVisible();
  });

  await test.step('la conductrice voit la demande et l\'accepte', async () => {
    await driver.goto(tripPath);
    const request = driver.locator('.request', { hasText: 'Paul' });
    await expect(request).toBeVisible();
    await request.getByRole('button', { name: 'Accepter' }).click();
    // Le badge seulement : l'historique replié contient aussi le mot « Acceptée ».
    await expect(request.locator('.badge', { hasText: 'Acceptée' })).toBeVisible();
  });

  await test.step('le passager voit maintenant le point de rencontre, puis confirme sa présence', async () => {
    await passenger.goto(tripPath);
    await expect(passenger.getByText(MEETING_POINT)).toBeVisible();
    await passenger.goto('/mes-reservations');
    await passenger.getByRole('button', { name: 'Confirmer ma présence' }).click();
    await expect(passenger.getByText('Réservation confirmée.')).toBeVisible();
  });

  await test.step('le passager ne peut pas ouvrir le tableau de bord', async () => {
    await passenger.goto('/admin/tableau-de-bord');
    await expect(passenger.getByRole('heading', { name: 'Accès refusé' })).toBeVisible();
  });

  await test.step("l'administratrice consulte les indicateurs et exporte le CSV", async () => {
    await login(admin, 'julie.admin@covoit.test', 'Demo1234!');
    await admin.getByRole('link', { name: 'Tableau de bord' }).click();
    await expect(admin.getByText('Taux de remplissage')).toBeVisible();
    await expect(admin.getByText('CO2 évité')).toBeVisible();
    const [download] = await Promise.all([
      admin.waitForEvent('download'),
      admin.getByRole('button', { name: 'Exporter en CSV' }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/^trajets_\d{4}-\d{2}-\d{2}_\d{4}-\d{2}-\d{2}\.csv$/);
  });

  await test.step('la conductrice annule le trajet ; le passager reçoit une notification', async () => {
    await driver.goto(tripPath);
    driver.once('dialog', (dialog) => dialog.accept());
    await driver.getByRole('button', { name: 'Annuler ce trajet' }).click();
    await expect(driver.getByText('Ce trajet est annulé.', { exact: false })).toBeVisible();

    await passenger.goto('/mes-reservations');
    await passenger.getByRole('button', { name: /Notifications/ }).click();
    await expect(passenger.getByText('Un trajet que vous aviez réservé a été annulé par le conducteur')).toBeVisible();
  });
});
