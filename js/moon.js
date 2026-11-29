// =====================================================
// moon.js - 月齢・軌道アーク計算＆テーマ連動表示
// =====================================================

let cachedMoonTimes = null;
let moonPositionInterval = null;

const FULL_MOON_NAMES = {
    1: { name: 'ウルフムーン', nameEn: 'Wolf Moon' },
    2: { name: 'スノームーン', nameEn: 'Snow Moon' },
    3: { name: 'ワームムーン', nameEn: 'Worm Moon' },
    4: { name: 'ピンクムーン', nameEn: 'Pink Moon' },
    5: { name: 'フラワームーン', nameEn: 'Flower Moon' },
    6: { name: 'ストロベリームーン', nameEn: 'Strawberry Moon' },
    7: { name: 'バックムーン', nameEn: 'Buck Moon' },
    8: { name: 'スタージョンムーン', nameEn: 'Sturgeon Moon' },
    9: { name: 'ハーベストムーン', nameEn: 'Harvest Moon' },
    10: { name: 'ハンターズムーン', nameEn: "Hunter's Moon" },
    11: { name: 'ビーバームーン', nameEn: 'Beaver Moon' },
    12: { name: 'コールドムーン', nameEn: 'Cold Moon' }
};

async function loadMoonData() {
    const now = new Date();
    const LAT = typeof LOCATION_LAT !== 'undefined' ? LOCATION_LAT : 35.7727;
    const LON = typeof LOCATION_LON !== 'undefined' ? LOCATION_LON : 139.8680;

    let moonData = calculateMoonPhase(now);
    const moonPos = calculateMoonPosition(now, LAT, LON);
    let moonTimes = calculateMoonTimes(now, LAT, LON);

    let apiSuccess = false;
    let displayAge = moonData.age;
    let displayIllumination = moonData.illumination * 100;

    try {
        const resp = await fetch('moon_data.json?_=' + Date.now());
        if (resp.ok) {
            const apiData = await resp.json();
            const updatedAt = typeof parseFlexibleJstDate === 'function'
                ? parseFlexibleJstDate(apiData.updated)
                : (apiData.updated ? new Date(apiData.updated) : null);
            const ageHours = updatedAt ? (Date.now() - updatedAt.getTime()) / (3600 * 1000) : 0;
            const isFresh = !updatedAt || (ageHours >= -1 && ageHours <= 24);
            const hasCompleteData = isFresh
                && apiData.moon_age !== null && apiData.moon_age !== undefined
                && apiData.illumination !== null && apiData.illumination !== undefined;

            if (hasCompleteData) {
                apiSuccess = true;
                displayAge = Number(apiData.moon_age);
                displayIllumination = Number(apiData.illumination);
                moonData = calculateMoonPhase(now, displayAge, displayIllumination / 100);

                if (apiData.moonrise && apiData.moonrise !== '--:--') moonTimes.rise = apiData.moonrise;
                if (apiData.moonset && apiData.moonset !== '--:--') {
                    moonTimes.set = apiData.moonset;
                    if (apiData.moonset_is_tomorrow) moonTimes.setIsTomorrow = true;
                }
                if (apiData.moonrise_is_yesterday) moonTimes.riseIsYesterday = true;
                if (apiData.moonrise_direction) moonTimes.riseDirJp = apiData.moonrise_direction;
                if (apiData.moonset_direction) moonTimes.setDirJp = apiData.moonset_direction;
            }
        }
    } catch (e) {
        console.log('[Moon] API fetch fallback:', e.message);
    }

    if (!apiSuccess) {
        displayAge = moonData.age;
        displayIllumination = moonData.illumination * 100;
    }

    const ageEl = document.getElementById('moonAge');
    const illumEl = document.getElementById('moonIllumination');
    if (ageEl) ageEl.textContent = displayAge.toFixed(1);
    if (illumEl) illumEl.textContent = String(Math.round(displayIllumination));

    cachedMoonTimes = moonTimes;

    const moonIconEl = document.getElementById('moonIcon');
    const moonPhaseNameEl = document.getElementById('moonPhaseName');
    const fullMoonNoticeEl = document.getElementById('fullMoonNotice');
    const fullMoonNoticeTextEl = document.getElementById('fullMoonNoticeText');
    const nextPhaseTextEl = document.getElementById('moonNextPhaseText');

    if (moonIconEl) moonIconEl.textContent = moonData.emoji;

    const month = now.getMonth() + 1;
    const hoursToFullMoon = (14.765 - moonData.age) * 24;
    const isFullMoonTonight = hoursToFullMoon > 0 && hoursToFullMoon <= 18;

    if (moonData.fullMoonName) {
        if (moonPhaseNameEl) {
            moonPhaseNameEl.replaceChildren(document.createTextNode(moonData.phaseName));
            const sub = document.createElement('span');
            sub.className = 'moon-full-subtitle';
            sub.textContent = moonData.fullMoonName;
            moonPhaseNameEl.appendChild(sub);
        }
        if (nextPhaseTextEl) nextPhaseTextEl.textContent = moonData.fullMoonName;
        if (fullMoonNoticeEl) fullMoonNoticeEl.hidden = true;
    } else {
        if (moonPhaseNameEl) moonPhaseNameEl.textContent = moonData.phaseName;
        if (isFullMoonTonight) {
            const tonightMoonInfo = FULL_MOON_NAMES[month];
            if (fullMoonNoticeEl && fullMoonNoticeTextEl && tonightMoonInfo) {
                fullMoonNoticeTextEl.textContent = `今夜は満月（${tonightMoonInfo.name}）が見られます`;
                fullMoonNoticeEl.hidden = false;
            }
            if (nextPhaseTextEl) nextPhaseTextEl.textContent = '今夜が満月';
        } else {
            if (fullMoonNoticeEl) fullMoonNoticeEl.hidden = true;
            if (nextPhaseTextEl) {
                const synodic = 29.53058867;
                const daysToFull = (14.77 - moonData.age + synodic) % synodic;
                if (daysToFull < 1) nextPhaseTextEl.textContent = '満月';
                else if (moonData.age < 14.77) nextPhaseTextEl.textContent = `満月まで${Math.round(daysToFull)}日`;
                else nextPhaseTextEl.textContent = `新月まで${Math.round(synodic - moonData.age)}日`;
            }
        }
    }

    const riseTimeEl = document.getElementById('moonRiseTimeSvg');
    const setTimeEl = document.getElementById('moonSetTimeSvg');
    const riseDirEl = document.getElementById('moonRiseDirSvg');
    const setDirEl = document.getElementById('moonSetDirSvg');

    if (riseTimeEl) riseTimeEl.textContent = moonTimes.rise || '--:--';
    if (setTimeEl) setTimeEl.textContent = moonTimes.set || '--:--';
    if (riseDirEl) riseDirEl.textContent = moonTimes.rise === '--:--' ? '--' : (moonTimes.riseDirJp || '東');
    if (setDirEl) setDirEl.textContent = moonTimes.set === '--:--' ? '--' : (moonTimes.setDirJp || '西');

    updateMoonArcPosition(moonPos, moonTimes, now);
    startMoonPositionTimer();
}

