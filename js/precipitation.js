// =====================================================
// precipitation.js - 降水判定・60分ナウキャスト（ライト/ダーク両対応）
// =====================================================

function getPrecipitationType(hourIndex = null) {
    const wc = weatherData?.weatherCode ?? 0;
    const openMeteoTemp = weatherData?.groundTemp ?? null;
    const localSensorTemp = recentData?.length > 0 ? recentData[recentData.length - 1]?.temperature : null;

    let groundTemp = openMeteoTemp;
    if (localSensorTemp !== null && openMeteoTemp !== null) {
        groundTemp = Math.min(openMeteoTemp, localSensorTemp);
    } else if (localSensorTemp !== null) {
        groundTemp = localSensorTemp;
    }

    let temp850, temp925, wetBulb, freezingLevel;
    if (hourIndex !== null && weatherData?.hourlyTemp850hPa) {
        temp850 = weatherData.hourlyTemp850hPa[hourIndex] ?? null;
        temp925 = weatherData.hourlyTemp925hPa?.[hourIndex] ?? null;
        wetBulb = weatherData.hourlyWetBulb?.[hourIndex] ?? null;
        freezingLevel = weatherData.hourlyFreezingLevel?.[hourIndex] ?? null;
    } else {
        temp850 = weatherData?.temp850hPa ?? null;
        temp925 = weatherData?.temp925hPa ?? null;
        wetBulb = weatherData?.wetBulbTemp ?? null;
        freezingLevel = weatherData?.freezingLevelHeight ?? null;
    }

    if ((wc >= 71 && wc <= 77) || (wc >= 85 && wc <= 86)) return 'snow';
    if (weatherData?.currentSnowfall > 0) return 'snow';

    let snowScore = 0;
    if (wetBulb !== null) {
        if (wetBulb <= 0) snowScore += 3;
        else if (wetBulb <= 1) snowScore += 2;
        else if (wetBulb <= 2) snowScore += 1;
    }
    if (freezingLevel !== null) {
        if (freezingLevel <= 200) snowScore += 3;
        else if (freezingLevel <= 500) snowScore += 2;
        else if (freezingLevel <= 800) snowScore += 1;
    }
    if (temp850 !== null) {
        if (temp850 <= -6) snowScore += 3;
        else if (temp850 <= -4) snowScore += 2;
        else if (temp850 <= -2) snowScore += 1;
    }
    if (temp925 !== null) {
        if (temp925 <= -3) snowScore += 2;
        else if (temp925 <= -1) snowScore += 1;
        else if (temp925 <= 1) snowScore += 0.5;
    }
    if (groundTemp !== null) {
        if (groundTemp <= 0) snowScore += 3;
        else if (groundTemp <= 1.5) snowScore += 2;
        else if (groundTemp <= 3) snowScore += 1;
        else if (groundTemp <= 4) snowScore += 0.5;
    }

    if (groundTemp !== null && groundTemp <= 1.5 && snowScore >= 2) return 'snow';
    if (snowScore >= 6 && groundTemp !== null && groundTemp <= 3) return 'snow';
    if (snowScore >= 3) return 'sleet';
    if (freezingLevel !== null && freezingLevel <= 800 && groundTemp !== null && groundTemp <= 4) return 'sleet';
    if (temp850 !== null && temp850 <= -3 && groundTemp !== null && groundTemp <= 4) return 'sleet';
    return 'rain';
}

let actualPrecipState = {
    observationAvailable: false,
    isRaining: false,
    rainfall: 0,
    precipType: 'rain',
    consecutiveMinutes: 0,
    hasForecastPrecip: false,
    forecastPrecipType: 'rain'
};

let lastWeatherOverride = {
    icon: null,
    condition: null,
    precipType: null,
    timestamp: 0,
    noRainMinutes: 0
};

function parseYahooDatetime(value) {
    const s = String(value || '');
    if (/^\d{12}$/.test(s)) {
        return new Date(`${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}T${s.slice(8, 10)}:${s.slice(10, 12)}:00+09:00`);
    }
    const d = new Date(s);
    return Number.isFinite(d.getTime()) ? d : null;
}

