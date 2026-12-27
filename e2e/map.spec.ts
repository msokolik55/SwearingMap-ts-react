import { expect, test } from "@playwright/test";

const transparentPng = Buffer.from(
	"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M/wHwAEAQH/6F2lWQAAAABJRU5ErkJggg==",
	"base64"
);

test.beforeEach(async ({ page }) => {
	await page.route("https://*.tile.openstreetmap.org/**", (route) =>
		route.fulfill({ status: 200, contentType: "image/png", body: transparentPng })
	);
});

test("keeps a country's vocabulary open on repeated clicks", async ({ page }) => {
	const borderResponse = page.waitForResponse(
		(response) => response.url().endsWith("/data/borders.json") && response.ok()
	);

	await page.goto("/map/");
	await borderResponse;
	// Leaflet leaves closed popups in the DOM while they fade out.
	await page.addStyleTag({
		content: ".leaflet-popup { transition: none !important; }",
	});

	await expect(page).toHaveTitle("Swearing Map");
	await expect(page.locator(".leaflet-container")).toBeVisible();
	await expect(page.locator(".leaflet-control-attribution")).toContainText(
		"OpenStreetMap"
	);

	const country = page
		.locator(".leaflet-overlay-pane path.leaflet-interactive")
		.first();
	await expect(country).toBeVisible();
	await country.click({ force: true });

	const popup = page.locator(".leaflet-popup");
	const content = page.locator(".leaflet-popup-content");
	await expect(popup).toBeVisible();
	await expect(content).not.toBeEmpty();
	const words = await content.allTextContents();

	// Target the polygon even if its center is now covered by the popup.
	await country.dispatchEvent("click");
	await expect(popup).toHaveCSS("opacity", "1");
	await expect(content).toHaveText(words);

	await popup.locator(".leaflet-popup-close-button").click();
	await expect(popup).toHaveCount(0);
	await country.click({ force: true });
	await expect(content).toHaveText(words);
});

test("shows a recoverable error when country data is unavailable", async ({ page }) => {
	await page.route("**/data/borders.json", (route) =>
		route.fulfill({ status: 503, contentType: "application/json", body: "{}" })
	);

	await page.goto("/map/");

	await expect(page.getByRole("alert")).toContainText(
		"Country data request failed with status 503. Reload the page to try again."
	);
	await expect(page.locator(".leaflet-container")).toBeVisible();
});

test("shows only one copy of the world at minimum zoom", async ({ page }) => {
	await page.goto("/map/");
	const zoomOut = page.getByRole("button", { name: "Zoom out" });
	await expect(zoomOut).toBeVisible();

	await expect(async () => {
		if (await zoomOut.isEnabled()) await zoomOut.click({ modifiers: ["Shift"] });
		await expect(zoomOut).toBeDisabled({ timeout: 500 });
	}).toPass({ timeout: 5000 });

	// At zoom zero a single tile covers the world, even on a wide screen.
	await expect(page.locator('.leaflet-tile[src$="/0/0/0.png"]')).toHaveCount(1);
});
