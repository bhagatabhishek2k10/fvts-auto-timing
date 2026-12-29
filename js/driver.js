/* ================= AUTO DRIVER PANEL & RIDE REQUESTS ================= */

/** Persist updates to the current driver's live duty record. */
function updateDriverLiveRecord(patch) {
    if (!currentUser || currentUser.role !== 'driver') return null;
    const liveMap = readLS(STORAGE_KEYS.DRIVER_LIVE, {});
    const prev = liveMap[currentUser.id] || {};
    const updated = {
        online: false,
        driverId: currentUser.id,
        driverName: currentUser.name,
        phone: currentUser.phone,
        vehicleNo: currentUser.vehicleNo,
        vehicleType: currentUser.vehicleType || $('vehicle-filter').value,
        routeKey: currentUser.routeKey || $('route-select').value,
        activeTripKey: prev.activeTripKey || '',
        ...prev,
        ...patch,
        updatedAt: Date.now()
    };
    liveMap[currentUser.id] = updated;
    writeLS(STORAGE_KEYS.DRIVER_LIVE, liveMap);
    return updated;
}

function updateDriverPanelHeader() {
    if (!currentUser || currentUser.role !== 'driver') return;
    const r = routes[currentUser.routeKey] || Object.values(routes)[0];
    const routeText = r ? `${r.from} ↔ ${r.to}` : '';
    const vehText = currentUser.vehicleType === 'bus' ? 'बस (BUS)' : 'ऑटो (AUTO)';

    $('drvVehicleBadge').innerText = vehText;
    $('drvProfileSubtitle').innerText = `${currentUser.name} • ${currentUser.vehicleNo} • ${routeText}`;

    const liveMap = readLS(STORAGE_KEYS.DRIVER_LIVE, {});
    const isOnline = Boolean(liveMap[currentUser.id] && liveMap[currentUser.id].online);
    const dutyBtn = $('dutyToggleBtn');
    dutyBtn.className = `duty-toggle-btn ${isOnline ? 'online' : 'offline'}`;
    dutyBtn.innerHTML = isOnline ? '🟢 ऑन ड्यूटी (Online)' : '🔴 ऑफ ड्यूटी (Offline)';
}

function toggleDriverDuty() {
    if (!currentUser || currentUser.role !== 'driver') return;
    const liveMap = readLS(STORAGE_KEYS.DRIVER_LIVE, {});
    const nextOnline = !(liveMap[currentUser.id] && liveMap[currentUser.id].online);
    updateDriverLiveRecord({ online: nextOnline });
    applyAuthStateToUI();
    renderTable(false, false);
    showExcelToast(nextOnline ? "🟢 आप अब ऑन ड्यूटी हैं! यात्री आपकी लाइव स्थिति देख सकते हैं।" : "🔴 आप अब ऑफ ड्यूटी हैं।");
}

function setDriverActiveTrip(tripKey) {
    if (!currentUser || currentUser.role !== 'driver') return;
    updateDriverLiveRecord({
        online: true,
        routeKey: $('route-select').value,
        activeTripKey: tripKey
    });
    applyAuthStateToUI();
    renderTable(false, false);
}

function populateDriverActiveTripSelect() {
    if (!currentUser || currentUser.role !== 'driver') return;
    const sel = $('drvActiveTripSelect');
    if (!sel) return;
    const liveMap = readLS(STORAGE_KEYS.DRIVER_LIVE, {});
    const activeKey = (liveMap[currentUser.id] && liveMap[currentUser.id].activeTripKey) || '';

    sel.innerHTML = '<option value="">-- कोई सक्रिय गाड़ी चुनें --</option>';
    renderedTripsCache.forEach(item => {
        if (item.overrideStatus === 'cancelled') return;
        const opt = document.createElement('option');
        opt.value = item.tripKey;
        opt.textContent = `${item.vehicleNumberLabel} (${item.timeStr}) - ${item.isDeparted ? 'पास' : 'उपलब्ध'}`;
        sel.appendChild(opt);
    });
    if (activeKey) sel.value = activeKey;
}

function switchDriverTab(tabName) {
    const tabs = {
        requests: ['drvTabRequests', 'drvViewRequests'],
        timing: ['drvTabTiming', 'drvViewTiming'],
        routes: ['drvTabRoutes', 'drvViewRoutes']
    };
    Object.keys(tabs).forEach(k => {
        $(tabs[k][0]).classList.toggle('active', k === tabName);
        $(tabs[k][1]).classList.toggle('active', k === tabName);
    });
    if (tabName === 'timing') {
        $('tmRouteSelect').value = $('route-select').value;
        loadTimingEditorForRoute();
        renderCustomTripsList();
    } else if (tabName === 'requests') {
        renderDriverRequests();
    }
}