function updateActualPrecipState(precipData) {
    if (!precipData || precipData.length === 0) {
        actualPrecipState.observationAvailable = false;
        actualPrecipState.isRaining = false;
        actualPrecipState.rainfall = 0;
        actualPrecipState.consecutiveMinutes = 0;
        actualPrecipState.hasForecastPrecip = false;
        actualPrecipState.forecastPrecipType = 'rain';
        return;
    }

    const observations = precipData.filter(d => d.type === 'observation');
    const latestObs = observations[observations.length - 1] || null;

    if (observations.length === 0) {
        actualPrecipState.observationAvailable = false;
        actualPrecipState.isRaining = false;
        actualPrecipState.rainfall = 0;
        actualPrecipState.consecutiveMinutes = 0;
    } else {
        actualPrecipState.observationAvailable = true;
        actualPrecipState.rainfall = latestObs.rainfall;
        actualPrecipState.isRaining = latestObs.rainfall > 0;

        let consecutiveCount = 0;
        for (let i = observations.length - 1; i >= 0; i--) {
            if (observations[i].rainfall > 0) consecutiveCount++;
            else break;
        }
        actualPrecipState.consecutiveMinutes = consecutiveCount * 5;
    }

    actualPrecipState.precipType = getPrecipitationType();

    // 5分刻み（1時間=12点）・10分刻み双方に対応：datetime基準で60分先まで判定
    const forecasts = precipData.filter(d => d.type === 'forecast');
    const baseMs = parseYahooDatetime(latestObs?.datetime)?.getTime() ?? Date.now();
    const next1HourForecasts = forecasts.filter((item, idx) => {
        const dt = parseYahooDatetime(item.datetime);
        if (dt) {
            const diffMin = (dt.getTime() - baseMs) / 60000;
            return diffMin > 0 && diffMin <= 65;
        }
        return idx < 12;
    });

    const hasForecast = next1HourForecasts.some(d => d.rainfall > 0);
    actualPrecipState.hasForecastPrecip = hasForecast;

    if (hasForecast) {
        const currentHour = new Date().getHours();
        const firstPrecipForecast = next1HourForecasts.find(d => d.rainfall > 0);
        if (firstPrecipForecast) {
            const hourIndex = resolvePrecipHourIndex(firstPrecipForecast, currentHour);
            actualPrecipState.forecastPrecipType = getPrecipitationType(hourIndex);
        }
    } else {
        actualPrecipState.forecastPrecipType = 'rain';
    }
}

function resolvePrecipHourIndex(d, currentHour) {
    if (!d || typeof d.time !== 'string') return currentHour;
    const [hh] = d.time.split(':').map(Number);
    if (!Number.isFinite(hh)) return currentHour;
    if (d.type === 'observation') {
        if (currentHour === 0 && hh === 23) return 0;
        return hh;
    }
    return hh >= currentHour ? hh : hh + 24;
}

function getWeatherOverride() {
    const now = Date.now();
    const wc = weatherData?.weatherCode ?? 0;
    const isOpenMeteoRainCode = (wc >= 51 && wc <= 67) || (wc >= 80 && wc <= 82);

    if (!actualPrecipState.observationAvailable) return null;

    if (actualPrecipState.rainfall > 0) {
        const pType = actualPrecipState.precipType;
        const rainfall = actualPrecipState.rainfall;
        const intensity = getPrecipIntensityLabel(rainfall, pType);
        const icon = pType === 'snow' ? '❄️' : pType === 'sleet' ? '🌨️' : '🌧️';

        lastWeatherOverride = {
            icon,
            condition: intensity,
            precipType: pType,
            timestamp: now,
            noRainMinutes: 0
        };
        return { icon, condition: intensity };
    }

    if (lastWeatherOverride.timestamp > 0) {
        lastWeatherOverride.noRainMinutes = (now - lastWeatherOverride.timestamp) / 60000;
        if (lastWeatherOverride.noRainMinutes < 5 && lastWeatherOverride.icon) {
            return { icon: lastWeatherOverride.icon, condition: lastWeatherOverride.condition };
        }
        lastWeatherOverride = { icon: null, condition: null, precipType: null, timestamp: 0, noRainMinutes: 0 };
    }

    if (isOpenMeteoRainCode) return { icon: '☁️', condition: '曇り' };
    return null;
}

