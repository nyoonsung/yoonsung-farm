// 게임 밸런스 데이터. 숫자를 바꾸면 tests/ 의 밸런스 테스트도 함께 확인한다.

// ---------- 계절 · 날씨 ----------
export type Season = 'spring' | 'summer' | 'fall' | 'winter';
export const SEASONS: Season[] = ['spring', 'summer', 'fall', 'winter'];
export const SEASON_NAME: Record<Season, string> = {
  spring: '봄',
  summer: '여름',
  fall: '가을',
  winter: '겨울',
};
/** 계절 하나의 길이 (일). */
export const SEASON_DAYS = 4;

export type Weather = 'sunny' | 'cloudy' | 'rain' | 'storm' | 'heat' | 'snow';
export const WEATHER_NAME: Record<Weather, string> = {
  sunny: '맑음',
  cloudy: '흐림',
  rain: '비',
  storm: '폭풍우',
  heat: '폭염',
  snow: '눈',
};
export const WEATHER_DESC: Record<Weather, string> = {
  sunny: '농사하기 좋은 날이에요.',
  cloudy: '선선한 날이에요.',
  rain: '비가 와서 모든 작물에 물이 자동으로 줘져요.',
  storm: '비가 오지만 작물이 조금 느리게 자라요. 까마귀는 오지 않아요.',
  heat: '물을 주지 않은 작물이 느리게 자라요. 한낮에 땅이 말라요.',
  snow: '겨울 작물과 온실 작물만 자라요.',
};
/** 계절별 날씨 확률. */
export const WEATHER_TABLE: Record<Season, [Weather, number][]> = {
  spring: [
    ['sunny', 0.45],
    ['cloudy', 0.25],
    ['rain', 0.25],
    ['storm', 0.05],
  ],
  summer: [
    ['sunny', 0.4],
    ['heat', 0.25],
    ['cloudy', 0.1],
    ['rain', 0.15],
    ['storm', 0.1],
  ],
  fall: [
    ['sunny', 0.4],
    ['cloudy', 0.3],
    ['rain', 0.25],
    ['storm', 0.05],
  ],
  winter: [
    ['snow', 0.5],
    ['cloudy', 0.3],
    ['sunny', 0.2],
  ],
};

// ---------- 작물 ----------
export type CropId =
  | 'carrot'
  | 'wheat'
  | 'potato'
  | 'radish'
  | 'strawberry'
  | 'tomato'
  | 'corn'
  | 'pumpkin'
  | 'blueberry'
  | 'cabbage'
  | 'sunflower'
  | 'grape'
  | 'sugarcane';

export interface CropDef {
  id: CropId;
  name: string;
  seedCost: number;
  /** 물을 주지 않았을 때 다 자라는 시간(초). 물을 주면 2배 빠름. */
  growTime: number;
  yield: number;
  xp: number;
  unlockLevel: number;
  seasons: Season[];
  /** 수확 뒤 다시 자라는 작물: 이 성장률에서 다시 시작한다. */
  regrow?: number;
}

const crop = (
  id: CropId,
  name: string,
  unlockLevel: number,
  seedCost: number,
  growTime: number,
  yieldN: number,
  xp: number,
  seasons: Season[],
  regrow?: number,
): CropDef => ({ id, name, unlockLevel, seedCost, growTime, yield: yieldN, xp, seasons, regrow });

