'use strict';

// The More for HJ — 계산 로직 단위 테스트
// 실행: npm test  (node --test tests/)

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const C = require(path.join(__dirname, '..', 'www', 'js', 'calc.js'));
const M = C.CURRENCY_MAP;

function info(code) {
    const item = M[code];
    assert.ok(item, '통화 정보가 있어야 한다: ' + code);
    return item;
}

test('형식: 원화 금액 콤마 표기', () => {
    assert.equal(C.formatKrw(0), '0');
    assert.equal(C.formatKrw(999), '999');
    assert.equal(C.formatKrw(1000), '1,000');
    assert.equal(C.formatKrw(89950), '89,950');
    assert.equal(C.formatKrw(1234567), '1,234,567');
});

test('형식: 외화 금액 (큰 단위 통화는 K로 축약)', () => {
    assert.equal(C.formatForeignAmount(4.38, info('USD')), '4.38');
    assert.equal(C.formatForeignAmount(111737.86, info('VND')), '111.7K');
    assert.equal(C.formatForeignAmount(69671.84, info('IDR')), '69.7K');
    assert.equal(C.formatForeignAmount(999.5, info('VND')), '999.50');
    assert.equal(C.formatForeignAmount(NaN, info('USD')), '-');
});

test('입력: 금액 입력 정리와 파싱', () => {
    assert.equal(C.sanitizeAmountInput('1a2,345.6.7원'), '12345.67');
    assert.equal(C.sanitizeAmountInput('..5'), '.5');
    assert.equal(C.parseAmount('12,345.67'), 12345.67);
    assert.equal(C.parseAmount('0.5'), 0.5);
    assert.equal(C.parseAmount('5.'), 5);
    assert.equal(Number.isNaN(C.parseAmount('')), true);
    assert.equal(Number.isNaN(C.parseAmount('.')), true);
    assert.equal(Number.isNaN(C.parseAmount('abc')), true);
    assert.equal(Number.isNaN(C.parseAmount('1.2.3')), true);
});

test('버그 수정: 환율 입력칸 표시 문자열에서 통화 단위 숫자가 섞이지 않는다', () => {
    // 기존 버전은 "890.00원 (100JPY)" 를 890.001 로 읽었다.
    assert.equal(C.parseManualRate('1350.00원 (1USD)'), 1350);
    assert.equal(C.parseManualRate('890.00원 (100JPY)'), 890);
    assert.equal(C.parseManualRate('1,360.5'), 1360.5);
    assert.equal(C.parseManualRate('1360'), 1360);
    assert.equal(Number.isNaN(C.parseManualRate('')), true);
    assert.equal(Number.isNaN(C.parseManualRate('원')), true);
});

test('수동 환율 판별: 자동 환율과 같으면 수동이 아니다', () => {
    assert.equal(C.isManualRateValue(1350, 1350), false);
    assert.equal(C.isManualRateValue(1350.004, 1350), false);
    assert.equal(C.isManualRateValue(1360, 1350), true);
    assert.equal(C.isManualRateValue(NaN, 1350), false);
    assert.equal(C.isManualRateValue(1360, NaN), true);
});

test('환율 해석: USD는 기준 환율, 기타 통화는 교차환율 → 기본값 순', () => {
    const cross = { JPY: 1 / 150, EUR: 1 / 1.08 };
    assert.equal(C.resolveCurrencyRate(info('USD'), 1350, cross, null), 1350);
    // 1/150 * 1350 * 100 = 900
    assert.ok(Math.abs(C.resolveCurrencyRate(info('JPY'), 1350, cross, null) - 900) < 1e-9);
    // 1/1.08 * 1350 * 1 = 1250
    assert.ok(Math.abs(C.resolveCurrencyRate(info('EUR'), 1350, cross, null) - 1250) < 1e-9);
    // 교차환율이 없으면 기본값(1350 기준)을 기준 환율 비례로 보정
    assert.ok(Math.abs(C.resolveCurrencyRate(info('THB'), 1350, cross, null) - 38) < 1e-9);
    assert.ok(Math.abs(C.resolveCurrencyRate(info('THB'), 1400, cross, null) - 38 * 1400 / 1350) < 1e-9);
    // PHP는 기본값 23원(rate_unit 1) — 기존 버전의 rate_unit 오타 수정 확인
    assert.equal(info('PHP').rate_unit, 1);
    assert.equal(info('PHP').default, 23);
    assert.ok(Math.abs(C.resolveCurrencyRate(info('PHP'), 1350, {}, null) - 23) < 1e-9);
    // 기준 환율이 없으면 저장된 마지막 값으로 대체
    assert.equal(C.resolveCurrencyRate(info('THB'), 0, {}, 37.5), 37.5);
    // 기준 환율도 저장값도 없으면 통화 기본값으로 떨어진다 (기존 동작 유지)
    assert.equal(C.resolveCurrencyRate(info('THB'), 0, {}, null), 38);
    // USD는 기준 환율이 없으면 계산 불가(NaN)
    assert.equal(Number.isNaN(C.resolveCurrencyRate(info('USD'), 0, {}, null)), true);
});

