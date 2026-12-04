// =====================================================
// weather-api.js - 気象API呼び出し・データ統合・AI解説読込
// =====================================================

function resolveOpenMeteoHourIndex(hourlyTimes, now = new Date()) {
    if (Array.isArray(hourlyTimes) && hourlyTimes.length > 0) {
        const jst = typeof getJstNowParts === 'function'
            ? getJstNowParts(now)
            : {
                year: now.getFullYear(),
                month: now.getMonth() + 1,
                day: now.getDate(),
                hour: now.getHours()
            };
        const prefix = `${jst.year}-${String(jst.month).padStart(2, '0')}-${String(jst.day).padStart(2, '0')}T${String(jst.hour).padStart(2, '0')}`;
        const exact = hourlyTimes.findIndex(t => typeof t === 'string' && t.startsWith(prefix));
        if (exact >= 0) return exact;
    }
    return now.getHours();
}

function setChartSkeletonVisible(ids, visible, message = null) {
    if (typeof document === 'undefined') return;
    ids.forEach(id => {
        const el = document.getElementById(id);
        if (!el) return;
        if (message !== null) el.textContent = message;
        el.classList.toggle('hidden', !visible);
    });
}

let _fetchAllInFlight = null;

async function fetchAll() {
    if (_fetchAllInFlight) return _fetchAllInFlight;
    _fetchAllInFlight = _executeFetchAll().finally(() => {
        _fetchAllInFlight = null;
    });
    return _fetchAllInFlight;
}

