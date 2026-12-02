// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Course } from "../src/renderer/ops-academy/types.js";
import { Academy } from "../src/renderer/ops-academy/Academy.js";
import { loadProgress, recordAnswer, saveProgress, STORAGE_KEY } from "../src/renderer/ops-academy/study.js";

vi.mock("../src/renderer/ops-academy/catalog.js", () => ({
  courses: [
    { id: "linux", title: "Linux 入门", intro: "从现场材料学排查。", lessons: [
      { id: "disk", title: "文件系统", goal: "分清容量与目录用量。", sources: [], questions: [
        { id: "space", kind: "command", stem: "要看挂载的文件系统剩余空间，选哪一条？", choices: [
          ["du -sh /tmp", "统计目录用量，不显示文件系统剩余空间。"], ["df -h", "显示文件系统容量和可用空间。"],
          ["pwd", "只显示工作目录。"], ["uptime", "显示运行时间与平均负载。"],
        ], answer: 1 },
        { id: "mount", kind: "output", stem: "哪一处挂载最接近用满？", evidence: "/srv 92%\n/var 18%", choices: [
          ["/srv", "该挂载点使用率最高。"], ["/var", "使用率较低。"], ["/home", "未列出 home。"], ["/tmp", "未列出 tmp。"],
        ], answer: 0 },
      ] },
    ] },
    { id: "k8s", title: "Kubernetes 组件", intro: "认识节点与网络。", lessons: [
      { id: "upcoming", title: "存储", goal: "了解持久卷。", notes: ["持久卷的生命周期独立于 Pod。"], sources: [], questions: [] },
      { id: "node", title: "节点上的组件", goal: "辨认组件职责。", notes: ["kubelet 负责维持分配给本节点的 Pod 运行状态。"], sources: [{ label: "组件参考", url: "https://kubernetes.io/zh-cn/docs/concepts/overview/components/" }], questions: [
        { id: "agent", kind: "case", stem: "哪个组件在节点上维护 Pod 运行状态？", choices: [
          ["kubelet", "运行在节点上的代理。"], ["调度器", "调度器为 Pod 选择节点。"], ["API 服务", "提供集群 API。"], ["etcd", "保存集群数据。"],
        ], answer: 0 },
      ] },
    ] },
  ] satisfies Course[],
}));

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const key1 = "linux/disk/space";
const key2 = "linux/disk/mount";
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  localStorage.removeItem(STORAGE_KEY);
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  localStorage.removeItem(STORAGE_KEY);
  vi.unstubAllGlobals();
});
const render = () => act(async () => root.render(<Academy />));
async function reopen() {
  await act(async () => root.unmount());
  root = createRoot(host);
  await render();
}
function button(name: string) {
  const b = [...host.querySelectorAll("button")].find((item) => (item.getAttribute("aria-label") ?? item.textContent.trim()) === name);
  if (!b) throw Error(`Missing button ${name}`);
  return b;
}
const click = (el: HTMLElement) => act(async () => el.click());
const press = (name: string) => click(button(name));
function choice(text: string) {
  const b = [...host.querySelectorAll<HTMLButtonElement>(".oa-choices button")].find((item) => item.lastElementChild?.textContent === text);
  if (!b) throw Error(`Missing choice ${text}`);
  return b;
}
const heading = () => host.querySelector("h1")?.textContent;
async function query(value: string) {
  const input = host.querySelector<HTMLInputElement>('input[type="search"]')!;
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  await act(async () => { setter.call(input, value); input.dispatchEvent(new Event("input", { bubbles: true })); });
}

