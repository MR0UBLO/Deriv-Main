import { Link, useLocation } from "wouter";
import { useAuth } from "@/hooks/use-auth";
import { useAppStore } from "@/store/app-store";
import { useGetWallet } from "@workspace/api-client-react";
import { motion, AnimatePresence } from "framer-motion";
import { useEffect, useState } from "react";
import {
  LayoutDashboard, LineChart, BarChart2, Bot, Wallet,
  ArrowDownToLine, ArrowUpFromLine, Trophy, Settings,
  HelpCircle, Users, LogOut, TrendingUp, Menu, X,
  Bell, ChevronDown, Shield,
} from "lucide-react";

const NAV_ITEMS = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/trade", label: "Trade", icon: LineChart },
  { href: "/markets", label: "Markets", icon: BarChart2 },
  { href: "/ai-signals", label: "AI Signals", icon: Bot },
  { href: "/copy-trading", label: "Copy Trading", icon: Users },
  { href: "/deposits", label: "Deposit", icon: ArrowDownToLine },
  { href: "/withdraw", label: "Withdraw", icon: ArrowUpFromLine },
  { href: "/leaderboard", label: "Leaderboard", icon: Trophy },
];

const BOTTOM_ITEMS = [
  { href: "/settings", label: "Settings", icon: Settings },
  { href: "/support", label: "Support", icon: HelpCircle },
];

