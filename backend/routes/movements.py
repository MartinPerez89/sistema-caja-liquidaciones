from fastapi import APIRouter, HTTPException, Query
from typing import List, Dict, Any, Optional
import datetime
import sqlite3
from ..database import get_db
from ..models import MovementCreate, MovementUpdate, MovementCancel
from ..rules_engine import log_audit, sync_week_and_subsequent_open_liquidations, round_money

router = APIRouter(prefix="/api/movements", tags=["movements"])

def _resolve_week_for_date(cursor: sqlite3.Cursor, date_str: str) -> Optional[sqlite3.Row]:
    cursor.execute("""
        SELECT id, week_code, status, start_date
        FROM weeks
        WHERE ? BETWEEN start_date AND end_date
    """, (date_str,))
    return cursor.fetchone()

def _validate_movement_fields(
    cursor: sqlite3.Cursor,
    movement_type: str,
    date_str: str,
    amount: float,
    concept: str,
    category: str,
    related_entity_type: Optional[str],
    related_entity_id: Optional[int],
):
    """Validación compartida para alta y edición de movimientos (RF-01, RF-14)."""
    try:
        datetime.date.fromisoformat(date_str)
    except ValueError:
        raise HTTPException(status_code=400, detail="Formato de fecha inválido. Utilice el formato AAAA-MM-DD.")

    amount_rounded = round_money(amount)
    if amount_rounded <= 0:
        raise HTTPException(status_code=400, detail="El importe debe ser mayor a cero.")

    concept_clean = (concept or "").strip()
    if not concept_clean:
        raise HTTPException(status_code=400, detail="El concepto es obligatorio.")

    category_clean = (category or "").strip()
    if not category_clean:
        raise HTTPException(status_code=400, detail="La categoría es obligatoria.")

    cursor.execute("SELECT type FROM categories WHERE name = ?", (category_clean,))
    cat_row = cursor.fetchone()
    if cat_row and cat_row["type"] != movement_type:
        raise HTTPException(
            status_code=400,
            detail=f"La categoría '{category_clean}' no corresponde al tipo de movimiento {movement_type}."
        )

    rel_type = related_entity_type
    rel_id = related_entity_id
    if rel_type in (None, "OTRO"):
        rel_type = None
        rel_id = None
    elif rel_type == "EMPLEADO":
        if not rel_id:
            raise HTTPException(status_code=400, detail="Debe seleccionar el empleado asociado al movimiento.")
        cursor.execute("SELECT id FROM employees WHERE id = ?", (rel_id,))
        if not cursor.fetchone():
            raise HTTPException(status_code=404, detail="El empleado asociado no existe.")

    return amount_rounded, concept_clean, category_clean, rel_type, rel_id

def perform_check_duplicate(conn: sqlite3.Connection, payload: MovementCreate) -> Dict[str, Any]:
    """
    RF-01: Advertir sobre posibles duplicaciones cuando coincidan fecha, importe, concepto y beneficiario.
    Soporta exclusión del propio movimiento cuando se está editando (RF-14).
    """
    cursor = conn.cursor()
    matched_week = _resolve_week_for_date(cursor, payload.date)
    target_week_id = matched_week["id"] if matched_week else payload.week_id

    query = """
        SELECT id, date, amount, concept, category, fund_source, is_cancelled
        FROM movements
        WHERE week_id = ?
          AND date = ?
          AND amount = ?
          AND type = ?
          AND is_cancelled = 0
          AND (
            concept LIKE ?
            OR (related_entity_type = ? AND related_entity_id = ?)
          )
    """
    params: List[Any] = [
        target_week_id,
        payload.date,
        round_money(payload.amount),
        payload.type,
        f"%{payload.concept.strip()}%",
        payload.related_entity_type or "",
        payload.related_entity_id or 0
    ]
    if payload.exclude_movement_id is not None:
        query += " AND id != ?"
        params.append(payload.exclude_movement_id)

    cursor.execute(query, params)
    matches = [dict(r) for r in cursor.fetchall()]
    return {
        "has_potential_duplicate": len(matches) > 0,
        "count": len(matches),
        "duplicates": matches
    }

