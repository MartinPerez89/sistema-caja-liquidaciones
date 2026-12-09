import React, { useState } from 'react';
import { Week } from '../types';
import { formatARS } from '../api';
import {
  LayoutDashboard,
  Wallet,
  CalendarCheck,
  Users,
  Calculator,
  CreditCard,
  Lock,
  FileSpreadsheet,
  ShieldCheck,
  AlertCircle,
  Sun,
  Moon,
  Menu,
  X
} from 'lucide-react';

interface NavbarProps {
  currentWeek: Week | null;
  weeks: Week[];
  selectedWeekId: number | null;
  onSelectWeek: (id: number) => void;
  activeTab: string;
  onSelectTab: (tab: string) => void;
  userRole: 'Administrador' | 'Operador';
  onToggleRole: () => void;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  currentWeek,
  weeks,
  selectedWeekId,
  onSelectWeek,
  activeTab,
  onSelectTab,
  userRole,
  onToggleRole,
  theme,
  onToggleTheme,
}) => {
  const currentCash = currentWeek?.balance?.current_cash ?? 0;
  const isClosed = currentWeek?.status === 'CLOSED';
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const navItems = [
    { id: 'dashboard', label: 'Panel', icon: LayoutDashboard },
    { id: 'caja', label: 'Caja Diaria', icon: Wallet },
    { id: 'asistencia', label: 'Asistencia', icon: CalendarCheck },
    { id: 'personal', label: 'Personal', icon: Users },
    { id: 'liquidacion', label: 'Liquidación', icon: Calculator },
    { id: 'pagos', label: 'Pagos', icon: CreditCard },
    { id: 'cierre', label: 'Cierre', icon: Lock },
    { id: 'reportes', label: 'Reportes y Auditoría', icon: FileSpreadsheet },
  ];

  const activeNavItem = navItems.find((item) => item.id === activeTab) || navItems[0];
  const ActiveIcon = activeNavItem.icon;

  const handleSelectNavTab = (tabId: string) => {
    onSelectTab(tabId);
    setMobileMenuOpen(false);
  };

  return (
    <header className="bg-slate-900 text-white border-b border-slate-800 sticky top-0 z-50 shadow-md no-print">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between py-2.5 lg:py-0 lg:h-16 gap-2.5">
          {/* Logo, título y botón de menú móvil */}
          <div className="flex items-center justify-between gap-2 min-w-0">
            <div className="flex items-center space-x-2.5 sm:space-x-3 min-w-0">
              <div className="w-9 h-9 sm:w-10 sm:h-10 shrink-0 rounded-lg bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400 font-black text-lg sm:text-xl shadow-inner">
                $
              </div>
              <div className="min-w-0">
                <h1 className="text-sm sm:text-base font-bold tracking-tight text-white leading-tight truncate">
                  Caja & Liquidaciones
                </h1>
                <p className="text-[11px] sm:text-xs text-slate-400 truncate">
                  Control operativo semanal (Lunes a Viernes)
                </p>
              </div>
            </div>

            {/* Botón hamburguesa solo visible en móviles (< md) */}
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-expanded={mobileMenuOpen}
              aria-label="Abrir menú de navegación"
              className="md:hidden flex items-center space-x-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-200 hover:bg-slate-700 text-xs font-semibold shrink-0 cursor-pointer"
            >
              {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
              <span>Menú</span>
            </button>
          </div>

          {/* Selector de semana, saldo, rol y tema */}
          <div className="flex flex-wrap items-center justify-between lg:justify-end gap-2 sm:gap-3 w-full lg:w-auto">
            <div className="flex items-center bg-slate-800 rounded-lg p-1 border border-slate-700 flex-1 sm:flex-initial min-w-0">
              <span className="text-xs text-slate-400 px-1.5 sm:px-2 font-medium shrink-0 hidden sm:inline">Semana:</span>
              <select
                aria-label="Seleccionar semana operativa"
                value={selectedWeekId || ''}
                onChange={(e) => onSelectWeek(Number(e.target.value))}
                className="w-full sm:w-auto min-w-0 bg-slate-900 text-white text-xs font-semibold rounded px-2 py-1 border-0 focus:ring-1 focus:ring-emerald-500 cursor-pointer truncate"
              >
                {weeks.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.week_code} ({w.start_date.slice(5)} al {w.end_date.slice(5)}) - {w.status === 'OPEN' ? '🟢 Abierta' : '🔒 Cerrada'}
                  </option>
                ))}
              </select>
            </div>

            {/* Saldo en efectivo badge (visible también en móvil) */}
            <div className="flex items-center px-2.5 sm:px-3 py-1 bg-emerald-950/60 border border-emerald-500/30 rounded-lg shrink-0">
              <div className="text-right">
                <div className="text-[9px] sm:text-[10px] text-emerald-400 uppercase tracking-wider font-semibold leading-tight">
                  Saldo en Caja
                </div>
                <div className="text-xs sm:text-sm font-bold text-emerald-200 leading-tight">
                  {formatARS(currentCash)}
                </div>
              </div>
            </div>

            {/* Controles de rol y tema */}
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 ml-auto sm:ml-0">
              <button
                onClick={onToggleRole}
                title="Clic para cambiar de rol (Administrador / Operador)"
                className={`flex items-center space-x-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${
                  userRole === 'Administrador'
                    ? 'bg-purple-950/50 border-purple-500/40 text-purple-300 hover:bg-purple-900/50'
                    : 'bg-blue-950/50 border-blue-500/40 text-blue-300 hover:bg-blue-900/50'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                <span>{userRole}</span>
              </button>

              <button
                onClick={onToggleTheme}
                title={theme === 'dark' ? 'Cambiar a Tema Claro' : 'Cambiar a Tema Oscuro'}
                className="flex items-center space-x-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-slate-700 bg-slate-800/80 text-slate-200 hover:bg-slate-700/80 hover:text-white transition-all cursor-pointer shadow-xs"
              >
                {theme === 'dark' ? (
                  <>
                    <Moon className="w-3.5 h-3.5 text-indigo-400" />
                    <span className="hidden md:inline text-[11px] font-medium">Oscuro</span>
                  </>
                ) : (
                  <>
                    <Sun className="w-3.5 h-3.5 text-amber-400" />
                    <span className="hidden md:inline text-[11px] font-medium">Claro</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Indicador de sección activa en móvil cuando el menú está cerrado */}
        <div className="md:hidden border-t border-slate-800/80 py-1.5 flex items-center justify-between text-xs">
          <div className="flex items-center space-x-2 text-emerald-400 font-semibold">
            <ActiveIcon className="w-4 h-4 shrink-0" />
            <span>{activeNavItem.label}</span>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className="text-[11px] text-slate-400 hover:text-white underline cursor-pointer"
          >
            {mobileMenuOpen ? 'Ocultar secciones' : 'Cambiar sección'}
          </button>
        </div>

        {/* Navegación móvil desplegable (todas las secciones accesibles en 1 toque) */}
        {mobileMenuOpen && (
          <nav className="md:hidden grid grid-cols-2 gap-1.5 py-2.5 border-t border-slate-800/80">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => handleSelectNavTab(item.id)}
                  className={`flex items-center space-x-2 px-3 py-2 rounded-lg text-xs font-medium text-left transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'bg-slate-800/60 text-slate-300 hover:text-white hover:bg-slate-800'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        )}

        {/* Barra de navegación en tableta y escritorio (se preserva en escritorio) */}
        <nav className="hidden md:flex flex-wrap lg:flex-nowrap gap-1 py-2 border-t border-slate-800/80">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => onSelectTab(item.id)}
                className={`flex items-center space-x-2 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {isClosed && (
        <div className="bg-amber-500/10 border-b border-amber-500/20 px-4 py-1.5 text-center text-xs text-amber-300 flex items-center justify-center space-x-2">
          <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
          <span>Esta semana operativa está <strong>CERRADA</strong>. Para realizar modificaciones se requiere reapertura autorizada.</span>
        </div>
      )}
    </header>
  );
};
