import React, { useState, useEffect } from 'react';
import { Week, Movement, Employee } from '../types';
import {
  getMovements,
  createMovement,
  updateMovement,
  cancelMovement,
  checkDuplicateMovement,
  getCategories,
  getEmployees,
  formatARS,
  getTodayDate,
  formatCurrencyInput,
  parseCurrencyInput
} from '../api';
import {
  PlusCircle,
  AlertTriangle,
  Filter,
  Ban,
  Edit2,
  Clock,
  ArrowUpRight,
  ArrowDownLeft,
  Info,
  CheckCircle2,
  X
} from 'lucide-react';

interface CashRegisterViewProps {
  currentWeek: Week | null;
  userRole: 'Administrador' | 'Operador';
  onRefreshWeek: () => void;
}

export const CashRegisterView: React.FC<CashRegisterViewProps> = ({
  currentWeek,
  userRole,
  onRefreshWeek,
}) => {
  const [movements, setMovements] = useState<Movement[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [categories, setCategories] = useState<{ id: number; type: string; name: string }[]>([]);
  const [loading, setLoading] = useState(false);

  // Filtros
  const [filterType, setFilterType] = useState<string>('ALL');
  const [filterCategory, setFilterCategory] = useState<string>('ALL');
  const [filterFundSource, setFilterFundSource] = useState<string>('ALL');
  const [showCancelled, setShowCancelled] = useState<boolean>(false);

  // Formulario alta / edición de movimiento
  const [showModal, setShowModal] = useState(false);
  const [modalMode, setModalMode] = useState<'create' | 'edit'>('create');
  const [editingMovement, setEditingMovement] = useState<Movement | null>(null);
  const [editReason, setEditReason] = useState('');
  const [statusBanner, setStatusBanner] = useState<{ type: 'success' | 'info'; message: string } | null>(null);
  const [formData, setFormData] = useState({
    date: getTodayDate(),
    type: 'EGRESO' as 'INGRESO' | 'EGRESO',
    amount: '',
    category: 'Compra',
    concept: '',
    fund_source: 'CAJA' as 'CAJA' | 'FONDOS_EXTERNOS',
    related_entity_type: 'OTRO' as 'EMPLEADO' | 'PROVEEDOR' | 'OTRO',
    related_entity_id: '' as string,
    notes: '',
  });

  // Alerta de duplicado
  const [duplicateWarning, setDuplicateWarning] = useState<any>(null);
  const [confirmDuplicateProceed, setConfirmDuplicateProceed] = useState(false);

  // Modal de anulación
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [movementToCancel, setMovementToCancel] = useState<Movement | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  const loadData = async () => {
    if (!currentWeek) return;
    setLoading(true);
    try {
      const [movs, emps, cats] = await Promise.all([
        getMovements({ week_id: currentWeek.id, include_cancelled: showCancelled }),
        getEmployees(),
        getCategories(),
      ]);
      setMovements(movs);
      setEmployees(emps);
      setCategories(cats);
    } catch (err: any) {
      alert(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [currentWeek, showCancelled]);

  const handleOpenModal = (defaultType: 'INGRESO' | 'EGRESO') => {
    const defaultCat = defaultType === 'INGRESO' ? 'Ingreso diario' : 'Compra';
    setModalMode('create');
    setEditingMovement(null);
    setEditReason('');
    setFormData({
      date: getTodayDate(),
      type: defaultType,
      amount: '',
      category: defaultCat,
      concept: '',
      fund_source: 'CAJA',
      related_entity_type: 'OTRO',
      related_entity_id: '',
      notes: '',
    });
    setDuplicateWarning(null);
    setConfirmDuplicateProceed(false);
    setShowModal(true);
  };

  const handleOpenEditModal = (m: Movement) => {
    if (currentWeek?.status === 'CLOSED') {
      alert('No se pueden editar movimientos en una semana cerrada. Reabra la semana primero.');
      return;
    }
    if (m.is_cancelled === 1) {
      alert('No se puede editar un movimiento anulado.');
      return;
    }
    if (m.linked_payment_id) {
      alert('Este movimiento fue generado por un pago salarial. Corríjalo desde la sección Pagos o mediante anulación y nueva carga.');
      return;
    }
    if (m.linked_extraction_id) {
      alert('Este movimiento fue generado por una extracción de caja. Corríjalo desde la sección Cierre o mediante anulación y nueva carga.');
      return;
    }

    setModalMode('edit');
    setEditingMovement(m);
    setEditReason('');
    setFormData({
      date: m.date,
      type: m.type,
      amount: formatCurrencyInput(m.amount),
      category: m.category,
      concept: m.concept,
      fund_source: m.fund_source,
      related_entity_type: (m.related_entity_type as 'EMPLEADO' | 'PROVEEDOR' | 'OTRO') || 'OTRO',
      related_entity_id: m.related_entity_id ? String(m.related_entity_id) : '',
      notes: m.notes || '',
    });
    setDuplicateWarning(null);
    setConfirmDuplicateProceed(false);
    setShowModal(true);
  };

  const buildDuplicatePayload = (amountNum: number) => {
    if (!currentWeek) return null;
    return {
      week_id: currentWeek.id,
      date: formData.date,
      type: formData.type,
      amount: amountNum,
      concept: formData.concept.trim(),
      category: formData.category,
      fund_source: formData.fund_source,
      related_entity_type: formData.related_entity_type === 'OTRO' ? null : formData.related_entity_type,
      related_entity_id: formData.related_entity_id ? Number(formData.related_entity_id) : null,
      user: userRole,
      exclude_movement_id: modalMode === 'edit' && editingMovement ? editingMovement.id : undefined,
    };
  };

  const handleCheckDuplicate = async () => {
    const amountNum = parseCurrencyInput(formData.amount);
    if (!currentWeek || !amountNum || !formData.concept.trim()) return;
    const checkPayload = buildDuplicatePayload(amountNum);
    if (!checkPayload) return;
    try {
      const res = await checkDuplicateMovement(checkPayload);
      if (res.has_potential_duplicate) {
        setDuplicateWarning(res.duplicates);
      } else {
        setDuplicateWarning(null);
      }
    } catch (e) {
      // Ignorar chequeo silencioso
    }
  };

  const handleSubmitMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentWeek) return;
    const amountNum = parseCurrencyInput(formData.amount);
    if (isNaN(amountNum) || amountNum <= 0) {
      alert('Por favor ingrese un importe válido mayor a cero');
      return;
    }
    if (!formData.concept.trim()) {
      alert('Por favor ingrese un concepto descriptivo');
      return;
    }
    if (formData.category === 'Adelanto' && (formData.related_entity_type !== 'EMPLEADO' || !formData.related_entity_id)) {
      alert('Para un Adelanto de sueldo debe seleccionar al empleado asociado (RN-06)');
      return;
    }
    if (formData.related_entity_type === 'EMPLEADO' && !formData.related_entity_id) {
      alert('Debe seleccionar el empleado asociado al movimiento');
      return;
    }
    if (modalMode === 'edit' && editReason.trim().length < 3) {
      alert('El motivo de la modificación es obligatorio (mínimo 3 caracteres) para conservar la auditoría (RF-14, RN-10)');
      return;
    }

    // Si hay advertencia de duplicado y no confirmó aún:
    if (duplicateWarning && !confirmDuplicateProceed) {
      setConfirmDuplicateProceed(true);
      return;
    }

    // Verificación previa al envío por si no hubo blur previo
    if (!duplicateWarning && !confirmDuplicateProceed) {
      const checkPayload = buildDuplicatePayload(amountNum);
      if (checkPayload) {
        try {
          const dupRes = await checkDuplicateMovement(checkPayload);
          if (dupRes.has_potential_duplicate) {
            setDuplicateWarning(dupRes.duplicates);
            setConfirmDuplicateProceed(true);
            return;
          }
        } catch (e) {
          // Ignorar chequeo silencioso
        }
      }
    }

    try {
      const relType = formData.related_entity_type === 'OTRO' ? null : formData.related_entity_type;
      const relId =
        formData.related_entity_type === 'EMPLEADO' && formData.related_entity_id
          ? Number(formData.related_entity_id)
          : null;

      if (modalMode === 'edit' && editingMovement) {
        const res = await updateMovement(editingMovement.id, {
          date: formData.date,
          amount: amountNum,
          concept: formData.concept.trim(),
          category: formData.category,
          fund_source: formData.fund_source,
          related_entity_type: relType,
          related_entity_id: relId,
          notes: formData.notes,
          reason: editReason.trim(),
          user: userRole,
        });
        setStatusBanner({
          type: res.moved_week ? 'info' : 'success',
          message: res.message,
        });
      } else {
        await createMovement({
          week_id: currentWeek.id,
          date: formData.date,
          type: formData.type,
          amount: amountNum,
          concept: formData.concept.trim(),
          category: formData.category,
          fund_source: formData.fund_source,
          related_entity_type: relType,
          related_entity_id: relId,
          notes: formData.notes,
          user: userRole,
        });
      }
      setShowModal(false);
      onRefreshWeek();
      loadData();
    } catch (err: any) {
      alert(err.message);
    }
  };

  const handleConfirmCancel = async () => {
    if (!movementToCancel) return;
    if (!cancelReason.trim()) {
      alert('El motivo de anulación es obligatorio para conservar la auditoría (RF-01, RN-10)');
      return;
    }

    try {
      await cancelMovement(movementToCancel.id, {
        user: userRole,
        reason: cancelReason.trim(),
      });
      setCancelModalOpen(false);
      setMovementToCancel(null);
      setCancelReason('');
      onRefreshWeek();
      loadData();
    } catch (err: any) {
      alert(err.message);
    }
  };

  // Filtrado de movimientos
  const filteredMovements = movements.filter((m) => {
    if (filterType !== 'ALL' && m.type !== filterType) return false;
    if (filterCategory !== 'ALL' && m.category !== filterCategory) return false;
    if (filterFundSource !== 'ALL' && m.fund_source !== filterFundSource) return false;
    return true;
  });

  return (
    <div className="space-y-6">
      {/* Barra superior con acciones de alta */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm transition-colors">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">Libro Diario de Caja</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Registro cronológico de ingresos, egresos, adelantos y gastos operativos
          </p>
        </div>

        <div className="flex items-center space-x-2">
          <button
            onClick={() => handleOpenModal('INGRESO')}
            disabled={currentWeek?.status === 'CLOSED'}
            className="flex items-center space-x-1.5 px-3 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-lg text-xs font-semibold shadow-sm transition-all cursor-pointer disabled:cursor-not-allowed"
          >
            <ArrowUpRight className="w-4 h-4" />
            <span>+ Ingreso</span>
          </button>
          <button
            onClick={() => handleOpenModal('EGRESO')}
            disabled={currentWeek?.status === 'CLOSED'}
            className="flex items-center space-x-1.5 px-3 py-2 bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white rounded-lg text-xs font-semibold shadow-sm transition-all cursor-pointer disabled:cursor-not-allowed"
          >
            <ArrowDownLeft className="w-4 h-4" />
            <span>- Egreso</span>
          </button>
        </div>
      </div>

      {/* Aviso de resultado de edición / traslado */}
      {statusBanner && (
        <div
          className={`flex items-center justify-between gap-3 p-3.5 rounded-xl border text-xs ${
            statusBanner.type === 'info'
              ? 'bg-blue-50 dark:bg-blue-950/50 border-blue-200 dark:border-blue-800/60 text-blue-900 dark:text-blue-200'
              : 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800/60 text-emerald-900 dark:text-emerald-200'
          }`}
        >
          <div className="flex items-center space-x-2">
            {statusBanner.type === 'info' ? (
              <Info className="w-4 h-4 shrink-0 text-blue-600 dark:text-blue-400" />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            )}
            <span className="font-medium">{statusBanner.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusBanner(null)}
            className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
            title="Cerrar aviso"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Filtros */}
      <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-wrap items-center gap-3 text-xs transition-colors">
        <div className="flex items-center space-x-1 text-slate-500 dark:text-slate-400 font-semibold mr-1 w-full sm:w-auto">
          <Filter className="w-3.5 h-3.5" />
          <span>Filtros:</span>
        </div>

        <div className="w-full sm:w-auto">
          <select
            value={filterType}
            onChange={(e) => setFilterType(e.target.value)}
            className="w-full sm:w-auto border border-slate-200 dark:border-slate-700 rounded-md px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-medium focus:ring-1 focus:ring-emerald-500"
          >
            <option value="ALL">Todos los tipos</option>
            <option value="INGRESO">Solo Ingresos</option>
            <option value="EGRESO">Solo Egresos</option>
          </select>
        </div>

        <div className="w-full sm:w-auto">
          <select
            value={filterFundSource}
            onChange={(e) => setFilterFundSource(e.target.value)}
            className="w-full sm:w-auto border border-slate-200 dark:border-slate-700 rounded-md px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-medium focus:ring-1 focus:ring-emerald-500"
          >
            <option value="ALL">Cualquier origen</option>
            <option value="CAJA">Solo Caja</option>
            <option value="FONDOS_EXTERNOS">Solo Fondos Externos</option>
          </select>
        </div>

        <div className="w-full sm:w-auto">
          <select
            value={filterCategory}
            onChange={(e) => setFilterCategory(e.target.value)}
            className="w-full sm:w-auto border border-slate-200 dark:border-slate-700 rounded-md px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-medium focus:ring-1 focus:ring-emerald-500"
          >
            <option value="ALL">Todas las categorías</option>
            {categories.map((c) => (
              <option key={c.id} value={c.name}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <label className="flex items-center space-x-1.5 w-full sm:w-auto sm:ml-auto text-slate-600 dark:text-slate-300 cursor-pointer">
          <input
            type="checkbox"
            checked={showCancelled}
            onChange={(e) => setShowCancelled(e.target.checked)}
            className="rounded text-emerald-600 focus:ring-emerald-500"
          />
          <span>Mostrar anulados</span>
        </label>
      </div>

      {/* Tabla cronológica de movimientos (RF-01) */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden transition-colors">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 uppercase font-semibold text-[11px] tracking-wider">
                <th className="py-3 px-4">Fecha</th>
                <th className="py-3 px-4">Tipo</th>
                <th className="py-3 px-4">Concepto / Referencia</th>
                <th className="py-3 px-4">Categoría</th>
                <th className="py-3 px-4">Origen</th>
                <th className="py-3 px-4 text-right">Importe</th>
                <th className="py-3 px-4 text-center">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
              {filteredMovements.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400 dark:text-slate-500">
                    No hay movimientos registrados para los filtros seleccionados
                  </td>
                </tr>
              ) : (
                filteredMovements.map((m) => {
                  const isAnulado = m.is_cancelled === 1;
                  const isWeekClosed = currentWeek?.status === 'CLOSED';
                  const isLinkedPayment = Boolean(m.linked_payment_id);
                  const isLinkedExtraction = Boolean(m.linked_extraction_id);
                  const isLinked = isLinkedPayment || isLinkedExtraction;
                  const canEdit = !isAnulado && !isWeekClosed && !isLinked;
                  const editDisabledTitle = isWeekClosed
                    ? 'Semana cerrada: reabra la semana para editar'
                    : isLinkedPayment
                    ? 'Generado por pago salarial: corrija desde Pagos o mediante anulación y nueva carga'
                    : isLinkedExtraction
                    ? 'Generado por extracción de caja: corrija desde Cierre o mediante anulación y nueva carga'
                    : 'Editar movimiento';
                  return (
                    <tr
                      key={m.id}
                      className={`hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition-colors ${
                        isAnulado ? 'bg-slate-50/40 dark:bg-slate-800/20 opacity-60' : ''
                      }`}
                    >
                      <td className="py-3 px-4 whitespace-nowrap text-slate-600 dark:text-slate-400 font-medium">
                        {m.date}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                            m.type === 'INGRESO'
                              ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 dark:border dark:border-emerald-800/40'
                              : 'bg-rose-100 dark:bg-rose-950/70 text-rose-800 dark:text-rose-300 dark:border dark:border-rose-800/40'
                          }`}
                        >
                          {m.type}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-800 dark:text-slate-200">
                          {isAnulado && <span className="text-rose-600 dark:text-rose-400 font-bold mr-1">[ANULADO]</span>}
                          {m.concept}
                        </div>
                        {m.employee_name && (
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            Empleado: <span className="font-medium text-slate-700 dark:text-slate-300">{m.employee_name}</span>
                          </div>
                        )}
                        {!m.employee_name && m.related_entity_type === 'PROVEEDOR' && (
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            Entidad: <span className="font-medium text-slate-700 dark:text-slate-300">Proveedor</span>
                          </div>
                        )}
                        {isLinked && (
                          <div className="text-[10px] text-amber-700 dark:text-amber-400 mt-0.5">
                            {isLinkedPayment
                              ? 'Vinculado a Pago Salarial (corregir desde Pagos o mediante anulación y nueva carga)'
                              : 'Vinculado a Extracción de Caja (corregir desde Cierre o mediante anulación y nueva carga)'}
                          </div>
                        )}
                        {isAnulado && m.cancelled_reason && (
                          <div className="text-[10px] text-rose-600 dark:text-rose-400 italic mt-0.5">
                            Motivo anulación: {m.cancelled_reason} (por {m.cancelled_by || 'Admin'})
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className="px-2 py-0.5 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 rounded text-[11px]">
                          {m.category}
                        </span>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold ${
                            m.fund_source === 'CAJA'
                              ? 'bg-blue-50 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800/50'
                              : 'bg-amber-50 dark:bg-amber-950/70 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800/50'
                          }`}
                        >
                          {m.fund_source === 'CAJA' ? 'Caja Operativa' : 'Fondos Externos'}
                        </span>
                      </td>
                      <td
                        className={`py-3 px-4 text-right whitespace-nowrap font-bold text-sm ${
                          m.type === 'INGRESO' ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                        } ${isAnulado ? 'line-through' : ''}`}
                      >
                        {m.type === 'INGRESO' ? '+' : '-'} {formatARS(m.amount)}
                      </td>
                      <td className="py-3 px-4 text-center whitespace-nowrap">
                        {!isAnulado && (
                          <div className="inline-flex items-center justify-center space-x-1">
                            <button
                              type="button"
                              onClick={() => handleOpenEditModal(m)}
                              disabled={!canEdit}
                              title={editDisabledTitle}
                              aria-label={`Editar movimiento ${m.id}`}
                              className="p-1 text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 rounded hover:bg-blue-50 dark:hover:bg-blue-950/50 transition-colors disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setMovementToCancel(m);
                                setCancelReason('');
                                setCancelModalOpen(true);
                              }}
                              disabled={isWeekClosed || isLinkedPayment}
                              title={
                                isWeekClosed
                                  ? 'Semana cerrada: reabra la semana para anular'
                                  : isLinkedPayment
                                  ? 'Generado por pago salarial: anúlelo desde la sección Pagos'
                                  : 'Anular movimiento conservando trazabilidad'
                              }
                              aria-label={`Anular movimiento ${m.id}`}
                              className="p-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded hover:bg-rose-50 dark:hover:bg-rose-950/50 transition-colors disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                            >
                              <Ban className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Alta / Edición de Movimiento */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 dark:border-slate-800 animate-in fade-in duration-150 max-h-[95vh] overflow-y-auto">
            <div className="flex items-center justify-between gap-2 mb-1">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {modalMode === 'edit' && editingMovement
                  ? `Editar Movimiento #${editingMovement.id}`
                  : `Registrar ${formData.type === 'INGRESO' ? 'Ingreso' : 'Egreso'} de Fondos`}
              </h3>
              <span
                className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                  formData.type === 'INGRESO'
                    ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/40'
                    : 'bg-rose-100 dark:bg-rose-950/70 text-rose-800 dark:text-rose-300 border border-rose-200 dark:border-rose-800/40'
                }`}
              >
                {formData.type} {modalMode === 'edit' ? '(fijo)' : ''}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
              {modalMode === 'edit'
                ? 'Modifique los datos necesarios. El tipo y el identificador no cambian, y la modificación quedará en la bitácora.'
                : 'Complete los datos del movimiento. Se validará contra duplicados (RF-01).'}
            </p>

            <form onSubmit={handleSubmitMovement} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <div className="flex justify-between items-center mb-1">
                    <label className="block text-slate-700 dark:text-slate-300 font-semibold">Fecha</label>
                    <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-medium">
                      {modalMode === 'edit' ? 'Reasigna semana si cambia' : 'Predeterminada hoy (editable)'}
                    </span>
                  </div>
                  <input
                    type="date"
                    required
                    value={formData.date}
                    onChange={(e) => {
                      setFormData({ ...formData, date: e.target.value });
                      setDuplicateWarning(null);
                      setConfirmDuplicateProceed(false);
                    }}
                    className="w-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-lg p-2 focus:ring-2 focus:ring-emerald-500 font-medium text-slate-800 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 font-semibold mb-1">Importe ($ ARS)</label>
                  <div className="relative">
                    <span className="absolute left-3 top-2 text-slate-400 dark:text-slate-500 font-bold text-xs select-none">$</span>
                    <input
                      type="text"
                      inputMode="decimal"
                      required
                      placeholder="0"
                      value={formData.amount}
                      onChange={(e) => {
                        setFormData({ ...formData, amount: formatCurrencyInput(e.target.value) });
                        setDuplicateWarning(null);
                        setConfirmDuplicateProceed(false);
                      }}
                      onBlur={handleCheckDuplicate}
                      className="w-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-lg p-2 pl-7 font-bold text-slate-900 dark:text-white focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-slate-700 dark:text-slate-300 font-semibold mb-1">Concepto</label>
                <input
                  type="text"
                  required
                  placeholder="Ej: Pago a proveedor de insumos, Adelanto Ariel..."
                  value={formData.concept}
                  onChange={(e) => {
                    setFormData({ ...formData, concept: e.target.value });
                    setDuplicateWarning(null);
                    setConfirmDuplicateProceed(false);
                  }}
                  onBlur={handleCheckDuplicate}
                  className="w-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-lg p-2 text-slate-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 font-semibold mb-1">Categoría</label>
                  <select
                    value={formData.category}
                    onChange={(e) => {
                      const nextCat = e.target.value;
                      const isEmpCat = nextCat === 'Adelanto' || nextCat.includes('Pago');
                      setFormData((prev) => ({
                        ...prev,
                        category: nextCat,
                        related_entity_type: isEmpCat
                          ? 'EMPLEADO'
                          : prev.related_entity_type === 'EMPLEADO'
                          ? 'OTRO'
                          : prev.related_entity_type,
                        related_entity_id: isEmpCat ? prev.related_entity_id : '',
                      }));
                    }}
                    className="w-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg p-2 focus:ring-2 focus:ring-emerald-500"
                  >
                    {categories
                      .filter((c) => c.type === formData.type)
                      .map((c) => (
                        <option key={c.id} value={c.name}>
                          {c.name}
                        </option>
                      ))}
                  </select>
                </div>

                <div>
                  <label className="block text-slate-700 dark:text-slate-300 font-semibold mb-1">Origen de Fondos</label>
                  <select
                    value={formData.fund_source}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        fund_source: e.target.value as 'CAJA' | 'FONDOS_EXTERNOS',
                      })
                    }
                    className="w-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg p-2 focus:ring-2 focus:ring-emerald-500 font-semibold"
                  >
                    <option value="CAJA">Caja Operativa (Modifica saldo)</option>
                    <option value="FONDOS_EXTERNOS">Fondos Externos (No toca caja)</option>
                  </select>
                </div>
              </div>

              {/* Entidad relacionada editable (RF-14) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 font-semibold mb-1">
                    Entidad Relacionada
                  </label>
                  <select
                    value={formData.related_entity_type}
                    onChange={(e) => {
                      const nextType = e.target.value as 'EMPLEADO' | 'PROVEEDOR' | 'OTRO';
                      setFormData({
                        ...formData,
                        related_entity_type: nextType,
                        related_entity_id: nextType === 'EMPLEADO' ? formData.related_entity_id : '',
                      });
                      setDuplicateWarning(null);
                      setConfirmDuplicateProceed(false);
                    }}
                    className="w-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg p-2 focus:ring-2 focus:ring-emerald-500"
                  >
                    <option value="OTRO">Ninguna / Otro</option>
                    <option value="EMPLEADO">Empleado</option>
                    <option value="PROVEEDOR">Proveedor</option>
                  </select>
                </div>

                {formData.related_entity_type === 'EMPLEADO' && (
                  <div>
                    <label className="block text-slate-700 dark:text-slate-300 font-semibold mb-1">
                      Empleado Asociado
                    </label>
                    <select
                      required
                      value={formData.related_entity_id}
                      onChange={(e) => {
                        setFormData({
                          ...formData,
                          related_entity_type: 'EMPLEADO',
                          related_entity_id: e.target.value,
                        });
                        setDuplicateWarning(null);
                        setConfirmDuplicateProceed(false);
                      }}
                      className="w-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg p-2 focus:ring-2 focus:ring-emerald-500"
                    >
                      <option value="">Seleccione empleado...</option>
                      {employees.map((emp) => (
                        <option key={emp.id} value={emp.id}>
                          {emp.name} (Sueldo: {formatARS(emp.weekly_salary)})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-slate-700 dark:text-slate-300 font-semibold mb-1">Observaciones</label>
                <textarea
                  rows={2}
                  placeholder="Detalles adicionales opcionales..."
                  value={formData.notes}
                  onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                  className="w-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 rounded-lg p-2 focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              {/* Motivo obligatorio en edición (RF-14, RN-10) */}
              {modalMode === 'edit' && (
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 font-semibold mb-1">
                    Motivo de la modificación (Obligatorio para auditoría)
                  </label>
                  <textarea
                    rows={2}
                    required
                    minLength={3}
                    placeholder="Ej: Corrección de importe cargado, ajuste de categoría o fecha..."
                    value={editReason}
                    onChange={(e) => setEditReason(e.target.value)}
                    className="w-full border border-blue-300 dark:border-blue-800 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 rounded-lg p-2 focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              )}

              {/* Alerta de Duplicado (RF-01) */}
              {duplicateWarning && (
                <div className="bg-amber-50 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-700/60 rounded-lg p-3 text-amber-900 dark:text-amber-200 flex items-start space-x-2">
                  <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  <div>
                    <h5 className="font-bold">Advertencia de posible duplicado (RF-01)</h5>
                    <p className="text-[11px] mt-0.5">
                      Existe ya otro movimiento en la misma fecha ({formData.date}) por importe de {formatARS(parseCurrencyInput(formData.amount))}.
                    </p>
                    <p className="text-[11px] font-semibold mt-1">
                      ¿Confirma que desea guardar este movimiento duplicado?
                    </p>
                  </div>
                </div>
              )}

              <div className="flex justify-end space-x-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 font-medium cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className={`px-4 py-2 rounded-lg text-white font-bold transition-colors cursor-pointer ${
                    duplicateWarning && !confirmDuplicateProceed
                      ? 'bg-amber-600 hover:bg-amber-700'
                      : modalMode === 'edit'
                      ? 'bg-blue-600 hover:bg-blue-700'
                      : 'bg-emerald-600 hover:bg-emerald-700'
                  }`}
                >
                  {duplicateWarning && !confirmDuplicateProceed
                    ? 'Revisar / Continuar'
                    : modalMode === 'edit'
                    ? 'Guardar Cambios'
                    : 'Guardar Movimiento'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal de Anulación con Motivo Obligatorio (RN-10) */}
      {cancelModalOpen && movementToCancel && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-5 sm:p-6 shadow-2xl border border-slate-200 dark:border-slate-800 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center space-x-2 text-rose-600 dark:text-rose-400 mb-2">
              <AlertTriangle className="w-5 h-5" />
              <h3 className="text-base font-bold text-slate-900 dark:text-white">Anulación de Movimiento #{movementToCancel.id}</h3>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 mb-4">
              Por norma de consistencia y auditoría (RF-01, RN-10), la anulación no borra el registro físico y requiere motivo explícito.
            </p>

            <div className="bg-slate-50 dark:bg-slate-800/60 p-3 rounded-lg border border-slate-200 dark:border-slate-800 text-xs mb-4 text-slate-700 dark:text-slate-300">
              <div><strong>Concepto:</strong> {movementToCancel.concept}</div>
              <div><strong>Fecha:</strong> {movementToCancel.date}</div>
              <div><strong>Importe:</strong> {formatARS(movementToCancel.amount)} ({movementToCancel.type})</div>
            </div>

            <div className="space-y-2 mb-4 text-xs">
              <label className="block text-slate-700 dark:text-slate-300 font-semibold">
                Motivo de la anulación (Obligatorio)
              </label>
              <textarea
                rows={3}
                required
                placeholder="Indique claramente por qué se anula este movimiento..."
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                className="w-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 rounded-lg p-2 focus:ring-2 focus:ring-rose-500"
              />
            </div>

            <div className="flex justify-end space-x-2">
              <button
                type="button"
                onClick={() => setCancelModalOpen(false)}
                className="px-4 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold cursor-pointer"
              >
                Volver
              </button>
              <button
                type="button"
                onClick={handleConfirmCancel}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-bold shadow-sm cursor-pointer"
              >
                Confirmar Anulación
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
