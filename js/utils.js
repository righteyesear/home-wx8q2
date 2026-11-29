// =====================================================
// utils.js - テーマ・表示モード・CSV/日時パース・共通計算
// =====================================================

function showAppToast(message, durationMs = 3600) {
    if (typeof document === 'undefined') return false;
    const toast = document.getElementById('appToast');
    if (!toast) return false;
    toast.textContent = String(message || '');
    toast.classList.add('is-visible');
    clearTimeout(showAppToast._timer);
    showAppToast._timer = setTimeout(() => {
        toast.classList.remove('is-visible');
    }, durationMs);
    return true;
}

// Theme toggle: light <-> dark
function toggleTheme() {
    const currentTheme = typeof themeSetting !== 'undefined' ? themeSetting : 'dark';
    themeSetting = currentTheme === 'light' ? 'dark' : 'light';
    try {
        if (typeof localStorage !== 'undefined') {
            localStorage.setItem('theme', themeSetting);
        }
    } catch (e) {}
    applyTheme();
}

function applyTheme() {
    let isLight = false;
    const currentTheme = typeof themeSetting !== 'undefined' ? themeSetting : 'dark';

    if (currentTheme === 'light') {
        isLight = true;
    } else if (currentTheme === 'dark') {
        isLight = false;
    } else {
        themeSetting = 'dark';
        try {
            if (typeof localStorage !== 'undefined') {
                localStorage.setItem('theme', 'dark');
            }
        } catch (e) {}
        isLight = false;
    }

    if (typeof document === 'undefined') return;

    document.documentElement?.classList?.toggle('light-mode', isLight);

    const iconEl = document.getElementById('themeIcon');
    const textEl = document.getElementById('themeText');

    if (isLight) {
        if (iconEl) {
            iconEl.setAttribute?.('aria-hidden', 'true');
            iconEl.innerHTML = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/></svg>';
        }
        if (textEl) textEl.textContent = 'ライト';
    } else {
        if (iconEl) {
            iconEl.setAttribute?.('aria-hidden', 'true');
            iconEl.innerHTML = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>';
        }
        if (textEl) textEl.textContent = 'ダーク';
    }

    document.querySelector('meta[name="color-scheme"]')?.setAttribute('content', isLight ? 'light' : 'dark');
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', isLight ? '#f1f5f9' : '#080f1a');

    // Sync active Chart.js instances & precipitation chart colors immediately
    if (typeof refreshChartsTheme === 'function') {
        refreshChartsTheme();
    } else if (typeof charts !== 'undefined' && charts && typeof setTimeout === 'function') {
        setTimeout(() => {
            Object.values(charts).forEach(chart => {
                if (chart && typeof chart.resize === 'function') chart.resize();
            });
        }, 60);
    }
    if (typeof refreshPrecipChartTheme === 'function') {
        refreshPrecipChartTheme();
    }
}

// =====================================================
// View Mode toggle: Normal <-> Compact (Simple)
// =====================================================
function toggleViewMode() {
    if (typeof document === 'undefined' || !document.body) return;
    const isSimple = document.body.classList.toggle('simple-mode');
    try {
        if (typeof localStorage !== 'undefined') {
            localStorage.setItem('viewMode', isSimple ? 'simple' : 'normal');
        }
    } catch (e) {}
    updateModeUI(isSimple);

    if (typeof charts !== 'undefined' && charts && typeof setTimeout === 'function') {
        setTimeout(() => {
            Object.values(charts).forEach(chart => {
                if (chart && typeof chart.resize === 'function') chart.resize();
            });
        }, 60);
    }
}

function updateModeUI(isSimple) {
    if (typeof document === 'undefined') return;
    const btn = document.getElementById('modeToggle');
    const iconEl = document.getElementById('modeIcon');
    const textEl = document.getElementById('modeText');
    if (btn) btn.setAttribute('aria-pressed', String(Boolean(isSimple)));

    if (isSimple) {
        if (iconEl) {
            iconEl.innerHTML = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><rect width="18" height="18" x="3" y="3" rx="2"/><path d="M3 9h18"/></svg>';
        }
        if (textEl) textEl.textContent = 'コンパクト';
    } else {
        if (iconEl) {
            iconEl.innerHTML = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><rect width="7" height="7" x="3" y="3" rx="1"/><rect width="7" height="7" x="14" y="3" rx="1"/><rect width="7" height="7" x="14" y="14" rx="1"/><rect width="7" height="7" x="3" y="14" rx="1"/></svg>';
        }
        if (textEl) textEl.textContent = '通常モード';
    }
}

function initViewMode() {
    if (typeof document === 'undefined' || !document.body) return;
    let savedMode = 'normal';
    try {
        if (typeof localStorage !== 'undefined') {
            savedMode = localStorage.getItem('viewMode') || 'normal';
        }
    } catch (e) {}
    const isSimple = savedMode === 'simple';
    document.body.classList.toggle('simple-mode', isSimple);
    updateModeUI(isSimple);
}

if (typeof document !== 'undefined') {
    applyTheme();
    initViewMode();
}

