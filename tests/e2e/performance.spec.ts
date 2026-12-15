import { test, expect } from '@playwright/test'
import sample from '../../docs/examples/ssq-demo.json' with { type: 'json' }
test('5000 records and 20 window changes', async ({ page, browser }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  const data = Array.from({ length: 5000 }, (_, i) => {
    const year = 1990 + Math.floor(i / 200),
      seq = (i % 200) + 1
    return {
      ...sample[i % 6],
      issue: String(year * 1000 + seq),
      date: new Date(Date.UTC(year, 0, seq)).toISOString().slice(0, 10),
    }
  })
  await page.goto('/#/lab')
  await page.getByText('切换到个人库导入').click()
  await page.locator('input[type=file]').setInputFiles({
    name: 'big.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(data)),
  })
  await page.getByText('确认导入').click()
  await expect(page.locator('.graph svg')).toBeVisible()
  const samples: number[] = []
  const range = page.getByLabel('统计区间', { exact: true })
  for (let i = 0; i < 20; i++) {
    await range.click()
    const count = [10, 100, 500, 5000][i % 4]
    await page.getByLabel('自定义期数').fill(String(count))
    const time = await page.evaluate(async () => {
      const start = performance.now()
      document.querySelector<HTMLButtonElement>('dialog form button.primary')!.click()
      await new Promise<void>((resolve) => {
        const probe = () => {
          if (document.querySelector('.graph svg')) resolve()
          else requestAnimationFrame(probe)
        }
        requestAnimationFrame(probe)
      })
      return Math.round(performance.now() - start)
    })
    samples.push(time)
    await expect(page.locator('.legend')).toContainText(count + ' 期')
  }
  const p95 = [...samples].sort((a, b) => a - b)[18]
  console.log('Chrome', browser.version(), 'window ms', samples.join(','), 'P95', p95)
  expect(p95).toBeLessThanOrEqual(500)
  await range.click()
  await page.getByLabel('自定义期数').fill('4999')
  await page.evaluate(async () => {
    document.querySelector<HTMLButtonElement>('dialog button.primary')!.click()
    await new Promise<void>((resolve) => queueMicrotask(resolve))
    document.querySelector<HTMLButtonElement>('section[role=status] button')?.click()
  })
  await expect(page.getByText('重试')).toBeVisible({ timeout: 1000 })
  await range.click()
  await page.getByLabel('自定义期数').fill('30')
  await page.getByText('应用区间').click()
  await expect(page.locator('.legend')).toContainText('30 期')
  expect(errors).toEqual([])
})
