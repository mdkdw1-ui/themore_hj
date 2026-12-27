# The More for HJ (더모아현주)

해외 결제(외화) 금액을 입력하면 **청구 예정 원화 금액**을 계산해 주고,
**구간별 최대 효율 외화 금액**(6,000~10,000원 직전에 맞추는 금액)과 **최근 환율 추세**를 보여 주는 Cordova(Android) 앱입니다.

## 계산 규칙

1. 외화 금액을 달러로 환산 (USD가 아니면 현재 환율로 원화 환산 후 기준 USD 환율로 나눔)
2. 브랜드 수수료 1.1%를 더해 달러 금액을 소수 둘째 자리 반올림
3. 기준 USD 환율(전신환 매도율)을 곱해 원화 금액의 1원 미만 버림
4. 신한카드 해외이용 수수료 0.18%를 원 단위로 버림 후 합산

계산 로직은 `www/js/calc.js`(순수 함수)에만 있고, 화면 동작은 `www/js/app.js`가 담당합니다.

## 폴더 구조

```
config.xml              Cordova 설정 (앱 id com.hj.themore, 버전)
www/index.html          화면 골격
www/css/index.css       스타일 (다크/라이트 테마 · 큰글씨 모드)
www/js/calc.js          계산 로직 (TheMoreCalc, Node 단위 테스트 대상)
www/js/app.js           화면 · 저장 · 네트워크
tests/calc.test.js      단위 테스트 (node --test)
build.json              Cordova 디버그 빌드 서명 설정 (고정 서명키 사용)
signing/debug.keystore  CI 고정 서명키 (모든 빌드가 같은 인증서로 서명되도록)
.github/workflows/build.yml  APK 빌드 → 아티팩트 업로드 (기존 워크플로 그대로)
```

## 테스트

```bash
npm test        # node --test tests/  (19개 테스트: 계산·형식·최적 결제선·통화 기호·추세 통계·오프라인 추세)
```

> 계산 로직(`www/js/calc.js`)은 DOM과 분리되어 있어 Node.js 18+ 에서 그대로 테스트됩니다.

## 빌드 · 서명

- 푸시하면 GitHub Actions(`.github/workflows/build.yml`)가 `cordova platform add android` → `cordova build android --debug`로 APK를 만들어 아티팩트(`TheMore-HJ-APK`, `android-apk`)로 올립니다.
  (GitHub App 권한에 `workflows`가 없어 워크플로 파일 자체는 바꾸지 않았고, 서명은 `build.json`으로 해결했습니다.)
- Cordova는 프로젝트 루트의 `build.json`을 자동으로 읽습니다. 여기에 `android.debug` 서명 설정이 `signing/debug.keystore`(별칭 `androiddebugkey`, 비밀번호 `android`, PKCS12)를 가리키므로, 빌드 산출물 `app-debug.apk`가 **항상 같은 인증서**로 서명됩니다.
  - 예전에는 CI가 매 실행마다 새 디버그 키를 만들어 서명이 바뀌었고, 그래서 덮어쓰기 설치가 되지 않았습니다.
  - 인증서 SHA-256: `DD:A9:7D:50:5F:D9:4D:6C:0A:5E:D2:94:38:F4:98:A2:3F:DF:9C:66:D1:F1:57:36:F7:1B:74:D6:96:1A:E7:56`
- 버전을 올릴 때는 `config.xml`과 `package.json`의 `version`을 함께 올립니다.

## 주요 기능 (v1.1.2)

- 주요 통화(USD·JPY·EUR·CNY) / 기타 통화(대륙 필터 + 이름·코드 검색)
- 환율 자동 동기화 (TheMore API → 실패/주말/야간에는 보정환율 계산식 → 통신 장애 시 저장값)
- 환율 수동 입력 + '자동' 한 번에 되돌리기 (수동 환율로 USD 결제도 청구액에 반영)
- 청구예정 금액 카드 (탭하면 복사) + 계산 내역(브랜드 적용 달러 · 전표 원화 · 수수료)
- 최근 이용 기록: 항목을 누르면 그 금액·통화를 다시 불러오기, 전체 삭제 후 '되돌리기'
- 구간별 최대 효율 외화 금액(5,999~9,999원) — 누르면 금액 입력칸에 채움, 전체 보기(5,999~16,999원) + **목표 금액 직접 입력** 계산
- 최근 추세 5영업일 슬라이드(USD/선택 통화) + 30일 차트(최고·최저·평균·평균 대비)
- 다크/라이트 테마, 큰글씨 모드
- v1.1.1: 기록 항목별 ✕ 삭제(되돌리기 토스트), 안드로이드 뒤로가기로 팝업·목록 먼저 닫기, 최근 추세(5영업일)에서 이미 저장된 오늘 환율 재요청 제거
- v1.1.2: 30일 추세는 공개 API 실패·오프라인일 때 지어낸 값 대신 **기기에 저장된 실제 환율 이력**으로 차트를 그리고 출처를 표시(이력이 없으면 안내), 추세 API를 `api.frankfurter.dev/v1`로 갱신, 수동 환율로 계산한 기록은 다시 불러올 때 수동 환율까지 복원, 기타 통화 기호 정리(쿠웨이트·바레인·카타르·사우디)