/** Render a ride booking card uniformly for either Driver Inbox or Passenger My Rides. */
function renderRideCard(req, viewerRole) {
    const labels = RIDE_STATUS_META[viewerRole] || RIDE_STATUS_META.user;
    const statusText = labels[req.status] || req.status;

    if (viewerRole === 'driver') {
        const waUrl = `https://wa.me/91${encodeURIComponent(req.passengerPhone)}?text=${encodeURIComponent(
            `नमस्ते ${req.passengerName}, आपका राइड अनुरोध (${req.routeLabel} - ${req.timeStr}) ड्राइवर ${currentUser ? currentUser.name : ''} द्वारा स्वीकार कर लिया गया है।`
        )}`;
        return `
            <div class="req-card ${escapeHtml(req.status)}">
                <div class="req-card-head">
                    <strong>👤 ${escapeHtml(req.passengerName)} (${escapeHtml(req.passengerPhone)})</strong>
                    <span class="req-status-pill ${escapeHtml(req.status)}">${statusText}</span>
                </div>
                <div style="color:#334155;">
                    📍 <strong>${escapeHtml(req.routeLabel)}</strong> (${escapeHtml(req.dirLabel)}) • 🕒 <strong>${escapeHtml(req.timeStr)}</strong> • ${escapeHtml(req.fare)}
                </div>
                ${req.pickup ? `<div style="color:#475569; margin-top:2px;">📌 पिकअप: ${escapeHtml(req.pickup)}</div>` : ''}
                <div class="req-actions">
                    ${req.status === 'pending' ? `
                        <button type="button" class="mini-btn accept" onclick="updateRideStatus('${escapeHtml(req.id)}', 'accepted')">✅ स्वीकार करें</button>
                        <button type="button" class="mini-btn reject" onclick="updateRideStatus('${escapeHtml(req.id)}', 'rejected')">❌ अस्वीकार</button>
                    ` : ''}
                    ${req.status === 'accepted' ? `
                        <button type="button" class="mini-btn complete" onclick="updateRideStatus('${escapeHtml(req.id)}', 'completed')">🏁 यात्रा पूरी</button>
                    ` : ''}
                    <a class="mini-btn wa" href="${waUrl}" target="_blank" rel="noopener noreferrer">💬 WhatsApp</a>
                    <a class="mini-btn neutral" href="tel:${escapeHtml(req.passengerPhone)}">📞 कॉल</a>
                </div>
            </div>`;
    }

    return `
        <div class="req-card ${escapeHtml(req.status)}">
            <div class="req-card-head">
                <strong>🕒 ${escapeHtml(req.timeStr)} • ${escapeHtml(req.fare)}</strong>
                <span class="req-status-pill ${escapeHtml(req.status)}">${statusText}</span>
            </div>
            <div>📍 ${escapeHtml(req.routeLabel)} (${escapeHtml(req.dirLabel)})</div>
            ${req.pickup ? `<div style="color:#475569; font-size:0.68rem;">📌 पिकअप: ${escapeHtml(req.pickup)}</div>` : ''}
            ${req.driverName ? `<div style="color:#166534; font-size:0.68rem; font-weight:600; margin-top:2px;">🛺 ड्राइवर: ${escapeHtml(req.driverName)} (${escapeHtml(req.driverVehicleNo || '')})</div>` : ''}
            ${req.status === 'accepted' ? `<div style="color:#15803d; font-size:0.68rem; font-weight:700; margin-top:3px;">🎉 आपकी राइड कन्फर्म हो गई है! समय पर पिकअप स्थान पर पहुँचें।</div>` : ''}
            ${req.status === 'rejected' ? `<div style="color:#b91c1c; font-size:0.68rem; font-weight:600; margin-top:3px;">❌ ड्राइवर अभी उपलब्ध नहीं है। कृपया दूसरी गाड़ी चुनें।</div>` : ''}
        </div>`;
}

function renderDriverRequests() {
    const listEl = $('driverRequestsList');
    const badgeEl = $('drvPendingCount');
    if (!listEl) return;

    const allReqs = readLS(STORAGE_KEYS.RIDE_REQUESTS, []);
    const filterMode = $('drvReqRouteFilter').value;
    const driverRoute = currentUser ? currentUser.routeKey : '';
    const filtered = allReqs.filter(req => filterMode !== 'mine' || !driverRoute || req.routeKey === driverRoute);

    badgeEl.innerText = filtered.filter(r => r.status === 'pending').length;

    if (filtered.length === 0) {
        listEl.innerHTML = `<div class="empty-state-box">अभी कोई राइड अनुरोध नहीं आया है। यात्री जब राइड बुक करेंगे, यहाँ तुरंत दिखेगा।</div>`;
        return;
    }
    listEl.innerHTML = filtered.slice().reverse().map(req => renderRideCard(req, 'driver')).join('');
}

