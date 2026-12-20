import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest'
import type { Browser, Page } from 'playwright'

import { adminUITests, deleteAllData, generateDataArray, makeGqlRequest } from './utils.ts'

adminUITests('./tests/test-projects/crud-notifications', browserType => {
  let browser: Browser = undefined as any
  let page: Page = undefined as any

  beforeAll(async () => {
    browser = await browserType.launch()
    page = await browser.newPage()
  })
  beforeEach(async () => {
    // Drop the database
    await deleteAllData('./tests/test-projects/crud-notifications')
  })

  test('Complete deletion success, only shows the successful deletion prompt', async () => {
    // hack for gql syntax highlighting
    const gql = String.raw
    const query = gql`
      mutation CreateTaskItem {
        createTask(data: { label: "you can delete me" }) {
          id
          label
        }
      }
    `
    await makeGqlRequest(query)
    await page.goto('http://localhost:3000/tasks')
    await page.getByRole('checkbox', { name: 'Select you can delete me' }).click()
    await page.getByRole('button', { name: 'Delete' }).click()
    await page.getByRole('button', { name: 'Yes, delete' }).click()
    const alertDialog = page.locator('[role=alertdialog][aria-modal=false]')
    await alertDialog.waitFor()
    expect(await alertDialog.innerText()).toBe('Deleted 1 task.')
  })

  test('Complete deletion failure, only shows the successful failure prompt', async () => {
    // hack for gql syntax highlighting
    const gql = String.raw
    const query = gql`
      mutation CreateTaskItem {
        createTask(data: { label: "do not delete" }) {
          id
          label
        }
      }
    `
    await makeGqlRequest(query)
    await page.goto('http://localhost:3000/tasks')
    await page.getByRole('checkbox', { name: 'Select do not delete' }).click()
    await page.getByRole('button', { name: 'Delete' }).click()
    await page.getByRole('button', { name: 'Yes, delete' }).click()
    const alertDialog = page.locator('[role=alertdialog][aria-modal=false]')
    await alertDialog.waitFor()
    expect(await alertDialog.innerText()).toBe('Unable to delete 1 task.\nDetails')
  })

  test('Partial deletion failure', async () => {
    // hack for gql syntax highlighting
    const gql = String.raw
    const query = gql`
      mutation CreateTaskItems($data: [TaskCreateInput!]!) {
        createTasks(data: $data) {
          id
          label
        }
      }
    `
    const variables = {
      data: Array.from(Array(75).keys()).map(key => {
        if (key >= 50) {
          return {
            label: `delete me ${key - 50}`,
          }
        } else {
          return {
            label: `do not delete ${key}`,
          }
        }
      }),
    }
    await makeGqlRequest(query, variables)
    await page.goto('http://localhost:3000/tasks?sortBy=label&page=1')
    await page.getByRole('checkbox', { name: 'Select All' }).click()
    await page.getByRole('button', { name: 'Delete' }).click()
    await page.getByRole('button', { name: 'Yes, delete' }).click()
    const alertDialog = page.locator('[role=alertdialog][aria-modal=false]')
    await alertDialog.waitFor()

    expect(await alertDialog.innerText()).toBe('Unable to delete 25 tasks.\nDetails')

    await alertDialog.getByRole('button', { name: 'Close' }).click()
    await page
      .locator('[role=alertdialog][aria-modal=false]:has-text("Deleted 25 tasks.")')
      .waitFor()
  })

  test.each(['Select task 00', 'Select All'])(
    'List actions ignore the previous page after %s',
    async selection => {
      // hack for gql syntax highlighting
      const gql = String.raw
      await makeGqlRequest(
        gql`
          mutation CreateTaskItems($data: [TaskCreateInput!]!) {
            createTasks(data: $data) {
              id
            }
          }
        `,
        {
          data: generateDataArray(key => ({ label: `task ${String(key).padStart(2, '0')}` }), 55),
        }
      )
      await page.goto('http://localhost:3000/tasks?sortBy=label&page=1&pageSize=50')
      await page.getByRole('checkbox', { name: 'Select task 00' }).waitFor()
      await page.getByRole('checkbox', { name: selection }).click()
      const complete = page.getByRole('button', { name: 'Complete' })
      await complete.waitFor()

      await page.getByRole('button', { name: 'Next page' }).click()
      await page.getByRole('checkbox', { name: 'Select task 50' }).waitFor()
      await complete.waitFor({ state: 'detached', timeout: 5000 })

      const header = page.getByRole('checkbox', { name: 'Select All', checked: false })
      expect(await header.count()).toBe(1)
      await page.getByRole('checkbox', { name: 'Select task 50' }).click()
      await complete.click()
      expect(await page.getByRole('alertdialog').innerText()).toContain('Complete 1 task')
      await page.getByRole('button', { name: 'Yes, complete 1 task' }).click()
      const alertDialog = page.locator('[role=alertdialog][aria-modal=false]')
      await alertDialog.waitFor()
      expect(await alertDialog.innerText()).toBe('Completed 1 task')

      const data = await makeGqlRequest(gql`
        query {
          tasks(where: { isComplete: { equals: true } }) {
            label
          }
        }
      `)
      expect(data.tasks).toEqual([{ label: 'task 50' }])
    }
  )

  afterAll(async () => {
    await browser.close()
  })
})
