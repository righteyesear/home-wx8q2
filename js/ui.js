// =====================================================
// ui.js - UI更新・JMA警報正規化・体感温度計算
// =====================================================

function updateDataAnalysis() {
    const now = new Date();
    const last24h = new Date(now.getTime() - 24 * 60 * 60 * 1000);

    if (recentData.length > 0) {
        const last24hData = recentData.filter(d => d.date >= last24h);
        if (last24hData.length > 0) {
            const temps = last24hData.map(d => d.temperature);
            const highEl = document.getElementById('last24hHigh');
            const lowEl = document.getElementById('last24hLow');
            if (highEl) highEl.textContent = Math.max(...temps).toFixed(1);
            if (lowEl) lowEl.textContent = Math.min(...temps).toFixed(1);
        }
    }

    if (weeklyData.length > 0) {
        const thisWeekStart = new Date(now);
        const dayOfWeek = thisWeekStart.getDay();
        const diffToMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
        thisWeekStart.setDate(thisWeekStart.getDate() - diffToMonday);
        thisWeekStart.setHours(0, 0, 0, 0);

        const lastWeekStart = new Date(thisWeekStart);
        lastWeekStart.setDate(lastWeekStart.getDate() - 7);

        const thisWeekData = weeklyData.filter(d => d.date >= thisWeekStart);
        const lastWeekData = weeklyData.filter(d => d.date >= lastWeekStart && d.date < thisWeekStart);

        if (thisWeekData.length > 0) {
            const thisWeekAvg = thisWeekData.reduce((sum, d) => sum + d.temperature, 0) / thisWeekData.length;
            const weekAvgEl = document.getElementById('weekAvg');
            if (weekAvgEl) weekAvgEl.textContent = thisWeekAvg.toFixed(1);

            if (lastWeekData.length > 0) {
                const lastWeekAvg = lastWeekData.reduce((sum, d) => sum + d.temperature, 0) / lastWeekData.length;
                const diff = thisWeekAvg - lastWeekAvg;
                const diffEl = document.getElementById('weekDiffValue');
                if (diffEl) {
                    const sign = diff >= 0 ? '+' : '';
                    diffEl.textContent = `${sign}${diff.toFixed(1)}℃`;
                    if (diffEl.parentElement) {
                        if (diffEl.parentElement.dataset) {
                            diffEl.parentElement.dataset.tone = diff >= 0 ? 'warm' : 'cool';
                        }
                        if (diffEl.parentElement.style) {
                            diffEl.parentElement.style.color = '';
                        }
                    }
                }
            }
        }
    }
}