test('청구액: USD 결제 (브랜드 1.1% 반올림 → 원화 버림 → 0.18% 수수료)', () => {
    const b = C.computeBilling(100, info('USD'), 1350, 1350);
    assert.equal(b.usdAmount, 100);
    assert.equal(b.brandAppliedUsd, 101.1);
    assert.equal(b.krwAmount, 136485);
    assert.equal(b.shinhanFee, 245);
    assert.equal(b.total, 136730);
});

test('청구액: JPY 100단위 통화', () => {
    const b = C.computeBilling(10000, info('JPY'), 890, 1350);
    assert.ok(Math.abs(b.usdAmount - 65.92592592592592) < 1e-9);
    assert.equal(b.brandAppliedUsd, 66.65);
    assert.equal(b.krwAmount, 89977);
    assert.equal(b.shinhanFee, 161);
    assert.equal(b.total, 90138);
});

test('청구액: CNY, EUR, 그리고 수동 환율 적용', () => {
    assert.equal(C.computeBilling(100, info('CNY'), 185, 1350).total, 18730);
    assert.equal(C.computeBilling(50, info('EUR'), 1450, 1350).total, 73422);
    // 수동 환율 900원/100JPY 로 계산하면 실제 환율(890)보다 청구액이 크다
    const auto = C.computeBilling(10000, info('JPY'), 890, 1350).total;
    const manual = C.computeBilling(10000, info('JPY'), 900, 1350).total;
    assert.ok(manual > auto);
    // 7.31 USD → 9,993원 (5,999~9,999 구간 예시)
    assert.equal(C.computeBilling(7.31, info('USD'), 1350, 1350).total, 9993);
    // USD에 수동 환율(1360원)을 쓰면 그 환율로 청구액 계산
    assert.equal(C.computeBilling(100, info('USD'), 1360, 1360).total, 137743);
});

test('3단계 공식 = 실제 환율 기준 청구액', () => {
    assert.equal(C.runExactThreeStepFormula(100, info('USD'), 1350, 1350), 136730);
    assert.equal(C.runExactThreeStepFormula(10000, info('JPY'), 1350, 890), 90138);
});

test('최적 결제선: 결과 금액은 목표 이하, 0.01 더 쓰면 목표 초과 (모든 통화·구간)', () => {
    const usdTt = 1350;
    const rates = {
        USD: 1350, JPY: 890, EUR: 1450, CNY: 185, HKD: 173, TWD: 42, THB: 38,
        SGD: 1010, VND: 5.3, AUD: 910, PHP: 23, MYR: 290, IDR: 8.5, INR: 16,
        GBP: 1710, CHF: 1510, CAD: 990, MXN: 68, BRL: 240, COP: 0.33, CLP: 1.45, KWD: 4400
    };
    Object.keys(rates).forEach((code) => {
        const meta = info(code);
        const raw = rates[code];
        C.MAIN_GUIDE_TARGETS.concat(C.POPUP_GUIDE_TARGETS).forEach((tgt) => {
            const v = C.getAdjustedForeignForTarget(tgt, meta, usdTt, raw);
            assert.ok(v > 0, code + ' ' + tgt + ' 금액이 0보다 커야 한다');
            assert.ok(Math.abs(v * 100 - Math.round(v * 100)) < 1e-6, '0.01 단위여야 한다: ' + v);
            const total = C.runExactThreeStepFormula(v, meta, usdTt, raw);
            assert.ok(total <= tgt, code + ' ' + tgt + ' : ' + total + ' <= ' + tgt);
            const next = C.runExactThreeStepFormula(v + 0.01, meta, usdTt, raw);
            assert.ok(next > tgt, code + ' ' + tgt + ' : +0.01 이면 ' + tgt + ' 초과여야 한다 (' + next + ')');
        });
    });
});

