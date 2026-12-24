// Server status v2: real numbers from GET /api/server-status.
//
// States (data-state on the tile's face):
//   loading  no answer yet
//   data     the last request succeeded
//   stale    the last request failed; the last good values are still shown
//   error    requests fail and there has never been a good one
// A failing endpoint is only ever one of these states. mount() does not wait for
// it, so it cannot make the shell fall back to another version of this tile.
//
// Polling: the next request is scheduled when the previous one has finished, so
// they never overlap. An open tab keeps a free Render instance awake, so polling
// pauses while the tab is hidden, and stops after IDLE_MS without interaction
// until the user resumes it from the panel.
const ENDPOINT = '/api/server-status';
const POLL_MS = 30 * 1000;
const TIMEOUT_MS = 10 * 1000;
const IDLE_MS = 5 * 60 * 1000;
const INTERACTIONS = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'];
const REQUIRED = ['uptimeMs', 'heapUsedBytes', 'liveThreadCount', 'availableProcessors'];
const STATE_TEXT = { loading: 'Loading…', data: 'Online', stale: 'Stale', error: 'No data' };

let root;
let ctx;
let listeners;        // AbortController that removes the document listeners
let request;          // AbortController of the request in flight, if any
let timer;
let lastStart;        // when the last request started
let lastInteraction;
let idle;             // stopped until the user resumes
let state;
let status;           // last good response
let reason;           // why the last request failed

// --- Showing ----------------------------------------------------------------

function duration(ms) {
    const minutes = Math.floor(ms / 60000);
    const hours = Math.floor(minutes / 60);
    const days = Math.floor(hours / 24);
    if (days > 0) {
        return days + 'd ' + (hours % 24) + 'h';
    }
    if (hours > 0) {
        return hours + 'h ' + (minutes % 60) + 'm';
    }
    return minutes > 0 ? minutes + 'm' : Math.floor(ms / 1000) + 's';
}

function megabytes(bytes) {
    return Math.round(bytes / 1048576) + ' MB';
}

function heap() {
    return megabytes(status.heapUsedBytes) + ' of ' + (status.heapMaxBytes ? megabytes(status.heapMaxBytes) : 'unknown');
}

function asOf() {
    return new Date(status.timestamp).toLocaleTimeString();
}

function note() {
    if (idle) {
        return (status ? 'As of ' + asOf() + '. ' : '') + 'Open to resume.';
    }
    if (state === 'stale') {
        return 'As of ' + asOf() + '. Retrying.';
    }
    return state === 'error' ? 'Retrying.' : '';
}

function render() {
    const set = (role, text) => { root.querySelector('[data-role="' + role + '"]').textContent = text; };
    const face = root.querySelector('[data-role="face"]');
    face.dataset.state = state;
    face.dataset.paused = String(idle);
    face.querySelector('[data-role="values"]').style.opacity = state === 'stale' || idle ? '0.6' : '1';
    root.querySelector('[data-role="dot"]').classList.toggle('warn', !idle && (state === 'stale' || state === 'error'));
    set('state', idle ? 'Paused' : STATE_TEXT[state]);
    set('uptime', status ? 'Up ' + duration(status.uptimeMs) : '–');
    set('usage', status ? 'Heap ' + heap() + ' · ' + status.liveThreadCount + ' threads' : reason || '');
    set('note', note());
}

// --- Polling ----------------------------------------------------------------

function check(body) {
    if (!body || !REQUIRED.every((key) => Number.isFinite(body[key])) || Number.isNaN(Date.parse(body.timestamp))) {
        throw new Error('unexpected response');
    }
    return body;
}

async function poll() {
    if (request) {
        return;
    }
    clearTimeout(timer);
    const mine = new AbortController();
    request = mine;
    lastStart = performance.now();
    let timedOut = false;
    const deadline = setTimeout(() => {
        timedOut = true;
        mine.abort();
    }, TIMEOUT_MS);

    let next;
    let failure;
    try {
        const response = await fetch(ENDPOINT, {
            cache: 'no-store', headers: { Accept: 'application/json' }, signal: mine.signal
        });
        if (!response.ok) {
            throw new Error('HTTP ' + response.status);
        }
        // Not JSON: for example a host's "waking up" page.
        next = check(await response.json().catch((error) => {
            throw error instanceof SyntaxError ? new Error('unexpected response') : error;
        }));
    } catch (error) {
        failure = timedOut ? 'no answer within ' + TIMEOUT_MS / 1000 + ' s' : error.message;
    } finally {
        clearTimeout(deadline);
    }
    if (request !== mine) {
        return; // unmounted meanwhile
    }
    request = undefined;

    if (failure === undefined) {
        status = next;
        reason = undefined;
        state = 'data';
    } else {
        if (reason === undefined) { // the first of a series; do not repeat it every poll
            console.warn('Server status is unavailable: ' + failure);
        }
        reason = failure;
        state = status ? 'stale' : 'error';
    }
    render();
    schedule();
}