function updateRideStatus(reqId, newStatus) {
    const allReqs = readLS(STORAGE_KEYS.RIDE_REQUESTS, []);
    const idx = allReqs.findIndex(r => r.id === reqId);
    if (idx === -1) return;

    allReqs[idx].status = newStatus;
    if (currentUser) {
        allReqs[idx].driverName = currentUser.name;
        allReqs[idx].driverVehicleNo = currentUser.vehicleNo;
    }
    writeLS(STORAGE_KEYS.RIDE_REQUESTS, allReqs);
    renderDriverRequests();

    const toastMap = {
        accepted: '✅ राइड स्वीकार कर ली गई!',
        completed: '🏁 यात्रा पूरी चिह्नित की गई!',
        rejected: '❌ राइड अस्वीकार की गई।'
    };
    showExcelToast(toastMap[newStatus] || 'अपडेट सेव हो गया।');
}

/* ================= SET TIMING & CUSTOM TRIPS / ROUTES ================= */

/** Validate start/end time, gap, and vehicle selection before saving a route schedule. */
function validateScheduleConfig(startMins, endMins, gap, vehicles) {
    if (endMins < startMins) return "आखिरी गाड़ी का समय पहली गाड़ी से बाद का होना चाहिए।";
    if (isNaN(gap) || gap < 5 || gap > 180) return "गैप 5 से 180 मिनट के बीच होना चाहिए।";
    if (vehicles.length === 0) return "कम से कम एक वाहन (ऑटो या बस) चुनें।";
    return null;
}

function loadTimingEditorForRoute() {
    const r = routes[$('tmRouteSelect').value];
    if (!r) return;
    $('tmStartTime').value = minsToTimeInput(r.startMins);
    $('tmEndTime').value = minsToTimeInput(r.endMins);
    $('tmGap').value = r.gap;
    $('tmReturnOffset').value = r.returnOffset;
    $('tmFare').value = r.fare;
    const types = r.vehicles.map(v => v.type);
    $('tmAllowAuto').checked = types.includes('auto');
    $('tmAllowBus').checked = types.includes('bus');
    renderCustomTripsList();
}

function saveRouteTiming() {
    const key = $('tmRouteSelect').value;
    const startMins = timeInputToMins($('tmStartTime').value);
    const endMins = timeInputToMins($('tmEndTime').value);
    const gap = parseInt($('tmGap').value, 10);
    const returnOffset = parseInt($('tmReturnOffset').value, 10);
    const vehicles = getCheckedVehicleTypes('tmAllowAuto', 'tmAllowBus');

    const err = validateScheduleConfig(startMins, endMins, gap, vehicles);
    if (err) { alert(err); return; }

    const overrides = readLS(STORAGE_KEYS.TIMING_OVERRIDES, {});
    overrides[key] = {
        startMins,
        endMins,
        gap,
        returnOffset: isNaN(returnOffset) ? 0 : returnOffset,
        fare: normalizeFare($('tmFare').value, '₹10'),
        vehicles
    };
    writeLS(STORAGE_KEYS.TIMING_OVERRIDES, overrides);
    rebuildRoutesFromStorage();

    $('route-select').value = key;
    $('tmRouteSelect').value = key;
    if (!vehicles.includes($('vehicle-filter').value)) {
        $('vehicle-filter').value = vehicles[0];
    }
    renderTable(false, false);
    showExcelToast("✅ नई टाइमिंग सेव और लाइव अपडेट हो गई!");
}

function resetRouteTimingToDefault() {
    const key = $('tmRouteSelect').value;
    const overrides = readLS(STORAGE_KEYS.TIMING_OVERRIDES, {});
    delete overrides[key];
    writeLS(STORAGE_KEYS.TIMING_OVERRIDES, overrides);
    rebuildRoutesFromStorage();
    $('tmRouteSelect').value = key;
    loadTimingEditorForRoute();
    renderTable(false, false);
    showExcelToast("↺ रूट टाइमिंग डिफ़ॉल्ट पर रीसेट हो गई।");
}

function addCustomTrip() {
    const key = $('tmRouteSelect').value;
    const dir = $('ctDir').value;
    const vehicleType = $('ctVehicle').value;
    const mins = timeInputToMins($('ctTime').value);
    const label = $('ctLabel').value.trim() || 'स्पेशल गाड़ी';

    const allCustom = readLS(STORAGE_KEYS.CUSTOM_TRIPS, {});
    if (!allCustom[key]) allCustom[key] = [];
    allCustom[key].push({ id: `ct-${Date.now()}`, dir, vehicleType, mins, label });
    writeLS(STORAGE_KEYS.CUSTOM_TRIPS, allCustom);

    renderCustomTripsList();
    renderTable(false, false);
    showExcelToast(`➕ ${format12(mins)} की स्पेशल गाड़ी जोड़ी गई!`);
}