// 2026-05-29以降の気象警報・注意報コード
const JMA_WARNING_DEFINITIONS = {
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

const JMA_ACTIVE_STATUSES = new Set([
    '発表',
    '継続',
    '特別警報から危険警報',
    '特別警報から警報',
    '特別警報から注意報',
    '危険警報から警報',
    '危険警報から注意報',
    '警報から注意報'
]);

function normalizeJmaAlerts(data, areaCode = '1312200') {
    if (!Array.isArray(data)) {
        throw new Error('Unexpected JMA warning response schema');
    }

    const latestById = new Map();
    for (const report of data) {
        const dataTypeCode = report.dataTypeCode || '';
        const definitions = JMA_WARNING_DEFINITIONS[dataTypeCode] || {};
        const class20Items = report.warning?.class20Items || [];

        for (const area of class20Items) {
            if (area.areaCode !== areaCode) continue;

            for (const kind of (area.kinds || [])) {
                const code = kind.code?.toString().padStart(2, '0') || '';
                if (!code) continue;

                const definition = definitions[code] || {
                    name: `気象警報等（${dataTypeCode}/${code}）`,
                    level: 0
                };
                const id = `${dataTypeCode}:${code}`;
                const candidate = {
                    id,
                    dataTypeCode,
                    code,
                    name: definition.name,
                    level: definition.level,
                    status: kind.status,
                    reportDatetime: report.reportDatetime || null,
                    controlDatetime: report.controlDatetime || null
                };
                const existing = latestById.get(id);
                const candidateTime = Date.parse(candidate.reportDatetime || candidate.controlDatetime || '') || 0;
                const existingTime = Date.parse(existing?.reportDatetime || existing?.controlDatetime || '') || 0;
                if (!existing || candidateTime >= existingTime) latestById.set(id, candidate);
            }
        }
    }

    return [...latestById.values()]
        .filter(alert => JMA_ACTIVE_STATUSES.has(alert.status))
        .sort((a, b) => b.level - a.level || a.id.localeCompare(b.id));
}

function selectLatestJmaReportTime(alerts) {
    let latest = null;
    let latestTimestamp = -Infinity;
    for (const alert of (alerts || [])) {
        const value = alert.reportDatetime || alert.controlDatetime;
        const timestamp = Date.parse(value || '');
        if (Number.isFinite(timestamp) && timestamp > latestTimestamp) {
            latest = value;
            latestTimestamp = timestamp;
        }
    }
    return latest;
}

function formatJmaReportTime(value) {
    const timestamp = Date.parse(value || '');
    if (!Number.isFinite(timestamp)) return '';
    const parts = Object.fromEntries(
        new Intl.DateTimeFormat('ja-JP', {
            timeZone: 'Asia/Tokyo',
            month: 'numeric',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
            hourCycle: 'h23',
        }).formatToParts(new Date(timestamp)).map(part => [part.type, part.value])
    );
    return `${parts.month}/${parts.day} ${parts.hour}:${parts.minute}発表`;
}

async function fetchAlerts() {
    try {
        const response = await fetch('https://www.jma.go.jp/bosai/warning/data/r8/130000.json', {
            cache: 'no-store'
        });
        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }
        const data = await response.json();
        const areaWarnings = normalizeJmaAlerts(data, '1312200');
        const reportTime = selectLatestJmaReportTime(areaWarnings);

        currentAlerts = areaWarnings;
        updateAlertBanner(areaWarnings, reportTime);
    } catch (e) {
        console.error('JMA Alert API unavailable:', e.message);
        if (!currentAlerts || currentAlerts.length === 0) {
            const banner = document.getElementById('alertBanner');
            if (banner) banner.style.display = 'none';
        }
    }
}

function updateAlertBanner(alerts, reportTime = null) {
    const banner = document.getElementById('alertBanner');
    const alertText = document.getElementById('alertText');
    if (!banner || !alertText) return;

    if (!alerts || alerts.length === 0) {
        banner.style.display = 'none';
        return;
    }

    const isLevel5 = a => a.name?.includes('レベル5') || a.name?.includes('特別警報') || a.name?.includes('氾濫特別警報');
    const isLevel4 = a => a.name?.includes('レベル4') || a.name?.includes('危険警報');
    const isLevel3 = a => a.name?.includes('レベル3') || (a.name?.includes('警報') && !a.name?.includes('特別') && !a.name?.includes('危険'));
    const isLevel2 = a => a.name?.includes('レベル2') || a.name?.includes('注意報');

    let targetAlerts = [...alerts];
    const hasLevel3OrAbove = alerts.some(a => isLevel5(a) || isLevel4(a) || isLevel3(a));
    if (alerts.length > 1 && hasLevel3OrAbove) {
        targetAlerts = alerts.filter(a => isLevel5(a) || isLevel4(a) || isLevel3(a));
        if (targetAlerts.length === 0) targetAlerts = [...alerts];
    }

    const level5Alerts = targetAlerts.filter(isLevel5);
    const level4Alerts = targetAlerts.filter(isLevel4);
    const level3Alerts = targetAlerts.filter(isLevel3);
    const level2Alerts = targetAlerts.filter(isLevel2);
    const otherAlerts = targetAlerts.filter(a => !isLevel5(a) && !isLevel4(a) && !isLevel3(a) && !isLevel2(a));

    const getGroupContent = (group, prefix) => {
        if (group.length === 0) return null;
        return group.map(a => String(a.name || '').replace(new RegExp(`^${prefix}\\s*`), '')).join('・');
    };

    const alertParts = [];
    if (level5Alerts.length > 0) alertParts.push({ prefix: 'レベル5', content: getGroupContent(level5Alerts, 'レベル5') });
    if (level4Alerts.length > 0) alertParts.push({ prefix: 'レベル4', content: getGroupContent(level4Alerts, 'レベル4') });
    if (level3Alerts.length > 0) alertParts.push({ prefix: 'レベル3', content: getGroupContent(level3Alerts, 'レベル3') });
    if (level2Alerts.length > 0) alertParts.push({ prefix: 'レベル2', content: getGroupContent(level2Alerts, 'レベル2') });
    if (otherAlerts.length > 0) alertParts.push({ prefix: '', content: otherAlerts.map(a => a.name).join('・') });

    let className = 'alert-warning';
    if (level5Alerts.length > 0) className = 'alert-level5';
    else if (level4Alerts.length > 0) className = 'alert-level4';
    else if (level3Alerts.length > 0) className = 'alert-level3';
    else if (level2Alerts.length > 0) className = 'alert-level2';

    const timeStr = formatJmaReportTime(reportTime);
    const escapeHtml = s => String(s || '')
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

    let htmlContent = `<span class="alert-meta"><span class="alert-location">葛飾区</span>`;
    if (timeStr) htmlContent += `<span class="alert-time">${escapeHtml(timeStr)}</span>`;
    htmlContent += `</span><span class="alert-groups">`;
    alertParts.forEach((part, index) => {
        if (index > 0) htmlContent += `<span class="alert-group-separator"> / </span>`;
        htmlContent += `<span class="alert-group-item">`;
        if (part.prefix) htmlContent += `<span class="alert-level-label">${escapeHtml(part.prefix)}</span>`;
        htmlContent += `<span class="alert-level-content">${escapeHtml(part.content)}</span></span>`;
    });
    htmlContent += `</span>`;

    // Keep the Lucide SVG inside .alert-icon intact (never overwrite with emoji)
    alertText.innerHTML = htmlContent;
    banner.className = `alert-banner ${className}`;
    banner.style.display = 'flex';
}

