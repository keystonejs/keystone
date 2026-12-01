import { readPlayground } from '../../lib/read-playground.ts'
import PageClient from './page-client.tsx'

export const metadata = {
  title: 'KeystoneJS: The superpowered Node.js Headless CMS for developers',
  description:
    'Build faster and scale further with the programmable open source GraphQL API back-end for structured content projects.',
}

export default async function Page() {
  const code = await readPlayground('homepage', 'schema')
  return <PageClient code={code} />
}
