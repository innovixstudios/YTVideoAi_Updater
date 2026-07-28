"""
Modo calibración: reprograma config.json sin tocar código, con clicks reales.

Uso:
    python calibrar.py

Requiere Veo Studio abierto. Para cada uno de los 3 puntos (textbox, botón de cola,
botón de play): posicioná el mouse sobre el elemento real en Veo Studio y presioná
ENTER en esta consola (no hace falta clickear, solo apuntar). El script calcula la
posición relativa al tamaño/posición actual de la ventana y la guarda en
`fallback_coords` de config.json — eso es lo que usa el automatizador cuando no
encuentra el control por nombre (ej. si Veo Studio actualiza su interfaz).
"""
import json
import sys
import time

import win32api

from veo_automation import _config_path, _load_config, _find_veo_window_bounded, AutomationError

PUNTOS = [
    ("textbox", "cuadro de texto donde se pegan los prompts"),
    ("queue_button", "botón de 'poner en cola'"),
    ("play_button", "botón de Play / generar"),
]


def _capturar_punto(win, etiqueta, descripcion):
    input(f"\n>> Posicioná el mouse sobre el {descripcion} y presioná ENTER (esperá 3s antes de soltar)... ")
    print("   Capturando en 3 segundos...")
    time.sleep(3)
    x, y = win32api.GetCursorPos()
    rect = win.rectangle()
    width = rect.right - rect.left
    height = rect.bottom - rect.top
    if width <= 0 or height <= 0:
        raise AutomationError("Rectángulo de ventana inválido, no se pudo calibrar.")
    frac_x = round((x - rect.left) / width, 4)
    frac_y = round((y - rect.top) / height, 4)
    if not (0.0 <= frac_x <= 1.0 and 0.0 <= frac_y <= 1.0):
        print(f"   [aviso] El punto capturado quedó fuera de la ventana (frac=({frac_x}, {frac_y})). "
              f"¿Seguro que apuntaste dentro de Veo Studio?")
    print(f"   Capturado: {etiqueta} -> x={frac_x}, y={frac_y}")
    return frac_x, frac_y


def main():
    print("=== Calibración de coordenadas fallback para Veo Studio ===")
    config = _load_config()
    try:
        win = _find_veo_window_bounded(config, config.get("timeouts", {}).get("window_find_seconds", 5))
    except AutomationError as e:
        print(f"ERROR: {e}")
        sys.exit(1)

    if win.is_minimized():
        win.restore()
    win.set_focus()
    time.sleep(0.5)

    for clave, descripcion in PUNTOS:
        frac_x, frac_y = _capturar_punto(win, clave, descripcion)
        config["fallback_coords"][clave] = {"x": frac_x, "y": frac_y}

    path = _config_path()
    with open(path, "w", encoding="utf-8") as f:
        json.dump(config, f, indent=2, ensure_ascii=False)

    print(f"\nListo. Coordenadas guardadas en: {path}")
    print("Probá con POST /generar para confirmar que los clicks caen bien.")


if __name__ == "__main__":
    main()