function LiveClock() {
  const [time, setTime] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setTime(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  return (
    <span className="font-mono text-xs text-muted-foreground tabular-nums">
      {time.toUTCString().slice(17, 25)} UTC
    </span>
  );
}

function NavItem({
  href, label, icon: Icon, isActive, open,
}: {
  href: string; label: string; icon: React.ElementType; isActive: boolean; open: boolean;
}) {
  return (
    <Link href={href}>
      <motion.div
        className={`relative flex items-center gap-3 px-3 py-2.5 rounded-xl cursor-pointer transition-colors group ${
          isActive
            ? "bg-primary/10 text-primary"
            : "text-muted-foreground hover:text-foreground hover:bg-white/5"
        }`}
        whileHover={{ x: 2 }}
        transition={{ duration: 0.15 }}
      >
        {isActive && (
          <motion.div
            layoutId="nav-indicator"
            className="absolute left-0 top-1/2 -translate-y-1/2 w-0.5 h-5 bg-primary rounded-full"
          />
        )}
        <Icon className={`w-4 h-4 flex-shrink-0 ${isActive ? "text-primary" : ""}`} />
        <AnimatePresence>
          {open && (
            <motion.span
              initial={{ opacity: 0, width: 0 }}
              animate={{ opacity: 1, width: "auto" }}
              exit={{ opacity: 0, width: 0 }}
              transition={{ duration: 0.2 }}
              className="text-sm font-medium whitespace-nowrap overflow-hidden"
            >
              {label}
            </motion.span>
          )}
        </AnimatePresence>
      </motion.div>
    </Link>
  );
}

export function AppLayout({ children }: { children: React.ReactNode }) {
  const { logout, user } = useAuth();
  const [location] = useLocation();
  const { sidebarOpen, toggleSidebar } = useAppStore();
  const { data: wallet } = useGetWallet();
  const [profileOpen, setProfileOpen] = useState(false);

  const SIDEBAR_W = sidebarOpen ? 240 : 64;

  return (
    <div className="flex h-screen w-full bg-background overflow-hidden">
      {/* Sidebar */}
      <motion.aside
        animate={{ width: SIDEBAR_W }}
        transition={{ duration: 0.25, ease: "easeInOut" }}
        className="flex-shrink-0 flex flex-col bg-sidebar border-r border-border overflow-hidden z-30"
        style={{ width: SIDEBAR_W }}
      >
        {/* Logo */}
        <div className="h-14 flex items-center px-3 border-b border-border flex-shrink-0 gap-3">
          <div className="w-8 h-8 rounded-lg bg-primary flex items-center justify-center flex-shrink-0">
            <TrendingUp className="w-4 h-4 text-white" />
          </div>
          <AnimatePresence>
            {sidebarOpen && (
              <motion.span
                initial={{ opacity: 0, width: 0 }}
                animate={{ opacity: 1, width: "auto" }}
                exit={{ opacity: 0, width: 0 }}
                className="font-bold tracking-tight whitespace-nowrap overflow-hidden"
              >
                TradersHub
              </motion.span>
            )}
          </AnimatePresence>
        </div>

        {/* Nav */}
        <nav className="flex-1 overflow-y-auto overflow-x-hidden py-3 px-2 space-y-0.5">
          {NAV_ITEMS.map((item) => (
            <NavItem
              key={item.href}
              {...item}
              isActive={location === item.href}
              open={sidebarOpen}
            />
          ))}

          {user?.isAdmin && (
            <NavItem
              href="/admin"
              label="Admin"
              icon={Shield}
              isActive={location === "/admin"}
              open={sidebarOpen}
            />
          )}
        </nav>

        {/* Bottom nav */}
        <div className="border-t border-border py-3 px-2 space-y-0.5">
          {BOTTOM_ITEMS.map((item) => (
            <NavItem
              key={item.href}
              {...item}
              isActive={location === item.href}
              open={sidebarOpen}
            />
          ))}
          <motion.button
            onClick={logout}
            whileHover={{ x: 2 }}
            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-muted-foreground hover:text-destructive hover:bg-destructive/5 transition-colors"
          >
            <LogOut className="w-4 h-4 flex-shrink-0" />
            <AnimatePresence>
              {sidebarOpen && (
                <motion.span
                  initial={{ opacity: 0, width: 0 }}
                  animate={{ opacity: 1, width: "auto" }}
                  exit={{ opacity: 0, width: 0 }}
                  className="text-sm font-medium whitespace-nowrap overflow-hidden"
                >
                  Logout
                </motion.span>
              )}
            </AnimatePresence>
          </motion.button>
        </div>
      </motion.aside>

      {/* Main */}
      <div className="flex-1 flex flex-col overflow-hidden min-w-0">
        {/* Top Nav */}
        <header className="h-14 flex-shrink-0 flex items-center justify-between px-4 border-b border-border bg-card/60 backdrop-blur-xl z-20">
          <div className="flex items-center gap-3">
            <button
              onClick={toggleSidebar}
              className="w-8 h-8 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
            >
              {sidebarOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
            <LiveClock />
          </div>

          <div className="flex items-center gap-2">
            {/* Wallet balance */}
            {wallet && (
              <div className="hidden sm:flex items-center gap-2 bg-card/80 border border-border rounded-lg px-3 py-1.5">
                <Wallet className="w-3.5 h-3.5 text-primary" />
                <span className="text-sm font-mono font-semibold">
                  {wallet.balance.toLocaleString()} <span className="text-xs text-muted-foreground">KES</span>
                </span>
              </div>
            )}

            {/* Notifications */}
            <button className="relative w-8 h-8 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-accent transition-colors">
              <Bell className="w-4 h-4" />
              <span className="absolute top-1 right-1 w-2 h-2 bg-primary rounded-full" />
            </button>

            {/* Profile */}
            <div className="relative">
              <button
                onClick={() => setProfileOpen(!profileOpen)}
                className="flex items-center gap-2 bg-card/80 border border-border rounded-lg px-2.5 py-1.5 hover:bg-accent transition-colors"
              >
                <div className="w-6 h-6 rounded-full bg-primary/20 flex items-center justify-center text-xs font-bold text-primary">
                  {user?.name?.charAt(0).toUpperCase()}
                </div>
                <span className="hidden sm:block text-xs font-medium max-w-[100px] truncate">{user?.name}</span>
                <ChevronDown className="w-3 h-3 text-muted-foreground" />
              </button>
              <AnimatePresence>
                {profileOpen && (
                  <motion.div
                    initial={{ opacity: 0, scale: 0.95, y: -5 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.95, y: -5 }}
                    transition={{ duration: 0.15 }}
                    className="absolute right-0 top-full mt-2 w-52 glass-card rounded-xl p-2 shadow-xl z-50"
                  >
                    <div className="px-3 py-2 border-b border-border mb-1">
                      <p className="text-sm font-semibold truncate">{user?.name}</p>
                      <p className="text-xs text-muted-foreground truncate">{user?.email}</p>
                    </div>
                    <Link href="/settings" onClick={() => setProfileOpen(false)}>
                      <div className="flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-accent text-sm cursor-pointer transition-colors">
                        <Settings className="w-3.5 h-3.5" /> Settings
                      </div>
                    </Link>
                    <button
                      onClick={() => { setProfileOpen(false); logout(); }}
                      className="w-full flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-destructive/10 text-destructive text-sm transition-colors"
                    >
                      <LogOut className="w-3.5 h-3.5" /> Logout
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </header>

        {/* Page content */}
        <main className="flex-1 overflow-auto">
          <motion.div
            key={location}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25 }}
            className="h-full"
          >
            {children}
          </motion.div>
        </main>
      </div>
    </div>
  );
}
