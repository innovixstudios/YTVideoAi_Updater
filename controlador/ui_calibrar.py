"""Wizard de calibración integrado a la ventana de estado: permite reprogramar los clicks
(coordenadas fallback) sin tocar config.json a mano ni usar la consola.

No fuerza una secuencia fija de pasos: el usuario elige qué punto calibrar, puede repetir
el mismo cuantas veces quiera, saltear los que no necesita, agregar pasos extra propios
(ej. un botón de un diálogo que el cierre automático no reconoce), y terminar cuando quiera.

Los puntos de "carpeta de salida" (Browse) NO son un modo aparte: son un paso más dentro de
cada flujo (General / Imagen / Character), así que aparecen listados junto con los demás
puntos de esa pantalla, no en un menú separado."""
import json
import tkinter as tk
from tkinter import messagebox, simpledialog

import win32api
import win32gui

from veo_automation import (
    AutomationError,
    _bring_to_front,
    _config_path,
    _find_veo_window_bounded,
    _load_config,
)

PUNTOS = [
    ("textbox", "Cuadro de texto (donde se pegan los prompts)", "veo"),
    ("queue_button", "Botón 'Queue' (poner en cola)", "veo"),
    ("play_button", "Botón 'Start' (generar)", "veo"),
]

PUNTOS_CARPETA = [
    ("sidebar_video_generation", "Botón del sidebar 'Video Generation'", "veo"),
    ("browse_button", "Botón 'Browse'", "veo"),
    ("dialogo_campo_carpeta",
     "Campo 'Carpeta:' del diálogo nativo\n(abrí el diálogo con Browse ANTES de este paso)",
     "foreground"),
    ("dialogo_boton_confirmar",
     "Botón 'Seleccionar carpeta' del diálogo nativo\n(con el diálogo todavía abierto)",
     "foreground"),
]

MODOS = [
    ("general", "General / Text-to-Video"),
    ("image", "Modo Imagen (Text to Image)"),
    ("character", "Modo Character (drama)"),
]


