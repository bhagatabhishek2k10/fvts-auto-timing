/* ================= AUTHENTICATION (USER & AUTO DRIVER) ================= */

function openAuthModal(mode = 'login', preferredRole = null) {
    hideAuthError();
    if (preferredRole) selectAuthRole(preferredRole);
    switchAuthMode(mode);
    syncAllRouteDropdowns();
    openModalElement('authModal');
}

function closeAuthModal() {
    closeModalElement('authModal');
}

function selectAuthRole(role) {
    authRole = role;
    $('roleOptUser').classList.toggle('selected', role === 'user');
    $('roleOptDriver').classList.toggle('selected', role === 'driver');
    $('driverExtraFields').style.display = (role === 'driver' && authMode === 'register') ? 'block' : 'none';
    hideAuthError();
}

function switchAuthMode(mode) {
    authMode = mode;
    $('authTabLogin').classList.toggle('active', mode === 'login');
    $('authTabRegister').classList.toggle('active', mode === 'register');
    $('loginForm').style.display = mode === 'login' ? 'block' : 'none';
    $('registerForm').style.display = mode === 'register' ? 'block' : 'none';
    $('driverExtraFields').style.display = (authRole === 'driver' && mode === 'register') ? 'block' : 'none';
    hideAuthError();
}

function showAuthError(msg) {
    const el = $('authErrorMsg');
    el.innerText = msg;
    el.style.display = 'block';
}

function hideAuthError() {
    $('authErrorMsg').style.display = 'none';
}

/** Synchronize driver dashboard controls when a driver session is active. */
function syncDriverWorkspace() {
    if (!currentUser || currentUser.role !== 'driver') return;
    if (routes[currentUser.routeKey]) {
        $('route-select').value = currentUser.routeKey;
    }
    if (currentUser.vehicleType) {
        $('vehicle-filter').value = currentUser.vehicleType;
    }
    $('tmRouteSelect').value = $('route-select').value;
    loadTimingEditorForRoute();
    renderDriverRequests();
    renderCustomTripsList();
}

function setSession(account) {
    currentUser = account;
    writeLS(STORAGE_KEYS.SESSION, account);
    applyAuthStateToUI();
    syncDriverWorkspace();
    renderTable(false, false);
}

function logoutUser() {
    if (currentUser && currentUser.role === 'driver') {
        updateDriverLiveRecord({ online: false });
    }
    currentUser = null;
    localStorage.removeItem(STORAGE_KEYS.SESSION);
    applyAuthStateToUI();
    renderTable(false, false);
    showExcelToast("👋 आप सफलतापूर्वक लॉगआउट हो गए हैं।");
}

function quickDemoLogin(role) {
    seedDemoAccountsIfEmpty();
    const acc = readLS(STORAGE_KEYS.ACCOUNTS, []).find(a => a.role === role);
    if (!acc) return;
    setSession(acc);
    closeAuthModal();
    showExcelToast(role === 'driver'
        ? `🛺 ड्राइवर लॉगिन: ${acc.name} (${acc.vehicleNo})`
        : `👤 यात्री लॉगिन: ${acc.name}`);
}

function handleSetTimingShortcut() {
    if (currentUser && currentUser.role === 'driver') {
        $('driverPanelCard').classList.add('active');
        switchDriverTab('timing');
        $('tmRouteSelect').value = $('route-select').value;
        loadTimingEditorForRoute();
        scrollToDriverPanel();
    } else {
        openAuthModal('login', 'driver');
        showAuthError("टाइमिंग सेट करने के लिए कृपया ऑटो ड्राइवर खाते से लॉगिन करें (या नीचे Demo ऑटो ड्राइवर बटन दबाएँ)।");
    }
}

