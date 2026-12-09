import React, { useState, useEffect } from 'react';
import { Week, AuditItem, Movement, Liquidation, Payment, CashExtraction } from '../types';
import {
  getAuditTrail,
  getWeekReportSummary,
  formatARS,
  getExcelDownloadUrl
} from '../api';
import {
  FileSpreadsheet,
  Printer,
  ShieldCheck,
  Eye
} from 'lucide-react';

interface HistoryReportsViewProps {
  currentWeek: Week | null;
  weeks: Week[];
  onSelectWeek: (id: number) => void;
}

export const HistoryReportsView: React.FC<HistoryReportsViewProps> = ({
  currentWeek,
}) => {
  const [activeSubTab, setActiveSubTab] = useState<'reporte' | 'auditoria'>('reporte');
  const [auditLogs, setAuditLogs] = useState<AuditItem[]>([]);
  const [loadingAudit, setLoadingAudit] = useState(false);
  const [selectedAuditLog, setSelectedAuditLog] = useState<AuditItem | null>(null);
  const [reportSummary, setReportSummary] = useState<{
    movements: Movement[];
    liquidations: Liquidation[];
    payments: Payment[];
    extractions: CashExtraction[];
  } | null>(null);
  const [loadingReport, setLoadingReport] = useState(false);

  // Filtros de auditoría
  const [auditEntityFilter, setAuditEntityFilter] = useState('ALL');
  const [auditUserFilter, setAuditUserFilter] = useState('ALL');

  const loadReportSummary = async () => {
    if (!currentWeek) return;
    setLoadingReport(true);
    try {
      const summary = await getWeekReportSummary(currentWeek.id);
      setReportSummary({
        movements: summary.movements || [],
        liquidations: summary.liquidations || [],
        payments: summary.payments || [],
        extractions: summary.extractions || [],
      });
    } catch (err: any) {
      console.error('Error cargando resumen semanal:', err);
    } finally {
      setLoadingReport(false);
    }
  };

  const loadAudit = async () => {
    setLoadingAudit(true);
    try {
      const logs = await getAuditTrail(150);
      setAuditLogs(logs);
    } catch (err: any) {
      alert(err.message);
    } finally {
      setLoadingAudit(false);
    }
  };

  useEffect(() => {
    if (activeSubTab === 'reporte') {
      loadReportSummary();
    } else if (activeSubTab === 'auditoria') {
      loadAudit();
    }
  }, [activeSubTab, currentWeek]);

  const handleDownloadExcel = () => {
    if (!currentWeek) return;
    window.open(getExcelDownloadUrl(currentWeek.id), '_blank');
  };

  const handlePrint = () => {
    window.print();
  };

  const filteredLogs = auditLogs.filter((log) => {
    if (auditEntityFilter !== 'ALL' && log.entity_type !== auditEntityFilter) return false;
    if (auditUserFilter !== 'ALL' && log.user !== auditUserFilter) return false;
    return true;
  });

  const balance = currentWeek?.balance || {
    initial_cash: 0,
    total_incomes: 0,
    total_expenses: 0,
    current_cash: 0,
    pending_salary_obligations: 0,
    projected_cash: 0,
  };

  return (
    <div className="space-y-6">
      {/* Sub-navegación y botones de exportación */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 sm:gap-4 bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm no-print transition-colors">
        <div className="flex flex-wrap gap-2 w-full sm:w-auto">
          <button
            onClick={() => setActiveSubTab('reporte')}
            className={`flex-1 sm:flex-initial px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer text-center ${
              activeSubTab === 'reporte'
                ? 'bg-slate-900 dark:bg-slate-800 text-white'
                : 'bg-slate-100 dark:bg-slate-800/60 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            Informe Semanal Completo
          </button>
          <button
            onClick={() => setActiveSubTab('auditoria')}
            className={`flex-1 sm:flex-initial px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer text-center ${
              activeSubTab === 'auditoria'
                ? 'bg-slate-900 dark:bg-slate-800 text-white'
                : 'bg-slate-100 dark:bg-slate-800/60 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            Bitácora de Auditoría (RF-11)
          </button>
        </div>

        {activeSubTab === 'reporte' && (
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <button
              onClick={handleDownloadExcel}
              className="flex-1 sm:flex-initial flex items-center justify-center space-x-1.5 px-3.5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-xs font-bold shadow-sm transition-all cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4 shrink-0" />
              <span>Exportar a Excel (.xlsx)</span>
            </button>
            <button
              onClick={handlePrint}
              className="flex-1 sm:flex-initial flex items-center justify-center space-x-1.5 px-3.5 py-2 bg-slate-800 dark:bg-slate-700 hover:bg-slate-900 dark:hover:bg-slate-600 text-white rounded-lg text-xs font-bold shadow-sm transition-all cursor-pointer"
            >
              <Printer className="w-4 h-4 shrink-0" />
              <span>Imprimir / Guardar PDF</span>
            </button>
          </div>
        )}
      </div>

      {/* PESTAÑA 1: INFORME SEMANAL COMPLETO */}
      {activeSubTab === 'reporte' && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm p-4 sm:p-6 space-y-6 printable-area transition-colors">
          {/* Encabezado del Reporte */}
          <div className="border-b border-slate-200 dark:border-slate-800 pb-5 flex flex-col sm:flex-row justify-between items-start gap-3">
            <div className="min-w-0">
              <span className="text-xs uppercase tracking-widest font-extrabold text-emerald-700 dark:text-emerald-400 block">
                SISTEMA DE GESTIÓN DE CAJA Y LIQUIDACIÓN SEMANAL
              </span>
              <h2 className="text-lg sm:text-2xl font-black text-slate-900 dark:text-white mt-1">
                Reporte de Cierre y Liquidaciones — Semana {currentWeek?.week_code}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Período: {currentWeek?.start_date} al {currentWeek?.end_date} (Lunes a Viernes) | Estado:{' '}
                <strong className="text-slate-800 dark:text-slate-200">{currentWeek?.status === 'OPEN' ? 'ABIERTA' : 'CERRADA'}</strong>
              </p>
            </div>
            <div className="text-left sm:text-right text-xs text-slate-400 dark:text-slate-500 shrink-0">
              <div>Generado conforme a especificación RF</div>
              <div className="font-semibold text-slate-600 dark:text-slate-300 mt-0.5">Moneda: ARS ($)</div>
            </div>
          </div>

          {/* Resumen de Caja */}
          <div>
            <h3 className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider mb-3">
              1. Balance y Flujo de Efectivo en Caja
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div className="p-3 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-lg">
                <span className="text-slate-500 dark:text-slate-400 block">Saldo Inicial</span>
                <span className="text-base font-bold text-slate-900 dark:text-white mt-0.5 block">
                  {formatARS(balance.initial_cash)}
                </span>
              </div>
              <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/50 rounded-lg">
                <span className="text-emerald-700 dark:text-emerald-400 block">Total Ingresos</span>
                <span className="text-base font-bold text-emerald-800 dark:text-emerald-300 mt-0.5 block">
                  +{formatARS(balance.total_incomes)}
                </span>
              </div>
              <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/50 rounded-lg">
                <span className="text-rose-700 dark:text-rose-400 block">Total Egresos</span>
                <span className="text-base font-bold text-rose-800 dark:text-rose-300 mt-0.5 block">
                  -{formatARS(balance.total_expenses)}
                </span>
              </div>
              <div className="p-3 bg-slate-900 dark:bg-slate-800 text-white rounded-lg border border-slate-800 dark:border-slate-700">
                <span className="text-emerald-400 block font-semibold">Saldo Final en Mano</span>
                <span className="text-base font-black mt-0.5 block">
                  {formatARS(balance.current_cash)}
                </span>
              </div>
            </div>
          </div>

          {/* 2. Liquidaciones Semanales */}
          <div>
            <h3 className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider mb-3">
              2. Liquidaciones Semanales de Personal
            </h3>
            {loadingReport ? (
              <div className="text-xs text-slate-400 py-4">Cargando detalle semanal...</div>
            ) : !reportSummary || reportSummary.liquidations.length === 0 ? (
              <div className="text-xs text-slate-400 py-4">Sin liquidaciones para esta semana.</div>
            ) : (
              <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 uppercase font-semibold text-[10px]">
                      <th className="py-2 px-3">Empleado</th>
                      <th className="py-2 px-3 text-right">Base</th>
                      <th className="py-2 px-3 text-right">Desc. Ausencias</th>
                      <th className="py-2 px-3 text-right">Coberturas</th>
                      <th className="py-2 px-3 text-right">Adelantos</th>
                      <th className="py-2 px-3 text-right">Deuda Prev.</th>
                      <th className="py-2 px-3 text-right">Neto</th>
                      <th className="py-2 px-3 text-right">Pagado</th>
                      <th className="py-2 px-3 text-right">Pendiente</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                    {reportSummary.liquidations.map((liq) => (
                      <tr key={liq.employee_id}>
                        <td className="py-2 px-3 font-bold text-slate-900 dark:text-white whitespace-nowrap">{liq.employee_name}</td>
                        <td className="py-2 px-3 text-right whitespace-nowrap">{formatARS(liq.base_salary)}</td>
                        <td className="py-2 px-3 text-right text-rose-600 dark:text-rose-400 whitespace-nowrap">
                          {liq.absent_discount_total > 0 ? `-${formatARS(liq.absent_discount_total)}` : '$0,00'}
                        </td>
                        <td className="py-2 px-3 text-right text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                          {liq.coverage_addition_total > 0 ? `+${formatARS(liq.coverage_addition_total)}` : '$0,00'}
                        </td>
                        <td className="py-2 px-3 text-right text-rose-600 dark:text-rose-400 whitespace-nowrap">
                          {liq.advances_total > 0 ? `-${formatARS(liq.advances_total)}` : '$0,00'}
                        </td>
                        <td className="py-2 px-3 text-right text-purple-600 dark:text-purple-400 whitespace-nowrap">
                          {formatARS(liq.previous_debt)}
                        </td>
                        <td className="py-2 px-3 text-right font-bold text-slate-900 dark:text-white whitespace-nowrap">
                          {formatARS(liq.net_to_pay)}
                        </td>
                        <td className="py-2 px-3 text-right text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                          {formatARS(liq.paid_amount)}
                        </td>
                        <td className="py-2 px-3 text-right font-extrabold text-amber-600 dark:text-amber-400 whitespace-nowrap">
                          {formatARS(liq.remaining_debt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* 3. Movimientos de Caja */}
          <div>
            <h3 className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider mb-3">
              3. Detalle de Movimientos Registrados ({reportSummary?.movements.filter((m) => m.is_cancelled === 0).length ?? 0} activos)
            </h3>
            {!reportSummary || reportSummary.movements.length === 0 ? (
              <div className="text-xs text-slate-400 py-3">Sin movimientos registrados en esta semana.</div>
            ) : (
              <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 uppercase font-semibold text-[10px]">
                      <th className="py-2 px-3">Fecha</th>
                      <th className="py-2 px-3">Tipo</th>
                      <th className="py-2 px-3">Concepto</th>
                      <th className="py-2 px-3">Categoría</th>
                      <th className="py-2 px-3">Origen</th>
                      <th className="py-2 px-3 text-right">Importe</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                    {reportSummary.movements.map((m) => {
                      const isAnulado = m.is_cancelled === 1;
                      return (
                        <tr key={m.id} className={isAnulado ? 'opacity-55 line-through' : ''}>
                          <td className="py-2 px-3 whitespace-nowrap text-slate-600 dark:text-slate-400">{m.date}</td>
                          <td className="py-2 px-3 whitespace-nowrap font-bold">{m.type}</td>
                          <td className="py-2 px-3 text-slate-800 dark:text-slate-200">
                            {isAnulado ? `[ANULADO] ${m.concept}` : m.concept}
                            {m.employee_name ? ` (${m.employee_name})` : ''}
                          </td>
                          <td className="py-2 px-3 whitespace-nowrap text-slate-600 dark:text-slate-400">{m.category}</td>
                          <td className="py-2 px-3 whitespace-nowrap text-slate-600 dark:text-slate-400">
                            {m.fund_source === 'CAJA' ? 'Caja' : 'Fondos Ext.'}
                          </td>
                          <td
                            className={`py-2 px-3 text-right font-bold whitespace-nowrap ${
                              m.type === 'INGRESO' ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {m.type === 'INGRESO' ? '+' : '-'} {formatARS(m.amount)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Nota de consistencia */}
          <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 rounded-lg text-xs text-slate-600 dark:text-slate-400">
            <strong>Criterio de consistencia aplicado:</strong> Todos los cálculos fueron auditados bajo las reglas de negocio RN-01 a RN-10. Los pagos realizados con fondos externos cancelaron deudas salariales sin afectar el saldo de caja física.
          </div>
        </div>
      )}

      {/* PESTAÑA 2: BITÁCORA DE AUDITORÍA (RF-11, RN-10) */}
      {activeSubTab === 'auditoria' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-wrap items-center gap-3 text-xs transition-colors">
            <div className="flex items-center space-x-1 font-semibold text-slate-700 dark:text-slate-300 w-full sm:w-auto">
              <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>Filtros de Auditoría:</span>
            </div>

            <div className="w-full sm:w-auto">
              <select
                value={auditEntityFilter}
                onChange={(e) => setAuditEntityFilter(e.target.value)}
                className="w-full sm:w-auto border border-slate-200 dark:border-slate-700 rounded-md px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 focus:ring-1 focus:ring-emerald-500"
              >
                <option value="ALL">Todas las entidades</option>
                <option value="movements">Movimientos de Caja</option>
                <option value="liquidations">Liquidaciones</option>
                <option value="salary_payments">Pagos Salariales</option>
                <option value="weeks">Semanas Operativas</option>
                <option value="employees">Personal</option>
                <option value="attendance">Asistencia</option>
                <option value="cash_extractions">Extracciones</option>
              </select>
            </div>

            <div className="w-full sm:w-auto">
              <select
                value={auditUserFilter}
                onChange={(e) => setAuditUserFilter(e.target.value)}
                className="w-full sm:w-auto border border-slate-200 dark:border-slate-700 rounded-md px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 focus:ring-1 focus:ring-emerald-500"
              >
                <option value="ALL">Todos los usuarios</option>
                <option value="Administrador">Administrador</option>
                <option value="Operador">Operador</option>
                <option value="SISTEMA">Sistema</option>
              </select>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden transition-colors">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 uppercase font-semibold text-[10px]">
                    <th className="py-2.5 px-3">Fecha y Hora</th>
                    <th className="py-2.5 px-3">Usuario</th>
                    <th className="py-2.5 px-3">Acción</th>
                    <th className="py-2.5 px-3">Entidad</th>
                    <th className="py-2.5 px-3">Motivo / Descripción</th>
                    <th className="py-2.5 px-3 text-center">Detalle</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                  {loadingAudit ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-400 dark:text-slate-500">
                        Cargando bitácora de auditoría...
                      </td>
                    </tr>
                  ) : filteredLogs.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-400 dark:text-slate-500">
                        No hay registros de auditoría para los filtros seleccionados
                      </td>
                    </tr>
                  ) : (
                    filteredLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/50 transition-colors">
                        <td className="py-2.5 px-3 font-medium text-slate-600 dark:text-slate-400 whitespace-nowrap">
                          {log.timestamp}
                        </td>
                        <td className="py-2.5 px-3 font-bold text-slate-800 dark:text-slate-200 whitespace-nowrap">{log.user}</td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span
                            className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold ${
                              log.action.includes('CANCEL') || log.action.includes('DELETE')
                                ? 'bg-rose-100 dark:bg-rose-950/70 text-rose-800 dark:text-rose-300 dark:border dark:border-rose-800/50'
                                : log.action.includes('UPDATE') || log.action.includes('REOPEN')
                                ? 'bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 dark:border dark:border-amber-800/50'
                                : 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 dark:border dark:border-emerald-800/50'
                            }`}
                          >
                            {log.action}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-slate-600 dark:text-slate-400 font-medium whitespace-nowrap">{log.entity_type}</td>
                        <td className="py-2.5 px-3 text-slate-700 dark:text-slate-300 min-w-[200px]">{log.reason}</td>
                        <td className="py-2.5 px-3 text-center">
                          <button
                            onClick={() => setSelectedAuditLog(log)}
                            className="p-1 text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            title="Ver datos antes y después"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Modal Detalle de Auditoría */}
      {selectedAuditLog && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-xl w-full p-5 sm:p-6 shadow-2xl border border-slate-200 dark:border-slate-800 max-h-[90vh] overflow-y-auto">
            <h3 className="text-base font-bold text-slate-900 dark:text-white mb-1">
              Registro de Auditoría #{selectedAuditLog.id}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
              {selectedAuditLog.action} por {selectedAuditLog.user} ({selectedAuditLog.timestamp})
            </p>

            <div className="space-y-3 text-xs mb-4">
              <div className="p-2.5 bg-slate-50 dark:bg-slate-800/60 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200">
                <strong>Motivo registrado:</strong> {selectedAuditLog.reason}
              </div>

              {selectedAuditLog.previous_data && (
                <div>
                  <span className="font-semibold text-rose-700 dark:text-rose-400 block mb-1">Dato Anterior:</span>
                  <pre className="p-2 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/50 rounded text-[11px] overflow-x-auto text-rose-900 dark:text-rose-200 font-mono">
                    {selectedAuditLog.previous_data}
                  </pre>
                </div>
              )}

              {selectedAuditLog.new_data && (
                <div>
                  <span className="font-semibold text-emerald-700 dark:text-emerald-400 block mb-1">Dato Nuevo:</span>
                  <pre className="p-2 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/50 rounded text-[11px] overflow-x-auto text-emerald-900 dark:text-emerald-200 font-mono">
                    {selectedAuditLog.new_data}
                  </pre>
                </div>
              )}
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setSelectedAuditLog(null)}
                className="px-4 py-2 bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white rounded-lg text-xs font-semibold cursor-pointer"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
