// =====================================================
// init.js - アプリケーション初期化・ライフサイクル・イベント制御
// =====================================================
// Page Visibility API による省電力バックグラウンド制御、
// フローティング Pull-to-Refresh、時間範囲切替、リサイズ再描画を管理。

// =====================================================
// PULL-TO-REFRESH (Zero-CLS Floating Indicator)
// =====================================================
(function () {
    let startY = 0;
    let currentY = 0;
    let isPulling = false;
    let isRefreshing = false;
    const THRESHOLD = 70;
    const MAX_PULL = 100;

    const indicator = document.getElementById('pullRefreshIndicator');
    const textEl = document.getElementById('pullRefreshText');
    const arrowEl = document.getElementById('pullRefreshArrow');
    const spinnerEl = indicator ? indicator.querySelector('.pull-refresh-spinner') : null;

    if (!indicator) return;

    document.addEventListener('touchstart', (e) => {
        if (window.scrollY <= 0 && !isRefreshing && e.touches && e.touches.length === 1) {
            startY = e.touches[0].pageY;
            currentY = startY;
            isPulling = true;
        }
    }, { passive: true });

    document.addEventListener('touchmove', (e) => {
        if (!isPulling || isRefreshing || !e.touches || !e.touches.length) return;

        currentY = e.touches[0].pageY;
        const pullDistance = Math.min(currentY - startY, MAX_PULL);

        if (pullDistance > 12 && window.scrollY <= 0) {
            e.preventDefault();
            const progress = Math.min(pullDistance / THRESHOLD, 1);
            const isReady = pullDistance >= THRESHOLD;

            indicator.classList.add('visible', 'pulling');
            indicator.classList.toggle('ready', isReady);

            if (spinnerEl) {
                spinnerEl.style.transform = `rotate(${Math.round(progress * 360)}deg)`;
            }
            if (textEl) {
                textEl.textContent = isReady ? '離して更新' : '引っ張って更新';
            }
            if (arrowEl) {
                arrowEl.style.display = 'inline';
            }
        }
    }, { passive: false });

    document.addEventListener('touchend', async () => {
        if (!isPulling || isRefreshing) return;

        const pullDistance = currentY - startY;
        if (pullDistance >= THRESHOLD && window.scrollY <= 0) {
            isRefreshing = true;
            if (navigator.vibrate) navigator.vibrate(25);

            indicator.classList.remove('pulling', 'ready');
            indicator.classList.add('refreshing');
            if (arrowEl) arrowEl.style.display = 'none';
            if (spinnerEl) spinnerEl.style.transform = '';
            if (textEl) textEl.textContent = '更新中...';

            try {
                if (typeof fetchAll === 'function') {
                    await fetchAll();
                }
                if (textEl) textEl.textContent = '更新完了';
                if (navigator.vibrate) navigator.vibrate([15, 50, 15]);
            } catch (err) {
                if (textEl) textEl.textContent = '更新エラー';
                console.error('Pull refresh error:', err);
            }

            setTimeout(() => {
                indicator.classList.remove('visible', 'refreshing');
                if (textEl) textEl.textContent = '引っ張って更新';
                if (arrowEl) arrowEl.style.display = 'inline';
                isRefreshing = false;
            }, 700);
        } else {
            indicator.classList.remove('visible', 'pulling', 'ready');
            if (spinnerEl) spinnerEl.style.transform = '';
        }

        isPulling = false;
        startY = 0;
        currentY = 0;
    }, { passive: true });
})();

// =====================================================
// VISIBILITY-AWARE SCHEDULER & LIFECYCLE
// =====================================================
let _countdownTimerId = null;
let _pollTimerId = null;
let _lastSensorFetchAt = 0;
let _lastForecastFetchAt = 0;
let _lastMoonFetchAt = 0;

function stopDashboardSchedulers() {
    if (_countdownTimerId !== null) {
        clearInterval(_countdownTimerId);
        _countdownTimerId = null;
    }
    if (_pollTimerId !== null) {
        clearInterval(_pollTimerId);
        _pollTimerId = null;
    }
}