class CalibrationWizard(tk.Toplevel):
    def __init__(self, master):
        super().__init__(master)
        self.title("Reprogramar clicks")
        self.geometry("480x420")
        self.resizable(False, False)
        self.config_data = None
        self.win = None
        self.modo = None
        self.grab_set()
        self._pantalla_modos()

    def _limpiar(self):
        for w in self.winfo_children():
            w.destroy()

    def _fallback_coords_actual(self):
        if self.modo == "general":
            return self.config_data.setdefault("fallback_coords", {})
        self.config_data.setdefault("modes", {}).setdefault(self.modo, {})
        return self.config_data["modes"][self.modo].setdefault("fallback_coords", {})

    def _pantalla_modos(self):
        self._limpiar()
        tk.Label(
            self, text="¿Qué pantalla de Veo Studio querés recalibrar?",
            font=("Segoe UI", 11), wraplength=440, justify="center",
        ).pack(pady=(20, 10))
        for clave, etiqueta in MODOS:
            tk.Button(
                self, text=etiqueta, width=34,
                command=lambda c=clave: self._buscar_ventana(c),
            ).pack(pady=4)
        tk.Button(self, text="Cancelar", command=self.destroy).pack(pady=(14, 0))

    def _buscar_ventana(self, modo):
        self._limpiar()
        tk.Label(self, text="Buscando Veo Studio...", font=("Segoe UI", 11)).pack(pady=40)
        self.update()
        try:
            config = _load_config()
            win = _find_veo_window_bounded(
                config, config.get("timeouts", {}).get("window_find_seconds", 15)
            )
            _bring_to_front(win)
        except AutomationError as e:
            messagebox.showerror("No se pudo abrir Veo Studio", str(e), parent=self)
            self._pantalla_modos()
            return

        self.config_data = config
        self.win = win
        self.modo = modo
        self._pantalla_puntos()

    def _pantalla_puntos(self):
        """Menú libre: elegís qué punto calibrar (repetible, sin orden fijo), incluyendo los
        de carpeta de salida (Browse), que son parte de este mismo flujo, no uno aparte."""
        self._limpiar()
        fb = self._fallback_coords_actual()
        extra = fb.get("pasos_extra_post_queue", [])

        tk.Label(
            self, text=f"Modo: {dict(MODOS)[self.modo]}",
            font=("Segoe UI", 9), fg="gray",
        ).pack(pady=(12, 2))
        tk.Label(
            self, text="¿Qué punto querés calibrar?",
            font=("Segoe UI", 11), wraplength=440, justify="center",
        ).pack(pady=(4, 8))
        for clave, etiqueta, relativo_a in PUNTOS:
            tk.Button(
                self, text=etiqueta, width=44,
                command=lambda c=clave, e=etiqueta, r=relativo_a: self._pantalla_captura(
                    c, e, r, en_carpeta=False
                ),
            ).pack(pady=1)

        tk.Label(
            self, text="Carpeta de salida (Browse) — parte de este mismo flujo:",
            font=("Segoe UI", 9), fg="gray",
        ).pack(pady=(8, 2))
        for clave, etiqueta, relativo_a in PUNTOS_CARPETA:
            tk.Button(
                self, text=etiqueta.splitlines()[0], width=44,
                command=lambda c=clave, e=etiqueta, r=relativo_a: self._pantalla_captura(
                    c, e, r, en_carpeta=True
                ),
            ).pack(pady=1)

        tk.Label(
            self,
            text=f"Pasos extra después de 'Queue' ({len(extra)}):",
            font=("Segoe UI", 9), fg="gray",
        ).pack(pady=(8, 2))
        tk.Button(
            self, text="➕ Agregar paso extra (ej. botón de un diálogo)", width=44,
            command=self._agregar_paso_extra,
        ).pack(pady=1)
        if extra:
            tk.Button(
                self, text=f"🗑 Ver / quitar pasos extra ({len(extra)})", width=44,
                command=self._pantalla_extra,
            ).pack(pady=1)

        tk.Button(
            self, text="✓ Terminar y guardar", bg="#2e7d32", fg="white", width=44,
            command=self._guardar,
        ).pack(pady=(10, 4))
        tk.Button(self, text="Cancelar sin guardar", command=self.destroy).pack()

    def _agregar_paso_extra(self):
        nombre = simpledialog.askstring(
            "Nuevo paso extra",
            "Nombre corto para este paso\n(ej. \"OK del diálogo de encolado\"):",
            parent=self,
        )
        if not nombre:
            return
        self._pantalla_captura(
            None, f"el paso extra: {nombre}", "veo", en_carpeta=False, nombre_extra=nombre
        )

    def _pantalla_extra(self):
        self._limpiar()
        fb = self._fallback_coords_actual()
        extra = fb.get("pasos_extra_post_queue", [])
        tk.Label(
            self, text="Pasos extra después de 'Queue'",
            font=("Segoe UI", 11),
        ).pack(pady=(16, 8))
        for i, paso in enumerate(extra):
            fila = tk.Frame(self)
            fila.pack(fill="x", padx=20, pady=2)
            tk.Label(fila, text=f"{i+1}. {paso.get('nombre', '(sin nombre)')}").pack(
                side="left"
            )
            tk.Button(
                fila, text="Quitar", fg="red",
                command=lambda idx=i: self._quitar_extra(idx),
            ).pack(side="right")
        tk.Button(self, text="Volver", command=self._pantalla_puntos).pack(pady=(16, 4))

    def _quitar_extra(self, idx):
        fb = self._fallback_coords_actual()
        extra = fb.get("pasos_extra_post_queue", [])
        if 0 <= idx < len(extra):
            extra.pop(idx)
        self._pantalla_extra()

    def _pantalla_captura(self, clave, descripcion, relativo_a, en_carpeta, nombre_extra=None):
        self._limpiar()
        self._clave_actual = clave
        self._nombre_extra_actual = nombre_extra
        self._relativo_a_actual = relativo_a
        self._en_carpeta_actual = en_carpeta
        tk.Label(
            self, text=f"Posicioná el mouse sobre:\n{descripcion}",
            font=("Segoe UI", 11), wraplength=440, justify="center",
        ).pack(pady=(20, 8))
        self.contador_label = tk.Label(self, text="", font=("Segoe UI", 20, "bold"))
        self.contador_label.pack(pady=8)
        tk.Button(
            self, text="Ya estoy apuntando — capturar en 3s",
            command=self._empezar_cuenta_regresiva,
        ).pack(pady=6)
        tk.Button(self, text="Volver sin capturar", command=self._pantalla_puntos).pack()

    def _empezar_cuenta_regresiva(self, segundos=3):
        if segundos <= 0:
            self._capturar_punto()
            return
        self.contador_label.config(text=str(segundos))
        self.after(1000, lambda: self._empezar_cuenta_regresiva(segundos - 1))

    def _rect_referencia(self):
        if self._relativo_a_actual == "foreground":
            hwnd = win32gui.GetForegroundWindow()
            left, top, right, bottom = win32gui.GetWindowRect(hwnd)

            class _R:
                pass

            r = _R()
            r.left, r.top, r.right, r.bottom = left, top, right, bottom
            return r
        return self.win.rectangle()

    def _capturar_punto(self):
        x, y = win32api.GetCursorPos()
        rect = self._rect_referencia()
        width = rect.right - rect.left
        height = rect.bottom - rect.top
        frac_x = round((x - rect.left) / width, 4)
        frac_y = round((y - rect.top) / height, 4)

        if self._en_carpeta_actual:
            # Carpeta de salida: coords compartidas (config.json > carpeta_salida), no por modo.
            destino = self.config_data.setdefault("carpeta_salida", {})
            destino[self._clave_actual] = {"x": frac_x, "y": frac_y}
        else:
            fb = self._fallback_coords_actual()
            if self._nombre_extra_actual is not None:
                fb.setdefault("pasos_extra_post_queue", []).append(
                    {"nombre": self._nombre_extra_actual, "x": frac_x, "y": frac_y}
                )
            else:
                fb[self._clave_actual] = {"x": frac_x, "y": frac_y}

        self._pantalla_confirmacion(frac_x, frac_y)

    def _pantalla_confirmacion(self, frac_x, frac_y):
        self._limpiar()
        tk.Label(
            self, text=f"Capturado: x={frac_x}  y={frac_y}",
            font=("Segoe UI", 11),
        ).pack(pady=(30, 10))
        tk.Label(
            self, text="(Todavía no se guardó en el archivo — seguí calibrando\n"
                        "otros puntos o terminá para guardar de una)",
            font=("Segoe UI", 9), fg="gray", justify="center",
        ).pack(pady=4)
        tk.Button(
            self, text="Seguir calibrando", command=self._pantalla_puntos,
        ).pack(pady=(16, 4))

    def _guardar(self):
        path = _config_path()
        with open(path, "w", encoding="utf-8") as f:
            json.dump(self.config_data, f, indent=2, ensure_ascii=False)

        messagebox.showinfo("Listo", f"Coordenadas guardadas en:\n{path}", parent=self)
        self.destroy()


def abrir_calibracion(master):
    CalibrationWizard(master)
