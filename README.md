# 윤성이네 농장

브라우저에서 바로 하는 3D 농장 경영 게임입니다. Three.js + TypeScript + Vite로 만들었습니다.

작은 밭에서 당근과 밀을 키워 마을 사람들의 주문을 채우고, 닭장 → 풍차 → 빵집으로 이어지는 생산 사슬을 만들며 농장을 넓혀 갑니다.

## 플레이

```bash
npm install
npm run dev           # 개발 서버
npm run build         # dist/ 배포본
npm run build:single  # dist-single/index.html 한 파일짜리 배포본 (더블클릭으로 실행)
```

Node.js 22.18 이상이 필요합니다.

## 조작

| 입력          | 동작                                          |
| ------------- | --------------------------------------------- |
| 왼쪽 클릭     | 도구 사용 (끌면 여러 칸에 한 번에)            |
| 오른쪽 드래그 | 시점 회전                                     |
| 휠            | 확대·축소                                     |
| WASD / 방향키 | 시점 이동, Q·E 회전                           |
| 1~6           | 손 · 밭 갈기 · 심기 · 물 주기 · 건설 · 치우기 |
| P             | 일시정지                                      |

## 게임 내용

- **작물**: 당근·밀(시작), 딸기(Lv 3), 호박(Lv 5). 물을 주면 두 배 빨리 자랍니다.
- **건물**: 닭장·스프링클러(Lv 2), 풍차(Lv 4, 밀 3 → 밀가루), 빵집(Lv 6, 밀가루 1 + 달걀 2 → 빵).
- **주문**: 마을 주민 주문을 최대 3개까지 받아 납품하면 시장보다 많은 보상을 받습니다.
- **시장**: 매일 아침 시세가 바뀝니다.
- **땅**: 💰 표지판이 있는 2×2 구역을 사서 농장을 넓힙니다. 살수록 값이 오릅니다.
- **낮과 밤**: 하루 150초. 밤에는 가로등과 창문에 불이 켜집니다.
- 진행 상황은 브라우저(localStorage)에 자동 저장됩니다.

## 구조

```
src/data.ts     작물·건물·가격·레벨 밸런스 데이터
src/game.ts     게임 규칙 (순수 함수, DOM·Three.js 없음)
src/models.ts   로우폴리 작물·건물·장식 모델
src/scene.ts    3D 장면, 낮밤, 카메라, 타일 선택
src/main.ts     입력, UI, 게임 루프, 저장
tests/          게임 규칙 테스트 (node:test)
scripts/screenshots.mjs  헤드리스 Chrome으로 실제 클릭 플레이 + 스크린샷
```

## 검증

```bash
npm test            # 게임 규칙 테스트
npm run typecheck
npm run lint
npm run format:check
npm run build && npm run shots   # 브라우저 클릭 플레이 검증 → qa-output/
```