function startDashboardSchedulers() {
    stopDashboardSchedulers();
    if (document.hidden) return;

    nextUpdateTime = Date.now() + UPDATE_INTERVAL;
    if (typeof updateCountdown === 'function') updateCountdown();

    _countdownTimerId = setInterval(() => {
        if (!document.hidden && typeof updateCountdown === 'function') {
            updateCountdown();
        }
    }, 1000);

    _pollTimerId = setInterval(() => {
        if (document.hidden) return;
        _lastSensorFetchAt = Date.now();
        nextUpdateTime = _lastSensorFetchAt + UPDATE_INTERVAL;
        if (typeof fetchAll === 'function') fetchAll();
    }, UPDATE_INTERVAL);
}

async function handleVisibilityResume() {
    if (document.hidden) {
        stopDashboardSchedulers();
        return;
    }

    const now = Date.now();
    const sensorInterval = typeof UPDATE_INTERVAL === 'number' ? UPDATE_INTERVAL : 60000;
    const forecastInterval = typeof JMA_FORECAST_INTERVAL === 'number' ? JMA_FORECAST_INTERVAL : 900000;
    const moonInterval = typeof MOON_REFRESH_INTERVAL === 'number' ? MOON_REFRESH_INTERVAL : 1800000;

    if (now - _lastSensorFetchAt >= sensorInterval && typeof fetchAll === 'function') {
        _lastSensorFetchAt = now;
        fetchAll();
    }
    if (now - _lastForecastFetchAt >= forecastInterval && typeof loadJmaForecast === 'function') {
        _lastForecastFetchAt = now;
        loadJmaForecast(true);
    }
    if (now - _lastMoonFetchAt >= moonInterval && typeof loadMoonData === 'function') {
        _lastMoonFetchAt = now;
        loadMoonData();
    }

    if (typeof renderVisibleCharts === 'function') {
        renderVisibleCharts();
    }
    startDashboardSchedulers();
}

// 互換性のための即時数値更新ヘルパー（0.0 からの過剰なカウントアップは行わない）
window.animateNumber = function (elementId, newValue, suffix = '') {
    const element = document.getElementById(elementId);
    if (!element) return;
    element.textContent = `${newValue}${suffix}`;
};

function initChartRangeSelector() {
    const selector = document.getElementById('chartRangeSelector');
    if (!selector) return;

    let savedHours = 24;
    try {
        const parsed = parseInt(localStorage.getItem('chartHours'), 10);
        if ([3, 6, 12, 24].includes(parsed)) savedHours = parsed;
    } catch (e) {}

    const buttons = selector.querySelectorAll('.range-btn');
    buttons.forEach((btn) => {
        const h = parseInt(btn.dataset.hours, 10);
        const active = h === savedHours;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-pressed', String(active));
    });

    selector.addEventListener('click', (e) => {
        const btn = e.target.closest('.range-btn');
        if (!btn) return;

        const hours = parseInt(btn.dataset.hours, 10);
        if (![3, 6, 12, 24].includes(hours) || hours === currentChartHours) return;

        buttons.forEach((b) => {
            const active = b === btn;
            b.classList.toggle('active', active);
            b.setAttribute('aria-pressed', String(active));
        });

        try {
            localStorage.setItem('chartHours', String(hours));
        } catch (err) {}

        if (typeof updateChart24h === 'function') {
            updateChart24h(hours);
        }
    });
}

async function init() {
    const now = Date.now();
    _lastSensorFetchAt = now;
    _lastForecastFetchAt = now;
    _lastMoonFetchAt = now;

    if (typeof fetchAll === 'function') {
        await fetchAll();
    }
    if (typeof loadSunTimes === 'function') {
        loadSunTimes();
    }

    startDashboardSchedulers();

    document.addEventListener('visibilitychange', handleVisibilityResume);

    let resizeTimeout;
    window.addEventListener('resize', () => {
        clearTimeout(resizeTimeout);
        resizeTimeout = setTimeout(() => {
            if (typeof renderVisibleCharts === 'function') {
                renderVisibleCharts(true);
            } else if (typeof updateCharts === 'function') {
                updateCharts();
            }
        }, 200);
    });
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
        initChartRangeSelector();
        init();
    }, { once: true });
} else {
    initChartRangeSelector();
    init();
}