it("locks one attempt, identifies both answers in shuffled order and explains only the current question", async () => {
  await render();
  await press("练习小关：文件系统");
  expect(document.activeElement?.textContent).toBe(heading());
  expect(host.textContent).toContain("选命令");
  expect(host.textContent).not.toContain("统计目录用量，不显示");
  expect(host.textContent).not.toContain("下一题");
  const wrong = choice("du -sh /tmp");
  const right = choice("df -h");
  const wrongLetter = wrong.firstElementChild!.textContent;
  const rightLetter = right.firstElementChild!.textContent;
  await act(async () => { wrong.click(); right.click(); });
  expect(host.textContent).toContain(`你选了 ${wrongLetter}，正确答案是 ${rightLetter}`);
  expect(document.activeElement?.textContent).toContain("答错了");
  expect(wrong.closest("li")?.textContent).toContain("你的选择");
  expect(right.closest("li")?.textContent).toContain("正确选项");
  expect(host.querySelectorAll(".oa-choices button:disabled")).toHaveLength(4);
  for (const why of ["统计目录用量，不显示文件系统剩余空间。", "显示文件系统容量和可用空间。", "只显示工作目录。", "显示运行时间与平均负载。"]) {
    expect(host.querySelector(".oa-choices")?.textContent).toContain(why);
  }
  expect(host.textContent).not.toContain("该挂载点使用率最高");
  expect(loadProgress().answered[key1]).toEqual({ attempts: 1, correct: 0, lastCorrect: false });
  await press("下一题");
  expect(host.querySelector("pre")?.textContent).toBe("/srv 92%\n/var 18%");
  expect(host.textContent).not.toContain("正确选项");
  await click(choice("/srv"));
  expect(host.textContent).toContain("答对了");
  await press("查看结算");
  expect(heading()).toBe("小关结算");
  expect(host.textContent).toContain("本次作答 2 题，答对 1 题");
  expect(loadProgress().resume).toBeNull();
  await press("重练本关");
  expect(choice("du -sh /tmp").disabled).toBe(false);
});

it("persists an independent lesson bookmark and lets a reopened mistake be corrected without losing other progress", async () => {
  const other = "extra/previous/topic";
  saveProgress(recordAnswer(loadProgress(), other, true));
  await render();
  await press("错题复习");
  expect(host.textContent).toContain("暂无待复习的错题");
  await press("返回课程目录");
  await press("练习小关：文件系统");
  await click(choice("uptime"));
  expect(loadProgress().resume).toBe(key2);
  await reopen();
  await press("错题复习");
  expect(host.textContent).not.toContain("df -h");
  await press("开始复习（1 题）");
  expect(host.textContent).not.toContain("显示文件系统容量和可用空间。");
  await click(choice("df -h"));
  await press("查看结算");
  expect(heading()).toBe("错题复习结算");
  await press("错题复习");
  expect(host.textContent).toContain("暂无待复习的错题");
  await press("返回课程目录");
  await press("继续上次");
  expect(heading()).toBe("哪一处挂载最接近用满？");
  expect(loadProgress()).toMatchObject({ resume: key2, answered: { [other]: { attempts: 1 }, [key1]: { attempts: 2, correct: 1, lastCorrect: true } } });
});

it("searches option text without spoiling practice; lookup returns only matching choices with contextual reasons", async () => {
  await render();
  await press("搜索与速查");
  expect(host.textContent).toContain("输入关键词开始检索");
  await query("DU -sh");
  expect(host.textContent).toContain("匹配到 1 个小关");
  expect(host.textContent).not.toContain("统计目录用量，不显示");
  await click(host.querySelectorAll<HTMLInputElement>('input[type="radio"]')[1]);
  const result = host.querySelector("article")!;
  expect(result.querySelector("dt")?.textContent).toContain("非本题答案 du -sh /tmp");
  expect(result.querySelector("dd")?.textContent).toBe("统计目录用量，不显示文件系统剩余空间。");
  expect(result.textContent).toContain("要看挂载的文件系统剩余空间");
  expect(result.textContent).not.toContain("df -h");
  await query("文件系统 df");
  expect(host.querySelector("dt")?.textContent).toContain("本题适用 df -h");
  await query("挂载最接近");
  expect(host.querySelectorAll("article dd")).toHaveLength(4);
  expect(host.querySelector("pre")?.textContent).toContain("/srv 92%");
  await query("不存在的长命令");
  expect(host.textContent).toContain("没有找到匹配内容");
  await click(host.querySelector<HTMLInputElement>('input[type="radio"]')!);
  await query("/srv");
  await press("从匹配题练起");
  expect(heading()).toBe("哪一处挂载最接近用满？");
});

it("opens any course and lesson, and exposes searchable component notes without requiring an answer", async () => {
  await render();
  await click([...host.querySelectorAll<HTMLButtonElement>('[aria-label="选择大关"] button')].find((b) => b.textContent?.includes("Kubernetes 组件"))!);
  expect(button("练习小关：存储").disabled).toBe(true);
  expect(host.textContent).toContain("暂无题目");
  const notes = [...host.querySelectorAll("summary")].find((s) => s.textContent === "先读懂：节点上的组件")!;
  await click(notes);
  expect(notes.parentElement?.hasAttribute("open")).toBe(true);
  expect(notes.parentElement?.textContent).toContain("kubelet 负责维持");
  await press("搜索与速查");
  await query("维持分配");
  expect(host.textContent).toContain("匹配到 1 个小关");
  await press("练习这个小关");
  expect(host.textContent).toContain("情境判断");
  expect(host.querySelector("summary")?.textContent).toBe("先读懂：节点上的组件");
  expect(host.querySelector("details a")?.getAttribute("href")).toContain("kubernetes.io/");
  expect(host.querySelectorAll(".oa-choices button:disabled")).toHaveLength(0);
});

