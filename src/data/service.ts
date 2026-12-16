import { archiveSet, dltSet, archives } from './archive'
import { preview } from './codec'
import type { Game } from '../domain'

import { gameApi, hasService } from './api'

export { hasService }
export const fallback = new Set<Game>()
export async function loadArchives() {
  if (!hasService) return
  await Promise.all(
    [archiveSet, dltSet].map(async (meta) => {
      const game = meta.game
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 6000)
      try {
        const res = await fetch(gameApi(game) + '/archive.csv', { signal: controller.signal })
        if (!res.ok) throw Error('读取失败')
        const data = preview(await res.text(), 'csv', [], meta.id, 0, game)
        const rows = archives[game]
        if (
          data.errors.length ||
          data.warnings.length ||
          data.skipped ||
          data.added.length < rows.length ||
          rows.some((r, i) => JSON.stringify(r) !== JSON.stringify(data.added[i]))
        )
          throw Error('历史记录冲突')
        rows.push(...data.added.slice(rows.length))
        meta.revision = Number(rows.at(-1)!.issue)
        meta.updatedAt = rows.at(-1)!.date
        void import('./strategies')
          .then(({ forecasts }) => forecasts(meta, rows))
          .catch((err) => console.warn('开奖核对失败', err))
      } catch {
        fallback.add(game)
      } finally {
        clearTimeout(timer)
      }
    }),
  )
}