async function _executeFetchAll() {
    // Phase 1A+1B: 軽量シート・天気API・JMA警報を並列取得
    const phase1Promises = [
        fetch(SUMMARY_URL).then(r => {
            if (!r.ok) throw new Error(`Summary HTTP ${r.status}`);
            return r.text();
        }).then(csv => {
            const lightData = parseSummaryCSV(csv);
            summaryData.currentTemp = lightData.currentTemp;
            summaryData.currentHumidity = lightData.currentHumidity;
            summaryData.todayHigh = lightData.todayHigh;
            summaryData.todayLow = lightData.todayLow;
            const isAnomaly = (lightData.currentTemp === 0.0 && lightData.currentHumidity === 0.0);
            if (!isAnomaly) {
                updateUI();
                loadAIComment();
            }
        }).catch(e => console.log('Light Summary error:', e)),

        fetch(RECENT_URL).then(r => {
            if (!r.ok) throw new Error(`Recent HTTP ${r.status}`);
            return r.text();
        }).then(csv => {
            recentData = parseRecentCSV(csv);
            if (recentData.length > 0) {
                setChartSkeletonVisible(['chartSkeleton1'], false);
            }
            if (typeof markChartsDirty === 'function') {
                markChartsDirty(['chart24h', 'chartWeek']);
            }
            updateChart24h(currentChartHours);
            updateDataAnalysis();
        }).catch(e => {
            console.log('Recent data error:', e);
            if (!recentData.length) {
                setChartSkeletonVisible(['chartSkeleton1'], true, '直近データの取得に失敗しました');
            }
        }),

        fetch(WEATHER_URL).then(r => {
            if (!r.ok) throw new Error(`Open-Meteo HTTP ${r.status}`);
            return r.json();
        }).then(data => {
            const hour = resolveOpenMeteoHourIndex(data.hourly?.time);
            const hourlyWeather = data.hourly?.weather_code || [];
            const hourlyPrecip = data.hourly?.precipitation_probability || [];
            const hourlyTemp = data.hourly?.temperature_2m || [];

            const futureWeatherCodes = hourlyWeather.slice(hour, hour + 4);
            const futurePrecipSlice = hourlyPrecip.slice(hour, hour + 4).filter(Number.isFinite);
            const currentCode = data.current?.weather_code ?? 0;
            const maxFuturePrecipProb = futurePrecipSlice.length > 0 ? Math.max(...futurePrecipSlice) : 0;
            const willWorsen = futureWeatherCodes.some(c => c >= 51) && currentCode < 51;
            const willImprove = currentCode >= 51 && futureWeatherCodes.length > 0 && futureWeatherCodes.every(c => c < 51);
            const uvSlice = (data.hourly?.uv_index || []).slice(0, 24).filter(Number.isFinite);

            weatherData = {
                weatherCode: currentCode,
                precipitation: data.current?.precipitation,
                windSpeed: data.current?.wind_speed_10m,
                feelsLike: data.current?.apparent_temperature,
                uvIndex: data.current?.uv_index ?? data.hourly?.uv_index?.[hour] ?? 0,
                precipProb: hourlyPrecip[hour] || 0,
                maxUvToday: uvSlice.length > 0 ? Math.max(...uvSlice) : 0,
                futureWeatherCodes,
                maxFuturePrecipProb,
                willWorsen,
                willImprove,
                tempIn3Hours: hourlyTemp[hour + 3] ?? null,
                sunrise: data.daily?.sunrise?.[0] || null,
                sunset: data.daily?.sunset?.[0] || null,
                groundTemp: data.current?.temperature_2m ?? hourlyTemp[hour] ?? null,
                temp850hPa: data.hourly?.temperature_850hPa?.[hour] ?? null,
                temp925hPa: data.hourly?.temperature_925hPa?.[hour] ?? null,
                wetBulbTemp: data.hourly?.wet_bulb_temperature_2m?.[hour] ?? null,
                dewPoint: data.current?.dew_point_2m ?? data.hourly?.dew_point_2m?.[hour] ?? null,
                freezingLevelHeight: data.hourly?.freezing_level_height?.[hour] ?? null,
                currentSnowfall: data.current?.snowfall ?? 0,
                currentRain: data.current?.rain ?? 0,
                hourlyTemp850hPa: data.hourly?.temperature_850hPa || [],
                hourlyTemp925hPa: data.hourly?.temperature_925hPa || [],
                hourlyWetBulb: data.hourly?.wet_bulb_temperature_2m || [],
                hourlySnowfall: data.hourly?.snowfall || [],
                hourlyRain: data.hourly?.rain || [],
                hourlyFreezingLevel: data.hourly?.freezing_level_height || [],
                cloudCover: data.current?.cloud_cover ?? data.hourly?.cloud_cover?.[hour] ?? null,
                visibility: data.current?.visibility ?? null,
                windDirection: data.current?.wind_direction_10m ?? data.hourly?.wind_direction_10m?.[hour] ?? null,
                windGusts: data.current?.wind_gusts_10m ?? data.hourly?.wind_gusts_10m?.[hour] ?? null,
                pressureMsl: data.current?.pressure_msl ?? null,
                surfacePressure: data.current?.surface_pressure ?? data.current?.pressure_msl ?? null,
                cape: data.hourly?.cape?.[hour] ?? null
            };
            loadPrecipitation();
        }).catch(e => {
            console.log('Weather API error:', e);
        }),

        typeof fetchAlerts === 'function' ? fetchAlerts() : Promise.resolve()
    ];

    await Promise.all(phase1Promises);

    // センサー異常値 (0.0°C / 0.0%) クレンジング＆補完
    const isCurrentTempBug = (summaryData.currentTemp === 0.0 && summaryData.currentHumidity === 0.0);
    if (isCurrentTempBug) {
        console.warn('⚠ センサー現在値に異常値(0.0℃/0.0%)を検出しました。補正処理を実行します。');
        let recovered = false;
        if (recentData && recentData.length > 0) {
            const latestRecord = recentData[recentData.length - 1];
            if (latestRecord && !(latestRecord.temperature === 0.0 && latestRecord.humidity === 0.0)) {
                summaryData.currentTemp = latestRecord.temperature;
                summaryData.currentHumidity = latestRecord.humidity;
                recovered = true;
            }
        }
        if (!recovered) {
            try {
                const cachedTemp = localStorage.getItem('lastValidTemp');
                const cachedHumid = localStorage.getItem('lastValidHumidity');
                if (cachedTemp !== null && cachedHumid !== null) {
                    summaryData.currentTemp = parseFloat(cachedTemp);
                    summaryData.currentHumidity = parseFloat(cachedHumid);
                }
            } catch (e) {}
        }
    } else if (summaryData.currentTemp !== undefined && summaryData.currentHumidity !== undefined) {
        try {
            localStorage.setItem('lastValidTemp', String(summaryData.currentTemp));
            localStorage.setItem('lastValidHumidity', String(summaryData.currentHumidity));
        } catch (e) {}
    }

    // 今日の最高・最低の 0.0℃ 汚染チェック
    if (recentData && recentData.length > 0) {
        const todayStr = new Date().toLocaleDateString('ja-JP', { timeZone: 'Asia/Tokyo' });
        const todayRecords = recentData.filter(d =>
            d.date.toLocaleDateString('ja-JP', { timeZone: 'Asia/Tokyo' }) === todayStr
        );
        if (todayRecords.length > 0) {
            const temps = todayRecords.map(r => r.temperature);
            const calculatedHigh = Math.max(...temps);
            const calculatedLow = Math.min(...temps);
            if (summaryData.todayHigh === 0.0 && calculatedHigh !== 0.0) summaryData.todayHigh = calculatedHigh;
            if (summaryData.todayLow === 0.0 && calculatedLow !== 0.0) summaryData.todayLow = calculatedLow;
        }
    }

    if (typeof applyJmaForecastToWeatherData === 'function') {
        applyJmaForecastToWeatherData();
    }
    updateUI();
    if (isCurrentTempBug) {
        loadAIComment();
    }

    const lastUpdateEl = document.getElementById('lastUpdate');
    if (lastUpdateEl) {
        lastUpdateEl.textContent = new Date().toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' });
    }
    if (recentData.length > 0) {
        setChartSkeletonVisible(['chartSkeleton1'], false);
    }

    // Phase 2: アーカイブシートをバックグラウンド取得（Phase 2完了時のみ週間・長期スケルトン解除）
    _loadArchivePhase2();
}

