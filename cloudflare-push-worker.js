// push-notifications Worker - Web Push暗号化対応版 + GitHub Actions 定時ディスパッチャー
const LOCATION_LAT = 35.7727;
const LOCATION_LON = 139.8680;
const SPREADSHEET_ID = '1nbmJIIUzw8n2PcHp98NaiKnaAVciBx_Egpokjjx7uW8';

// GitHub Actions 定時起動スケジュールの一元定義（JST基準）
// 既存の Push チェック（:00, :05, :10, :15...）と分をずらし、CPU 10ms 制限内で安全に分散実行する。
const GITHUB_DISPATCH_CONFIG = {
    defaultRepo: 'righteyesear/home-wx8q2',
    defaultRef: 'main',
    apiVersion: '2022-11-28',
    timeoutMs: 10000,
    jobs: [
        {
            id: 'ai_update',
            workflow: 'ai_update.yml',
            // 4:03 と 7:03〜22:03 JST（計17回/日・Gemini上限20回に3回マージン）
            hours: [4, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22],
            minuteStart: 3,
            minuteWindow: 5,
            slotTtlSeconds: 7200,
            inputs: {}
        },
        {
            id: 'report_weekly_draft',
            workflow: 'report_update.yml',
            // 3時間ごと :17 JST（Gemini不使用の暫定集計）
            hours: [0, 3, 6, 9, 12, 15, 18, 21],
            minuteStart: 17,
            minuteWindow: 5,
            slotTtlSeconds: 7200,
            inputs: { report_type: 'weekly-draft' }
        },
        {
            id: 'report_weekly_ai',
            workflow: 'report_update.yml',
            // 毎週月曜 6:12 JST（:00 混雑を回避）
            weekdays: [1],
            hours: [6],
            minuteStart: 12,
            minuteWindow: 5,
            slotTtlSeconds: 86400,
            inputs: { report_type: 'weekly' }
        },
        {
            id: 'report_monthly_ai',
            workflow: 'report_update.yml',
            // 毎月1日 9:12 JST（:00 混雑を回避）
            daysOfMonth: [1],
            hours: [9],
            minuteStart: 12,
            minuteWindow: 5,
            slotTtlSeconds: 86400,
            inputs: { report_type: 'monthly' }
        }
    ]
};

