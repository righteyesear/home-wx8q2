// =====================================================
// redesign.js - タブ・設定ポップオーバー・文字サイズ切替制御
// =====================================================
// DOM 順序は視覚順序と一致しているため、DOM 移動処理は不要。

(function () {
    const VIEW_PANEL_IDS = {
        recent: 'panel-recent',
        week: 'panel-week',
        long: 'panel-long'
    };

    function readStorage(key, fallback) {
        try {
            return typeof localStorage !== 'undefined' ? (localStorage.getItem(key) || fallback) : fallback;
        } catch (e) {
            return fallback;
        }
    }

    function writeStorage(key, value) {
        try {
            if (typeof localStorage !== 'undefined') {
                localStorage.setItem(key, value);
            }
        } catch (e) {}
    }

    function triggerVisibleChartsRender() {
        window.requestAnimationFrame(function () {
            if (typeof renderVisibleCharts === 'function') {
                renderVisibleCharts();
            } else if (typeof charts !== 'undefined' && charts) {
                Object.values(charts).forEach(function (chart) {
                    if (chart && typeof chart.resize === 'function') chart.resize();
                });
            }
        });
    }

    function selectChartView(view) {
        // 旧バージョンで 'moon' を保存していたユーザーは 'recent' へ安全にフォールバック
        const selected = VIEW_PANEL_IDS[view] ? view : 'recent';
        const targetPanelId = VIEW_PANEL_IDS[selected];

        document.querySelectorAll('#chartsGrid > [role="tabpanel"]').forEach(function (panel) {
            panel.hidden = panel.id !== targetPanelId;
        });

        document.querySelectorAll('.chart-view-btn').forEach(function (button) {
            const active = button.dataset.chartView === selected;
            button.classList.toggle('active', active);
            button.setAttribute('aria-selected', String(active));
            button.setAttribute('tabindex', active ? '0' : '-1');
        });

        writeStorage('chartView', selected);
        triggerVisibleChartsRender();
    }

    function initChartViews() {
        const buttons = Array.from(document.querySelectorAll('.chart-view-btn'));
        if (!buttons.length) return;

        buttons.forEach(function (button, index) {
            button.addEventListener('click', function () {
                selectChartView(button.dataset.chartView);
            });

            button.addEventListener('keydown', function (event) {
                if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;

                let nextIndex = -1;
                if (event.key === 'ArrowRight') {
                    nextIndex = (index + 1) % buttons.length;
                } else if (event.key === 'ArrowLeft') {
                    nextIndex = (index - 1 + buttons.length) % buttons.length;
                } else if (event.key === 'Home') {
                    nextIndex = 0;
                } else if (event.key === 'End') {
                    nextIndex = buttons.length - 1;
                }

                if (nextIndex < 0) return;
                event.preventDefault();
                const target = buttons[nextIndex];
                if (!target) return;
                try {
                    target.focus({ preventScroll: true });
                } catch (e) {
                    target.focus();
                }
                selectChartView(target.dataset.chartView);
            });
        });

        selectChartView(readStorage('chartView', 'recent'));
    }

    function initFontSizeToggle() {
        const button = document.getElementById('fontSizeToggle');
        const text = document.getElementById('fontSizeText');
        if (!button) return;

        function apply(size) {
            const large = size === 'large';
            document.documentElement.classList.toggle('font-large', large);
            button.setAttribute('aria-pressed', String(large));
            if (text) text.textContent = large ? '大' : '標準';
            writeStorage('fontSize', large ? 'large' : 'standard');
            if (typeof refreshChartsTheme === 'function') refreshChartsTheme();
            if (typeof refreshPrecipChartTheme === 'function') refreshPrecipChartTheme();
            triggerVisibleChartsRender();
        }

        apply(readStorage('fontSize', 'standard'));
        button.addEventListener('click', function () {
            apply(document.documentElement.classList.contains('font-large') ? 'standard' : 'large');
        });
    }

    function initSettingsPopover() {
        const panel = document.getElementById('settingsPanel');
        const toggleBtn = document.getElementById('settingsToggle');
        const closeBtn = document.getElementById('settingsClose');
        if (!panel || !toggleBtn) return;

        const supportsNativePopover = typeof HTMLElement !== 'undefined'
            && 'popover' in HTMLElement.prototype
            && typeof panel.showPopover === 'function';

        if (supportsNativePopover) {
            panel.addEventListener('toggle', function (event) {
                const isOpen = event.newState === 'open';
                toggleBtn.setAttribute('aria-expanded', String(isOpen));
            });

            if (closeBtn) {
                closeBtn.addEventListener('click', function () {
                    try {
                        panel.hidePopover();
                    } catch (e) {}
                });
            }
        } else {
            // Native Popover API 非対応ブラウザ向けフォールバック
            let open = false;
            function setFallbackOpen(nextOpen) {
                open = Boolean(nextOpen);
                panel.classList.toggle('is-open', open);
                toggleBtn.setAttribute('aria-expanded', String(open));
            }

            toggleBtn.addEventListener('click', function (event) {
                event.stopPropagation();
                setFallbackOpen(!open);
            });

            if (closeBtn) {
                closeBtn.addEventListener('click', function () {
                    setFallbackOpen(false);
                    toggleBtn.focus();
                });
            }

            document.addEventListener('click', function (event) {
                if (!open) return;
                if (panel.contains(event.target) || toggleBtn.contains(event.target)) return;
                setFallbackOpen(false);
            });

            document.addEventListener('keydown', function (event) {
                if (!open || event.key !== 'Escape') return;
                event.preventDefault();
                setFallbackOpen(false);
                toggleBtn.focus();
            });
        }
    }

    function initRedesign() {
        initChartViews();
        initFontSizeToggle();
        initSettingsPopover();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initRedesign, { once: true });
    } else {
        initRedesign();
    }
})();
