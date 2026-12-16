import type { Game, Draw } from '../domain'
type Sides<T> = { front: T; back: T }
type Historical = {
  name: string
  mean: number
  gain: number
  adjusted: number
  hits: number[]
  spread: number
}
type Outcome = { date: string; eligible: boolean } & Partial<Sides<Record<string, number>>>
type RecordEntry = { cutoff: string; created: string; target: string | null; outcome: Outcome | null }
export type Lock = { name: string; front: number[]; back: number[] }
interface Archive {
  game: Game
  total: number
  latest: Draw
  hash: string
  error?: string
}
type Diagnosis = Sides<string[]> & { alerts: number; cutoff: string; count: number }
export interface Overview {
  diagnosis?: Diagnosis | null
  archives: Archive[]
  tasks: {
    id: number
    task: string
    state: string
    started: string
    finished: string | null
    detail: string
  }[]
  periods: string[]
  warnings: string[]
  features: Sides<{ feature: string; delta: number }[]>
  featureCutoff: string | null
  nextCheck: string | null
  active: number | null
  training: { status: string; label: string; percent: number }
  versions: number
  history:
    null | ({ issues: string[]; hash: string } & Sides<{ expected: number; models: Historical[] }>)
  forward: { count: number; pending: number; excluded: number; records: RecordEntry[] } & Sides<
    { name: string; mean: number; recent: number; last100: number }[]
  >
  created: string
}
export interface Brief {
  diagnosis?: Diagnosis | null
  period: string
  created: string
  archive: Archive
  draws: Draw[]
  warnings: string[]
  locked: number
  evaluated: number
  excluded: number
  test: string[]
  history: Partial<Sides<{ name: string; mean: number; expected: number; significant: number }>>
  scores: Sides<{ name: string; mean: number }[]>
}
export async function read<T>(url: string): Promise<T> {
  const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(12000) })
  if (!response.ok) throw Error('读取失败')
  return response.json()
}
export function downloadBrief(b: Brief, gameName: string, front: string, back: string) {
  const kind = b.period.length === 10 ? '日报' : '月报'
  const lines = [
    '# ' + gameName + '研究' + kind + ' · ' + b.period,
    '生成于 ' + b.created.slice(0, 19).replace('T', ' ') + ' 北京时间',
    '本地档案截至 ' + b.archive.latest.issue + ' 期，共 ' + b.archive.total + ' 期。',
    ...b.warnings,
    '## 期间开奖与前瞻核验',
    '开奖 ' +
      b.draws.length +
      ' 期，登记 ' +
      b.locked +
      ' 组，有效核验 ' +
      b.evaluated +
      ' 期，排除 ' +
      b.excluded +
      ' 期。',
    ...b.draws.map((d) =>
      [d.date, d.issue, d.redBalls.join(' '), '+', d.blueBall, d.blueBall2 ?? ''].join(' '),
    ),
    ...(b.evaluated ? [] : ['本期没有合格前瞻样本。']),
    ...(['front', 'back'] as const).flatMap((k) =>
      b.scores[k].map(
        (m) => (k === 'front' ? front : back) + ' ' + m.name + ' 期均命中 ' + m.mean.toFixed(3),
      ),
    ),
    '## 历史复验参考',
    b.test.length ? '历史区间 ' + b.test.join('–') : '等待历史报告',
    ...(['front', 'back'] as const).map((k) => {
      const row = b.history[k]
      return row
        ? (k === 'front' ? front : back) +
            '最高均值 ' +
            row.name +
            ' ' +
            row.mean.toFixed(3) +
            '，随机期望 ' +
            row.expected.toFixed(3) +
            '，校正后显著 ' +
            row.significant +
            ' 项。'
        : ''
    }),
    ...(b.diagnosis
      ? [
          '## 截至 ' + b.diagnosis.cutoff + ' 期的研究诊断',
          '### ' + front,
          ...b.diagnosis.front,
          '### ' + back,
          ...b.diagnosis.back,
        ]
      : []),
    '历史表现不能证明未来优势。',
    '数据 SHA-256 ' + b.archive.hash,
  ]
  const link = document.createElement('a')
  link.href = URL.createObjectURL(
    new Blob([lines.join('\n\n') + '\n'], { type: 'text/markdown;charset=utf-8' }),
  )
  link.download = b.archive.game + '-' + b.period + '.md'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}
