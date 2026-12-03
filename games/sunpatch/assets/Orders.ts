export type Order = { w: number; h: number; sun?: true };
export type Pattern = { w: number; h: number; title: string; orders: Order[] };

export const TIERS = ["普通", "困难", "高级"] as const;
export const PER_TIER = 4;
export const PATTERNS: readonly Pattern[] = [
  { title: "初学一刀", w: 3, h: 2, orders: [{ w: 1, h: 2 }] },
  {
    title: "隔壁的窗",
    w: 4,
    h: 3,
    orders: [
      { w: 1, h: 3 },
      { w: 3, h: 3 },
    ],
  },
  {
    title: "一匹三家",
    w: 5,
    h: 4,
    orders: [
      { w: 2, h: 3 },
      { w: 3, h: 2 },
      { w: 2, h: 4 },
    ],
  },
  {
    title: "巷尾齐亮",
    w: 4,
    h: 4,
    orders: [
      { w: 2, h: 2 },
      { w: 4, h: 2 },
      { w: 2, h: 2 },
    ],
  },
  {
    title: "留住方窗",
    w: 6,
    h: 3,
    orders: [
      { w: 3, h: 1 },
      { w: 3, h: 2 },
      { w: 3, h: 3 },
    ],
  },
  {
    title: "横留长窗",
    w: 5,
    h: 5,
    orders: [
      { w: 2, h: 3 },
      { w: 3, h: 3 },
      { w: 4, h: 2 },
    ],
  },
  {
    title: "两扇余霞",
    w: 6,
    h: 4,
    orders: [
      { w: 2, h: 2 },
      { w: 2, h: 3 },
      { w: 3, h: 3 },
    ],
  },
  {
    title: "同角两刀",
    w: 5,
    h: 6,
    orders: [
      { w: 2, h: 2 },
      { w: 2, h: 4 },
      { w: 3, h: 5 },
    ],
  },
  {
    title: "同窗异景",
    w: 6,
    h: 4,
    orders: [
      { w: 3, h: 4, sun: true },
      { w: 3, h: 4 },
    ],
  },
  {
    title: "先留落日",
    w: 6,
    h: 4,
    orders: [
      { w: 3, h: 2 },
      { w: 4, h: 3, sun: true },
      { w: 3, h: 2 },
    ],
  },
  {
    title: "最后一轮",
    w: 5,
    h: 4,
    orders: [
      { w: 2, h: 3 },
      { w: 1, h: 4 },
      { w: 2, h: 3, sun: true },
    ],
  },
  {
    title: "四边留日",
    w: 6,
    h: 5,
    orders: [
      { w: 2, h: 2, sun: true },
      { w: 3, h: 5 },
      { w: 1, h: 5 },
    ],
  },
];
