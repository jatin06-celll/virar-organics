import { useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { LayoutDashboard, LogOut, Menu, Package, ShoppingCart, Tags, Users } from 'lucide-react';
import { Drawer } from '../components/ui/Drawer.jsx';
import { Button } from '../components/ui/Button.jsx';
import { useAuth } from '../hooks/useAuth.js';
import { cn } from '../utils/cn.js';

const ADMIN_NAV_ITEMS = [
  { to: '/admin', label: 'Dashboard', icon: LayoutDashboard, end: true, roles: ['ADMIN'] },
  { to: '/admin/products', label: 'Products', icon: Package, roles: ['ADMIN'] },
  { to: '/admin/categories', label: 'Categories', icon: Tags, roles: ['ADMIN'] },
  { to: '/admin/orders', label: 'Orders', icon: ShoppingCart, roles: ['ADMIN'] },
  { to: '/admin/leads', label: 'Leads CRM', icon: Users, roles: ['ADMIN', 'SALES'] },
];

export function AdminLayout() {
  const { user, logout } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const visibleNavItems = ADMIN_NAV_ITEMS.filter(
    (item) => !user?.role || item.roles.includes(user.role)
  );

  const linkClass = ({ isActive }) =>
    cn(
      'flex min-h-[40px] items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
      isActive
        ? 'bg-primary-50 text-primary-700'
        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
    );

  const renderLinks = (onNavigate) => (
    <nav className="space-y-1">
      {visibleNavItems.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink key={item.to} to={item.to} end={item.end} onClick={onNavigate} className={linkClass}>
            {Icon && <Icon className="h-4 w-4 shrink-0" />}
            <span>{item.label}</span>
          </NavLink>
        );
      })}
    </nav>
  );

  return (
    <div className="flex min-h-screen bg-canvas">
      <aside className="hidden w-60 shrink-0 border-r border-borderWarm bg-white p-4 md:flex md:flex-col">
        <Link to="/" className="mb-6 px-3 text-lg font-bold tracking-tight text-primary-700">
          Virar Organics
        </Link>
        <div className="flex-1">{renderLinks()}</div>
        <Link
          to="/"
          className="mt-4 rounded-lg px-3 py-2 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800"
        >
          ← Back to storefront
        </Link>
      </aside>

      <Drawer
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        title={user?.role === 'SALES' ? 'Sales CRM' : 'Admin Panel'}
        side="left"
      >
        {renderLinks(() => setSidebarOpen(false))}
      </Drawer>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-borderWarm bg-white px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-label="Open sidebar"
              onClick={() => setSidebarOpen(true)}
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-700 hover:bg-slate-100 md:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <span className="text-sm font-semibold text-slate-800">
              {user?.role === 'SALES' ? 'Sales CRM' : 'Admin Console'}
            </span>
          </div>

          <div className="flex items-center gap-3">
            <span className="text-sm text-slate-700">{user?.name}</span>
            <Button variant="secondary" size="sm" onClick={logout}>
              <LogOut className="h-4 w-4" />
              Log out
            </Button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
