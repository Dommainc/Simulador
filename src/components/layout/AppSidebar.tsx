import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { NavLink } from '@/components/NavLink';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from '@/components/ui/sidebar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { ClipboardList, PlusCircle, User, LogOut, ChevronUp, ShieldCheck, Users, Map, ClipboardCheck } from 'lucide-react';
import dommaLogo from '@/assets/logo_branca.png';
import { escopoDeSimulacoes, podeAcessarPainel, podeVerMapa } from '@/lib/permissoes';

const menuItems = [
  {
    title: 'Nova Simulação',
    url: '/dashboard/nova-simulacao',
    icon: PlusCircle,
  },
  {
    title: 'Meus Registros',
    url: '/dashboard',
    icon: ClipboardList,
  },
  {
    title: 'Mapa de Disponibilidade',
    url: '/dashboard/mapa-disponibilidade',
    icon: Map,
  },
];

export function AppSidebar() {
  const { state } = useSidebar();
  const collapsed = state === 'collapsed';
  const location = useLocation();
  const navigate = useNavigate();
  const { profile, signOut, can, podeAprovar } = useAuth();
  const canCreateSimulation = can('simulacoes.criar_livre');
  // Meu Time é de quem acompanha um time sem ver todas as simulações — quem vê
  // todas acompanha pela aba Simulações do painel.
  const acompanhaTime = can('times.ver') && escopoDeSimulacoes(can) === 'time';

  const handleSignOut = async () => {
    await signOut();
    navigate('/login');
  };

  const getInitials = (name: string) => {
    return name
      .split(' ')
      .map((n) => n[0])
      .join('')
      .substring(0, 2)
      .toUpperCase();
  };

  return (
    <Sidebar collapsible="icon" className="border-r border-sidebar-border">
      <SidebarHeader className="border-b border-sidebar-border p-4 group-data-[collapsible=icon]:p-2">
        <div className={`flex items-center ${collapsed ? 'justify-center' : 'gap-3'}`}>
          <div className="flex-shrink-0">
            <img 
              src={dommaLogo} 
              alt="Domma" 
              className="object-contain rounded-[10px] transition-all duration-200 h-8 w-8"
            />
          </div>
          {!collapsed && (
            <div className="flex flex-col overflow-hidden">
              <span className="font-semibold text-sidebar-foreground truncate">
                Simulador
              </span>
              <span className="text-xs text-sidebar-foreground/60 truncate">
                Intenção de Compra
              </span>
            </div>
          )}
        </div>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarGroupLabel className="px-3 mb-1 mt-2 text-[10px] font-semibold uppercase tracking-widest text-sidebar-foreground/40">
              Menu
            </SidebarGroupLabel>
            <SidebarMenu>
              {menuItems.filter((item) => {
                if (item.url === '/dashboard/nova-simulacao') return canCreateSimulation;
                if (item.url === '/dashboard/mapa-disponibilidade') return podeVerMapa(can);
                return true;
              }).map((item) => {
                const isActive = location.pathname === item.url;
                return (
                  <SidebarMenuItem key={item.title}>
                    <SidebarMenuButton
                      asChild
                      isActive={isActive}
                      tooltip={item.title}
                    >
                      {item.url === '/dashboard/nova-simulacao' ? (
                        <button
                          onClick={() => navigate(item.url, { state: { resetKey: Date.now() } })}
                          className={`relative flex items-center gap-3 rounded-lg px-3 py-2 transition-colors hover:bg-sidebar-accent ${collapsed ? 'justify-center' : ''} ${isActive ? 'bg-sidebar-primary/10 text-sidebar-primary font-medium' : ''}`}
                        >
                          {isActive && (
                            <span className="absolute left-0 top-[7px] bottom-[7px] w-[3px] rounded-r-sm bg-sidebar-primary" />
                          )}
                          <item.icon className="h-5 w-5 flex-shrink-0 group-data-[collapsible=icon]:h-4 group-data-[collapsible=icon]:w-4" />
                          {!collapsed && <span>{item.title}</span>}
                        </button>
                      ) : (
                        <NavLink
                          to={item.url}
                          className={`relative flex items-center gap-3 rounded-lg px-3 py-2 transition-colors hover:bg-sidebar-accent ${collapsed ? 'justify-center' : ''}`}
                          activeClassName="bg-sidebar-primary/10 text-sidebar-primary font-medium"
                        >
                          {isActive && (
                            <span className="absolute left-0 top-[7px] bottom-[7px] w-[3px] rounded-r-sm bg-sidebar-primary" />
                          )}
                          <item.icon className="h-5 w-5 flex-shrink-0 group-data-[collapsible=icon]:h-4 group-data-[collapsible=icon]:w-4" />
                          {!collapsed && <span>{item.title}</span>}
                        </NavLink>
                      )}
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>

            {acompanhaTime && (
              <>
                <SidebarGroupLabel className="px-3 mb-1 mt-4 text-[10px] font-semibold uppercase tracking-widest text-sidebar-foreground/40">
                  Gestão
                </SidebarGroupLabel>
                <SidebarMenu>
                  <SidebarMenuItem>
                    <SidebarMenuButton asChild isActive={location.pathname === '/dashboard/meu-time'} tooltip="Meu Time">
                      <NavLink to="/dashboard/meu-time" className={`relative flex items-center gap-3 rounded-lg px-3 py-2 transition-colors hover:bg-sidebar-accent ${collapsed ? 'justify-center' : ''}`} activeClassName="bg-sidebar-primary/10 text-sidebar-primary font-medium">
                        {location.pathname === '/dashboard/meu-time' && (
                          <span className="absolute left-0 top-[7px] bottom-[7px] w-[3px] rounded-r-sm bg-sidebar-primary" />
                        )}
                        <Users className="h-5 w-5 flex-shrink-0 group-data-[collapsible=icon]:h-4 group-data-[collapsible=icon]:w-4" />
                        {!collapsed && <span>Meu Time</span>}
                      </NavLink>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                </SidebarMenu>
              </>
            )}

            {podeAprovar && (
              <>
                <SidebarGroupLabel className="px-3 mb-1 mt-4 text-[10px] font-semibold uppercase tracking-widest text-sidebar-foreground/40">
                  Aprovações
                </SidebarGroupLabel>
                <SidebarMenu>
                  <SidebarMenuItem>
                    <SidebarMenuButton asChild isActive={location.pathname === '/dashboard/aprovacoes'} tooltip="Aprovações">
                      <NavLink to="/dashboard/aprovacoes" className={`relative flex items-center gap-3 rounded-lg px-3 py-2 transition-colors hover:bg-sidebar-accent ${collapsed ? 'justify-center' : ''}`} activeClassName="bg-sidebar-primary/10 text-sidebar-primary font-medium">
                        {location.pathname === '/dashboard/aprovacoes' && (
                          <span className="absolute left-0 top-[7px] bottom-[7px] w-[3px] rounded-r-sm bg-sidebar-primary" />
                        )}
                        <ClipboardCheck className="h-5 w-5 flex-shrink-0 group-data-[collapsible=icon]:h-4 group-data-[collapsible=icon]:w-4" />
                        {!collapsed && <span>Aprovações</span>}
                      </NavLink>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                </SidebarMenu>
              </>
            )}

          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter className="border-t border-sidebar-border p-2">
        <SidebarMenu>
          <SidebarMenuItem>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <SidebarMenuButton
                  size="lg"
                  className="w-full rounded-xl bg-sidebar-accent border border-sidebar-border hover:bg-sidebar-accent/80 transition-all"
                  tooltip="Perfil"
                >
                  <Avatar className="h-8 w-8 flex-shrink-0 rounded-[8px]">
                    <AvatarFallback className="bg-sidebar-primary text-sidebar-primary-foreground text-sm font-semibold rounded-[8px]">
                      {profile?.full_name ? getInitials(profile.full_name) : 'U'}
                    </AvatarFallback>
                  </Avatar>
                  {!collapsed && (
                    <>
                      <div className="flex flex-col flex-1 text-left overflow-hidden">
                        <span className="text-sm font-medium text-sidebar-foreground truncate">
                          {profile?.full_name || 'Usuário'}
                        </span>
                        <span className="text-xs text-sidebar-foreground/60 truncate">
                          {profile?.email || ''}
                        </span>
                      </div>
                      <ChevronUp className="h-4 w-4 text-sidebar-foreground/60" />
                    </>
                  )}
                </SidebarMenuButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                side="top"
                align="start"
                className="w-56 z-[100]"
              >
                <div className="px-2 py-1.5">
                  <p className="text-sm font-medium">{profile?.full_name}</p>
                  <p className="text-xs text-muted-foreground">{profile?.email}</p>
                </div>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => navigate('/dashboard/perfil')}>
                  <User className="mr-2 h-4 w-4" />
                  Meu Perfil
                </DropdownMenuItem>
                {podeAcessarPainel(can) && (
                  <DropdownMenuItem onClick={() => navigate('/dashboard/admin')}>
                    <ShieldCheck className="mr-2 h-4 w-4" />
                    Painel Administrativo
                  </DropdownMenuItem>
                )}
                <DropdownMenuSeparator />
                <DropdownMenuItem 
                  onClick={handleSignOut}
                  className="text-destructive focus:text-destructive"
                >
                  <LogOut className="mr-2 h-4 w-4" />
                  Sair
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
}
