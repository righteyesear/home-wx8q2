const assert = require('assert');
const fs = require('fs');
const http = require('http');
const path = require('path');

let chromium;
try {
    ({ chromium } = require('playwright'));
} catch (err) {
    console.error('Playwright is not available on NODE_PATH:', err.message);
    process.exit(1);
}

const ROOT_DIR = path.resolve(__dirname, '..');
const SCREENSHOT_DIR = process.env.SCREENSHOT_DIR || '';

const MIME_TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.png': 'image/png',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon',
    '.webmanifest': 'application/manifest+json; charset=utf-8',
};

function startStaticServer() {
    return new Promise((resolve) => {
        const server = http.createServer((req, res) => {
            const urlPath = (req.url || '/').split('?')[0];
            const safeRel = path.normalize(urlPath === '/' ? '/index.html' : urlPath).replace(/^(\.\.[/\\])+/, '');
            const filePath = path.join(ROOT_DIR, safeRel);
            if (!filePath.startsWith(ROOT_DIR) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
                res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
                res.end('Not found');
                return;
            }
            const ext = path.extname(filePath).toLowerCase();
            res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
            fs.createReadStream(filePath).pipe(res);
        });
        server.listen(0, '127.0.0.1', () => {
            const { port } = server.address();
            resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
        });
    });
}

function buildMockCsvs() {
    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const fmtDateTime = (d) => `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:00`;
    const fmtDate = (d) => `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())}`;

    const summaryCsv = [
        '項目,値',
        '現在の気温,11.4',
        '現在の湿度,64',
        '今日の最高気温,14.8',
        '今日の最低気温,5.2',
        '年間最高気温,37.4',
        '年間最低気温,-2.1',
        '今週平均気温,10.6',
        '先週平均気温,12.1',
        '24時間最高,15.1',
        '24時間最低,4.9',
        'データ数,184320',
    ].join('\n');

    const recentRows = ['日時,気温,湿度'];
    for (let i = 48; i >= 0; i--) {
        const t = new Date(now.getTime() - i * 30 * 60 * 1000);
        const temp = (9.5 + Math.sin(i / 6) * 3.5).toFixed(1);
        const hum = Math.round(62 + Math.cos(i / 5) * 14);
        recentRows.push(`${fmtDateTime(t)},${temp},${hum}`);
    }

    const weeklyRows = ['日時,気温,湿度'];
    for (let i = 336; i >= 0; i -= 2) {
        const t = new Date(now.getTime() - i * 30 * 60 * 1000);
        const temp = (10.2 + Math.sin(i / 18) * 4.2).toFixed(1);
        const hum = Math.round(60 + Math.cos(i / 14) * 15);
        weeklyRows.push(`${fmtDateTime(t)},${temp},${hum}`);
    }

    const dailyRows = ['日付,最高,最低'];
    for (let i = 90; i >= 0; i--) {
        const t = new Date(now.getTime() - i * 86400000);
        const high = (15.0 + Math.sin(i / 12) * 5.0).toFixed(1);
        const low = (5.5 + Math.sin(i / 12) * 4.0).toFixed(1);
        dailyRows.push(`${fmtDate(t)},${high},${low}`);
    }

    return {
        summaryCsv,
        recentCsv: recentRows.join('\n'),
        weeklyCsv: weeklyRows.join('\n'),
        dailyCsv: dailyRows.join('\n'),
    };
}

