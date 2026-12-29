/* ================= CONSTANTS & STATE ================= */
const STORAGE_KEYS = {
    ACCOUNTS: 'fvts_accounts_v1',
    SESSION: 'fvts_session_v1',
    TIMING_OVERRIDES: 'fvts_timing_overrides_v1',
    CUSTOM_ROUTES: 'fvts_custom_routes_v1',
    CUSTOM_TRIPS: 'fvts_custom_trips_v1',
    TRIP_STATUS: 'fvts_trip_status_overrides_v1',
    DRIVER_LIVE: 'fvts_driver_live_status_v1',
    RIDE_REQUESTS: 'fvts_ride_requests_v1',
    MY_BOOKING_IDS: 'fvts_my_booking_ids_v1'
};

const DEFAULT_ADMIN_PHONE = '9334628849';
const DELAY_MINUTES = 10;
const MODAL_IDS = ['excelModal', 'modal', 'authModal', 'myRidesModal'];

const VEHICLE_CATALOG = {
    auto: { type: 'auto', short: 'ऑटो', availableLabel: 'ऑटो उपलब्ध है', fullLabel: 'ऑटो (Auto)' },
    bus: { type: 'bus', short: 'बस', availableLabel: 'बस उपलब्ध है', fullLabel: 'बस (Bus)' }
};

const RIDE_STATUS_META = {
    driver: {
        pending: '⏳ प्रतीक्षा में (Pending)',
        accepted: '✅ स्वीकृत (Accepted)',
        completed: '🏁 पूर्ण (Completed)',
        rejected: '❌ अस्वीकृत (Rejected)'
    },
    user: {
        pending: '⏳ ड्राइवर की पुष्टि बाकी',
        accepted: '✅ ड्राइवर ने स्वीकार किया',
        completed: '🏁 यात्रा पूरी हुई',
        rejected: '❌ अस्वीकार किया गया'
    }
};

const defaultRoutes = {
    itiramnagar: {
        from: "ITI रामनगर", to: "लहेरियासराय",
        startMins: 8 * 60, endMins: 20 * 60, gap: 15, returnOffset: 20, fare: "₹10",
        vehicles: [VEHICLE_CATALOG.auto]
    },
    supaul: {
        from: "सुपौल", to: "दरभंगा",
        startMins: 8 * 60, endMins: 20 * 60, gap: 45, returnOffset: 60, fare: "₹80",
        vehicles: [VEHICLE_CATALOG.bus]
    },
    baheri: {
        from: "बहेड़ी", to: "दरभंगा",
        startMins: 8 * 60, endMins: 20 * 60, gap: 30, returnOffset: 45, fare: "₹70",
        vehicles: [VEHICLE_CATALOG.bus, VEHICLE_CATALOG.auto]
    },
    benipur: {
        from: "बेनीपुर", to: "दरभंगा",
        startMins: 8 * 60, endMins: 20 * 60, gap: 30, returnOffset: 45, fare: "₹50",
        vehicles: [VEHICLE_CATALOG.bus, VEHICLE_CATALOG.auto]
    },
    laheriasarai: {
        from: "लहेरियासराय", to: "दरभंगा",
        startMins: 8 * 60, endMins: 20 * 60, gap: 30, returnOffset: 20, fare: "₹30",
        vehicles: [VEHICLE_CATALOG.bus, VEHICLE_CATALOG.auto]
    },
    maliyatol: {
        from: "मलिया टोल", to: "दरभंगा",
        startMins: 8 * 60, endMins: 20 * 60, gap: 30, returnOffset: 40, fare: "₹40",
        vehicles: [VEHICLE_CATALOG.bus, VEHICLE_CATALOG.auto]
    }
};