export const CROPS: Record<CropId, CropDef> = {
  carrot: crop('carrot', '당근', 1, 5, 24, 2, 3, ['spring', 'fall']),
  wheat: crop('wheat', '밀', 1, 4, 30, 3, 3, ['spring', 'summer', 'fall']),
  potato: crop('potato', '감자', 2, 7, 36, 3, 4, ['spring', 'fall']),
  radish: crop('radish', '무', 3, 8, 30, 2, 4, ['fall', 'winter']),
  strawberry: crop('strawberry', '딸기', 4, 14, 48, 3, 7, ['spring'], 0.5),
  tomato: crop('tomato', '토마토', 6, 15, 44, 3, 7, ['summer'], 0.5),
  corn: crop('corn', '옥수수', 8, 16, 56, 2, 8, ['summer', 'fall']),
  pumpkin: crop('pumpkin', '호박', 10, 30, 80, 1, 16, ['fall']),
  blueberry: crop('blueberry', '블루베리', 12, 20, 50, 4, 9, ['summer'], 0.55),
  cabbage: crop('cabbage', '배추', 14, 22, 60, 1, 12, ['fall', 'winter']),
  sunflower: crop('sunflower', '해바라기', 16, 18, 52, 2, 10, ['summer']),
  grape: crop('grape', '포도', 18, 30, 70, 4, 14, ['fall'], 0.5),
  sugarcane: crop('sugarcane', '사탕수수', 20, 16, 64, 3, 11, ['summer', 'fall']),
};
export const CROP_ORDER = Object.keys(CROPS) as CropId[];

// ---------- 물건 ----------
export type GoodId =
  | 'egg'
  | 'milk'
  | 'honey'
  | 'wool'
  | 'flour'
  | 'cornmeal'
  | 'bread'
  | 'pie'
  | 'cornbread'
  | 'cake'
  | 'cheese'
  | 'butter'
  | 'icecream'
  | 'jam_strawberry'
  | 'jam_blueberry'
  | 'jam_grape'
  | 'juice_carrot'
  | 'juice_tomato'
  | 'juice_grape'
  | 'oil'
  | 'sugar'
  | 'cloth'
  | 'sweater'
  | 'fertilizer'
  | 'golden';
export type ItemId = CropId | GoodId;
export type ItemKind = 'crop' | 'animal' | 'goods' | 'special';

export interface ItemDef {
  name: string;
  price: number;
  kind: ItemKind;
  /** 3D 아이콘 색 (병·잼 등 공용 모델용) */
  color?: number;
}

export const ITEMS: Record<ItemId, ItemDef> = {
  carrot: { name: '당근', price: 6, kind: 'crop' },
  wheat: { name: '밀', price: 3, kind: 'crop' },
  potato: { name: '감자', price: 6, kind: 'crop' },
  radish: { name: '무', price: 10, kind: 'crop' },
  strawberry: { name: '딸기', price: 12, kind: 'crop' },
  tomato: { name: '토마토', price: 13, kind: 'crop' },
  corn: { name: '옥수수', price: 22, kind: 'crop' },
  pumpkin: { name: '호박', price: 80, kind: 'crop' },
  blueberry: { name: '블루베리', price: 11, kind: 'crop' },
  cabbage: { name: '배추', price: 58, kind: 'crop' },
  sunflower: { name: '해바라기', price: 26, kind: 'crop' },
  grape: { name: '포도', price: 20, kind: 'crop' },
  sugarcane: { name: '사탕수수', price: 14, kind: 'crop' },
  egg: { name: '달걀', price: 10, kind: 'animal' },
  milk: { name: '우유', price: 22, kind: 'animal', color: 0xffffff },
  honey: { name: '꿀', price: 40, kind: 'animal', color: 0xf2a91e },
  wool: { name: '양털', price: 45, kind: 'animal' },
  flour: { name: '밀가루', price: 16, kind: 'goods' },
  cornmeal: { name: '옥수수가루', price: 55, kind: 'goods', color: 0xf2c94c },
  bread: { name: '빵', price: 58, kind: 'goods' },
  pie: { name: '호박파이', price: 170, kind: 'goods' },
  cornbread: { name: '옥수수빵', price: 150, kind: 'goods' },
  cake: { name: '케이크', price: 260, kind: 'goods' },
  cheese: { name: '치즈', price: 70, kind: 'goods' },
  butter: { name: '버터', price: 78, kind: 'goods' },
  icecream: { name: '아이스크림', price: 135, kind: 'goods' },
  jam_strawberry: { name: '딸기잼', price: 52, kind: 'goods', color: 0xd8283a },
  jam_blueberry: { name: '블루베리잼', price: 60, kind: 'goods', color: 0x3b3f9e },
  jam_grape: { name: '포도잼', price: 92, kind: 'goods', color: 0x6b2a7a },
  juice_carrot: { name: '당근주스', price: 30, kind: 'goods', color: 0xf28a1d },
  juice_tomato: { name: '토마토주스', price: 50, kind: 'goods', color: 0xd8342a },
  juice_grape: { name: '포도주스', price: 105, kind: 'goods', color: 0x7a2f8a },
  oil: { name: '해바라기유', price: 72, kind: 'goods', color: 0xf2c11e },
  sugar: { name: '설탕', price: 52, kind: 'goods', color: 0xffffff },
  cloth: { name: '천', price: 125, kind: 'goods', color: 0x7fb6e0 },
  sweater: { name: '스웨터', price: 310, kind: 'goods', color: 0xd8574a },
  fertilizer: { name: '비료', price: 8, kind: 'special', color: 0x6b8f3a },
  golden: { name: '황금 작물', price: 320, kind: 'special' },
};
export const ITEM_ORDER = Object.keys(ITEMS) as ItemId[];