function buildMockYahooJson() {
    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const formatYmdHm = (d) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}${pad(d.getHours())}${pad(d.getMinutes())}`;
    const formatHm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
    const list = [];
    for (let i = -1; i <= 11; i++) {
        const t = new Date(now.getTime() + i * 5 * 60 * 1000);
        list.push({
            type: i <= 0 ? 'observation' : 'forecast',
            time: formatHm(t),
            datetime: formatYmdHm(t),
            rainfall: i < 2 ? 0.6 : i < 6 ? 2.8 : i < 9 ? 5.4 : 1.2,
        });
    }
    return {
        updated: now.toISOString(),
        data: list,
    };
}

function buildMockOpenMeteoJson() {
    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const jst = new Date(now.getTime() + 9 * 3600000);
    const todayStr = `${jst.getUTCFullYear()}-${pad(jst.getUTCMonth() + 1)}-${pad(jst.getUTCDate())}`;
    const tomorrow = new Date(jst.getTime() + 86400000);
    const tomorrowStr = `${tomorrow.getUTCFullYear()}-${pad(tomorrow.getUTCMonth() + 1)}-${pad(tomorrow.getUTCDate())}`;

    const times = [];
    const temps = [];
    const hums = [];
    const press = [];
    const uv = [];
    const wind = [];
    const gust = [];
    const freeze = [];
    const codes = [];
    for (let h = 0; h < 48; h++) {
        const dayStr = h < 24 ? todayStr : tomorrowStr;
        times.push(`${dayStr}T${pad(h % 24)}:00`);
        temps.push(11.2);
        hums.push(64);
        press.push(1013.4);
        uv.push(h % 24 >= 10 && h % 24 <= 14 ? 4.2 : 0.4);
        wind.push(4.1);
        gust.push(7.6);
        freeze.push(1850);
        codes.push(61);
    }

    return {
        current: {
            temperature_2m: 11.2,
            relative_humidity_2m: 64,
            surface_pressure: 1013.4,
            wind_speed_10m: 4.1,
            wind_gusts_10m: 7.6,
            wind_direction_10m: 45,
            weather_code: 61,
            uv_index: 2.8,
        },
        hourly: {
            time: times,
            temperature_2m: temps,
            relative_humidity_2m: hums,
            surface_pressure: press,
            uv_index: uv,
            wind_speed_10m: wind,
            wind_gusts_10m: gust,
            freezing_level_height: freeze,
            weather_code: codes,
        },
        daily: {
            time: [todayStr, tomorrowStr],
            sunrise: [`${todayStr}T06:30`, `${tomorrowStr}T06:31`],
            sunset: [`${todayStr}T16:28`, `${tomorrowStr}T16:28`],
            uv_index_max: [4.2, 4.0],
        },
    };
}

function buildMockJmaAlerts({ withAlert = true } = {}) {
    if (!withAlert) return [];
    const nowIso = new Date().toISOString();
    return [
        {
            dataTypeCode: 'VPWW54',
            reportDatetime: nowIso,
            warning: {
                class20Items: [
                    {
                        areaCode: '1312200',
                        kinds: [
                            { code: '33', status: '発表' }, // 大雨特別警報 Lv5
                            { code: '04', status: '発表' }, // 洪水警報 Lv3
                            { code: '15', status: '継続' }, // 強風注意報 Lv2
                        ],
                    },
                ],
            },
        },
    ];
}

function buildMockJmaForecast() {
    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const jst = new Date(now.getTime() + 9 * 3600000);
    const todayStr = `${jst.getUTCFullYear()}-${pad(jst.getUTCMonth() + 1)}-${pad(jst.getUTCDate())}`;
    const tomorrow = new Date(jst.getTime() + 86400000);
    const tomorrowStr = `${tomorrow.getUTCFullYear()}-${pad(tomorrow.getUTCMonth() + 1)}-${pad(tomorrow.getUTCDate())}`;
    return [
        {
            reportDatetime: `${todayStr}T11:00:00+09:00`,
            timeSeries: [
                {
                    timeDefines: [`${todayStr}T11:00:00+09:00`, `${tomorrowStr}T00:00:00+09:00`],
                    areas: [
                        {
                            area: { code: '130010', name: '東京地方' },
                            weatherCodes: ['202', '101'],
                            weathers: ['くもり　夕方　から　雨', '晴れ　時々　くもり'],
                        },
                    ],
                },
                {
                    timeDefines: [
                        `${todayStr}T12:00:00+09:00`,
                        `${todayStr}T18:00:00+09:00`,
                        `${tomorrowStr}T00:00:00+09:00`,
                        `${tomorrowStr}T06:00:00+09:00`,
                    ],
                    areas: [
                        {
                            area: { code: '130010', name: '東京地方' },
                            pops: ['60', '70', '20', '10'],
                        },
                    ],
                },
            ],
        },
    ];
}

function buildMockMoonJson({ fullMoon = false } = {}) {
    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const jst = new Date(now.getTime() + 9 * 3600000);
    const dateStr = `${jst.getUTCFullYear()}-${pad(jst.getUTCMonth() + 1)}-${pad(jst.getUTCDate())}`;
    const updatedStr = `${dateStr} ${pad(jst.getUTCHours())}:${pad(jst.getUTCMinutes())}:00`;
    return {
        updated: updatedStr,
        date: dateStr,
        moonrise: '17:42',
        moonset: '06:18',
        moonset_is_tomorrow: true,
        moonrise_is_yesterday: false,
        moonrise_direction: '東北東',
        moonset_direction: '西北西',
        moon_age: fullMoon ? 14.8 : 9.4,
        illumination: fullMoon ? 99.6 : 71.2,
    };
}

function buildMockAiComment() {
    return {
        updated_at: new Date().toISOString(),
        analysis_status: 'ok',
        advice: '夕方にかけ降水が強まり体感も下がる見込みです。**防水性の上着**と傘を用意し、急な冷え込みに備えてください。',
        summary: '午後は本降りの雨と冷え込みに注意',
    };
}

async function attachApiMocks(page, options = {}) {
    const csvs = buildMockCsvs();
    const yahooJson = buildMockYahooJson();
    const meteoJson = buildMockOpenMeteoJson();
    const jmaAlerts = buildMockJmaAlerts({ withAlert: options.withAlert !== false });
    const jmaForecast = buildMockJmaForecast();
    const moonJson = buildMockMoonJson({ fullMoon: Boolean(options.fullMoon) });
    const aiComment = buildMockAiComment();

    await page.route('**/*', async (route) => {
        const url = route.request().url();

        if (url.includes('docs.google.com/spreadsheets')) {
            let body = csvs.summaryCsv;
            if (url.includes('sheet=Data') || url.includes('sheet=Recent')) body = csvs.recentCsv;
            else if (url.includes('sheet=Weekly')) body = csvs.weeklyCsv;
            else if (url.includes('sheet=Daily')) body = csvs.dailyCsv;
            await route.fulfill({ status: 200, contentType: 'text/csv; charset=utf-8', body });
            return;
        }
        if (url.includes('api.open-meteo.com')) {
            await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(meteoJson) });
            return;
        }
        if (url.includes('jma.go.jp/bosai/warning')) {
            await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(jmaAlerts) });
            return;
        }
        if (url.includes('jma.go.jp/bosai/forecast')) {
            await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(jmaForecast) });
            return;
        }
        if (url.includes('yahoo-rain-proxy') || url.includes('workers.dev')) {
            await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(yahooJson) });
            return;
        }
        if (url.includes('/moon_data.json')) {
            await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(moonJson) });
            return;
        }
        if (url.includes('/ai_comment.json')) {
            await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(aiComment) });
            return;
        }
        // 外部フォントはオフラインでも遅延しないよう高速応答
        if (url.includes('fonts.googleapis.com') || url.includes('fonts.gstatic.com')) {
            await route.fulfill({ status: 200, contentType: 'text/css', body: '' });
            return;
        }
        await route.continue();
    });
}

async function assertLayoutInvariants(page, label) {
    const metrics = await page.evaluate(() => {
        const doc = document.documentElement;
        const overflow = doc.scrollWidth - window.innerWidth;

        const overlaps = [];
        function rectsOverlap(a, b) {
            return a.width > 0 && b.width > 0 && a.height > 0 && b.height > 0
                && a.left < b.right - 2 && a.right > b.left + 2
                && a.top < b.bottom - 2 && a.bottom > b.top + 2;
        }

        const alertText = document.getElementById('alertText');
        const alertHint = document.querySelector('#alertBanner .alert-link-hint');
        const alertBanner = document.getElementById('alertBanner');
        if (alertBanner && alertBanner.classList.contains('visible') && alertText && alertHint) {
            const r1 = alertText.getBoundingClientRect();
            const r2 = alertHint.getBoundingClientRect();
            if (rectsOverlap(r1, r2)) overlaps.push('alertText vs alertHint');
        }

        const heroIcon = document.getElementById('heroWeatherIcon');
        const heroTemp = document.getElementById('heroTempContainer');
        if (heroIcon && heroTemp) {
            const r1 = heroIcon.getBoundingClientRect();
            const r2 = heroTemp.getBoundingClientRect();
            if (rectsOverlap(r1, r2)) overlaps.push('heroIcon vs heroTemp');
        }

        const windTitle = document.querySelector('.stat-card.wind .stat-title-pair');
        const windDirBadge = document.getElementById('windDirectionBadge');
        if (windTitle && windDirBadge && !windDirBadge.hidden) {
            const r1 = windTitle.getBoundingClientRect();
            const r2 = windDirBadge.getBoundingClientRect();
            if (rectsOverlap(r1, r2)) overlaps.push('windTitle vs windDirectionBadge');
        }

        const zeroCanvases = [];
        document.querySelectorAll('canvas').forEach((canvas) => {
            const rect = canvas.getBoundingClientRect();
            const style = window.getComputedStyle(canvas);
            const hiddenAncestor = canvas.closest('[hidden]');
            if (!hiddenAncestor && style.display !== 'none' && style.visibility !== 'hidden') {
                if (rect.width <= 0 || rect.height <= 0) {
                    zeroCanvases.push(canvas.id || 'unnamed-canvas');
                }
            }
        });

        return {
            overflow,
            scrollWidth: doc.scrollWidth,
            innerWidth: window.innerWidth,
            overlaps,
            zeroCanvases,
        };
    });

    assert.ok(
        metrics.overflow <= 1,
        `[${label}] Horizontal overflow detected: scrollWidth=${metrics.scrollWidth}, innerWidth=${metrics.innerWidth}`
    );
    assert.deepStrictEqual(metrics.overlaps, [], `[${label}] Overlapping UI elements: ${metrics.overlaps.join(', ')}`);
    assert.deepStrictEqual(metrics.zeroCanvases, [], `[${label}] Zero-sized visible canvases: ${metrics.zeroCanvases.join(', ')}`);
}

async function runScenario(browser, baseUrl, config) {
    const context = await browser.newContext({
        viewport: { width: config.width, height: config.height || 900 },
        deviceScaleFactor: 1,
    });
    const page = await context.newPage();

    const pageErrors = [];
    const failedLocalRequests = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('requestfailed', (req) => {
        if (req.url().startsWith(baseUrl)) {
            failedLocalRequests.push(`${req.url()} (${req.failure()?.errorText})`);
        }
    });

    await page.addInitScript((init) => {
        try {
            localStorage.setItem('theme', init.theme || 'dark');
            localStorage.setItem('viewMode', init.viewMode || 'normal');
            localStorage.setItem('fontSize', init.fontSize || 'standard');
            localStorage.setItem('chartView', init.chartView || 'recent');
        } catch (e) {}
    }, config);

    await attachApiMocks(page, config);
    await page.goto(`${baseUrl}${config.path || '/index.html'}`, { waitUntil: 'load', timeout: 30000 });
    await page.waitForTimeout(900);

    if (typeof config.afterLoad === 'function') {
        await config.afterLoad(page);
        await page.waitForTimeout(350);
    }

    await assertLayoutInvariants(page, config.name);
    assert.deepStrictEqual(pageErrors, [], `[${config.name}] Page errors: ${pageErrors.join(' | ')}`);
    assert.deepStrictEqual(failedLocalRequests, [], `[${config.name}] Failed local requests: ${failedLocalRequests.join(' | ')}`);

    if (SCREENSHOT_DIR && config.screenshot) {
        fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
        await page.screenshot({
            path: path.join(SCREENSHOT_DIR, config.screenshot),
            fullPage: Boolean(config.fullPage),
        });
    }

    await context.close();
}

async function main() {
    const { server, baseUrl } = await startStaticServer();
    const browser = await chromium.launch({ headless: true });

    try {
        const scenarios = [
            {
                name: 'desktop-dark-1280',
                width: 1280,
                height: 920,
                theme: 'dark',
                withAlert: true,
                fullMoon: false,
                screenshot: 'after-desktop-dark-1280.png',
                fullPage: true,
            },
            {
                name: 'mobile-light-320-stress',
                width: 320,
                height: 820,
                theme: 'light',
                withAlert: true,
                fullMoon: true,
                screenshot: 'after-stress-mobile-light-320.png',
                fullPage: true,
            },
            {
                name: 'tablet-light-820',
                width: 820,
                height: 1024,
                theme: 'light',
                withAlert: true,
                fullMoon: false,
                screenshot: 'after-tablet-820-light.png',
                fullPage: true,
            },
            {
                name: 'tablet-768-dark',
                width: 768,
                height: 900,
                theme: 'dark',
                withAlert: false,
            },
            {
                name: 'desktop-985-dark',
                width: 985,
                height: 900,
                theme: 'dark',
                withAlert: true,
            },
            {
                name: 'simple-mode-mobile-light-375',
                width: 375,
                height: 812,
                theme: 'light',
                viewMode: 'simple',
                withAlert: false,
                screenshot: 'after-simple-mode-mobile-light.png',
                fullPage: true,
                afterLoad: async (page) => {
                    const aiHidden = await page.evaluate(() => {
                        const ai = document.getElementById('aiAdvisorSection');
                        const lower = document.querySelector('.lower-deck');
                        const precip = document.getElementById('precipitationCard');
                        const history = document.getElementById('historySection');
                        return {
                            aiDisplay: ai ? getComputedStyle(ai).display : '',
                            lowerDisplay: lower ? getComputedStyle(lower).display : '',
                            precipDisplay: precip ? getComputedStyle(precip).display : '',
                            historyDisplay: history ? getComputedStyle(history).display : '',
                        };
                    });
                    assert.strictEqual(aiHidden.aiDisplay, 'none', 'simple mode must hide AI section');
                    assert.strictEqual(aiHidden.lowerDisplay, 'none', 'simple mode must hide lower deck');
                    assert.notStrictEqual(aiHidden.precipDisplay, 'none', 'simple mode must keep precipitation visible');
                    assert.notStrictEqual(aiHidden.historyDisplay, 'none', 'simple mode must keep charts visible');
                },
            },
            {
                name: 'moon-fullmoon-light-390',
                width: 390,
                height: 844,
                theme: 'light',
                withAlert: false,
                fullMoon: true,
                screenshot: 'after-moon-fullmoon-light.png',
                fullPage: false,
                afterLoad: async (page) => {
                    const moonCard = page.locator('#moonCard');
                    await moonCard.scrollIntoViewIfNeeded();
                    const visible = await moonCard.isVisible();
                    assert.strictEqual(visible, true, 'Moon card must be independently visible without tab switch');
                },
            },
            {
                name: 'settings-popover-fontlarge-390',
                width: 390,
                height: 844,
                theme: 'dark',
                fontSize: 'large',
                withAlert: false,
                screenshot: 'after-settings-popover-390.png',
                fullPage: false,
                afterLoad: async (page) => {
                    await page.click('#settingsToggle');
                    await page.waitForTimeout(150);
                    const isOpen = await page.evaluate(() => {
                        const panel = document.getElementById('settingsPanel');
                        return panel.matches(':popover-open') || panel.classList.contains('is-open');
                    });
                    assert.strictEqual(isOpen, true, 'Settings popover must open cleanly');
                },
            },
            {
                name: 'tabs-lazy-render-1280',
                width: 1280,
                height: 900,
                theme: 'dark',
                withAlert: false,
                afterLoad: async (page) => {
                    await page.click('#tab-week');
                    await page.waitForTimeout(300);
                    const weekRect = await page.evaluate(() => document.getElementById('chartWeek').getBoundingClientRect());
                    assert.ok(weekRect.width > 100 && weekRect.height > 100, 'Weekly chart must render lazily on tab click');

                    await page.click('#tab-long');
                    await page.waitForTimeout(300);
                    const monthlyRect = await page.evaluate(() => document.getElementById('chartMonthly').getBoundingClientRect());
                    const yearlyRect = await page.evaluate(() => document.getElementById('chartYearly').getBoundingClientRect());
                    assert.ok(monthlyRect.width > 100 && monthlyRect.height > 100, 'Monthly chart must render lazily on tab click');
                    assert.ok(yearlyRect.width > 100 && yearlyRect.height > 100, 'Yearly chart must render lazily on tab click');
                },
            },
            {
                name: 'report-desktop-1280',
                path: '/report.html',
                width: 1280,
                height: 900,
                theme: 'dark',
                screenshot: 'after-report-desktop-1280.png',
                fullPage: true,
                afterLoad: async (page) => {
                    const beforeTop = await page.evaluate(() => document.getElementById('reportContent').getBoundingClientRect().top);
                    await page.click('#historyBtn');
                    await page.waitForTimeout(150);
                    const afterTop = await page.evaluate(() => document.getElementById('reportContent').getBoundingClientRect().top);
                    assert.ok(Math.abs(afterTop - beforeTop) <= 2, `Dropdown must overlay without shifting report content (${beforeTop} -> ${afterTop})`);
                    await page.click('#historyBtn');
                },
            },
            {
                name: 'report-mobile-390-light',
                path: '/report.html',
                width: 390,
                height: 844,
                theme: 'light',
                screenshot: 'after-report-mobile-390.png',
                fullPage: true,
                afterLoad: async (page) => {
                    const heatmapBtn = page.locator('button.heatmap-cell').first();
                    if (await heatmapBtn.count() > 0) {
                        await heatmapBtn.click();
                        const detailText = await page.locator('#heatmapDetail').textContent();
                        assert.ok(detailText && detailText.includes('℃'), 'Clicking heatmap cell must populate #heatmapDetail');
                    }
                },
            },
        ];

        for (const scenario of scenarios) {
            await runScenario(browser, baseUrl, scenario);
            console.log(`  [PASS] ${scenario.name}`);
        }

        console.log(`ui layout matrix tests: ok (${scenarios.length} scenarios)`);
    } finally {
        await browser.close();
        server.close();
    }
}

main().catch((err) => {
    console.error(err);
    process.exit(1);
});
