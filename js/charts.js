// =====================================================
// charts.js - 差分更新・遅延描画・テーマ連動グラフエンジン
// =====================================================

let currentChartHours = 24;
try {
    currentChartHours = parseInt(localStorage.getItem('chartHours'), 10) || 24;
} catch (e) {}

const _dirtyCharts = new Set(['chart24h', 'chartWeek', 'chartMonthly', 'chartYearly']);

function markChartsDirty(ids) {
    (ids || ['chart24h', 'chartWeek', 'chartMonthly', 'chartYearly']).forEach(id => _dirtyCharts.add(id));
}

function isCanvasVisible(canvasId) {
    if (typeof document === 'undefined') return false;
    const canvas = document.getElementById(canvasId);
    if (!canvas) return false;
    const panel = canvas.closest('[role="tabpanel"], .chart-card');
    if (panel && panel.hidden) return false;
    return canvas.offsetParent !== null;
}

function getChartThemeTokens() {
    const isLight = typeof document !== 'undefined' && document.documentElement.classList.contains('light-mode');
    const isLarge = typeof document !== 'undefined' && document.documentElement.classList.contains('font-large');
    const style = typeof getComputedStyle === 'function' && typeof document !== 'undefined'
        ? getComputedStyle(document.documentElement)
        : null;
    const read = (name, fallback) => {
        const val = style?.getPropertyValue(name)?.trim();
        return val || fallback;
    };
    const scale = isLarge ? 1.1 : 1;
    const isNarrow = typeof window !== 'undefined' && window.innerWidth <= 420;
    const isMobile = typeof window !== 'undefined' && window.innerWidth <= 640;

    return {
        isLight,
        isMobile,
        isNarrow,
        tickFontSize: Math.round((isNarrow ? 9.5 : isMobile ? 10 : 11) * scale),
        legendFontSize: Math.round((isMobile ? 11 : 12) * scale),
        text: read('--chart-text', isLight ? '#475569' : '#9fb0c7'),
        grid: read('--chart-grid', isLight ? 'rgba(15, 23, 42, 0.10)' : 'rgba(148, 163, 184, 0.12)'),
        tooltipBg: read('--chart-tooltip-bg', isLight ? 'rgba(255, 255, 255, 0.98)' : 'rgba(8, 15, 26, 0.96)'),
        tooltipTitle: read('--chart-tooltip-title', isLight ? '#0f172a' : '#f1f5f9'),
        tooltipBody: read('--chart-tooltip-body', isLight ? '#334155' : '#cbd5e1'),
        tooltipBorder: read('--chart-tooltip-border', isLight ? 'rgba(15, 23, 42, 0.15)' : 'rgba(148, 163, 184, 0.24)'),
        temp: read('--chart-temp', isLight ? '#c2410c' : '#fb923c'),
        prev: read('--chart-prev', isLight ? '#64748b' : '#94a3b8'),
        humidityFill: read('--chart-humidity-fill', isLight ? 'rgba(3, 105, 161, 0.12)' : 'rgba(56, 189, 248, 0.14)'),
        humidityTick: read('--chart-humidity-tick', isLight ? '#0369a1' : '#38bdf8'),
        dotStroke: read('--chart-dot-stroke', isLight ? '#ffffff' : '#0f1826'),
        weekLine: isLight ? '#4f46e5' : '#a78bfa',
        weekFill: isLight ? 'rgba(79, 70, 229, 0.08)' : 'rgba(167, 139, 250, 0.12)',
        highBar: isLight ? 'rgba(194, 65, 12, 0.78)' : 'rgba(248, 113, 113, 0.78)',
        highLine: isLight ? '#c2410c' : '#f87171',
        lowBar: isLight ? 'rgba(3, 105, 161, 0.75)' : 'rgba(96, 165, 250, 0.78)',
        lowLine: isLight ? '#0369a1' : '#60a5fa'
    };
}

