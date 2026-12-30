/*
 * The More for HJ — 화면 동작 (DOM · 저장 · 네트워크)
 * 계산 규칙 자체는 js/calc.js (TheMoreCalc) 에 있다.
 */
(function () {
    'use strict';

    var C = window.TheMoreCalc;
    if (!C) return;

    var CURRENCY_MAP = C.CURRENCY_MAP;
    var CONTINENTS = C.CONTINENTS;

    var STATE_KEY = 'themore_v23_state';            // 기존 저장 키 그대로 (기록·설정 이어받기)
    var LAST_RATE_KEY = 'themore_last_usd_rate';
    var USD_HISTORY_KEY = 'themore_usd_history_map';
    var RATE_CACHE_KEY = 'themore_rate_cache';
    var REALM_URL = 'https://api.themore.app/api/v1/rate';
    var OPEN_ER_URL = 'https://open.er-api.com/v6/latest/USD';
    var FRANKFURTER_BASE = 'https://api.frankfurter.dev/v1/';   // 구 api.frankfurter.app 은 301 리다이렉트만 남음
    var RESUME_STALE_MS = 10 * 60 * 1000;
    var TREND_API_HEADERS = { 'sec-ch-ua-mobile': '?0', 'User-Agent': 'Mozilla/5.0 (TheMore HJ Android)' };

    function $(id) { return document.getElementById(id); }
    function pad2(n) { return String(n).padStart(2, '0'); }

    // ───────── DOM 참조 ─────────
    var tabMain = $('tab_main'), tabSub = $('tab_sub');
    var topDropdown = $('top_dropdown'), topTrigger = $('top_trigger'), topOptions = $('top_options');
    var bottomDropdown = $('bottom_dropdown'), bottomTrigger = $('bottom_trigger'), bottomOptions = $('bottom_options');
    var statusDot = $('status_dot'), statusLbl = $('status_lbl'), timeLbl = $('time_lbl');
    var rateInput = $('rate_input'), ratePlaceholder = $('rate_placeholder'), rateReset = $('rate_reset');
    var btnRefresh = $('btn_refresh');
    var amountInput = $('amount_input'), amountClear = $('amount_clear'), btnCalc = $('btn_calc');
    var resultCard = $('result_card'), finalRes = $('final_res'), resultBadge = $('result_mode_badge');
    var rateInfoLine = $('rate_info_line'), breakdownLine = $('breakdown_line');
    var historyBox = $('history_box'), historyCount = $('history_count'), btnClearHistory = $('btn_clear_history');
    var historySummary = $('history_summary');
    var guideGrid = $('guide_grid'), guideHead = $('guide_head');
    var trendTitle = $('trend_title'), trendTrack = $('trend_slider_track');
    var trendSlideUsd = $('trend_slide_usd'), trendSlideSel = $('trend_slide_sel');
    var dot0 = $('dot_0'), dot1 = $('dot_1'), trendArea = $('trend_area');
    var modeToggle = $('mode_toggle'), modeIcon = $('mode_icon'), modeText = $('mode_text');
    var themeToggle = $('theme_toggle'), themeIcon = $('theme_icon');
    var guideModal = $('guide_modal'), popGuideTitle = $('pop_guide_title'), popGuideList = $('pop_guide_list');
    var customTargetInput = $('custom_target_input'), customTargetResult = $('custom_target_result');
    var trendModal = $('trend_modal'), popTrendTitle = $('pop_trend_title');
    var popSummaryLabel = $('pop_summary_label'), popTodayRate = $('pop_today_rate'), popTodayDate = $('pop_today_date');
    var popMaxRate = $('pop_max_rate'), popMaxDate = $('pop_max_date');
    var popMinRate = $('pop_min_rate'), popMinDate = $('pop_min_date');
    var popAvgRate = $('pop_avg_rate'), popAvgDate = $('pop_avg_date');
    var popVsCard = $('pop_vs_card'), popVsAvg = $('pop_vs_avg'), popVsDate = $('pop_vs_date');
    var popChartBox = $('pop_chart_box');
    var toast = $('toast'), toastMsg = $('toast_msg'), toastAction = $('toast_action');

    // ───────── 상태 ─────────
    var currentTab = 'MAIN';
    var historyLog = [];
    var selectedCurrencyCode = 'USD';
    var selectedContinentCode = 'ALL';
    var lastMainCurrency = 'USD';
    var lastSubContinent = 'ALL';
    var lastSubCurrency = 'HKD';
    var rawNumericRate = 0;
    var systemViewMode = 'NORMAL';
    var theme = 'dark';
    var globalCachedUsdTt = 1350.00;
    var currentVisaRatesMap = {};
    var cachedRates = {};
    var trendActivePage = 0;
    var globalRenderedPoints = [];
    var isSyncing = false;
    var trendHistorySyncing = false;
    var lastSyncAt = 0;
    var lastResult = null;
    var lastClearedHistory = null;
    var initialized = false;
    var toastTimer = null;
    var toastActionHandler = null;

    // ───────── 저장 ─────────
    function readJson(key, fallback) {
        try {
            var raw = localStorage.getItem(key);
            if (!raw) return fallback;
            var parsed = JSON.parse(raw);
            return (parsed && typeof parsed === 'object') ? parsed : fallback;
        } catch (e) { return fallback; }
    }
    function writeJson(key, value) {
        try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {}
    }
    function readUsdHistory() { return readJson(USD_HISTORY_KEY, {}); }
    function writeUsdHistory(map) { writeJson(USD_HISTORY_KEY, map); }

    function loadAppState() {
        var state = readJson(STATE_KEY, {});
        currentTab = state.currentTab === 'SUB' ? 'SUB' : 'MAIN';
        selectedCurrencyCode = CURRENCY_MAP[state.selectedCurrencyCode] ? state.selectedCurrencyCode : 'USD';
        selectedContinentCode = CONTINENTS[state.selectedContinentCode] ? state.selectedContinentCode : 'ALL';
        var savedMain = CURRENCY_MAP[state.lastMainCurrency];
        lastMainCurrency = (savedMain && savedMain.isMajor) ? state.lastMainCurrency : 'USD';
        lastSubContinent = CONTINENTS[state.lastSubContinent] ? state.lastSubContinent : 'ALL';
        var savedSub = CURRENCY_MAP[state.lastSubCurrency];
        lastSubCurrency = (savedSub && !savedSub.isMajor) ? state.lastSubCurrency : 'HKD';
        systemViewMode = state.systemViewMode === 'LARGE' ? 'LARGE' : 'NORMAL';
        historyLog = Array.isArray(state.historyLog) ? state.historyLog : [];
        theme = state.theme === 'light' ? 'light' : 'dark';
        // 탭과 통화 종류가 어긋난 저장값 보정
        var selInfo = CURRENCY_MAP[selectedCurrencyCode];
        if (currentTab === 'MAIN' && !(selInfo && selInfo.isMajor)) selectedCurrencyCode = lastMainCurrency;
        if (currentTab === 'SUB' && (!selInfo || selInfo.isMajor)) selectedCurrencyCode = lastSubCurrency;

        var savedRate = parseFloat(localStorage.getItem(LAST_RATE_KEY));
        if (isFinite(savedRate) && savedRate > 500 && savedRate < 2500) globalCachedUsdTt = savedRate;
        cachedRates = readJson(RATE_CACHE_KEY, {});
    }

    function saveAppState() {
        writeJson(STATE_KEY, {
            version: 2,
            currentTab: currentTab,
            selectedCurrencyCode: selectedCurrencyCode,
            selectedContinentCode: selectedContinentCode,
            lastMainCurrency: lastMainCurrency,
            lastSubContinent: lastSubContinent,
            lastSubCurrency: lastSubCurrency,
            systemViewMode: systemViewMode,
            historyLog: historyLog,
            theme: theme
        });
    }

    // ───────── 테마 · 글씨 크기 ─────────
    function applyTheme(nextTheme) {
        theme = nextTheme === 'light' ? 'light' : 'dark';
        document.documentElement.setAttribute('data-theme', theme);
        themeIcon.textContent = theme === 'light' ? '🌙' : '☀';
        var meta = document.querySelector('meta[name="theme-color"]');
        if (meta) meta.setAttribute('content', theme === 'light' ? '#eef1f9' : '#070812');
        themeToggle.setAttribute('aria-label', theme === 'light' ? '다크 테마로 바꾸기' : '라이트 테마로 바꾸기');
    }

    function applyModeUI() {
        var large = systemViewMode === 'LARGE';
        document.body.classList.toggle('large-font-mode', large);
        modeToggle.classList.toggle('active', large);
        modeIcon.textContent = large ? '▼' : '▲';
        modeText.textContent = large ? '일반글씨' : '큰글씨';
        modeToggle.setAttribute('aria-label', large ? '일반 글씨 크기로 바꾸기' : '큰 글씨로 보기');
    }

    function changeEngineMode(targetMode) {
        systemViewMode = targetMode === 'LARGE' ? 'LARGE' : 'NORMAL';
        applyModeUI();
        saveAppState();
        renderHistory();
        updateGuideTable();
    }

    // ───────── 토스트 ─────────
    function showToast(message, options) {
        options = options || {};
        if (toastTimer) { clearTimeout(toastTimer); toastTimer = null; }
        toastMsg.textContent = message;
        if (options.actionLabel && typeof options.action === 'function') {
            toastAction.textContent = options.actionLabel;
            toastAction.style.display = '';
            toastActionHandler = options.action;
        } else {
            toastAction.style.display = 'none';
            toastActionHandler = null;
        }
        toast.classList.add('show');
        toastTimer = setTimeout(function () {
            toast.classList.remove('show');
            toastActionHandler = null;
            toastTimer = null;
        }, options.duration || 2400);
    }

    function prefersReducedMotion() {
        try { return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; }
    }

    function copyToClipboard(text) {
        function legacyCopy() {
            try {
                var ta = document.createElement('textarea');
                ta.value = text;
                ta.setAttribute('readonly', '');
                ta.style.position = 'fixed';
                ta.style.top = '-1000px';
                ta.style.opacity = '0';
                document.body.appendChild(ta);
                ta.select();
                var ok = document.execCommand('copy');
                document.body.removeChild(ta);
                return ok;
            } catch (e) { return false; }
        }
        if (navigator.clipboard && navigator.clipboard.writeText) {
            return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return legacyCopy(); });
        }
        return Promise.resolve(legacyCopy());
    }

    // ───────── 통화 선택 드롭다운 ─────────
    function getInfo() { return CURRENCY_MAP[selectedCurrencyCode]; }

    function setTriggerText(trigger, text) {
        var span = trigger.querySelector('.trigger-text');
        if (span) span.textContent = text;
        else trigger.textContent = text;
    }

    function closeAllDropdowns(except) {
        [topDropdown, bottomDropdown].forEach(function (el) {
            if (el && el !== except) {
                el.classList.remove('active');
                var tr = el.querySelector('.select-trigger');
                if (tr) tr.setAttribute('aria-expanded', 'false');
            }
        });
    }

    function toggleDropdown(id, ev) {
        if (ev) { ev.preventDefault(); ev.stopPropagation(); }
        var target = $(id);
        var isActive = target.classList.contains('active');
        closeAllDropdowns();
        if (!isActive) {
            target.classList.add('active');
            var targetTrigger = target.querySelector('.select-trigger');
            if (targetTrigger) targetTrigger.setAttribute('aria-expanded', 'true');
            var search = target.querySelector('.option-search');
            if (search && search.value) {
                search.value = '';
                search.dispatchEvent(new Event('input'));
            }
            var sel = target.querySelector('.option-item.selected');
            if (sel && sel.scrollIntoView) {
                setTimeout(function () { try { sel.scrollIntoView({ block: 'nearest' }); } catch (e) {} }, 30);
            }
        }
    }

    function markSelectedOption(container, code) {
        var items = container.querySelectorAll('.option-item');
        for (var i = 0; i < items.length; i++) {
            var el = items[i];
            var on = el.getAttribute('data-code') === code;
            el.classList.toggle('selected', on);
            el.setAttribute('aria-selected', on ? 'true' : 'false');
        }
    }

    function switchTab(tabName, isInitial) {
        if (tabName !== 'SUB') tabName = 'MAIN';
        currentTab = tabName;
        tabMain.classList.toggle('active', tabName === 'MAIN');
        tabSub.classList.toggle('active', tabName === 'SUB');
        tabMain.setAttribute('aria-selected', tabName === 'MAIN' ? 'true' : 'false');
        tabSub.setAttribute('aria-selected', tabName === 'SUB' ? 'true' : 'false');

        if (tabName === 'MAIN') {
            bottomDropdown.classList.add('hidden');
            if (!isInitial) selectedCurrencyCode = lastMainCurrency;
            renderMainCurrenciesTop();
        } else {
            bottomDropdown.classList.remove('hidden');
            if (!isInitial) {
                selectedContinentCode = lastSubContinent;
                selectedCurrencyCode = lastSubCurrency;
            }
            renderContinentTop();
            updateSubCurrencyBottom();
        }
        if (!isInitial) {
            closeAllDropdowns();
            saveAppState();
        }
    }

    function renderMainCurrenciesTop() {
        topOptions.innerHTML = '';
        var info = CURRENCY_MAP[selectedCurrencyCode];
        if (info && info.isMajor) setTriggerText(topTrigger, info.name + ' (' + info.code + ')');
        var grid = document.createElement('div');
        grid.className = 'options-grid';
        Object.keys(CURRENCY_MAP).forEach(function (code) {
            var cur = CURRENCY_MAP[code];
            if (!cur.isMajor) return;
            var div = document.createElement('div');
            div.className = 'option-item' + (code === selectedCurrencyCode ? ' selected' : '');
            div.setAttribute('role', 'option');
            div.setAttribute('aria-selected', code === selectedCurrencyCode ? 'true' : 'false');
            div.setAttribute('data-code', code);
            div.textContent = cur.name + ' (' + code + ')';
            div.addEventListener('click', function (e) {
                e.stopPropagation();
                selectedCurrencyCode = code;
                lastMainCurrency = code;
                setTriggerText(topTrigger, cur.name + ' (' + code + ')');
                closeAllDropdowns();
                markSelectedOption(topOptions, code);
                saveAppState();
                extractRateFromActiveCache();
            });
            grid.appendChild(div);
        });
        topOptions.appendChild(grid);
        extractRateFromActiveCache();
    }

    function renderContinentTop() {
        topOptions.innerHTML = '';
        setTriggerText(topTrigger, CONTINENTS[selectedContinentCode] || CONTINENTS.ALL);
        var grid = document.createElement('div');
        grid.className = 'options-grid';
        Object.keys(CONTINENTS).forEach(function (code) {
            var div = document.createElement('div');
            div.className = 'option-item' + (code === selectedContinentCode ? ' selected' : '');
            div.setAttribute('role', 'option');
            div.setAttribute('aria-selected', code === selectedContinentCode ? 'true' : 'false');
            div.setAttribute('data-code', code);
            div.textContent = CONTINENTS[code];
            div.addEventListener('click', function (e) {
                e.stopPropagation();
                selectedContinentCode = code;
                lastSubContinent = code;
                setTriggerText(topTrigger, CONTINENTS[code]);
                closeAllDropdowns();
                markSelectedOption(topOptions, code);
                saveAppState();
                updateSubCurrencyBottom();
            });
            grid.appendChild(div);
        });
        topOptions.appendChild(grid);
    }

    function updateSubCurrencyBottom() {
        var validList = C.getSubCurrencyList(selectedContinentCode);
        if (validList.length && !validList.some(function (c) { return c.code === selectedCurrencyCode; })) {
            selectedCurrencyCode = validList[0].code;
        }
        lastSubCurrency = selectedCurrencyCode;
        var selInfo = CURRENCY_MAP[selectedCurrencyCode];
        if (selInfo) setTriggerText(bottomTrigger, selInfo.name + ' (' + selInfo.code + ')');

        bottomOptions.innerHTML = '';
        if (validList.length > 8) {
            var search = document.createElement('input');
            search.type = 'search';
            search.id = 'sub_search';
            search.className = 'option-search';
            search.placeholder = '통화 검색 (이름 또는 코드)';
            search.setAttribute('autocomplete', 'off');
            search.addEventListener('input', function () { renderSubOptions(validList, search.value); });
            bottomOptions.appendChild(search);
        }
        var grid = document.createElement('div');
        grid.className = 'options-grid';
        grid.id = 'sub_options_grid';
        bottomOptions.appendChild(grid);
        renderSubOptions(validList, '');
        extractRateFromActiveCache();
    }

    function renderSubOptions(validList, query) {
        var grid = $('sub_options_grid');
        if (!grid) return;
        var q = String(query || '').trim().toLowerCase();
        grid.innerHTML = '';
        var shown = 0;
        validList.forEach(function (info) {
            if (q && (info.name + ' ' + info.code + ' ' + info.symbol).toLowerCase().indexOf(q) === -1) return;
            var div = document.createElement('div');
            div.className = 'option-item' + (info.code === selectedCurrencyCode ? ' selected' : '');
            div.setAttribute('role', 'option');
            div.setAttribute('aria-selected', info.code === selectedCurrencyCode ? 'true' : 'false');
            div.setAttribute('data-code', info.code);
            div.textContent = info.name + ' (' + info.code + ')';
            div.addEventListener('click', function (e) {
                e.stopPropagation();
                selectedCurrencyCode = info.code;
                lastSubCurrency = info.code;
                setTriggerText(bottomTrigger, info.name + ' (' + info.code + ')');
                closeAllDropdowns();
                saveAppState();
                extractRateFromActiveCache();
            });
            grid.appendChild(div);
            shown++;
        });
        if (!shown) {
            var empty = document.createElement('div');
            empty.className = 'option-empty';
            empty.textContent = '검색 결과가 없어요';
            grid.appendChild(empty);
        }
    }

    /** 기록에서 불러올 때: 통화 코드를 선택 상태로 맞춘다 */
    function setCurrencyByCode(code) {
        var info = CURRENCY_MAP[code];
        if (!info) return false;
        if (info.isMajor) {
            lastMainCurrency = code;
            selectedCurrencyCode = code;
            switchTab('MAIN');
        } else {
            lastSubCurrency = code;
            lastSubContinent = 'ALL';
            selectedContinentCode = 'ALL';
            selectedCurrencyCode = code;
            switchTab('SUB');
        }
        saveAppState();
        return true;
    }

    // ───────── 환율 표시 ─────────
    function getRateDisplayText() {
        var info = getInfo();
        if (!info || !isFinite(rawNumericRate)) return '';
        return rawNumericRate.toFixed(2) + '원 (' + info.rate_unit + info.code + ')';
    }

    function refreshRateInputState() {
        var parsed = C.parseManualRate(rateInput.value);
        var manual = C.isManualRateValue(parsed, rawNumericRate);
        rateInput.classList.toggle('is-manual', manual);
        rateReset.classList.toggle('show', manual);
        return { rate: manual ? parsed : rawNumericRate, manual: manual };
    }

    function updateVisualRateDisplay() {
        var info = getInfo();
        if (!info) return;
        var displayText = getRateDisplayText();
        ratePlaceholder.textContent = displayText;
        if (document.activeElement === rateInput) {
            if (rateInput.value === '') ratePlaceholder.classList.remove('hidden');
        } else {
            rateInput.value = displayText;
            ratePlaceholder.classList.add('hidden');
        }
        refreshRateInputState();
    }

    function extractRateFromActiveCache() {
        var info = getInfo();
        if (!info) return;
        var cached = cachedRates[info.code];
        var rate = C.resolveCurrencyRate(info, globalCachedUsdTt, currentVisaRatesMap, cached);
        if (!(rate > 0)) rate = (cached > 0) ? cached : ((info.default > 0) ? info.default : 1);
        rawNumericRate = rate;
        cachedRates[info.code] = rate;
        writeJson(RATE_CACHE_KEY, cachedRates);
        updateVisualRateDisplay();
        updateGuideTable();
        renderTrendList();
    }

    function setupRateInput() {
        var originalValue = '';

        rateInput.addEventListener('focus', function () {
            originalValue = this.value;
            ratePlaceholder.textContent = originalValue;
            ratePlaceholder.classList.remove('hidden');
            this.value = '';
            this.classList.add('editing');
            refreshRateInputState();
        });

        rateInput.addEventListener('blur', function () {
            ratePlaceholder.classList.add('hidden');
            this.classList.remove('editing');
            if (this.value.trim() === '') {
                this.value = originalValue || getRateDisplayText();
            } else {
                var parsed = C.parseManualRate(this.value);
                if (C.isManualRateValue(parsed, rawNumericRate)) this.value = String(parsed);
                else this.value = getRateDisplayText();
            }
            refreshRateInputState();
        });

        rateInput.addEventListener('input', function () {
            var clean = this.value.replace(/[^0-9.]/g, '');
            var firstDot = clean.indexOf('.');
            if (firstDot !== -1) clean = clean.slice(0, firstDot + 1) + clean.slice(firstDot + 1).replace(/\./g, '');
            if (clean !== this.value) this.value = clean;
            if (this.value.trim() !== '') ratePlaceholder.classList.add('hidden');
            else ratePlaceholder.classList.remove('hidden');
            refreshRateInputState();
        });

        rateInput.addEventListener('keydown', function (e) {
            if (e.key === 'Enter') { e.preventDefault(); this.blur(); }
        });

        rateReset.addEventListener('click', function (e) {
            e.stopPropagation();
            rateInput.blur();
            rateInput.value = getRateDisplayText();
            refreshRateInputState();
            showToast('자동 환율로 되돌렸어요');
        });
    }

    function setupAmountInput() {
        // v1.1.3: 입력하는 대로 청구예정 금액을 미리 보여 준다(계산 버튼/Enter를 누르면 기록에 남는다).
        var previewTimer = null;
        amountInput.addEventListener('input', function () {
            var clean = C.sanitizeAmountInput(this.value);
            if (clean !== this.value) this.value = clean;
            amountClear.classList.toggle('show', this.value.length > 0);
            if (previewTimer) { clearTimeout(previewTimer); previewTimer = null; }
            if (this.value.trim() === '') return;
            previewTimer = setTimeout(function () {
                previewTimer = null;
                previewBilling();
            }, 180);
        });
        amountInput.addEventListener('keydown', function (e) {
            if (e.key === 'Enter') { e.preventDefault(); calculateBilling(); this.blur(); }
        });
        amountClear.addEventListener('click', function (e) {
            e.stopPropagation();
            amountInput.value = '';
            amountClear.classList.remove('show');
            amountInput.focus();
        });
    }

    // ───────── 네트워크 ─────────
    function hasCordovaHttp() {
        return typeof cordova !== 'undefined' && cordova && cordova.plugin && cordova.plugin.http &&
            typeof cordova.plugin.http.sendRequest === 'function';
    }
    function canHttp() { return hasCordovaHttp() || typeof fetch === 'function'; }

    function httpGet(url, timeoutSec, headers, onOk, onErr) {
        if (hasCordovaHttp()) {
            try {
                cordova.plugin.http.sendRequest(url, { method: 'get', headers: headers || {}, timeout: timeoutSec }, onOk, onErr);
            } catch (e) { onErr(e); }
            return;
        }
        if (typeof fetch !== 'function') { onErr(new Error('HTTP 사용 불가')); return; }
        var settled = false;
        var timer = setTimeout(function () {
            if (!settled) { settled = true; onErr(new Error('timeout')); }
        }, Math.max(500, timeoutSec * 1000));
        try {
            fetch(url, { method: 'GET', cache: 'no-store' }).then(function (res) {
                return res.text().then(function (txt) { return { ok: res.ok, status: res.status, data: txt }; });
            }).then(function (r) {
                if (settled) return;
                settled = true;
                clearTimeout(timer);
                if (r.ok) onOk(r); else onErr(new Error('HTTP ' + r.status));
            }).catch(function (err) {
                if (settled) return;
                settled = true;
                clearTimeout(timer);
                onErr(err);
            });
        } catch (e) {
            if (!settled) { settled = true; clearTimeout(timer); onErr(e); }
        }
    }

    function setStatus(kind, text) {
        statusLbl.setAttribute('data-state', kind);
        statusDot.setAttribute('data-state', kind);
        statusLbl.textContent = text;
    }

    function setSyncBusy(busy) {
        isSyncing = busy;
        btnRefresh.classList.toggle('busy', busy);
    }

    function getParamDateStr(dateObj) {
        var utc = dateObj.getTime() + (dateObj.getTimezoneOffset() * 60 * 1000);
        var kstValue = new Date(utc + (9 * 60 * 60 * 1000));
        return kstValue.getFullYear() + '-' + pad2(kstValue.getMonth() + 1) + '-' + pad2(kstValue.getDate());
    }

    function getFormattedTheMoreTimeParam() {
        return getParamDateStr(new Date()) + 'T09';
    }

    function syncRateLoader() {
        if (isSyncing) return;
        setSyncBusy(true);
        setStatus('loading', '네이티브 엔진 가동...');

        function applyFinalRate(rate, statusText, timeText, stateKind, fromApi) {
            globalCachedUsdTt = rate;
            try { localStorage.setItem(LAST_RATE_KEY, String(globalCachedUsdTt)); } catch (e) {}
            setStatus(stateKind, statusText);
            timeLbl.textContent = timeText;
            lastSyncAt = Date.now();

            var todayYmd = getParamDateStr(new Date());
            var historyMap = readUsdHistory();
            historyMap[todayYmd] = rate;
            writeUsdHistory(historyMap);

            if (fromApi) syncHistoricalTrendList();
            extractRateFromActiveCache();
            setSyncBusy(false);
        }

        function runFinalStorageRecovery() {
            var saved = parseFloat(localStorage.getItem(LAST_RATE_KEY) || '1350.00');
            applyFinalRate(isFinite(saved) && saved > 500 ? saved : 1350.00, '통신 장애 내부저장소 값', '기준: 기기 내부 저장소', 'error', false);
        }

        function runOpenErEngine(formulaLabel, feeMultiplier) {
            httpGet(OPEN_ER_URL, 2.5, null, function (response) {
                try {
                    var data = JSON.parse(response.data);
                    var rawMidRate = parseFloat(data && data.rates ? data.rates.KRW : NaN);
                    if (!isNaN(rawMidRate) && rawMidRate > 0) {
                        var processedAppliedRate = rawMidRate * feeMultiplier;
                        if (data.rates) {
                            for (var cur in data.rates) {
                                var r = parseFloat(data.rates[cur]);
                                if (isFinite(r) && r > 0) currentVisaRatesMap[cur] = 1 / r;
                            }
                        }
                        applyFinalRate(processedAppliedRate, formulaLabel, '기준: 보정환율 연산', 'formula', false);
                    } else {
                        runFinalStorageRecovery();
                    }
                } catch (e) { runFinalStorageRecovery(); }
            }, function () { runFinalStorageRecovery(); });
        }

        if (!navigator.onLine || !canHttp()) {
            var savedLastRate = parseFloat(localStorage.getItem(LAST_RATE_KEY) || '1350.00');
            var fallbackRate = (isFinite(savedLastRate) && savedLastRate > 500 && savedLastRate < 2500) ? savedLastRate : 1350.00;
            applyFinalRate(fallbackRate, '오프라인 내부저장소 값', '기준: 최신 캐시 적용', 'offline', false);
            return;
        }

        var now = new Date();
        var day = now.getDay();
        var hour = now.getHours();
        var isWeekend = (day === 0 || day === 6);
        var isNight = (hour >= 0 && hour < 9);

        if (isWeekend) {
            runOpenErEngine('주말 계산식', 1.015);
        } else if (isNight) {
            runOpenErEngine('야간 계산식', 1.012);
        } else {
            var timeParam = getFormattedTheMoreTimeParam();
            httpGet(REALM_URL + '?date=' + timeParam, 3.0, TREND_API_HEADERS, function (response) {
                try {
                    var data = JSON.parse(response.data);
                    var parsedRate = parseFloat(data && data.sh ? data.sh.usdkrw_tt_rate : NaN);
                    if (!isNaN(parsedRate) && parsedRate > 500 && parsedRate < 2500) {
                        if (data.visa && Array.isArray(data.visa)) {
                            data.visa.forEach(function (item) {
                                if (item.currency && item.usdFxRate) {
                                    var v = parseFloat(item.usdFxRate);
                                    if (isFinite(v) && v > 0) currentVisaRatesMap[item.currency] = v;
                                }
                            });
                        }
                        applyFinalRate(parsedRate, '동기화 성공 (TheMore API)', '기준: ' + timeParam, 'ok', true);
                    } else {
                        runOpenErEngine('통신 장애 계산식', 1.0095);
                    }
                } catch (e) { runOpenErEngine('통신 장애 계산식', 1.0095); }
            }, function () { runOpenErEngine('통신 장애 계산식', 1.0095); });
        }
    }

    /** 최근 5영업일 USD 환율 이력을 채운다 (TheMore API 성공 시) */
    function syncHistoricalTrendList() {
        if (trendHistorySyncing) return;
        trendHistorySyncing = true;
        var historyMap = readUsdHistory();
        var todayYmd = getParamDateStr(new Date());

        function finish() {
            writeUsdHistory(historyMap);
            trendHistorySyncing = false;
            renderTrendList();
        }

        function fetchNext(cursor, pendingCount) {
            if (pendingCount >= 5) { finish(); return; }
            var day = cursor.getDay();
            if (day === 0 || day === 6) {
                var nextCursor = new Date(cursor.getTime());
                nextCursor.setDate(nextCursor.getDate() - 1);
                fetchNext(nextCursor, pendingCount);
                return;
            }
            var ymd = getParamDateStr(cursor);
            // v1.1.1: 오늘 환율은 applyFinalRate 가 이미 저장했으므로 다시 받지 않습니다.
            if (historyMap[ymd]) {
                var cachedCursor = new Date(cursor.getTime());
                cachedCursor.setDate(cachedCursor.getDate() - 1);
                fetchNext(cachedCursor, pendingCount + 1);
                return;
            }
            var timeParam = ymd + 'T09';
            httpGet(REALM_URL + '?date=' + timeParam, 2.5, TREND_API_HEADERS, function (response) {
                try {
                    var data = JSON.parse(response.data);
                    var parsedRate = parseFloat(data && data.sh ? data.sh.usdkrw_tt_rate : NaN);
                    if (!isNaN(parsedRate) && parsedRate > 500 && parsedRate < 2500) historyMap[ymd] = parsedRate;
                } catch (e) {}
                var next = new Date(cursor.getTime());
                next.setDate(next.getDate() - 1);
                fetchNext(next, pendingCount + 1);
            }, function () {
                var next = new Date(cursor.getTime());
                next.setDate(next.getDate() - 1);
                fetchNext(next, pendingCount + 1);
            });
        }
        fetchNext(new Date(), 0);
    }

    // ───────── 최근 추세 (패널) ─────────
    function setTrendPage(pageIdx, isUserSwipe) {
        trendActivePage = pageIdx === 1 ? 1 : 0;
        var info = getInfo();
        if (trendActivePage === 0) {
            trendTrack.style.transform = 'translateX(0%)';
            trendTitle.textContent = '최근 추세 (USD)';
            dot0.classList.add('active');
            dot1.classList.remove('active');
        } else {
            trendTrack.style.transform = 'translateX(-50%)';
            trendTitle.textContent = '최근 추세 (' + (info ? info.code : '외화') + ')';
            dot0.classList.remove('active');
            dot1.classList.add('active');
        }
        if (isUserSwipe && navigator && navigator.vibrate) navigator.vibrate(12);
    }

    function appendTrendRow(container, dateString, rateText, estimated) {
        var row = document.createElement('div');
        row.className = 'trend-row' + (estimated ? ' est' : '');
        var d = document.createElement('span');
        d.className = 'trend-date';
        d.textContent = dateString;
        var r = document.createElement('span');
        r.className = 'trend-rate';
        r.textContent = rateText;
        row.appendChild(d);
        row.appendChild(r);
        container.appendChild(row);
    }

    function renderTrendList() {
        if (!trendSlideUsd || !trendSlideSel) return;
        trendSlideUsd.innerHTML = '';
        trendSlideSel.innerHTML = '';
        var info = getInfo();
        if (!info) return;

        var dateCursor = new Date();
        var addedCount = 0;
        var historyMap = readUsdHistory();

        while (addedCount < 5) {
            var day = dateCursor.getDay();
            if (day !== 0 && day !== 6) {
                var ymd = getParamDateStr(dateCursor);
                var dateString = pad2(dateCursor.getMonth() + 1) + '/' + pad2(dateCursor.getDate());
                var usdRate = parseFloat(historyMap[ymd]);
                var estimated = false;
                if (!(usdRate > 0)) {
                    estimated = true;
                    usdRate = (addedCount === 0) ? globalCachedUsdTt : (globalCachedUsdTt - (addedCount * 1.5));
                }

                appendTrendRow(trendSlideUsd, dateString, usdRate.toFixed(1) + '원', estimated);

                var selRate = 0;
                if (info.code === 'USD') {
                    selRate = usdRate;
                } else if (currentVisaRatesMap && currentVisaRatesMap[info.code]) {
                    selRate = currentVisaRatesMap[info.code] * usdRate * info.rate_unit;
                } else if (info.default) {
                    selRate = info.default * (usdRate / 1350.00);
                } else {
                    selRate = rawNumericRate;
                }
                appendTrendRow(trendSlideSel, dateString, selRate.toFixed(1) + '원', estimated);
                addedCount++;
            }
            dateCursor.setDate(dateCursor.getDate() - 1);
        }
        setTrendPage(trendActivePage);
    }

    // ───────── 최적 결제선 (패널 + 팝업) ─────────
    function fillAmount(value) {
        if (!(value > 0)) return;
        var info = getInfo();
        amountInput.value = C.sanitizeAmountInput(String(value));
        amountClear.classList.add('show');
        previewBilling();   // v1.1.3: 채운 금액의 청구예정 금액을 바로 보여 준다
        showToast(C.formatForeignAmount(value, info) + (info ? info.symbol : '') + ' 금액을 채웠어요 · 계산을 누르면 기록에 남아요');
    }

    function updateGuideTable() {
        if (!rawNumericRate || isNaN(rawNumericRate) || rawNumericRate <= 0) return;
        var info = getInfo();
        if (!info) return;
        guideGrid.innerHTML = '';
        C.MAIN_GUIDE_TARGETS.forEach(function (tgt) {
            var adjustedVal = C.getAdjustedForeignForTarget(tgt, info, globalCachedUsdTt, rawNumericRate);
            if (!(adjustedVal > 0)) return;
            var btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'guide-item';
            btn.innerHTML = '<span class="target">' + C.formatKrw(tgt) + '원</span>' +
                '<span class="arrow">➔</span>' +
                '<span class="foreign">' + C.formatForeignAmount(adjustedVal, info) + info.symbol + '</span>';
            btn.addEventListener('click', function (e) {
                e.stopPropagation();
                fillAmount(adjustedVal);
            });
            guideGrid.appendChild(btn);
        });
    }

    function renderGuidePopupList() {
        var info = getInfo();
        if (!info) return;
        popGuideList.innerHTML = '';
        C.POPUP_GUIDE_TARGETS.forEach(function (tgt) {
            var adjustedVal = C.getAdjustedForeignForTarget(tgt, info, globalCachedUsdTt, rawNumericRate);
            if (!(adjustedVal > 0)) return;
            var btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'pop-guide-item';
            btn.innerHTML = '<span class="target">' + C.formatKrw(tgt) + '원</span>' +
                '<span class="arrow">➔</span>' +
                '<span class="foreign">' + C.formatForeignAmount(adjustedVal, info) + info.symbol + '</span>';
            btn.addEventListener('click', function () {
                fillAmount(adjustedVal);
                closeGuidePopup();
            });
            popGuideList.appendChild(btn);
        });
    }

    function updateCustomTargetResult() {
        var info = getInfo();
        if (!info) return;
        var text = customTargetInput.value.replace(/,/g, '').trim();
        if (!text) {
            customTargetResult.innerHTML = '<span style="color:var(--muted)">금액을 입력하세요</span>';
            return;
        }
        var target = C.clampCustomTarget(text);
        if (isNaN(target)) {
            customTargetResult.innerHTML = '<span style="color:var(--muted)">100 ~ 9,999,999원</span>';
            return;
        }
        var v = C.getAdjustedForeignForTarget(target, info, globalCachedUsdTt, rawNumericRate);
        if (!(v > 0)) { customTargetResult.textContent = '계산할 수 없어요'; return; }
        var total = C.runExactThreeStepFormula(v, info, globalCachedUsdTt, rawNumericRate);
        customTargetResult.innerHTML = C.formatForeignAmount(v, info) + info.symbol +
            '<small>청구 ' + C.formatKrw(total) + '원</small>';
    }

    function openGuidePopup() {
        if (!rawNumericRate || isNaN(rawNumericRate) || rawNumericRate <= 0) return;
        var info = getInfo();
        if (!info) return;
        closeAllDropdowns();
        popGuideTitle.textContent = info.name + ' (' + info.code + ') 최적 결제선';
        renderGuidePopupList();
        customTargetInput.value = '';
        updateCustomTargetResult();
        guideModal.classList.add('open');
    }

    function closeGuidePopup() { guideModal.classList.remove('open'); }

    // ───────── 계산 ─────────
    function renderResult(b, info, currentRate, isManualRate, amount, isPreview) {
        finalRes.innerHTML = C.formatKrw(b.total) + '<span class="won">원</span>';
        resultBadge.textContent = (isManualRate ? '✏️ 수동 환율' : '실시간 환율') + (isPreview ? ' · 미리보기' : '');
        resultBadge.className = 'result-badge ' + (isManualRate ? 'manual' : 'live') + (isPreview ? ' preview' : '');

        if (isManualRate) {
            rateInfoLine.innerHTML = '<span class="manual-badge">✏️ 수동환율</span><span class="sep">|</span>' +
                '<span class="manual-rate">' + currentRate.toFixed(2) + '원</span><span class="sep">/</span>' +
                '<span>' + info.rate_unit + info.code + '</span>' +
                '<span class="real-rate">(실제 ' + rawNumericRate.toFixed(2) + '원)</span>';
        } else {
            rateInfoLine.innerHTML = '<span class="live-tag">✅ 실시간 환율</span><span class="sep">|</span>' +
                '<span class="live-rate">' + currentRate.toFixed(2) + '원</span><span class="sep">/</span>' +
                '<span>' + info.rate_unit + info.code + '</span>';
        }

        var parts = [];
        if (info.code !== 'USD') parts.push('환산 ' + b.usdAmount.toFixed(2) + ' USD');
        parts.push('브랜드 적용 ' + b.brandAppliedUsd.toFixed(2) + ' USD');
        parts.push('전표 ' + C.formatKrw(b.krwAmount) + '원');
        parts.push('수수료 ' + C.formatKrw(b.shinhanFee) + '원');
        breakdownLine.textContent = parts.join(' → ');

        lastResult = { total: b.total, info: info, amount: amount };
        resultCard.setAttribute('aria-label', '청구예정 ' + C.formatKrw(b.total) + '원, 누르면 복사');
        resultCard.classList.remove('pop');
        void resultCard.offsetWidth;
        resultCard.classList.add('pop');
    }

    function pushHistory(amount, info, b, currentRate, isManualRate) {
        var now = new Date();
        var timeStr = pad2(now.getMonth() + 1) + '/' + pad2(now.getDate()) + ' ' + pad2(now.getHours()) + ':' + pad2(now.getMinutes());
        historyLog.unshift({
            time: timeStr,
            inputAmt: C.formatForeignAmount(amount, info),
            amountValue: amount,
            code: info.code,
            sym: info.symbol,
            finalKrw: C.formatKrw(b.total),
            isManual: isManualRate,
            manualRate: isManualRate ? currentRate : null,
            rate: currentRate,
            ts: now.getTime()
        });
        if (historyLog.length > 30) historyLog.length = 30;
        saveAppState();
        renderHistory();
    }

    function calculateBilling() {
        var amount = C.parseAmount(amountInput.value);
        if (!(amount > 0)) {
            var empty = amountInput.value.trim() === '';
            showToast(empty ? '결제할 외화 금액을 입력해 주세요' : '사용 금액을 정확히 입력해 주세요');
            amountInput.focus();
            return;
        }
        var info = getInfo();
        if (!info) { showToast('통화 정보를 불러올 수 없어요'); return; }

        var rateState = refreshRateInputState();
        var currentRate = rateState.rate;
        var isManualRate = rateState.manual;

        if (!isFinite(currentRate) || currentRate <= 0) { showToast('환율이 없어요. 갱신을 눌러 주세요'); return; }
        if (!isFinite(globalCachedUsdTt) || globalCachedUsdTt <= 0) { showToast('기준 환율이 없어요. 갱신을 눌러 주세요'); return; }

        // USD는 수동 환율을 입력하면 그 환율로 원화 청구액을 계산한다 (기타 통화는 달러 환산에만 수동 환율 사용)
        var usdTtForCalc = (isManualRate && info.code === 'USD') ? currentRate : globalCachedUsdTt;
        var b = C.computeBilling(amount, info, currentRate, usdTtForCalc);
        renderResult(b, info, currentRate, isManualRate, amount, false);
        pushHistory(amount, info, b, currentRate, isManualRate);

        amountInput.value = '';
        amountClear.classList.remove('show');
    }

    /** v1.1.3: 금액을 입력하는 도중 결과를 미리 보여 준다. 기록 저장·입력칸 비우기는 하지 않는다. */
    function previewBilling() {
        var amount = C.parseAmount(amountInput.value);
        if (!(amount > 0)) return;
        var info = getInfo();
        if (!info) return;
        var rateState = refreshRateInputState();
        var currentRate = rateState.rate;
        var isManualRate = rateState.manual;
        if (!isFinite(currentRate) || currentRate <= 0) return;
        if (!isFinite(globalCachedUsdTt) || globalCachedUsdTt <= 0) return;
        var usdTtForCalc = (isManualRate && info.code === 'USD') ? currentRate : globalCachedUsdTt;
        var b = C.computeBilling(amount, info, currentRate, usdTtForCalc);
        renderResult(b, info, currentRate, isManualRate, amount, true);
    }

    // ───────── 최근 이용 기록 ─────────
    function renderHistory() {
        historyCount.textContent = String(historyLog.length);
        btnClearHistory.disabled = historyLog.length === 0;
        // v1.1.4: 이번 달·오늘 사용 합계 요약 (기록이 없으면 빈 문자열 → CSS :empty 로 숨김)
        if (historySummary) historySummary.textContent = C.formatHistorySummary(historyLog, Date.now());
        historyBox.innerHTML = '';

        if (!historyLog.length) {
            historyBox.classList.remove('has-data');
            var empty = document.createElement('div');
            empty.className = 'log-empty';
            empty.innerHTML = '<span>아직 계산 기록이 없어요</span><span class="log-empty-sub">금액을 계산하면 여기에 남아요</span>';
            historyBox.appendChild(empty);
            return;
        }
        historyBox.classList.add('has-data');

        historyLog.forEach(function (item) {
            if (typeof item === 'string') {
                var legacyRow = document.createElement('div');
                legacyRow.className = 'hist-item legacy';
                legacyRow.textContent = item;
                historyBox.appendChild(legacyRow);
                return;
            }
            var row = document.createElement('button');
            row.type = 'button';
            row.className = 'hist-item';

            var left = document.createElement('span');
            left.className = 'hist-left';
            var amt = document.createElement('span');
            amt.className = 'hist-amt';
            amt.textContent = (item.inputAmt || '') + (item.sym || '');
            if (item.code) {
                var codeTag = document.createElement('small');
                codeTag.textContent = item.code;
                amt.appendChild(codeTag);
            }
            var meta = document.createElement('span');
            meta.className = 'hist-meta';
            meta.textContent = item.time || '';
            if (item.isManual && item.manualRate) {
                var tag = document.createElement('span');
                tag.className = 'manual-tag';
                tag.textContent = ' · ✏️ ' + Number(item.manualRate).toFixed(2) + '원';
                meta.appendChild(tag);
            }
            left.appendChild(amt);
            left.appendChild(meta);

            var right = document.createElement('span');
            right.className = 'hist-right';
            right.textContent = (item.finalKrw || '-') + '원';

            row.appendChild(left);
            row.appendChild(right);
            row.addEventListener('click', function () { restoreHistoryItem(item); });

            // v1.1.1: 기록 한 건만 지울 수 있는 작은 ✕ 버튼 (전체 삭제만 있던 불편 해소)
            var wrap = document.createElement('div');
            wrap.className = 'hist-row';
            wrap.appendChild(row);
            var del = document.createElement('button');
            del.type = 'button';
            del.className = 'hist-del';
            del.setAttribute('aria-label', '이 기록 삭제');
            del.textContent = '✕';
            del.addEventListener('click', function (e) {
                if (e && e.stopPropagation) e.stopPropagation();
                deleteHistoryItem(item);
            });
            wrap.appendChild(del);
            historyBox.appendChild(wrap);
        });
    }

    /** v1.1.1: 기록 한 건만 삭제하고, 토스트의 '되돌리기'로 그 자리에 복원합니다. */
    function deleteHistoryItem(item) {
        var idx = historyLog.indexOf(item);
        if (idx < 0) { showToast('삭제할 기록을 찾지 못했어요'); return; }
        var removed = historyLog.splice(idx, 1)[0];
        saveAppState();
        renderHistory();
        showToast('기록 1개를 지웠어요', {
            actionLabel: '되돌리기',
            duration: 6000,
            action: function () {
                historyLog.splice(Math.min(idx, historyLog.length), 0, removed);
                saveAppState();
                renderHistory();
                showToast('기록을 되돌렸어요');
            }
        });
    }

    function restoreHistoryItem(item) {
        var info = item.code && CURRENCY_MAP[item.code] ? CURRENCY_MAP[item.code] : null;
        if (info) setCurrencyByCode(item.code);
        var val = (typeof item.amountValue === 'number' && item.amountValue > 0)
            ? item.amountValue
            : C.parseDisplayedForeign(item.inputAmt);
        if (isFinite(val) && val > 0) {
            amountInput.value = C.sanitizeAmountInput(String(val));
            amountClear.classList.add('show');
            // v1.1.2: 수동 환율로 계산한 기록은 그 환율까지 되살려, 계산을 누르면 기록과 같은 금액이 나온다.
            var restoredManual = false;
            var manualVal = Number(item.manualRate);
            if (item.isManual && isFinite(manualVal) && manualVal > 0) {
                rateInput.value = manualVal.toFixed(2);
                refreshRateInputState();
                restoredManual = true;
            }
            showToast((info ? info.name + ' ' : '') + (restoredManual ? '금액과 수동 환율을 불러왔어요' : '금액을 불러왔어요'));
        } else {
            showToast('금액을 불러올 수 없어요');
        }
    }

    function clearHistory() {
        if (!historyLog.length) { showToast('삭제할 기록이 없어요'); return; }
        lastClearedHistory = historyLog.slice();
        historyLog = [];
        saveAppState();
        renderHistory();
        showToast('기록을 모두 지웠어요', {
            actionLabel: '되돌리기',
            duration: 6000,
            action: function () {
                if (!lastClearedHistory) return;
                historyLog = lastClearedHistory;
                lastClearedHistory = null;
                saveAppState();
                renderHistory();
                showToast('기록을 되돌렸어요');
            }
        });
    }

    // ───────── 30일 추세 팝업 ─────────
    function renderChartWithPoints(points, isUsdMode, todayNote) {
        globalRenderedPoints = points;

        var maxObj = points[0], minObj = points[0];
        points.forEach(function (p) {
            if (p.rate > maxObj.rate) maxObj = p;
            if (p.rate < minObj.rate) minObj = p;
        });

        var activeTodayRate = isUsdMode ? globalCachedUsdTt : rawNumericRate;
        var stats = C.computeTrendStats(points);

        popMaxRate.textContent = '▲ ' + maxObj.rate.toFixed(2) + '원';
        popMaxDate.textContent = '(' + maxObj.dateStr + ' 최고)';
        popMinRate.textContent = '▼ ' + minObj.rate.toFixed(2) + '원';
        popMinDate.textContent = '(' + minObj.dateStr + ' 최저)';
        popTodayRate.textContent = activeTodayRate.toFixed(2) + ' 원';

        var now = new Date();
        popTodayDate.textContent = todayNote || ('실시간 동기화 완료\n(' + pad2(now.getMonth() + 1) + '/' + pad2(now.getDate()) + ' 기준)');

        if (stats) {
            popAvgRate.textContent = stats.avg.toFixed(2) + '원';
            popAvgDate.textContent = stats.count + '일 평균';
            var diff = stats.diffFromAvg;
            var sign = diff > 0 ? '+' : (diff < 0 ? '-' : '');
            popVsAvg.textContent = sign + Math.abs(diff).toFixed(2) + '원';
            popVsCard.classList.toggle('up', diff > 0.005);
            popVsCard.classList.toggle('down', diff < -0.005);
            popVsDate.textContent = Math.abs(diff) < 0.005 ? '평균과 같음' : (diff > 0 ? '평균보다 높음(비쌈)' : '평균보다 낮음(유리)');
        }

        var svgW = 360, svgH = 140;
        var paddingLeft = 16, paddingRight = 16, paddingTop = 22, paddingBottom = 20;
        var chartW = svgW - paddingLeft - paddingRight;
        var chartH = svgH - paddingTop - paddingBottom;

        var rMax = maxObj.rate, rMin = minObj.rate;
        if (rMax === rMin) { rMax += 4; rMin -= 4; }
        var spread = rMax - rMin;
        rMax += spread * 0.08;
        rMin -= spread * 0.08;

        var pathCoords = [];
        points.forEach(function (p, idx) {
            var x = paddingLeft + (idx * (chartW / 29));
            var y = paddingTop + (chartH - ((p.rate - rMin) / (rMax - rMin)) * chartH);
            pathCoords.push({ x: x, y: y, dateStr: p.dateStr, rate: p.rate });
        });

        var dPath = 'M ' + pathCoords[0].x + ' ' + pathCoords[0].y;
        for (var i = 0; i < pathCoords.length - 1; i++) {
            var p0 = pathCoords[i];
            var p1 = pathCoords[i + 1];
            var cpX1 = p0.x + (chartW / 29) * 0.4;
            var cpY1 = p0.y;
            var cpX2 = p1.x - (chartW / 29) * 0.4;
            var cpY2 = p1.y;
            dPath += ' C ' + cpX1 + ' ' + cpY1 + ', ' + cpX2 + ' ' + cpY2 + ', ' + p1.x + ' ' + p1.y;
        }

        var areaPath = dPath + ' L ' + pathCoords[pathCoords.length - 1].x + ' ' + (svgH - paddingBottom) +
            ' L ' + pathCoords[0].x + ' ' + (svgH - paddingBottom) + ' Z';

        var chartStrokeColor = isUsdMode ? 'var(--green)' : 'var(--pink)';
        var areaStopColor = isUsdMode ? '#10b981' : '#f472b6';
        var glowFilterColor = isUsdMode ? 'rgba(16,185,129,0.4)' : 'rgba(244,114,182,0.4)';

        var markersHtml = '';
        var textLabelsHtml = '';

        // 가장자리 지점의 라벨이 차트 밖으로 잘리지 않도록 가운데 정렬 보정
        function labelShiftX(x) {
            var left = x - 30, right = x + 30;
            if (left < 2) return 2 - left;
            if (right > svgW - 2) return (svgW - 2) - right;
            return 0;
        }

        pathCoords.forEach(function (pt, idx) {
            var isMax = (points[idx].rate === maxObj.rate && points[idx].dateStr === maxObj.dateStr);
            var isMin = (points[idx].rate === minObj.rate && points[idx].dateStr === minObj.dateStr);
            var isToday = (idx === 29);

            if (isMax) {
                markersHtml += '<circle cx="' + pt.x + '" cy="' + pt.y + '" r="4.5" fill="var(--red)" stroke="#ffffff" stroke-width="1.5"/>';
                textLabelsHtml += '<g transform="translate(' + (pt.x + labelShiftX(pt.x)) + ', ' + (pt.y - 8) + ')">' +
                    '<rect x="-30" y="-13" width="60" height="13" rx="4" fill="var(--red)" opacity="0.95"/>' +
                    '<text x="0" y="-4" fill="#ffffff" font-size="8.5" font-weight="900" text-anchor="middle">▲최고 ' + pt.rate.toFixed(1) + '</text></g>';
            }
            if (isMin) {
                markersHtml += '<circle cx="' + pt.x + '" cy="' + pt.y + '" r="4.5" fill="var(--sky)" stroke="#ffffff" stroke-width="1.5"/>';
                textLabelsHtml += '<g transform="translate(' + (pt.x + labelShiftX(pt.x)) + ', ' + (pt.y + 14) + ')">' +
                    '<rect x="-30" y="-11" width="60" height="13" rx="4" fill="var(--sky)" opacity="0.95"/>' +
                    '<text x="0" y="-2" fill="#000000" font-size="8.5" font-weight="900" text-anchor="middle">▼최저 ' + pt.rate.toFixed(1) + '</text></g>';
            }
            if (isToday) {
                markersHtml += '<circle cx="' + pt.x + '" cy="' + pt.y + '" r="8" fill="' + chartStrokeColor + '" opacity="0.35">' +
                    '<animate attributeName="r" values="4;10;4" dur="2.2s" repeatCount="indefinite"/>' +
                    '<animate attributeName="opacity" values="0.6;0;0.6" dur="2.2s" repeatCount="indefinite"/></circle>' +
                    '<circle cx="' + pt.x + '" cy="' + pt.y + '" r="4.5" fill="' + chartStrokeColor + '" stroke="#ffffff" stroke-width="2"/>';
            }
        });

        popChartBox.innerHTML =
            '<div class="chart-drag-tooltip" id="chart_drag_tooltip"></div>' +
            '<div class="chart-interactive-overlay" id="chart_touch_surface"></div>' +
            '<svg viewBox="0 0 ' + svgW + ' ' + svgH + '" style="width:100%; height:100%; overflow:visible;">' +
                '<defs><linearGradient id="chartGradientArea" x1="0" y1="0" x2="0" y2="1">' +
                    '<stop offset="0%" stop-color="' + areaStopColor + '" stop-opacity="0.32"/>' +
                    '<stop offset="100%" stop-color="' + areaStopColor + '" stop-opacity="0.0"/>' +
                '</linearGradient></defs>' +
                '<line x1="' + paddingLeft + '" y1="' + paddingTop + '" x2="' + (svgW - paddingRight) + '" y2="' + paddingTop + '" stroke="var(--chart-grid)" stroke-dasharray="2,2"/>' +
                '<line x1="' + paddingLeft + '" y1="' + (paddingTop + chartH / 2) + '" x2="' + (svgW - paddingRight) + '" y2="' + (paddingTop + chartH / 2) + '" stroke="var(--chart-grid)" stroke-dasharray="2,2"/>' +
                '<line x1="' + paddingLeft + '" y1="' + (svgH - paddingBottom) + '" x2="' + (svgW - paddingRight) + '" y2="' + (svgH - paddingBottom) + '" stroke="var(--chart-axis)"/>' +
                '<path d="' + areaPath + '" fill="url(#chartGradientArea)"/>' +
                '<path d="' + dPath + '" fill="none" stroke="' + chartStrokeColor + '" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="filter: drop-shadow(0px 3px 6px ' + glowFilterColor + ');"/>' +
                '<line id="drag_indicator_line" x1="0" y1="' + paddingTop + '" x2="0" y2="' + (svgH - paddingBottom) + '" stroke="#ffffff" stroke-width="1.2" stroke-dasharray="3,3" style="display:none;"/>' +
                '<circle id="drag_indicator_dot" cx="0" cy="0" r="5" fill="#ffffff" stroke="' + chartStrokeColor + '" stroke-width="2" style="display:none;"/>' +
                '<text x="' + paddingLeft + '" y="' + (svgH - 4) + '" fill="var(--muted)" font-size="9" font-weight="bold">' + points[0].dateStr + '</text>' +
                '<text x="' + (svgW - paddingRight) + '" y="' + (svgH - 4) + '" fill="var(--muted)" font-size="9" font-weight="bold" text-anchor="end">오늘(' + points[29].dateStr + ')</text>' +
                markersHtml + textLabelsHtml +
            '</svg>';

        initChartDragInteractions(pathCoords, paddingLeft, chartW);
    }

    function initChartDragInteractions(coords, padLeft, cWidth) {
        var surface = $('chart_touch_surface');
        var tooltip = $('chart_drag_tooltip');
        var indicatorLine = $('drag_indicator_line');
        var indicatorDot = $('drag_indicator_dot');
        if (!surface) return;

        var lastSelectedIndex = -1;
        function handlePointerTrack(clientX) {
            var rect = surface.getBoundingClientRect();
            var touchX = clientX - rect.left;
            var pct = (touchX - (padLeft * (rect.width / 360))) / (cWidth * (rect.width / 360));
            var idx = Math.round(pct * 29);
            if (idx < 0) idx = 0;
            if (idx > 29) idx = 29;

            var targetPt = coords[idx];
            if (idx !== lastSelectedIndex) {
                lastSelectedIndex = idx;
                if (navigator.vibrate) navigator.vibrate(10);

                indicatorLine.setAttribute('x1', targetPt.x);
                indicatorLine.setAttribute('x2', targetPt.x);
                indicatorLine.style.display = 'block';

                indicatorDot.setAttribute('cx', targetPt.x);
                indicatorDot.setAttribute('cy', targetPt.y);
                indicatorDot.style.display = 'block';

                tooltip.style.display = 'block';
                tooltip.style.left = ((targetPt.x / 360) * 100) + '%';
                tooltip.innerText = targetPt.dateStr + ' ➔ ' + targetPt.rate.toFixed(2) + '원';
            }
        }

        surface.addEventListener('touchstart', function (e) { handlePointerTrack(e.touches[0].clientX); }, { passive: true });
        surface.addEventListener('touchmove', function (e) { handlePointerTrack(e.touches[0].clientX); }, { passive: true });
        surface.addEventListener('mousemove', function (e) { handlePointerTrack(e.clientX); });

        function clearTrackingEffects() {
            lastSelectedIndex = -1;
            if (indicatorLine) indicatorLine.style.display = 'none';
            if (indicatorDot) indicatorDot.style.display = 'none';
            if (tooltip) tooltip.style.display = 'none';
        }
        surface.addEventListener('touchend', clearTrackingEffects);
        surface.addEventListener('touchcancel', clearTrackingEffects);
        surface.addEventListener('mouseleave', clearTrackingEffects);
    }

    function openTrendPopup() {
        closeAllDropdowns();
        trendModal.classList.add('open');
        setTimeout(function () { trendModal.classList.add('active-sheet'); }, 15);

        var info = getInfo();
        if (!info) return;

        var isUsdMode = (trendActivePage === 0 || info.code === 'USD');
        if (isUsdMode) {
            popTrendTitle.textContent = '공개 환율 사이트 정보 (USD 기준 30일)';
            popSummaryLabel.textContent = '오늘 달러 정산 환율 (Today USD)';
        } else {
            popTrendTitle.textContent = '공개 환율 사이트 정보 (' + info.name + ' ' + info.code + ' 기준 30일)';
            popSummaryLabel.textContent = '오늘 ' + info.code + ' 교차 정산 환율';
        }

        var today = new Date();
        var endDate = getParamDateStr(today);
        var thirtyDaysAgo = new Date();
        thirtyDaysAgo.setDate(today.getDate() - 30);
        var startDate = getParamDateStr(thirtyDaysAgo);

        var symbolsParam = isUsdMode ? 'KRW' : 'KRW,' + info.code;
        var url = FRANKFURTER_BASE + startDate + '..' + endDate + '?base=USD&symbols=' + symbolsParam + '&_t=' + Date.now();

        // v1.1.2: 공개 환율 API를 못 쓰는 상황(오프라인·장애)에서는 임의의 값을 지어내지 않고,
        // 기기에 실제로 저장된 USD 환율 이력으로 차트를 만들고 그 출처를 화면에 밝힌다.
        function runFallbackChart() {
            var activeTodayRate = isUsdMode ? globalCachedUsdTt : rawNumericRate;
            var historyMap = readUsdHistory();
            var ymds = [], dateStrs = [];
            for (var i = 29; i >= 0; i--) {
                var d = new Date(today.getTime());
                d.setDate(today.getDate() - i);
                ymds.push(getParamDateStr(d));
                dateStrs.push(pad2(d.getMonth() + 1) + '/' + pad2(d.getDate()));
            }
            var scale = isUsdMode ? 1 : (rawNumericRate / globalCachedUsdTt);
            var built = C.buildStoredTrendPoints(historyMap, ymds, dateStrs, scale);
            if (!built) {
                renderTrendUnavailable(activeTodayRate, isUsdMode, info);
                return;
            }
            built.points[29].rate = activeTodayRate;
            if (isUsdMode) popTrendTitle.textContent = '기기에 저장된 환율 이력 (USD 기준 30일)';
            else popTrendTitle.textContent = '기기에 저장된 환율 이력 (' + info.name + ' ' + info.code + ' 기준 30일)';
            renderChartWithPoints(built.points, isUsdMode,
                '저장된 이력 ' + built.realCount + '일 기준\n(' + pad2(today.getMonth() + 1) + '/' + pad2(today.getDate()) + ' 날짜)');
        }

        function processFrankfurterData(data) {
            if (!data || !data.rates) { runFallbackChart(); return; }

            var points = [];
            var lastKnownUsdRate = globalCachedUsdTt / 1.0095;
            var lastKnownCrossRate = isUsdMode ? 1 : (rawNumericRate / globalCachedUsdTt / info.rate_unit);

            for (var i = 29; i >= 0; i--) {
                var d = new Date(today.getTime());
                d.setDate(today.getDate() - i);
                var ymd = getParamDateStr(d);
                var dateStr = pad2(d.getMonth() + 1) + '/' + pad2(d.getDate());

                var usdRateVal = lastKnownUsdRate;
                var crossRateVal = lastKnownCrossRate;

                if (data.rates[ymd]) {
                    if (data.rates[ymd].KRW) {
                        usdRateVal = data.rates[ymd].KRW;
                        lastKnownUsdRate = usdRateVal;
                    }
                    if (!isUsdMode && data.rates[ymd][info.code]) {
                        crossRateVal = 1 / data.rates[ymd][info.code];
                        lastKnownCrossRate = crossRateVal;
                    }
                } else {
                    var found = false;
                    for (var offset = 1; offset <= 5; offset++) {
                        var checkD = new Date(d.getTime());
                        checkD.setDate(checkD.getDate() - offset);
                        var checkYmd = getParamDateStr(checkD);
                        if (data.rates[checkYmd]) {
                            if (data.rates[checkYmd].KRW) usdRateVal = data.rates[checkYmd].KRW;
                            if (!isUsdMode && data.rates[checkYmd][info.code]) crossRateVal = 1 / data.rates[checkYmd][info.code];
                            found = true;
                            break;
                        }
                    }
                    if (!found) {
                        var historyMap = readUsdHistory();
                        if (historyMap[ymd]) usdRateVal = historyMap[ymd] / 1.0095;
                    }
                }

                var finalCalculatedRate;
                if (isUsdMode) finalCalculatedRate = usdRateVal * 1.0095;
                else finalCalculatedRate = (usdRateVal * 1.0095) * crossRateVal * info.rate_unit;

                points.push({ dateStr: dateStr, rate: finalCalculatedRate });
            }
            points[29].rate = isUsdMode ? globalCachedUsdTt : rawNumericRate;
            renderChartWithPoints(points, isUsdMode);
        }

        if (hasCordovaHttp()) {
            cordova.plugin.http.sendRequest(url, { method: 'get', timeout: 4.0 }, function (response) {
                try { processFrankfurterData(JSON.parse(response.data)); } catch (e) { runFallbackChart(); }
            }, function () { runFallbackChart(); });
        } else if (typeof fetch === 'function') {
            httpGet(url, 4.0, null, function (response) {
                try { processFrankfurterData(JSON.parse(response.data)); } catch (e) { runFallbackChart(); }
            }, function () { runFallbackChart(); });
        } else {
            runFallbackChart();
        }
    }

    /** 공개 API도, 저장된 이력도 없을 때 차트 영역에 보여 주는 안내 (가짜 데이터를 그리지 않는다) */
    function renderTrendUnavailable(activeTodayRate, isUsdMode, info) {
        globalRenderedPoints = [];
        popTrendTitle.textContent = '30일 추세를 불러오지 못했어요';
        popSummaryLabel.textContent = isUsdMode ? '오늘 달러 정산 환율 (Today USD)' : '오늘 ' + info.code + ' 교차 정산 환율';
        popTodayRate.textContent = (isFinite(activeTodayRate) ? activeTodayRate.toFixed(2) : '-') + ' 원';
        var now = new Date();
        popTodayDate.textContent = '저장된 이력 없음\n(' + pad2(now.getMonth() + 1) + '/' + pad2(now.getDate()) + ' 날짜)';
        popMaxRate.textContent = '-';
        popMaxDate.textContent = '-';
        popMinRate.textContent = '-';
        popMinDate.textContent = '-';
        popAvgRate.textContent = '-';
        popAvgDate.textContent = '-';
        popVsAvg.textContent = '-';
        popVsDate.textContent = '불러오지 못했어요';
        popVsCard.classList.remove('up', 'down');
        popChartBox.innerHTML = '<div class="chart-empty"><span>지금은 30일 추세를 불러올 수 없어요</span>' +
            '<small>인터넷에 연결되면 다시 확인할 수 있어요</small></div>';
    }

    function closeTrendPopup() {
        trendModal.classList.remove('active-sheet');
        setTimeout(function () { trendModal.classList.remove('open'); }, 300);
    }

    // ───────── 추세 패널 터치(스와이프 · 탭) ─────────
    function initTrendTouchEvents() {
        if (!trendArea) return;
        var touchStartX = 0, touchStartY = 0, touchMoved = false, lastTouchAt = 0;
        trendArea.addEventListener('touchstart', function (e) {
            touchStartX = e.touches[0].clientX;
            touchStartY = e.touches[0].clientY;
            touchMoved = false;
        }, { passive: true });
        trendArea.addEventListener('touchmove', function (e) {
            var diffX = Math.abs(e.touches[0].clientX - touchStartX);
            var diffY = Math.abs(e.touches[0].clientY - touchStartY);
            if (diffX > 10 || diffY > 10) touchMoved = true;
        }, { passive: true });
        trendArea.addEventListener('touchend', function (e) {
            lastTouchAt = Date.now();
            var diffX = e.changedTouches[0].clientX - touchStartX;
            var diffY = e.changedTouches[0].clientY - touchStartY;
            if (Math.abs(diffX) > 35 && Math.abs(diffX) > Math.abs(diffY)) {
                if (diffX < 0) setTrendPage(1, true); else setTrendPage(0, true);
                e.preventDefault();
            } else if (!touchMoved && e.target.tagName !== 'BUTTON') {
                openTrendPopup();
                e.preventDefault();
            }
        }, { passive: false });
        // PC/데스크톱에서도 열 수 있게 (터치 직후 따라오는 클릭은 무시)
        trendArea.addEventListener('click', function (e) {
            if (Date.now() - lastTouchAt < 600) return;
            if (e.target && e.target.tagName === 'BUTTON') return;
            openTrendPopup();
        });
        dot0.addEventListener('click', function (e) { e.stopPropagation(); setTrendPage(0, true); });
        dot1.addEventListener('click', function (e) { e.stopPropagation(); setTrendPage(1, true); });
    }

    // ───────── 반짝임 장식 ─────────
    function triggerDynamicSparkle() {
        var container = $('sparkle-overlay');
        if (!container) return;
        if (container.children.length > 8) return;

        var particle = document.createElement('div');
        particle.className = 'sparkle-particle';
        var pSize = Math.random() * 6 + 6;
        particle.style.width = pSize + 'px';
        particle.style.height = pSize + 'px';
        particle.style.left = (Math.random() * 90 + 5) + 'vw';
        particle.style.top = (Math.random() * 90 + 5) + 'vh';
        var duration = Math.random() * 2.3 + 2.2;
        particle.style.animationDuration = duration + 's';

        var themeColors = ['#ffffff', 'rgba(244, 114, 182, 0.95)', 'rgba(56, 189, 248, 0.95)', 'rgba(168, 85, 247, 0.9)', 'rgba(253, 224, 71, 0.95)'];
        var targetColor = themeColors[Math.floor(Math.random() * themeColors.length)];
        particle.style.background = targetColor;
        particle.style.filter = 'drop-shadow(0 0 ' + (pSize * 0.4) + 'px ' + targetColor + ')';

        container.appendChild(particle);
        setTimeout(function () { particle.remove(); }, duration * 1000);
    }

    function launchSparkleEngine() {
        var scheduleNext = function () {
            triggerDynamicSparkle();
            var dynamicInterval = Math.random() * 1400 + 900;
            setTimeout(scheduleNext, dynamicInterval);
        };
        scheduleNext();
    }

    // ───────── 이벤트 연결 ─────────
    function bindEvents() {
        tabMain.addEventListener('click', function () { switchTab('MAIN'); });
        tabSub.addEventListener('click', function () { switchTab('SUB'); });

        topTrigger.addEventListener('click', function (e) { toggleDropdown('top_dropdown', e); });
        bottomTrigger.addEventListener('click', function (e) { toggleDropdown('bottom_dropdown', e); });
        [topTrigger, bottomTrigger].forEach(function (tr) {
            tr.addEventListener('keydown', function (e) {
                if (e.key === 'Enter' || e.key === ' ') toggleDropdown(tr.id === 'top_trigger' ? 'top_dropdown' : 'bottom_dropdown', e);
            });
        });
        topOptions.addEventListener('click', function (e) { e.stopPropagation(); });
        bottomOptions.addEventListener('click', function (e) { e.stopPropagation(); });
        document.addEventListener('click', function () { closeAllDropdowns(); });

        btnRefresh.addEventListener('click', function (e) { e.stopPropagation(); syncRateLoader(); });
        btnCalc.addEventListener('click', function () { calculateBilling(); });

        resultCard.addEventListener('click', function () {
            if (!lastResult) { showToast('계산을 먼저 해 주세요'); return; }
            var text = C.formatKrw(lastResult.total) + '원';
            copyToClipboard(text).then(function (ok) {
                showToast(ok ? '청구예정 금액을 복사했어요' : '복사에 실패했어요');
            });
        });
        resultCard.addEventListener('keydown', function (e) {
            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); resultCard.click(); }
        });

        btnClearHistory.addEventListener('click', function () { clearHistory(); });
        toastAction.addEventListener('click', function (e) {
            e.stopPropagation();
            var action = toastActionHandler;
            toastActionHandler = null;
            toast.classList.remove('show');
            if (toastTimer) { clearTimeout(toastTimer); toastTimer = null; }
            if (action) action();
        });
        guideHead.addEventListener('click', function (e) { e.stopPropagation(); openGuidePopup(); });

        guideModal.addEventListener('click', function (e) { if (e.target === guideModal) closeGuidePopup(); });
        trendModal.addEventListener('click', function (e) { if (e.target === trendModal) closeTrendPopup(); });
        document.addEventListener('keydown', function (e) {
            if (e.key === 'Escape') { closeGuidePopup(); closeTrendPopup(); closeAllDropdowns(); }
        });
        customTargetInput.addEventListener('input', function () {
            this.value = this.value.replace(/[^0-9]/g, '');
            updateCustomTargetResult();
        });

        modeToggle.addEventListener('click', function () {
            changeEngineMode(systemViewMode === 'LARGE' ? 'NORMAL' : 'LARGE');
        });
        themeToggle.addEventListener('click', function () {
            applyTheme(theme === 'light' ? 'dark' : 'light');
            saveAppState();
        });

        window.addEventListener('online', function () {
            if (statusLbl.getAttribute('data-state') === 'offline' || statusLbl.getAttribute('data-state') === 'error') syncRateLoader();
        });

        // v1.1.1: 안드로이드 뒤로가기 — 열린 팝업·통화 선택 목록을 먼저 닫고,
        // 열려 있는 것이 없을 때만 앱을 종료합니다. (예전에는 팝업이 열린 채
        // 뒤로가기를 누르면 곧바로 앱이 꺼졌습니다.)
        document.addEventListener('backbutton', function (e) {
            if (guideModal.classList.contains('open')) { closeGuidePopup(); return; }
            if (trendModal.classList.contains('open')) { closeTrendPopup(); return; }
            if (topDropdown.classList.contains('active') || bottomDropdown.classList.contains('active')) {
                closeAllDropdowns();
                return;
            }
            if (e && e.preventDefault) e.preventDefault();
            if (navigator.app && typeof navigator.app.exitApp === 'function') {
                navigator.app.exitApp();
            }
        }, false);

        // 앱이 다시 앞으로 나왔을 때 10분 이상 지난 환율이면 새로 고침
        function resumeRefresh() {
            if (Date.now() - lastSyncAt > RESUME_STALE_MS) syncRateLoader();
        }
        document.addEventListener('resume', resumeRefresh, false);
        document.addEventListener('visibilitychange', function () {
            if (document.visibilityState === 'visible') resumeRefresh();
        });
    }

    // ───────── 시작 ─────────
    function initializeAppPipeline() {
        if (initialized) return;
        initialized = true;
        loadAppState();
        applyTheme(theme);
        applyModeUI();
        switchTab(currentTab, true);
        setupRateInput();
        setupAmountInput();
        bindEvents();
        renderHistory();
        initTrendTouchEvents();
        refreshRateInputState();
        syncRateLoader();
        lastSyncAt = lastSyncAt || Date.now();
        if (!prefersReducedMotion()) launchSparkleEngine();
    }

    document.addEventListener('deviceready', initializeAppPipeline, false);
    window.addEventListener('DOMContentLoaded', function () {
        setTimeout(function () { if (typeof cordova === 'undefined') initializeAppPipeline(); }, 600);
    });
    // deviceready 가 오지 않는 환경을 위한 안전장치
    setTimeout(function () { if (!initialized) initializeAppPipeline(); }, 2500);
})();