def perform_update_movement(conn: sqlite3.Connection, movement_id: int, payload: MovementUpdate) -> Dict[str, Any]:
    """
    RF-14, RF-01, RN-10:
    Edición de movimiento activo en semana abierta, sin vínculos a pagos salariales
    ni extracciones de caja, con motivo obligatorio, reasignación de semana si cambia la fecha,
    auditoría completa (antes/después) y recálculo de saldos y liquidaciones.
    Todas las validaciones se ejecutan antes de persistir cambios.
    """
    cursor = conn.cursor()
    cursor.execute("SELECT * FROM movements WHERE id = ?", (movement_id,))
    old_row = cursor.fetchone()
    if not old_row:
        raise HTTPException(status_code=404, detail="Movimiento no encontrado")
    if old_row["is_cancelled"] == 1:
        raise HTTPException(status_code=400, detail="No se puede editar un movimiento que ya fue anulado")

    old_data = dict(old_row)
    old_week_id = old_data["week_id"]

    # Regla 1: Verificar que la semana origen esté abierta
    cursor.execute("SELECT id, week_code, status, start_date FROM weeks WHERE id = ?", (old_week_id,))
    old_week = cursor.fetchone()
    if not old_week:
        raise HTTPException(status_code=404, detail="La semana asociada al movimiento no fue encontrada")
    if old_week["status"] == "CLOSED":
        raise HTTPException(
            status_code=400,
            detail=f"No se pueden editar movimientos de una semana cerrada ({old_week['week_code']}). Debe reabrir la semana antes de modificar registros."
        )

    # Regla 6: Rechazar movimientos vinculados a pagos salariales o extracciones de caja
    cursor.execute("SELECT id FROM salary_payments WHERE movement_id = ?", (movement_id,))
    if cursor.fetchone():
        raise HTTPException(
            status_code=400,
            detail="Este movimiento fue generado por un pago salarial y posee registros relacionados. Corríjalo desde la sección Pagos o mediante anulación y nueva carga."
        )

    cursor.execute("SELECT id FROM cash_extractions WHERE movement_id = ?", (movement_id,))
    if cursor.fetchone():
        raise HTTPException(
            status_code=400,
            detail="Este movimiento fue generado por una extracción de caja y posee registros relacionados. Corríjalo desde la sección Cierre o mediante anulación y nueva carga."
        )

    # Regla 2: Motivo obligatorio
    reason_clean = (payload.reason or "").strip()
    if len(reason_clean) < 3:
        raise HTTPException(
            status_code=400,
            detail="El motivo de la modificación es obligatorio (mínimo 3 caracteres) para conservar la auditoría."
        )

    # Regla 4: Validaciones compartidas de importe, fecha y campos obligatorios
    target_date = (payload.date if payload.date else old_data["date"]).strip()
    amount_rounded, concept_clean, category_clean, rel_type, rel_id = _validate_movement_fields(
        cursor,
        old_data["type"],
        target_date,
        payload.amount,
        payload.concept,
        payload.category,
        payload.related_entity_type,
        payload.related_entity_id,
    )

    # Regla 3: Validar semana destino cuando cambia la fecha
    if target_date != old_data["date"]:
        matched_week = _resolve_week_for_date(cursor, target_date)
        if not matched_week:
            raise HTTPException(
                status_code=400,
                detail=f"La fecha {target_date} no pertenece a ninguna semana operativa configurada."
            )
        if matched_week["status"] == "CLOSED":
            raise HTTPException(
                status_code=400,
                detail=f"La semana correspondiente a la fecha {target_date} ({matched_week['week_code']}) está cerrada. Debe reabrirla antes de trasladar movimientos."
            )
        new_week_id = matched_week["id"]
    else:
        new_week_id = old_week_id

    # Persistencia atómica (el tipo e id no se modifican)
    cursor.execute("""
        UPDATE movements
        SET week_id = ?,
            date = ?,
            amount = ?,
            concept = ?,
            category = ?,
            fund_source = ?,
            related_entity_type = ?,
            related_entity_id = ?,
            notes = ?,
            updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
    """, (
        new_week_id,
        target_date,
        amount_rounded,
        concept_clean,
        category_clean,
        payload.fund_source,
        rel_type,
        rel_id,
        payload.notes or "",
        movement_id
    ))

    cursor.execute("SELECT * FROM movements WHERE id = ?", (movement_id,))
    new_data = dict(cursor.fetchone())

    # Registrar trazabilidad en auditoría (usuario, timestamp automático, antes, después y motivo)
    log_audit(
        conn, payload.user, "UPDATE_MOVEMENT", "movements", str(movement_id),
        old_data, new_data, reason_clean
    )

    # Regla 5: Recalcular liquidaciones de la semana anterior, nueva y abiertas posteriores
    sync_week_and_subsequent_open_liquidations(conn, old_week_id, new_week_id)

    return {
        "message": (
            f"Movimiento actualizado y trasladado a la semana correspondiente a {target_date}"
            if new_week_id != old_week_id
            else "Movimiento modificado correctamente y registrado en auditoría"
        ),
        "movement": new_data,
        "moved_week": new_week_id != old_week_id,
        "old_week_id": old_week_id,
        "new_week_id": new_week_id
    }

