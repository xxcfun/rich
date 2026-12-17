import { test, expect } from '@playwright/test'
test('responsive dashboard and all routes', async ({ page }, info) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/')
  for (const width of [1440, 375, 320, 768, 844, 1200]) {
    await page.setViewportSize({ width, height: width === 844 ? 390 : 960 })
    for (const [path, target] of [
      ['home', '.hero'],
      ['trend', 'table'],
      ['history', 'article'],
      ['analysis', '.graph'],
      ['lab', 'select'],
    ]) {
      await page.goto('/#/' + path)
      await expect(page.locator(target).first()).toBeVisible()
      if (path === 'home' || path === 'analysis')
        await expect(page.locator('.graph svg').first()).toBeVisible()
      const extra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      expect.soft(extra, path + ' ' + width).toBe(0)
      if ([375, 1440].includes(width) && path === 'home')
        await page.screenshot({ path: info.outputPath(width + '.png') })
    }
  }
  expect(errors).toEqual([])
})
test('preview → demo → historical cutoff → red 08 → hit record', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/#/lab')
  await page.getByText('载入演示数据').click()
  await expect(page.locator('.notice')).toContainText('仅供测试')
  await page.getByLabel('统计区间', { exact: true }).click()
  await page.getByLabel('自定义期数').fill('3')
  await page.getByLabel('截止期号').fill('2000005')
  await page.getByText('应用区间').click()
  await expect(page.locator('.prize h2')).toContainText('2000005')
  await page.getByRole('button', { name: '更多', exact: true }).click()
  await page.locator('dialog a[href="#/analysis"]').click()
  await page.getByText('冷热明细').click()
  await page.locator('button.stats').nth(7).click()
  await expect(page.locator('dialog')).toContainText('33.33%')
  await expect(page.locator('dialog')).toContainText('当前遗漏2 期')
  await page.locator('dialog a').click()
  await expect(page.locator('article')).toHaveCount(1)
  await expect(page.locator('article')).toContainText('2000003')
  await page.locator('nav a[href="#/trend"]').click()
  await page.getByLabel('定位号码').selectOption({ label: '定位 08' })
  await expect(page.locator('tbody td.chosen').last()).toHaveText('2')
  await page.getByRole('button', { name: '蓝球' }).click()
  await expect(page.locator('thead th')).toHaveCount(17)
  await page.reload()
  await expect(page.locator('.notice')).toContainText('演示数据')
})
test('CSV and JSON import, conflict, export and switch libraries', async ({ page }) => {
  await page.goto('/#/lab')
  await page.getByText('切换到个人库导入').click()
  const input = page.locator('input[type=file]')
  for (const f of ['csv', 'json']) {
    await input.setInputFiles('docs/examples/ssq-demo.' + f)
    await expect(page.locator('.expanded')).toContainText(f === 'csv' ? '新增 6' : '跳过 6')
    await page.getByText('确认导入').click()
    if (f === 'csv') {
      await expect(page.locator('.hero')).toBeVisible()
      await page.goto('/#/lab')
    }
    await expect(page.locator('.expanded')).toHaveCount(0)
  }
  await page.reload()
  await expect(page.getByText('已存 6 期 · 版本 1')).toBeVisible()
  const download = page.waitForEvent('download')
  await page.getByText('导出 JSON').click()
  const artifact = await download
  await input.setInputFiles(
    await artifact.path().then(async (path) => ({
      name: 'backup.json',
      mimeType: 'application/json',
      buffer: await (await import('node:fs/promises')).readFile(path),
    })),
  )
  await expect(page.locator('.expanded')).toContainText('跳过 6')
  await input.setInputFiles({
    name: 'conflict.json',
    mimeType: 'application/json',
    buffer: Buffer.from(
      JSON.stringify([
        { issue: '2000001', date: '2000-01-02', redBalls: [1, 2, 3, 4, 5, 6], blueBall: 7 },
      ]),
    ),
  })
  await expect(page.locator('[role=alert]')).toContainText('ISSUE_CONFLICT')
  await expect(page.getByText('确认导入')).toBeDisabled()
  await page.getByText('取消').click()
  await page.getByText('新建数据集').click()
  await page.getByLabel('名称').fill('空白测试库')
  await page.getByRole('button', { name: '创建' }).click()
  await expect(page.getByText('已存 0 期 · 版本 0')).toBeVisible()
  await page.goto('/#/home')
  await expect(page.getByText('还没有开奖记录')).toBeVisible()
})
test('another tab committing an import invalidates a pending preview', async ({ context, page }) => {
  const other = await context.newPage()
  for (const tab of [page, other]) {
    await tab.goto('/#/lab')
    await tab.locator('select').first().selectOption('personal')
    await tab.locator('input[type=file]').setInputFiles('docs/examples/ssq-demo.csv')
    await expect(tab.getByText('确认导入')).toBeEnabled()
  }
  await other.getByText('确认导入').click()
  await expect(page.getByText('确认导入')).toBeDisabled()
  await expect(page.getByRole('alert')).toContainText('目标库已更新')
  await page.reload()
  await expect(page.getByText('已存 6 期 · 版本 1')).toBeVisible()
})
test('custom dates, saved filters, window transitions and gap warnings', async ({ page }) => {
  await page.goto('/#/lab')
  await page.getByText('载入演示数据').click()
  await page.getByLabel('统计区间', { exact: true }).click()
  await page.getByLabel('区间方式').selectOption({ label: '日期区间' })
  await page.getByLabel('起始日期').fill('2000-01-06')
  await page.getByLabel('截止日期').fill('2000-01-11')
  await page.getByText('应用区间').click()
  await expect(page.locator('.scope')).toContainText('2000003 – 2000005')
  await page.goto('/#/history')
  await page.getByLabel('查询起始').fill('2000002')
  await page.getByLabel('查询截止').fill('2000004')
  await expect(page.locator('article')).toHaveCount(3)
  await page.goto('/#/home')
  await page.goBack()
  await expect(page.locator('article')).toHaveCount(3)
  await page.goto('/#/lab')
  await page.locator('select').first().selectOption('personal')
  await page.locator('input[type=file]').setInputFiles({
    name: 'gaps.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(
      'issue,date,red1,red2,red3,red4,red5,red6,blueBall\n2000001,2000-01-02,1,2,4,7,9,11,3\n2000003,2000-01-06,2,3,5,6,7,8,9',
    ),
  })
  await expect(page.getByText('确认导入')).toBeDisabled()
  await page.getByRole('checkbox').check()
  await page.getByText('确认导入').click()
  await expect(page.locator('.hero')).toBeVisible()
  await expect(page.locator('.warning')).toContainText('疑似缺期')
  await expect(page.locator('.graph svg')).toBeVisible()
})
