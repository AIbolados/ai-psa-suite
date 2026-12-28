"""Pruebas del importador de presupuestos (sin red).
Ejecutar: uv run --with pytest --with openpyxl pytest scripts/test_importar_presupuesto.py"""
import importlib.util
import sys
from decimal import Decimal
from pathlib import Path

import pytest

spec = importlib.util.spec_from_file_location("imp", Path(__file__).with_name("importar-presupuesto.py"))
imp = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = imp  # los dataclass lo necesitan
spec.loader.exec_module(imp)

ENC = [None, "Ítem", "Descripción de Partidas", "Unidad", "Cantidad", "Precio Unitario ($)", "Precio Total ($)"]


def f(item=None, desc=None, un=None, cant=None, precio=None, total=None):
    return [None, item, desc, un, cant, precio, total]


def hoja_tipo():
    """Réplica de la estructura real: secciones con y sin código, ítem sin código, fila en cero y totales."""
    return [
        f(desc="ITEMIZADO"), [], ENC,
        f("1.", "Rack de comunicaciones"),
        [],
        f(None, "Rack mural 9 UR", "c/u", 1, 87508, 87508),
        f("1.1", "Patch Cord 0,9 metro", "c/u", 43, 2000, 86000),
        f(None, "Valor Neto Ítem", total=173508),
        f(3, "Canalizaciones"),
        f("3.1", "Bandeja 100x50 mm", "metros", 129, 4000, 516000),
        f(None, "Valor Neto Ítem", total=516000),
        f(4, "Instalación y otros"),
        f("4.1", "Traslados", "c/u", 1, 400000, 400000),
        f("4.4", None, "gl", 0, 0, 0),
        f(None, "Valor Neto Ítem", total=400000),
        f(None, "Costo directo Total", total=573508),  # omite Canalizaciones (516000) a propósito
        f(5, "Otros gastos"),
        f("4.1", "Margen", cant=0.25, total=143377),
        f(None, "Valor Neto Total", total=716885),
    ]


def test_lee_partidas_secciones_y_categorias():
    p = imp.parsear(hoja_tipo())
    assert [x.descripcion for x in p.partidas] == ["Rack mural 9 UR", "Patch Cord 0,9 metro", "Bandeja 100x50 mm", "Traslados"]
    assert [x.categoria for x in p.partidas] == ["material", "material", "material", "mano_obra"]
    assert p.partidas[0].codigo is None and p.partidas[1].codigo == "1.1"
    assert p.partidas[2].unidad == "m" and p.partidas[0].unidad == "un"
    assert p.partidas[1].seccion == "Rack de comunicaciones"
    assert p.omitidas == []  # la fila en cero no tiene descripción
    assert p.neto_declarado == 716885 and p.directo_declarado == 573508


def test_no_importa_margen_ni_totales():
    p = imp.parsear(hoja_tipo())
    assert all("Margen" not in x.descripcion and "Valor" not in x.descripcion for x in p.partidas)


def test_detecta_seccion_fuera_del_costo_directo():
    avisos = " ".join(imp.parsear(hoja_tipo()).avisos)
    assert "diferencia 516000" in avisos and "Canalizaciones" in avisos


def test_avisa_total_de_linea_que_no_cuadra():
    h = hoja_tipo()
    h[6] = f("1.1", "Patch Cord 0,9 metro", "c/u", 43, 2000, 99999)
    assert any("la planilla dice 99999" in a for a in imp.parsear(h).avisos)


def test_registra_partidas_en_cero_con_descripcion():
    h = hoja_tipo()
    h[13] = f("4.4", "Viático", "gl", 0, 0, 0)
    assert imp.parsear(h).omitidas == ["Viático"]


@pytest.mark.parametrize(
    "fila",
    [
        f("1.9", "Algo", "pulgadas", 1, 10, 10),  # unidad desconocida
        f("1.9", "Algo", "c/u", None, 10, 10),  # sin cantidad
        f("1.9", "Algo", "c/u", -1, 10, -10),  # negativo
        f("1.9", None, "c/u", 1, 10, 10),  # sin descripción
    ],
)
def test_rechaza_datos_invalidos(fila):
    h = hoja_tipo()
    h.insert(6, fila)
    with pytest.raises(imp.ErrorPresupuesto):
        imp.parsear(h)


def test_sin_encabezado_o_sin_partidas():
    with pytest.raises(imp.ErrorPresupuesto):
        imp.parsear([f(desc="nada")])
    with pytest.raises(imp.ErrorPresupuesto):
        imp.parsear([ENC, f(None, "Valor Neto Total", total=0)])


def test_valor_redondea_como_postgres():
    p = imp.Partida("S", None, "x", "un", "material", Decimal("2.5"), Decimal("1"), None)
    assert p.valor == 3  # mitad hacia arriba, no hacia el par


def test_sql_valida_codigo_escapa_y_cierra_segun_modo():
    p = imp.parsear(hoja_tipo()).partidas
    with pytest.raises(imp.ErrorPresupuesto):
        imp.construir_sql("GT-26-1; drop table x", p, False, False)
    p[0].descripcion = "Rack d'oro"
    seco = imp.construir_sql("GT-2026-045", p, False, False)
    assert "'Rack d''oro'" in seco and "raise exception 'DRY_RUN:%'" in seco
    real = imp.construir_sql("GT-2026-045", p, True, True)
    assert "DRY_RUN" not in real and "delete from public.project_items where project_id = v_pid" in real
    assert f"v_suma <> {sum(x.valor for x in p)}" in real
