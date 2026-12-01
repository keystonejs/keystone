import type { AdminConfig } from '@keystone-6/core/types'
import { Heading } from '@keystar/ui/typography'

function WorkshopLogo() {
  return <Heading size="small">Workshop Admin</Heading>
}

export const components: AdminConfig['components'] = {
  Logo: WorkshopLogo,
}