async function _loadArchivePhase2() {
    try {
        fetch(ARCHIVE_SUMMARY_URL).then(r => {
            if (!r.ok) throw new Error(`Archive Summary HTTP ${r.status}`);
            return r.text();
        }).then(csv => {
            const archiveData = parseSummaryCSV(csv);
            summaryData.yearHigh = archiveData.yearHigh;
            summaryData.yearLow = archiveData.yearLow;
            summaryData.dataCount = archiveData.dataCount;
            if (summaryData.yearHigh != null && Number.isFinite(summaryData.yearHigh)) {
                const el = document.getElementById('yearHigh');
                if (el) el.textContent = summaryData.yearHigh.toFixed(1);
            }
            if (summaryData.yearLow != null && Number.isFinite(summaryData.yearLow)) {
                const el = document.getElementById('yearLow');
                if (el) el.textContent = summaryData.yearLow.toFixed(1);
            }
            if (summaryData.dataCount) {
                const el = document.getElementById('dataCount');
                if (el) el.textContent = summaryData.dataCount.toLocaleString() + ' 件';
            }
        }).catch(e => console.log('Archive Summary error:', e));

        const fetchCachedText = async (type, url, allowNull = false) => {
            if (typeof getFromCache === 'function') {
                const cached = getFromCache(type);
                if (cached) return cached;
            }
            try {
                const resp = await fetch(url);
                if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
                const text = await resp.text();
                if (text && typeof setToCache === 'function') setToCache(type, text);
                return text;
            } catch (err) {
                if (allowNull) return null;
                throw err;
            }
        };

        const [dailyCsv, weeklyCsv] = await Promise.all([
            fetchCachedText('dailyArchive', DAILY_URL, false),
            fetchCachedText('weeklyArchive', WEEKLY_URL, true)
        ]);

        dailyData = parseDailyCSV(dailyCsv);

        // 時間境界カットオフ結合：recentData 最古時刻より前のアーカイブのみ結合し、
        // 同一時間帯に2シートの値が交互混入するノコギリ波崩壊を完全に防止する
        if (weeklyCsv) {
            const newWeeklyData = parseRecentCSV(weeklyCsv);
            const oldestRecentMs = recentData.length > 0 ? recentData[0].date.getTime() : Infinity;
            const olderWeekly = newWeeklyData.filter(d => d.date.getTime() < oldestRecentMs - 30 * 1000);
            weeklyData = [...olderWeekly, ...recentData];
        } else {
            weeklyData = [...recentData];
        }

        if (weeklyData.length > 0) setChartSkeletonVisible(['chartSkeleton2'], false);
        if (dailyData.length > 0) setChartSkeletonVisible(['chartSkeleton3', 'chartSkeleton4'], false);

        if (typeof markChartsDirty === 'function') {
            markChartsDirty(['chartWeek', 'chartMonthly', 'chartYearly']);
        }
        if (typeof renderVisibleCharts === 'function') {
            renderVisibleCharts();
        } else {
            updateCharts();
        }
        updateDataAnalysis();
    } catch (e) {
        console.log('Phase 2 background load error:', e);
        weeklyData = [...recentData];
        if (weeklyData.length > 0) {
            setChartSkeletonVisible(['chartSkeleton2'], false);
        }
        if (!dailyData.length) {
            setChartSkeletonVisible(['chartSkeleton3', 'chartSkeleton4'], true, '長期アーカイブを取得できませんでした');
        }
    }
}