function buildBaseChartOptions(tokens) {
    return {
        responsive: true,
        maintainAspectRatio: false,
        interaction: {
            intersect: false,
            mode: 'index',
            axis: 'x'
        },
        animation: { duration: 140 },
        resizeDelay: 80,
        layout: { padding: { left: 4, right: 8, top: 4, bottom: 4 } },
        elements: {
            point: { radius: 0, hoverRadius: 5, hitRadius: 12 },
            line: { tension: 0.3 }
        },
        plugins: {
            legend: {
                labels: {
                    color: tokens.text,
                    font: { size: tokens.legendFontSize, weight: '600' },
                    usePointStyle: true,
                    padding: 16
                }
            },
            tooltip: {
                enabled: true,
                backgroundColor: tokens.tooltipBg,
                titleColor: tokens.tooltipTitle,
                bodyColor: tokens.tooltipBody,
                borderColor: tokens.tooltipBorder,
                borderWidth: 1,
                padding: 12,
                cornerRadius: 10,
                displayColors: true,
                titleFont: { weight: '600' },
                position: 'nearest',
                callbacks: {
                    label: function (context) {
                        let label = context.dataset.label || '';
                        if (label) label += ': ';
                        if (context.parsed.y !== null && context.parsed.y !== undefined) {
                            const unit = label.includes('湿度') ? '%' : '℃';
                            label += context.parsed.y.toFixed(1) + unit;
                        }
                        return label;
                    }
                }
            }
        },
        scales: {
            x: {
                grid: { color: tokens.grid },
                ticks: {
                    color: tokens.text,
                    font: { size: tokens.tickFontSize },
                    maxRotation: 0,
                    autoSkip: true,
                    autoSkipPadding: 14
                }
            },
            y: {
                grid: { color: tokens.grid },
                ticks: {
                    color: tokens.text,
                    font: { size: tokens.tickFontSize },
                    callback: value => `${value}℃`
                }
            }
        }
    };
}

const crosshairPlugin = {
    id: 'crosshair',
    beforeDatasetsDraw: (chart) => {
        if (chart.canvas?.id !== 'chart24h') return;
        const yScale = chart.scales?.y;
        const area = chart.chartArea;
        if (!yScale || !area) return;

        const ctx = chart.ctx;
        ctx.save();
        const topY = Math.max(area.top, Math.min(area.bottom, yScale.getPixelForValue(25)));
        const bottomY = Math.max(area.top, Math.min(area.bottom, yScale.getPixelForValue(18)));
        if (bottomY > topY) {
            ctx.fillStyle = 'rgba(74, 222, 128, 0.05)';
            ctx.fillRect(area.left, topY, area.right - area.left, bottomY - topY);
        }
        if (yScale.min <= 0 && yScale.max >= 0) {
            const zeroY = yScale.getPixelForValue(0);
            ctx.beginPath();
            ctx.moveTo(area.left, zeroY);
            ctx.lineTo(area.right, zeroY);
            ctx.lineWidth = 1;
            ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
            ctx.setLineDash([4, 4]);
            ctx.stroke();
        }
        ctx.restore();
    },
    afterDraw: (chart) => {
        const ctx = chart.ctx;
        const tokens = getChartThemeTokens();
        if (chart.tooltip?._active?.length) {
            const x = chart.tooltip._active[0].element.x;
            ctx.save();
            ctx.beginPath();
            ctx.moveTo(x, chart.chartArea.top);
            ctx.lineTo(x, chart.chartArea.bottom);
            ctx.lineWidth = 1;
            ctx.strokeStyle = tokens.grid;
            ctx.setLineDash([4, 4]);
            ctx.stroke();
            ctx.restore();
        }
        if (chart.canvas?.id === 'chart24h') {
            const meta = chart.getDatasetMeta(0);
            const lastPoint = meta?.data?.[meta.data.length - 1];
            if (lastPoint && Number.isFinite(lastPoint.x) && Number.isFinite(lastPoint.y)) {
                ctx.save();
                ctx.beginPath();
                ctx.arc(lastPoint.x, lastPoint.y, 7.5, 0, Math.PI * 2);
                ctx.fillStyle = tokens.isLight ? 'rgba(194, 65, 12, 0.18)' : 'rgba(251, 146, 60, 0.24)';
                ctx.fill();

                ctx.beginPath();
                ctx.arc(lastPoint.x, lastPoint.y, 4, 0, Math.PI * 2);
                ctx.fillStyle = tokens.temp;
                ctx.fill();
                ctx.lineWidth = 2;
                ctx.strokeStyle = tokens.dotStroke;
                ctx.stroke();
                ctx.restore();
            }
        }
    }
};