function startMoonPositionTimer() {
    if (moonPositionInterval) clearInterval(moonPositionInterval);
    const LAT = typeof LOCATION_LAT !== 'undefined' ? LOCATION_LAT : 35.7727;
    const LON = typeof LOCATION_LON !== 'undefined' ? LOCATION_LON : 139.8680;

    moonPositionInterval = setInterval(() => {
        if ((typeof document !== 'undefined' && document.hidden) || !cachedMoonTimes) return;
        const now = new Date();
        const moonPos = calculateMoonPosition(now, LAT, LON);
        updateMoonArcPosition(moonPos, cachedMoonTimes, now);
    }, 60000);
}

function calculateMoonPhase(date, overrideAge = null, overrideIllumination = null) {
    const refNewMoon = new Date(Date.UTC(2000, 0, 6, 18, 14, 0));
    const synodic = 29.53058867;
    const daysSinceRef = (date - refNewMoon) / 86400000;
    const age = daysSinceRef % synodic;
    const normalizedAge = (overrideAge !== null && Number.isFinite(Number(overrideAge)))
        ? Number(overrideAge)
        : (age < 0 ? age + synodic : age);
    const phase = normalizedAge / synodic;
    const phaseAngleDeg = phase * 360;
    const elongationDeg = Math.abs(180 - Math.abs(phaseAngleDeg - 180));
    const illumination = (overrideIllumination !== null && Number.isFinite(Number(overrideIllumination)))
        ? Number(overrideIllumination)
        : (1 - Math.cos(elongationDeg * Math.PI / 180)) / 2;

    let phaseName, emoji, fullMoonName = null;

    if (normalizedAge < 0.5) { phaseName = '新月（朔）'; emoji = '🌑'; }
    else if (normalizedAge < 1.5) { phaseName = '二日月（繊月）'; emoji = '🌑'; }
    else if (normalizedAge < 2.5) { phaseName = '三日月'; emoji = '🌒'; }
    else if (normalizedAge < 3.5) { phaseName = '四日月'; emoji = '🌒'; }
    else if (normalizedAge < 4.5) { phaseName = '五日月'; emoji = '🌒'; }
    else if (normalizedAge < 5.5) { phaseName = '六日月'; emoji = '🌒'; }
    else if (normalizedAge < 6.5) { phaseName = '七日月（弓張月）'; emoji = '🌒'; }
    else if (normalizedAge < 7.5) { phaseName = '上弦の月'; emoji = '🌓'; }
    else if (normalizedAge < 8.5) { phaseName = '八日月'; emoji = '🌓'; }
    else if (normalizedAge < 9.5) { phaseName = '九日月'; emoji = '🌓'; }
    else if (normalizedAge < 10.5) { phaseName = '十日夜（とおかんや）'; emoji = '🌔'; }
    else if (normalizedAge < 11.5) { phaseName = '十一日月'; emoji = '🌔'; }
    else if (normalizedAge < 12.5) { phaseName = '十二日月'; emoji = '🌔'; }
    else if (normalizedAge < 13.5) { phaseName = '十三夜'; emoji = '🌔'; }
    else if (normalizedAge < 14.5) { phaseName = '小望月（待宵月）'; emoji = '🌔'; }
    else if (normalizedAge >= 14.5 && normalizedAge < 15.5 && illumination >= 0.95) {
        const moonInfo = FULL_MOON_NAMES[date.getMonth() + 1];
        phaseName = '満月（望月）';
        emoji = '🌕';
        fullMoonName = moonInfo ? moonInfo.name : null;
    }
    else if (normalizedAge < 17.0) { phaseName = '十六夜（いざよい）'; emoji = '🌕'; }
    else if (normalizedAge < 18.0) { phaseName = '立待月'; emoji = '🌖'; }
    else if (normalizedAge < 19.0) { phaseName = '居待月'; emoji = '🌖'; }
    else if (normalizedAge < 20.0) { phaseName = '寝待月'; emoji = '🌖'; }
    else if (normalizedAge < 21.0) { phaseName = '更待月'; emoji = '🌖'; }
    else if (normalizedAge < 22.5) { phaseName = '下弦の月'; emoji = '🌗'; }
    else if (normalizedAge < 23.5) { phaseName = '二十三夜'; emoji = '🌗'; }
    else if (normalizedAge < 24.5) { phaseName = '二十四日月'; emoji = '🌘'; }
    else if (normalizedAge < 25.5) { phaseName = '二十五日月'; emoji = '🌘'; }
    else if (normalizedAge < 26.5) { phaseName = '有明の月'; emoji = '🌘'; }
    else if (normalizedAge < 27.5) { phaseName = '二十七日月'; emoji = '🌘'; }
    else if (normalizedAge < 28.5) { phaseName = '二十八日月'; emoji = '🌘'; }
    else if (normalizedAge < 29.5) { phaseName = '晦日月'; emoji = '🌘'; }
    else { phaseName = '新月（朔）'; emoji = '🌑'; }

    return { age: normalizedAge, phase, illumination, phaseName, emoji, fullMoonName };
}