function getComfortLevel(temp) {
    if (temp >= 35) return { text: '猛暑', class: 'hot' };
    if (temp >= 28) return { text: '暑い', class: 'warm' };
    if (temp >= 18) return { text: '快適', class: 'comfort' };
    if (temp >= 10) return { text: '涼しい', class: 'cool' };
    return { text: '寒い', class: 'cold' };
}

function updateTempTheme(temp) {
    const minTemp = -10;
    const maxTemp = 40;
    const clampedTemp = Math.max(minTemp, Math.min(maxTemp, temp));
    const hue = 220 - ((clampedTemp - minTemp) / (maxTemp - minTemp)) * 220;
    document.documentElement.style.setProperty('--temp-hue', Math.round(hue));
}

if (typeof calculateDewPointC !== 'function') {
    function calculateDewPointC(temp, humidity) {
        const t = Number(temp);
        const rh = Math.max(1, Math.min(100, Number(humidity) || 0));
        if (!Number.isFinite(t)) return null;
        const a = 17.625;
        const b = 243.04;
        const gamma = Math.log(rh / 100) + (a * t) / (b + t);
        return (b * gamma) / (a - gamma);
    }
}

function setMetricText(id, text) {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
}

function updateUI() {
    if (summaryData.currentTemp === undefined || summaryData.currentTemp === null || Number.isNaN(summaryData.currentTemp)) return;

    const temp = summaryData.currentTemp;
    const hum = summaryData.currentHumidity ?? 0;

    setMetricText('currentTemp', temp.toFixed(1));
    setMetricText('currentHumidity', String(Math.round(hum)));
    if (summaryData.todayHigh != null && !Number.isNaN(summaryData.todayHigh)) {
        setMetricText('todayHigh', summaryData.todayHigh.toFixed(1));
    }
    if (summaryData.todayLow != null && !Number.isNaN(summaryData.todayLow)) {
        setMetricText('todayLow', summaryData.todayLow.toFixed(1));
    }
    if (summaryData.yearHigh != null && !Number.isNaN(summaryData.yearHigh)) {
        setMetricText('yearHigh', summaryData.yearHigh.toFixed(1));
    }
    if (summaryData.yearLow != null && !Number.isNaN(summaryData.yearLow)) {
        setMetricText('yearLow', summaryData.yearLow.toFixed(1));
    }
    if (summaryData.dataCount) {
        setMetricText('dataCount', summaryData.dataCount.toLocaleString() + ' 件');
    }

    const dewPointEl = document.getElementById('dewPointBadge');
    if (dewPointEl) {
        const dp = calculateDewPointC(temp, hum);
        if (dp !== null) {
            dewPointEl.textContent = `露点 ${dp.toFixed(1)}℃`;
        }
    }

    if (typeof updateSunAndPressureUI === 'function' && weatherData) {
        updateSunAndPressureUI(
            weatherData.sunrise,
            weatherData.sunset,
            weatherData.surfacePressure ?? weatherData.pressureMsl
        );
    }

    updateWindDirectionUI(
        weatherData?.windDirection,
        weatherData?.windSpeed
    );

    // Feels-like temperature (semantic data-tone instead of inline color/textShadow)
    const feelsLikeEl = document.getElementById('feelsLike');
    const fl = calculateFeelsLike(temp, summaryData.currentHumidity, weatherData?.windSpeed || 0);
    if (feelsLikeEl) {
        feelsLikeEl.textContent = fl.toFixed(1);
        const flParent = feelsLikeEl.closest('.stat-value');
        if (flParent) {
            const tone = fl >= 35 ? 'hot' : fl >= 28 ? 'warm' : fl >= 18 ? 'comfort' : fl >= 10 ? 'cool' : 'cold';
            if (flParent.dataset) flParent.dataset.tone = tone;
            if (flParent.style) {
                flParent.style.color = '';
                flParent.style.textShadow = '';
            }
        }
    }

    // UV index (clean semantic tone, zero card opacity dimming)
    const uvIndexEl = document.getElementById('uvIndex');
    const uvBadge = document.getElementById('uvBadge');
    const hour = typeof getJstNowParts === 'function' ? getJstNowParts().hour : new Date().getHours();

    if (uvIndexEl) {
        const uvParent = uvIndexEl.closest('.stat-value');
        if (weatherData?.uvIndex != null && (hour >= 6 && hour <= 19)) {
            const uv = weatherData.uvIndex;
            uvIndexEl.textContent = uv.toFixed(1);
            const uvLevel = getUvLevel(uv);
            if (uvBadge) {
                uvBadge.textContent = uvLevel.text;
                uvBadge.className = `stat-sub-meta uv-badge ${uvLevel.class}`;
            }
            if (uvParent) {
                const tone = uv >= 11 ? 'extreme' : uv >= 8 ? 'hot' : uv >= 6 ? 'warm' : uv >= 3 ? 'warm' : 'comfort';
                if (uvParent.dataset) uvParent.dataset.tone = tone;
                if (uvParent.style) { uvParent.style.color = ''; uvParent.style.textShadow = ''; }
            }
        } else {
            uvIndexEl.textContent = '--';
            if (uvBadge) {
                uvBadge.textContent = '夜間';
                uvBadge.className = 'stat-sub-meta uv-badge uv-low';
            }
            if (uvParent) {
                if (uvParent.dataset) uvParent.dataset.tone = 'muted';
                if (uvParent.style) { uvParent.style.color = ''; uvParent.style.textShadow = ''; }
            }
        }
    }

    const comfort = getComfortLevel(temp);
    const badge = document.getElementById('comfortBadge');
    if (badge) {
        badge.textContent = comfort.text;
        badge.className = `comfort-badge show ${comfort.class}`;
    }

    updateTempTheme(temp);
    updateGreeting(temp, summaryData.currentHumidity);
}