// ---------- 건물 ----------
export type BuildingId =
  | 'coop'
  | 'sprinkler'
  | 'scarecrow'
  | 'compost'
  | 'windmill'
  | 'bakery'
  | 'barn'
  | 'dairy'
  | 'juicer'
  | 'jam'
  | 'beehive'
  | 'greenhouse'
  | 'sheep'
  | 'oilpress'
  | 'sugarmill'
  | 'loom'
  | 'flowerbed'
  | 'tree'
  | 'bench'
  | 'lamp'
  | 'birdbath'
  | 'picnic'
  | 'fountain'
  | 'arch'
  | 'statue'
  | 'path'
  | 'castle'
  | 'wall'
  | 'tower'
  | 'barracks'
  | 'cannon';
export type BuildingCategory = 'animal' | 'craft' | 'farm' | 'military' | 'decor';
export const CATEGORY_NAME: Record<BuildingCategory, string> = {
  farm: '농사 설비',
  animal: '동물',
  craft: '가공',
  military: '성·군사',
  decor: '장식',
};

export interface Recipe {
  inputs: Partial<Record<ItemId, number>>;
  output: ItemId;
  qty: number;
  time: number;
}

export interface BuildingDef {
  id: BuildingId;
  name: string;
  cost: number;
  unlockLevel: number;
  category: BuildingCategory;
  desc: string;
  recipes: Recipe[];
  capacity: number;
  /** 2·3단계 업그레이드 비용. 비어 있으면 업그레이드 없음. */
  upgrade: number[];
  beauty: number;
}

const r = (inputs: Recipe['inputs'], output: ItemId, time: number, qty = 1): Recipe => ({
  inputs,
  output,
  time,
  qty,
});
const b = (
  id: BuildingId,
  name: string,
  category: BuildingCategory,
  unlockLevel: number,
  cost: number,
  desc: string,
  recipes: Recipe[] = [],
  capacity = 0,
  beauty = 0,
  upgradable = true,
): BuildingDef => ({
  id,
  name,
  category,
  unlockLevel,
  cost,
  desc,
  recipes,
  capacity,
  beauty,
  upgrade: upgradable ? [Math.round(cost * 1.2), Math.round(cost * 2.6)] : [],
});

