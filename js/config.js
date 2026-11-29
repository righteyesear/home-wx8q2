// =====================================================
// config.js - 設定・定数・キャッシュユーティリティ
// =====================================================

// 軽量スプレッドシート（直近約2.5日分・高速初期表示用）
const SPREADSHEET_ID = '1Lg-d0fJU9sw8rYoCE0LhZh8bLN8ba6OthsanTM5Y5OU';
const BASE_URL = `https://docs.google.com/spreadsheets/d/${SPREADSHEET_ID}/gviz/tq?tqx=out:csv`;

// アーカイブスプレッドシート（全期間・週間・日別・年間集計）
const ARCHIVE_SPREADSHEET_ID = '1nbmJIIUzw8n2PcHp98NaiKnaAVciBx_Egpokjjx7uW8';
const ARCHIVE_BASE_URL = `https://docs.google.com/spreadsheets/d/${ARCHIVE_SPREADSHEET_ID}/gviz/tq?tqx=out:csv`;

const SUMMARY_URL = `${BASE_URL}&sheet=Summary`;
const RECENT_URL = `${BASE_URL}&sheet=Data`;

const ARCHIVE_SUMMARY_URL = `${ARCHIVE_BASE_URL}&sheet=Summary`;
const DAILY_URL = `${ARCHIVE_BASE_URL}&sheet=Daily`;
const WEEKLY_URL = `${ARCHIVE_BASE_URL}&sheet=Weekly`;

// 観測地点座標（東京都葛飾区東金町5丁目）
const LOCATION_LAT = 35.7727;
const LOCATION_LON = 139.8680;

const WEATHER_URL = `https://api.open-meteo.com/v1/forecast?latitude=${LOCATION_LAT}&longitude=${LOCATION_LON}` +
    '&current=weather_code,temperature_2m,relative_humidity_2m,dew_point_2m,apparent_temperature,' +
    'precipitation,rain,showers,snowfall,cloud_cover,pressure_msl,surface_pressure,' +
    'wind_speed_10m,wind_direction_10m,wind_gusts_10m,visibility,uv_index,is_day' +
    '&hourly=weather_code,temperature_2m,relative_humidity_2m,dew_point_2m,apparent_temperature,' +
    'precipitation_probability,precipitation,rain,showers,snowfall,cloud_cover,visibility,' +
    'wind_speed_10m,wind_direction_10m,wind_gusts_10m,uv_index,' +
    'temperature_850hPa,temperature_925hPa,wet_bulb_temperature_2m,freezing_level_height,' +
    'cape,soil_temperature_0cm,direct_radiation,diffuse_radiation,et0_fao_evapotranspiration' +
    '&daily=sunrise,sunset,sunshine_duration,uv_index_max,temperature_2m_max,temperature_2m_min,' +
    'precipitation_sum,rain_sum,showers_sum,snowfall_sum,precipitation_probability_max,' +
    'wind_speed_10m_max,wind_gusts_10m_max,wind_direction_10m_dominant,shortwave_radiation_sum' +
    '&forecast_days=2&timezone=Asia%2FTokyo&wind_speed_unit=ms';

const JMA_FORECAST_URL = 'https://www.jma.go.jp/bosai/forecast/data/forecast/130000.json';

const UPDATE_INTERVAL = 60 * 1000;
const JMA_FORECAST_INTERVAL = 15 * 60 * 1000;
const MOON_REFRESH_INTERVAL = 30 * 60 * 1000;

// グローバル状態変数
let summaryData = {}, dailyData = [], recentData = [], weeklyData = [], weatherData = null,
    jmaForecastData = null, yahooPrecipData = null, charts = {}, nextUpdateTime = null;

// 一言コメント安定化状態
let lastConditionKey = '';
let lastComment = '';
let currentAlerts = [];

// ユーザー設定（localStorage アクセス保護付き）
let themeSetting = 'dark';
let notificationsEnabled = false;
try {
    const savedTheme = localStorage.getItem('theme');
    themeSetting = savedTheme === 'light' ? 'light' : 'dark';
    notificationsEnabled = localStorage.getItem('notifications') === 'true';
} catch (e) {}
const TEMP_ALERT_THRESHOLD = 35;

// LocalStorage キャッシュ設定（実際に活用するキャッシュのみ定義）
const CACHE_CONFIG = {
    dailyArchive: { key: 'cache_daily_archive', ttl: 15 * 60 * 1000 },
    weeklyArchive: { key: 'cache_weekly_archive', ttl: 15 * 60 * 1000 },
    forecast: { key: 'cache_forecast', ttl: 10 * 60 * 1000 }
};

function getFromCache(type) {
    try {
        const config = CACHE_CONFIG[type];
        if (!config) return null;
        const cached = localStorage.getItem(config.key);
        if (!cached) return null;
        const { data, timestamp } = JSON.parse(cached);
        if (Date.now() - timestamp > config.ttl) {
            localStorage.removeItem(config.key);
            return null;
        }
        return data;
    } catch (e) {
        return null;
    }
}

function setToCache(type, data) {
    try {
        const config = CACHE_CONFIG[type];
        if (!config) return;
        localStorage.setItem(config.key, JSON.stringify({
            data,
            timestamp: Date.now()
        }));
    } catch (e) {
        console.log('[Cache] Storage error:', e.message);
    }
}

function clearAllCache() {
    Object.values(CACHE_CONFIG).forEach(config => {
        try { localStorage.removeItem(config.key); } catch (e) {}
    });
}
