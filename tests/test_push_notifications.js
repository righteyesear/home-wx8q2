const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const projectRoot = path.resolve(__dirname, '..');

function loadNotifications() {
    const source = fs.readFileSync(
        path.join(projectRoot, 'js', 'notifications.js'),
        'utf8'
    );
    const elements = new Map([
        ['notificationToggle', {
            classList: {
                values: new Set(),
                add(value) { this.values.add(value); },
                remove(...values) { values.forEach(value => this.values.delete(value)); }
            },
            style: {},
            title: ''
        }],
        ['notificationIcon', { textContent: '' }],
        ['notificationText', { textContent: '' }]
    ]);
    const subscription = {
        endpoint: 'https://push.example/subscription',
        keys: { p256dh: 'public-key', auth: 'auth-key' },
        async unsubscribe() { return true; }
    };
    const fetchCalls = [];
    let fetchResult = { ok: true, status: 200, body: { success: true } };

    const context = vm.createContext({
        console,
        Notification: { permission: 'granted', requestPermission: async () => 'granted' },
        navigator: {
            serviceWorker: {
                ready: Promise.resolve({
                    pushManager: {
                        async getSubscription() { return subscription; }
                    }
                })
            }
        },
        document: {
            readyState: 'loading',
            getElementById(id) { return elements.get(id) || null; },
            addEventListener() {}
        },
        localStorage: {
            values: new Map(),
            setItem(key, value) { this.values.set(key, value); }
        },
        window: {
            Notification: true,
            atob(value) { return Buffer.from(value, 'base64').toString('binary'); }
        },
        alert() {},
        TEMP_ALERT_THRESHOLD: 35,
        notificationsEnabled: false,
        Uint8Array,
        fetch: async (...args) => {
            fetchCalls.push(args);
            return {
                ok: fetchResult.ok,
                status: fetchResult.status,
                async json() { return fetchResult.body; }
            };
        }
    });
    vm.runInContext(
        `${source}
        globalThis.__notificationTest = {
            initNotificationState,
            toggleNotifications,
            syncPushSubscription
        };`,
        context
    );
    return {
        api: context.__notificationTest,
        elements,
        fetchCalls,
        setFetchResult(result) { fetchResult = result; }
    };
}

function loadWorker(mockFetch = null) {
    const source = fs
        .readFileSync(path.join(projectRoot, 'cloudflare-push-worker.js'), 'utf8')
        .replace('export default {', 'globalThis.__worker = {');
    const context = vm.createContext({
        console,
        Date,
        JSON,
        Set,
        Map,
        URL,
        Request,
        Response,
        Headers,
        TextEncoder,
        crypto,
        fetch: mockFetch || (async () => new Response(null, { status: 204 }))
    });
    vm.runInContext(source, context);
    return context.__worker;
}

function createKv() {
    const values = new Map();
    return {
        values,
        api: {
            async get(key) { return values.get(key) ?? null; },
            async put(key, value) { values.set(key, value); },
            async delete(key) { values.delete(key); },
            async list({ prefix = '' } = {}) {
                return {
                    keys: [...values.keys()]
                        .filter(key => key.startsWith(prefix))
                        .map(name => ({ name }))
                };
            }
        }
    };
}

