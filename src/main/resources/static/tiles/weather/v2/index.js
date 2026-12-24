// Weather v2: the current temperature plus a short forecast. All data is simulated.
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DESCRIPTIONS = ['Sunny', 'Partly cloudy', 'Breezy', 'Light rain'];
const FACE_DAYS = 3;
const PANEL_DAYS = 5;

let root;
let ctx;
let timer;
let forecast = [];

function pick(list) {
    return list[Math.floor(Math.random() * list.length)];
}

// Today first, then the days after it.
function simulate() {
    const today = new Date().getDay();
    return Array.from({ length: PANEL_DAYS + 1 }, (_, i) => ({
        day: i === 0 ? 'Now' : DAYS[(today + i) % DAYS.length],
        temp: 14 + Math.floor(Math.random() * 10),
        desc: pick(DESCRIPTIONS)
    }));
}

function update(animate) {
    forecast = simulate();
    const temp = root.querySelector('[data-role="temp"]');
    if (animate) {
        ctx.flip(temp, forecast[0].temp + '°');
    } else {
        temp.textContent = forecast[0].temp + '°';
    }
    root.querySelector('[data-role="forecast"]').replaceChildren(...forecast.slice(1, FACE_DAYS + 1).map((entry) => {
        const cell = document.createElement('div');
        cell.dataset.role = 'day';
        const name = document.createElement('div');
        name.textContent = entry.day;
        const value = document.createElement('div');
        value.style.fontWeight = '600';
        value.textContent = entry.temp + '°';
        cell.append(name, value);
        return cell;
    }));
}

function table() {
    const el = document.createElement('table');
    el.style.cssText = 'width:100%;border-collapse:collapse;font-size:14px';
    forecast.slice(1).forEach((entry) => {
        const row = document.createElement('tr');
        [entry.day, entry.temp + '°', entry.desc].forEach((text) => {
            const cell = document.createElement('td');
            cell.style.padding = '4px 8px 4px 0';
            cell.textContent = text;
            row.appendChild(cell);
        });
        el.appendChild(row);
    });
    return el;
}

export function mount(el, context) {
    root = el;
    ctx = context;
    root.innerHTML = `
        <div class="center">
            <div class="w3-center">
                <div class="big live" data-role="temp" style="font-size:36px">--°</div>
                <div data-role="forecast" style="display:flex;gap:12px;margin-top:6px;font-size:12px"></div>
            </div>
        </div>
        <span class="label">Weather</span>`;
    update(false);
    timer = setInterval(() => update(true), 15000);
}

export function unmount() {
    clearInterval(timer);
    timer = undefined;
    root = undefined;
    ctx = undefined;
}

export function detail() {
    return {
        body: 'Currently ' + forecast[0].temp + '° and ' + forecast[0].desc.toLowerCase()
            + '. ' + PANEL_DAYS + '-day forecast (simulated):',
        node: table()
    };
}
