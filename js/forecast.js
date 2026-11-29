// =====================================================
// forecast.js - 気象庁の府県予報 + Yahoo短時間降水予報
// =====================================================

const FORECAST_AREA_CODE = '130010';
const FORECAST_MAX_PERIODS = 3;

function parseForecastDate(value) {
    if (!value) return null;
    const text = String(value);
    if (/^\d{12}$/.test(text)) {
        return new Date(
            Number(text.slice(0, 4)),
            Number(text.slice(4, 6)) - 1,
            Number(text.slice(6, 8)),
            Number(text.slice(8, 10)),
            Number(text.slice(10, 12))
        );
    }
    const parsed = new Date(text);
    return Number.isFinite(parsed.getTime()) ? parsed : null;
}

function normalizeJmaForecastText(value) {
    return String(value || '')
        .replace(/[　\s]+/g, ' ')
        .replace(/\s+([、。])/g, '$1')
        .trim();
}

function findJmaArea(timeSeries, fieldName) {
    for (const series of timeSeries || []) {
        const area = (series.areas || []).find(item => item.area?.code === FORECAST_AREA_CODE);
        if (area && Array.isArray(area[fieldName])) {
            return { timeDefines: series.timeDefines || [], area };
        }
    }
    return null;
}

function jmaWeatherEmoji(code) {
    const value = Number(code);
    if (!Number.isFinite(value)) return '🌤️';
    if (value >= 400) return '🌨️';
    if (value >= 300) return '🌧️';
    if (value >= 200) return '☁️';
    if ([102, 112, 115].includes(value)) return '🌦️';
    return '☀️';
}

function parseJmaForecastPayload(payload, now = new Date()) {
    const report = Array.isArray(payload) ? payload[0] : null;
    if (!report) return null;

    const weatherSeries = findJmaArea(report.timeSeries, 'weathers');
    const popSeries = findJmaArea(report.timeSeries, 'pops');
    if (!weatherSeries && !popSeries) return null;

    let weatherText = '';
    let weatherCode = null;
    if (weatherSeries) {
        const weatherStarts = weatherSeries.timeDefines.map(parseForecastDate);
        let weatherIndex = weatherStarts.findIndex((start, index) => {
            const next = weatherStarts[index + 1];
            return start && start <= now && (!next || now < next);
        });
        if (weatherIndex < 0) weatherIndex = 0;
        weatherText = normalizeJmaForecastText(weatherSeries.area.weathers[weatherIndex]);

        const codeSeries = findJmaArea(report.timeSeries, 'weatherCodes');
        weatherCode = codeSeries?.area.weatherCodes?.[weatherIndex] || null;
    }

    const periods = [];
    if (popSeries) {
        popSeries.timeDefines.forEach((value, index) => {
            const start = parseForecastDate(value);
            if (!start) return;
            const end = new Date(start.getTime() + 6 * 60 * 60 * 1000);
            if (end <= now || start.getTime() > now.getTime() + 24 * 60 * 60 * 1000) return;
            const probability = Number(popSeries.area.pops[index]);
            if (!Number.isFinite(probability)) return;
            periods.push({ start, end, probability });
        });
    }

    return {
        reportTime: parseForecastDate(report.reportDatetime),
        weatherText,
        weatherCode,
        weatherEmoji: jmaWeatherEmoji(weatherCode),
        periods: periods.slice(0, FORECAST_MAX_PERIODS)
    };
}

function sampleYahooForecast(payload) {
    const items = Array.isArray(payload?.data) ? payload.data : [];
    const observations = items.filter(item => item.type === 'observation');
    const forecasts = items.filter(item => item.type === 'forecast');
    const latest = observations[observations.length - 1] || null;
    const baseTime = parseForecastDate(latest?.datetime) || new Date();
    const targets = [0, 20, 40, 60];

    return {
        updatedAt: parseForecastDate(payload?.updated_at),
        points: targets.map(minutes => {
            if (minutes === 0) {
                return { minutes, rainfall: Number(latest?.rainfall) || 0 };
            }
            const targetMs = baseTime.getTime() + minutes * 60 * 1000;
            let nearest = null;
            let nearestDiff = Infinity;
            forecasts.forEach(item => {
                const time = parseForecastDate(item.datetime);
                if (!time) return;
                const diff = Math.abs(time.getTime() - targetMs);
                if (diff < nearestDiff) {
                    nearest = item;
                    nearestDiff = diff;
                }
            });
            return {
                minutes,
                rainfall: nearest && nearestDiff <= 10 * 60 * 1000
                    ? Number(nearest.rainfall) || 0
                    : null
            };
        })
    };
}

function renderJmaForecast() {
    // Forecast brief panel is currently retired; skip DOM work when absent
    const section = typeof document !== 'undefined' ? document.getElementById('forecastBrief') : null;
    if (!section || !jmaForecastData) return;
    section.hidden = false;
}

function renderYahooForecast() {
    const section = typeof document !== 'undefined' ? document.getElementById('forecastBrief') : null;
    if (!section || !yahooPrecipData) return;
    section.hidden = false;
}

function applyJmaForecastToWeatherData() {
    if (!weatherData || !jmaForecastData?.periods?.length) return;
    const probabilities = jmaForecastData.periods.map(period => period.probability);
    weatherData.precipProb = probabilities[0];
    weatherData.maxFuturePrecipProb = Math.max(...probabilities);
    weatherData.precipProbabilitySource = 'jma';
}

async function loadJmaForecast(forceFresh = false) {
    try {
        const cached = forceFresh ? null : (typeof getFromCache === 'function' ? getFromCache('forecast') : null);
        const payload = cached || await fetch(JMA_FORECAST_URL).then(response => {
            if (!response.ok) throw new Error(`JMA forecast HTTP ${response.status}`);
            return response.json();
        });
        if (!cached && typeof setToCache === 'function') setToCache('forecast', payload);
        jmaForecastData = parseJmaForecastPayload(payload);
        applyJmaForecastToWeatherData();
        renderJmaForecast();
        if (weatherData && typeof updateUI === 'function') updateUI();
    } catch (error) {
        console.log('JMA forecast unavailable:', error.message);
    }
}

function updateYahooForecastBrief(payload) {
    yahooPrecipData = sampleYahooForecast(payload);
    renderYahooForecast();
}

window.parseJmaForecastPayload = parseJmaForecastPayload;
window.sampleYahooForecast = sampleYahooForecast;
window.applyJmaForecastToWeatherData = applyJmaForecastToWeatherData;
window.updateYahooForecastBrief = updateYahooForecastBrief;

if (typeof document !== 'undefined') loadJmaForecast();