(async () => {
    const notificationTest = loadNotifications();
    await notificationTest.api.initNotificationState();
    assert.equal(notificationTest.fetchCalls.length, 1);
    assert.equal(notificationTest.fetchCalls[0][1].method, 'POST');
    assert.equal(
        notificationTest.elements.get('notificationText').textContent,
        '通知ON'
    );

    notificationTest.setFetchResult({
        ok: false,
        status: 500,
        body: { error: 'KV unavailable' }
    });
    await notificationTest.api.initNotificationState();
    assert.equal(
        notificationTest.elements.get('notificationText').textContent,
        '通知再登録が必要'
    );

    notificationTest.setFetchResult({
        ok: true,
        status: 200,
        body: { success: true }
    });
    await notificationTest.api.toggleNotifications();
    assert.equal(
        notificationTest.elements.get('notificationText').textContent,
        '通知ON'
    );

    const worker = loadWorker();
    const kv = createKv();

    let response = await worker.fetch(
        new Request('https://worker.example/api/test', { method: 'POST' }),
        { KV: kv.api }
    );
    assert.equal(response.status, 503, 'admin endpoint requires configured token');

    response = await worker.fetch(
        new Request('https://worker.example/api/test', { method: 'POST' }),
        { KV: kv.api, ADMIN_TOKEN: 'secret' }
    );
    assert.equal(response.status, 401, 'admin endpoint rejects missing bearer token');

    response = await worker.fetch(
        new Request('https://worker.example/api/subscribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ endpoint: 'invalid' })
        }),
        { KV: kv.api }
    );
    assert.equal(response.status, 400, 'invalid subscription is rejected');

    response = await worker.fetch(
        new Request('https://worker.example/api/subscribe', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Origin': 'https://attacker.example'
            },
            body: JSON.stringify({
                endpoint: 'https://push.example/untrusted',
                keys: { p256dh: 'public-key', auth: 'auth-key' }
            })
        }),
        { KV: kv.api }
    );
    assert.equal(response.status, 403, 'untrusted browser origin is rejected');

    const subscription = {
        endpoint: 'https://push.example/valid',
        keys: { p256dh: 'public-key', auth: 'auth-key' }
    };
    response = await worker.fetch(
        new Request('https://worker.example/api/subscribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(subscription)
        }),
        { KV: kv.api }
    );
    assert.equal(response.status, 200);

    response = await worker.fetch(
        new Request('https://worker.example/api/subscribe', {
            method: 'DELETE',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ endpoint: null })
        }),
        { KV: kv.api }
    );
    assert.equal(response.status, 400, 'invalid unsubscribe endpoint is rejected');

    assert.deepEqual(
        { ...worker.getPushTransportOptions({}) },
        { ttl: 3600, urgency: 'normal', topic: null }
    );
    assert.deepEqual(
        { ...worker.getPushTransportOptions({
            pushOptions: { ttl: 900, urgency: 'high', topic: 'rain-forecast' }
        }) },
        { ttl: 900, urgency: 'high', topic: 'rain-forecast' }
    );
    assert.equal(
        worker.getPushTransportOptions({ pushOptions: { topic: 'bad topic' } }).topic,
        null
    );
    assert.equal(
        worker.getClientPushPayload({ title: 'Client', pushOptions: { ttl: 1 } }).pushOptions,
        undefined
    );

    worker.sendWebPush = async () => ({ success: true, gone: false });
    const delivery = await worker.sendToAll(
        { KV: kv.api },
        { title: 'Test delivery', body: 'body' }
    );
    assert.equal(delivery.sent, 1);
    assert.equal(delivery.failed, 0);
    assert(kv.values.has('push_last_delivery'));
    assert.equal(JSON.parse(kv.values.get('push_last_delivery')).transport.ttl, 3600);

    kv.values.set('cron_last_run', new Date().toISOString());
    response = await worker.getDetailedStatus(
        {
            KV: kv.api,
            YAHOO_PROXY: {},
            VAPID_PUBLIC_KEY: 'public',
            VAPID_PRIVATE_KEY: 'private',
            ADMIN_TOKEN: 'secret'
        },
        {}
    );
    const status = await response.json();
    assert.equal(status.subscribers, 1);
    assert.equal(status.configuration.adminToken, true);
    assert(status.cron.ageMinutes <= 1);
    assert.equal(status.lastDelivery.sent, 1);

    const newMoonAge = worker.calculateMoonAge({
        getFullYear: () => 2026,
        getMonth: () => 6,
        getDate: () => 14,
        getHours: () => 18,
        getMinutes: () => 44
    });
    assert(newMoonAge < 1, 'NAOJ 2026-07-14 new moon should be near age 0');

    const fullMoonAge = worker.calculateMoonAge({
        getFullYear: () => 2026,
        getMonth: () => 6,
        getDate: () => 29,
        getHours: () => 8,
        getMinutes: () => 0
    });
    assert(
        fullMoonAge >= 13.5 && fullMoonAge < 15.5,
        'NAOJ 2026-07-29 full moon day should be inside notification window'
    );

    worker.sendWebPush = async () => ({ success: false, gone: false });
    await assert.rejects(
        () => worker.sendToAll(
            { KV: kv.api },
            { title: 'Failed delivery', body: 'body' }
        ),
        /All push deliveries failed/
    );

    // Sensor 0.0°C / 0.0% anomaly guard test
    assert.equal(
        worker.parseValidSummaryTemp('"項目","値"\n"現在の気温","0.0"\n"現在の湿度","0.0"'),
        null,
        '0.0°C / 0.0% sensor glitch must be ignored'
    );
    assert.equal(
        worker.parseValidSummaryTemp('"項目","値"\n"現在の気温","0.0"\n"現在の湿度","55.0"'),
        0,
        'real 0.0°C with valid humidity must be accepted'
    );

    // GitHub Actions 定時ディスパッチャーテスト
    const dispatchCalls = [];
    const dispatchWorker = loadWorker(async (url, init) => {
        dispatchCalls.push({ url, init });
        return new Response(null, { status: 204 });
    });
    const dispatchKv = createKv();

    // 1. GITHUB_TOKEN 未設定時は静かにスキップ
    const noTokenResults = await dispatchWorker.runScheduledGitHubDispatches(
        { KV: dispatchKv.api },
        new Date('2026-12-04T07:03:00+09:00')
    );
    assert.equal(noTokenResults.length, 0);
    assert.equal(dispatchCalls.length, 0);

    // 2. 07:03 JST に ai_update.yml を1回発火
    const ghEnv = { KV: dispatchKv.api, GITHUB_TOKEN: 'ghp_test', ADMIN_TOKEN: 'secret' };
    const firstRun = await dispatchWorker.runScheduledGitHubDispatches(
        ghEnv,
        new Date('2026-12-04T07:03:00+09:00')
    );
    assert.equal(firstRun.length, 1);
    assert.equal(firstRun[0].jobId, 'ai_update');
    assert.equal(firstRun[0].ok, true);
    assert.equal(dispatchCalls.length, 1);
    assert.match(dispatchCalls[0].url, /repos\/righteyesear\/home-wx8q2\/actions\/workflows\/ai_update\.yml\/dispatches$/);
    assert.equal(JSON.parse(dispatchCalls[0].init.body).ref, 'main');

    // 3. 同一ウィンドウ（07:05 JST）ではKV重複ガードでスキップされ追加fetchしない
    const dupRun = await dispatchWorker.runScheduledGitHubDispatches(
        ghEnv,
        new Date('2026-12-04T07:05:00+09:00')
    );
    assert.equal(dupRun[0].skipped, 'already_dispatched');
    assert.equal(dispatchCalls.length, 1);

    // 4. 対象外時刻（03:03 JST）は発火しない
    const offHourRun = await dispatchWorker.runScheduledGitHubDispatches(
        ghEnv,
        new Date('2026-12-04T03:03:00+09:00')
    );
    assert.equal(offHourRun.length, 0);
    assert.equal(dispatchCalls.length, 1);

    // 5. 月曜 06:12 JST → weekly AI レポート
    const weeklyRun = await dispatchWorker.runScheduledGitHubDispatches(
        ghEnv,
        new Date('2026-12-07T06:12:00+09:00')
    );
    assert.equal(weeklyRun.length, 1);
    assert.equal(weeklyRun[0].jobId, 'report_weekly_ai');
    assert.deepEqual(JSON.parse(dispatchCalls[1].init.body).inputs, { report_type: 'weekly' });

    // 6. 毎月1日 09:12 JST → monthly AI レポート
    const monthlyRun = await dispatchWorker.runScheduledGitHubDispatches(
        ghEnv,
        new Date('2026-12-01T09:12:00+09:00')
    );
    assert.equal(monthlyRun.length, 1);
    assert.equal(monthlyRun[0].jobId, 'report_monthly_ai');
    assert.deepEqual(JSON.parse(dispatchCalls[2].init.body).inputs, { report_type: 'monthly' });

    // 7. 12:17 JST → weekly-draft レポート
    const draftRun = await dispatchWorker.runScheduledGitHubDispatches(
        ghEnv,
        new Date('2026-12-04T12:17:00+09:00')
    );
    assert.equal(draftRun.length, 1);
    assert.equal(draftRun[0].jobId, 'report_weekly_draft');
    assert.deepEqual(JSON.parse(dispatchCalls[3].init.body).inputs, { report_type: 'weekly-draft' });

    // 8. POST /api/test/dispatch の認証と手動発火
    let dispatchResp = await dispatchWorker.fetch(
        new Request('https://worker.example/api/test/dispatch', { method: 'POST' }),
        ghEnv
    );
    assert.equal(dispatchResp.status, 401, 'dispatch test requires bearer token');

    dispatchResp = await dispatchWorker.fetch(
        new Request('https://worker.example/api/test/dispatch?job=unknown', {
            method: 'POST',
            headers: { Authorization: 'Bearer secret' }
        }),
        ghEnv
    );
    assert.equal(dispatchResp.status, 400, 'unknown job returns 400');

    dispatchResp = await dispatchWorker.fetch(
        new Request('https://worker.example/api/test/dispatch?job=ai_update', {
            method: 'POST',
            headers: { Authorization: 'Bearer secret' }
        }),
        ghEnv
    );
    assert.equal(dispatchResp.status, 200);
    const manualBody = await dispatchResp.json();
    assert.equal(manualBody.manual, true);
    assert.equal(manualBody.ok, true);

    // 9. /api/status に githubScheduler が含まれる
    const statusResp = await dispatchWorker.getDetailedStatus(ghEnv, {});
    const statusBody = await statusResp.json();
    assert.equal(statusBody.configuration.githubToken, true);
    assert.equal(statusBody.githubScheduler.enabled, true);
    assert.equal(statusBody.githubScheduler.lastDispatch.jobId, 'ai_update');

    console.log('Push notification tests passed');
})().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
