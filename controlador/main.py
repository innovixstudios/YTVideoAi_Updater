"""Entry point: arranca servidor HTTP en background + ventana de estado tkinter."""
import os
import threading
import tkinter as tk

import server
from ui_calibrar import abrir_calibracion
from veo_logging import _log_path

IDLE_TEXT = "Esperando..."
REVERT_DELAY_MS = 4000


class StatusWindow:
    def __init__(self):
        self.root = tk.Tk()
        self.root.title("Veo Studio - Controlador")
        self.root.geometry("420x190")
        self.root.resizable(False, False)

        self.label = tk.Label(
            self.root, text=IDLE_TEXT, font=("Segoe UI", 12), wraplength=380, justify="center"
        )
        self.label.pack(expand=True, fill="both", padx=16, pady=(16, 4))

        botones = tk.Frame(self.root)
        botones.pack(pady=(0, 14))
        tk.Button(
            botones, text="⚙ Reprogramar clicks",
            command=lambda: abrir_calibracion(self.root),
        ).pack(side="left", padx=4)
        tk.Button(
            botones, text="📋 Ver log", command=self._abrir_log,
        ).pack(side="left", padx=4)

        self._revert_job = None

    def _abrir_log(self):
        path = _log_path()
        if not os.path.exists(path):
            open(path, "a", encoding="utf-8").close()
        os.startfile(path)

    def set_status(self, text: str):
        # Llamado desde el hilo del servidor Flask: hay que saltar al hilo de tkinter.
        self.root.after(0, self._set_status_ui, text)

    def _set_status_ui(self, text: str):
        self.label.config(text=text)
        if self._revert_job is not None:
            self.root.after_cancel(self._revert_job)
            self._revert_job = None
        if text != IDLE_TEXT:
            self._revert_job = self.root.after(REVERT_DELAY_MS, self._revert_to_idle)

    def _revert_to_idle(self):
        self.label.config(text=IDLE_TEXT)
        self._revert_job = None

    def run(self):
        self.root.mainloop()


def main():
    status_window = StatusWindow()
    server.on_status_change = status_window.set_status

    server_thread = threading.Thread(target=server.run_server, daemon=True)
    server_thread.start()

    status_window.run()


if __name__ == "__main__":
    main()