// Contract: must remain a top-level function declaration (extracted by test_critical_weather.js)
function truncateJapaneseText(text, maxLength = 150, minLength = 100) {
    const chars = Array.from(String(text || ''));
    if (chars.length <= maxLength) return { text: chars.join(''), truncated: false };

    let breakPoint = maxLength;
    while (
        breakPoint > minLength
        && !'。！？\n'.includes(chars[breakPoint - 1])
    ) {
        breakPoint--;
    }
    if (breakPoint <= minLength) breakPoint = maxLength;
    return {
        text: chars.slice(0, breakPoint).join('').trimEnd(),
        truncated: true
    };
}

function optionalFiniteNumber(value) {
    if (value === null || value === undefined || value === '') return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
}

function showAIAdvisorStatus(message, statusText = '更新待ち') {
    const section = document.getElementById('aiAdvisorSection');
    const textEl = document.getElementById('aiAdvisorText');
    const timeEl = document.getElementById('aiAdvisorTime');
    const expandBtn = document.getElementById('aiAdvisorExpand');
    if (!section || !textEl || !timeEl) return;

    textEl.textContent = message;
    textEl.dataset.fullText = '';
    textEl.dataset.rawText = '';
    textEl.dataset.truncated = 'false';
    timeEl.textContent = statusText;
    if (expandBtn) {
        expandBtn.hidden = true;
        expandBtn.style.display = 'none';
    }
    section.classList.add('show', 'is-waiting');
}

async function loadAIComment() {
    try {
        const resp = await fetch('./ai_comment.json?' + Date.now());
        if (!resp.ok) {
            showAIAdvisorStatus('AIコメントを取得できませんでした。次の生成を待っています。');
            return;
        }
        const data = await resp.json();

        // エラー生成物（analysis_status: 'error' または警告プレフィックス）を画面に出さない
        if (data.analysis_status === 'error' || String(data.advice || '').trim().startsWith('⚠️ 分析エラー')) {
            showAIAdvisorStatus('AIコメントの生成を一時見合わせています。次の生成を待っています。');
            return;
        }

        if (data.advice) {
            const generatedAt = data.generated_at ? new Date(data.generated_at).getTime() : NaN;
            const ageMs = Date.now() - generatedAt;
            const aiTemp = optionalFiniteNumber(data.data_summary?.outdoor_temp);
            const currentTemp = optionalFiniteNumber(summaryData.currentTemp);
            const isStale = Number.isFinite(ageMs) && ageMs > 6 * 60 * 60 * 1000;
            const hasTempMismatch = aiTemp !== null
                && currentTemp !== null
                && Math.abs(aiTemp - currentTemp) >= 3;

            if (isStale || hasTempMismatch) {
                const reason = isStale ? '前回のAIコメントが古くなりました。' : '観測値が生成時から大きく変化しました。';
                showAIAdvisorStatus(`${reason}安全のため本文を表示せず、次の生成を待っています。`);
                return;
            }

            const html = simpleMarkdownToHtml(data.advice);
            const textEl = document.getElementById('aiAdvisorText');
            const expandBtn = document.getElementById('aiAdvisorExpand');
            const wasExpanded = textEl.dataset.truncated === 'false' && Boolean(textEl.dataset.fullText);

            textEl.dataset.fullText = html;
            textEl.dataset.rawText = data.advice;

            const plainText = data.advice;
            const TRUNCATE_LENGTH = 150;

            if (plainText.length > TRUNCATE_LENGTH) {
                if (wasExpanded) {
                    textEl.innerHTML = html;
                    textEl.dataset.truncated = 'false';
                    if (expandBtn) {
                        expandBtn.textContent = '閉じる';
                        expandBtn.hidden = false;
                        expandBtn.style.display = 'inline-flex';
                    }
                } else {
                    const truncatedPlain = truncateJapaneseText(plainText, TRUNCATE_LENGTH).text;
                    textEl.innerHTML = simpleMarkdownToHtml(truncatedPlain) + '…';
                    textEl.dataset.truncated = 'true';
                    if (expandBtn) {
                        expandBtn.textContent = '続きを表示';
                        expandBtn.hidden = false;
                        expandBtn.style.display = 'inline-flex';
                    }
                }
            } else {
                textEl.innerHTML = html;
                textEl.dataset.truncated = 'false';
                if (expandBtn) {
                    expandBtn.hidden = true;
                    expandBtn.style.display = 'none';
                }
            }

            const statusParts = [];
            if (data.generated_at) {
                const genTime = new Date(data.generated_at);
                const timeStr = genTime.toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' });
                statusParts.push(`${timeStr}生成`);
            }
            const advisorSection = document.getElementById('aiAdvisorSection');
            if (advisorSection) {
                advisorSection.classList.remove('is-waiting');
                if (data.model) advisorSection.dataset.model = data.model;
            }
            const sourceErrors = Object.values(data.source_status || {}).filter(Boolean);
            if (sourceErrors.length > 0) statusParts.push('一部データ未取得');
            document.getElementById('aiAdvisorTime').textContent = statusParts.join(' · ');

            document.getElementById('aiAdvisorSection').classList.add('show');
        }
    } catch (e) {
        showAIAdvisorStatus('AIコメントを読み込めませんでした。次の生成を待っています。');
        console.log('AI comment not available:', e.message);
    }
}

