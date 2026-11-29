// =====================================================
// notifications.js - Web Push 通知管理（SVG維持・非侵襲通知）
// =====================================================

function notifyUserFeedback(message) {
    if (typeof showAppToast === 'function' && showAppToast(message)) return;
    if (typeof alert === 'function') alert(message);
}

function requestNotificationPermission() {
    if ('Notification' in window && Notification.permission === 'default') {
        Notification.requestPermission().then(p => {
            if (p === 'granted') {
                notificationsEnabled = true;
                try { localStorage.setItem('notifications', 'true'); } catch (e) {}
            }
        });
    }
}

function checkAndNotify(temp) {
    if (!notificationsEnabled || Notification.permission !== 'granted') return;
    if (temp >= TEMP_ALERT_THRESHOLD) {
        new Notification('外気温モニター', {
            body: `${temp.toFixed(1)}℃ - 猛暑警報！熱中症に注意してください`,
            icon: './icons/icon-192.png',
            tag: 'temp-alert'
        });
    } else if (temp <= 0) {
        new Notification('外気温モニター', {
            body: `${temp.toFixed(1)}℃ - 氷点下です。凍結に注意してください`,
            icon: './icons/icon-192.png',
            tag: 'temp-alert'
        });
    }
}

const VAPID_PUBLIC_KEY = 'BPcLliQGMqx_XC_LpymDjhVNerzB1TJb9oqAfpeS9VyTxW7Ab3Heo5Yx_cvItV8HAZnO6NPLcbvtTU6IiAF-I4E';
const PUSH_SUBSCRIBE_URL = 'https://push-notifications.miurayukimail.workers.dev/api/subscribe';
let notificationSyncFailed = false;

const NOTIFICATION_ICONS = {
    on: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>',
    off: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M8.7 3A6 6 0 0 1 18 8a21.3 21.3 0 0 0 .6 5"/><path d="M17 17H3s3-2 3-9a4.67 4.67 0 0 1 .3-1.7"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/><path d="m2 2 20 20"/></svg>',
    warn: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>'
};

async function syncPushSubscription(subscription) {
    const response = await fetch(PUSH_SUBSCRIBE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(subscription)
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || result.success !== true) {
        throw new Error(result.error || `購読サーバーエラー (${response.status})`);
    }
    return result;
}

async function toggleNotifications() {
    if (!('Notification' in window) || !('serviceWorker' in navigator)) {
        notifyUserFeedback('このブラウザはプッシュ通知に対応していません');
        return;
    }
    if (!VAPID_PUBLIC_KEY || !PUSH_SUBSCRIBE_URL) {
        notifyUserFeedback('通知機能は現在設定中です');
        return;
    }
    if (Notification.permission === 'denied') {
        notifyUserFeedback('通知がブロックされています。ブラウザの設定から許可してください');
        return;
    }

    try {
        const registration = await navigator.serviceWorker.ready;
        const subscription = await registration.pushManager.getSubscription();

        if (subscription) {
            if (notificationSyncFailed) {
                await syncPushSubscription(subscription);
                updateNotificationUI(true);
                notifyUserFeedback('プッシュ通知を再同期しました');
                return;
            }
            await subscription.unsubscribe();
            const response = await fetch(PUSH_SUBSCRIBE_URL, {
                method: 'DELETE',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ endpoint: subscription.endpoint })
            });
            if (!response.ok) {
                console.warn('[Notification] Server unsubscribe failed:', response.status);
            }
            updateNotificationUI(false);
            notifyUserFeedback('プッシュ通知をオフにしました');
        } else {
            const result = await Notification.requestPermission();
            if (result === 'granted') {
                const newSubscription = await registration.pushManager.subscribe({
                    userVisibleOnly: true,
                    applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY)
                });
                try {
                    await syncPushSubscription(newSubscription);
                } catch (syncError) {
                    await newSubscription.unsubscribe().catch(() => {});
                    throw syncError;
                }
                updateNotificationUI(true);
                notifyUserFeedback('プッシュ通知をオンにしました');
            } else {
                updateNotificationUI(false, result === 'denied');
            }
        }
    } catch (err) {
        console.error('[Notification] Error:', err);
        updateNotificationUI(false, false, true);
        notifyUserFeedback('通知設定エラー: ' + err.message);
    }
}

function setNotificationIcon(icon, kind) {
    if (!icon) return;
    if ('innerHTML' in icon) {
        icon.innerHTML = NOTIFICATION_ICONS[kind] || NOTIFICATION_ICONS.off;
    } else {
        icon.textContent = kind === 'on' ? '🔔' : kind === 'warn' ? '⚠️' : '🔕';
    }
}

function updateNotificationUI(enabled, denied = false, syncError = false) {
    const btn = document.getElementById('notificationToggle');
    const icon = document.getElementById('notificationIcon');
    const text = document.getElementById('notificationText');
    if (!btn || !icon) return;

    if (denied) {
        notificationSyncFailed = false;
        btn.classList.add('denied');
        btn.classList.remove('enabled');
        btn.setAttribute?.('aria-pressed', 'false');
        setNotificationIcon(icon, 'off');
        if (text) text.textContent = '通知ブロック中';
        btn.title = '通知がブロックされています';
        notificationsEnabled = false;
    } else if (syncError) {
        notificationSyncFailed = true;
        btn.classList.add('denied');
        btn.classList.remove('enabled');
        btn.setAttribute?.('aria-pressed', 'false');
        setNotificationIcon(icon, 'warn');
        if (text) text.textContent = '通知再登録が必要';
        btn.title = '通知サーバーとの同期に失敗しました。押して再登録してください';
        notificationsEnabled = false;
    } else if (enabled) {
        notificationSyncFailed = false;
        btn.classList.add('enabled');
        btn.classList.remove('denied');
        btn.setAttribute?.('aria-pressed', 'true');
        setNotificationIcon(icon, 'on');
        if (text) text.textContent = '通知ON';
        btn.title = '通知をオフにする';
        notificationsEnabled = true;
    } else {
        notificationSyncFailed = false;
        btn.classList.remove('enabled', 'denied');
        btn.setAttribute?.('aria-pressed', 'false');
        setNotificationIcon(icon, 'off');
        if (text) text.textContent = '通知OFF';
        btn.title = '通知をオンにする';
        notificationsEnabled = false;
    }
    try { localStorage.setItem('notifications', String(notificationsEnabled)); } catch (e) {}
}

async function initNotificationState() {
    const btn = document.getElementById('notificationToggle');
    if (!('Notification' in window) || !('serviceWorker' in navigator)) {
        if (btn) btn.style.display = 'none';
        return;
    }
    if (Notification.permission === 'denied') {
        updateNotificationUI(false, true);
        return;
    }

    try {
        const registration = await navigator.serviceWorker.ready;
        const subscription = await registration.pushManager.getSubscription();
        if (subscription) {
            await syncPushSubscription(subscription);
            updateNotificationUI(true);
        } else {
            updateNotificationUI(false);
        }
    } catch (err) {
        console.error('[Notification] Init/sync error:', err);
        updateNotificationUI(false, false, true);
    }
}

function urlBase64ToUint8Array(base64String) {
    const padding = '='.repeat((4 - base64String.length % 4) % 4);
    const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    const rawData = window.atob(base64);
    const outputArray = new Uint8Array(rawData.length);
    for (let i = 0; i < rawData.length; ++i) {
        outputArray[i] = rawData.charCodeAt(i);
    }
    return outputArray;
}

if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initNotificationState);
    } else {
        initNotificationState();
    }
}