export const BUILDINGS: Record<BuildingId, BuildingDef> = {
  // 농사 설비
  sprinkler: b(
    'sprinkler',
    '스프링클러',
    'farm',
    2,
    90,
    '주변 작물에 자동으로 물을 줘요. 업그레이드하면 범위가 넓어져요.',
  ),
  scarecrow: b(
    'scarecrow',
    '허수아비',
    'farm',
    3,
    40,
    '주변 작물을 까마귀로부터 지켜요.',
    [],
    0,
    2,
  ),
  compost: b(
    'compost',
    '퇴비통',
    'farm',
    5,
    150,
    '작물로 비료를 만들어요. 비료를 준 밭은 빨리 자라고 품질이 좋아져요.',
    [
      r({ carrot: 2 }, 'fertilizer', 14, 2),
      r({ potato: 2 }, 'fertilizer', 14, 2),
      r({ radish: 1 }, 'fertilizer', 12, 2),
    ],
    6,
  ),
  greenhouse: b(
    'greenhouse',
    '온실',
    'farm',
    13,
    900,
    '주변 작물이 계절과 날씨에 상관없이 자라고 벌레가 생기지 않아요.',
  ),
  beehive: b(
    'beehive',
    '벌통',
    'animal',
    12,
    300,
    '꿀을 모으고, 주변 작물이 15% 빨리 자라요.',
    [r({}, 'honey', 40)],
    3,
    3,
  ),
  // 동물
  coop: b('coop', '닭장', 'animal', 2, 120, '달걀을 낳아요.', [r({}, 'egg', 20)], 4),
  barn: b('barn', '외양간', 'animal', 7, 420, '젖소가 우유를 만들어요.', [r({}, 'milk', 32)], 3),
  sheep: b('sheep', '양 우리', 'animal', 15, 700, '양털을 깎아요.', [r({}, 'wool', 55)], 3),
  // 가공
  windmill: b(
    'windmill',
    '풍차',
    'craft',
    4,
    260,
    '곡물을 빻아 가루로 만들어요.',
    [r({ wheat: 3 }, 'flour', 18), r({ corn: 2 }, 'cornmeal', 24)],
    4,
  ),
  bakery: b(
    'bakery',
    '빵집',
    'craft',
    6,
    480,
    '빵과 파이, 케이크를 구워요.',
    [
      r({ flour: 1, egg: 2 }, 'bread', 30),
      r({ flour: 1, pumpkin: 1, egg: 1 }, 'pie', 48),
      r({ cornmeal: 1, egg: 1, milk: 1 }, 'cornbread', 40),
      r({ flour: 1, egg: 2, milk: 1, sugar: 1 }, 'cake', 70),
    ],
    3,
  ),
  dairy: b(
    'dairy',
    '유제품 공방',
    'craft',
    9,
    520,
    '우유로 치즈·버터·아이스크림을 만들어요.',
    [
      r({ milk: 2 }, 'cheese', 36),
      r({ milk: 3 }, 'butter', 40),
      r({ milk: 1, sugar: 1, strawberry: 2 }, 'icecream', 45),
    ],
    3,
  ),
  juicer: b(
    'juicer',
    '착즙기',
    'craft',
    9,
    380,
    '과일과 채소로 주스를 짜요.',
    [
      r({ carrot: 3 }, 'juice_carrot', 20),
      r({ tomato: 3 }, 'juice_tomato', 26),
      r({ grape: 4 }, 'juice_grape', 34),
    ],
    4,
  ),
  jam: b(
    'jam',
    '잼 공방',
    'craft',
    11,
    600,
    '달콤한 잼을 졸여요.',
    [
      r({ strawberry: 3 }, 'jam_strawberry', 30),
      r({ blueberry: 4 }, 'jam_blueberry', 30),
      r({ grape: 3 }, 'jam_grape', 40),
    ],
    4,
  ),
  oilpress: b(
    'oilpress',
    '기름 방앗간',
    'craft',
    17,
    800,
    '해바라기씨로 기름을 짜요.',
    [r({ sunflower: 2 }, 'oil', 40)],
    3,
  ),
  sugarmill: b(
    'sugarmill',
    '제당소',
    'craft',
    20,
    900,
    '사탕수수로 설탕을 만들어요.',
    [r({ sugarcane: 3 }, 'sugar', 36)],
    4,
  ),
  loom: b(
    'loom',
    '베틀',
    'craft',
    22,
    1200,
    '양털로 천과 스웨터를 짜요.',
    [r({ wool: 2 }, 'cloth', 50), r({ cloth: 1, wool: 2 }, 'sweater', 70)],
    3,
  ),
  // 장식
  flowerbed: b('flowerbed', '꽃밭', 'decor', 2, 30, '아름다움 +3', [], 0, 3, false),
  tree: b('tree', '과일나무', 'decor', 3, 50, '아름다움 +4', [], 0, 4, false),
  bench: b('bench', '벤치', 'decor', 4, 60, '아름다움 +5', [], 0, 5, false),
  lamp: b(
    'lamp',
    '가로등',
    'decor',
    3,
    80,
    '밤에 주변 5×5칸을 밝혀요. 불빛 안에선 밤에 벌레·까마귀가 오지 않고 작물이 20% 빨리 자라요. 하나 세울 때마다 마을 밤이 10% 환해져요. 아름다움 +5',
    [],
    0,
    5,
    false,
  ),
  birdbath: b('birdbath', '새 물통', 'decor', 8, 200, '아름다움 +12', [], 0, 12, false),
  picnic: b('picnic', '피크닉 테이블', 'decor', 10, 260, '아름다움 +15', [], 0, 15, false),
  fountain: b('fountain', '분수', 'decor', 14, 650, '아름다움 +32', [], 0, 32, false),
  arch: b('arch', '꽃 아치', 'decor', 18, 900, '아름다움 +40', [], 0, 40, false),
  statue: b('statue', '황금 동상', 'decor', 28, 2600, '아름다움 +90', [], 0, 90, false),
  path: b('path', '돌길', 'decor', 1, 5, '걸어 다닐 수 있는 돌길. 아름다움 +1', [], 0, 1, false),
  // 성 · 군사
  castle: b(
    'castle',
    '성',
    'military',
    6,
    900,
    '영지의 심장. 하나만 지을 수 있어요. 궁수가 해적을 쏘고, 망루·병영·대포를 지을 수 있게 돼요.',
    [],
    0,
    25,
  ),
  wall: b(
    'wall',
    '성벽',
    'military',
    6,
    60,
    '성벽 내구도 +80. 성벽이 버티는 동안 해적은 약탈하지 못해요.',
    [],
    0,
    1,
  ),
  tower: b('tower', '망루', 'military', 7, 350, '가까이 온 해적에게 화살을 쏴요. (성 필요)'),
  barracks: b(
    'barracks',
    '병영',
    'military',
    9,
    800,
    '병사 2명이 해적과 맞서 싸워요. 업그레이드하면 병사가 늘어요. (성 필요)',
  ),
  cannon: b(
    'cannon',
    '대포',
    'military',
    14,
    1500,
    '멀리 있는 해적 무리를 한 번에 날려요. (성 필요)',
  ),
};
export const BUILDING_ORDER = Object.keys(BUILDINGS) as BuildingId[];