@router.get("")
def list_movements(
    week_id: Optional[int] = None,
    date: Optional[str] = None,
    type: Optional[str] = None,
    category: Optional[str] = None,
    fund_source: Optional[str] = None,
    include_cancelled: bool = True
):
    with get_db() as conn:
        cursor = conn.cursor()
        query = """
            SELECT m.*, 
                   e.name as employee_name,
                   (SELECT sp.id FROM salary_payments sp WHERE sp.movement_id = m.id LIMIT 1) as linked_payment_id,
                   (SELECT ce.id FROM cash_extractions ce WHERE ce.movement_id = m.id LIMIT 1) as linked_extraction_id
            FROM movements m
            LEFT JOIN employees e ON m.related_entity_type = 'EMPLEADO' AND m.related_entity_id = e.id
            WHERE 1=1
        """
        params = []
        if week_id is not None:
            query += " AND m.week_id = ?"
            params.append(week_id)
        if date:
            query += " AND m.date = ?"
            params.append(date)
        if type:
            query += " AND m.type = ?"
            params.append(type)
        if category:
            query += " AND m.category = ?"
            params.append(category)
        if fund_source:
            query += " AND m.fund_source = ?"
            params.append(fund_source)
        if not include_cancelled:
            query += " AND m.is_cancelled = 0"

        query += " ORDER BY m.date DESC, m.id DESC"
        cursor.execute(query, params)
        movements = [dict(row) for row in cursor.fetchall()]
        return movements

@router.get("/categories")
def list_categories():
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM categories ORDER BY type, name")
        return [dict(row) for row in cursor.fetchall()]

@router.post("/check-duplicate")
def check_duplicate(payload: MovementCreate):
    """
    RF-01: Advertir sobre posibles duplicaciones cuando coincidan fecha, importe, concepto y beneficiario.
    """
    with get_db() as conn:
        return perform_check_duplicate(conn, payload)

def perform_cancel_movement(conn: sqlite3.Connection, movement_id: int, payload: MovementCancel) -> Dict[str, Any]:
    """
    RF-01, RN-10: Anulación sin borrado físico, conservando trazabilidad.
    Rechaza anulación en semanas cerradas y en movimientos vinculados a pagos salariales.
    """
    cursor = conn.cursor()
    cursor.execute("""
        SELECT m.*, w.status as week_status, w.week_code as week_code
        FROM movements m
        JOIN weeks w ON m.week_id = w.id
        WHERE m.id = ?
    """, (movement_id,))
    old_row = cursor.fetchone()
    if not old_row:
        raise HTTPException(status_code=404, detail="Movimiento no encontrado")
    if old_row["week_status"] == "CLOSED":
        raise HTTPException(
            status_code=400,
            detail=f"No se pueden anular movimientos de una semana cerrada ({old_row['week_code']}). Debe reabrir la semana primero."
        )
    if old_row["is_cancelled"] == 1:
        raise HTTPException(status_code=400, detail="El movimiento ya se encuentra anulado")

    cursor.execute("SELECT id FROM salary_payments WHERE movement_id = ?", (movement_id,))
    if cursor.fetchone():
        raise HTTPException(
            status_code=400,
            detail="Este movimiento está vinculado a un pago salarial. Anúlelo desde la sección Pagos para mantener la consistencia de la liquidación."
        )

    reason_clean = (payload.reason or "").strip()
    if len(reason_clean) < 3:
        raise HTTPException(status_code=400, detail="El motivo de anulación es obligatorio (mínimo 3 caracteres)")

    old_data = dict(old_row)

    cursor.execute("""
        UPDATE movements
        SET is_cancelled = 1,
            cancelled_reason = ?,
            cancelled_at = CURRENT_TIMESTAMP,
            cancelled_by = ?
        WHERE id = ?
    """, (reason_clean, payload.user, movement_id))

    log_audit(
        conn, payload.user, "CANCEL_MOVEMENT", "movements", str(movement_id),
        old_data, {"is_cancelled": 1, "cancelled_reason": reason_clean}, reason_clean
    )

    sync_week_and_subsequent_open_liquidations(conn, old_data["week_id"])

    return {"message": "Movimiento anulado correctamente conservando trazabilidad"}

