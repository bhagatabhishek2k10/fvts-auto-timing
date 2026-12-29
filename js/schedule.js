/* ================= EXCEL VIEWER & CSV EXPORT ================= */

function highlightRowOnly(rowEl, isDeparted) {
    if (selectedRowElement) selectedRowElement.classList.remove('selected-green', 'selected-red');
    selectedRowElement = rowEl;
    rowEl.classList.add(isDeparted ? 'selected-red' : 'selected-green');
}

function applyExcelZoom() {
    const table = $('excelSheetTable');
    $('excelZoomLabel').innerText = `${excelZoomPercent}%`;
    table.style.width = excelZoomPercent <= 100 ? '100%' : `${excelZoomPercent}%`;
    table.style.fontSize = `${(0.48 * excelZoomPercent) / 100}rem`;
}

function changeExcelZoom(delta) {
    excelZoomPercent = Math.min(150, Math.max(50, excelZoomPercent + delta));
    applyExcelZoom();
}

function resetExcelZoom() {
    excelZoomPercent = 100;
    applyExcelZoom();
}

function openExcelViewer(filterMode = 'passed') {
    currentExcelFilter = filterMode;
    resetExcelZoom();
    renderExcelSheet();
    openModalElement('excelModal');
}

function closeExcelViewer() {
    closeModalElement('excelModal');
}

function switchExcelFilter(mode) {
    currentExcelFilter = mode;
    renderExcelSheet();
}

