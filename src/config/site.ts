export function resolvePublicOrigin(value = process.env.PUBLIC_SITE_URL): string | undefined {
  if (!value) return undefined;
  const url = new URL(value);
  if (url.protocol !== 'https:') throw new Error('PUBLIC_SITE_URL must use HTTPS');
  return url.toString().replace(/\/$/, '');
}

export function absoluteSiteUrl(pathname: string, origin: string): string {
  const base = `${origin.replace(/\/$/, '')}/`;
  return new URL(pathname.replace(/^\//, ''), base).toString();
}

export const SITE = {
  name: 'AI-Native',
  description:
    '面向 AI 产品经理与业务转型者的极简 AI 热词工作台：3 分钟听懂核心热词，理清 8 步认知链路与产品落地边界。',
  promise: '从听懂 AI 热词，到能够判断业务场景并建立可落地的 8 步 AI 产品认知体系。',
  locale: 'zh_CN',
  repositoryUrl: 'https://github.com/a916791360/AI-Native',
  publicOrigin: resolvePublicOrigin(),
} as const;