let routes = {};
let currentDir = 'gaon';
let selectedTripObj = null;
let selectedTrip = '';
let lastGeneratedMsg = '';
let nextVehicleTargetMins = null;
let currentNextStartMins = 8 * 60;
let isCurrentVehicleUnavailable = false;
let currentDirectionExcelRecords = [];
let renderedTripsCache = [];
let previousActiveTripId = null;
let currentExcelFilter = 'passed';
let excelZoomPercent = 100;
let savedScrollY = 0;
let selectedRowElement = null;
let authRole = 'user';
let authMode = 'login';
let currentUser = null;
let toastHideTimer = null;
let lastSubmittedRequestId = null;

/** Shorthand element lookup by ID. */
const $ = (id) => document.getElementById(id);

/** Escape HTML special characters before interpolating user data into templates. */
function escapeHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

/** Safely parse JSON from localStorage with a fallback value. */
function readLS(key, fallback) {
    try {
        const raw = localStorage.getItem(key);
        return raw ? JSON.parse(raw) : fallback;
    } catch (err) {
        return fallback;
    }
}

/** Safely serialize JSON into localStorage and sync shared keys to cloud DB. */
const CLOUD_SYNC_KEYS = [
    STORAGE_KEYS.ACCOUNTS,
    STORAGE_KEYS.TIMING_OVERRIDES,
    STORAGE_KEYS.CUSTOM_ROUTES,
    STORAGE_KEYS.CUSTOM_TRIPS,
    STORAGE_KEYS.TRIP_STATUS,
    STORAGE_KEYS.DRIVER_LIVE,
    STORAGE_KEYS.RIDE_REQUESTS
];
let isSyncingFromCloud = false;

function pushKeyToCloud(key, val) {
    if (typeof fetch !== 'function' || location.protocol === 'file:') return;
    fetch('/api/db', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key, value: val })
    }).catch(() => {});
}

async function syncFromCloud(shouldRender = true) {
    if (typeof fetch !== 'function' || location.protocol === 'file:') return;
    try {
        const res = await fetch('/api/db', { cache: 'no-store' });
        if (!res.ok) return;
        const json = await res.json();
        if (!json || !json.ok || !json.data) return;

        const prevReqs = readLS(STORAGE_KEYS.RIDE_REQUESTS, []);
        const prevReqMap = {};
        prevReqs.forEach(r => { prevReqMap[r.id] = r; });

        let changed = false;
        isSyncingFromCloud = true;
        try {
            Object.keys(json.data).forEach((key) => {
                if (!CLOUD_SYNC_KEYS.includes(key)) return;
                const incoming = JSON.stringify(json.data[key]);
                if (localStorage.getItem(key) !== incoming) {
                    localStorage.setItem(key, incoming);
                    changed = true;
                }
            });
        } finally {
            isSyncingFromCloud = false;
        }

        if (changed) {
            const nextReqs = readLS(STORAGE_KEYS.RIDE_REQUESTS, []);
            const myIds = new Set(readLS(STORAGE_KEYS.MY_BOOKING_IDS, []));
            const isMyReq = (r) => myIds.has(r.id) || (currentUser && (r.passengerId === currentUser.id || r.passengerPhone === currentUser.phone));

            nextReqs.forEach((r) => {
                const prev = prevReqMap[r.id];
                if (isMyReq(r) && prev && prev.status !== r.status) {
                    if (r.status === 'accepted') {
                        showExcelToast(`🎉 राइड कन्फर्म! ड्राइवर ${r.driverName || ''} (${r.driverVehicleNo || ''}) ने आपकी बुकिंग स्वीकार कर ली है।`);
                    } else if (r.status === 'rejected') {
                        showExcelToast(`❌ ड्राइवर ने आपका राइड अनुरोध (${r.timeStr}) अस्वीकार कर दिया है।`);
                    } else if (r.status === 'completed') {
                        showExcelToast(`🏁 आपकी यात्रा (${r.routeLabel}) पूरी चिह्नित की गई!`);
                    }
                } else if (currentUser && currentUser.role === 'driver' && !prev && r.status === 'pending') {
                    showExcelToast(`📩 नया राइड अनुरोध: ${r.passengerName} (${r.routeLabel} - ${r.timeStr})`);
                }
            });

            if (shouldRender) {
                rebuildRoutesFromStorage();
                applyAuthStateToUI();
                if (currentUser && currentUser.role === 'driver') {
                    renderDriverRequests();
                    renderCustomTripsList();
                }
                if ($('myRidesModal').classList.contains('active')) renderMyRides();
                if ($('modal').classList.contains('active') && typeof updateBookingConfirmBox === 'function') {
                    updateBookingConfirmBox();
                }
                renderTable(false, false);
            }
        }
    } catch (err) {}
}