function renderExcelSheet() {
    const dirLabel = currentDir === 'gaon' ? "जाने वाली" : "आने वाली";
    $('excelModalTitle').innerText = `📗 ${dirLabel} गाड़ी - Excel शीट`;

    const passedList = currentDirectionExcelRecords.filter(r => r.isDeparted);
    $('exPassedBadge').innerText = passedList.length;
    $('exAllBadge').innerText = currentDirectionExcelRecords.length;
    $('exTabPassed').classList.toggle('active', currentExcelFilter === 'passed');
    $('exTabAll').classList.toggle('active', currentExcelFilter === 'all');

    const listToShow = currentExcelFilter === 'passed' ? passedList : currentDirectionExcelRecords;
    const thead = $('excelSheetHead');
    const tbody = $('excelSheetBody');
    thead.innerHTML = `
        <tr>
            <th>#</th><th>गाड़ी नं.</th><th>Route</th><th>Direction</th>
            <th>Time</th><th>Veh</th><th>Fare</th><th>Status</th>
        </tr>`;
    tbody.innerHTML = '';

    $('excelSummaryFormula').innerText =
        `${dirLabel} (${new Date().toLocaleDateString('en-IN')}) • Rows: ${listToShow.length}`;

    if (listToShow.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td class="row-idx">1</td>
                <td colspan="7" style="text-align:center; padding: 16px; color: #64748b;">
                    ${isCurrentVehicleUnavailable ? "इस रूट पर यह वाहन नहीं चलता है।" : `अभी तक ${dirLabel} कोई गाड़ी पास नहीं हुई है।`}
                </td>
            </tr>`;
        return;
    }

    listToShow.forEach((item, idx) => {
        const tr = document.createElement('tr');
        const dirBadge = item.dirKey === 'gaon'
            ? `<span class="dir-badge-going">➔ जाने वाली गाड़ी</span>`
            : `<span class="dir-badge-return">⬅ आने वाली गाड़ी</span>`;
        const statusBadge = item.isDeparted
            ? `<span class="status-pill-passed">✓ PASS</span>`
            : `<span class="status-pill-next">${escapeHtml(item.status)}</span>`;

        tr.innerHTML = `
            <td class="row-idx">${idx + 1}</td>
            <td style="font-weight:700; white-space:nowrap;">${escapeHtml(item.excelNum)}</td>
            <td>${escapeHtml(item.route)}</td>
            <td>${dirBadge}</td>
            <td style="font-weight:600; color:#1e3a8a;">${escapeHtml(item.time)}</td>
            <td>${escapeHtml(item.vehicleShort)}</td>
            <td style="font-weight:700;">${escapeHtml(item.fare)}</td>
            <td>${statusBadge}</td>`;
        tbody.appendChild(tr);
    });
}

/** Export visible Excel records as UTF-8 BOM CSV so Hindi text opens cleanly in Excel. */
function downloadExcelCsv() {
    const list = currentExcelFilter === 'passed'
        ? currentDirectionExcelRecords.filter(r => r.isDeparted)
        : currentDirectionExcelRecords;
    const headers = ['#', 'Vehicle No', 'Route', 'Direction', 'Time', 'Vehicle', 'Fare', 'Status'];
    const rows = list.map((item, idx) => [
        idx + 1, item.excelNum, item.route, item.direction,
        item.time, item.vehicleShort, item.fare, item.status
    ]);
    const csvContent = '\uFEFF' + [headers, ...rows]
        .map(row => row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(','))
        .join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `FVTS_${getTodayKey()}_${currentDir}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
}

/* ================= SCHEDULE ENGINE & LIVE CLOCK ================= */

function updateLiveClockAndCountdown() {
    const now = new Date();
    let h = now.getHours();
    const m = String(now.getMinutes()).padStart(2, '0');
    const s = String(now.getSeconds()).padStart(2, '0');
    const ampm = h >= 12 ? 'PM' : 'AM';
    h = h % 12 || 12;
    $('live-clock').innerText = `${String(h).padStart(2, '0')}:${m}:${s} ${ampm}`;

    const countdownEl = $('next-bus-countdown');
    if (isCurrentVehicleUnavailable) {
        countdownEl.innerText = "कृपया दूसरा वाहन या दूसरा रूट चुनें।";
    } else if (nextVehicleTargetMins !== null) {
        const nowSecs = (now.getHours() * 3600) + (now.getMinutes() * 60) + now.getSeconds();
        const diffSecs = (nextVehicleTargetMins * 60) - nowSecs;
        if (diffSecs > 0) {
            const remHrs = Math.floor(diffSecs / 3600);
            const remMins = Math.floor((diffSecs % 3600) / 60);
            const remSecs = diffSecs % 60;
            countdownEl.innerText = remHrs > 0
                ? `⏳ निकलने में ${remHrs} घंटे ${remMins} मिनट बाकी है।`
                : `⏳ निकलने में ${remMins} मिनट ${remSecs} सेकंड बाकी है।`;
        } else {
            renderTable(false, true);
        }
    } else {
        countdownEl.innerText = `अगले दिन सुबह ${format12(currentNextStartMins)} से शुरू होगी।`;
    }
}

function toggleCompact() {
    document.body.classList.toggle('compact-mode');
    $('zoom-btn').innerText = document.body.classList.contains('compact-mode') ? "🔍 सामान्य साइज़" : "🔍 छोटा करें";
}

function switchDirection(dir) {
    currentDir = dir;
    previousActiveTripId = null;
    selectedRowElement = null;
    $('btn-gaon').classList.toggle('active', dir === 'gaon');
    $('btn-dbg').classList.toggle('active', dir === 'dbg');
    renderTable(true, false);
}

function handleRouteChange() {
    previousActiveTripId = null;
    selectedRowElement = null;
    if (currentUser && currentUser.role === 'driver' && $('tmRouteSelect')) {
        $('tmRouteSelect').value = $('route-select').value;
        loadTimingEditorForRoute();
    }
    renderTable(true, false);
}

function getOnlineDriversForRoute(routeKey, vehicleType) {
    const liveMap = readLS(STORAGE_KEYS.DRIVER_LIVE, {});
    return Object.values(liveMap).filter(d =>
        d.online && d.routeKey === routeKey && (!vehicleType || d.vehicleType === vehicleType)
    );
}

/** Merge regular interval trips and custom trips into a chronologically sorted array. */
function collectScheduledSlots(routeKey, route, dir, vehicleType) {
    const timeOffset = dir === 'gaon' ? 0 : route.returnOffset;
    const slots = [];
    for (let baseM = route.startMins; baseM <= route.endMins; baseM += route.gap) {
        slots.push({ actualTimeMins: baseM + timeOffset, isCustom: false, customLabel: '', slotId: `reg-${baseM}` });
    }
    const customTrips = (readLS(STORAGE_KEYS.CUSTOM_TRIPS, {})[routeKey]) || [];
    customTrips.forEach(ct => {
        if (ct.dir === dir && ct.vehicleType === vehicleType) {
            slots.push({ actualTimeMins: ct.mins, isCustom: true, customLabel: ct.label, slotId: ct.id });
        }
    });
    return slots.sort((a, b) => a.actualTimeMins - b.actualTimeMins);
}

/** Build derived schedule, Excel, and booking metadata for a single trip slot. */
function buildTripViewModel(slot, idx, ctx) {
    const currentNum = idx + 1;
    const tripKey = `${ctx.key}-${ctx.dir}-${ctx.vehicleFilter}-${slot.slotId}`;
    const overrideStatus = getTripStatusOverride(tripKey);
    const effectiveMins = overrideStatus === 'delayed' ? slot.actualTimeMins + DELAY_MINUTES : slot.actualTimeMins;
    const isDeparted = overrideStatus !== 'cancelled' && effectiveMins <= ctx.nowMins;
    const timeStr = format12(slot.actualTimeMins);
    const vehicleNumberLabel = `गाड़ी नंबर ${currentNum}`;
    const routeFullSentence = `${ctx.from} से ${ctx.to} के लिए गाड़ी उपलब्ध है।`;

    const statusLabels = {
        delayed: `${DELAY_MINUTES} मिनट लेट`,
        cancelled: 'आज रद्द (Cancelled)'
    };
    const shortStatusText = statusLabels[overrideStatus] || (isDeparted ? "उपलब्ध नहीं है।" : "उपलब्ध है।");
    const tripInfo = `${vehicleNumberLabel} — ${routeFullSentence} (${ctx.vehShortType} - ${timeStr})`;

    return {
        slot,
        currentNum,
        tripKey,
        overrideStatus,
        effectiveMins,
        isDeparted,
        isNext: false,
        timeStr,
        effectiveTimeStr: format12(effectiveMins),
        vehicleNumberLabel,
        routeFullSentence,
        shortStatusText,
        tripInfo,
        activeDriverOnTrip: ctx.onlineDrivers.find(d => d.activeTripKey === tripKey)
    };
}

/** Build a table row element for a trip view model. */
function createScheduleRowElement(vm, cacheIdx, ctx, isDriverLoggedIn) {
    const row = document.createElement('tr');
    row.style.animationDelay = `${Math.min(ctx.visibleIndex * 0.04, 0.5)}s`;
    if (vm.isDeparted || vm.overrideStatus === 'cancelled') row.className = 'departed';
    else if (vm.isNext) row.className = 'active-row';

    row.onclick = () => highlightRowOnly(row, vm.isDeparted || vm.overrideStatus === 'cancelled');

    let extraChips = '';
    if (vm.slot.isCustom) {
        extraChips += `<div><span class="trip-status-chip custom">⭐ ${escapeHtml(vm.slot.customLabel)}</span></div>`;
    }
    if (vm.overrideStatus === 'delayed') {
        extraChips += `<div><span class="trip-status-chip delayed">⏰ ${DELAY_MINUTES}m लेट (${vm.effectiveTimeStr})</span></div>`;
    } else if (vm.overrideStatus === 'cancelled') {
        extraChips += `<div><span class="trip-status-chip cancelled">❌ कैंसल</span></div>`;
    }
    if (vm.activeDriverOnTrip) {
        extraChips += `<div><span class="trip-status-chip driver-here">🛺 ${escapeHtml(vm.activeDriverOnTrip.vehicleNo)} लाइव</span></div>`;
    }

    let actionCol = '';
    if (vm.overrideStatus === 'cancelled') {
        actionCol = `<div class="departed-text" style="color:#b91c1c;">आज रद्द<br><span class="passed-pill-tag">CANCEL</span></div>`;
    } else if (vm.isDeparted) {
        actionCol = `<div class="departed-text">पास हो चुकी<br><span class="passed-pill-tag">PASS</span></div>`;
    } else {
        actionCol = `<button class="request-btn" onclick="event.stopPropagation(); highlightRowOnly(this.closest('tr'), false); openModalByIndex(${cacheIdx})">राइड अनुरोध</button>`;
    }

    if (isDriverLoggedIn && !vm.isDeparted) {
        const nextDelayState = vm.overrideStatus === 'delayed' ? 'ontime' : 'delayed';
        const nextCancelState = vm.overrideStatus === 'cancelled' ? 'ontime' : 'cancelled';
        actionCol += `
            <div class="driver-row-controls">
                <button type="button" class="row-ctrl-btn ${vm.overrideStatus === 'delayed' ? 'active-delay' : ''}" onclick="event.stopPropagation(); setTripStatusOverride('${escapeHtml(vm.tripKey)}', '${nextDelayState}')">⏰ लेट</button>
                <button type="button" class="row-ctrl-btn ${vm.overrideStatus === 'cancelled' ? 'active-cancel' : ''}" onclick="event.stopPropagation(); setTripStatusOverride('${escapeHtml(vm.tripKey)}', '${nextCancelState}')">${vm.overrideStatus === 'cancelled' ? '✅ चालू' : '❌ रद्द'}</button>
            </div>`;
    }

    row.innerHTML = `
        <td><span class="serial-num">${vm.vehicleNumberLabel}</span></td>
        <td>
            <span class="time-badge">${vm.timeStr}</span>
            <div class="veh-desc">${ctx.vehShortType} — ${escapeHtml(vm.shortStatusText)}</div>
            ${extraChips}
        </td>
        <td><span class="fare-badge">${escapeHtml(ctx.fare)}</span></td>
        <td>${actionCol}</td>`;
    return row;
}

function renderUnavailableRouteState(from, to, route, selectedVehHindi) {
    nextVehicleTargetMins = null;
    $('passed-count').innerText = '0';
    $('live-banner-box').classList.add('unavailable-banner');
    $('next-bus-text').innerText = `इस रूट पर ${selectedVehHindi} नहीं चलता है`;
    $('next-bus-time').style.display = 'block';
    $('next-bus-time').innerText = 'बंद';

    const emptyRow = document.createElement('tr');
    emptyRow.innerHTML = `
        <td colspan="4" style="border:none; padding: 8px 2px;">
            <div class="not-running-box">
                🚫 इस रूट में ${selectedVehHindi} नहीं चलता है
                <span>${escapeHtml(from)} से ${escapeHtml(to)} रूट पर केवल ${escapeHtml(route.vehicles.map(v => v.name).join(' / '))}।</span>
            </div>
        </td>`;
    $('tbody').appendChild(emptyRow);
    populateDriverActiveTripSelect();
    updateLiveClockAndCountdown();
}

function updateNextVehicleBanner(nextTripVm, firstNextRow, shouldScroll) {
    const nextVehicleEl = $('next-bus-text');
    const nextTimeEl = $('next-bus-time');

    if (nextTripVm && firstNextRow) {
        nextVehicleEl.innerHTML = `<span class="banner-veh-chip">${nextTripVm.vehicleNumberLabel}</span><span class="banner-sep">—</span>${escapeHtml(nextTripVm.routeFullSentence)}`;
        nextTimeEl.style.display = 'block';
        nextTimeEl.innerText = nextTripVm.overrideStatus === 'delayed' ? nextTripVm.effectiveTimeStr : nextTripVm.timeStr;

        if (shouldScroll && !document.body.classList.contains('modal-open')) {
            setTimeout(() => firstNextRow.scrollIntoView({ behavior: 'smooth', block: 'center' }), 120);
        }
    } else {
        nextVehicleEl.innerText = "आज की सभी गाड़ियाँ पास हो चुकी हैं।";
        nextTimeEl.style.display = 'none';
    }
}

/** Render the main vehicle schedule table, banner, and Excel dataset. */
function renderTable(shouldScroll = false, triggeredByAutoPass = false) {
    const key = $('route-select').value;
    const vehicleFilter = $('vehicle-filter').value;
    const r = routes[key];
    if (!r) return;

    const tbody = $('tbody');
    tbody.innerHTML = '';
    currentDirectionExcelRecords = [];
    renderedTripsCache = [];
    selectedRowElement = null;

    const now = new Date();
    const from = currentDir === 'gaon' ? r.from : r.to;
    const to = currentDir === 'gaon' ? r.to : r.from;
    const dirLabel = currentDir === 'gaon' ? 'जाने वाली' : 'आने वाली';
    const vehMeta = VEHICLE_CATALOG[vehicleFilter] || VEHICLE_CATALOG.auto;

    $('table-head-txt').innerText = `${from} ➔ ${to} (${dirLabel})`;
    $('excel-dir-label').innerText = dirLabel;

    const onlineDrivers = getOnlineDriversForRoute(key, vehicleFilter);
    $('driverLiveStrip').innerHTML = onlineDrivers
        .map(d => `<span class="driver-online-pill">🛺 लाइव ड्राइवर: ${escapeHtml(d.driverName)} (${escapeHtml(d.vehicleNo)})</span>`)
        .join('');

    isCurrentVehicleUnavailable = !r.vehicles.some(v => v.type === vehicleFilter);
    if (isCurrentVehicleUnavailable) {
        renderUnavailableRouteState(from, to, r, vehMeta.fullLabel);
        return;
    }

    $('live-banner-box').classList.remove('unavailable-banner');
    currentNextStartMins = r.startMins + (currentDir === 'gaon' ? 0 : r.returnOffset);
    nextVehicleTargetMins = null;

    const slots = collectScheduledSlots(key, r, currentDir, vehicleFilter);
    const ctx = {
        key,
        dir: currentDir,
        vehicleFilter,
        from,
        to,
        fare: r.fare,
        vehShortType: vehMeta.short,
        nowMins: now.getHours() * 60 + now.getMinutes(),
        onlineDrivers,
        visibleIndex: 0
    };

    let nextTripVm = null;
    let firstNextRow = null;
    let passedCount = 0;
    const isDriverLoggedIn = Boolean(currentUser && currentUser.role === 'driver');

    slots.forEach((slot, idx) => {
        const vm = buildTripViewModel(slot, idx, ctx);
        if (!vm.isDeparted && vm.overrideStatus !== 'cancelled' && !nextTripVm) {
            vm.isNext = true;
            nextTripVm = vm;
            nextVehicleTargetMins = vm.effectiveMins;
        }
        if (vm.isDeparted) passedCount++;

        const cacheIdx = renderedTripsCache.push({
            tripKey: vm.tripKey,
            routeKey: key,
            routeLabel: `${from} ➔ ${to}`,
            dir: currentDir,
            dirLabel,
            vehicleType: vehicleFilter,
            vehicleNumberLabel: vm.vehicleNumberLabel,
            timeStr: vm.timeStr,
            fare: r.fare,
            tripInfo: vm.tripInfo,
            overrideStatus: vm.overrideStatus,
            isDeparted: vm.isDeparted,
            activeDriverOnTrip: vm.activeDriverOnTrip
        }) - 1;

        currentDirectionExcelRecords.push({
            excelNum: String(vm.currentNum),
            tripNo: vm.vehicleNumberLabel,
            tripInfo: vm.tripInfo,
            route: `${from}➔${to}`,
            fullRoute: `${from} से ${to}`,
            dirKey: currentDir,
            direction: dirLabel,
            time: vm.timeStr,
            vehicleShort: vehMeta.short,
            vehicle: `${vehMeta.short} — ${vm.shortStatusText}`,
            fare: r.fare,
            isDeparted: vm.isDeparted,
            status: vm.overrideStatus === 'cancelled'
                ? 'CANCEL'
                : (vm.isDeparted ? 'PASSED' : (vm.overrideStatus === 'delayed' ? 'LATE' : (vm.isNext ? 'NEXT' : 'WAIT')))
        });

        const row = createScheduleRowElement(vm, cacheIdx, ctx, isDriverLoggedIn);
        ctx.visibleIndex++;
        if (vm.isNext) firstNextRow = row;
        tbody.appendChild(row);
    });

    $('passed-count').innerText = passedCount;
    if ($('excelModal').classList.contains('active')) renderExcelSheet();

    const nextTripId = nextTripVm ? nextTripVm.tripKey : null;
    if (triggeredByAutoPass && previousActiveTripId && previousActiveTripId !== nextTripId) {
        showExcelToast(`✅ ${dirLabel} गाड़ी पास हुई! Excel अपडेट (${passedCount} पास)`);
    }
    previousActiveTripId = nextTripId;

    updateNextVehicleBanner(nextTripVm, firstNextRow, shouldScroll);
    populateDriverActiveTripSelect();
    updateLiveClockAndCountdown();
}

/* ================= RIDE REQUEST MODAL & WHATSAPP ================= */

function openModalByIndex(idx) {
    const tripObj = renderedTripsCache[idx];
    if (!tripObj) return;
    selectedTripObj = tripObj;
    selectedTrip = tripObj.tripInfo;

    const onlineDrivers = getOnlineDriversForRoute(tripObj.routeKey, tripObj.vehicleType);
    const targetPhone = (tripObj.activeDriverOnTrip && tripObj.activeDriverOnTrip.phone)
        || (onlineDrivers[0] && onlineDrivers[0].phone)
        || DEFAULT_ADMIN_PHONE;
    $('targetDriverPhoneLabel').innerText = targetPhone;

    const hintEl = $('rideAuthHint');
    if (currentUser) {
        $('pName').value = currentUser.name || '';
        $('pPhone').value = currentUser.phone || '';
        hintEl.style.display = 'none';
    } else {
        hintEl.style.display = 'block';
    }

    lastSubmittedRequestId = null;
    if ($('bookingConfirmBox')) $('bookingConfirmBox').style.display = 'none';
    $('waFallback').style.display = 'none';
    openModalElement('modal');
}

function updateBookingConfirmBox() {
    const box = $('bookingConfirmBox');
    if (!box || !lastSubmittedRequestId) return;
    const req = readLS(STORAGE_KEYS.RIDE_REQUESTS, []).find(r => r.id === lastSubmittedRequestId);
    if (!req) return;

    box.className = `booking-confirm-box ${req.status === 'accepted' || req.status === 'completed' ? 'accepted' : (req.status === 'rejected' ? 'rejected' : '')}`;
    box.style.display = 'block';

    let title = '⏳ राइड अनुरोध भेजा गया — ड्राइवर की पुष्टि बाकी';
    let detail = `<strong>${escapeHtml(req.routeLabel)}</strong> (${escapeHtml(req.timeStr)} • ${escapeHtml(req.fare)}) के लिए आपका अनुरोध ड्राइवर पैनल में पहुँच गया है।`;
    if (req.status === 'accepted') {
        title = '🎉 बुकिंग कन्फर्म हो गई! (Accepted)';
        detail = `ड्राइवर <strong>${escapeHtml(req.driverName || 'Auto Driver')}</strong> (${escapeHtml(req.driverVehicleNo || '')}) ने आपकी राइड स्वीकार कर ली है।`;
    } else if (req.status === 'rejected') {
        title = '❌ राइड अस्वीकार की गई (Rejected)';
        detail = `ड्राइवर अभी इस ट्रिप के लिए उपलब्ध नहीं है। कृपया समय सारणी से दूसरी गाड़ी चुनें।`;
    } else if (req.status === 'completed') {
        title = '🏁 यात्रा पूरी हुई (Completed)';
        detail = `आपकी यह राइड सफलतापूर्वक पूरी हो चुकी है।`;
    }

    box.innerHTML = `
        <div class="confirm-title">${title}</div>
        <div>${detail}</div>
        <div class="confirm-actions">
            <button type="button" class="mini-btn accept" onclick="closeModal(); openMyRidesModal();">🎫 मेरी बुकिंग देखें</button>
        </div>`;
}

function closeModal() {
    closeModalElement('modal');
}

function copyBookingMsg() {
    if (!lastGeneratedMsg) return;
    const targetPhone = $('targetDriverPhoneLabel').innerText || DEFAULT_ADMIN_PHONE;
    navigator.clipboard.writeText(lastGeneratedMsg).then(() => {
        alert(`मैसेज कॉपी हो गया है! अब WhatsApp पर ${targetPhone} को पेस्ट करके भेज दें।`);
    }).catch(() => {
        alert("कृपया ऊपर दिए हरे बटन से WhatsApp खोलें।");
    });
}

function openWhatsAppSafely(waApiUrl, waMeUrl) {
    try {
        const win = window.open(waApiUrl, '_blank', 'noopener,noreferrer');
        if (win) return;
    } catch (err) {}

    try {
        const link = document.createElement('a');
        link.href = waMeUrl;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.style.display = 'none';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    } catch (err) {}
}

$('reqForm').addEventListener('submit', function(e) {
    e.preventDefault();
    const name = $('pName').value.trim();
    const phone = $('pPhone').value.trim();
    const pickup = $('pPickup').value.trim();
    const targetPhone = $('targetDriverPhoneLabel').innerText || DEFAULT_ADMIN_PHONE;

    if (selectedTripObj) {
        const reqId = `req-${Date.now()}`;
        const allReqs = readLS(STORAGE_KEYS.RIDE_REQUESTS, []);
        allReqs.push({
            id: reqId,
            routeKey: selectedTripObj.routeKey,
            routeLabel: selectedTripObj.routeLabel,
            dir: selectedTripObj.dir,
            dirLabel: selectedTripObj.dirLabel,
            tripKey: selectedTripObj.tripKey,
            tripInfo: selectedTrip,
            timeStr: selectedTripObj.timeStr,
            fare: selectedTripObj.fare,
            vehicleType: selectedTripObj.vehicleType,
            passengerId: currentUser ? currentUser.id : 'guest',
            passengerName: name,
            passengerPhone: phone,
            pickup,
            targetDriverPhone: targetPhone,
            status: 'pending',
            driverName: selectedTripObj.activeDriverOnTrip ? selectedTripObj.activeDriverOnTrip.driverName : '',
            driverVehicleNo: selectedTripObj.activeDriverOnTrip ? selectedTripObj.activeDriverOnTrip.vehicleNo : '',
            createdAt: Date.now()
        });
        writeLS(STORAGE_KEYS.RIDE_REQUESTS, allReqs);

        const myIds = readLS(STORAGE_KEYS.MY_BOOKING_IDS, []);
        myIds.push(reqId);
        writeLS(STORAGE_KEYS.MY_BOOKING_IDS, myIds);
        lastSubmittedRequestId = reqId;
        updateBookingConfirmBox();

        if (currentUser && currentUser.role === 'driver') renderDriverRequests();
        else applyAuthStateToUI();
    }

    lastGeneratedMsg = `नमस्ते, मुझे राइड बुकिंग के लिए अनुरोध भेजना है.\n\n` +
                       `*नाम:* ${name}\n*संपर्क:* ${phone}\n` +
                       (pickup ? `*पिकअप:* ${pickup}\n` : '') +
                       `*विवरण:* ${selectedTrip}\n\n` +
                       `कृपया इसे कन्फर्म करें.`;

    const adminWhatsApp = targetPhone.startsWith('91') ? targetPhone : `91${targetPhone}`;
    const encodedText = encodeURIComponent(lastGeneratedMsg);
    const waApiUrl = `https://api.whatsapp.com/send?phone=${adminWhatsApp}&text=${encodedText}`;
    const waMeUrl = `https://wa.me/${adminWhatsApp}?text=${encodedText}`;

    $('directWaAppBtn').href = waApiUrl;
    $('directWaWebBtn').href = waMeUrl;
    $('waFallback').style.display = 'block';

    showExcelToast("✅ राइड बुकिंग सेव हो गई और ड्राइवर पैनल में भेज दी गई!");
    openWhatsAppSafely(waApiUrl, waMeUrl);
});

/* ================= GLOBAL EVENTS & INITIALIZATION ================= */

// Close modals on Escape key or backdrop click
document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeAllModals();
});
MODAL_IDS.forEach(id => {
    $(id).addEventListener('click', (e) => {
        if (e.target === e.currentTarget) closeModalElement(id);
    });
});

// Cross-tab live sync (User tab <-> Driver tab)
window.addEventListener('storage', (e) => {
    if (!Object.values(STORAGE_KEYS).includes(e.key)) return;
    rebuildRoutesFromStorage();
    currentUser = readLS(STORAGE_KEYS.SESSION, null);
    applyAuthStateToUI();
    if (currentUser && currentUser.role === 'driver') {
        renderDriverRequests();
        renderCustomTripsList();
    }
    if ($('myRidesModal').classList.contains('active')) renderMyRides();
    renderTable(false, false);
});

initLogoFallback();
seedDemoAccountsIfEmpty();
rebuildRoutesFromStorage();
currentUser = readLS(STORAGE_KEYS.SESSION, null);
applyAuthStateToUI();
syncDriverWorkspace();
handleRouteChange();
syncFromCloud(true);
setInterval(updateLiveClockAndCountdown, 1000);
setInterval(() => renderTable(false, true), 30000);
setInterval(() => syncFromCloud(true), 6000);
window.addEventListener('focus', () => syncFromCloud(true));
