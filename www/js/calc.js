/*
 * The More for HJ — 계산 로직 (순수 함수 모음)
 * 화면(DOM)과 분리되어 있어 Node.js 단위 테스트(tests/calc.test.js)로 검증한다.
 *
 * 계산 규칙 (기존 버전과 동일):
 *  1) 외화 금액을 달러로 환산 (USD가 아니면 현재 환율로 원화 환산 후 기준 USD 환율로 나눔)
 *  2) 브랜드 수수료 1.1%를 더해 달러 금액을 소수 둘째 자리 반올림
 *  3) 기준 USD 환율(전신환 매도율)을 곱해 원화 금액을 1원 미만 버림
 *  4) 신한카드 해외이용 수수료 0.18%를 원 단위로 버림 후 합산
 */
(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.TheMoreCalc = factory();
    }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    'use strict';

    const BRAND_FEE_RATE = 1.011;      // 브랜드(국제브랜드) 수수료 1.1%
    const SHINHAN_FEE_RATE = 0.0018;   // 신한카드 해외이용 수수료 0.18%
    const BASE_USD_TT = 1350.00;       // 기본(디폴트) USD 기준 환율
    const MIN_CUSTOM_TARGET = 100;
    const MAX_CUSTOM_TARGET = 9999999;

    const MAIN_GUIDE_TARGETS = [5999, 6999, 7999, 8999, 9999];
    const POPUP_GUIDE_TARGETS = Array.from({ length: 12 }, function (_, i) { return 5999 + i * 1000; }); // 5,999 ~ 16,999
    const BIG_UNIT_CODES = ['IDR', 'VND', 'COP', 'CLP'];