function writeLS(key, val) {
    try {
        localStorage.setItem(key, JSON.stringify(val));
    } catch (err) {}
    if (!isSyncingFromCloud && CLOUD_SYNC_KEYS.includes(key)) {
        pushKeyToCloud(key, val);
    }
}

/** Return YYYY-MM-DD for the current local date (used to scope daily trip overrides). */
function getTodayKey() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Convert minutes-since-midnight into HH:MM string for <input type="time">. */
function minsToTimeInput(mins) {
    const clamped = Math.max(0, Math.min(23 * 60 + 59, mins));
    return `${String(Math.floor(clamped / 60)).padStart(2, '0')}:${String(clamped % 60).padStart(2, '0')}`;
}

/** Parse <input type="time"> HH:MM string into minutes since midnight. */
function timeInputToMins(str) {
    if (!str || !str.includes(':')) return 8 * 60;
    const [h, m] = str.split(':').map(Number);
    return (h * 60) + m;
}

/** Format minutes since midnight as 12-hour clock string (HH:MM AM/PM). */
function format12(minus) {
    const norm = ((minus % 1440) + 1440) % 1440;
    let h = Math.floor(norm / 60);
    const m = norm % 60;
    const period = h >= 12 ? 'PM' : 'AM';
    h = h > 12 ? h - 12 : (h === 0 ? 12 : h);
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')} ${period}`;
}

/** Normalize fare text to always include a leading Rupee symbol. */
function normalizeFare(raw, defaultFare = '₹10') {
    const trimmed = String(raw || '').trim();
    if (!trimmed) return defaultFare;
    return trimmed.startsWith('₹') ? trimmed : `₹${trimmed}`;
}

/** Read vehicle type checkboxes into an array of 'auto' | 'bus'. */
function getCheckedVehicleTypes(autoCheckboxId, busCheckboxId) {
    const types = [];
    if ($(autoCheckboxId).checked) types.push('auto');
    if ($(busCheckboxId).checked) types.push('bus');
    return types;
}

/** Build vehicle descriptor objects from type keys. */
function buildVehicleListFromTypes(types) {
    const list = [];
    if (types.includes('bus')) list.push({ name: VEHICLE_CATALOG.bus.availableLabel, type: 'bus' });
    if (types.includes('auto')) list.push({ name: VEHICLE_CATALOG.auto.availableLabel, type: 'auto' });
    return list.length ? list : [{ name: VEHICLE_CATALOG.auto.availableLabel, type: 'auto' }];
}

/* ================= MODAL & SCROLL HELPERS ================= */

/** Lock background scroll while a modal is open to avoid mobile scroll bleed. */
function lockBodyScroll() {
    if (!document.body.classList.contains('modal-open')) {
        savedScrollY = window.scrollY;
        document.body.style.top = `-${savedScrollY}px`;
        document.body.classList.add('modal-open');
    }
}

/** Restore background scroll once every modal is closed. */
function unlockBodyScroll() {
    const anyOpen = MODAL_IDS.some(id => $(id).classList.contains('active'));
    if (!anyOpen && document.body.classList.contains('modal-open')) {
        document.body.classList.remove('modal-open');
        document.body.style.top = '';
        window.scrollTo(0, savedScrollY);
    }
}

function openModalElement(modalId) {
    lockBodyScroll();
    $(modalId).classList.add('active');
}

function closeModalElement(modalId) {
    $(modalId).classList.remove('active');
    unlockBodyScroll();
}

function closeAllModals() {
    MODAL_IDS.forEach(id => $(id).classList.remove('active'));
    unlockBodyScroll();
}

