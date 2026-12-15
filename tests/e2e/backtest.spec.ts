import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
test('archive, report, downloads and deterministic replay', async ({ page }, info) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/')
  await expect(page.locator('.notice')).toContainText('历史库')
  await page.getByText('历史回测').click()
  await page.getByText('全部可回测期').click()
  await expect(page.getByLabel('目标起始期')).toHaveValue('2003031')
  await page.getByText('最近 100 期').click()
  await page.getByText('开始回测').click()
  await expect(page.getByText('已保存快照与报告')).toBeVisible({ timeout: 15000 })
  await page.screenshot({ path: info.outputPath('report.png') })
  for (const format of ['JSON', 'CSV']) {
    const download = page.waitForEvent('download')
    await page
      .getByText(format + ' ', { exact: false })
      .first()
      .click()
    const file = await readFile(await (await download).path(), 'utf8')
    if (format === 'JSON') {
      const data = JSON.parse(file)
      expect(data.result.total).toBe(100)
      console.log(
        '100 draws',
        data.run.config,
        data.result.strategy.red,
        data.result.control.red,
        data.result.low,
        data.result.high,
      )
    } else expect(file.split('\n').length).toBe(101)
  }
  await page.reload()
  await page.getByText('查看报告').click()
  await page.getByText('重放验证').click()
  await expect(page.getByText('重放成功', { exact: false })).toBeVisible({ timeout: 15000 })
  for (const width of [375, 320, 768]) {
    await page.setViewportSize({ width, height: 800 })
    expect.soft(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0)
  }
  expect(errors).toEqual([])
})
test('cancel a long run and keep incomplete results out of reports', async ({ page }) => {
  await page.goto('/#/lab/backtest')
  await page.getByLabel('随机对照轮数').fill('10000')
  await page.getByText('开始回测').click()
  await page.getByText('取消任务').click()
  await expect(page.getByText('重新运行')).toBeVisible()
  await expect(page.getByText('查看报告')).toHaveCount(0)
})
