import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Leaf,
  Mail,
  MapPin,
  Menu,
  Phone,
  Search,
  ShieldCheck,
  ShoppingBag,
  Truck,
  User,
} from 'lucide-react';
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
  const navTypedRef = useRef(false);
  const debouncedNavSearch = useDebounce(searchText.trim().slice(0, 100), 400);
  const navigate = useNavigate();

  useEffect(() => {
    if (!navTypedRef.current) {
      setSearchText(urlSearch);
    }
  }, [urlSearch]);

  useEffect(() => {
    if (!navTypedRef.current) return;
    navTypedRef.current = false;
    if (debouncedNavSearch === urlSearch) return;
    navigate(debouncedNavSearch ? `/?search=${encodeURIComponent(debouncedNavSearch)}` : '/', {
      replace: true,
    });
  }, [debouncedNavSearch, urlSearch, navigate]);

  function handleSearchSubmit(e) {
    e.preventDefault();
    navTypedRef.current = false;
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
                onChange={(e) => {
                  navTypedRef.current = true;
                  setSearchText(e.target.value);
                }}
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
              onChange={(e) => {
                navTypedRef.current = true;
                setSearchText(e.target.value);
              }}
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

      <footer className="border-t border-borderWarm bg-white">
        <div className="mx-auto max-w-6xl px-4 py-10">
          {/* Trust Highlights */}
          <div className="mb-8 grid grid-cols-1 gap-4 rounded-xl border border-borderWarm bg-canvas p-4 sm:grid-cols-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary-50 text-primary-700">
                <Leaf className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-900">100% Certified Organic</p>
                <p className="text-xs text-slate-600">Chemical-free staples from Virar &amp; Palghar farms</p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary-50 text-primary-700">
                <Truck className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-900">Pan-India Dispatch</p>
                <p className="text-xs text-slate-600">Freshly milled batches packed within 24 hours</p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary-50 text-primary-700">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-900">Secure Checkout &amp; COD</p>
                <p className="text-xs text-slate-600">Pay via Stripe (Cards/UPI) or Cash on Delivery</p>
              </div>
            </div>
          </div>

          {/* Main Footer Columns */}
          <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-3">
              <Link to="/" className="inline-block text-lg font-bold tracking-tight text-primary-700">
                Virar Organics
              </Link>
              <p className="text-xs leading-relaxed text-slate-600">
                Stone-ground ancient grains, lakdi-ghani wood-pressed oils, A2 Gir cow bilona ghee,
                and raw forest honey delivered straight from local farmers to your kitchen.
              </p>
              <div className="flex flex-wrap gap-1.5 pt-1">
                <span className="rounded-full bg-primary-50 px-2.5 py-0.5 text-[11px] font-medium text-primary-700">
                  Farm-Direct
                </span>
                <span className="rounded-full bg-accent-100 px-2.5 py-0.5 text-[11px] font-medium text-accent-700">
                  Zero Preservatives
                </span>
              </div>
            </div>

            <div className="space-y-2.5">
              <h3 className="text-sm font-semibold text-slate-900">Shop Categories</h3>
              <ul className="space-y-2 text-xs text-slate-600">
                <li>
                  <Link to="/" className="hover:text-primary-700">
                    All Organic Products
                  </Link>
                </li>
                <li>
                  <Link
                    to="/?category=00000000-0000-4000-8000-000000000001"
                    className="hover:text-primary-700"
                  >
                    Grains &amp; Flours
                  </Link>
                </li>
                <li>
                  <Link
                    to="/?category=00000000-0000-4000-8000-000000000002"
                    className="hover:text-primary-700"
                  >
                    Unpolished Pulses
                  </Link>
                </li>
                <li>
                  <Link
                    to="/?category=00000000-0000-4000-8000-000000000003"
                    className="hover:text-primary-700"
                  >
                    Wood-Pressed Oils &amp; Ghee
                  </Link>
                </li>
                <li>
                  <Link
                    to="/?category=00000000-0000-4000-8000-000000000004"
                    className="hover:text-primary-700"
                  >
                    Spices &amp; Sweeteners
                  </Link>
                </li>
              </ul>
            </div>

            <div className="space-y-2.5">
              <h3 className="text-sm font-semibold text-slate-900">Customer &amp; Wholesale</h3>
              <ul className="space-y-2 text-xs text-slate-600">
                <li>
                  <Link to="/cart" className="hover:text-primary-700">
                    Shopping Cart
                  </Link>
                </li>
                <li>
                  <Link to="/orders" className="hover:text-primary-700">
                    Track My Orders
                  </Link>
                </li>
                <li>
                  <Link to="/bulk-enquiry" className="hover:text-primary-700">
                    Bulk &amp; B2B Order Enquiry
                  </Link>
                </li>
                <li>
                  <Link to="/login" className="hover:text-primary-700">
                    Customer Login
                  </Link>
                </li>
                <li>
                  <Link to="/register" className="hover:text-primary-700">
                    Create Account
                  </Link>
                </li>
              </ul>
            </div>

            <div className="space-y-2.5">
              <h3 className="text-sm font-semibold text-slate-900">Contact &amp; Farm Store</h3>
              <ul className="space-y-2 text-xs text-slate-600">
                <li className="flex items-start gap-2">
                  <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary-700" />
                  <span>Agashi Road, Virar West, Palghar, Maharashtra 401303</span>
                </li>
                <li>
                  <a
                    href="tel:+919876543210"
                    className="inline-flex items-center gap-2 hover:text-primary-700"
                  >
                    <Phone className="h-3.5 w-3.5 shrink-0 text-primary-700" />
                    <span>+91 98765 43210</span>
                  </a>
                </li>
                <li>
                  <a
                    href="mailto:support@virarorganics.in"
                    className="inline-flex items-center gap-2 hover:text-primary-700"
                  >
                    <Mail className="h-3.5 w-3.5 shrink-0 text-primary-700" />
                    <span>support@virarorganics.in</span>
                  </a>
                </li>
                <li className="pt-1 text-[11px] text-slate-500">
                  Support Hours: Mon–Sat, 9:00 AM – 7:00 PM IST
                </li>
              </ul>
            </div>
          </div>

          <div className="mt-8 flex flex-col items-center justify-between gap-3 border-t border-borderWarm pt-5 text-xs text-slate-500 sm:flex-row">
            <p>© {new Date().getFullYear()} Virar Organics. All rights reserved.</p>
            <p>Payments: Stripe (Cards / UPI) • Cash on Delivery • GST Invoices for Bulk Orders</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
