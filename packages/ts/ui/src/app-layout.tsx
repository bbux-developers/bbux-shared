import type { LucideIcon } from 'lucide-react';
import { cloneElement, type ReactElement, type ReactNode } from 'react';
import { cn } from './cn';
import { useKeyShortcuts } from './shortcuts';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarInset,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarRail,
  SidebarTrigger,
  useSidebar,
} from './sidebar';

function SidebarShortcut() {
  const { toggleSidebar } = useSidebar();
  useKeyShortcuts(
    { 'mod+/': toggleSidebar },
    { anyModal: true, whileTyping: true, whileOverlay: true },
  );
  return null;
}

/** The frame every app sits in: the side menu, the top row and the page. */
export function AppLayout({
  brand,
  nav,
  footer,
  footerClassName,
  header,
  banner,
  phoneNav,
  className,
  children,
}: {
  brand: ReactNode;
  nav: ReactNode;
  footer?: ReactNode;
  footerClassName?: string;
  header: ReactNode;
  /** Sits above everything, outside the page. */
  banner?: ReactNode;
  /** The phone's own menu, under the page. `false` while it is hidden; leave it
   *  out to open the side menu from the top row instead. */
  phoneNav?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <SidebarProvider className={cn('h-svh overflow-hidden', className)}>
      <SidebarShortcut />
      {banner}
      <Sidebar collapsible="icon">
        <SidebarHeader>{brand}</SidebarHeader>
        <SidebarContent>{nav}</SidebarContent>
        {footer ? <SidebarFooter className={footerClassName}>{footer}</SidebarFooter> : null}
        <SidebarRail />
      </Sidebar>
      <SidebarInset className="group/page min-w-0 overflow-hidden">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          <header className="flex h-12 shrink-0 items-center gap-2 px-4">
            <SidebarTrigger
              className={cn('-ml-1', phoneNav !== undefined && 'max-md:hidden')}
            />
            {header}
          </header>
          {children}
          {phoneNav}
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
}

/** One page in the side menu. The icon is the theme's colour on the open page and faded on the rest. */
export function NavItem({
  link,
  label,
  icon: Icon,
  isActive,
  count,
  trailing,
}: {
  /** The router's link, without children: `<NavLink to="/work" />`. */
  link: ReactElement;
  label: string;
  icon: LucideIcon;
  isActive: boolean;
  count?: ReactNode;
  trailing?: ReactNode;
}) {
  return (
    <SidebarMenuItem>
      <SidebarMenuButton asChild isActive={isActive} tooltip={label}>
        {cloneElement(
          link,
          undefined,
          <Icon
            className={isActive ? 'text-primary' : 'text-sidebar-foreground opacity-30'}
            aria-hidden
          />,
          <span>{label}</span>,
          trailing,
        )}
      </SidebarMenuButton>
      {count ? <SidebarMenuBadge>{count}</SidebarMenuBadge> : null}
    </SidebarMenuItem>
  );
}