function calculateMoonPosition(date, lat, lon) {
    const jd = getJulianDate(date);
    const T = (jd - 2451545.0) / 36525;
    const L = (218.3164477 + 481267.88123421 * T) % 360;
    const M = (134.9633964 + 477198.8675055 * T) % 360;
    const Mrad = M * Math.PI / 180;
    const lambdaRad = ((L + 6.29 * Math.sin(Mrad)) % 360) * Math.PI / 180;
    const epsilonRad = (23.439 - 0.00000036 * T) * Math.PI / 180;

    const dec = Math.asin(Math.sin(epsilonRad) * Math.sin(lambdaRad)) * 180 / Math.PI;
    const ra = Math.atan2(Math.cos(epsilonRad) * Math.sin(lambdaRad), Math.cos(lambdaRad)) * 180 / Math.PI;
    const LST = (100.46 + 0.985647 * (jd - 2451545.0) + lon + date.getUTCHours() * 15 + date.getUTCMinutes() * 0.25) % 360;

    let HA = LST - ra;
    if (HA < 0) HA += 360;
    const HARad = HA * Math.PI / 180;
    const latRad = lat * Math.PI / 180;
    const decRad = dec * Math.PI / 180;

    const altitude = Math.asin(
        Math.sin(latRad) * Math.sin(decRad) +
        Math.cos(latRad) * Math.cos(decRad) * Math.cos(HARad)
    ) * 180 / Math.PI;

    const azimuth = Math.atan2(
        Math.sin(HARad),
        Math.cos(HARad) * Math.sin(latRad) - Math.tan(decRad) * Math.cos(latRad)
    ) * 180 / Math.PI + 180;

    return { altitude, azimuth: (azimuth + 360) % 360, maxAltitude: Math.min(90, Math.max(0, 90 - lat + dec)) };
}

