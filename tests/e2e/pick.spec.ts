import { expect, test } from '@playwright/test'

test('generate and lock a candidate from the homepage', async ({ page }) => {
  await page.goto('/#/home')
  await page.getByRole('link', { name: /下一期选号/ }).click()
  await expect(page.getByText(/本地数据截至/)).toBeVisible()
  await page.getByLabel('候选注数').selectOption('1')
  await page.getByRole('button', { name: '生成候选' }).click()
  await expect(page.getByLabel('确认目标期号')).toHaveValue(/^\d{7}$/)
  await page.getByRole('button', { name: '锁定记录' }).click()
  await expect(page.getByText(/已锁定。目标期/)).toBeVisible()
  await page.reload()
  await expect(page.getByText(/期 · 等待开奖入库/)).toBeVisible()
})
