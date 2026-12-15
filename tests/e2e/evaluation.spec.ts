import { test, expect } from '@playwright/test'
test('batch selection persists one lock, exports holdout and gates prospective results', async ({
  page,
}, info) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/#/lab')
  await page.getByText('自动评估与样本外验证').click()
  await expect(page.getByText('当前表单 · 24 组配置', { exact: false })).toBeVisible()
  await expect(page.getByLabel('项目前瞻样本进度')).toHaveAttribute('max', '200')
  await page.getByText('主方案登记信息').click()
  const registration = page.waitForEvent('download')
  await page.getByText('下载登记文件').click()
  expect(await (await registration).failure()).toBeNull()
  await page.getByText('主方案登记信息').click()
  await page.getByLabel('每段期数').fill('10')
  await page.getByLabel('测试期数').fill('20')
  await page.getByLabel('随机对照轮数').fill('100')
  await page.getByText('运行自动评估').click()
  await expect(page.getByText('已完成并保存')).toBeVisible({ timeout: 20000 })
  await expect(page.locator('.evaluation tbody tr')).toHaveCount(24)
  await page.screenshot({ path: info.outputPath('batch.png') })
  for (const width of [320, 375, 768, 1440]) {
    await page.setViewportSize({ width, height: 850 })
    expect.soft(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0)
  }
  for (const label of ['导出 JSON', '逐期 CSV']) {
    const download = page.waitForEvent('download')
    await page.getByText(label).click()
    expect(await (await download).failure()).toBeNull()
  }
  await page.getByText('运行自动评估').click()
  await expect(page.getByText('已读取冻结报告')).toBeVisible()
  await expect(page.getByText('查看报告')).toHaveCount(1)
  await page.getByLabel('验证方式').selectOption('future')
  await page.getByText('选模并锁定前瞻方案').click()
  await expect(page.getByText('已收集 0 / 20', { exact: false })).toBeVisible()
  await expect(page.getByText('测试均值')).toHaveCount(0)
  await page.reload()
  await expect(page.getByText('收齐前不计算测试成绩', { exact: false })).toBeVisible()
  expect(errors).toEqual([])
})