function calculateMoonTimes(date, lat, lon) {
    const dayStart = new Date(date);
    dayStart.setHours(0, 0, 0, 0);
    let rise = null, set = null, riseAzimuth = null, setAzimuth = null;
    let prevPos = calculateMoonPosition(dayStart, lat, lon);

    for (let i = 1; i <= 1440; i++) {
        const t = new Date(dayStart.getTime() + i * 60000);
        const currPos = calculateMoonPosition(t, lat, lon);
        const alt1 = prevPos.altitude - 0.95;
        const alt2 = currPos.altitude - 0.95;
        if (alt1 < 0 && alt2 >= 0) {
            const fraction = (0 - alt1) / (alt2 - alt1);
            rise = new Date(t.getTime() - 60000 + fraction * 60000);
            riseAzimuth = prevPos.azimuth + (currPos.azimuth - prevPos.azimuth) * fraction;
        }
        if (alt1 >= 0 && alt2 < 0) {
            const fraction = (0 - alt1) / (alt2 - alt1);
            set = new Date(t.getTime() - 60000 + fraction * 60000);
            setAzimuth = prevPos.azimuth + (currPos.azimuth - prevPos.azimuth) * fraction;
        }
        prevPos = currPos;
    }

    const formatHour = d => d ? d.toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' }) : '--:--';
    const age = calculateMoonPhase(date).age;
    return {
        rise: formatHour(rise),
        set: formatHour(set),
        riseDirJp: riseAzimuth != null ? getJapaneseCompassDirection(riseAzimuth) : (age < 14.77 ? '東南東' : '東北東'),
        setDirJp: setAzimuth != null ? getJapaneseCompassDirection(setAzimuth) : (age < 14.77 ? '西南西' : '西北西'),
        setIsTomorrow: Boolean(rise && !set),
        riseDate: rise,
        setDate: set
    };
}

function getJulianDate(date) {
    let Y = date.getUTCFullYear();
    let M = date.getUTCMonth() + 1;
    const d = date.getUTCDate() + date.getUTCHours() / 24 + date.getUTCMinutes() / 1440;
    if (M <= 2) { Y -= 1; M += 12; }
    const A = Math.floor(Y / 100);
    const B = 2 - A + Math.floor(A / 4);
    return Math.floor(365.25 * (Y + 4716)) + Math.floor(30.6001 * (M + 1)) + d + B - 1524.5;
}

function getJapaneseCompassDirection(azimuth) {
    const directions = ['北', '北北東', '北東', '東北東', '東', '東南東', '南東', '南南東', '南', '南南西', '南西', '西南西', '西', '西北西', '北西', '北北西'];
    return directions[Math.round(azimuth / 22.5) % 16];
}

