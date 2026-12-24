import { test, expect } from '@playwright/test';
import { SERVER_V2_BASE_URL, moduleUrl } from './mode.js';
import { tile, openShell, watch, modal, openPanel, closePanel, settled } from './helpers.js';

// The Server status tile's v2. Time is Playwright's fake clock, so the 30 s
// interval, the 10 s timeout and the 5 min idle stop are the real values.
const ENDPOINT = '**/api/server-status';
const POLL = 30_000;
const TIMEOUT = 10_000;

const GOOD = {
	uptimeMs: 3 * 3_600_000 + 12 * 60_000, heapUsedBytes: 50 * 1048576, heapMaxBytes: 256 * 1048576,
	liveThreadCount: 23, availableProcessors: 1, timestamp: '2026-01-02T03:04:05.678Z',
};
const answer = (body) => (route) => route.fulfill({ json: body });

// Answers the endpoint from the test. `api.respond` can be swapped at any time;
// null leaves requests unanswered.
async function fakeEndpoint(page, respond = answer(GOOD)) {
	const api = { respond, count: 0, active: 0, maxActive: 0 };
	const isEndpoint = (request) => request.url().endsWith('/api/server-status');
	const done = (request) => { if (isEndpoint(request)) api.active -= 1; };
	page.on('request', (request) => {
		if (isEndpoint(request)) {
			api.count += 1;
			api.active += 1;
			api.maxActive = Math.max(api.maxActive, api.active);
		}
	});
	page.on('requestfinished', done);
	page.on('requestfailed', done);
	await page.route(ENDPOINT, (route) => (api.respond ? api.respond(route) : undefined));
	return api;
}

const face = (page) => tile(page, 'server').locator('[data-role="face"]');
const role = (page, name) => tile(page, 'server').locator(`[data-role="${name}"]`);
const expectState = (page, state) => expect(face(page)).toHaveAttribute('data-state', state);

// Lets one interval pass and waits for the request it causes to be answered.
async function nextPoll(page, api) {
	const before = api.count;
	await page.clock.runFor(POLL);
	await expect.poll(() => api.count).toBe(before + 1);
	await expect.poll(() => api.active).toBe(0);
}

// Lets time pass and checks that no request is made.
async function expectNoPolls(page, api, ms) {
	const before = api.count;
	await page.clock.runFor(ms);
	await page.evaluate(() => fetch('/api/manifest').then((r) => r.text())); // a round trip: a request would have been seen
	expect(api.count).toBe(before);
}

const setVisibility = (page, value) => page.evaluate((v) => {
	Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => v });
	document.dispatchEvent(new Event('visibilitychange'));
}, value);

test('v1 is still the default and does not call the endpoint', async ({ page }) => {
	const api = await fakeEndpoint(page);
	await openShell(page);
	await expect(tile(page, 'server').locator('.version')).toHaveText('v1.0.0');
	await expect(face(page)).toHaveCount(0);
	expect(api.count).toBe(0);
});