function deleteCustomTrip(routeKey, tripId) {
    const allCustom = readLS(STORAGE_KEYS.CUSTOM_TRIPS, {});
    if (!allCustom[routeKey]) return;
    allCustom[routeKey] = allCustom[routeKey].filter(t => t.id !== tripId);
    writeLS(STORAGE_KEYS.CUSTOM_TRIPS, allCustom);
    renderCustomTripsList();
    renderTable(false, false);
}

function renderCustomTripsList() {
    const key = $('tmRouteSelect').value;
    const box = $('customTripList');
    if (!box) return;
    const list = (readLS(STORAGE_KEYS.CUSTOM_TRIPS, {})[key]) || [];
    if (list.length === 0) {
        box.innerHTML = `<div style="font-size:0.65rem; color:#64748b; margin-top:4px;">इस रूट पर कोई स्पेशल टाइमिंग नहीं जुड़ी है।</div>`;
        return;
    }
    box.innerHTML = list.map(t => `
        <div class="custom-trip-chip">
            <span>
                <strong>${format12(t.mins)}</strong> • ${VEHICLE_CATALOG[t.vehicleType].short} (${t.dir === 'gaon' ? 'जाने वाली' : 'आने वाली'}) — ${escapeHtml(t.label)}
            </span>
            <button type="button" class="mini-btn reject" onclick="deleteCustomTrip('${escapeHtml(key)}', '${escapeHtml(t.id)}')">🗑️</button>
        </div>
    `).join('');
}

function addNewCustomRoute() {
    const from = $('nrFrom').value.trim();
    const to = $('nrTo').value.trim();
    const startMins = timeInputToMins($('nrStart').value);
    const endMins = timeInputToMins($('nrEnd').value);
    const gap = parseInt($('nrGap').value, 10) || 30;
    const vehicles = getCheckedVehicleTypes('nrAuto', 'nrBus');

    if (!from || !to) { alert("कृपया 'कहाँ से' और 'कहाँ तक' दोनों स्थान लिखें।"); return; }
    const err = validateScheduleConfig(startMins, endMins, gap, vehicles);
    if (err) { alert(err); return; }

    const routeKey = `custom_${Date.now()}`;
    const customRoutes = readLS(STORAGE_KEYS.CUSTOM_ROUTES, {});
    customRoutes[routeKey] = {
        from,
        to,
        startMins,
        endMins,
        gap,
        returnOffset: 20,
        fare: normalizeFare($('nrFare').value, '₹20'),
        vehicles
    };
    writeLS(STORAGE_KEYS.CUSTOM_ROUTES, customRoutes);
    rebuildRoutesFromStorage();

    $('route-select').value = routeKey;
    $('vehicle-filter').value = vehicles[0];
    $('nrFrom').value = '';
    $('nrTo').value = '';
    renderTable(true, false);
    showExcelToast(`🛣️ नया रूट "${from} ↔ ${to}" जुड़ गया!`);
}

/** Persist a today-only status override ('ontime' | 'delayed' | 'cancelled') for a trip. */
function setTripStatusOverride(tripKey, status) {
    const todayKey = `${getTodayKey()}::${tripKey}`;
    const map = readLS(STORAGE_KEYS.TRIP_STATUS, {});
    if (status === 'ontime') delete map[todayKey];
    else map[todayKey] = status;
    writeLS(STORAGE_KEYS.TRIP_STATUS, map);
    renderTable(false, false);
}

function getTripStatusOverride(tripKey) {
    const map = readLS(STORAGE_KEYS.TRIP_STATUS, {});
    return map[`${getTodayKey()}::${tripKey}`] || 'ontime';
}

/* ================= USER MY RIDES MODAL ================= */

function getMyRidesList() {
    const myIds = new Set(readLS(STORAGE_KEYS.MY_BOOKING_IDS, []));
    return readLS(STORAGE_KEYS.RIDE_REQUESTS, [])
        .filter(r => myIds.has(r.id) || (currentUser && (r.passengerId === currentUser.id || r.passengerPhone === currentUser.phone)));
}

function openMyRidesModal() {
    renderMyRides();
    openModalElement('myRidesModal');
}

function closeMyRidesModal() {
    closeModalElement('myRidesModal');
}

function renderMyRides() {
    const box = $('myRidesList');
    const list = getMyRidesList();
    if (list.length === 0) {
        box.innerHTML = `<div class="empty-state-box">आपने अभी तक कोई राइड बुक नहीं की है। नीचे समय सारणी से किसी भी उपलब्ध गाड़ी पर "राइड अनुरोध" दबाएँ।</div>`;
        return;
    }
    box.innerHTML = list.slice().reverse().map(req => renderRideCard(req, 'user')).join('');
}