// Reference apparent temperature (Steadman AT + Environment Canada Wind Chill)
function calculateFeelsLike(temp, humidity, windSpeed) {
    const airTemp = Number(temp);
    if (!Number.isFinite(airTemp)) return NaN;
    const rh = Math.max(0, Math.min(100, Number(humidity) || 0));
    const wind10m = Math.max(0, Number(windSpeed) || 0);
    const estimatedLocalWind = Math.min(wind10m * 0.6, 12);

    const vaporPressure = (rh / 100) * 6.105
        * Math.exp((17.27 * airTemp) / (237.7 + airTemp));

    const windChill = (value, wind) => {
        const windKmh = wind * 3.6;
        if (value > 10 || windKmh < 5) return value;
        return 13.12 + 0.6215 * value - 11.37 * Math.pow(windKmh, 0.16)
            + 0.3965 * value * Math.pow(windKmh, 0.16);
    };

    if (airTemp <= 10) return windChill(airTemp, wind10m);

    const apparent = airTemp + 0.33 * vaporPressure
        - 0.70 * estimatedLocalWind - 4.0;

    if (airTemp < 14) {
        const coldEdge = windChill(10, wind10m) + (airTemp - 10);
        const ratio = (airTemp - 10) / 4;
        return coldEdge + (apparent - coldEdge) * ratio;
    }

    const lowerBound = airTemp >= 27 ? airTemp - 8 : airTemp - 10;
    const upperBound = airTemp >= 27 ? airTemp + 15 : airTemp + 10;
    return Math.max(lowerBound, Math.min(upperBound, apparent));
}