/** 아름다움 5점마다 판매가 +1%, 최대 +40%. */
export const BEAUTY_PER_PERCENT = 5;
export const BEAUTY_MAX_BONUS = 0.4;

// ---------- 땅 · 시간 · 레벨 ----------
export const GRID = 20;
/** 타일 한 칸의 월드 크기. */
export const TILE = 2;
/** 처음 가진 땅: 가운데 8×8 (2×2 구역 경계에 맞춤). */
export const START_MIN = 6;
export const START_MAX = 13;
/** 땅은 2×2 구역 단위로 산다. */
export const PLOT = 2;
export const START_COINS = 80;
export const DAY_LENGTH = 150; // 초
export const WATER_SPEEDUP = 2;
export const START_STORAGE = 150;
export const STORAGE_STEP = 75;

export const MAX_LEVEL = 50;
/** 레벨 n이 되기 위한 누적 경험치. LEVEL_XP[0] = 레벨 1. */
export const LEVEL_XP: number[] = Array.from({ length: MAX_LEVEL }, (_, i) =>
  Math.round(20 * i * i + 20 * i),
);

export const VILLAGERS = [
  { name: '빵순이 할머니' },
  { name: '우편배달부 철수' },
  { name: '요리사 민지' },
  { name: '꼬마 하늘이' },
  { name: '시장 상인 박씨' },
  { name: '카페 사장 유나' },
];