const CURRENCY_MAP = {
    "USD": { code: "USD", name: "미국 달러", symbol: "$", rate_unit: 1, default: 1350.00, isMajor: true },
    "JPY": { code: "JPY", name: "일본 엔", symbol: "¥", rate_unit: 100, default: 890.00, isMajor: true },
    "EUR": { code: "EUR", name: "유럽 유로", symbol: "€", rate_unit: 1, default: 1450.00, isMajor: true },
    "CNY": { code: "CNY", name: "중국 위안", symbol: "¥", rate_unit: 1, default: 185.00, isMajor: true },
    "HKD": { code: "HKD", name: "홍콩 달러", symbol: "HK$", rate_unit: 1, default: 173.00, continent: "ASIA" },
    "TWD": { code: "TWD", name: "대만 달러", symbol: "NT$", rate_unit: 1, default: 42.00, continent: "ASIA" },
    "THB": { code: "THB", name: "태국 바트", symbol: "฿", rate_unit: 1, default: 38.00, continent: "ASIA" },
    "SGD": { code: "SGD", name: "싱가포르 달러", symbol: "S$", rate_unit: 1, default: 1010.00, continent: "ASIA" },
    "VND": { code: "VND", name: "베트남 동", symbol: "₫", rate_unit: 100, default: 5.30, continent: "ASIA" },
    "AUD": { code: "AUD", name: "호주 달러", symbol: "A$", rate_unit: 1, default: 910.00, continent: "ASIA" },
    "NZD": { code: "NZD", name: "뉴질랜드 달러", symbol: "NZ$", rate_unit: 1, default: 810.00, continent: "ASIA" },
    "PHP": { code: "PHP", name: "필리핀 페소", symbol: "₱", rate_unit: 1, default: 23.00, continent: "ASIA" },
    "MYR": { code: "MYR", name: "말레이시아 링깃", symbol: "RM", rate_unit: 1, default: 290.00, continent: "ASIA" },
    "IDR": { code: "IDR", name: "인도네시아 루피아", symbol: "Rp", rate_unit: 100, default: 8.50, continent: "ASIA" },
    "INR": { code: "INR", name: "인도 루피", symbol: "₹", rate_unit: 1, default: 16.00, continent: "ASIA" },
    "MOP": { code: "MOP", name: "마카오 파타카", symbol: "MOP$", rate_unit: 1, default: 168.00, continent: "ASIA" },
    "MVR": { code: "MVR", name: "몰디브 루피야", symbol: "Rf", rate_unit: 1, default: 88.00, continent: "ASIA" },
    "GBP": { code: "GBP", name: "영국 파운드", symbol: "£", rate_unit: 1, default: 1710.00, continent: "EU_ME" },
    "CHF": { code: "CHF", name: "스위스 프랑", symbol: "CHF", rate_unit: 1, default: 1510.00, continent: "EU_ME" },
    "SEK": { code: "SEK", name: "스웨덴 크로나", symbol: "kr", rate_unit: 1, default: 128.00, continent: "EU_ME" },
    "DKK": { code: "DKK", name: "덴마크 크로나", symbol: "kr", rate_unit: 1, default: 195.00, continent: "EU_ME" },
    "NOK": { code: "NOK", name: "노르웨이 크로나", symbol: "kr", rate_unit: 1, default: 125.00, continent: "EU_ME" },
    "RUB": { code: "RUB", name: "러시아 루블", symbol: "₽", rate_unit: 1, default: 14.50, continent: "EU_ME" },
    "TRY": { code: "TRY", name: "터키 리라", symbol: "₺", rate_unit: 1, default: 39.50, continent: "EU_ME" },
    "AED": { code: "AED", name: "UAE 디르함", symbol: "د.إ", rate_unit: 1, default: 367.00, continent: "EU_ME" },
    "SAR": { code: "SAR", name: "사우디 리얄", symbol: "ر.س", rate_unit: 1, default: 359.00, continent: "EU_ME" },
    "KWD": { code: "KWD", name: "쿠웨이트 디나르", symbol: "د.ك", rate_unit: 1, default: 4400.00, continent: "EU_ME" },
    "BHD": { code: "BHD", name: "바레인 디나르", symbol: "د.ب", rate_unit: 1, default: 3580.00, continent: "EU_ME" },
    "QAR": { code: "QAR", name: "카타르 리얄", symbol: "ر.ق", rate_unit: 1, default: 370.00, continent: "EU_ME" },
    "ZAR": { code: "ZAR", name: "남아공 랜드", symbol: "R", rate_unit: 1, default: 74.00, continent: "EU_ME" },
    "EGP": { code: "EGP", name: "이집트 파운드", symbol: "E£", rate_unit: 1, default: 28.00, continent: "EU_ME" },
    "CAD": { code: "CAD", name: "캐나다 달러", symbol: "C$", rate_unit: 1, default: 990.00, continent: "AMERICA" },
    "MXN": { code: "MXN", name: "멕시코 페소", symbol: "$", rate_unit: 1, default: 68.00, continent: "AMERICA" },
    "BRL": { code: "BRL", name: "브라질 헤알", symbol: "R$", rate_unit: 1, default: 240.00, continent: "AMERICA" },
    "CLP": { code: "CLP", name: "칠레 페소", symbol: "$", rate_unit: 1, default: 1.45, continent: "AMERICA" },
    "COP": { code: "COP", name: "콜롬비아 페소", symbol: "$", default: 0.33, continent: "AMERICA" },
    "PEN": { code: "PEN", name: "페루 누에보솔", symbol: "S/.", rate_unit: 1, default: 360.00, continent: "AMERICA" }
};

    const CONTINENTS = { "ALL": "전체 대륙", "ASIA": "아시아 / 대양주", "EU_ME": "유럽 / 중동 / 아프리카", "AMERICA": "아메리카 전역" };

    const CURRENCY_CODES = Object.keys(CURRENCY_MAP);

    function isFiniteNumber(v) {
        return typeof v === 'number' && isFinite(v);
    }

    function isPositiveNumber(v) {
        return isFiniteNumber(v) && v > 0;
    }

    /** 만원 단위 콤마 형식 (예: 89950 -> "89,950") */
    function formatKrw(value) {
        const n = Math.round(Number(value) || 0);
        const neg = n < 0;
        const digits = String(Math.abs(n));
        let out = '';
        for (let i = 0; i < digits.length; i++) {
            if (i > 0 && (digits.length - i) % 3 === 0) out += ',';
            out += digits[i];
        }
        return (neg ? '-' : '') + out;
    }

    /** 외화 금액 표시 형식: 큰 단위 통화는 1.2K 꼴로 줄여 보여줌 */
    function formatForeignAmount(val, info) {
        if (!isFiniteNumber(val)) return '-';
        if (val >= 1000 && info && BIG_UNIT_CODES.indexOf(info.code) !== -1) {
            return (val / 1000).toFixed(1) + 'K';
        }
        return val.toFixed(2);
    }

    /** 금액 입력칸: 숫자와 소수점(. 하나)만 남김 */
    function sanitizeAmountInput(raw) {
        let s = String(raw == null ? '' : raw).replace(/,/g, '').replace(/[^0-9.]/g, '');
        const firstDot = s.indexOf('.');
        if (firstDot !== -1) {
            s = s.slice(0, firstDot + 1) + s.slice(firstDot + 1).replace(/\./g, '');
        }
        return s;
    }

    /** 금액 문자열 -> 숫자 (형식이 어긋나면 NaN) */
    function parseAmount(text) {
        const clean = String(text == null ? '' : text).replace(/,/g, '').trim();
        if (clean === '') return NaN;
        const valid = /^\d*\.?\d+$/.test(clean) || /^\d+\.?$/.test(clean);
        if (!valid) return NaN;
        const n = parseFloat(clean);
        return isFiniteNumber(n) ? n : NaN;
    }

    /**
     * 환율 입력칸 문자열에서 첫 번째 숫자만 꺼낸다.
     * 화면 표시값 "1350.00원 (1USD)" 나 "890.00원 (100JPY)" 에서
     * 통화 단위 숫자(1, 100)가 섞이지 않도록 처음 숫자만 읽는다.
     */
    function parseManualRate(text) {
        if (text == null) return NaN;
        const m = String(text).replace(/,/g, '').match(/\d+(?:\.\d+)?/);
        if (!m) return NaN;
        const n = parseFloat(m[0]);
        return isFiniteNumber(n) ? n : NaN;
    }

    /** 수동 입력 환율인지 판단 (자동 환율과 0.005원 이상 차이) */
    function isManualRateValue(parsedRate, autoRate) {
        if (!isPositiveNumber(parsedRate)) return false;
        if (!isPositiveNumber(autoRate)) return true;
        return Math.abs(parsedRate - autoRate) > 0.005;
    }

    /**
     * 선택 통화의 원화 환율(rate_unit 단위 기준)을 구한다.
     * 우선순위: USD는 기준 환율 그대로 → 교차환율 맵 → 통화 기본값(기준 환율 비례로 보정) → 저장된 마지막 값
     */
    function resolveCurrencyRate(info, usdTtRate, crossRatesMap, fallbackRate) {
        if (!info) return NaN;
        if (info.code === 'USD') {
            return isPositiveNumber(usdTtRate) ? usdTtRate : NaN;
        }
        const unit = info.rate_unit || 1;
        const cross = crossRatesMap ? crossRatesMap[info.code] : undefined;
        let rate = NaN;
        if (isPositiveNumber(cross) && isPositiveNumber(usdTtRate)) {
            rate = cross * usdTtRate * unit;
        } else if (isPositiveNumber(info.default) && isPositiveNumber(usdTtRate)) {
            rate = info.default * (usdTtRate / BASE_USD_TT);
        }
        if (isPositiveNumber(rate)) return rate;
        if (isPositiveNumber(fallbackRate)) return fallbackRate;
        if (isPositiveNumber(info.default)) return info.default;
        return NaN;
    }

    /**
     * 청구 예정 금액 계산.
     * @param {number} amount      외화 금액
     * @param {object} info        통화 정보 (CURRENCY_MAP[code])
     * @param {number} appliedRate 적용 환율 (수동 입력 시 그 값, 아니면 rawRate)
     * @param {number} usdTtRate   기준 USD 환율 (전신환 매도율)
     */
    function computeBilling(amount, info, appliedRate, usdTtRate) {
        const unit = (info && info.rate_unit) || 1;
        let usdAmount = amount;
        if (info && info.code !== 'USD') {
            usdAmount = amount * (appliedRate / unit) / usdTtRate;
        }
        const brandAppliedUsd = Math.round(usdAmount * BRAND_FEE_RATE * 100) / 100;
        const krwAmount = Math.floor(brandAppliedUsd * usdTtRate);
        const shinhanFee = Math.floor(krwAmount * SHINHAN_FEE_RATE);
        return {
            usdAmount: usdAmount,
            brandAppliedUsd: brandAppliedUsd,
            krwAmount: krwAmount,
            shinhanFee: shinhanFee,
            total: krwAmount + shinhanFee
        };
    }

    /** 기존 3단계 공식 (실제 환율 기준) — 최적 결제선 계산에서 사용 */
    function runExactThreeStepFormula(amount, info, usdTtRate, rawRate) {
        return computeBilling(amount, info, rawRate, usdTtRate).total;
    }

    /**
     * 목표 원화 금액 이하로 떨어지는 "최대" 외화 금액(소수 둘째 자리)을 이분 탐색으로 찾는다.
     * 청구액은 외화 금액에 대해 단조 증가하므로, 청구액 <= 목표금액 이 되는 가장 큰 0.01 단위 값을 구한다.
     * 결과: amount + 0.01 을 결제하면 목표 금액을 초과한다.
     */
    function getAdjustedForeignForTarget(targetKrw, info, usdTtRate, rawRate) {
        if (!info || !isPositiveNumber(targetKrw) || !isPositiveNumber(usdTtRate)) return 0;
        if (info.code !== 'USD' && !isPositiveNumber(rawRate)) return 0;
        const unit = info.rate_unit || 1;
        const perUsdInCurrency = info.code === 'USD' ? 1 : (rawRate / unit) / usdTtRate; // 1 USD당 외화(단위 기준) 양

        const fits = function (cents) {
            return runExactThreeStepFormula(cents / 100, info, usdTtRate, rawRate) <= targetKrw;
        };

        // 넉넉한 상한(센트 단위)에서 시작해 목표를 넘는 지점까지 두 배씩 늘린다
        const approxUsd = targetKrw / (1.0018 * usdTtRate);
        const approxForeign = approxUsd * 1.02 / perUsdInCurrency + 0.1;
        let hi = Math.max(1, Math.ceil(approxForeign * 100));
        let guard = 0;
        while (fits(hi) && guard < 80) { hi *= 2; guard++; }
        if (fits(hi)) return 0; // 비정상적으로 큰 목표값 — 계산 불가로 처리

        let lo = 0; // 0원은 항상 목표 이하
        let steps = 0;
        while (lo + 1 < hi && steps < 200) {
            const mid = Math.floor((lo + hi) / 2);
            if (fits(mid)) lo = mid;
            else hi = mid;
            steps++;
        }
        return lo / 100;
    }

    /** 사용자가 직접 입력한 목표 금액 보정 */
    function clampCustomTarget(value) {
        const n = Math.floor(Number(value));
        if (!isFiniteNumber(n)) return NaN;
        if (n < MIN_CUSTOM_TARGET || n > MAX_CUSTOM_TARGET) return NaN;
        return n;
    }

    /** 30일 추세 점들로부터 통계(최고/최저/평균/현재/평균과의 차이)를 구한다 */
    function computeTrendStats(points) {
        if (!points || !points.length) return null;
        let maxObj = points[0];
        let minObj = points[0];
        let sum = 0;
        for (let i = 0; i < points.length; i++) {
            const p = points[i];
            if (p.rate > maxObj.rate) maxObj = p;
            if (p.rate < minObj.rate) minObj = p;
            sum += p.rate;
        }
        const avg = sum / points.length;
        const latest = points[points.length - 1];
        return {
            max: maxObj,
            min: minObj,
            avg: avg,
            latest: latest,
            diffFromAvg: latest.rate - avg,
            count: points.length
        };
    }

    /**
     * 기기에 저장된 USD 환율 이력(ymd -> USD/KRW)으로 30일 추세 점들을 만든다.
     * (인터넷/공개 API 실패 시 임의의 값을 지어내지 않고 실제로 저장된 이력만 사용)
     * 빠진 날짜는 그 전에 저장된 가장 가까운 값으로 이어 붙이고, 시작 부분도 같은 값으로 채운다.
     * @param {object} historyMap  { 'YYYY-MM-DD': rate }
     * @param {string[]} ymdList   오래된 날짜부터 차례대로
     * @param {string[]} dateStrList  표시용 날짜 ('MM/DD')
     * @param {number} scale       선택 통화로 바꿀 때 곱하는 배율 (USD면 1)
     * @returns {{points: Array<{dateStr: string, rate: number}>, realCount: number}|null}
     */
    function buildStoredTrendPoints(historyMap, ymdList, dateStrList, scale) {
        if (!historyMap || !Array.isArray(ymdList) || !Array.isArray(dateStrList)) return null;
        if (!ymdList.length || ymdList.length !== dateStrList.length) return null;
        var s = isPositiveNumber(scale) ? scale : 1;
        var raw = [];
        var realCount = 0;
        var lastKnown = null;
        for (var i = 0; i < ymdList.length; i++) {
            var v = parseFloat(historyMap[ymdList[i]]);
            if (isPositiveNumber(v)) {
                lastKnown = v;
                realCount++;
                raw.push(v);
            } else {
                raw.push(lastKnown);
            }
        }
        if (!realCount) return null;
        var firstKnown = null;
        for (var j = 0; j < raw.length; j++) {
            if (raw[j] !== null) { firstKnown = raw[j]; break; }
        }
        var points = [];
        for (var k = 0; k < raw.length; k++) {
            var usd = raw[k] !== null ? raw[k] : firstKnown;
            points.push({ dateStr: dateStrList[k], rate: usd * s });
        }
        return { points: points, realCount: realCount };
    }

    /** 30일 추세에서 현재가가 차지하는 위치 (0 = 최저, 100 = 최고) */
    function trendPercentile(points, rate) {
        if (!points || !points.length) return NaN;
        let below = 0;
        for (let i = 0; i < points.length; i++) {
            if (points[i].rate < rate) below++;
        }
        return (below / points.length) * 100;
    }

    /** 금액을 다시 불러올 때 쓰는 숫자 변환 ("112.8K" 같은 표시값도 처리) */
    function parseDisplayedForeign(text) {
        const s = String(text == null ? '' : text).trim();
        const m = s.match(/^(\d+(?:\.\d+)?)(K)?$/);
        if (!m) return NaN;
        const n = parseFloat(m[1]);
        return m[2] ? n * 1000 : n;
    }

    function getCurrencyList() {
        return CURRENCY_CODES.map(function (code) { return CURRENCY_MAP[code]; });
    }

    /** 저장된 기록 한 건의 원화 금액(숫자). "89,950" 같은 문자열도 읽는다. */
    function historyKrw(item) {
        if (!item || typeof item !== 'object') return NaN;
        var raw = item.finalKrw;
        if (typeof raw === 'number') return isFinite(raw) ? raw : NaN;
        var digits = String(raw == null ? '' : raw).replace(/[^0-9.-]/g, '');
        if (digits === '' || digits === '-') return NaN;
        var n = parseFloat(digits);
        return isFinite(n) ? n : NaN;
    }

    /**
     * 최근 이용 기록(30건)의 이번 달·오늘 합계. 기록 시각(ts, ms) 기준.
     * 날짜가 없는 옛 기록·금액이 없는 기록은 건너뛴다.
     * @returns {{monthTotal:number, monthCount:number, todayTotal:number, todayCount:number}}
     */
    function summarizeHistory(items, nowMs) {
        var out = { monthTotal: 0, monthCount: 0, todayTotal: 0, todayCount: 0 };
        if (!Array.isArray(items)) return out;
        var now = new Date(isFiniteNumber(nowMs) ? nowMs : Date.now());
        for (var i = 0; i < items.length; i++) {
            var item = items[i];
            if (!item || typeof item !== 'object') continue;
            var ts = Number(item.ts);
            if (!isFiniteNumber(ts) || ts <= 0) continue;
            var krw = historyKrw(item);
            if (!isFiniteNumber(krw)) continue;
            var d = new Date(ts);
            if (d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth()) {
                out.monthTotal += krw;
                out.monthCount++;
                if (d.getDate() === now.getDate()) {
                    out.todayTotal += krw;
                    out.todayCount++;
                }
            }
        }
        return out;
    }

    /** 기록 패널에 보여 줄 한 줄 요약: "이번 달 89,950원 · 2건 · 오늘 1건". 이번 달 기록이 없으면 "". */
    function formatHistorySummary(items, nowMs) {
        var s = summarizeHistory(items, nowMs);
        if (s.monthCount <= 0) return '';
        var text = '이번 달 ' + formatKrw(s.monthTotal) + '원 · ' + s.monthCount + '건';
        if (s.todayCount > 0) {
            text += ' · 오늘 ' + formatKrw(s.todayTotal) + '원';
        }
        return text;
    }

    function getSubCurrencyList(continentCode) {
        return getCurrencyList().filter(function (info) {
            if (info.isMajor) return false;
            return continentCode === 'ALL' || info.continent === continentCode;
        });
    }

    return {
        BRAND_FEE_RATE: BRAND_FEE_RATE,
        SHINHAN_FEE_RATE: SHINHAN_FEE_RATE,
        BASE_USD_TT: BASE_USD_TT,
        MAIN_GUIDE_TARGETS: MAIN_GUIDE_TARGETS,
        POPUP_GUIDE_TARGETS: POPUP_GUIDE_TARGETS,
        CURRENCY_MAP: CURRENCY_MAP,
        CURRENCY_CODES: CURRENCY_CODES,
        CONTINENTS: CONTINENTS,
        formatKrw: formatKrw,
        formatForeignAmount: formatForeignAmount,
        sanitizeAmountInput: sanitizeAmountInput,
        parseAmount: parseAmount,
        parseManualRate: parseManualRate,
        isManualRateValue: isManualRateValue,
        resolveCurrencyRate: resolveCurrencyRate,
        computeBilling: computeBilling,
        runExactThreeStepFormula: runExactThreeStepFormula,
        getAdjustedForeignForTarget: getAdjustedForeignForTarget,
        clampCustomTarget: clampCustomTarget,
        computeTrendStats: computeTrendStats,
        buildStoredTrendPoints: buildStoredTrendPoints,
        trendPercentile: trendPercentile,
        parseDisplayedForeign: parseDisplayedForeign,
        getCurrencyList: getCurrencyList,
        getSubCurrencyList: getSubCurrencyList,
        historyKrw: historyKrw,
        summarizeHistory: summarizeHistory,
        formatHistorySummary: formatHistorySummary
    };
});
