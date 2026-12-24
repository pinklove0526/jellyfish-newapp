import { test, expect } from '@playwright/test';
import { MANIFEST_REL, OVERRIDE_BASE_URL, moduleUrl } from './mode.js';
import { TILES, TOTAL, tile, openShell, watch, modal, openPanel, closePanel, settled, expectTasksStillWork, fulfillModule } from './helpers.js';

const V1 = moduleUrl('weather', 'v1');
const V2 = moduleUrl('weather', 'v2');

const weatherRequests = (page) => {
	const paths = [];
	page.on('request', (r) => { if (r.url().includes('/tiles/weather/')) paths.push(new URL(r.url()).pathname); });
	return paths;
};

test('without an override, weather runs v1 and v2 is not requested', async ({ page }) => {
	const requested = weatherRequests(page);
	await openShell(page);
	await expect(tile(page, 'weather').locator('.version')).toHaveText('v1.0.0');
	await expect(tile(page, 'weather').locator('[data-role="day"]')).toHaveCount(0);
	expect(requested).toEqual([V1]);
});

test.describe('app started with MFE_VERSIONOVERRIDES_WEATHER=v2', () => {
	// Skipping would hide a CI job that lost the second instance.
	test.skip(!OVERRIDE_BASE_URL && !process.env.CI, 'needs OVERRIDE_BASE_URL; see e2e/README.md');
	test.use({ baseURL: OVERRIDE_BASE_URL });
	test.beforeEach(() => expect(OVERRIDE_BASE_URL, 'OVERRIDE_BASE_URL').toBeTruthy());

	test('weather runs v2 and every other tile is unchanged', async ({ page, request }) => {
		const { tiles } = await (await request.get(MANIFEST_REL)).json();
		expect(tiles.filter((t) => t.activeVersion !== t.defaultVersion).map((t) => t.id)).toEqual(['weather']);

		const requested = weatherRequests(page);
		const seen = watch(page);
		await openShell(page);
		expect(requested).toEqual([V2]);
		const weather = tile(page, 'weather');
		await expect(weather.locator('.version')).toHaveText('v2.0.0');
		await expect(weather).not.toHaveClass(/fallback/);
		await expect(weather.locator('[data-role="day"]')).toHaveCount(3);
		for (const { id } of TILES.filter((t) => !['weather', 'broken'].includes(t.id))) {
			await expect(tile(page, id).locator('.version')).toHaveText('v1.0.0');
		}
		await expect(page.locator('#status-message')).toHaveText('Ready · 1 tile unavailable');
		expect(seen.errors).toHaveLength(1); // the Broken demo tile

		await openPanel(page, 'weather');
		await expect(modal(page).body).toContainText('5-day forecast (simulated)');
		await expect(modal(page).extra.locator('tr')).toHaveCount(5);
		await expect(modal(page).meta).toHaveText(`Module ${V2} · v2.0.0`);
		await closePanel(page);

		await openPanel(page, 'graph');
		await expect(modal(page).extra.locator('svg text', { hasText: /^v2\.0\.0 · live · \d+ ms$/ })).toHaveCount(1);
		await closePanel(page);
		await openPanel(page, 'deployed');
		await expect(modal(page).extra.locator('tr', { hasText: 'Weather' })).toHaveText(`Weatherv2.0.0live${V2}`);
	});

	test('v2 fits its tile, on desktop and on mobile', async ({ page }) => {
		for (const width of [1280, 390]) {
			await page.setViewportSize({ width, height: 900 });
			await openShell(page);
			const overflow = await tile(page, 'weather').evaluate((el) => {
				const box = el.getBoundingClientRect();
				const face = el.querySelector('.w3-center').getBoundingClientRect();
				const label = el.querySelector('.label').getBoundingClientRect();
				const badge = el.querySelector('.version').getBoundingClientRect();
				return { left: face.left < box.left, right: face.right > box.right, label: face.bottom > label.top, badge: face.top < badge.bottom };
			});
			expect(overflow, `${width} px`).toEqual({ left: false, right: false, label: false, badge: false });
		}
	});

	// Each failure is injected into v2 only; v1 is the app's own module.
	const failures = {
		'404': { handler: (route) => route.fulfill({ status: 404, body: 'not found' }), reason: 'Failed to fetch dynamically imported module' },
		'no mount()': { handler: fulfillModule('export const nothing = 1;'), reason: 'module has no mount()' },
		'mount() throws': { handler: fulfillModule(`export function mount() { throw new Error('injected'); }`), reason: 'injected' },
		timeout: { handler: () => {}, reason: 'timed out after 5000 ms' },
	};
	for (const [name, { handler, reason }] of Object.entries(failures)) {
		test(`v2 fails (${name}): weather falls back to v1 and is marked`, async ({ page }) => {
			const seen = watch(page);
			await page.route(`**${V2}`, handler);
			await page.goto('./');
			const weather = tile(page, 'weather');
			await expect(weather.locator('.version')).toHaveText('v1.0.0 · fallback', { timeout: 10_000 });
			await settled(page);
			await expect(weather).toHaveClass(/fallback/);
			await expect(weather).not.toHaveClass(/unavailable/);
			await expect(weather.locator('.version')).toHaveAttribute('title', new RegExp(`v2\\.0\\.0 failed: .*${reason.replace(/[()]/g, '\\$&')}`));
			await expect(weather.locator('[data-role="desc"]')).not.toBeEmpty();
			await expect(page.locator('#status-message')).toHaveText('Ready · 1 tile unavailable · 1 tile on fallback');
			expect(seen.errors.filter((e) => e.includes('Tile "weather" v2.0.0 failed, falling back to v1.0.0'))).toHaveLength(1);
			expect(seen.pageErrors).toEqual([]);

			await openPanel(page, 'weather');
			await expect(modal(page).body).toContainText('Currently');
			await expect(modal(page).meta).toHaveText(`Module ${V1} · v1.0.0 · fallback, v2.0.0 failed`);
			await closePanel(page);

			await expect(tile(page, 'graph').locator('[data-role="caption"]')).toHaveText('tiles live · 1 failed · 1 on fallback');
			await openPanel(page, 'graph');
			await expect(modal(page).body).toHaveText('12 live, 1 failed, 0 loading, 0 disabled, 1 on fallback.');
			await expect(modal(page).extra.locator('svg text', { hasText: /^v1\.0\.0 · fallback · \d+ ms$/ })).toHaveCount(1);
			await expect(modal(page).extra).toContainText('Weather is on fallback v1.0.0: v2.0.0 failed: ');
			await expect(modal(page).extra).toContainText(reason);
			await closePanel(page);

			await openPanel(page, 'deployed');
			await expect(modal(page).body).toHaveText('12 of 13 tiles are live, 1 on fallback.');
			await expect(modal(page).extra.locator('tr', { hasText: 'Weather' })).toHaveText(`Weatherv1.0.0live (fallback, v2.0.0 failed)${V1}`);
			await closePanel(page);
			await expectTasksStillWork(page);
		});
	}

	test('a failed v2 is cleaned up: unmounted, and nothing it left behind reaches v1', async ({ page }) => {
		const seen = watch(page);
		await page.route(`**${V2}`, fulfillModule(`
			let timer;
			export function mount(el) {
				el.style.outline = '5px solid red';
				el.addEventListener('click', () => { globalThis.__v2Clicked = true; });
				el.innerHTML = '<span class="leftover">v2</span>';
				setTimeout(() => { el.innerHTML = 'late write from v2'; }, 300);
				timer = setInterval(() => console.warn('leaked timer from weather v2'), 200);
				throw new Error('injected');
			}
			export function unmount() { clearInterval(timer); globalThis.__v2Unmounted = (globalThis.__v2Unmounted || 0) + 1; }
		`));
		await page.goto('./');
		await settled(page);
		await page.waitForTimeout(800);
		const weather = tile(page, 'weather');
		await expect(page.locator('.tile')).toHaveCount(TOTAL);
		await expect(weather.locator('.version')).toHaveText('v1.0.0 · fallback');
		await expect(weather.locator('.leftover')).toHaveCount(0);
		await expect(weather).not.toContainText('late write');
		expect(await weather.evaluate((el) => el.style.outline)).toBe('');
		await openPanel(page, 'weather');
		expect(await page.evaluate(() => [globalThis.__v2Unmounted, globalThis.__v2Clicked])).toEqual([1, undefined]);
		expect(seen.warnings.filter((w) => w.includes('leaked timer'))).toEqual([]);
	});

	test('a v2 whose mount() finishes after the timeout is unmounted again', async ({ page }) => {
		const seen = watch(page);
		await page.route(`**${V2}`, fulfillModule(`
			let timer;
			export async function mount() {
				await new Promise((resolve) => setTimeout(resolve, 5500));
				timer = setInterval(() => console.warn('leaked timer from weather v2'), 200);
				globalThis.__v2MountedLate = true;
			}
			export function unmount() { clearInterval(timer); }
		`));
		await page.goto('./');
		await expect(tile(page, 'weather').locator('.version')).toHaveText('v1.0.0 · fallback', { timeout: 10_000 });
		await page.waitForFunction(() => globalThis.__v2MountedLate);
		await page.waitForTimeout(600);
		expect(seen.warnings.filter((w) => w.includes('leaked timer'))).toEqual([]);
	});

	test('if v1 fails too, weather is unavailable and the others keep working', async ({ page }) => {
		await page.route(`**${V2}`, (route) => route.fulfill({ status: 404, body: 'not found' }));
		await page.route(`**${V1}`, fulfillModule(`export function mount() { throw new Error('v1 broke too'); }`));
		await page.goto('./');
		await settled(page);
		const weather = tile(page, 'weather');
		await expect(weather).toHaveClass(/unavailable/);
		await expect(weather).not.toHaveClass(/fallback/);
		await expect(weather).toContainText('v1 broke too');
		await expect(weather).toBeDisabled();
		await expect(page.locator('#status-message')).toHaveText('Ready · 2 tiles unavailable');
		await openPanel(page, 'graph');
		await expect(modal(page).extra).toContainText('Weather failed: v1 broke too');
		await expect(modal(page).extra).toContainText('Weather tried fallback v1.0.0: v2.0.0 failed');
		await closePanel(page);
		await expectTasksStillWork(page);
	});
});