// ---------- 업적 ----------
export type StatKey =
  | 'harvested'
  | 'sold'
  | 'ordersDone'
  | 'earned'
  | 'golden'
  | 'perfect'
  | 'crows'
  | 'bugs'
  | 'crafted'
  | 'ships'
  | 'festivals'
  | 'built'
  | 'raids'
  | 'pirates';

export interface Achievement {
  id: string;
  name: string;
  desc: string;
  stat: StatKey | 'level' | 'beauty' | 'land' | 'codex';
  goal: number;
  reward: number;
}

const ach = (
  id: string,
  name: string,
  desc: string,
  stat: Achievement['stat'],
  goal: number,
  reward: number,
): Achievement => ({ id, name, desc, stat, goal, reward });

export const ACHIEVEMENTS: Achievement[] = [
  ach('h1', '첫 수확', '작물 10개 수확', 'harvested', 10, 30),
  ach('h2', '부지런한 농부', '작물 200개 수확', 'harvested', 200, 200),
  ach('h3', '풍년', '작물 2,000개 수확', 'harvested', 2000, 1500),
  ach('p1', '최상급', '★3 대풍 수확 10번', 'perfect', 10, 150),
  ach('g1', '반짝반짝', '황금 작물 1개 발견', 'golden', 1, 100),
  ach('g2', '황금손', '황금 작물 15개 발견', 'golden', 15, 1200),
  ach('o1', '마을의 일꾼', '주문 10개 완료', 'ordersDone', 10, 120),
  ach('o2', '마을의 자랑', '주문 100개 완료', 'ordersDone', 100, 1500),
  ach('s1', '첫 출항', '화물선 1번 채워 보내기', 'ships', 1, 200),
  ach('s2', '무역왕', '화물선 15번 채워 보내기', 'ships', 15, 2500),
  ach('f1', '축제 손님', '계절 축제 1번 성공', 'festivals', 1, 300),
  ach('f2', '사계절의 주인공', '계절 축제 8번 성공', 'festivals', 8, 3000),
  ach('c1', '장인의 손', '가공품 50개 만들기', 'crafted', 50, 300),
  ach('c2', '명인', '가공품 500개 만들기', 'crafted', 500, 2500),
  ach('k1', '허수아비 친구', '까마귀 10마리 쫓기', 'crows', 10, 120),
  ach('k2', '해충 박사', '벌레 20마리 잡기', 'bugs', 20, 150),
  ach('m1', '부자 농장', '누적 수입 10,000코인', 'earned', 10000, 500),
  ach('m2', '백만장자를 향해', '누적 수입 200,000코인', 'earned', 200000, 5000),
  ach('l1', '성장', '레벨 10 달성', 'level', 10, 300),
  ach('l2', '베테랑', '레벨 25 달성', 'level', 25, 2000),
  ach('l3', '전설의 농부', '레벨 50 달성', 'level', 50, 20000),
  ach('b1', '예쁜 농장', '아름다움 50', 'beauty', 50, 300),
  ach('b2', '그림 같은 농장', '아름다움 250', 'beauty', 250, 3000),
  ach('d1', '땅 부자', '땅 150칸 보유', 'land', 150, 800),
  ach('d2', '대지주', '땅 400칸 모두 보유', 'land', 400, 10000),
  ach('x1', '수집가', '도감 20종 발견', 'codex', 20, 600),
  ach('x2', '박물학자', '도감 모두 채우기', 'codex', ITEM_ORDER.length, 8000),
  ach('u1', '건축가', '건물·장식 30개 짓기', 'built', 30, 800),
  ach('r1', '첫 승리', '해적 침략 1번 막아 내기', 'raids', 1, 300),
  ach('r2', '바다의 수호자', '해적 침략 10번 막아 내기', 'raids', 10, 4000),
  ach('r3', '해적 사냥꾼', '해적 100명 물리치기', 'pirates', 100, 3000),
];