it("practises three distinct questions without replacing the course bookmark", async () => {
  await render();
  await press("练习小关：文件系统");
  await press("返回课程目录");
  await press("练三题");
  const seen = new Set<string | null | undefined>();
  for (let i = 0; i < 3; i++) {
    seen.add(heading());
    await click(host.querySelector<HTMLButtonElement>(".oa-choices button")!);
    await press(i === 2 ? "查看结算" : "下一题");
  }
  expect(heading()).toBe("练三题结算");
  expect(seen.size).toBe(3);
  expect(loadProgress().resume).toBe(key1);
});

it("allows practice in memory and warns instead of overwriting unreadable saved data", async () => {
  localStorage.setItem(STORAGE_KEY, '{"version":99}');
  await render();
  await press("练习小关：文件系统");
  expect(host.querySelector('[role="alert"]')?.textContent).toContain("未能保存进度");
  await click(choice("df -h"));
  await press("下一题");
  expect(heading()).toBe("哪一处挂载最接近用满？");
  expect(localStorage.getItem(STORAGE_KEY)).toBe('{"version":99}');
});

it('browses practical rollback cards and distinguishes server preview from a real write', async () => {
  await render(); await press('命令手册');
  const input=host.querySelector<HTMLInputElement>('#oa-kubectl-query')!;
  const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!;
  await act(async()=>{set.call(input,'--to-revision=12');input.dispatchEvent(new Event('input',{bubbles:true}));});
  const effect=host.querySelectorAll<HTMLSelectElement>('.oa-command-filters select')[1];
  const select=async(value:string)=>act(async()=>{effect.value=value;effect.dispatchEvent(new Event('change',{bubbles:true}));});
  await select('preview'); expect(host.querySelectorAll('.oa-command-card')).toHaveLength(1);
  expect(host.querySelector('.oa-command-card code')?.textContent).toContain('--dry-run=server');
  await select('change'); expect(host.querySelectorAll('.oa-command-card')).toHaveLength(1);
  expect(host.querySelector('.oa-command-card code')?.textContent).not.toContain('--dry-run');
  await select('read'); expect(host.querySelectorAll('.oa-command-card')).toHaveLength(0);
  await press('清除筛选'); expect(host.querySelectorAll('.oa-command-card').length).toBeGreaterThan(40);
});

it('opens a selected product handbook and resets incompatible filters when changing products', async()=>{
  const old=window.location.href;
  try {
    history.replaceState(null,'','?view=commands&tool=mysql&q=SHOW%20REPLICA%20STATUS');
    await render(); expect(heading()).toBe('MySQL 命令手册');
    expect(host.querySelector('#oa-kubectl-query')).toHaveProperty('value','SHOW REPLICA STATUS');
    expect(host.querySelectorAll('.oa-command-card code').length).toBeGreaterThan(0);
    const select=host.querySelector<HTMLSelectElement>('#oa-product')!;
    await act(async()=>{ select.value='kafka';select.dispatchEvent(new Event('change',{bubbles:true})); });
    expect(heading()).toBe('Kafka 命令手册'); expect(host.querySelector('#oa-kubectl-query')).toHaveProperty('value','');
    expect(host.querySelector('.oa-command-card code')?.textContent).toMatch(/kafka/);
  } finally { history.replaceState(null,'',old); }
});


it('continues the first unpractised question in a partly completed lesson even after a different bookmark', async()=>{
  let p=recordAnswer(loadProgress(),key1,false);
  p={...p,resume:'k8s/node/agent'}; saveProgress(p);
  await render(); await click([...host.querySelectorAll<HTMLButtonElement>('[aria-label="选择大关"] button')].find(b=>b.textContent?.includes('Linux 入门'))!);
  expect(button('练习小关：文件系统').textContent).toBe('从第 2 题续练');
  await press('练习小关：文件系统');expect(heading()).toBe('哪一处挂载最接近用满？');
  expect(loadProgress().answered[key1].attempts).toBe(1);
});
