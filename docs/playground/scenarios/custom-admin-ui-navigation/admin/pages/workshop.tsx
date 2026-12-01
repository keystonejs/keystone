import { PageContainer } from '@keystone-6/core/admin-ui/components'
import { Heading, Text } from '@keystar/ui/typography'

export default function WorkshopPage() {
  return (
    <PageContainer header={<Heading type="h3">Workshop</Heading>}>
      <Text>Find preparations for the workshop in the Tasks list.</Text>
    </PageContainer>
  )
}
