import {
  getHrefFromList,
  NavContainer,
  NavItem,
  NavList,
  type NavigationProps,
} from '@keystone-6/core/admin-ui/components'
import type { AdminConfig } from '@keystone-6/core/types'
import { Divider } from '@keystar/ui/layout'

function CustomNavigation({ lists }: NavigationProps) {
  return (
    <NavContainer>
      <NavList>
        <NavItem href="/">Dashboard</NavItem>
        <NavItem href="/workshop">Workshop</NavItem>
        <Divider />
        {lists.map(list => (
          <NavItem key={list.key} href={getHrefFromList(list)}>
            {list.label}
          </NavItem>
        ))}
      </NavList>
    </NavContainer>
  )
}

export const components: AdminConfig['components'] = {
  Navigation: CustomNavigation,
}