function updateWeatherDisplay() {
    const override = getWeatherOverride();
    if (override) {
        const iconEl = document.getElementById('heroWeatherIcon');
        const conditionEl = document.getElementById('heroCondition');
        if (iconEl) iconEl.textContent = override.icon;
        if (conditionEl) conditionEl.textContent = override.condition;
    }
}

function getCurrentWeatherOverride() {
    if (actualPrecipState.observationAvailable && actualPrecipState.rainfall > 0) {
        const pType = actualPrecipState.precipType;
        const intensity = getPrecipIntensityLabel(actualPrecipState.rainfall, pType);
        const icon = pType === 'snow' ? '❄️' : pType === 'sleet' ? '🌨️' : '🌧️';
        return { icon, condition: intensity, precipType: pType, isActive: true };
    }
    const wc = weatherData?.weatherCode ?? 0;
    const openMeteoPrecip = (wc >= 51 && wc <= 67) || (wc >= 80 && wc <= 82);
    if (actualPrecipState.observationAvailable && openMeteoPrecip) {
        return { icon: '☁️', condition: '曇り', precipType: null, isActive: true };
    }
    return null;
}

function getPrecipIntensityLabel(rainfall, type) {
    if (type === 'snow') {
        if (rainfall < 0.3) return '弱い雪';
        if (rainfall < 1) return '雪';
        if (rainfall < 3) return 'やや強い雪';
        if (rainfall < 6) return '強い雪';
        return '猛烈な雪';
    }
    if (type === 'sleet') {
        if (rainfall < 1) return 'みぞれ';
        if (rainfall < 3) return 'やや強いみぞれ';
        return '強いみぞれ';
    }
    if (rainfall < 1) return '弱い雨';
    if (rainfall < 3) return '雨';
    if (rainfall < 10) return 'やや強い雨';
    if (rainfall < 20) return '強い雨';
    if (rainfall < 30) return '激しい雨';
    return '非常に激しい雨';
}

function getPrecipEmoji(type) {
    if (type === 'snow') return '❄️';
    if (type === 'sleet') return '🌨️';
    return '🌧️';
}

let precipChart = null;
let _lastPrecipPayload = null;