if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('storage', (event) => {
        if (event && event.key !== null && event.key !== 'theme') return;
        let savedTheme = null;
        try {
            savedTheme = typeof localStorage !== 'undefined' ? localStorage.getItem('theme') : null;
        } catch (e) {
            savedTheme = event ? event.newValue : null;
        }
        const nextTheme = savedTheme === 'light' ? 'light' : 'dark';
        if (typeof themeSetting !== 'undefined' && themeSetting === nextTheme) return;
        themeSetting = nextTheme;
        applyTheme();
    });
}

// =====================================================
// 共通 気象・日時ユーティリティ（Safari/WebKit完全互換）
// =====================================================

function calculateDewPointC(temp, humidity) {
    const t = Number(temp);
    const rh = Math.max(1, Math.min(100, Number(humidity) || 0));
    if (!Number.isFinite(t)) return null;
    const a = 17.625;
    const b = 243.04;
    const gamma = Math.log(rh / 100) + (a * t) / (b + t);
    return (b * gamma) / (a - gamma);
}

function getJstNowParts(now = new Date()) {
    const parts = Object.fromEntries(
        new Intl.DateTimeFormat('en-US', {
            timeZone: 'Asia/Tokyo',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
            hourCycle: 'h23'
        }).formatToParts(now).map(p => [p.type, Number(p.value)])
    );
    return {
        year: parts.year,
        month: parts.month,
        day: parts.day,
        hour: parts.hour,
        minute: parts.minute,
        dateKey: `${parts.year}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}`
    };
}

/**
 * Google Sheets CSV / ISO / YYYY/MM/DD H:mm:ss を全ブラウザ（iOS Safari含む）で安全にJST Date化
 */
function parseFlexibleJstDate(raw) {
    const text = String(raw || '').trim().replace(/^"|"$/g, '');
    if (!text) return null;

    // YYYY-MM-DD[ T]H:mm[:ss] or YYYY/MM/DD[ T]H:mm[:ss]
    const dtMatch = text.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?(.*)$/);
    if (dtMatch) {
        const [, y, m, d, hh = '00', mm = '00', ss = '00', tzRest = ''] = dtMatch;
        const isoBase = `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}T${hh.padStart(2, '0')}:${mm}:${ss}`;
        const hasTz = /[Zz]|[+-]\d{2}:?\d{2}$/.test(tzRest.trim());
        const parsed = new Date(hasTz ? `${isoBase}${tzRest.trim()}` : `${isoBase}+09:00`);
        return Number.isFinite(parsed.getTime()) ? parsed : null;
    }

    const fallback = new Date(text);
    return Number.isFinite(fallback.getTime()) ? fallback : null;
}

function splitCsvRow(line) {
    const cols = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') {
            if (inQuotes && line[i + 1] === '"') {
                current += '"';
                i++;
            } else {
                inQuotes = !inQuotes;
            }
        } else if (ch === ',' && !inQuotes) {
            cols.push(current.trim());
            current = '';
        } else {
            current += ch;
        }
    }
    cols.push(current.trim());
    return cols;
}

// =====================================================
// CSV パース関数（異常値 0.0/0.0 はコピー水増しせず除外）
// =====================================================

function parseSummaryCSV(csv) {
    const lines = String(csv || '').trim().split(/\r?\n/);
    const summary = {};
    for (const line of lines) {
        const [label = '', value = ''] = splitCsvRow(line);
        if (label.includes('今日の最高')) summary.todayHigh = parseFloat(value);
        else if (label.includes('今日の最低')) summary.todayLow = parseFloat(value);
        else if (label.includes('年間最高')) summary.yearHigh = parseFloat(value);
        else if (label.includes('年間最低')) summary.yearLow = parseFloat(value);
        else if (label.includes('現在の気温')) summary.currentTemp = parseFloat(value);
        else if (label.includes('現在の湿度')) summary.currentHumidity = parseFloat(value);
        else if (label.includes('データ件数')) summary.dataCount = parseInt(value, 10);
    }
    return summary;
}

function parseDailyCSV(csv) {
    return String(csv || '').trim().split(/\r?\n/).slice(1).map(line => {
        const [dateStr, maxStr, minStr] = splitCsvRow(line);
        const d = parseFlexibleJstDate(dateStr);
        const max = parseFloat(maxStr);
        const min = parseFloat(minStr);
        if (!d || !Number.isFinite(max) || !Number.isFinite(min)) return null;
        if (max === 0.0 && min === 0.0) return null;
        return { date: d, max, min };
    }).filter(Boolean).sort((a, b) => a.date - b.date);
}

function parseRecentCSV(csv) {
    return String(csv || '').trim().split(/\r?\n/).slice(1).map(line => {
        const [dateStr, tempStr, humStr] = splitCsvRow(line);
        const d = parseFlexibleJstDate(dateStr);
        const temperature = parseFloat(tempStr);
        const humidity = parseFloat(humStr);
        if (!d || !Number.isFinite(temperature)) return null;
        if (temperature === 0.0 && humidity === 0.0) return null;
        return {
            date: d,
            temperature,
            humidity: Number.isFinite(humidity) ? humidity : null
        };
    }).filter(Boolean).sort((a, b) => a.date - b.date);
}

// Simple markdown to HTML converter (Contract: must remain a top-level function declaration)
function simpleMarkdownToHtml(text) {
    const escaped = String(text)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    return escaped
        .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
        .replace(/\*(.+?)\*/g, '<em>$1</em>')
        .replace(/\n/g, '<br>');
}
