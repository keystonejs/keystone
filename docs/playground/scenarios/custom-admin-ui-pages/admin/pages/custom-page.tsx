import { PageContainer } from '@keystone-6/core/admin-ui/components'
import { Heading, Text } from '@keystar/ui/typography'

export default function CustomPage() {
  return (
    <PageContainer header={<Heading type="h3">Workshop guide</Heading>}>
      <Text>Use the Tasks list to track what needs to be ready before the workshop.</Text>
    </PageContainer>
  )
}