/** Display a transient bottom toast notification. */
function showExcelToast(msg) {
    const toast = $('excelToast');
    $('toastMsg').innerText = msg;
    toast.classList.add('show');
    if (toastHideTimer) clearTimeout(toastHideTimer);
    toastHideTimer = setTimeout(() => toast.classList.remove('show'), 5000);
}

/* ================= ROUTE & SEED DATA ================= */

/** Seed default demo Passenger and Auto Driver accounts if storage is empty. */
function seedDemoAccountsIfEmpty() {
    const accounts = readLS(STORAGE_KEYS.ACCOUNTS, []);
    if (accounts.length > 0) return;

    writeLS(STORAGE_KEYS.ACCOUNTS, [
        {
            id: 'demo-user-1',
            role: 'user',
            name: 'राहुल कुमार',
            phone: '9876543210',
            pass: '1234'
        },
        {
            id: 'demo-driver-1',
            role: 'driver',
            name: 'सुरेश ऑटो ड्राइवर',
            phone: DEFAULT_ADMIN_PHONE,
            pass: '1234',
            vehicleType: 'auto',
            vehicleNo: 'BR-07-PA-4521',
            routeKey: 'itiramnagar'
        }
    ]);
}

/** Merge built-in routes, custom routes, and timing overrides into active route map. */
function rebuildRoutesFromStorage() {
    const overrides = readLS(STORAGE_KEYS.TIMING_OVERRIDES, {});
    const customRoutes = readLS(STORAGE_KEYS.CUSTOM_ROUTES, {});
    const merged = {};

    const hydrate = (key, base, isCustomRoute) => {
        const ov = overrides[key] || {};
        const defaultTypes = Array.isArray(base.vehicles) && typeof base.vehicles[0] === 'string'
            ? base.vehicles
            : (base.vehicles || []).map(v => v.type);
        return {
            from: base.from,
            to: base.to,
            startMins: typeof ov.startMins === 'number' ? ov.startMins : base.startMins,
            endMins: typeof ov.endMins === 'number' ? ov.endMins : base.endMins,
            gap: typeof ov.gap === 'number' ? ov.gap : base.gap,
            returnOffset: typeof ov.returnOffset === 'number' ? ov.returnOffset : base.returnOffset,
            fare: ov.fare || base.fare,
            vehicles: buildVehicleListFromTypes(Array.isArray(ov.vehicles) ? ov.vehicles : defaultTypes),
            isCustomRoute
        };
    };

    Object.keys(defaultRoutes).forEach(k => { merged[k] = hydrate(k, defaultRoutes[k], false); });
    Object.keys(customRoutes).forEach(k => { merged[k] = hydrate(k, customRoutes[k], true); });

    routes = merged;
    syncAllRouteDropdowns();
}

/** Populate all route <select> elements while preserving current selections. */
function syncAllRouteDropdowns() {
    ['route-select', 'tmRouteSelect', 'regDriverRoute'].forEach(selectId => {
        const sel = $(selectId);
        if (!sel) return;
        const prevVal = sel.value;
        sel.innerHTML = '';
        Object.keys(routes).forEach(k => {
            const r = routes[k];
            const opt = document.createElement('option');
            opt.value = k;
            opt.textContent = `${r.from} ↔ ${r.to}${r.isCustomRoute ? ' (कस्टम)' : ''}`;
            sel.appendChild(opt);
        });
        if (prevVal && routes[prevVal]) sel.value = prevVal;
    });
}


/** Show the crisp SVG logo by default unless a local logo.png successfully loads. */
function initLogoFallback() {
    const imgEl = $('appLogoImg');
    const svgEl = $('fvtsFixedSvg');
    if (!imgEl || !svgEl) return;
    if (imgEl.complete && imgEl.naturalWidth > 0) {
        imgEl.style.display = 'block';
        svgEl.style.display = 'none';
    } else {
        imgEl.style.display = 'none';
        svgEl.style.display = 'block';
    }
}
