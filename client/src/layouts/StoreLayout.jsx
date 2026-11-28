import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate, useSearchParams } from 'react-router-dom';
import { Menu, Search, ShoppingBag, User } from 'lucide-react';
import { Drawer } from '../components/ui/Drawer.jsx';
import { Button } from '../components/ui/Button.jsx';
import { useAuth } from '../hooks/useAuth.js';
import { useCart } from '../hooks/useCart.js';
import { useDebounce } from '../hooks/useDebounce.js';
import { cn } from '../utils/cn.js';

export function StoreLayout() {
  const { user, logout } = useAuth();
  const { cartCount } = useCart();
  const [searchParams] = useSearchParams();
  const urlSearch = searchParams.get('search') || '';
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchText, setSearchText] = useState(urlSearch);
  const debouncedNavSearch = useDebounce(searchText.trim().slice(0, 100), 400);
  const navigate = useNavigate();

  useEffect(() => {
    setSearchText(urlSearch);
  }, [urlSearch]);

  useEffect(() => {
    if (debouncedNavSearch === urlSearch) return;
    if (debouncedNavSearch) {
      navigate(`/?search=${encodeURIComponent(debouncedNavSearch)}`, { replace: true });
    }
  }, [debouncedNavSearch, urlSearch, navigate]);

  function handleSearchSubmit(e) {
    e.preventDefault();
    const q = searchText.trim();
    navigate(q ? `/?search=${encodeURIComponent(q)}` : '/');
    setMobileMenuOpen(false);
  }

  const navLinkClass = ({ isActive }) =>
    cn(
      'text-sm font-medium transition-colors',
      isActive ? 'text-primary-700' : 'text-slate-600 hover:text-slate-900'
    );

  const staffPanelPath = user?.role === 'ADMIN' ? '/admin' : user?.role === 'SALES' ? '/admin/leads' : null;
  const staffPanelLabel = user?.role === 'ADMIN' ? 'Admin Panel' : 'Sales CRM';

  return (
    <div className="flex min-h-screen flex-col bg-canvas">
      <header className="sticky top-0 z-40 border-b border-borderWarm bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileMenuOpen(true)}
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-700 hover:bg-slate-100 md:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <Link to="/" className="text-lg font-bold tracking-tight text-primary-700">
              Virar Organics
            </Link>
          </div>

          <form onSubmit={handleSearchSubmit} className="hidden max-w-md flex-1 md:flex">
            <div className="relative w-full">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Search grains, oils, honey..."
                aria-label="Search products"
                className="h-10 w-full rounded-lg border border-borderWarm bg-canvas pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-primary-500 focus:bg-white"
              />
            </div>
          </form>

          <nav className="hidden items-center gap-5 md:flex">
            <NavLink to="/" end className={navLinkClass}>
              Shop
            </NavLink>
            <NavLink to="/bulk-enquiry" className={navLinkClass}>
              Bulk Enquiry
            </NavLink>
            {user?.role === 'CUSTOMER' && (
              <NavLink to="/orders" className={navLinkClass}>
                My Orders
              </NavLink>
            )}
            {staffPanelPath && (
              <NavLink to={staffPanelPath} className={navLinkClass}>
                {staffPanelLabel}
              </NavLink>
            )}
          </nav>

          <div className="flex items-center gap-2">
            <Link
              to="/cart"
              aria-label="Shopping cart"
              className="relative inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-700 hover:bg-slate-100"
            >
              <ShoppingBag className="h-5 w-5" />
              {cartCount > 0 && (
                <span className="absolute -right-0.5 -top-0.5 flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-accent-500 px-1 text-[11px] font-semibold text-white price-tabular">
                  {cartCount}
                </span>
              )}
            </Link>

            {user ? (
              <div className="hidden items-center gap-2 sm:flex">
                <span className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-700">
                  <User className="h-4 w-4 text-primary-600" />
                  {user.name}
                </span>
                <Button variant="ghost" size="sm" onClick={logout}>
                  Log out
                </Button>
              </div>
            ) : (
              <div className="hidden items-center gap-2 sm:flex">
                <Link
                  to="/login"
                  className="inline-flex min-h-[40px] items-center rounded-lg border border-borderWarm bg-white px-3 text-sm font-medium text-slate-800 hover:bg-slate-50"
                >
                  Log in
                </Link>
                <Link
                  to="/register"
                  className="inline-flex min-h-[40px] items-center rounded-lg bg-primary-600 px-3 text-sm font-medium text-white hover:bg-primary-700"
                >
                  Sign up
                </Link>
              </div>
            )}
          </div>
        </div>
      </header>

      <Drawer
        open={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
        title="Virar Organics"
        side="left"
      >
        <form onSubmit={handleSearchSubmit} className="mb-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Search products..."
              aria-label="Search products"
              className="h-10 w-full rounded-lg border border-borderWarm bg-canvas pl-9 pr-3 text-sm"
            />
          </div>
        </form>
        <div className="flex flex-col gap-1">
          <NavLink
            to="/"
            end
            onClick={() => setMobileMenuOpen(false)}
            className="rounded-lg px-3 py-2.5 text-sm font-medium text-slate-800 hover:bg-slate-100"
          >
            Shop
          </NavLink>
          <NavLink
            to="/bulk-enquiry"
            onClick={() => setMobileMenuOpen(false)}
            className="rounded-lg px-3 py-2.5 text-sm font-medium text-slate-800 hover:bg-slate-100"
          >
            Bulk Enquiry
          </NavLink>
          <NavLink
            to="/cart"
            onClick={() => setMobileMenuOpen(false)}
            className="rounded-lg px-3 py-2.5 text-sm font-medium text-slate-800 hover:bg-slate-100"
          >
            Cart ({cartCount})
          </NavLink>
          {user ? (
            <>
              {user.role === 'CUSTOMER' && (
                <NavLink
                  to="/orders"
                  onClick={() => setMobileMenuOpen(false)}
                  className="rounded-lg px-3 py-2.5 text-sm font-medium text-slate-800 hover:bg-slate-100"
                >
                  My Orders
                </NavLink>
              )}
              {staffPanelPath && (
                <NavLink
                  to={staffPanelPath}
                  onClick={() => setMobileMenuOpen(false)}
                  className="rounded-lg px-3 py-2.5 text-sm font-medium text-primary-700 hover:bg-primary-50"
                >
                  {staffPanelLabel}
                </NavLink>
              )}
              <Button
                variant="secondary"
                className="mt-3 w-full"
                onClick={() => {
                  setMobileMenuOpen(false);
                  logout();
                }}
              >
                Log out
              </Button>
            </>
          ) : (
            <div className="mt-3 flex flex-col gap-2">
              <Link
                to="/login"
                onClick={() => setMobileMenuOpen(false)}
                className="inline-flex min-h-[40px] items-center justify-center rounded-lg border border-borderWarm bg-white px-4 text-sm font-medium text-slate-800 hover:bg-slate-50"
              >
                Log in
              </Link>
              <Link
                to="/register"
                onClick={() => setMobileMenuOpen(false)}
                className="inline-flex min-h-[40px] items-center justify-center rounded-lg bg-primary-600 px-4 text-sm font-medium text-white hover:bg-primary-700"
              >
                Sign up
              </Link>
            </div>
          )}
        </div>
      </Drawer>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:py-8">
        <Outlet />
      </main>

      <footer className="border-t border-borderWarm bg-white py-6">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-2 px-4 text-xs text-slate-500 sm:flex-row">
          <p>© {new Date().getFullYear()} Virar Organics. Farm-fresh organic staples.</p>
          <div className="flex items-center gap-4">
            <Link to="/bulk-enquiry" className="hover:text-slate-800">
              Bulk Orders
            </Link>
            <Link to="/" className="hover:text-slate-800">
              Storefront
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