function applyAuthStateToUI() {
    const summaryEl = $('authUserSummary');
    const actionsEl = $('headerAuthActions');
    const driverPanel = $('driverPanelCard');

    if (!currentUser) {
        const myCount = typeof getMyRidesList === 'function' ? getMyRidesList().length : 0;
        summaryEl.innerHTML = `<span class="user-avatar-chip">👤 अतिथि मोड (Guest)</span>`;
        actionsEl.innerHTML = `
            ${myCount > 0 ? `<button type="button" class="hdr-btn hdr-btn-rides" onclick="openMyRidesModal()">🎫 मेरी बुकिंग (${myCount})</button>` : ''}
            <button type="button" class="hdr-btn hdr-btn-login" onclick="openAuthModal('login', 'user')">🔐 यात्री / ड्राइवर लॉगिन</button>`;
        driverPanel.classList.remove('active');
        return;
    }

    if (currentUser.role === 'driver') {
        const liveMap = readLS(STORAGE_KEYS.DRIVER_LIVE, {});
        const isOnline = Boolean(liveMap[currentUser.id] && liveMap[currentUser.id].online);
        summaryEl.innerHTML = `
            <span class="user-avatar-chip">
                <span class="role-tag driver">DRIVER</span>
                ${escapeHtml(currentUser.name)} • ${isOnline ? '🟢 ON' : '🔴 OFF'}
            </span>`;
        actionsEl.innerHTML = `
            <button type="button" class="hdr-btn hdr-btn-driver" onclick="scrollToDriverPanel()">🛺 ड्राइवर पैनल</button>
            <button type="button" class="hdr-btn hdr-btn-logout" onclick="logoutUser()">लॉगआउट</button>`;
        driverPanel.classList.add('active');
        updateDriverPanelHeader();
    } else {
        summaryEl.innerHTML = `
            <span class="user-avatar-chip">
                <span class="role-tag user">USER</span>
                ${escapeHtml(currentUser.name)}
            </span>`;
        actionsEl.innerHTML = `
            <button type="button" class="hdr-btn hdr-btn-rides" onclick="openMyRidesModal()">🎫 मेरी बुकिंग (${getMyRidesList().length})</button>
            <button type="button" class="hdr-btn hdr-btn-logout" onclick="logoutUser()">लॉगआउट</button>`;
        driverPanel.classList.remove('active');
    }
}

function scrollToDriverPanel() {
    $('driverPanelCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

$('loginForm').addEventListener('submit', function(e) {
    e.preventDefault();
    hideAuthError();
    const phone = $('loginPhone').value.trim();
    const pass = $('loginPassword').value.trim();
    const accounts = readLS(STORAGE_KEYS.ACCOUNTS, []);
    const found = accounts.find(a => a.phone === phone && a.pass === pass && a.role === authRole);

    if (!found) {
        const otherRole = accounts.find(a => a.phone === phone && a.pass === pass);
        showAuthError(otherRole
            ? `यह नंबर '${otherRole.role === 'driver' ? 'ऑटो ड्राइवर' : 'यात्री'}' खाते में पंजीकृत है। ऊपर सही भूमिका चुनें।`
            : "गलत मोबाइल नंबर या पासवर्ड। (डेमो बटन से भी तुरंत लॉगिन कर सकते हैं)");
        return;
    }
    setSession(found);
    closeAuthModal();
    showExcelToast(`✅ स्वागत है, ${found.name}!`);
});

$('registerForm').addEventListener('submit', function(e) {
    e.preventDefault();
    hideAuthError();
    const name = $('regName').value.trim();
    const phone = $('regPhone').value.trim();
    const pass = $('regPassword').value.trim();

    if (!/^\d{10}$/.test(phone)) {
        showAuthError("कृपया 10 अंकों का सही मोबाइल नंबर दर्ज करें।");
        return;
    }
    if (pass.length < 4) {
        showAuthError("पासवर्ड कम से कम 4 अक्षरों का होना चाहिए।");
        return;
    }

    const accounts = readLS(STORAGE_KEYS.ACCOUNTS, []);
    if (accounts.some(a => a.phone === phone && a.role === authRole)) {
        showAuthError("यह मोबाइल नंबर इस भूमिका में पहले से पंजीकृत है। कृपया लॉगिन करें।");
        return;
    }

    const newAcc = { id: `${authRole}-${Date.now()}`, role: authRole, name, phone, pass };
    if (authRole === 'driver') {
        const vehicleNo = $('regVehicleNo').value.trim().toUpperCase();
        if (!vehicleNo) {
            showAuthError("कृपया अपनी गाड़ी नंबर (जैसे BR-07-PA-4521) दर्ज करें।");
            return;
        }
        newAcc.vehicleType = $('regVehicleType').value;
        newAcc.vehicleNo = vehicleNo;
        newAcc.routeKey = $('regDriverRoute').value;
    }

    accounts.push(newAcc);
    writeLS(STORAGE_KEYS.ACCOUNTS, accounts);
    setSession(newAcc);
    closeAuthModal();
    showExcelToast(`🎉 खाता बन गया! स्वागत है ${newAcc.name}`);
});

