"""Pruebas del mapeo de la planilla (sin red). Ejecutar: uv run --with pytest --with openpyxl pytest scripts/test_importar.py"""
import importlib.util
from pathlib import Path

import pytest

spec = importlib.util.spec_from_file_location("imp", Path(__file__).with_name("importar-planilla.py"))
imp = importlib.util.module_from_spec(spec)
spec.loader.exec_module(imp)

EST = {"pendiente": "pendiente", "en ejecución": "en_ejecucion", "ejecutado": "ejecutado", "n/a": "na"}


def fila(**kw):
    base = {
        "ID": "GT-2025-001", "Año": 2025.0, "Cliente": "Bechtel", "Proyecto / descripción": "Obra",
        "Cotización": "PBE1", "OC": "560896", "Probe": "1825", "Valor Neto": 1000.0, "Valor Total": 1190,
        "Estado Cotización": "OK", "Estado OC": "OK", "Estado Probe": "OK",
        "Estado Facturación": "Facturado", "Factura": "Fact. # 729", "Estado Pago": "Pagado",
    }
    base.update(kw)
    return base


def test_factura_numero_y_pago():
    r, _ = imp.mapear_fila(fila(), EST)
    assert r["factura_numero"] == "729" and r["factura_key"] == "729"
    assert r["estado_pago"] == "pagado" and r["estado_ejecucion"] == "pendiente"
    assert r["override_cotizacion"] is None and r["override_oc"] is None  # coincide con lo derivado


def test_monto_manual_sin_neto():
    r, _ = imp.mapear_fila(fila(**{"Valor Neto": None, "Valor Total": 119000}), EST)
    assert r["monto_manual"] and r["valor_neto"] == 100000 and r["iva"] == 19000 and r["valor_total"] == 119000


def test_con_neto_solo_envia_neto():
    r, _ = imp.mapear_fila(fila(), EST)
    assert not r["monto_manual"] and r["iva"] is None and r["valor_total"] is None


def test_facturado_sin_numero_genera_clave_por_proyecto():
    r, av = imp.mapear_fila(fila(Factura=None), EST)
    assert r["factura_numero"] is None and r["factura_key"] == "SIN-GT-2025-001" and av


def test_override_cuando_difiere():
    r, _ = imp.mapear_fila(fila(**{"Estado OC": "N/A", "Probe": None, "Estado Probe": "OK"}), EST)
    assert r["override_oc"] == "na" and r["override_probe"] == "ok"


def test_rechazo_no_es_override():
    r, av = imp.mapear_fila(fila(**{"Estado Cotización": "Rechazo"}), EST)
    assert r["override_cotizacion"] is None and any("Rechazo" in a for a in av)


def test_sin_factura_ni_pago():
    r, _ = imp.mapear_fila(fila(Factura=None, **{"Estado Facturación": "Pendiente", "Estado Pago": None}), EST)
    assert not r["tiene_factura"] and r["factura_key"] is None


def test_errores():
    with pytest.raises(imp.ErrorImportacion):
        imp.mapear_fila(fila(ID="X-1"), EST)
    with pytest.raises(imp.ErrorImportacion):
        imp.mapear_fila(fila(Año=2026.0), EST)
    with pytest.raises(imp.ErrorImportacion):
        imp.mapear_fila(fila(**{"Estado Facturación": "Pendiente"}), EST)  # factura con estado inconsistente


def test_pago_distinto_en_misma_factura_aborta():
    a, _ = imp.mapear_fila(fila(), EST)
    b, _ = imp.mapear_fila(fila(ID="GT-2025-002", **{"Estado Pago": "Pendiente"}), EST)
    with pytest.raises(imp.ErrorImportacion):
        imp.validar_conjunto([a, b])


def test_cliente_y_codigo_duplicados():
    a, _ = imp.mapear_fila(fila(), EST)
    b, _ = imp.mapear_fila(fila(Cliente="BECHTEL", Factura=None, **{"Estado Facturación": "Pendiente"}), EST)
    with pytest.raises(imp.ErrorImportacion):
        imp.validar_conjunto([a, b])