function getUvLevel(uv) {
    if (uv >= 11) return { text: '極端', class: 'uv-extreme' };
    if (uv >= 8) return { text: '非常に強い', class: 'uv-very-high' };
    if (uv >= 6) return { text: '強い', class: 'uv-high' };
    if (uv >= 3) return { text: '中程度', class: 'uv-moderate' };
    return { text: '弱い', class: 'uv-low' };
}

const WIND_CALM_THRESHOLD_MS = 0.3;
const WIND_DIRECTIONS_16 = [
    '北', '北北東', '北東', '東北東',
    '東', '東南東', '南東', '南南東',
    '南', '南南西', '南西', '西南西',
    '西', '西北西', '北西', '北北西'
];

function formatWindDirection(degrees, windSpeed = null) {
    const speed = windSpeed === null || windSpeed === undefined || windSpeed === ''
        ? null
        : Number(windSpeed);
    const hasValidSpeed = speed !== null && Number.isFinite(speed);
    const parsedDeg = degrees === null || degrees === undefined || degrees === ''
        ? NaN
        : Number(degrees);

    if (hasValidSpeed && speed < WIND_CALM_THRESHOLD_MS) {
        return {
            isCalm: true,
            label: '静穏',
            fromDegrees: Number.isFinite(parsedDeg)
                ? Math.round(((parsedDeg % 360) + 360) % 360) % 360
                : null,
            arrowDegrees: 0,
            title: '静穏（ほぼ無風）',
            ariaLabel: '風向 静穏（ほぼ無風）'
        };
    }

    if (!Number.isFinite(parsedDeg)) return null;

    const normalized = ((parsedDeg % 360) + 360) % 360;
    const roundedDeg = Math.round(normalized) % 360;
    const index = Math.round(normalized / 22.5) % 16;
    const label = WIND_DIRECTIONS_16[index];
    const oppositeLabel = WIND_DIRECTIONS_16[(index + 8) % 16];
    // 気象アプリ標準: 矢印は風が流れていく向き（吹いてくる方角の +180°）を指す
    const arrowDegrees = (normalized + 180) % 360;

    return {
        isCalm: false,
        label,
        fromDegrees: roundedDeg,
        arrowDegrees,
        title: `${label}の風（${roundedDeg}°・${label}から${oppositeLabel}へ）`,
        ariaLabel: `風向 ${label}（${roundedDeg}度）`
    };
}

function updateWindDirectionUI(degrees, windSpeed = null) {
    if (typeof document === 'undefined') return;
    const badge = document.getElementById('windDirectionBadge');
    const textEl = document.getElementById('windDirectionText');
    const arrowEl = document.getElementById('windDirectionArrow');
    if (!badge || !textEl) return;

    const info = formatWindDirection(degrees, windSpeed);
    if (!info) {
        badge.hidden = true;
        textEl.textContent = '';
        if (badge.dataset) delete badge.dataset.calm;
        badge.removeAttribute?.('title');
        badge.removeAttribute?.('aria-label');
        return;
    }

    badge.hidden = false;
    textEl.textContent = info.label;
    if (badge.dataset) {
        if (info.isCalm) badge.dataset.calm = 'true';
        else delete badge.dataset.calm;
    }
    badge.setAttribute?.('title', info.title);
    badge.setAttribute?.('aria-label', info.ariaLabel);

    if (arrowEl?.style?.setProperty) {
        arrowEl.style.setProperty('--wind-arrow-deg', `${info.arrowDegrees.toFixed(1)}deg`);
    }
}