function renderVisibleCharts(force = false) {
    if (typeof Chart === 'undefined') return;
    if (isCanvasVisible('chart24h') && (force || _dirtyCharts.has('chart24h'))) {
        updateChart24h(currentChartHours);
    }
    if (isCanvasVisible('chartWeek') && (force || _dirtyCharts.has('chartWeek'))) {
        updateChartWeek();
    }
    if (isCanvasVisible('chartMonthly') && (force || _dirtyCharts.has('chartMonthly'))) {
        updateChartMonthly();
    }
    if (isCanvasVisible('chartYearly') && (force || _dirtyCharts.has('chartYearly'))) {
        updateChartYearly();
    }
}

function refreshChartsTheme() {
    markChartsDirty(['chart24h', 'chartWeek', 'chartMonthly', 'chartYearly']);
    renderVisibleCharts(true);
}

function updateCharts() {
    markChartsDirty(['chart24h', 'chartWeek', 'chartMonthly', 'chartYearly']);
    renderVisibleCharts(true);
}

function updateChart24h(hours = 24) {
    if (typeof Chart === 'undefined') return;
    currentChartHours = hours;
    const titleEl = document.getElementById('chart24hTitle');
    if (titleEl) titleEl.textContent = `直近${hours}時間の気温・湿度`;

    // 単一高精細ソースである recentData を優先し、2シート混入のノコギリ波を防ぐ
    const sourceData = recentData.length > 0 ? recentData : weeklyData;
    if (!sourceData.length) return;
    if (!isCanvasVisible('chart24h')) {
        _dirtyCharts.add('chart24h');
        return;
    }

    const now = Date.now();
    const cutoffMain = new Date(now - hours * 60 * 60 * 1000);
    const cutoffPrev = new Date(now - hours * 2 * 60 * 60 * 1000);

    const chartData = sourceData.filter(d => d.date >= cutoffPrev).sort((a, b) => a.date - b.date);
    const mainData = chartData.filter(d => d.date >= cutoffMain);
    const tempData = mainData.map(d => ({ x: d.date, y: d.temperature }));
    const humidData = mainData.filter(d => d.humidity != null).map(d => ({ x: d.date, y: d.humidity }));
    const prevData = chartData
        .filter(d => d.date < cutoffMain)
        .map(d => ({
            x: new Date(d.date.getTime() + hours * 60 * 60 * 1000),
            y: d.temperature
        }));

    const prevLabel = hours === 24 ? '前日の気温' : `前の${hours}時間の気温`;
    const tokens = getChartThemeTokens();
    const baseOptions = buildBaseChartOptions(tokens);

    const ticksConfig = {
        3: { maxTicks: tokens.isNarrow ? 3 : tokens.isMobile ? 4 : 7, format: 'H:mm' },
        6: { maxTicks: tokens.isNarrow ? 3 : tokens.isMobile ? 4 : 7, format: 'H:mm' },
        12: { maxTicks: tokens.isNarrow ? 4 : tokens.isMobile ? 5 : 8, format: 'H:mm' },
        24: { maxTicks: tokens.isNarrow ? 4 : tokens.isMobile ? 5 : 10, format: tokens.isNarrow ? 'H時' : 'M/d H時' }
    };
    const xConfig = ticksConfig[hours] || ticksConfig[24];

    const datasets = [
        {
            label: '気温',
            data: tempData,
            borderColor: tokens.temp,
            backgroundColor: 'transparent',
            fill: false,
            tension: 0.35,
            borderWidth: 2.6,
            pointRadius: 0,
            pointHoverRadius: 5,
            yAxisID: 'y',
            order: 1
        },
        {
            label: prevLabel,
            data: prevData,
            borderColor: tokens.prev,
            borderDash: [4, 4],
            backgroundColor: 'transparent',
            fill: false,
            tension: 0.35,
            borderWidth: 1.5,
            pointRadius: 0,
            pointHoverRadius: 4,
            yAxisID: 'y',
            order: 2,
            spanGaps: true
        },
        {
            label: '湿度',
            data: humidData,
            borderColor: 'transparent',
            backgroundColor: tokens.humidityFill,
            fill: true,
            tension: 0.35,
            borderWidth: 0,
            pointRadius: 0,
            pointHoverRadius: 0,
            pointHitRadius: 0,
            yAxisID: 'y1',
            order: 3
        }
    ];

    const options = {
        ...baseOptions,
        scales: {
            x: {
                type: 'time',
                time: {
                    unit: 'hour',
                    displayFormats: { hour: xConfig.format, day: 'M/d' },
                    tooltipFormat: 'M/d H:mm'
                },
                min: cutoffMain,
                max: new Date(now),
                ticks: {
                    color: tokens.text,
                    font: { size: tokens.tickFontSize },
                    maxTicksLimit: xConfig.maxTicks,
                    maxRotation: 0,
                    autoSkip: true,
                    autoSkipPadding: 14
                },
                grid: { color: tokens.grid }
            },
            y: {
                grid: { color: tokens.grid },
                position: 'left',
                title: { display: !tokens.isMobile, text: '℃', color: tokens.temp, font: { size: 11, weight: '600' } },
                ticks: {
                    color: tokens.temp,
                    font: { size: tokens.tickFontSize },
                    callback: value => `${value}℃`
                }
            },
            y1: {
                grid: { drawOnChartArea: false },
                position: 'right',
                title: { display: !tokens.isMobile, text: '%', color: tokens.humidityTick, font: { size: 11, weight: '600' } },
                ticks: {
                    color: tokens.humidityTick,
                    font: { size: tokens.tickFontSize },
                    callback: value => `${value}%`
                }
            }
        },
        plugins: {
            ...baseOptions.plugins,
            tooltip: {
                ...baseOptions.plugins.tooltip,
                filter: item => item.dataset.label === '気温' || item.dataset.label === '湿度',
                callbacks: {
                    ...baseOptions.plugins.tooltip.callbacks,
                    afterBody: function (tooltipItems) {
                        if (!tooltipItems.length) return '';
                        const hoveredTime = tooltipItems[0].parsed.x;
                        const prevPoint = prevData.find(d => {
                            const t = d.x.getTime ? d.x.getTime() : d.x;
                            return Math.abs(t - hoveredTime) < 2 * 60 * 1000;
                        });
                        return prevPoint ? `${prevLabel}: ${prevPoint.y.toFixed(1)}℃` : '';
                    }
                }
            }
        }
    };

    const canvas = document.getElementById('chart24h');
    if (!canvas) return;
    if (charts.chart24h) {
        charts.chart24h.data.datasets = datasets;
        charts.chart24h.options = options;
        charts.chart24h.update('none');
    } else {
        charts.chart24h = new Chart(canvas.getContext('2d'), {
            type: 'line',
            plugins: [crosshairPlugin],
            data: { datasets },
            options
        });
    }
    _dirtyCharts.delete('chart24h');
}

