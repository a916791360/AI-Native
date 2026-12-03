/**
 * 板块名册 —— 全站唯一的「一个板块一个名字」事实源。
 *
 * 极简双板块架构：
 *   1. 知识库（/）      —— 打开即直达的热词工作台（默认聚焦核心热词，搜索穿透全库兜底）
 *   2. 认知链路（/map/）—— 8 步因果演化轻量工作台（模型缺什么、每一层补什么）
 */

export type SectionId = 'knowledge' | 'map';

export interface Section {
  id: SectionId;
  href: string;
  /** 导航里显示的名字 */
  navLabel: string;
  /** 页面标题与 H1 用的名字 */
  pageTitle: string;
  /** 一句话说清这个板块解决什么 */
  purpose: string;
  /** 读者带着什么问题来找这个板块 */
  question: string;
  /** 是否精确匹配当前路径 */
  exact: boolean;
}

export const SECTIONS: readonly Section[] = [
  {
    id: 'knowledge',
    href: '/',
    navLabel: '知识库',
    pageTitle: 'AI 热词知识库',
    purpose: '默认聚焦当下高频 AI 核心热词，搜索穿透全库兜底，3 分钟建立体系认知。',
    question: '我听到一个很火的词，想立刻搞懂它',
    exact: true,
  },
  {
    id: 'map',
    href: '/map/',
    navLabel: '认知链路',
    pageTitle: 'AI 认知链路',
    purpose: '模型缺什么、每一层补什么——8 步因果路径，点词即看，不跳丢上下文。',
    question: '我想把这些热词连成完整体系',
    exact: false,
  },
] as const;

export const sectionById = (id: SectionId): Section => {
  const section = SECTIONS.find((candidate) => candidate.id === id);
  if (!section) throw new Error(`未知板块：${id}`);
  return section;
};

export const PRIMARY_NAVIGATION = SECTIONS.map(({ href, navLabel, exact }) => ({
  href,
  label: navLabel,
  exact,
}));
