import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import {
  link,
  mkdir,
  readFile,
  readdir,
  rm,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import {
  InspirationSource,
  type InspirationGame,
} from "./yx-inspiration-source.js";

// A design pattern is a hypothesis to test in a NEW game, not a description of the source game.
const patterns = {
  coordination: {
    name: "协作分工",
    loop: [
      "观察两条路线的缺口",
      "分配一次有限行动",
      "检查是否协同抵达，再开新局",
    ],
    mechanics: ["共享目标", "两个职责互补", "明确行动反馈"],
    originalBrief:
      "做一个单人可玩的 2D 修桥游戏：玩家轮流指挥两只纸船，用三次动作让它们同时抵达对岸。起始局只教分工，不设对战或养成。",
    artDirection:
      "用纸片、水波和双色旗表达职责，船形与河道自行绘制；不借用来源作品的角色或地图。",
    playtest: [
      "第一关能否只看颜色和形状理解分工？",
      "浪费一次动作后是否能看懂失败原因并一键重开？",
    ],
  },
  planning: {
    name: "资源取舍",
    loop: [
      "查看需求与剩余资源",
      "选择一项投放",
      "观察下一轮需求，决定继续还是收尾",
    ],
    mechanics: ["有限资源", "可读的未来需求", "机会成本"],
    originalBrief:
      "做一个竖屏雨棚修补游戏。每轮出现两个漏点，玩家只可投放一块补片，连续三轮护住盆栽即可过关。用图标提前预告下轮降雨。",
    artDirection:
      "雨滴、织物和叶片全部由原创几何图形组成；反馈用织物纹理而非现成游戏图标。",
    playtest: [
      "玩家能否说出为何选择这个漏点？",
      "资源耗尽和过关能否各触发一次，重开是否还原初始资源？",
    ],
  },
  timing: {
    name: "时机判断",
    loop: ["识别信号", "在窗口内点按", "从结果反馈调整下一次输入"],
    mechanics: ["单指输入", "渐进节奏", "短局重试"],
    originalBrief:
      "做一个雾港点灯小游戏：转盘刻度滑进亮区时点一下，连续点亮三盏灯即可引船进港。每次失误给出偏早或偏晚提示。",
    artDirection:
      "用剪纸灯罩与程序绘制的淡雾营造港口；为色觉差异同时提供形状提示。",
    playtest: [
      "首次进入是否不读长说明就能操作？",
      "连点是否会重复计分，失误后能否一键重开？",
    ],
  },
  discovery: {
    name: "探索与收集",
    loop: ["选择一个未知位置", "发现线索并记录", "用线索选择下一步"],
    mechanics: ["有限观察次数", "可回顾的线索", "阶段性收集目标"],
    originalBrief:
      "做一个原创海滩观察簿：在九个潮池里用三次观测找到两种发光贝壳，每次观测留下冷暖线索，一局结束后可重开。",
    artDirection:
      "使用贝壳轮廓、手写形状标签和原创潮池排列，不复用任何来源作品的地图或道具。",
    playtest: [
      "观测后线索是否可读且不泄露答案？",
      "同一位置是否不能反复刷分，次数归零能否正常结算？",
    ],
  },
  puzzle: {
    name: "局部操作与全局结果",
    loop: ["观察当前状态", "移动一个部件", "根据局部变化推断下一步"],
    mechanics: ["少量离散状态", "即时可逆反馈", "有限步数"],
    originalBrief:
      "做一个窗影拼光游戏：拨动三片不同方向的遮光叶，让一束光落进两个圆孔。第一关只需两步，失败时可直接复位。",
    artDirection:
      "用窗格、光斑和独立设计的纸叶纹理表现状态，不临摹来源谜题或关卡。",
    playtest: [
      "每次拨动后，玩家能否指出哪束光改变？",
      "通关后输入是否锁定，复位是否回到可解状态？",
    ],
  },
  neutral: {
    name: "待验证的短局原型",
    loop: ["给出一个明确目标", "允许一次选择", "立即反馈结果并可重开"],
    mechanics: ["单一输入", "明确结束条件", "可重复验证"],
    originalBrief:
      "做一个独立的小型印泥实验：点按可见印章为三个空格着色，完成后显示结果并允许重开。先验证单指流程，不照搬任何参考作品。",
    artDirection: "用原创印纹、纯色和简洁文字，无需外部图片。",
    playtest: ["首帧是否能看到目标和可点元素？", "重开是否清除上一局状态？"],
  },
};

const rules: Array<[keyof typeof patterns, RegExp]> = [
  [
    "coordination",
    /\b(?:co-op|cooperative|team-based|teamwork)\b|合作|协作|团队/i,
  ],
  ["puzzle", /\bpuzzl(?:e|es|ing)\b|解谜|益智/i],
  [
    "planning",
    /\b(?:strategy|management|simulation|deckbuilding)\b|策略|模拟|经营/i,
  ],
  ["timing", /\b(?:action|rhythm|racing|sports)\b|动作|节奏|竞速|体育/i],
  [
    "discovery",
    /\b(?:adventure|exploration|rpg|role-playing)\b|冒险|探索|角色扮演/i,
  ],
];

const APP_ID = /^[1-9][0-9]{0,9}$/;
const storeUrl = (id: string) => `https://store.steampowered.com/app/${id}/`;
const cleanText = (s: string) =>
  s
    .replace(/[\p{Cc}\p{Cf}]/gu, " ")
    .trim()
    .slice(0, 160);
// Source names/labels are data. Keep them literal when a card is pasted into Markdown.
const literal = (s: string) =>
  s.replace(/([\\`*_{}[\]()#+.!|<>~&-])/g, "\\$1");

export function makeInspirationCard(
  game: InspirationGame,
  fetchedAt: string,
  createdAt = new Date().toISOString(),
) {
  if (
    !APP_ID.test(game.id) ||
    !Number.isSafeInteger(game.rank) ||
    game.rank < 1 ||
    !Number.isFinite(Date.parse(fetchedAt))
  )
    throw new Error("Invalid chart entry");
  const title = cleanText(game.title);
  if (!title) throw new Error("Missing chart title");
  const tags = game.genres.map(cleanText).filter(Boolean).slice(0, 12);
  // Specific store claims take precedence over broad genre labels. Only report the
  // observed concept, never put third-party prose or game-specific content in a brief.
  const signals: Array<[RegExp, keyof typeof patterns, string]> = [
    [
      /\b(?:co-op|cooperative|team-based|teamwork)\b|合作|协作|团队/i,
      "coordination",
      "协同配合",
    ],
    [/\b(?:puzzles?|logic puzzles?)\b|解谜|益智/i, "puzzle", "解谜反馈"],
    [
      /\b(?:resources?|resource management|deckbuilding|turn-based)\b|资源管理|回合制|卡组/i,
      "planning",
      "资源或回合取舍",
    ],
    [/\b(?:rhythm|reaction time|timing)\b|节奏|时机/i, "timing", "时机输入"],
    [
      /\b(?:explor(?:e|ation)|collect(?:ion|ing)?)\b|探索|收集/i,
      "discovery",
      "探索收集",
    ],
  ];
  const observed = signals.filter(([regex]) => regex.test(game.description));
  const fromTag = rules.find(([, regex]) => regex.test(tags.join(" ")))?.[0];
  const key = observed[0]?.[1] ?? fromTag ?? "neutral";
  const pick = patterns[key];
  const evidence = [
    tags.length && `商店类型：${tags.join("、")}`,
    observed.length && `简介涉及：${observed.map((x) => x[2]).join("、")}`,
  ]
    .filter(Boolean)
    .join("；");
  const basis = `${evidence || "没有足够的类型或简介信息"}。${key === "neutral" ? "不推断来源游戏的玩法" : `据此选择「${pick.name}」作为设计方向`}；以下循环与原型是原创建议，不是实玩结论或走红原因。`;
  const sourceGame = {
    id: game.id,
    title,
    rank: game.rank,
    sourceUrl: storeUrl(game.id),
  };
  const analysis = {
    basis,
    loop: pick.loop,
    mechanics: pick.mechanics,
    originalBrief: pick.originalBrief,
    artDirection: pick.artDirection,
    playtest: pick.playtest,
  };
  const markdown = [
    `# 原创玩法素材：${pick.name}`,
    "",
    "## 来源事实",
    `- 参考条目：${literal(title)}`,
    `- Steam 同时在线榜名次：${game.rank}；榜单快照：${fetchedAt}`,
    `- 官方商店：${sourceGame.sourceUrl}`,
    "",
    "## 设计假设（非原作复刻）",
    literal(basis),
    "",
    `建议循环：${pick.loop.join(" → ")}`,
    `建议机制：${pick.mechanics.join("、")}`,
    "",
    "## 可直接使用的原创需求",
    pick.originalBrief,
    "",
    `美术方向：${pick.artDirection}`,
    "",
    "## 试玩验收",
    ...pick.playtest.map((v) => `- ${v}`),
    "",
  ].join("\n");
  return {
    id: `steam-${game.id}`,
    title: `${title} · ${pick.name}`,
    createdAt,
    sourceGame,
    fetchedAt,
    analysis,
    markdown,
  };
}
export type InspirationCard = ReturnType<typeof makeInspirationCard>;

type Saved = { version: 1; card: InspirationCard };
const isMissing = (cause: unknown) =>
  (cause as NodeJS.ErrnoException)?.code === "ENOENT";

export class InspirationCards {
  private readonly folder: string;
  constructor(dataDirectory: string) {
    this.folder = path.join(dataDirectory, "yx-inspiration", "cards");
  }
  async get(id: string): Promise<InspirationCard | undefined> {
    if (!APP_ID.test(id)) throw new Error("Invalid app ID");
    let raw: string;
    try {
      raw = await readFile(path.join(this.folder, `steam-${id}.json`), {
        flag: constants.O_RDONLY | constants.O_NOFOLLOW,
        encoding: "utf8",
      });
    } catch (cause) {
      if (isMissing(cause)) return;
      throw cause;
    }
    const { version, card } = JSON.parse(raw) as Saved;
    if (
      version !== 1 ||
      card?.id !== `steam-${id}` ||
      card.sourceGame?.id !== id ||
      card.sourceGame.sourceUrl !== storeUrl(id) ||
      typeof card.markdown !== "string" ||
      !Array.isArray(card.analysis?.loop) ||
      !Array.isArray(card.analysis?.mechanics) ||
      !Array.isArray(card.analysis?.playtest)
    )
      throw new Error("Unreadable inspiration card");
    return card;
  }
  async list() {
    let files: string[];
    try {
      files = await readdir(this.folder);
    } catch (cause) {
      if (isMissing(cause)) return [];
      throw cause;
    }
    const cards: InspirationCard[] = [];
    for (const file of files) {
      const match = /^steam-([1-9][0-9]{0,9})\.json$/.exec(file);
      if (match) {
        const card = await this.get(match[1]);
        if (card) cards.push(card);
      }
    }
    return cards.sort(
      (a, b) =>
        b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id),
    );
  }
  async store(card: InspirationCard) {
    await mkdir(this.folder, { recursive: true, mode: 0o700 });
    const temp = path.join(this.folder, `.new-${randomUUID()}`);
    await writeFile(temp, JSON.stringify({ version: 1, card }), {
      flag: "wx",
      mode: 0o600,
    });
    try {
      // Publish only complete cards; simultaneous clicks never overwrite the first snapshot.
      await link(temp, path.join(this.folder, `${card.id}.json`));
      return { created: true, card };
    } catch (cause) {
      if ((cause as NodeJS.ErrnoException)?.code !== "EEXIST") throw cause;
      const existing = await this.get(card.sourceGame.id);
      if (!existing) throw new Error("Inspiration card disappeared");
      return { created: false, card: existing };
    } finally {
      await rm(temp, { force: true });
    }
  }
}

export function registerInspirationRoutes(
  app: FastifyInstance,
  dataDirectory: string,
  suppliedSource?: Pick<InspirationSource, "search" | "find">,
) {
  const owned = suppliedSource
    ? undefined
    : new InspirationSource(dataDirectory);
  const source = suppliedSource ?? owned!;
  if (owned) app.addHook("onClose", () => owned.close());
  const saved = new InspirationCards(dataDirectory);
  app.get<{ Querystring: { q?: string } }>(
    "/yx/inspiration/search",
    {
      schema: {
        querystring: {
          type: "object",
          additionalProperties: false,
          properties: { q: { type: "string", maxLength: 100 } },
        },
      },
    },
    async (req, reply) => {
      try {
        return await source.search(req.query.q?.trim() ?? "");
      } catch {
        return reply.code(503).send({
          error: "Chart source unavailable",
          code: "INSPIRATION_SOURCE_UNAVAILABLE",
        });
      }
    },
  );
  app.get("/yx/inspiration/cards", async () => ({ cards: await saved.list() }));
  app.post<{ Body: { gameId: string } }>(
    "/yx/inspiration/cards",
    {
      bodyLimit: 1024,
      schema: {
        body: {
          type: "object",
          additionalProperties: false,
          required: ["gameId"],
          properties: {
            gameId: { type: "string", pattern: "^[1-9][0-9]{0,9}$" },
          },
        },
      },
    },
    async (req, reply) => {
      const id = req.body.gameId,
        existing = await saved.get(id);
      if (existing) return { card: existing };
      let found;
      try {
        found = await source.find(id);
      } catch {
        return reply.code(503).send({
          error: "Chart source unavailable",
          code: "INSPIRATION_SOURCE_UNAVAILABLE",
        });
      }
      if (!found || found.game.id !== id)
        return reply.code(404).send({
          error: "Game not found in chart",
          code: "INSPIRATION_GAME_NOT_FOUND",
        });
      const { created, card } = await saved.store(
        makeInspirationCard(found.game, found.fetchedAt),
      );
      return reply.code(created ? 201 : 200).send({ card });
    },
  );
}