function updateMoonArcPosition(moonPos, moonTimes, currentTime) {
    const moonCircle = document.getElementById('moonPosition');
    const moonGlow = document.getElementById('moonGlowCircle');
    const moonInfoGroup = document.getElementById('moonCurrentInfoGroup');
    const moonInfoText = document.getElementById('moonCurrentInfoSvg');
    const moonInfoBg = document.getElementById('moonInfoBg');
    if (!moonCircle) return;

    const parseTime = (timeStr) => {
        if (!timeStr || timeStr === '--:--') return null;
        const match = timeStr.replace(/^(翌|前日)/, '').match(/(\d+):(\d+)/);
        return match ? parseInt(match[1], 10) + parseInt(match[2], 10) / 60 : null;
    };

    const riseHour = parseTime(moonTimes.rise);
    const setHour = parseTime(moonTimes.set);
    const currentHour = currentTime.getHours() + currentTime.getMinutes() / 60;

    let t = 0.5;
    if (riseHour !== null && setHour !== null && !moonTimes.setIsTomorrow) {
        if (currentHour >= riseHour && currentHour <= setHour) {
            t = setHour > riseHour ? (currentHour - riseHour) / (setHour - riseHour) : 0.5;
        } else {
            t = currentHour < riseHour ? 0 : 1;
        }
    } else if (riseHour !== null && (moonTimes.setIsTomorrow || setHour === null)) {
        if (currentHour >= riseHour) t = Math.min(0.9, (currentHour - riseHour) / 12);
        else if (moonTimes.setIsTomorrow && setHour !== null && currentHour <= setHour) {
            t = Math.min(0.95, ((24 - riseHour) + currentHour) / ((24 - riseHour) + setHour));
        } else {
            t = 0;
        }
    } else if (riseHour === null && setHour !== null) {
        t = currentHour <= setHour ? 0.5 + (currentHour / setHour) * 0.5 : 1;
    }

    const isVisible = moonPos.altitude > 0;
    if (!isVisible) {
        if (riseHour !== null && currentHour < riseHour) t = 0;
        else if (setHour !== null && currentHour > setHour) t = 1;
    }

    const clampedT = Math.max(0, Math.min(1, t));
    const P0 = { x: 40, y: 138 };
    const P1 = { x: 170, y: -16 };
    const P2 = { x: 300, y: 138 };

    const mt = 1 - clampedT;
    const x = mt * mt * P0.x + 2 * mt * clampedT * P1.x + clampedT * clampedT * P2.x;
    const y = mt * mt * P0.y + 2 * mt * clampedT * P1.y + clampedT * clampedT * P2.y;

    const finalY = isVisible ? y : 138;
    moonCircle.setAttribute('cx', x);
    moonCircle.setAttribute('cy', finalY);
    moonCircle.setAttribute('fill', isVisible ? '#f59e0b' : 'var(--ui-text-muted)');
    moonCircle.style.opacity = isVisible ? '1' : '0.45';

    if (moonGlow) {
        moonGlow.setAttribute('cx', x);
        moonGlow.setAttribute('cy', finalY);
        moonGlow.style.opacity = isVisible ? '1' : '0';
    }

    if (moonInfoGroup && moonInfoText && moonInfoBg) {
        if (isVisible) {
            const label = `${getJapaneseCompassDirection(moonPos.azimuth)} ${Math.round(moonPos.altitude)}°`;
            moonInfoText.textContent = label;
            moonInfoText.setAttribute('fill', 'var(--moon-label-text)');
            const width = Math.max(82, label.length * 10 + 18);
            moonInfoBg.setAttribute('width', width);
            moonInfoBg.setAttribute('x', -width / 2);
            const safeX = Math.max(width / 2 + 8, Math.min(340 - width / 2 - 8, x));
            const safeY = Math.max(30, y - 24);
            moonInfoGroup.setAttribute('transform', `translate(${safeX}, ${safeY})`);
            moonInfoGroup.setAttribute('opacity', '1');
        } else {
            // Place "地平線下" cleanly at center above horizon so it NEVER overlaps rise/set times at x=40 / x=300
            moonInfoText.textContent = '地平線下';
            moonInfoText.setAttribute('fill', 'var(--moon-below-text)');
            moonInfoBg.setAttribute('width', '76');
            moonInfoBg.setAttribute('x', '-38');
            moonInfoGroup.setAttribute('transform', 'translate(170, 106)');
            moonInfoGroup.setAttribute('opacity', '0.92');
        }
    }
}

document.addEventListener('DOMContentLoaded', loadMoonData);
