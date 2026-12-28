import { afterAll, beforeAll, test } from 'vitest'
import type { Browser, Page } from 'playwright'
import { expect } from 'playwright/test'
import { adminUITests, callGraphQL } from './utils.ts'

const gql = ([str]: TemplateStringsArray) => str

adminUITests('./tests/test-projects/basic', browserType => {
  let browser: Browser = undefined as any
  let page: Page = undefined as any

  beforeAll(async () => {
    browser = await browserType.launch()
    page = await browser.newPage({ locale: 'en-US' })
  })

  test('Creating related item does not submit main form', async () => {
    await page.goto('http://localhost:3000/tasks/create')
    await page.fill('label:has-text("Label")', 'Buy beer')
    await page.getByRole('button', { name: 'Actions for Assigned To' }).click()
    await page.getByText('Add person').click()
    await page.getByRole('textbox', { name: 'Name' }).fill('Geralt')
    await page.getByRole('button', { name: 'Add' }).click()
    await expect(page.getByRole('combobox', { name: 'Assigned To' })).toHaveValue('Geralt')
    expect(page.url()).toBe('http://localhost:3000/tasks/create')
  })

  test('selection is not removed when focusing and blurring relationship field', async () => {
    const result = await fetch('http://localhost:3000/api/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: gql`
          mutation {
            createTask(data: { label: "A task", assignedTo: { create: { name: "A user" } } }) {
              id
            }
          }
        `,
        variables: {},
      }),
    }).then(res => res.json())
    expect(result.errors).toBeUndefined()

    await page.goto(`http://localhost:3000/tasks/${result.data.createTask.id}`)
    await page.getByRole('combobox', { name: 'Assigned To' }).click()
    await page.getByRole('textbox', { name: 'Label' }).click()
    await expect(page.getByRole('combobox', { name: 'Assigned To' })).toHaveValue('A user')
    await expect(page.getByRole('button', { name: 'Save' })).toBeDisabled()
  })

  test('item actions are available after reselecting the original relationship', async () => {
    const reviewer = `Reviewer ${crypto.randomUUID()}`
    const { createTask } = await callGraphQL(
      gql`
        mutation ($name: String!) {
          createTask(data: { label: "Review", assignedTo: { create: { name: $name } } }) {
            id
          }
        }
      `,
      { name: reviewer }
    )
    await page.goto(`http://localhost:3000/tasks/${createTask.id}`)
    const assignee = page.getByRole('combobox', { name: 'Assigned To' })
    const complete = page.getByRole('button', { name: 'Complete', exact: true })
    const save = page.getByRole('button', { name: 'Save' })
    const reset = page.getByRole('button', { name: 'Reset' })

    await expect(assignee).toHaveValue(reviewer)
    await assignee.clear()
    await assignee.press('Tab')
    await expect(save).toBeEnabled()
    await expect(reset).toBeEnabled()
    await complete.click()
    const warning = page.getByRole('alertdialog', { name: 'Unsaved changes' })
    await expect(warning).toBeVisible()
    await warning.getByRole('button', { name: 'Dismiss' }).click()
    await expect(warning).toBeHidden()

    await assignee.click()
    await assignee.fill(reviewer)
    await page.getByText(reviewer, { exact: true }).click()
    await expect(save).toBeDisabled()
    await expect(reset).toBeDisabled()
    await complete.click()
    await expect(page.getByRole('checkbox', { name: 'Is Complete' })).toBeChecked()
    await expect(assignee).toHaveValue('')
    await expect(save).toBeDisabled()
    await expect(reset).toBeDisabled()
  })

  test('view related relationships on the item page filters the list view', async () => {
    const result = await fetch('http://localhost:3000/api/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: gql`
          mutation {
            createTask(data: { label: "My task", assignedTo: { create: { name: "My user" } } }) {
              id
              assignedTo {
                id
              }
            }
          }
        `,
        variables: {},
      }),
    }).then(res => res.json())
    expect(result.errors).toBeUndefined()

    await page.goto(`http://localhost:3000/people/${result.data.createTask.assignedTo.id}`)
    await page.getByRole('button', { name: 'Actions for Tasks' }).click()
    await page.getByText('View related').click()

    await page.waitForURL(
      new RegExp(encodeURI(`assignedTo_is_"${result.data.createTask.assignedTo.id}"`))
    )
    await page.getByText('My task').waitFor()
    await expect(page.getByText('A task')).toBeHidden()
  })

  test("the combobox having to paginate doesn't break the page", async () => {
    await callGraphQL(
      gql`
        mutation ($data: [PersonCreateInput!]!) {
          createPeople(data: $data) {
            id
          }
        }
      `,
      {
        data: [
          { name: 'User to pick' },
          ...Array.from({ length: 100 }, (_, i) => ({ name: `User ${i}` })),
        ],
      }
    )

    await page.goto(`http://localhost:3000/tasks/create`)
    await page.getByRole('textbox', { name: 'Label' }).fill('some task')
    await page.getByRole('combobox', { name: 'Assigned To' }).click()
    await page.getByRole('button', { name: 'Show suggestions Assigned To' }).click()
    await page.getByText('User to pick').click()
    await page.getByRole('button', { name: 'Create' }).click()
    await expect(page.getByText('Task created')).toBeVisible()
  })

  afterAll(async () => {
    await browser.close()
  })
})