function updateChartWeek() {
    if (typeof Chart === 'undefined') return;
    const sourceData = weeklyData.length > 0 ? weeklyData : recentData;
    if (!sourceData.length) return;
    if (!isCanvasVisible('chartWeek')) {
        _dirtyCharts.add('chartWeek');
        return;
    }

    const step = Math.max(1, Math.floor(sourceData.length / 260));
    const sampled = sourceData.filter((_, i) => i % step === 0);
    const days = ['日', '月', '火', '水', '木', '金', '土'];
    const labels = sampled.map(d => {
        const date = d.date.toLocaleDateString('ja-JP', { month: 'numeric', day: 'numeric' });
        const day = days[d.date.getDay()];
        const time = d.date.toLocaleTimeString('ja-JP', { hour: '2-digit' });
        return `${date}(${day}) ${time}`;
    });
    const tokens = getChartThemeTokens();
    const options = buildBaseChartOptions(tokens);
    options.scales.x.ticks.maxTicksLimit = tokens.isMobile ? 5 : 9;

    const data = {
        labels,
        datasets: [{
            label: '気温',
            data: sampled.map(d => d.temperature),
            borderColor: tokens.weekLine,
            backgroundColor: tokens.weekFill,
            fill: true,
            tension: 0.35,
            borderWidth: 2,
            pointRadius: 0,
            pointHoverRadius: 5
        }]
    };

    const canvas = document.getElementById('chartWeek');
    if (!canvas) return;
    if (charts.chartWeek) {
        charts.chartWeek.data = data;
        charts.chartWeek.options = options;
        charts.chartWeek.update('none');
    } else {
        charts.chartWeek = new Chart(canvas.getContext('2d'), {
            type: 'line',
            plugins: [crosshairPlugin],
            data,
            options
        });
    }
    _dirtyCharts.delete('chartWeek');
}

