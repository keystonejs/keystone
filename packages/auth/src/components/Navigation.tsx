import { useMemo } from 'react'

import { ActionButton } from '@keystar/ui/button'
import { Divider } from '@keystar/ui/layout'
import { TooltipTrigger, Tooltip } from '@keystar/ui/tooltip'
import { Text } from '@keystar/ui/typography'

import {
  useApolloClient,
  useQuery,
  useMutation,
  gql,
  type TypedDocumentNode,
} from '@keystone-6/core/admin-ui/apollo'
import {
  DeveloperResourcesMenu,
  NavList,
  NavContainer,
  NavFooter,
  NavItem,
  getHrefFromList,
} from '@keystone-6/core/admin-ui/components'
import type { NavigationProps } from '@keystone-6/core/admin-ui/components'
import { useNavigate } from '@keystar/ui/router'

export default ({ labelField }: { labelField: string }) =>
  (props: NavigationProps) => <Navigation labelField={labelField} {...props} />

function Navigation({
  labelField,
  lists,
}: {
  labelField: string
} & NavigationProps) {
  const { data } = useQuery<{
    authenticatedItem: null | {
      label: string
    }
  }>(
    useMemo(
      () => gql`
    query KsAuthFetchSession {
      authenticatedItem {
        label: ${labelField}
      }
    }
  `,
      [labelField]
    )
  )

  return (
    <NavContainer>
      <NavList>
        <NavItem href="/">Dashboard</NavItem>
        <Divider />
        {lists.map(list => (
          <NavItem key={list.key} href={getHrefFromList(list)}>
            {list.label}
          </NavItem>
        ))}
      </NavList>

      <NavFooter>
        {data?.authenticatedItem && <SignoutButton authItemLabel={data.authenticatedItem.label} />}
        <DeveloperResourcesMenu />
      </NavFooter>
    </NavContainer>
  )
}

const END_SESSION = gql`
  mutation KsAuthEndSession {
    endSession
  }
` as TypedDocumentNode<{ endSession: boolean }>

function SignoutButton({ authItemLabel }: { authItemLabel: string }) {
  const navigate = useNavigate()
  const client = useApolloClient()
  const [endSession] = useMutation(END_SESSION)

  const onPress = async () => {
    try {
      const { data } = await endSession()
      if (data?.endSession) {
        // Clear the Apollo cache before navigating so that data loaded for
        // the signed-out user (identity, counts, previously viewed items)
        // is not retained in this tab for the next person who uses it,
        // whether they press Back or sign in as a different user.
        await client.clearStore()
        navigate('/signin')
      }
    } catch (e) {
      console.error(e)
    }
  }

  return (
    <TooltipTrigger>
      <ActionButton onPress={onPress}>Sign out</ActionButton>
      <Tooltip>
        <Text>
          Signed in as <strong>{authItemLabel}</strong>
        </Text>
      </Tooltip>
    </TooltipTrigger>
  )
}