function renderPrecipChartFromPayload(data) {
    if (!data?.data?.length || typeof Chart === 'undefined') return;
    const precipData = data.data;
    const isLight = typeof document !== 'undefined' && document.documentElement.classList.contains('light-mode');
    const tokens = typeof getChartThemeTokens === 'function'
        ? getChartThemeTokens()
        : {
            text: isLight ? '#475569' : '#9fb0c7',
            grid: isLight ? 'rgba(15, 23, 42, 0.10)' : 'rgba(148, 163, 184, 0.12)',
            tooltipBg: isLight ? 'rgba(255, 255, 255, 0.98)' : 'rgba(8, 15, 26, 0.96)',
            tooltipTitle: isLight ? '#0f172a' : '#f1f5f9',
            tooltipBody: isLight ? '#334155' : '#cbd5e1',
            tooltipBorder: isLight ? 'rgba(15, 23, 42, 0.15)' : 'rgba(148, 163, 184, 0.24)',
            tickFontSize: 10
        };

    // High-contrast palette that remains crisp on both light (#ffffff) and dark (#111c2d) cards
    const getPrecipColor = (rainfall, precipType, isObs) => {
        const fillAlpha = isObs ? 0.88 : 0.42;
        const borderAlpha = 0.96;
        if (rainfall === 0) {
            return {
                bg: isLight ? 'rgba(148, 163, 184, 0.24)' : 'rgba(148, 163, 184, 0.20)',
                border: 'rgba(148, 163, 184, 0.45)'
            };
        }
        let rgb = [59, 130, 246];
        if (precipType === 'snow') {
            rgb = rainfall < 1 ? [139, 92, 246] : rainfall < 3 ? [124, 58, 237] : [109, 40, 217];
        } else if (precipType === 'sleet') {
            // Distinct cool indigo-slate so sleet NEVER disappears against white light-mode cards
            rgb = rainfall < 1 ? [99, 102, 241] : rainfall < 3 ? [79, 70, 229] : [67, 56, 202];
        } else {
            if (rainfall < 1) rgb = isLight ? [2, 132, 199] : [96, 165, 250];
            else if (rainfall < 5) rgb = isLight ? [29, 78, 216] : [59, 130, 246];
            else if (rainfall < 10) rgb = isLight ? [180, 83, 9] : [234, 179, 8];
            else if (rainfall < 20) rgb = isLight ? [194, 65, 12] : [249, 115, 22];
            else rgb = isLight ? [185, 28, 28] : [239, 68, 68];
        }
        return {
            bg: `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${fillAlpha})`,
            border: `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${borderAlpha})`
        };
    };

    const currentHour = new Date().getHours();
    const precipTypes = precipData.map(d => getPrecipitationType(resolvePrecipHourIndex(d, currentHour)));
    const palette = precipData.map((d, i) => getPrecipColor(d.rainfall, precipTypes[i], d.type === 'observation'));

    const canvas = document.getElementById('precipChart');
    if (!canvas) return;

    if (precipChart) precipChart.destroy();
    precipChart = new Chart(canvas.getContext('2d'), {
        type: 'bar',
        data: {
            labels: precipData.map(d => d.time),
            datasets: [{
                label: '降水量 (mm/h)',
                data: precipData.map(d => d.rainfall),
                backgroundColor: palette.map(c => c.bg),
                borderColor: palette.map(c => c.border),
                borderWidth: 1.5,
                borderRadius: 4
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false },
                tooltip: {
                    backgroundColor: tokens.tooltipBg,
                    titleColor: tokens.tooltipTitle,
                    bodyColor: tokens.tooltipBody,
                    padding: 10,
                    borderColor: tokens.tooltipBorder,
                    borderWidth: 1,
                    callbacks: {
                        label: (tooltipCtx) => {
                            const idx = tooltipCtx.dataIndex;
                            const rainfall = tooltipCtx.raw;
                            const pType = precipTypes[idx];
                            const kindLabel = precipData[idx]?.type === 'observation' ? '実測' : '予報';
                            return `${getPrecipEmoji(pType)} [${kindLabel}] ${getPrecipIntensityLabel(rainfall, pType)} (${rainfall.toFixed(1)} mm/h)`;
                        }
                    }
                }
            },
            scales: {
                x: {
                    grid: { display: false },
                    ticks: { color: tokens.text, font: { size: tokens.tickFontSize }, maxRotation: 0 }
                },
                y: {
                    beginAtZero: true,
                    grid: { color: tokens.grid },
                    ticks: {
                        color: tokens.text,
                        font: { size: tokens.tickFontSize },
                        callback: v => `${v} mm`
                    }
                }
            }
        }
    });
}

function refreshPrecipChartTheme() {
    if (_lastPrecipPayload) {
        const card = document.getElementById('precipitationCard');
        if (card && !card.hidden) renderPrecipChartFromPayload(_lastPrecipPayload);
    }
}