function updateChartMonthly() {
    if (typeof Chart === 'undefined' || !dailyData.length) return;
    if (!isCanvasVisible('chartMonthly')) {
        _dirtyCharts.add('chartMonthly');
        return;
    }

    const monthly = {};
    dailyData.forEach(d => {
        const key = `${d.date.getFullYear()}-${String(d.date.getMonth() + 1).padStart(2, '0')}`;
        if (!monthly[key]) monthly[key] = { temps: [], mins: [], date: new Date(d.date.getFullYear(), d.date.getMonth(), 1) };
        monthly[key].temps.push(d.max);
        monthly[key].mins.push(d.min);
    });
    const items = Object.values(monthly)
        .map(m => ({ date: m.date, max: Math.max(...m.temps), min: Math.min(...m.mins) }))
        .sort((a, b) => a.date - b.date);

    const tokens = getChartThemeTokens();
    const options = buildBaseChartOptions(tokens);
    options.scales.x.ticks.maxTicksLimit = tokens.isMobile ? 6 : 12;

    const data = {
        labels: items.map(d => d.date.toLocaleDateString('ja-JP', { year: '2-digit', month: 'short' })),
        datasets: [
            { label: '最高', data: items.map(d => d.max), backgroundColor: tokens.highBar, borderColor: tokens.highLine, borderWidth: 0, borderRadius: 5 },
            { label: '最低', data: items.map(d => d.min), backgroundColor: tokens.lowBar, borderColor: tokens.lowLine, borderWidth: 0, borderRadius: 5 }
        ]
    };

    const canvas = document.getElementById('chartMonthly');
    if (!canvas) return;
    if (charts.chartMonthly) {
        charts.chartMonthly.data = data;
        charts.chartMonthly.options = options;
        charts.chartMonthly.update('none');
    } else {
        charts.chartMonthly = new Chart(canvas.getContext('2d'), {
            type: 'bar',
            plugins: [crosshairPlugin],
            data,
            options
        });
    }
    _dirtyCharts.delete('chartMonthly');
}

function updateChartYearly() {
    if (typeof Chart === 'undefined' || !dailyData.length) return;
    if (!isCanvasVisible('chartYearly')) {
        _dirtyCharts.add('chartYearly');
        return;
    }

    const days = ['日', '月', '火', '水', '木', '金', '土'];
    const labels = dailyData.map(d => {
        const date = d.date.toLocaleDateString('ja-JP', { year: '2-digit', month: 'numeric', day: 'numeric' });
        return `${date}(${days[d.date.getDay()]})`;
    });
    const tokens = getChartThemeTokens();
    const options = buildBaseChartOptions(tokens);
    options.scales.x.ticks.maxTicksLimit = tokens.isMobile ? 5 : 10;

    const data = {
        labels,
        datasets: [
            { label: '最高', data: dailyData.map(d => d.max), borderColor: tokens.highLine, backgroundColor: 'transparent', fill: false, tension: 0.25, borderWidth: 1.7, pointRadius: 0, pointHoverRadius: 4 },
            { label: '最低', data: dailyData.map(d => d.min), borderColor: tokens.lowLine, backgroundColor: 'transparent', fill: false, tension: 0.25, borderWidth: 1.7, pointRadius: 0, pointHoverRadius: 4 }
        ]
    };

    const canvas = document.getElementById('chartYearly');
    if (!canvas) return;
    if (charts.chartYearly) {
        charts.chartYearly.data = data;
        charts.chartYearly.options = options;
        charts.chartYearly.update('none');
    } else {
        charts.chartYearly = new Chart(canvas.getContext('2d'), {
            type: 'line',
            plugins: [crosshairPlugin],
            data,
            options
        });
    }
    _dirtyCharts.delete('chartYearly');
}