test('최적 결제선: 알려진 값 (USD 5,999 / 9,999 구간)', () => {
    // 기존 알고리즘과 같은 최댓값
    assert.equal(C.getAdjustedForeignForTarget(5999, info('USD'), 1350, 1350), 4.38);
    assert.equal(C.getAdjustedForeignForTarget(9999, info('USD'), 1350, 1350), 7.31);
    assert.equal(C.runExactThreeStepFormula(4.38, info('USD'), 1350, 1350), 5990);
    assert.equal(C.runExactThreeStepFormula(7.31, info('USD'), 1350, 1350), 9993);
    // JPY: 기존에는 665.39 로 한 단계 낮게 나왔으나 이제 최댓값 665.40
    assert.equal(C.getAdjustedForeignForTarget(5999, info('JPY'), 1350, 890), 665.40);
    // VND: 기존 111735.34 → 이제 최댓값
    const vnd = C.getAdjustedForeignForTarget(5999, info('VND'), 1350, 5.3);
    assert.ok(vnd >= 111735.34 && vnd < 111800);
});

test('최적 결제선: 비정상 입력은 0 을 돌려준다', () => {
    assert.equal(C.getAdjustedForeignForTarget(0, info('USD'), 1350, 1350), 0);
    assert.equal(C.getAdjustedForeignForTarget(-100, info('USD'), 1350, 1350), 0);
    assert.equal(C.getAdjustedForeignForTarget(9999, info('USD'), 0, 1350), 0);
    assert.equal(C.getAdjustedForeignForTarget(9999, info('JPY'), 1350, 0), 0);
});

test('최적 결제선: 사용자 지정 목표 금액', () => {
    assert.equal(C.clampCustomTarget('49999'), 49999);
    assert.equal(C.clampCustomTarget(100), 100);
    assert.equal(Number.isNaN(C.clampCustomTarget(99)), true);
    assert.equal(Number.isNaN(C.clampCustomTarget(10000000)), true);
    assert.equal(Number.isNaN(C.clampCustomTarget('abc')), true);

    const v = C.getAdjustedForeignForTarget(49999, info('USD'), 1350, 1350);
    assert.ok(C.runExactThreeStepFormula(v, info('USD'), 1350, 1350) <= 49999);
    assert.ok(C.runExactThreeStepFormula(v + 0.01, info('USD'), 1350, 1350) > 49999);
});

test('추세 통계: 최고·최저·평균·현재·평균 차이', () => {
    const pts = [
        { dateStr: '01/01', rate: 1300 },
        { dateStr: '01/02', rate: 1400 },
        { dateStr: '01/03', rate: 1350 }
    ];
    const s = C.computeTrendStats(pts);
    assert.equal(s.max.rate, 1400);
    assert.equal(s.max.dateStr, '01/02');
    assert.equal(s.min.rate, 1300);
    assert.equal(s.latest.rate, 1350);
    assert.equal(s.avg, 1350);
    assert.equal(s.diffFromAvg, 0);
    assert.ok(Math.abs(C.trendPercentile(pts, 1350) - 100 / 3) < 1e-9);
    assert.equal(C.trendPercentile(pts, 1300), 0);
    assert.equal(C.computeTrendStats([]), null);
});

test('기록 되불러오기: 표시 외화 금액 파싱', () => {
    assert.equal(C.parseDisplayedForeign('4.38'), 4.38);
    assert.equal(C.parseDisplayedForeign('111.7K'), 111700);
    assert.equal(Number.isNaN(C.parseDisplayedForeign('4.38$')), true);
});

test('통화 기호: 모든 통화에 기호가 있고 한글이 섞이지 않는다', () => {
    C.getCurrencyList().forEach((c) => {
        assert.ok(typeof c.symbol === 'string' && c.symbol.length > 0, c.code + ' 기호');
        assert.equal(/[\uAC00-\uD7A3\u3131-\u318E]/.test(c.symbol), false, c.code + ' 기호에 한글이 섞임: ' + c.symbol);
    });
    assert.equal(info('KWD').symbol, 'د.ك');
    assert.equal(info('BHD').symbol, 'د.ب');
    assert.equal(info('QAR').symbol, 'ر.ق');
    assert.equal(info('SAR').symbol, 'ر.س');
    assert.equal(info('COP').stroke, undefined);
});

