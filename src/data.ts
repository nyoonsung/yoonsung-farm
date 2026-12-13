// 게임 밸런스 데이터. 숫자를 바꾸면 tests/ 의 밸런스 테스트도 함께 확인한다.

export type CropId = 'carrot' | 'wheat' | 'strawberry' | 'pumpkin';
export type GoodId = 'egg' | 'flour' | 'bread';
export type ItemId = CropId | GoodId;
export type BuildingId = 'coop' | 'sprinkler' | 'windmill' | 'bakery';

export interface CropDef {
  id: CropId;
  name: string;
  emoji: string;
  seedCost: number;
  /** 물을 주지 않았을 때 다 자라는 시간(초). 물을 주면 2배 빠름. */
  growTime: number;
  yield: number;
  xp: number;
  unlockLevel: number;
}

export const CROPS: Record<CropId, CropDef> = {
  carrot: {
    id: 'carrot',
    name: '당근',
    emoji: '🥕',
    seedCost: 5,
    growTime: 24,
    yield: 2,
    xp: 3,
    unlockLevel: 1,
  },
  wheat: {
    id: 'wheat',
    name: '밀',
    emoji: '🌾',
    seedCost: 4,
    growTime: 30,
    yield: 3,
    xp: 3,
    unlockLevel: 1,
  },
  strawberry: {
    id: 'strawberry',
    name: '딸기',
    emoji: '🍓',
    seedCost: 14,
    growTime: 48,
    yield: 3,
    xp: 7,
    unlockLevel: 3,
  },
  pumpkin: {
    id: 'pumpkin',
    name: '호박',
    emoji: '🎃',
    seedCost: 30,
    growTime: 80,
    yield: 1,
    xp: 16,
    unlockLevel: 5,
  },
};

export const ITEMS: Record<ItemId, { name: string; emoji: string; basePrice: number }> = {
  carrot: { name: '당근', emoji: '🥕', basePrice: 6 },
  wheat: { name: '밀', emoji: '🌾', basePrice: 3 },
  strawberry: { name: '딸기', emoji: '🍓', basePrice: 12 },
  pumpkin: { name: '호박', emoji: '🎃', basePrice: 80 },
  egg: { name: '달걀', emoji: '🥚', basePrice: 10 },
  flour: { name: '밀가루', emoji: '🧺', basePrice: 16 },
  bread: { name: '빵', emoji: '🍞', basePrice: 58 },
};

export const ITEM_ORDER: ItemId[] = [
  'carrot',
  'wheat',
  'strawberry',
  'pumpkin',
  'egg',
  'flour',
  'bread',
];

export interface Recipe {
  inputs: Partial<Record<ItemId, number>>;
  output: ItemId | null;
  time: number;
}

export interface BuildingDef {
  id: BuildingId;
  name: string;
  emoji: string;
  cost: number;
  unlockLevel: number;
  desc: string;
  /** 생산 건물: 재료를 창고에서 자동으로 가져와 결과물을 건물 안에 쌓는다. */
  recipe: Recipe | null;
  capacity: number;
}

export const BUILDINGS: Record<BuildingId, BuildingDef> = {
  coop: {
    id: 'coop',
    name: '닭장',
    emoji: '🐔',
    cost: 120,
    unlockLevel: 2,
    desc: '20초마다 달걀 1개. 최대 4개까지 쌓여요.',
    recipe: { inputs: {}, output: 'egg', time: 20 },
    capacity: 4,
  },
  sprinkler: {
    id: 'sprinkler',
    name: '스프링클러',
    emoji: '💦',
    cost: 90,
    unlockLevel: 2,
    desc: '주변 8칸의 작물에 자동으로 물을 줘요.',
    recipe: null,
    capacity: 0,
  },
  windmill: {
    id: 'windmill',
    name: '풍차',
    emoji: '🌬️',
    cost: 260,
    unlockLevel: 4,
    desc: '창고의 밀 3개 → 밀가루 1개 (18초).',
    recipe: { inputs: { wheat: 3 }, output: 'flour', time: 18 },
    capacity: 4,
  },
  bakery: {
    id: 'bakery',
    name: '빵집',
    emoji: '🥐',
    cost: 480,
    unlockLevel: 6,
    desc: '밀가루 1 + 달걀 2 → 빵 1개 (30초).',
    recipe: { inputs: { flour: 1, egg: 2 }, output: 'bread', time: 30 },
    capacity: 3,
  },
};

export const BUILDING_ORDER: BuildingId[] = ['coop', 'sprinkler', 'windmill', 'bakery'];

export const GRID = 14;
/** 타일 한 칸의 월드 크기. */
export const TILE = 2;
/** 처음 가진 땅: 가운데 6×6. */
export const START_MIN = 4;
export const START_MAX = 9;
/** 땅은 2×2 구역 단위로 산다. */
export const PLOT = 2;
export const START_COINS = 80;
export const DAY_LENGTH = 150; // 초
export const WATER_SPEEDUP = 2;

/** 레벨 n이 되기 위한 누적 경험치. LEVEL_XP[0] = 레벨 1. */
export const LEVEL_XP = [0, 40, 110, 220, 380, 600, 900, 1300, 1800, 2500];
export const MAX_LEVEL = LEVEL_XP.length;

export const VILLAGERS = [
  { name: '빵순이 할머니', emoji: '👵' },
  { name: '우편배달부 철수', emoji: '📮' },
  { name: '요리사 민지', emoji: '👩‍🍳' },
  { name: '꼬마 하늘이', emoji: '🧒' },
  { name: '시장 상인 박씨', emoji: '🧑‍🌾' },
  { name: '카페 사장 유나', emoji: '☕' },
];