function schedule() {
    clearTimeout(timer);
    if (request || idle || document.visibilityState === 'hidden') {
        return;
    }
    timer = setTimeout(() => {
        if (performance.now() - lastInteraction >= IDLE_MS) {
            idle = true;
            render();
        } else {
            poll();
        }
    }, Math.max(0, lastStart + POLL_MS - performance.now()));
}

function interacted() {
    lastInteraction = performance.now();
}

function onVisibilityChange() {
    if (document.visibilityState !== 'hidden') {
        interacted(); // coming back to the tab is an interaction
    }
    schedule();
}

function refresh() {
    interacted();
    idle = false;
    render();
    poll();
}

// --- Module contract --------------------------------------------------------

export function mount(el, context) {
    root = el;
    ctx = context;
    state = 'loading';
    status = undefined;
    reason = undefined;
    idle = false;
    root.innerHTML = `
        <div data-role="face" style="position:absolute;left:12px;top:12px;right:12px">
            <div class="sub"><span class="status-dot" data-role="dot"></span><span data-role="state"></span></div>
            <div data-role="values">
                <div class="big" data-role="uptime" style="font-size:36px;margin-top:4px"></div>
                <div data-role="usage" style="font-size:13px;margin-top:4px;overflow-wrap:anywhere"></div>
            </div>
            <div data-role="note" style="font-size:12px;margin-top:2px"></div>
        </div>
        <span class="label">Server</span>`;
    listeners = new AbortController();
    const options = { signal: listeners.signal, passive: true, capture: true };
    INTERACTIONS.forEach((type) => document.addEventListener(type, interacted, options));
    document.addEventListener('visibilitychange', onVisibilityChange, { signal: listeners.signal });
    interacted();
    lastStart = -Infinity;
    render();
    if (document.visibilityState !== 'hidden') {
        poll();
    }
}

export function unmount() {
    clearTimeout(timer);
    if (listeners) {
        listeners.abort();
    }
    const pending = request;
    request = undefined;
    if (pending) {
        pending.abort();
    }
    timer = undefined;
    listeners = undefined;
    root = undefined;
    ctx = undefined;
}

function table() {
    const el = document.createElement('table');
    el.style.cssText = 'width:100%;border-collapse:collapse;font-size:14px';
    [
        ['Uptime', duration(status.uptimeMs)],
        ['Heap', heap()],
        ['Live threads', status.liveThreadCount],
        ['Processors', status.availableProcessors],
        ['Server time', new Date(status.timestamp).toLocaleString()]
    ].forEach((row) => {
        const tr = document.createElement('tr');
        row.forEach((text) => {
            const td = document.createElement('td');
            td.style.padding = '4px 8px 4px 0';
            td.textContent = text;
            tr.appendChild(td);
        });
        el.appendChild(tr);
    });
    return el;
}

function summary() {
    if (state === 'loading') {
        return 'Waiting for the first answer.';
    }
    if (state === 'data') {
        return 'Online, as of ' + asOf() + '.';
    }
    return (state === 'stale' ? 'These are the last good values, from ' + asOf() + '.' : 'No data yet.')
        + ' The last request failed: ' + reason + '.';
}

export function detail() {
    return {
        body: summary() + (idle
            ? ' Updates are paused after ' + IDLE_MS / 60000 + ' minutes without activity.'
            : ' Updates every ' + POLL_MS / 1000 + ' seconds while you use this page.'),
        node: status ? table() : undefined,
        actions: [{
            label: idle ? 'Resume updates' : 'Refresh now',
            onClick() {
                const resumed = idle;
                refresh();
                ctx.setStatus(resumed ? 'Server status updates resumed' : 'Refreshing server status');
            }
        }]
    };
}