test.describe('app started with MFE_VERSIONOVERRIDES_SERVER=v2', () => {
	// Skipping would hide a CI job that lost this instance.
	test.skip(!SERVER_V2_BASE_URL && !process.env.CI, 'needs SERVER_V2_BASE_URL; see e2e/README.md');
	test.use({ baseURL: SERVER_V2_BASE_URL });
	test.beforeEach(() => expect(SERVER_V2_BASE_URL, 'SERVER_V2_BASE_URL').toBeTruthy());

	// Opens the shell on a clock that only moves when the test moves it.
	async function open(page) {
		await page.clock.install();
		await openShell(page);
		await page.clock.pauseAt(new Date(Date.now() + 1_000));
	}

	test('shows real data from the real endpoint', async ({ page }) => {
		const seen = watch(page);
		await openShell(page);
		await expectState(page, 'data');
		await expect(tile(page, 'server').locator('.version')).toHaveText('v2.0.0');
		await expect(role(page, 'state')).toHaveText('Online');
		await expect(role(page, 'uptime')).toHaveText(/^Up \d/);
		await expect(role(page, 'usage')).toHaveText(/^Heap \d+ MB of \d+ MB · \d+ threads$/);
		await openPanel(page, 'server');
		await expect(modal(page).extra.locator('tr')).toHaveCount(5);
		await expect(modal(page).meta).toHaveText(`Module ${moduleUrl('server', 'v2')} · v2.0.0`);
		expect(seen.errors).toHaveLength(1); // the Broken demo tile
	});

	test('loading, then data; values are formatted', async ({ page }) => {
		let release;
		const held = new Promise((resolve) => { release = resolve; });
		await fakeEndpoint(page, async (route) => { await held; await route.fulfill({ json: GOOD }); });
		await openShell(page); // the tile is live although the endpoint has not answered
		await expectState(page, 'loading');
		await expect(role(page, 'state')).toHaveText('Loading…');
		release();
		await expectState(page, 'data');
		await expect(role(page, 'uptime')).toHaveText('Up 3h 12m');
		await expect(role(page, 'usage')).toHaveText('Heap 50 MB of 256 MB · 23 threads');
		await expect(role(page, 'note')).toBeEmpty();
	});

	const failures = {
		'HTTP 500': [(route) => route.fulfill({ status: 500, body: 'down' }), 'HTTP 500'],
		'network error': [(route) => route.abort('connectionrefused'), 'Failed to fetch'],
		'an HTML page': [(route) => route.fulfill({ contentType: 'text/html', body: '<title>Loading</title>' }), 'unexpected response'],
		'JSON without the fields': [answer({ status: 'ok' }), 'unexpected response'],
	};
	for (const [name, [handler, reason]] of Object.entries(failures)) {
		test(`error (${name}): a tile state, not a version fallback, and it recovers by itself`, async ({ page }) => {
			const api = await fakeEndpoint(page, handler);
			await open(page);
			await expectState(page, 'error');
			await expect(role(page, 'state')).toHaveText('No data');
			await expect(role(page, 'usage')).toHaveText(reason);
			await expect(tile(page, 'server').locator('.version')).toHaveText('v2.0.0');
			await expect(tile(page, 'server')).not.toHaveClass(/fallback|unavailable/);
			await expect(page.locator('#status-message')).toHaveText('Ready · 1 tile unavailable');

			api.respond = answer(GOOD);
			await nextPoll(page, api);
			await expectState(page, 'data');
			await expect(role(page, 'uptime')).toHaveText('Up 3h 12m');
		});
	}

	test('stale: keeps the last good values, says so, and recovers by itself', async ({ page }) => {
		const seen = watch(page);
		const api = await fakeEndpoint(page);
		await open(page);
		await expectState(page, 'data');

		api.respond = (route) => route.fulfill({ status: 503, body: 'down' });
		await nextPoll(page, api);
		await expectState(page, 'stale');
		await expect(role(page, 'state')).toHaveText('Stale');
		await expect(role(page, 'uptime')).toHaveText('Up 3h 12m');
		await expect(role(page, 'note')).toHaveText(/^As of .+\. Retrying\.$/);
		await openPanel(page, 'server');
		await expect(modal(page).body).toContainText('These are the last good values');
		await expect(modal(page).body).toContainText('HTTP 503');
		await closePanel(page);
		await nextPoll(page, api);
		await expectState(page, 'stale');
		expect(seen.warnings.filter((w) => w.includes('Server status is unavailable'))).toHaveLength(1);

		api.respond = answer({ ...GOOD, uptimeMs: 60_000 });
		await nextPoll(page, api);
		await expectState(page, 'data');
		await expect(role(page, 'uptime')).toHaveText('Up 1m');
		await expect(role(page, 'note')).toBeEmpty();
	});

	test('a request that hangs is aborted after 10 s, and requests never overlap', async ({ page }) => {
		const api = await fakeEndpoint(page);
		await open(page);
		await expectState(page, 'data');
		api.respond = null;
		await page.clock.runFor(POLL);
		await expect.poll(() => api.count).toBe(2);

		await openPanel(page, 'server');
		await modal(page).actions.filter({ hasText: 'Refresh now' }).click(); // ignored: one is in flight
		// The clock was paused shortly after the first poll, so leave 3 s of slack around the 10.
		await expectNoPolls(page, api, TIMEOUT - 3_000);
		await expectState(page, 'data');
		expect(api.active).toBe(1);

		await page.clock.runFor(3_000);
		await expect.poll(() => api.active).toBe(0);
		await expectState(page, 'stale');
		await openPanel(page, 'server');
		await expect(modal(page).body).toContainText('no answer within 10 s');
		await closePanel(page);

		api.respond = answer(GOOD);
		await page.clock.runFor(POLL - TIMEOUT);
		await expect.poll(() => api.count).toBe(3);
		await expectState(page, 'data');
		expect(api.maxActive).toBe(1);
	});

	test('hidden tab: no requests; polls again on return, but not more often than the interval', async ({ page }) => {
		const api = await fakeEndpoint(page);
		await open(page);
		await expectState(page, 'data');
		await nextPoll(page, api);
		await setVisibility(page, 'hidden');
		await setVisibility(page, 'visible');
		await expectNoPolls(page, api, POLL / 2);

		await setVisibility(page, 'hidden');
		await expectNoPolls(page, api, 10 * POLL);
		await expect(face(page)).toHaveAttribute('data-paused', 'false');

		const before = api.count;
		await setVisibility(page, 'visible');
		await page.clock.runFor(1);
		await expect.poll(() => api.count).toBe(before + 1);
		await expect.poll(() => api.active).toBe(0);
		await nextPoll(page, api);
	});

	test('a tile mounted in a hidden tab waits until the tab is shown', async ({ page }) => {
		const api = await fakeEndpoint(page);
		await page.addInitScript(() => Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }));
		await open(page);
		await expectState(page, 'loading');
		await expectNoPolls(page, api, 10 * POLL);
		expect(api.count).toBe(0);
		await setVisibility(page, 'visible');
		await page.clock.runFor(1);
		await expectState(page, 'data');
	});

	test('idle: polling stops after 5 min without interaction, until "Resume updates"', async ({ page }) => {
		const api = await fakeEndpoint(page);
		await open(page);
		await expectState(page, 'data');
		for (let i = 0; i < 6; i++) await nextPoll(page, api);
		await page.keyboard.press('Shift'); // an interaction after 3 min: 5 more from here, so 10 polls
		for (let i = 0; i < 10; i++) await nextPoll(page, api);
		await expect(face(page)).toHaveAttribute('data-paused', 'false');

		await expectNoPolls(page, api, POLL);
		await expect(face(page)).toHaveAttribute('data-paused', 'true');
		await expect(role(page, 'state')).toHaveText('Paused');
		await expect(role(page, 'note')).toHaveText(/^As of .+\. Open to resume\.$/);
		await expect(role(page, 'uptime')).toHaveText('Up 3h 12m');
		await expectNoPolls(page, api, 10 * POLL);
		await page.keyboard.press('Shift'); // stays stopped: resuming is explicit
		await setVisibility(page, 'hidden');
		await setVisibility(page, 'visible');
		await expectNoPolls(page, api, 2 * POLL);

		const before = api.count;
		await openPanel(page, 'server');
		await expect(modal(page).body).toContainText('paused after 5 minutes without activity');
		await modal(page).actions.filter({ hasText: 'Resume updates' }).click();
		await expect(page.locator('#status-message')).toHaveText('Server status updates resumed');
		await expect.poll(() => api.count).toBe(before + 1);
		await expect(face(page)).toHaveAttribute('data-paused', 'false');
		await expect(role(page, 'note')).toBeEmpty();
		await expect.poll(() => api.active).toBe(0);
		await nextPoll(page, api);
	});

	test('unmount: aborts the request in flight and makes no more', async ({ page }) => {
		const seen = watch(page);
		const api = await fakeEndpoint(page);
		await open(page);
		await expectState(page, 'data');
		api.respond = null;
		await page.clock.runFor(POLL);
		await expect.poll(() => api.active).toBe(1);

		// The shell only unmounts a tile that failed, so call the same module instance directly.
		await page.evaluate(async (url) => (await import(url)).unmount(), moduleUrl('server', 'v2'));
		await expect.poll(() => api.active).toBe(0);
		await expectState(page, 'data'); // the aborted request changed nothing
		await expectNoPolls(page, api, 10 * POLL);
		await setVisibility(page, 'hidden');
		await setVisibility(page, 'visible');
		await page.keyboard.press('Shift');
		await expectNoPolls(page, api, 10 * POLL);
		expect(seen.pageErrors).toEqual([]);
	});

	test('every state fits the tile, on desktop and on mobile', async ({ page }) => {
		const api = await fakeEndpoint(page);
		for (const width of [1280, 390]) {
			await page.setViewportSize({ width, height: 900 });
			for (const respond of [answer(GOOD), (route) => route.abort('connectionrefused')]) {
				api.respond = respond;
				await page.goto('./');
				await settled(page);
				await expect(face(page)).toHaveAttribute('data-state', /data|error/);
				const fits = await tile(page, 'server').evaluate((el) => {
					// The longest note, so the paused and stale states are covered too.
					el.querySelector('[data-role="note"]').textContent = 'As of 12:59:59 PM. Open to resume.';
					return el.querySelector('[data-role="note"]').getBoundingClientRect().bottom <= el.querySelector('.label').getBoundingClientRect().top;
				});
				expect(fits, `${width} px`).toBe(true);
			}
		}
	});
});