function toggleAiAdvisor() {
    const textEl = document.getElementById('aiAdvisorText');
    const expandBtn = document.getElementById('aiAdvisorExpand');
    if (!textEl || !expandBtn) return;

    if (textEl.dataset.truncated === 'true') {
        textEl.innerHTML = textEl.dataset.fullText;
        textEl.dataset.truncated = 'false';
        expandBtn.textContent = '閉じる';
    } else {
        const plainText = textEl.dataset.rawText || textEl.textContent;
        const truncatedPlain = truncateJapaneseText(plainText, 150).text;
        textEl.innerHTML = simpleMarkdownToHtml(truncatedPlain) + '…';
        textEl.dataset.truncated = 'true';
        expandBtn.textContent = '続きを表示';
    }
}

function updateSunAndPressureUI(sunriseIso, sunsetIso, pressureVal) {
    const formatTime = (d) => d.toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' });
    const sunriseEl = document.getElementById('sunriseTime');
    const sunsetEl = document.getElementById('sunsetTime');
    const progressEl = document.getElementById('daylightProgressFill');
    const pressureEl = document.getElementById('heroPressure');

    if (sunriseIso && sunsetIso) {
        const sunrise = new Date(sunriseIso);
        const sunset = new Date(sunsetIso);
        if (!Number.isNaN(sunrise.getTime()) && !Number.isNaN(sunset.getTime())) {
            if (sunriseEl) sunriseEl.textContent = formatTime(sunrise);
            if (sunsetEl) sunsetEl.textContent = formatTime(sunset);
            if (progressEl) {
                const nowMs = Date.now();
                const startMs = sunrise.getTime();
                const endMs = sunset.getTime();
                const ratio = endMs > startMs
                    ? Math.max(0, Math.min(1, (nowMs - startMs) / (endMs - startMs)))
                    : 0;
                progressEl.style.inlineSize = `${(ratio * 100).toFixed(1)}%`;
                progressEl.classList.toggle('is-night', nowMs < startMs || nowMs > endMs);
            }
        }
    }

    if (pressureEl && pressureVal != null && Number.isFinite(Number(pressureVal))) {
        pressureEl.textContent = Math.round(Number(pressureVal));
    }
}

async function loadSunTimes() {
    try {
        if (typeof weatherData !== 'undefined' && weatherData && (weatherData.sunrise || weatherData.surfacePressure != null || weatherData.pressureMsl != null)) {
            updateSunAndPressureUI(
                weatherData.sunrise,
                weatherData.sunset,
                weatherData.surfacePressure ?? weatherData.pressureMsl
            );
            return;
        }
        const lat = typeof LOCATION_LAT !== 'undefined' ? LOCATION_LAT : 35.7727;
        const lon = typeof LOCATION_LON !== 'undefined' ? LOCATION_LON : 139.8680;
        const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&daily=sunrise,sunset&current=surface_pressure&timezone=Asia%2FTokyo&forecast_days=1`;
        const resp = await fetch(url);
        if (!resp.ok) return;

        const data = await resp.json();
        updateSunAndPressureUI(
            data.daily?.sunrise?.[0],
            data.daily?.sunset?.[0],
            data.current?.surface_pressure
        );
    } catch (e) {
        console.log('Sun times not available:', e.message);
    }
}
