import React from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Cpu,
  FolderPlus,
  LayoutDashboard,
  LogOut,
  ShieldCheck,
  Sparkles,
  Unplug,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useWallet } from '../context/WalletContext';

export function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, logout } = useAuth();
  const wallet = useWallet();
  const location = useLocation();
  const navigate = useNavigate();

  const navItems = [
    { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { to: '/projects/new', label: 'New Project', icon: FolderPlus },
  ];

  const handleSignOut = async () => {
    await logout();
    wallet.disconnect();
    navigate('/');
  };

  return (
    <div className="min-h-screen bg-obsidian text-slate-100 flex flex-col">
      <header className="sticky top-0 z-40 border-b border-white/10 bg-obsidian/85 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-4 md:gap-6 min-w-0">
            <Link to="/" className="flex items-center gap-2.5 font-semibold tracking-tight shrink-0">
              <span className="w-7 h-7 rounded-lg bg-gradient-to-br from-blue-500 to-violet-600 flex items-center justify-center shadow-lg shadow-indigo-500/25">
                <Cpu className="w-4 h-4 text-white" />
              </span>
              <span className="text-base text-white">EscrowAI</span>
              <span className="hidden lg:inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-300 border border-indigo-500/25">
                <Sparkles className="w-3 h-3" /> SEP-10 Wallet Auth
              </span>
            </Link>

            <nav className="hidden md:flex items-center gap-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = location.pathname === item.to;
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm transition-colors ${
                      active
                        ? 'bg-white/10 text-white font-medium'
                        : 'text-slate-400 hover:text-slate-200 hover:bg-white/5'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            {wallet.connected && wallet.address && (
              <div className="hidden md:flex items-center gap-2 text-xs px-2.5 py-1 rounded-full bg-surface border border-white/10 text-slate-300">
                <span
                  className={`w-2 h-2 rounded-full ${wallet.isTestnet ? 'bg-emerald-400' : 'bg-amber-400'}`}
                />
                <span className="font-mono" title={wallet.address}>
                  {wallet.address.slice(0, 6)}…{wallet.address.slice(-4)}
                </span>
                <button
                  onClick={() => wallet.disconnect()}
                  className="text-slate-500 hover:text-rose-300 transition-colors"
                  title="Disconnect wallet"
                  aria-label="Disconnect wallet"
                >
                  <Unplug className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
            {user ? (
              <>
                <div className="hidden sm:flex items-center gap-2 text-xs px-2.5 py-1 rounded-full bg-surface border border-white/10 text-slate-300">
                  <ShieldCheck className="w-3.5 h-3.5 text-cyan-400" />
                  <span className="font-mono" title={user.walletAddress}>
                    {user.walletAddress.slice(0, 4)}…{user.walletAddress.slice(-4)}
                  </span>
                </div>
                <button
                  onClick={handleSignOut}
                  className="text-xs text-slate-400 hover:text-white flex items-center gap-1 px-2.5 py-1.5 rounded-lg hover:bg-white/5 transition-colors"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Sign out</span>
                </button>
              </>
            ) : (
              <Link
                to="/auth"
                className="text-xs font-medium px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white transition-colors"
              >
                Connect Wallet
              </Link>
            )}
          </div>
        </div>

        {/* Mobile navigation — keeps Dashboard / New Project reachable on small screens */}
        <nav className="md:hidden flex items-center gap-1 px-4 pb-2">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = location.pathname === item.to;
            return (
              <Link
                key={item.to}
                to={item.to}
                className={`flex-1 flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs transition-colors ${
                  active
                    ? 'bg-white/10 text-white font-medium'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-white/5'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {item.label}
              </Link>
            );
          })}
        </nav>
      </header>

      <main className="flex-1">{children}</main>
    </div>
  );
}