export default {
    async fetch(request, env) {
        const url = new URL(request.url);
        const path = url.pathname;

        const requestOrigin = request.headers.get('Origin');
        const originAllowed = this.isAllowedOrigin(requestOrigin, env);
        const corsHeaders = {
            ...(originAllowed ? {
                'Access-Control-Allow-Origin': requestOrigin || '*'
            } : {}),
            'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
            'Access-Control-Allow-Headers': 'Content-Type, Authorization',
            'Vary': 'Origin',
        };

        if (request.method === 'OPTIONS') {
            return new Response(null, {
                status: originAllowed ? 204 : 403,
                headers: corsHeaders
            });
        }

        const adminPaths = new Set([
            '/api/test', '/api/test/warning', '/api/test/special',
            '/api/test/rain', '/api/test/heavyrain', '/api/test/fullmoon',
            '/api/test/temperature', '/api/test/heatwave',
            '/api/test/tempchange', '/api/test/real-rain',
            '/api/test/dispatch', '/api/check'
        ]);
        if (adminPaths.has(path)) {
            if (!env.ADMIN_TOKEN) {
                return new Response(JSON.stringify({
                    error: 'ADMIN_TOKEN is not configured'
                }), {
                    status: 503,
                    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
                });
            }
            const authorization = request.headers.get('Authorization') || '';
            if (authorization !== `Bearer ${env.ADMIN_TOKEN}`) {
                return new Response(JSON.stringify({ error: 'Unauthorized' }), {
                    status: 401,
                    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
                });
            }
        }

        switch (path) {
            case '/api/subscribe':
                if (!originAllowed) {
                    return new Response(JSON.stringify({ error: 'Origin not allowed' }), {
                        status: 403,
                        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
                    });
                }
                if (request.method === 'POST') return this.subscribe(request, env, corsHeaders);
                if (request.method === 'DELETE') return this.unsubscribe(request, env, corsHeaders);
                break;
            case '/api/test':
                if (request.method === 'POST') return this.sendTestNotification(env, corsHeaders, 'default');
                break;
            case '/api/test/warning':
                if (request.method === 'POST') return this.sendTestNotification(env, corsHeaders, 'warning');
                break;
            case '/api/test/special':
                if (request.method === 'POST') return this.sendTestNotification(env, corsHeaders, 'special');
                break;
            case '/api/test/rain':
                if (request.method === 'POST') return this.sendTestNotification(env, corsHeaders, 'rain');
                break;
            case '/api/test/heavyrain':
                if (request.method === 'POST') return this.sendTestNotification(env, corsHeaders, 'heavyrain');
                break;
            case '/api/test/fullmoon':
                if (request.method === 'POST') return this.sendTestNotification(env, corsHeaders, 'fullmoon');
                break;
            case '/api/test/temperature':
                if (request.method === 'POST') return this.sendTestNotification(env, corsHeaders, 'temperature');
                break;
            case '/api/test/heatwave':
                if (request.method === 'POST') return this.sendTestNotification(env, corsHeaders, 'heatwave');
                break;
            case '/api/test/tempchange':
                if (request.method === 'POST') return this.sendTestNotification(env, corsHeaders, 'tempchange');
                break;
            case '/api/test/real-rain':
                if (request.method === 'POST') return this.sendRealtimeRainNotification(env, corsHeaders);
                break;
            case '/api/test/dispatch':
                if (request.method === 'POST') return this.sendTestDispatch(request, env, corsHeaders);
                break;
            case '/api/check':
                // 手動で天気チェックをトリガー
                if (request.method === 'POST') return this.checkWeather(env, corsHeaders);
                break;
            case '/api/status':
                return this.getDetailedStatus(env, corsHeaders);
        }

        return new Response(JSON.stringify({
            service: 'push-notifications',
            status: 'ok',
            endpoints: [
                '/api/subscribe', '/api/status', '/api/check',
                '/api/test', '/api/test/warning', '/api/test/special',
                '/api/test/rain', '/api/test/heavyrain',
                '/api/test/fullmoon', '/api/test/temperature',
                '/api/test/heatwave', '/api/test/tempchange', '/api/test/real-rain',
                '/api/test/dispatch'
            ]
        }), {
            headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
    },

    isAllowedOrigin(origin, env) {
        // OriginヘッダーがないWorker間通信・手動診断は許可する。
        if (!origin) return true;

        const configured = String(
            env.ALLOWED_ORIGINS || 'https://righteyesear.github.io'
        )
            .split(',')
            .map(value => value.trim())
            .filter(Boolean);
        if (configured.includes(origin)) return true;

        // ローカル開発だけは任意ポートを許可する。
        try {
            const parsed = new URL(origin);
            return (
                (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
                && parsed.protocol === 'http:'
            );
        } catch {
            return false;
        }
    },

    async subscribe(request, env, corsHeaders) {
        try {
            const subscription = await request.json();
            if (
                !subscription
                || typeof subscription.endpoint !== 'string'
                || !subscription.endpoint.startsWith('https://')
                || typeof subscription.keys?.p256dh !== 'string'
                || typeof subscription.keys?.auth !== 'string'
            ) {
                return new Response(JSON.stringify({
                    error: 'Invalid push subscription'
                }), {
                    status: 400,
                    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
                });
            }
            const key = this.hashEndpoint(subscription.endpoint);
            const existingRaw = await env.KV.get(key);
            let shouldWrite = true;
            if (existingRaw) {
                try {
                    const existing = JSON.parse(existingRaw)?.subscription;
                    if (
                        existing?.endpoint === subscription.endpoint &&
                        existing?.keys?.p256dh === subscription.keys.p256dh &&
                        existing?.keys?.auth === subscription.keys.auth
                    ) {
                        shouldWrite = false;
                    }
                } catch {
                    shouldWrite = true;
                }
            }
            if (shouldWrite) {
                await env.KV.put(key, JSON.stringify({ subscription, createdAt: new Date().toISOString() }));
            }
            return new Response(JSON.stringify({ success: true, id: key, unchanged: !shouldWrite }), {
                headers: { ...corsHeaders, 'Content-Type': 'application/json' }
            });
        } catch (error) {
            return new Response(JSON.stringify({ error: error.message }), {
                status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
            });
        }
    },

    async unsubscribe(request, env, corsHeaders) {
        try {
            const { endpoint } = await request.json();
            if (typeof endpoint !== 'string' || !endpoint.startsWith('https://')) {
                return new Response(JSON.stringify({ error: 'Invalid push endpoint' }), {
                    status: 400,
                    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
                });
            }
            const key = this.hashEndpoint(endpoint);
            await env.KV.delete(key);
            return new Response(JSON.stringify({ success: true }), {
                headers: { ...corsHeaders, 'Content-Type': 'application/json' }
            });
        } catch (error) {
            return new Response(JSON.stringify({ error: error.message }), {
                status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
            });
        }
    },

    async sendTestNotification(env, corsHeaders, type = 'default') {
        try {
            const now = new Date();
            const timeStr = now.toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Tokyo' });

            const notifications = {
                default: {
                    title: '🌡️ テスト通知',
                    body: '通知システムが正常に動作しています！'
                },
                warning: {
                    title: '【テスト】🟪 危険警報',
                    body: `レベル4 土砂災害危険警報 レベル3 大雨警報（${timeStr}発表）\n危険な場所から全員避難！\n※これはテスト通知です`
                },
                special: {
                    title: '【テスト】🔴 特別警報',
                    body: `レベル5 氾濫特別警報 レベル5 大雨特別警報（${timeStr}発表）\n命を守る最善の行動を！\n※これはテスト通知です`
                },
                rain: {
                    title: '【テスト】🌧️ 雨雲接近',
                    body: '30分後に雨が降りそうです ☔\n※これはテスト通知です'
                },
                heavyrain: {
                    title: '【テスト】⛈️ 豪雨予報',
                    body: `45分後（${this.getTimeAfterMinutes(45)}）に25mm/hの雨\n※これはテスト通知です`
                },
                fullmoon: {
                    title: '【テスト】🌕 今夜は満月',
                    body: 'ストロベリームーンが見られます\n※これはテスト通知です'
                },
                temperature: {
                    title: '【テスト】⚠️ 気温警報',
                    body: '現在の気温: -2.5°C ❄️\n路面凍結・水道凍結に注意\n※これはテスト通知です'
                },
                heatwave: {
                    title: '【テスト】⚠️ 気温警報',
                    body: '現在の気温: 36.5°C 🔥\n熱中症に厳重警戒\n※これはテスト通知です'
                },
                tempchange: {
                    title: '【テスト】🌡️ 気温の変化',
                    body: '現在-1.5°C\n昨日の最低(2.0°C)より3.5°C低い❄️\n※これはテスト通知です'
                }
            };

            const payload = notifications[type] || notifications.default;
            const results = await this.sendToAll(env, payload);

            return new Response(JSON.stringify({
                success: true,
                type,
                sent: results.sent,
                failed: results.failed
            }), {
                headers: { ...corsHeaders, 'Content-Type': 'application/json' }
            });
        } catch (error) {
            return new Response(JSON.stringify({ error: error.message, stack: error.stack }), {
                status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
            });
        }
    },

    // 実況の雨をチェックして即座に通知を送信する（手動テスト用）
    async sendRealtimeRainNotification(env, corsHeaders) {
        try {
            // Service Binding経由でYahooプロキシにアクセス（Worker間こ乱回避）
            const response = env.YAHOO_PROXY
                ? await env.YAHOO_PROXY.fetch('https://yahoo-weather-proxy.miurayukimail.workers.dev')
                : await fetch('https://yahoo-weather-proxy.miurayukimail.workers.dev');

            // エラー時は詳細を返す（デバッグ用）
            if (!response.ok) {
                const errText = await response.text().catch(() => '(no body)');
                return new Response(JSON.stringify({
                    error: 'Proxy error',
                    status: response.status,
                    detail: errText.slice(0, 200)
                }), {
                    status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
                });
            }

            const data = await response.json();
            if (!data.data || data.data.length === 0) {
                return new Response(JSON.stringify({ error: 'No rain data', raw: JSON.stringify(data).slice(0, 300) }), {
                    status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
                });
            }

            // 現在時刻に最も近い実況データを探す（JST基準）
            const jstNow = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Tokyo' }));
            const nowMinutes = jstNow.getHours() * 60 + jstNow.getMinutes();

            let bestPoint = data.data[0];
            let bestDiff = Infinity;

            for (const point of data.data) {
                // 予報データは除外し、実況データのみ対象
                if (point.type === 'forecast') continue;
                if (!point.time) continue;

                const [hh, mm] = point.time.split(':').map(Number);
                const pointMinutes = hh * 60 + mm;

                // 日をまたぐ場合を考慮（例: 23:50 → 0:00）
                let diff = Math.abs(pointMinutes - nowMinutes);
                if (diff > 720) diff = 1440 - diff; // 24時間 = 1440分

                if (diff < bestDiff) {
                    bestDiff = diff;
                    bestPoint = point;
                }
            }

            // 実況データが見つからなかった場合は最初のデータを使用
            if (!bestPoint) bestPoint = data.data[0];

            const currentRain = bestPoint.rainfall ?? bestPoint.rainfall_mm ?? 0;
            const measureTime = bestPoint.time ?? '';

            let title = '🌧️ 【実況】現在の降水量';
            let body = currentRain > 0
                ? `現在、${currentRain}mm/hの雨が降っています${measureTime ? `（${measureTime}時点）` : ''}`
                : `現在は雨は降っていません${measureTime ? `（${measureTime}時点）` : ''}`;

            const results = await this.sendToAll(env, {
                title,
                body,
                tag: 'rain-status',
                data: { url: './#precipitationCard' },
                pushOptions: { ttl: 900, urgency: 'high', topic: 'rain-status' }
            });

            return new Response(JSON.stringify({ success: true, currentRain, results }), {
                headers: { ...corsHeaders, 'Content-Type': 'application/json' }
            });
        } catch (error) {
            return new Response(JSON.stringify({ error: error.message, stack: error.stack?.slice(0, 300) }), {
                status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
            });
        }
    },

    getTimeAfterMinutes(mins) {
        const d = new Date(Date.now() + mins * 60000);
        return d.toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Tokyo' });
    },

    // 天気チェック（手動 or Cron Trigger）
    async checkWeather(env, corsHeaders = null) {
        const results = { warnings: [], rain: null, temperature: null, tempChange: null, notifications: [] };

        try {
            // 1. JMA警報チェック
            const warnings = await this.checkJMAWarnings(env);
            results.warnings = warnings;

            // 2. 雨雲チェック
            const rain = await this.checkYahooRain(env);
            results.rain = rain;

            // 3. 満月チェック
            const fullmoon = await this.checkFullMoon(env);
            if (fullmoon) results.notifications.push('fullmoon');

            // 4. 極端な気温チェック
            const temp = await this.checkExtremeTemperature(env);
            results.temperature = temp;

            // 5. 昨日との気温差チェック（朝7時）
            const tempChange = await this.checkTemperatureChange(env);
            results.tempChange = tempChange;

        } catch (error) {
            results.error = error.message;
        }

        if (corsHeaders) {
            return new Response(JSON.stringify(results), {
                headers: { ...corsHeaders, 'Content-Type': 'application/json' }
            });
        }
        return results;
    },

    // 2026-05-29以降のJMA警報JSONを地域別に正規化する。
    normalizeJMAWarnings(data, areaCode = '1312200') {
        if (!Array.isArray(data)) {
            throw new Error('Unexpected JMA warning response schema');
        }

        const definitions = {
            VPWW55: {
                '33': { name: 'レベル5 大雨特別警報', level: 5 },
                '43': { name: 'レベル4 大雨危険警報', level: 4 },
                '03': { name: 'レベル3 大雨警報', level: 3 },
                '10': { name: 'レベル2 大雨注意報', level: 2 }
            },
            VPWW56: {
                '39': { name: 'レベル5 土砂災害特別警報', level: 5 },
                '49': { name: 'レベル4 土砂災害危険警報', level: 4 },
                '09': { name: 'レベル3 土砂災害警報', level: 3 },
                '29': { name: 'レベル2 土砂災害注意報', level: 2 }
            },
            VPWW57: {
                '38': { name: 'レベル5 高潮特別警報', level: 5 },
                '48': { name: 'レベル4 高潮危険警報', level: 4 },
                '08': { name: 'レベル3 高潮警報', level: 3 },
                '19': { name: 'レベル2 高潮注意報', level: 2 }
            },
            VPWW58: {
                '32': { name: '暴風雪特別警報', level: 5 },
                '35': { name: '暴風特別警報', level: 5 },
                '02': { name: '暴風雪警報', level: 3 },
                '05': { name: '暴風警報', level: 3 },
                '13': { name: '風雪注意報', level: 2 },
                '15': { name: '強風注意報', level: 2 }
            },
            VPWW59: {
                '37': { name: '波浪特別警報', level: 5 },
                '07': { name: '波浪警報', level: 3 },
                '16': { name: '波浪注意報', level: 2 }
            },
            VPWW60: {
                '36': { name: '大雪特別警報', level: 5 },
                '06': { name: '大雪警報', level: 3 },
                '12': { name: '大雪注意報', level: 2 }
            },
            VPWW61: {
                '14': { name: '雷注意報', level: 2 },
                '17': { name: '融雪注意報', level: 2 },
                '20': { name: '濃霧注意報', level: 2 },
                '21': { name: '乾燥注意報', level: 2 },
                '22': { name: 'なだれ注意報', level: 2 },
                '23': { name: '低温注意報', level: 2 },
                '24': { name: '霜注意報', level: 2 },
                '25': { name: '着氷注意報', level: 2 },
                '26': { name: '着雪注意報', level: 2 },
                '27': { name: 'その他の注意報', level: 2 }
            }
        };
        const activeStatuses = new Set([
            '発表',
            '継続',
            '特別警報から危険警報',
            '特別警報から警報',
            '特別警報から注意報',
            '危険警報から警報',
            '危険警報から注意報',
            '警報から注意報'
        ]);

        const latestById = new Map();
        const transitions = [];
        let latestControlDatetime = '';

        for (const report of data) {
            const dataTypeCode = report.dataTypeCode || '';
            const codeDefinitions = definitions[dataTypeCode] || {};
            if (report.controlDatetime > latestControlDatetime) {
                latestControlDatetime = report.controlDatetime;
            }

            for (const area of (report.warning?.class20Items || [])) {
                if (area.areaCode !== areaCode) continue;

                for (const kind of (area.kinds || [])) {
                    const status = kind.status || '';
                    const code = kind.code?.toString().padStart(2, '0') || '';

                    if (!code) continue;
                    const id = `${dataTypeCode}:${code}`;
                    const timestamp = Date.parse(
                        report.reportDatetime || report.controlDatetime || ''
                    ) || 0;
                    const previous = latestById.get(id);
                    if (previous && previous.timestamp > timestamp) continue;

                    if (!activeStatuses.has(status)) {
                        if (status && status !== '発表警報・注意報はなし') {
                            transitions.push({
                                dataTypeCode,
                                code: code || null,
                                status,
                                reportDatetime: report.reportDatetime || null
                            });
                        }
                        latestById.set(id, { active: false, timestamp });
                        continue;
                    }

                    const definition = codeDefinitions[code] || {
                        name: `気象警報等（${dataTypeCode}/${code}）`,
                        level: 0
                    };
                    latestById.set(id, {
                        active: true,
                        timestamp,
                        alert: {
                            id,
                            dataTypeCode,
                            code,
                            name: definition.name,
                            level: definition.level,
                            status,
                            reportDatetime: report.reportDatetime || null,
                            controlDatetime: report.controlDatetime || null
                        }
                    });
                }
            }
        }

        const active = [...latestById.values()]
            .filter(item => item.active && item.alert)
            .map(item => item.alert);
        active.sort((a, b) => b.level - a.level || a.id.localeCompare(b.id));
        return { areaCode, latestControlDatetime, active, transitions };
    },

    // JMA警報チェック。注意報も状態管理に含めるが、通常の注意報はプッシュしない。
    async checkJMAWarnings(env) {
        const stateKey = 'jma_warning_state_1312200';

        try {
            const response = await fetch(
                'https://www.jma.go.jp/bosai/warning/data/r8/130000.json',
                { cache: 'no-store' }
            );
            if (!response.ok) {
                throw new Error(`HTTP ${response.status}`);
            }

            const normalized = this.normalizeJMAWarnings(await response.json(), '1312200');
            let previousState = { lastControlDatetime: '', active: [] };
            const storedState = await env.KV.get(stateKey);
            if (storedState) {
                try {
                    previousState = JSON.parse(storedState);
                } catch (e) {
                    console.warn('[JMA] Invalid previous state, rebuilding:', e.message);
                }
            }

            // 古いレスポンスで新しい状態を上書きしない。
            if (
                previousState.lastControlDatetime &&
                normalized.latestControlDatetime &&
                normalized.latestControlDatetime < previousState.lastControlDatetime
            ) {
                return {
                    warnings: [],
                    dangerWarnings: [],
                    specialWarnings: [],
                    advisories: [],
                    active: previousState.active || [],
                    skipped: 'out_of_order'
                };
            }

            const previousActive = Array.isArray(previousState.active) ? previousState.active : [];
            const previousIds = new Set(previousActive.map(alert => alert.id));
            const currentIds = new Set(normalized.active.map(alert => alert.id));
            const newUrgent = normalized.active.filter(
                alert => alert.level >= 3 && !previousIds.has(alert.id)
            );
            const resolvedUrgent = previousActive.filter(
                alert => alert.level >= 3 && !currentIds.has(alert.id)
            );

            const notifyGroup = async (alerts, title, guidance) => {
                if (alerts.length === 0) return;
                const reportTime = alerts
                    .map(alert => alert.reportDatetime)
                    .filter(Boolean)
                    .sort()
                    .at(-1);
                const timeStr = reportTime ? new Date(reportTime).toLocaleTimeString('ja-JP', {
                    hour: '2-digit',
                    minute: '2-digit',
                    timeZone: 'Asia/Tokyo'
                }) : '';
                await this.sendToAll(env, {
                    title,
                    body: `${alerts.map(alert => alert.name).join(' ')}${timeStr ? `（${timeStr}発表）` : ''}\n${guidance}`,
                    tag: 'jma-warning',
                    requireInteraction: true,
                    renotify: true,
                    data: { url: './#alertBanner' },
                    pushOptions: { ttl: 1800, urgency: 'high', topic: 'jma-warning' }
                });
            };

            await notifyGroup(
                newUrgent.filter(alert => alert.level >= 5),
                '🔴 特別警報',
                '命を守る最善の行動をとってください！'
            );
            await notifyGroup(
                newUrgent.filter(alert => alert.level === 4),
                '🟪 危険警報',
                '危険な場所から全員避難してください！'
            );
            await notifyGroup(
                newUrgent.filter(alert => alert.level === 3),
                '🚨 気象警報',
                '自治体の避難情報と危険度分布を確認してください'
            );

            // 警報が注意報へ下がった場合、または解除された場合は1回だけ通知する。
            if (resolvedUrgent.length > 0 && newUrgent.length === 0) {
                const replacements = normalized.active.filter(alert =>
                    alert.level <= 2 &&
                    resolvedUrgent.some(previous => previous.dataTypeCode === alert.dataTypeCode)
                );
                if (replacements.length > 0) {
                    await this.sendToAll(env, {
                        title: '⚠️ 気象警報の切替',
                        body: `${resolvedUrgent.map(alert => alert.name).join('・')}は解除され、${replacements.map(alert => alert.name).join('・')}に切り替わりました。`,
                        tag: 'jma-warning',
                        renotify: true,
                        data: { url: './#alertBanner' },
                        pushOptions: { ttl: 1800, urgency: 'high', topic: 'jma-warning' }
                    });
                } else {
                    await this.sendToAll(env, {
                        title: '✅ 気象警報解除',
                        body: `${resolvedUrgent.map(alert => alert.name).join('・')}は解除されました。`,
                        tag: 'jma-warning',
                        renotify: true,
                        data: { url: './#alertBanner' },
                        pushOptions: { ttl: 3600, urgency: 'normal', topic: 'jma-warning' }
                    });
                }
            }

            const nextStateJson = JSON.stringify({
                areaCode: normalized.areaCode,
                lastControlDatetime: normalized.latestControlDatetime,
                active: normalized.active
            });
            if (nextStateJson !== storedState) {
                await env.KV.put(stateKey, nextStateJson);
            }

            const specialWarnings = normalized.active
                .filter(alert => alert.level >= 5)
                .map(alert => alert.name);
            const dangerWarnings = normalized.active
                .filter(alert => alert.level === 4)
                .map(alert => alert.name);
            const regularWarnings = normalized.active
                .filter(alert => alert.level === 3)
                .map(alert => alert.name);
            const advisories = normalized.active
                .filter(alert => alert.level === 2)
                .map(alert => alert.name);

            return {
                warnings: [...regularWarnings, ...dangerWarnings],
                dangerWarnings,
                specialWarnings,
                advisories,
                active: normalized.active,
                transitions: normalized.transitions
            };
        } catch (e) {
            // 取得失敗を解除として保存しない。
            console.error('[JMA Error]', e.message);
            return {
                warnings: [],
                dangerWarnings: [],
                specialWarnings: [],
                advisories: [],
                error: e.message
            };
        }
    },

    // Yahoo雨雲チェック
    async checkYahooRain(env) {
        try {
            // Service Binding経由でYahooプロキシにアクセス（Worker間こ乱回避）
            const response = env.YAHOO_PROXY
                ? await env.YAHOO_PROXY.fetch('https://yahoo-weather-proxy.miurayukimail.workers.dev')
                : await fetch('https://yahoo-weather-proxy.miurayukimail.workers.dev');
            if (!response.ok) return null;

            const data = await response.json();
            if (!data.data || data.data.length === 0) return null;

            const precipData = data.data;
            const jstNow = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Tokyo' }));
            const hour = jstNow.getHours();
            const isNight = hour >= 22 || hour < 6;

            // 1時間以内の予報雨を探す（forecastスロット全件から最大雨量を検出）
            const forecastSlots = precipData.filter(d => d.type === 'forecast');
            const maxRainSlot = forecastSlots.reduce((max, d) =>
                (d.rainfall ?? 0) > (max?.rainfall ?? 0) ? d : max, null);
            const upcomingRain = maxRainSlot && (maxRainSlot.rainfall ?? 0) >= 5 ? maxRainSlot : null;

            if (upcomingRain) {
                const [hh, mm] = upcomingRain.time.split(':').map(Number);
                const rainTime = new Date(jstNow);
                rainTime.setHours(hh, mm, 0, 0);
                if (rainTime < jstNow) rainTime.setDate(rainTime.getDate() + 1);

                const minsUntilRain = Math.round((rainTime - jstNow) / 60000);
                const rainfall = upcomingRain.rainfall;

                // 3段階雨量レベル別の文言とクールダウンキー
                let level, title, body, rainKey;
                if (rainfall >= 50) {
                    level = 3;
                    title = '🚨 非常に激しい雨予報';
                    body = `約${minsUntilRain}分後に${rainfall}mm/hの激しい雨\n屋外での行動は危険です`;
                    rainKey = 'notify_rain_lv3';
                } else if (rainfall >= 20) {
                    level = 2;
                    title = '⛈️ 強い雨予報';
                    body = `約${minsUntilRain}分後に${rainfall}mm/hの強い雨\n傘をお忘れなく`;
                    rainKey = 'notify_rain_lv2';
                } else { // 5mm/h以上
                    level = 1;
                    title = '🌧️ 雨雲接近';
                    body = `約${minsUntilRain}分後に${rainfall}mm/hの雨\n傘をお忘れなく`;
                    rainKey = 'notify_rain_lv1';
                }

                // 夜間はレベル2以上のみ通知
                if (isNight && level < 2) {
                    return { minsUntilRain, rainfall, level, skipped: 'night_mode' };
                }

                const lastNotify = await env.KV.get(rainKey);
                if (!lastNotify) {
                    await this.sendToAll(env, {
                        title,
                        body,
                        tag: 'rain-forecast',
                        renotify: true,
                        data: { url: './#precipitationCard' },
                        pushOptions: {
                            ttl: 1800,
                            urgency: level >= 2 ? 'high' : 'normal',
                            topic: 'rain-forecast'
                        }
                    });
                    await env.KV.put(rainKey, 'true', { expirationTtl: 3600 }); // 1時間クールダウン
                }

                return { minsUntilRain, rainfall, level };
            }

            return null;
        } catch (e) {
            console.error('[Yahoo Error]', e.message);
            return null;
        }
    },

    // 満月チェック
    async checkFullMoon(env) {
        const now = new Date();
        const jstNow = new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Tokyo' }));
        const hour = jstNow.getHours();

        // 朝8時のみチェック
        if (hour !== 8) return false;

        const moonAge = this.calculateMoonAge(jstNow);
        const isFullMoon = moonAge >= 13.5 && moonAge < 15.5;

        if (isFullMoon) {
            const jstDate = `${jstNow.getFullYear()}-${String(jstNow.getMonth() + 1).padStart(2, '0')}-${String(jstNow.getDate()).padStart(2, '0')}`;
            const notified = await env.KV.get('fullmoon_' + jstDate);

            if (!notified) {
                const moonNames = {
                    1: 'ウルフムーン', 2: 'スノームーン', 3: 'ワームムーン',
                    4: 'ピンクムーン', 5: 'フラワームーン', 6: 'ストロベリームーン',
                    7: 'バックムーン', 8: 'スタージョンムーン', 9: 'ハーベストムーン',
                    10: 'ハンターズムーン', 11: 'ビーバームーン', 12: 'コールドムーン'
                };
                const moonName = moonNames[jstNow.getMonth() + 1];

                await this.sendToAll(env, {
                    title: '🌕 今夜は満月',
                    body: `${moonName}が見られます`,
                    tag: 'moon-calendar',
                    data: { url: './#moonCard' },
                    pushOptions: { ttl: 43200, urgency: 'low', topic: 'moon-calendar' }
                });

                await env.KV.put('fullmoon_' + jstDate, 'true', { expirationTtl: 86400 });
                return true;
            }
        }
        return false;
    },

    calculateMoonAge(date) {
        // JSTの日時フィールドをUTCエポックへ変換し、Meeus Ch.47 の太陽・月離角（楕円摂動補正付き）で月齢を算出
        const utcMs = Date.UTC(
            date.getFullYear(),
            date.getMonth(),
            date.getDate(),
            date.getHours() - 9,
            date.getMinutes()
        );
        // TT = UTC + 約69秒（2020年代のΔT）
        const jd = 2440587.5 + (utcMs + 69000) / 86400000;
        const T = (jd - 2451545.0) / 36525;
        const rad = Math.PI / 180;
        const D = 297.8501921 + 445267.1114034 * T;
        const M = 357.5291092 + 35999.0502909 * T;
        const Mp = 134.9633964 + 477198.8675055 * T;
        const F = 93.2720950 + 483202.0175233 * T;
        // 光行差 (+0.00569°) と太陽中心差の永年変化を含めた真離角
        const sunCenter = (1.914602 - 0.004817 * T - 0.000014 * T * T) * Math.sin(M * rad)
            + (0.019993 - 0.000101 * T) * Math.sin(2 * M * rad)
            + 0.000289 * Math.sin(3 * M * rad);
        const elongation = D
            + 6.288774 * Math.sin(Mp * rad)
            + 1.274027 * Math.sin((2 * D - Mp) * rad)
            + 0.658314 * Math.sin(2 * D * rad)
            + 0.213618 * Math.sin(2 * Mp * rad)
            - 0.185116 * Math.sin(M * rad)
            - 0.114332 * Math.sin(2 * F * rad)
            + 0.058793 * Math.sin((2 * D - 2 * Mp) * rad)
            + 0.057066 * Math.sin((2 * D - M - Mp) * rad)
            + 0.053322 * Math.sin((2 * D + Mp) * rad)
            + 0.045758 * Math.sin((2 * D - M) * rad)
            + 0.040923 * Math.sin((M - Mp) * rad)
            - 0.034720 * Math.sin(D * rad)
            - 0.030383 * Math.sin((M + Mp) * rad)
            - sunCenter
            + 0.00569;
        const synodicMonth = 29.53058867;
        const phaseDeg = ((elongation % 360) + 360) % 360;
        const age = (phaseDeg / 360) * synodicMonth;
        // 朔（新月）前後数分の高次摂動誤差で 29.529 へ回り込むのを防ぎ 0.0 に丸める
        return age > synodicMonth - 0.01 ? 0 : age;
    },

    // SummaryシートのCSVからセンサー異常（0.0°C / 0.0%）を除外して現在気温を抽出
    parseValidSummaryTemp(csv) {
        if (!csv) return null;
        const rows = csv.split('\n').filter(r => r.trim());
        if (rows.length < 2) return null;

        const tempRow = rows.find(r => r.includes('現在の気温'));
        if (!tempRow) return null;
        const tempCols = tempRow.match(/(".*?"|[^,]+)/g) || [];
        const parsedTemp = parseFloat(tempCols[1]?.trim().replace(/"/g, ''));
        if (isNaN(parsedTemp) || parsedTemp < -60 || parsedTemp > 80) return null;

        const humRow = rows.find(r => r.includes('現在の湿度'));
        if (humRow) {
            const humCols = humRow.match(/(".*?"|[^,]+)/g) || [];
            const parsedHum = parseFloat(humCols[1]?.trim().replace(/"/g, ''));
            // 気温0.0°Cかつ湿度0.0%はセンサー通信異常のため除外
            if (parsedTemp === 0 && parsedHum === 0) {
                console.warn('[Temp] Ignored 0.0°C / 0.0% sensor anomaly');
                return null;
            }
        }
        return parsedTemp;
    },

    // 極端な気温通知（家の外気温計から取得）- 2段階KV管理
    async checkExtremeTemperature(env, prefetchedSummaryCsv = null) {
        try {
            let csv = prefetchedSummaryCsv;
            if (csv === null) {
                const response = await fetch(
                    `https://docs.google.com/spreadsheets/d/${SPREADSHEET_ID}/gviz/tq?tqx=out:csv&sheet=Summary`
                );
                if (!response.ok) return null;
                csv = await response.text();
            }
            const currentTemp = this.parseValidSummaryTemp(csv);

            if (currentTemp === null) {
                console.warn('[Temp] Invalid or anomalous temperature value');
                return null;
            }

            // 月ごとの閾値設定
            const jstNow = new Date(new Date().toLocaleString('en-US', {
                timeZone: 'Asia/Tokyo'
            }));
            const month = jstNow.getMonth() + 1;
            const thresholds = this.getMonthlyThresholds(month);

            let alertType = null;
            let message = '';

            if (currentTemp <= thresholds.freezing) {
                alertType = 'freezing';
                message = `現在の気温: ${currentTemp.toFixed(1)}°C ❄️\n路面凍結・水道凍結に注意`;
            } else if (currentTemp >= thresholds.heatwave) {
                alertType = 'heatwave';
                message = `現在の気温: ${currentTemp.toFixed(1)}°C 🔥\n熱中症に厳重警戒`;
            } else if (currentTemp <= thresholds.cold) {
                alertType = 'cold';
                message = `現在の気温: ${currentTemp.toFixed(1)}°C 🥶\n暖かくしてお出かけください`;
            } else if (currentTemp >= thresholds.hot) {
                alertType = 'hot';
                message = `現在の気温: ${currentTemp.toFixed(1)}°C ☀️\n水分補給をこまめに`;
            }

            // 閾値内に回復した場合 → 回復フラグを設定
            if (!alertType) {
                // 全アラートタイプの送信済みフラグを確認し、あれば回復処理
                for (const type of ['freezing', 'heatwave', 'cold', 'hot']) {
                    const activeKey = 'notify_temp_' + type;
                    if (await env.KV.get(activeKey)) {
                        await env.KV.delete(activeKey);
                        await env.KV.put('notify_temp_' + type + '_recovered', 'true', { expirationTtl: 3600 }); // 1時間猶予
                        console.log(`[Temp] ${type} alert recovered, cooldown 1h`);
                    }
                }
                return { currentTemp, status: 'normal' };
            }

            // 2段階KV管理: 送信済みフラグがあればスキップ
            const activeKey = 'notify_temp_' + alertType;
            const recoveredKey = 'notify_temp_' + alertType + '_recovered';

            if (await env.KV.get(activeKey)) {
                return { currentTemp, alertType, skipped: 'already_active' };
            }
            // 回復猶予期間中（1時間以内の再発）はスキップ
            if (await env.KV.get(recoveredKey)) {
                return { currentTemp, alertType, skipped: 'recovery_cooldown' };
            }

            await this.sendToAll(env, {
                title: alertType === 'freezing' || alertType === 'heatwave'
                    ? '⚠️ 気温警報'
                    : '🌡️ 気温情報',
                body: message,
                tag: 'temperature-alert',
                renotify: true,
                data: { url: './#weatherHero' },
                pushOptions: {
                    ttl: 3600,
                    urgency: alertType === 'freezing' || alertType === 'heatwave'
                        ? 'high'
                        : 'normal',
                    topic: 'temperature-alert'
                }
            });

            // 送信済みフラグ（回復するまで有効、最大24時間）
            await env.KV.put(activeKey, 'true', { expirationTtl: 86400 });
            return { currentTemp, alertType };

        } catch (e) {
            console.error('[Temp Error]', e.message);
            return null;
        }
    },

    // 月ごとの気温閾値
    getMonthlyThresholds(month) {
        // 月別閾値: { freezing, cold, hot, heatwave }
        const thresholds = {
            1: { freezing: 0, cold: 3, hot: 15, heatwave: 20 },   // 1月
            2: { freezing: 0, cold: 3, hot: 18, heatwave: 22 },   // 2月
            3: { freezing: 0, cold: 5, hot: 22, heatwave: 25 },   // 3月
            4: { freezing: 0, cold: 8, hot: 25, heatwave: 28 },   // 4月
            5: { freezing: 0, cold: 12, hot: 28, heatwave: 30 },  // 5月
            6: { freezing: 0, cold: 15, hot: 30, heatwave: 33 },  // 6月
            7: { freezing: 0, cold: 20, hot: 33, heatwave: 35 },  // 7月
            8: { freezing: 0, cold: 20, hot: 33, heatwave: 35 },  // 8月
            9: { freezing: 0, cold: 15, hot: 30, heatwave: 33 },  // 9月
            10: { freezing: 0, cold: 10, hot: 25, heatwave: 28 },  // 10月
            11: { freezing: 0, cold: 5, hot: 20, heatwave: 25 },   // 11月
            12: { freezing: 0, cold: 3, hot: 15, heatwave: 20 }    // 12月
        };
        return thresholds[month] || thresholds[1];
    },

    // 今の気温 vs 昨日の最高/最低チェック（リアルタイム）
    async checkTemperatureChange(env, prefetchedSummaryCsv = null) {
        try {
            // 1. 現在の気温を取得（Summaryシート: 呼び出し元から共有されていれば再利用）
            let summaryCSV = prefetchedSummaryCsv;
            if (summaryCSV === null) {
                const summaryResp = await fetch(
                    `https://docs.google.com/spreadsheets/d/${SPREADSHEET_ID}/gviz/tq?tqx=out:csv&sheet=Summary`
                );
                if (!summaryResp.ok) return null;
                summaryCSV = await summaryResp.text();
            }
            const currentTemp = this.parseValidSummaryTemp(summaryCSV);

            if (currentTemp === null) {
                console.warn('[TempChange] Invalid or anomalous temperature value');
                return null;
            }

            // 2. 昨日の最高/最低を取得（Dailyシート: 空セルや(0.0, 0.0)異常行を安全に除外）
            const dailyResp = await fetch(
                `https://docs.google.com/spreadsheets/d/${SPREADSHEET_ID}/gviz/tq?tqx=out:csv&sheet=Daily`
            );
            if (!dailyResp.ok) return null;

            const dailyCSV = await dailyResp.text();
            const dailyRows = dailyCSV.split('\n').slice(1).filter(r => r.trim());
            const validDays = [];
            for (const row of dailyRows) {
                const cols = row.split(',').map(c => c.trim().replace(/^"|"$/g, ''));
                if (cols.length < 3) continue;
                const high = parseFloat(cols[1]);
                const low = parseFloat(cols[2]);
                if (!Number.isFinite(high) || !Number.isFinite(low)) continue;
                if (high === 0 && low === 0) continue;
                validDays.push({ high, low });
            }
            if (validDays.length < 2) return null;

            const yesterday = validDays[validDays.length - 2];
            const yesterdayHigh = yesterday.high;
            const yesterdayLow = yesterday.low;

            // 3. 比較して通知
            const highDiff = currentTemp - yesterdayHigh;
            const lowDiff = currentTemp - yesterdayLow;

            let alertType = null;
            let message = '';

            // 昨日の最高より3°C以上高い
            if (highDiff >= 3) {
                alertType = 'warmer_than_high';
                message = `現在${currentTemp.toFixed(1)}°C\n昨日の最高(${yesterdayHigh.toFixed(1)}°C)より${highDiff.toFixed(1)}°C高い☀️`;
            }
            // 昨日の最低より3°C以上低い
            else if (lowDiff <= -3) {
                alertType = 'colder_than_low';
                message = `現在${currentTemp.toFixed(1)}°C\n昨日の最低(${yesterdayLow.toFixed(1)}°C)より${Math.abs(lowDiff).toFixed(1)}°C低い❄️`;
            }

            if (!alertType) return null;

            // クールダウン: 6時間（同じ種類）
            const key = 'notify_tempchange_' + alertType;
            if (await env.KV.get(key)) return { currentTemp, yesterdayHigh, yesterdayLow, skipped: 'cooldown' };

            await this.sendToAll(env, {
                title: '🌡️ 気温の変化',
                body: message,
                tag: 'temperature-change',
                data: { url: './#weatherHero' },
                pushOptions: { ttl: 3600, urgency: 'normal', topic: 'temperature-change' }
            });

            await env.KV.put(key, 'true', { expirationTtl: 21600 }); // 6時間
            return { currentTemp, yesterdayHigh, yesterdayLow, alertType };

        } catch (e) {
            console.error('[TempChange Error]', e.message);
            return null;
        }
    },

    async sendToAll(env, payload) {
        const list = await env.KV.list({ prefix: 'sub_' });
        let sent = 0, failed = 0, cleaned = 0;

        for (const key of list.keys) {
            try {
                const data = await env.KV.get(key.name);
                if (!data) continue;
                const { subscription } = JSON.parse(data);
                if (!subscription?.endpoint || !subscription?.keys) {
                    await env.KV.delete(key.name);
                    cleaned++;
                    continue;
                }
                const result = await this.sendWebPush(env, subscription, payload);
                if (result.success) {
                    sent++;
                } else if (result.gone) {
                    // 410 Gone: サブスクリプションが完全に無効（端末側で解除済み）
                    await env.KV.delete(key.name);
                    cleaned++;
                    console.log('[Push] Cleaned expired subscription:', key.name);
                } else {
                    failed++;
                }
            } catch (error) {
                failed++;
                console.error('[Push] Invalid subscription entry:', key.name, error.message);
            }
        }
        const delivery = {
            attemptedAt: new Date().toISOString(),
            title: String(payload?.title || '').slice(0, 100),
            transport: this.getPushTransportOptions(payload),
            subscribers: list.keys.length,
            sent,
            failed,
            cleaned
        };
        try {
            await env.KV.put(
                'push_last_delivery',
                JSON.stringify(delivery),
                { expirationTtl: 2592000 }
            );
        } catch (error) {
            console.error('[Push] Failed to save delivery metrics:', error.message);
        }
        if (list.keys.length > 0 && sent === 0 && failed > 0) {
            throw new Error(`All push deliveries failed (${failed})`);
        }
        return { sent, failed, cleaned };
    },

    getPushTransportOptions(payload = {}) {
        const requested = payload.pushOptions || {};
        const parsedTtl = Number.parseInt(requested.ttl, 10);
        const ttl = Number.isFinite(parsedTtl)
            ? Math.min(Math.max(parsedTtl, 0), 172800)
            : 3600;
        const allowedUrgencies = new Set(['very-low', 'low', 'normal', 'high']);
        const urgency = allowedUrgencies.has(requested.urgency)
            ? requested.urgency
            : 'normal';
        const rawTopic = String(requested.topic || '');
        const topic = /^[A-Za-z0-9_-]{1,32}$/.test(rawTopic) ? rawTopic : null;
        return { ttl, urgency, topic };
    },

    getClientPushPayload(payload = {}) {
        const clientPayload = { ...payload };
        delete clientPayload.pushOptions;
        return clientPayload;
    },

    async sendWebPush(env, subscription, payload) {
        try {
            const vapidHeaders = await this.generateVapidHeaders(
                subscription.endpoint,
                env.VAPID_PUBLIC_KEY,
                env.VAPID_PRIVATE_KEY,
                'mailto:notification@example.com'
            );

            console.log('[Push] Sending to:', subscription.endpoint.slice(-30));

            // ペイロードを暗号化
            const transport = this.getPushTransportOptions(payload);
            const payloadText = JSON.stringify(this.getClientPushPayload(payload));
            const encrypted = await this.encryptPayload(subscription, payloadText);

            console.log('[Push] Encrypted payload size:', encrypted.byteLength);

            const headers = {
                'Authorization': vapidHeaders.authorization,
                'Crypto-Key': vapidHeaders.cryptoKey,
                'Content-Encoding': 'aes128gcm',
                'Content-Type': 'application/octet-stream',
                'TTL': String(transport.ttl),
                'Urgency': transport.urgency,
            };
            if (transport.topic) headers.Topic = transport.topic;

            const response = await fetch(subscription.endpoint, {
                method: 'POST',
                headers,
                body: encrypted
            });

            const responseText = await response.text();
            console.log('[Push] Response:', response.status, responseText.slice(0, 100));

            if (response.status >= 200 && response.status < 300) {
                return { success: true, gone: false };
            }
            // 410 Gone = サブスクリプションが完全に無効化された
            if (response.status === 404 || response.status === 410) {
                return { success: false, gone: true, status: response.status };
            }
            return { success: false, gone: false, status: response.status };
        } catch (error) {
            console.error('[Push Error]', error.message, error.stack);
            return { success: false, gone: false, status: null };
        }
    },

    async encryptPayload(subscription, payloadText) {
        const payload = new TextEncoder().encode(payloadText);

        // Get subscription keys
        const clientPublicKey = this.urlBase64ToBytes(subscription.keys.p256dh);
        const authSecret = this.urlBase64ToBytes(subscription.keys.auth);

        // Generate salt
        const salt = crypto.getRandomValues(new Uint8Array(16));

        // Generate server ECDH keys
        const serverKeys = await crypto.subtle.generateKey(
            { name: 'ECDH', namedCurve: 'P-256' },
            true,
            ['deriveBits']
        );
        const serverPublicKeyRaw = new Uint8Array(await crypto.subtle.exportKey('raw', serverKeys.publicKey));

        // Import client public key
        const clientKey = await crypto.subtle.importKey(
            'raw',
            clientPublicKey,
            { name: 'ECDH', namedCurve: 'P-256' },
            false,
            []
        );

        // Derive shared secret
        const sharedSecret = new Uint8Array(await crypto.subtle.deriveBits(
            { name: 'ECDH', public: clientKey },
            serverKeys.privateKey,
            256
        ));

        // HKDF for IKM
        const authInfo = this.concatBytes(
            new TextEncoder().encode('WebPush: info\0'),
            clientPublicKey,
            serverPublicKeyRaw
        );
        const ikm = await this.hkdfExtractExpand(authSecret, sharedSecret, authInfo, 32);

        // HKDF for Content Encryption Key (CEK) and nonce
        const cekInfo = new TextEncoder().encode('Content-Encoding: aes128gcm\0');
        const nonceInfo = new TextEncoder().encode('Content-Encoding: nonce\0');

        const prkForCek = await this.hkdfExtract(salt, ikm);
        const cek = await this.hkdfExpand(prkForCek, cekInfo, 16);
        const nonce = await this.hkdfExpand(prkForCek, nonceInfo, 12);

        // Add padding (1 byte delimiter + 0 bytes padding)
        const paddedPayload = this.concatBytes(payload, new Uint8Array([2]));

        // Encrypt with AES-GCM
        const encryptionKey = await crypto.subtle.importKey(
            'raw', cek, { name: 'AES-GCM' }, false, ['encrypt']
        );
        const ciphertext = new Uint8Array(await crypto.subtle.encrypt(
            { name: 'AES-GCM', iv: nonce },
            encryptionKey,
            paddedPayload
        ));

        // Build aes128gcm record: salt(16) | rs(4) | idlen(1) | keyid(65) | ciphertext
        const recordSize = new Uint8Array(4);
        new DataView(recordSize.buffer).setUint32(0, 4096, false);

        return this.concatBytes(
            salt,                           // 16 bytes
            recordSize,                     // 4 bytes (record size = 4096)
            new Uint8Array([65]),           // 1 byte (key id length = 65)
            serverPublicKeyRaw,             // 65 bytes (server public key)
            ciphertext                      // variable (encrypted content)
        );
    },

    async hkdfExtract(salt, ikm) {
        const key = await crypto.subtle.importKey('raw', salt, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
        return new Uint8Array(await crypto.subtle.sign('HMAC', key, ikm));
    },

    async hkdfExpand(prk, info, length) {
        const key = await crypto.subtle.importKey('raw', prk, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
        const t = await crypto.subtle.sign('HMAC', key, this.concatBytes(info, new Uint8Array([1])));
        return new Uint8Array(t).slice(0, length);
    },

    async hkdfExtractExpand(salt, ikm, info, length) {
        const prk = await this.hkdfExtract(salt, ikm);
        return this.hkdfExpand(prk, info, length);
    },

    async generateVapidHeaders(endpoint, publicKey, privateKey, subject) {
        const audience = new URL(endpoint).origin;
        const expiry = Math.floor(Date.now() / 1000) + 12 * 60 * 60;

        const header = { typ: 'JWT', alg: 'ES256' };
        const jwtPayload = { aud: audience, exp: expiry, sub: subject };

        const headerB64 = this.base64UrlEncode(JSON.stringify(header));
        const payloadB64 = this.base64UrlEncode(JSON.stringify(jwtPayload));
        const unsignedToken = `${headerB64}.${payloadB64}`;

        const pubKeyBytes = this.urlBase64ToBytes(publicKey);
        const privKeyBytes = this.urlBase64ToBytes(privateKey);

        const key = await crypto.subtle.importKey(
            'jwk',
            {
                kty: 'EC',
                crv: 'P-256',
                x: this.base64UrlEncode(pubKeyBytes.slice(1, 33)),
                y: this.base64UrlEncode(pubKeyBytes.slice(33, 65)),
                d: this.base64UrlEncode(privKeyBytes),
            },
            { name: 'ECDSA', namedCurve: 'P-256' },
            false,
            ['sign']
        );

        const signature = await crypto.subtle.sign(
            { name: 'ECDSA', hash: 'SHA-256' },
            key,
            new TextEncoder().encode(unsignedToken)
        );

        const signatureB64 = this.base64UrlEncode(new Uint8Array(signature));
        const jwt = `${unsignedToken}.${signatureB64}`;

        return {
            authorization: `vapid t=${jwt}, k=${publicKey}`,
            cryptoKey: `p256ecdsa=${publicKey}`
        };
    },

    urlBase64ToBytes(base64) {
        const padding = '='.repeat((4 - base64.length % 4) % 4);
        const b64 = (base64 + padding).replace(/-/g, '+').replace(/_/g, '/');
        const binary = atob(b64);
        return new Uint8Array([...binary].map(c => c.charCodeAt(0)));
    },

    base64UrlEncode(data) {
        const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
        const binary = String.fromCharCode(...bytes);
        return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    },

    concatBytes(...arrays) {
        const result = new Uint8Array(arrays.reduce((sum, arr) => sum + arr.length, 0));
        let offset = 0;
        for (const arr of arrays) { result.set(arr, offset); offset += arr.length; }
        return result;
    },

    async getSubscriberCount(env) {
        const list = await env.KV.list({ prefix: 'sub_' });
        return list.keys.length;
    },

    hashEndpoint(endpoint) {
        let hash = 0;
        for (let i = 0; i < endpoint.length; i++) hash = ((hash << 5) - hash) + endpoint.charCodeAt(i) | 0;
        return 'sub_' + Math.abs(hash).toString(36);
    },

    // Cron Trigger: 定期実行（1分間隔・5分間隔の双方に対応、KV書き込みを最小化）
    async scheduled(event, env, ctx) {
        const now = new Date();
        const jstNow = new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Tokyo' }));
        const hour = jstNow.getHours();
        const minute = jstNow.getMinutes();

        // ハートビートは毎時0分または初回未記録時のみ書き込み（1日1,440回→24回に削減）
        try {
            if (minute === 0 || !(await env.KV.get('cron_last_run'))) {
                await env.KV.put(
                    'cron_last_run',
                    now.toISOString(),
                    { expirationTtl: 86400 }
                );
            }
        } catch (error) {
            console.error('[Cron] Failed to save heartbeat:', error.message);
        }
        console.log(`[Cron] Running scheduled check... JST ${hour}:${String(minute).padStart(2, '0')}`);

        const isNightSilent = hour >= 0 && hour < 6; // 夜間サイレント時間帯

        // ================================================================
        // 特定時刻のチェック
        // ================================================================

        // 朝7時0分: デイリーサマリー（洗濯日和も含む）
        if (hour === 7 && minute === 0) {
            try {
                await this.sendDailySummary(env);
                console.log('[Cron] Daily summary sent');
            } catch (e) {
                console.error('[Cron] Daily summary error:', e.message);
            }
        }

        // 朝8時0分: 満月チェック
        if (hour === 8 && minute === 0) {
            try {
                await this.checkFullMoon(env);
            } catch (e) {
                console.error('[Cron] Full moon check error:', e.message);
            }
        }

        // 15時0分: 季節を問わず日没前に届くよう通知
        if (hour === 15 && minute === 0) {
            try {
                await this.checkSunset(env);
                console.log('[Cron] Sunset check done');
            } catch (e) {
                console.error('[Cron] Sunset error:', e.message);
            }
        }

        // 夜10時0分: 凍結先行アラート（露点チェックも含む）
        if (hour === 22 && minute === 0) {
            try {
                await this.checkFrostAlert(env);
                console.log('[Cron] Frost alert check done');
            } catch (e) {
                console.error('[Cron] Frost alert error:', e.message);
            }
        }

        // 日曜夜20時0分: 週間サマリー
        if (jstNow.getDay() === 0 && hour === 20 && minute === 0) {
            try {
                await this.sendWeeklySummary(env);
                console.log('[Cron] Weekly summary sent');
            } catch (e) {
                console.error('[Cron] Weekly summary error:', e.message);
            }
        }

        // ================================================================
        // GitHub Actions 定時ディスパッチ（:03 / :12 / :17 JST）
        // Pushチェックの :00/:05/:10/:15 と分をずらし、KV重複防止付きで確実に1回だけ起動
        // ================================================================
        try {
            const dispatchResults = await this.runScheduledGitHubDispatches(env, now);
            if (dispatchResults.length > 0) {
                console.log('[Cron] GitHub dispatches:', JSON.stringify(dispatchResults));
            }
        } catch (e) {
            console.error('[Cron] GitHub dispatch error:', e.message);
        }

        // ================================================================
        // 毎分: 雨止みチェック（15分継続判定のため1分ごとに実行）
        // ================================================================
        try {
            await this.checkRainStopped(env);
        } catch (e) {
            console.error('[Cron] Rain stopped check error:', e.message);
        }

        // ================================================================
        // 5分ごとのチェック（気象警報・雨雲接近）- 24時間稼働
        // ================================================================
        if (minute % 5 === 0) {
            const urgentChecks = [
                this.checkJMAWarnings(env).catch(e => {
                    console.error('[Cron] JMA check error:', e.message);
                    return null;
                }),
                this.checkYahooRain(env).catch(e => {
                    console.error('[Cron] Yahoo rain check error:', e.message);
                    return null;
                })
            ];

            const results = await Promise.allSettled(urgentChecks);
            console.log('[Cron] Urgent checks done:', results.map(r => r.status));
        }

        // ================================================================
        // 15分ごとのチェック（気温系）- 夜間はスキップ、Summary CSVを1回だけ取得して共有
        // ================================================================
        if (minute % 15 === 0 && !isNightSilent) {
            let sharedSummaryCsv = null;
            try {
                const summaryResp = await fetch(
                    `https://docs.google.com/spreadsheets/d/${SPREADSHEET_ID}/gviz/tq?tqx=out:csv&sheet=Summary`
                );
                if (summaryResp.ok) {
                    sharedSummaryCsv = await summaryResp.text();
                }
            } catch (e) {
                console.error('[Cron] Shared Summary CSV fetch error:', e.message);
            }

            const tempChecks = [
                this.checkExtremeTemperature(env, sharedSummaryCsv).catch(e => {
                    console.error('[Cron] Extreme temp check error:', e.message);
                    return null;
                }),
                this.checkTemperatureChange(env, sharedSummaryCsv).catch(e => {
                    console.error('[Cron] Temp change check error:', e.message);
                    return null;
                }),
                this.checkRapidTempChange(env, sharedSummaryCsv).catch(e => {
                    console.error('[Cron] Rapid temp change error:', e.message);
                    return null;
                })
            ];

            const results = await Promise.allSettled(tempChecks);
            console.log('[Cron] Temp checks done:', results.map(r => r.status));
        }
    },

    // 凍結先行アラート（前日22時にOpenMeteo予報 + 実測気温で判定）
    async checkFrostAlert(env) {
        try {
            // JST基準の日付でKVキーを生成
            const jstToday = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Tokyo' }));
            const today = `${jstToday.getFullYear()}-${String(jstToday.getMonth() + 1).padStart(2, '0')}-${String(jstToday.getDate()).padStart(2, '0')}`;
            const notified = await env.KV.get('frost_alert_' + today);
            if (notified) return { skipped: 'already_sent' };

            // 1. OpenMeteo で翌日の最低気温予報を取得（観測地点）
            const meteoResp = await fetch(
                `https://api.open-meteo.com/v1/forecast?latitude=${LOCATION_LAT}&longitude=${LOCATION_LON}&daily=temperature_2m_min&timezone=Asia%2FTokyo&forecast_days=2`
            );
            if (!meteoResp.ok) return null;

            const meteoData = await meteoResp.json();
            const tomorrowMinTemp = meteoData.daily?.temperature_2m_min?.[1];
            if (tomorrowMinTemp === undefined || tomorrowMinTemp === null) return null;

            // 2. 現在の実測気温を取得（Google Spreadsheets）
            const summaryResp = await fetch(
                `https://docs.google.com/spreadsheets/d/${SPREADSHEET_ID}/gviz/tq?tqx=out:csv&sheet=Summary`
            );
            let currentTemp = null;
            if (summaryResp.ok) {
                const csv = await summaryResp.text();
                currentTemp = this.parseValidSummaryTemp(csv);
            }

            // 3. 判定ロジック
            let shouldNotify = false;
            let message = '';

            if (tomorrowMinTemp <= -3) {
                shouldNotify = true;
                message = `明日の最低気温: ${tomorrowMinTemp.toFixed(1)}°C ❄️\n厳しい冷え込みに注意`;
            } else if (tomorrowMinTemp <= 0 && currentTemp !== null && currentTemp <= 5) {
                shouldNotify = true;
                message = `明日の最低${tomorrowMinTemp.toFixed(1)}°C予報 / 現在${currentTemp.toFixed(1)}°C\n路面凍結・水道凍結に注意`;
            }

            if (!shouldNotify) return { tomorrowMinTemp, currentTemp, skipped: 'no_risk' };

            await this.sendToAll(env, {
                title: '🧊 明日の朝は凍結注意',
                body: message,
                tag: 'frost-alert',
                renotify: true,
                data: { url: './#weatherHero' },
                pushOptions: { ttl: 21600, urgency: 'normal', topic: 'frost-alert' }
            });

            await env.KV.put('frost_alert_' + today, 'true', { expirationTtl: 43200 }); // 12時間
            return { tomorrowMinTemp, currentTemp, notified: true };

        } catch (e) {
            console.error('[FrostAlert Error]', e.message);
            return null;
        }
    },

    // デイリーサマリー（朝7時の天気まとめ通知）
    async sendDailySummary(env) {
        try {
            // JST基準の日付でKVキーを生成
            const jstToday = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Tokyo' }));
            const today = `${jstToday.getFullYear()}-${String(jstToday.getMonth() + 1).padStart(2, '0')}-${String(jstToday.getDate()).padStart(2, '0')}`;
            const notified = await env.KV.get('daily_summary_' + today);
            if (notified) return { skipped: 'already_sent' };

            const summaryParts = [];

            // 1. 気象警報の有無
            try {
                const response = await fetch(
                    'https://www.jma.go.jp/bosai/warning/data/r8/130000.json',
                    { cache: 'no-store' }
                );
                if (response.ok) {
                    const normalized = this.normalizeJMAWarnings(await response.json(), '1312200');
                    const activeWarnings = normalized.active
                        .filter(alert => alert.level >= 3)
                        .map(alert => alert.name);
                    if (activeWarnings.length > 0) {
                        summaryParts.push(`⚠️ ${activeWarnings.join('・')}発令中`);
                    }
                }
            } catch (e) {
                console.error('[DailySummary] JMA error:', e.message);
            }

            // 2. 現在の気温と今日の予報気温
            try {
                const meteoResp = await fetch(
                    `https://api.open-meteo.com/v1/forecast?latitude=${LOCATION_LAT}&longitude=${LOCATION_LON}&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max,wind_gusts_10m_max&wind_speed_unit=ms&timezone=Asia%2FTokyo&forecast_days=1`
                );
                if (meteoResp.ok) {
                    const meteo = await meteoResp.json();
                    const todayMax = meteo.daily?.temperature_2m_max?.[0];
                    const todayMin = meteo.daily?.temperature_2m_min?.[0];
                    const precipProb = meteo.daily?.precipitation_probability_max?.[0] ?? null;
                    const windMax = meteo.daily?.wind_speed_10m_max?.[0] ?? null;
                    const gustMax = meteo.daily?.wind_gusts_10m_max?.[0] ?? null;

                    if (todayMax !== null && todayMin !== null) {
                        summaryParts.push(`🌡️ ${todayMin?.toFixed(0)}°C～${todayMax?.toFixed(0)}°Cの見込み`);
                    }
                    if (precipProb !== null && precipProb >= 30) {
                        summaryParts.push(`☔ 降水確率 ${precipProb}%`);
                    }

                    // ① 洗濯日和判定（風速はm/s）
                    if (precipProb !== null && windMax !== null && todayMax !== null) {
                        if (precipProb <= 20 && todayMax >= 10 && windMax < 10) {
                            summaryParts.push('👕 洗濯日和です！屋外干しがおすすめ');
                        } else if (precipProb >= 50) {
                            summaryParts.push('🏠 室内干しをおすすめします');
                        } else if (windMax >= 10) {
                            summaryParts.push('💨 風が強いので洗濯物の扱いに注意');
                        }
                    }
                    if (gustMax !== null && gustMax >= 15) {
                        summaryParts.push(`💨 最大瞬間風速${gustMax.toFixed(0)}m/s見込み。飛散物に注意`);
                    }
                }
            } catch (e) {
                console.error('[DailySummary] OpenMeteo error:', e.message);
            }

            // 3. 現在の実測気温
            try {
                const summaryResp = await fetch(
                    `https://docs.google.com/spreadsheets/d/${SPREADSHEET_ID}/gviz/tq?tqx=out:csv&sheet=Summary`
                );
                if (summaryResp.ok) {
                    const csv = await summaryResp.text();
                    const currentTemp = this.parseValidSummaryTemp(csv);
                    if (currentTemp !== null) {
                        summaryParts.push(`📍 現在の外気温: ${currentTemp.toFixed(1)}°C`);
                    }
                }
            } catch (e) {
                console.error('[DailySummary] Spreadsheet error:', e.message);
            }

            if (summaryParts.length === 0) {
                summaryParts.push('データの取得ができませんでした');
            }

            await this.sendToAll(env, {
                title: '🌅 おはよう！今日の天気',
                body: summaryParts.join('\n'),
                tag: 'daily-summary',
                data: { url: './#weatherHero' },
                pushOptions: { ttl: 14400, urgency: 'normal', topic: 'daily-summary' }
            });

            await env.KV.put('daily_summary_' + today, 'true', { expirationTtl: 86400 });
            return { sent: true, parts: summaryParts };

        } catch (e) {
            console.error('[DailySummary Error]', e.message);
            return null;
        }
    },

    // ② 雨が止んだ通知（15分継続確認方式）
    // 条件: まとまった雨が降っていた → 実況0 + 全予報0 が15分間継続 → 通知
    async checkRainStopped(env) {
        try {
            const response = env.YAHOO_PROXY
                ? await env.YAHOO_PROXY.fetch('https://yahoo-weather-proxy.miurayukimail.workers.dev')
                : await fetch('https://yahoo-weather-proxy.miurayukimail.workers.dev');
            if (!response.ok) return null;

            const data = await response.json();
            if (!data.data || data.data.length === 0) return null;

            const jstNow = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Tokyo' }));
            const nowMinutes = jstNow.getHours() * 60 + jstNow.getMinutes();

            // 実況データと予報データを分離
            const observations = [];
            const forecasts = [];
            for (const point of data.data) {
                if (point.type === 'forecast') {
                    forecasts.push(point);
                } else if (point.time) {
                    observations.push(point);
                }
            }

            // 現在の実況値（最新のobservation）
            let currentObs = null, bestDiff = Infinity;
            for (const point of observations) {
                const [hh, mm] = point.time.split(':').map(Number);
                const pm = hh * 60 + mm;
                let diff = Math.abs(pm - nowMinutes);
                if (diff > 720) diff = 1440 - diff;
                if (diff < bestDiff) { bestDiff = diff; currentObs = point; }
            }
            if (!currentObs) return null;

            const isRaining = (currentObs.rainfall ?? 0) > 0;

            // === 雨フラグON判定（過去60分のobservationデータから） ===
            // (A) 総雨量 ≥ 1mm  OR  (B) いずれかのスロットで rainfall ≥ 3mm/h
            let totalRainfall = 0;
            let hasHeavySlot = false;
            for (const obs of observations) {
                const rainfall = obs.rainfall ?? 0;
                totalRainfall += rainfall * (5 / 60); // 5分スロットをmmに換算
                if (rainfall >= 3) hasHeavySlot = true;
            }
            const significantRain = totalRainfall >= 1 || hasHeavySlot;

            if (isRaining) {
                // 降水中: まとまった雨ならフラグON（未設定時または30分ごとのみ書き込み）、候補タイマーは存在時のみ削除
                if (significantRain) {
                    const alreadyFlagged = await env.KV.get('rain_was_raining');
                    if (!alreadyFlagged || jstNow.getMinutes() % 30 === 0) {
                        await env.KV.put('rain_was_raining', 'true', { expirationTtl: 10800 });
                    }
                }
                if (await env.KV.get('rain_stop_candidate')) {
                    await env.KV.delete('rain_stop_candidate');
                }
                return { isRaining, rainfall: currentObs.rainfall, totalRainfall, significantRain };
            }

            // 現在降っていない → 雨止み判定に入る
            const wasRaining = !!(await env.KV.get('rain_was_raining'));
            if (!wasRaining) return { isRaining, status: 'no_prior_rain' };

            // 条件: 予報の全スロットが 0mm/h
            const allForecastsClear = forecasts.length > 0 &&
                forecasts.every(f => (f.rainfall ?? 0) === 0);

            if (!allForecastsClear) {
                // 予報に雨あり → 候補タイマーが存在する場合のみリセット
                if (await env.KV.get('rain_stop_candidate')) {
                    await env.KV.delete('rain_stop_candidate');
                }
                return { isRaining, allForecastsClear, status: 'forecast_has_rain' };
            }

            // 実況0 + 全予報0 → 候補開始時刻を確認（15分継続判定）
            const candidateStr = await env.KV.get('rain_stop_candidate');
            const now = Date.now();

            if (!candidateStr) {
                // 候補開始を記録
                await env.KV.put('rain_stop_candidate', String(now), { expirationTtl: 3600 });
                console.log('[RainStopped] Candidate started');
                return { status: 'candidate_started' };
            }

            const candidateStart = parseInt(candidateStr, 10);
            const elapsedMinutes = (now - candidateStart) / 60000;

            if (elapsedMinutes < 15) {
                return { status: 'candidate_ongoing', elapsedMinutes: Math.round(elapsedMinutes) };
            }

            // 15分継続達成 → 通知送信（クールダウン確認）
            const stopKey = 'notify_rain_stopped';
            if (await env.KV.get(stopKey)) {
                return { status: 'already_notified' };
            }

            await this.sendToAll(env, {
                title: '🌤️ 雨が上がりました',
                body: '雨が止んで、この先1時間は降水の予報がありません',
                tag: 'rain-status',
                data: { url: './#precipitationCard' },
                pushOptions: { ttl: 3600, urgency: 'low', topic: 'rain-status' }
            });

            await env.KV.put(stopKey, 'true', { expirationTtl: 7200 }); // 2時間クールダウン
            await env.KV.delete('rain_was_raining');
            await env.KV.delete('rain_stop_candidate');
            console.log('[RainStopped] Notification sent');

            return { status: 'notified', elapsedMinutes: Math.round(elapsedMinutes) };
        } catch (e) {
            console.error('[RainStopped Error]', e.message);
            return null;
        }
    },

    // ③ 急な気温変化通知（15分で±5℃以上）
    async checkRapidTempChange(env, prefetchedSummaryCsv = null) {
        try {
            let csv = prefetchedSummaryCsv;
            if (csv === null) {
                const resp = await fetch(
                    `https://docs.google.com/spreadsheets/d/${SPREADSHEET_ID}/gviz/tq?tqx=out:csv&sheet=Summary`
                );
                if (!resp.ok) return null;
                csv = await resp.text();
            }
            const currentTemp = this.parseValidSummaryTemp(csv);
            if (currentTemp === null) return null;

            // 前回値をKVから取得（TTL 20分）
            const prevStr = await env.KV.get('rapid_temp_prev');
            await env.KV.put('rapid_temp_prev', String(currentTemp), { expirationTtl: 1200 });

            if (prevStr === null) return { currentTemp, status: 'first_reading' };

            const prevTemp = parseFloat(prevStr);
            if (isNaN(prevTemp)) return null;

            const diff = currentTemp - prevTemp;
            if (Math.abs(diff) < 5) return { currentTemp, diff, status: 'stable' };

            const key = 'notify_rapid_temp';
            if (await env.KV.get(key)) return { currentTemp, diff, skipped: 'cooldown' };

            const isRising = diff > 0;
            await this.sendToAll(env, {
                title: `🌡️ 急な気温${isRising ? '上昇' : '低下'}`,
                body: `${Math.abs(diff).toFixed(1)}°C${isRising ? '上昇' : '低下'}して現在${currentTemp.toFixed(1)}°C\n服装・体調管理に注意してください`,
                tag: 'rapid-temperature',
                renotify: true,
                data: { url: './#weatherHero' },
                pushOptions: { ttl: 3600, urgency: 'normal', topic: 'rapid-temperature' }
            });
            await env.KV.put(key, 'true', { expirationTtl: 10800 }); // 3時間
            return { currentTemp, diff, alerted: true };
        } catch (e) {
            console.error('[RapidTemp Error]', e.message);
            return null;
        }
    },

    // ④ 日没時刻通知（OpenMeteo API）
    async checkSunset(env) {
        try {
            const jstToday = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Tokyo' }));
            const dateKey = `${jstToday.getFullYear()}-${String(jstToday.getMonth() + 1).padStart(2, '0')}-${String(jstToday.getDate()).padStart(2, '0')}`;
            if (await env.KV.get('sunset_' + dateKey)) return { skipped: 'already_sent' };

            // OpenMeteo から日没時刻を取得（本家ページと同じデータソース）
            const resp = await fetch(
                `https://api.open-meteo.com/v1/forecast?latitude=${LOCATION_LAT}&longitude=${LOCATION_LON}&daily=sunset&timezone=Asia%2FTokyo&forecast_days=1`
            );
            if (!resp.ok) return null;

            const data = await resp.json();
            const sunsetISO = data.daily?.sunset?.[0]; // 例: "2026-03-04T17:42"
            if (!sunsetISO) return null;

            const timeStr = sunsetISO.slice(11, 16); // "HH:MM" 部分を切り出す

            await this.sendToAll(env, {
                title: '🌇 今日の日没時刻',
                body: `今日の日没は ${timeStr} です\n洗濯物の取り込みをお忘れなく`,
                tag: 'sunset-reminder',
                data: { url: './#weatherHero' },
                pushOptions: { ttl: 10800, urgency: 'low', topic: 'sunset-reminder' }
            });
            await env.KV.put('sunset_' + dateKey, 'true', { expirationTtl: 86400 });
            return { sunset: timeStr };
        } catch (e) {
            console.error('[Sunset Error]', e.message);
            return null;
        }
    },

    // ⑥ 週間サマリー通知（毎週日曜20時）
    async sendWeeklySummary(env) {
        try {
            const jstNow = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Tokyo' }));
            const weekKey = `weekly_${jstNow.getFullYear()}-${String(jstNow.getMonth() + 1).padStart(2, '0')}-${String(jstNow.getDate()).padStart(2, '0')}`;
            if (await env.KV.get(weekKey)) return { skipped: 'already_sent' };

            const SPREADSHEET_ID = '1nbmJIIUzw8n2PcHp98NaiKnaAVciBx_Egpokjjx7uW8';
            const resp = await fetch(
                `https://docs.google.com/spreadsheets/d/${SPREADSHEET_ID}/gviz/tq?tqx=out:csv&sheet=Daily`
            );
            if (!resp.ok) return null;

            const csv = await resp.text();
            const rows = csv.split('\n').slice(1).filter(r => r.trim());
            const recent = rows.slice(-7); // 直近7行
            if (recent.length === 0) return null;

            const temps = recent.map(r => {
                const cols = r.match(/(\".*?\"|[^,]+)/g) || [];
                const hi = parseFloat(cols[1]?.trim().replace(/"/g, ''));
                const lo = parseFloat(cols[2]?.trim().replace(/"/g, ''));
                return { hi: isNaN(hi) ? null : hi, lo: isNaN(lo) ? null : lo };
            }).filter(t => t.hi !== null && t.lo !== null);

            if (temps.length === 0) return null;

            const weekHigh = Math.max(...temps.map(t => t.hi)).toFixed(1);
            const weekLow = Math.min(...temps.map(t => t.lo)).toFixed(1);
            const avgHigh = (temps.reduce((s, t) => s + t.hi, 0) / temps.length).toFixed(1);

            await this.sendToAll(env, {
                title: '📊 今週の気温まとめ',
                body: `最高: ${weekHigh}°C / 最低: ${weekLow}°C\n平均最高: ${avgHigh}°C（直近${temps.length}日）`,
                tag: 'weekly-summary',
                data: { url: './#temperatureChart' },
                pushOptions: { ttl: 86400, urgency: 'low', topic: 'weekly-summary' }
            });
            await env.KV.put(weekKey, 'true', { expirationTtl: 691200 }); // 8日
            return { weekHigh, weekLow, avgHigh };
        } catch (e) {
            console.error('[WeeklySummary Error]', e.message);
            return null;
        }
    },

    // ⑦ /api/status 充実版
    async getDetailedStatus(env, corsHeaders) {
        try {
            const subscribers = await this.getSubscriberCount(env);
            const cronLastRun = await env.KV.get('cron_last_run');
            const lastDeliveryRaw = await env.KV.get('push_last_delivery');
            let lastDelivery = null;
            try {
                lastDelivery = lastDeliveryRaw ? JSON.parse(lastDeliveryRaw) : null;
            } catch {
                lastDelivery = { error: 'invalid stored delivery metrics' };
            }

            const lastDispatchRaw = await env.KV.get('gh_dispatch_status');
            let lastDispatch = null;
            try {
                lastDispatch = lastDispatchRaw ? JSON.parse(lastDispatchRaw) : null;
            } catch {
                lastDispatch = { error: 'invalid stored dispatch metrics' };
            }

            // クールダウンKVの状態を確認
            const cooldownKeys = [
                'notify_rain_lv1', 'notify_rain_lv2', 'notify_rain_lv3',
                'notify_rain_stopped', 'notify_rapid_temp',
                'notify_temp_freezing', 'notify_temp_cold', 'notify_temp_hot', 'notify_temp_heatwave',
                'notify_tempchange_warmer_than_high', 'notify_tempchange_colder_than_low',
                'rain_was_raining', 'rain_stop_candidate', 'rapid_temp_prev'
            ];

            const cooldowns = {};
            for (const key of cooldownKeys) {
                const val = await env.KV.get(key);
                cooldowns[key] = val !== null;
            }

            const jstNow = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Tokyo' }));
            const jstStr = `${jstNow.getFullYear()}-${String(jstNow.getMonth() + 1).padStart(2, '0')}-${String(jstNow.getDate()).padStart(2, '0')} ${String(jstNow.getHours()).padStart(2, '0')}:${String(jstNow.getMinutes()).padStart(2, '0')} JST`;

            return new Response(JSON.stringify({
                checkedAt: jstStr,
                subscribers,
                cron: {
                    lastRun: cronLastRun,
                    ageMinutes: cronLastRun
                        ? Math.round((Date.now() - Date.parse(cronLastRun)) / 60000)
                        : null
                },
                lastDelivery,
                githubScheduler: {
                    enabled: !!env.GITHUB_TOKEN,
                    repo: env.GITHUB_REPO || GITHUB_DISPATCH_CONFIG.defaultRepo,
                    ref: env.GITHUB_REF || GITHUB_DISPATCH_CONFIG.defaultRef,
                    lastDispatch
                },
                configuration: {
                    kv: !!env.KV,
                    yahooProxy: !!env.YAHOO_PROXY,
                    vapidPublicKey: !!env.VAPID_PUBLIC_KEY,
                    vapidPrivateKey: !!env.VAPID_PRIVATE_KEY,
                    adminToken: !!env.ADMIN_TOKEN,
                    githubToken: !!env.GITHUB_TOKEN
                },
                activeCooldowns: Object.fromEntries(
                    Object.entries(cooldowns).filter(([, v]) => v)
                ),
                allCooldowns: cooldowns
            }, null, 2), {
                headers: { ...corsHeaders, 'Content-Type': 'application/json' }
            });
        } catch (e) {
            return new Response(JSON.stringify({ error: e.message }), {
                status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
            });
        }
    },

    // ================================================================
    // ⑧ GitHub Actions 定時ディスパッチャー（CPU < 1ms・KV重複ガード付き）
    // ================================================================
    getJstParts(now = new Date()) {
        const jst = new Date(now.getTime() + 9 * 60 * 60 * 1000);
        const year = jst.getUTCFullYear();
        const month = jst.getUTCMonth() + 1;
        const day = jst.getUTCDate();
        const weekday = jst.getUTCDay();
        const hour = jst.getUTCHours();
        const minute = jst.getUTCMinutes();
        const pad = n => String(n).padStart(2, '0');
        return {
            year,
            month,
            day,
            weekday,
            hour,
            minute,
            dateKey: `${year}-${pad(month)}-${pad(day)}`,
            hourKey: `${year}-${pad(month)}-${pad(day)}T${pad(hour)}`
        };
    },

    selectDueGitHubJobs(jstParts) {
        const due = [];
        for (const job of GITHUB_DISPATCH_CONFIG.jobs) {
            if (Array.isArray(job.daysOfMonth) && !job.daysOfMonth.includes(jstParts.day)) {
                continue;
            }
            if (Array.isArray(job.weekdays) && !job.weekdays.includes(jstParts.weekday)) {
                continue;
            }
            if (Array.isArray(job.hours) && !job.hours.includes(jstParts.hour)) {
                continue;
            }
            const windowEnd = job.minuteStart + (job.minuteWindow || 1);
            if (jstParts.minute < job.minuteStart || jstParts.minute >= windowEnd) {
                continue;
            }
            due.push({
                job,
                slotKey: `gh_dispatch:${job.id}:${jstParts.hourKey}`
            });
        }
        return due;
    },

    async dispatchGitHubWorkflow(env, job, { slotKey = null, manual = false } = {}) {
        if (!env?.GITHUB_TOKEN) {
            return { jobId: job.id, ok: false, skipped: 'missing_token' };
        }

        if (!manual && slotKey && env.KV) {
            const existing = await env.KV.get(slotKey);
            if (existing) {
                return { jobId: job.id, ok: true, skipped: 'already_dispatched', slotKey };
            }
        }

        const repo = env.GITHUB_REPO || GITHUB_DISPATCH_CONFIG.defaultRepo;
        const ref = env.GITHUB_REF || GITHUB_DISPATCH_CONFIG.defaultRef;
        const endpoint = `https://api.github.com/repos/${repo}/actions/workflows/${encodeURIComponent(job.workflow)}/dispatches`;

        const payload = { ref };
        if (job.inputs && Object.keys(job.inputs).length > 0) {
            payload.inputs = job.inputs;
        }

        const fetchOptions = {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${env.GITHUB_TOKEN}`,
                'Accept': 'application/vnd.github+json',
                'X-GitHub-Api-Version': GITHUB_DISPATCH_CONFIG.apiVersion,
                'Content-Type': 'application/json',
                'User-Agent': 'temperature-dashboard-scheduler'
            },
            body: JSON.stringify(payload)
        };
        if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
            fetchOptions.signal = AbortSignal.timeout(GITHUB_DISPATCH_CONFIG.timeoutMs);
        }

        const dispatchedAt = new Date().toISOString();
        let status = 0;
        let ok = false;
        let errorMessage = null;

        try {
            const response = await fetch(endpoint, fetchOptions);
            status = response.status;
            ok = response.ok;
            if (!ok) {
                const detail = typeof response.text === 'function'
                    ? (await response.text()).slice(0, 200)
                    : '';
                errorMessage = `GitHub HTTP ${status}${detail ? `: ${detail}` : ''}`;
            }
        } catch (err) {
            errorMessage = err?.message || String(err);
        }

        if (ok && !manual && slotKey && env.KV) {
            await env.KV.put(slotKey, dispatchedAt, {
                expirationTtl: job.slotTtlSeconds || 7200
            });
        }

        const record = {
            dispatchedAt,
            jobId: job.id,
            workflow: job.workflow,
            inputs: job.inputs || {},
            manual,
            status,
            ok,
            error: errorMessage
        };

        if (env.KV) {
            try {
                await env.KV.put('gh_dispatch_status', JSON.stringify(record), {
                    expirationTtl: 604800
                });
            } catch (err) {
                console.error('[GitHubDispatch] Failed to save status:', err?.message || err);
            }
        }

        return record;
    },

    async runScheduledGitHubDispatches(env, now = new Date()) {
        if (!env?.GITHUB_TOKEN) return [];
        const jstParts = this.getJstParts(now);
        const dueJobs = this.selectDueGitHubJobs(jstParts);
        if (dueJobs.length === 0) return [];

        const results = [];
        for (const { job, slotKey } of dueJobs) {
            const result = await this.dispatchGitHubWorkflow(env, job, { slotKey, manual: false });
            results.push(result);
        }
        return results;
    },

    async sendTestDispatch(request, env, corsHeaders) {
        if (!env?.GITHUB_TOKEN) {
            return new Response(JSON.stringify({
                error: 'GITHUB_TOKEN is not configured'
            }), {
                status: 503,
                headers: { ...corsHeaders, 'Content-Type': 'application/json' }
            });
        }

        const url = new URL(request.url);
        const jobId = url.searchParams.get('job') || 'ai_update';
        const job = GITHUB_DISPATCH_CONFIG.jobs.find(item => item.id === jobId);
        if (!job) {
            return new Response(JSON.stringify({
                error: `Unknown job: ${jobId}`,
                availableJobs: GITHUB_DISPATCH_CONFIG.jobs.map(item => item.id)
            }), {
                status: 400,
                headers: { ...corsHeaders, 'Content-Type': 'application/json' }
            });
        }

        const result = await this.dispatchGitHubWorkflow(env, job, { manual: true });
        return new Response(JSON.stringify(result, null, 2), {
            status: result.ok ? 200 : 502,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
    }
};