async function loadPrecipitation() {
    try {
        const resp = await fetch('https://yahoo-weather-proxy.miurayukimail.workers.dev');
        if (!resp.ok) {
            actualPrecipState.observationAvailable = false;
            return;
        }

        const data = await resp.json();
        if (typeof updateYahooForecastBrief === 'function') {
            updateYahooForecastBrief(data);
        }
        if (!data.data || data.data.length === 0) {
            actualPrecipState.observationAvailable = false;
            return;
        }

        _lastPrecipPayload = data;
        const precipData = data.data;
        updateActualPrecipState(precipData);
        updateWeatherDisplay();

        const card = document.getElementById('precipitationCard');
        const hasAnyRain = precipData.some(d => d.rainfall > 0);
        if (!hasAnyRain) {
            if (card) {
                card.hidden = true;
                card.style.display = 'none';
            }
            return;
        }

        if (card) {
            card.hidden = false;
            card.style.display = 'flex';
        }

        if (data.updated_at) {
            const updTime = new Date(data.updated_at);
            const timeEl = document.getElementById('precipTime');
            if (timeEl && Number.isFinite(updTime.getTime())) {
                timeEl.textContent = updTime.toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' }) + ' 更新';
            }
        }

        renderPrecipChartFromPayload(data);

        const rainAlert = document.getElementById('rainAlert');
        const rainAlertText = document.getElementById('rainAlertText');
        const rainAlertIcon = document.getElementById('rainAlertIcon');
        if (!rainAlert || !rainAlertText) return;

        // Always clear any legacy inline colors before setting semantic state
        rainAlert.style.background = '';
        rainAlert.style.borderColor = '';
        delete rainAlert.dataset.precipState;

        const forecastData = precipData.filter(d => d.type === 'forecast');
        const latestObservation = [...precipData].reverse().find(d => d.type === 'observation');
        const isCurrentlyRaining = latestObservation && latestObservation.rainfall > 0;
        const firstRainForecast = forecastData.find(d => d.rainfall > 0);

        if (isCurrentlyRaining) {
            const rainfall = latestObservation.rainfall;
            const precipType = getPrecipitationType();
            const intensityLabel = getPrecipIntensityLabel(rainfall, precipType);
            const emoji = getPrecipEmoji(precipType);

            let stateName = 'normal';
            if (precipType === 'snow') stateName = 'snow';
            else if (precipType === 'sleet') stateName = 'sleet';
            else if (rainfall >= 20) stateName = 'severe';
            else if (rainfall >= 10) stateName = 'heavy';

            rainAlert.dataset.precipState = stateName;
            rainAlert.style.display = 'flex';
            if (rainAlertIcon) rainAlertIcon.textContent = emoji;

            let transitionMessage = '';
            if (precipType === 'rain' || precipType === 'sleet') {
                const currentHour = new Date().getHours();
                for (let i = 1; i <= 6; i++) {
                    const futureType = getPrecipitationType(currentHour + i);
                    const matches = precipType === 'rain'
                        ? (futureType === 'snow' || futureType === 'sleet')
                        : (futureType === 'snow');
                    if (matches) {
                        const futureRainfall = weatherData?.hourlySnowfall?.[currentHour + i] || rainfall;
                        transitionMessage = ` → 約${i * 60}分後に${getPrecipEmoji(futureType)}${getPrecipIntensityLabel(futureRainfall, futureType)}に変わる見込み`;
                        break;
                    }
                }
            }
            rainAlertText.textContent = `現在 ${rainfall.toFixed(1)}mm/h の${intensityLabel}が降っています${transitionMessage}`;
        } else if (firstRainForecast) {
            const rainTime = parseYahooDatetime(firstRainForecast.datetime);
            const minutesUntilRain = rainTime ? Math.round((rainTime.getTime() - Date.now()) / 60000) : 0;
            if (minutesUntilRain > 0) {
                const precipType = getPrecipitationType();
                const intensityLabel = getPrecipIntensityLabel(firstRainForecast.rainfall, precipType);
                rainAlert.dataset.precipState = precipType === 'snow' ? 'snow' : precipType === 'sleet' ? 'sleet' : 'forecast';
                rainAlert.style.display = 'flex';
                if (rainAlertIcon) rainAlertIcon.textContent = getPrecipEmoji(precipType);
                rainAlertText.textContent = `約${minutesUntilRain}分後に${intensityLabel}が降り始める予報です`;
            } else {
                rainAlert.style.display = 'none';
            }
        } else {
            rainAlert.style.display = 'none';
        }
    } catch (e) {
        actualPrecipState.observationAvailable = false;
        console.log('Precipitation data not available:', e.message);
    }
}