@router.post("")
def create_movement(payload: MovementCreate):
    with get_db() as conn:
        cursor = conn.cursor()

        target_date = payload.date.strip()
        amount_rounded, concept_clean, category_clean, rel_type, rel_id = _validate_movement_fields(
            cursor,
            payload.type,
            target_date,
            payload.amount,
            payload.concept,
            payload.category,
            payload.related_entity_type,
            payload.related_entity_id,
        )

        # Asignar la semana correspondiente a la fecha del movimiento (RN-01)
        target_week_id = payload.week_id
        matched_week = _resolve_week_for_date(cursor, target_date)
        if matched_week:
            target_week_id = matched_week["id"]
            if matched_week["status"] == "CLOSED":
                raise HTTPException(status_code=400, detail=f"La semana correspondiente a la fecha {target_date} está cerrada")
        else:
            cursor.execute("SELECT status FROM weeks WHERE id = ?", (payload.week_id,))
            week = cursor.fetchone()
            if not week:
                raise HTTPException(status_code=404, detail="Semana no encontrada")
            if week["status"] == "CLOSED":
                raise HTTPException(status_code=400, detail="No se pueden registrar movimientos en una semana cerrada")

        # Inserción con la fecha seleccionada y editable por el usuario
        cursor.execute("""
            INSERT INTO movements (
                week_id, date, type, amount, concept, category, 
                fund_source, related_entity_type, related_entity_id, notes
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            target_week_id,
            target_date,
            payload.type,
            amount_rounded,
            concept_clean,
            category_clean,
            payload.fund_source,
            rel_type,
            rel_id,
            payload.notes or ""
        ))
        new_id = cursor.lastrowid

        cursor.execute("SELECT * FROM movements WHERE id = ?", (new_id,))
        created_data = dict(cursor.fetchone())

        # Auditoría
        log_audit(
            conn, payload.user, "CREATE_MOVEMENT", "movements", str(new_id),
            None, created_data, f"Alta de movimiento {payload.type}: ${amount_rounded} ({category_clean}) - Fecha: {target_date}"
        )

        # Si es un adelanto o pago a empleado, sincronizar liquidaciones (y semanas abiertas posteriores)
        if category_clean in ['Adelanto', 'Pago semanal', 'Pago del día'] or rel_type == 'EMPLEADO':
            sync_week_and_subsequent_open_liquidations(conn, target_week_id, payload.week_id)

        return {"id": new_id, "message": "Movimiento registrado con éxito"}

@router.put("/{movement_id}")
def update_movement(movement_id: int, payload: MovementUpdate):
    """
    RF-14, RF-01, RN-10: Modificación de movimiento conservando registro previo en auditoría y motivo obligatorio.
    """
    with get_db() as conn:
        return perform_update_movement(conn, movement_id, payload)

@router.post("/{movement_id}/cancel")
def cancel_movement(movement_id: int, payload: MovementCancel):
    """
    RF-01, RN-10: Anulación sin borrado físico, conservando trazabilidad.
    """
    with get_db() as conn:
        return perform_cancel_movement(conn, movement_id, payload)