test('오프라인 추세: 저장된 이력만으로 점을 만들고 빈 날은 이어 붙인다', () => {
    const ymds = ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05'];
    const dates = ['12/01', '12/02', '12/03', '12/04', '12/05'];
    const map = { '2026-12-02': 1350, '2026-12-05': 1370 };
    const out = C.buildStoredTrendPoints(map, ymds, dates, 1);
    assert.ok(out);
    assert.equal(out.realCount, 2);
    assert.deepEqual(out.points.map((p) => p.rate), [1350, 1350, 1350, 1350, 1370]);
    assert.equal(out.points[0].dateStr, '12/01');
    // 선택 통화로 바꿀 때는 배율을 곱한다
    const scaled = C.buildStoredTrendPoints(map, ymds, dates, 900 / 1350);
    assert.ok(Math.abs(scaled.points[2].rate - 900) < 1e-9);
    assert.ok(Math.abs(scaled.points[4].rate - 1370 * 900 / 1350) < 1e-9);
    // 저장값이 하나도 없으면 null — 가짜 데이터를 만들지 않는다
    assert.equal(C.buildStoredTrendPoints({}, ymds, dates, 1), null);
    assert.equal(C.buildStoredTrendPoints(null, ymds, dates, 1), null);
    assert.equal(C.buildStoredTrendPoints(map, ymds, [], 1), null);
});

test('통화 목록: 기타 통화는 주요 통화를 제외하고 대륙으로 거른다', () => {
    const all = C.getSubCurrencyList('ALL');
    assert.equal(all.some((c) => c.isMajor), false);
    assert.ok(all.length >= 25);
    const asia = C.getSubCurrencyList('ASIA');
    assert.ok(asia.length > 0 && asia.every((c) => c.continent === 'ASIA'));
    assert.deepEqual(Object.keys(C.CONTINENTS), ['ALL', 'ASIA', 'EU_ME', 'AMERICA']);
    // 모든 주요 통화 4종이 정의되어 있다
    const majors = C.getCurrencyList().filter((c) => c.isMajor).map((c) => c.code).sort();
    assert.deepEqual(majors, ['CNY', 'EUR', 'JPY', 'USD']);
});

test('기록 합계: 이번 달·오늘 사용액을 기록 시각(ts) 기준으로 더한다', () => {
    const now = new Date(2026, 11, 30, 15, 0, 0).getTime(); // 2026-12-30 15:00
    const items = [
        { ts: new Date(2026, 11, 30, 10, 0, 0).getTime(), finalKrw: '12,345' },
        { ts: new Date(2026, 11, 29, 23, 59, 0).getTime(), finalKrw: '89,950' },
        { ts: new Date(2026, 10, 30, 12, 0, 0).getTime(), finalKrw: '50,000' }, // 지난달
        { ts: new Date(2026, 11, 30, 9, 0, 0).getTime(), finalKrw: 1000 },       // 숫자 금액
        '옛 문자열 기록',                                                          // 무시
        { finalKrw: '7,000' },                                                    // ts 없음 → 무시
        { ts: new Date(2026, 11, 30, 8, 0, 0).getTime(), finalKrw: '-' }         // 금액 없음 → 무시
    ];
    const s = C.summarizeHistory(items, now);
    assert.equal(s.monthCount, 3);
    assert.equal(s.monthTotal, 12345 + 89950 + 1000);
    assert.equal(s.todayCount, 2);
    assert.equal(s.todayTotal, 12345 + 1000);
    assert.equal(C.formatHistorySummary(items, now), '이번 달 103,295원 · 3건 · 오늘 13,345원');
});

test('기록 합계: 이번 달 기록이 없으면 요약 문구는 빈 문자열', () => {
    const now = new Date(2026, 11, 30, 15, 0, 0).getTime();
    assert.equal(C.formatHistorySummary([], now), '');
    assert.equal(C.formatHistorySummary(null, now), '');
    const lastMonth = [{ ts: new Date(2026, 10, 1, 0, 0, 0).getTime(), finalKrw: '9,000' }];
    assert.equal(C.formatHistorySummary(lastMonth, now), '');
    assert.equal(C.summarizeHistory(lastMonth, now).monthCount, 0);
});

test('기록 합계: 오늘 기록이 없으면 오늘 문구는 생략한다', () => {
    const now = new Date(2026, 11, 30, 15, 0, 0).getTime();
    const items = [{ ts: new Date(2026, 11, 1, 9, 0, 0).getTime(), finalKrw: '5,500' }];
    assert.equal(C.formatHistorySummary(items, now), '이번 달 5,500원 · 1건');
    assert.equal(C.historyKrw({ finalKrw: '1,234' }), 1234);
    assert.equal(Number.isNaN(C.historyKrw({ finalKrw: 'abc' })), true);
    assert.equal(Number.isNaN(C.historyKrw(null)), true);
});
