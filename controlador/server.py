"""Servidor HTTP local: recibe prompts de Framely Studio y dispara la automatización."""
import logging

from flask import Flask, request, jsonify

from veo_automation import ejecutar_generacion, ejecutar_generacion_modo, AutomationError
from veo_logging import log

werkzeug_log = logging.getLogger("werkzeug")
werkzeug_log.setLevel(logging.ERROR)

app = Flask(__name__)

on_status_change = None  # callback(str) inyectado por main.py


def _set_status(text: str):
    if on_status_change:
        on_status_change(text)


def _parse_body():
    """Acepta JSON {"carpeta": "...", "prompts": "..."} (carpeta es opcional). Si el body no
    es JSON válido, lo trata como texto plano de prompts (compatibilidad con integraciones
    viejas que todavía mandan solo texto, sin carpeta)."""
    data = request.get_json(silent=True)
    if isinstance(data, dict):
        return data.get("prompts"), data.get("carpeta")
    texto = request.get_data(as_text=True)
    return texto, None


@app.get("/health")
def health():
    return jsonify({"status": "ok"}), 200


@app.post("/generar")
def generar():
    _set_status("📡 Framely Studio conectó — /generar")
    texto, carpeta = _parse_body()
    log.info("HTTP POST /generar recibido (carpeta=%r, %d chars de prompts)",
              carpeta, len(texto or ""))
    if not texto or not texto.strip():
        log.warning("POST /generar sin prompts en el body.")
        _set_status("Error: body vacío (sin prompts)")
        return jsonify({"error": "Faltan los prompts en el body."}), 400

    try:
        ejecutar_generacion(texto, carpeta=carpeta, on_status=_set_status)
        _set_status("Listo — encolado")
        return jsonify({"ok": True}), 200
    except AutomationError as e:
        log.error("POST /generar falló: %s", e)
        _set_status(f"Error: {e}")
        return jsonify({"error": str(e)}), 422
    except Exception as e:
        log.exception("POST /generar falló con error inesperado")
        _set_status(f"Error: {e}")
        return jsonify({"error": f"Error inesperado: {e}"}), 500


def _generar_modo(modo: str):
    _set_status(f"📡 Framely Studio conectó — /generar/{modo}")
    texto, carpeta = _parse_body()
    log.info("HTTP POST /generar/%s recibido (carpeta=%r, %d chars de prompts)",
              modo, carpeta, len(texto or ""))
    if not texto or not texto.strip():
        log.warning("POST /generar/%s sin prompts en el body.", modo)
        _set_status(f"Error: body vacío (sin prompts) en /generar/{modo}")
        return jsonify({"error": "Faltan los prompts en el body."}), 400

    try:
        ejecutar_generacion_modo(texto, modo, carpeta=carpeta, on_status=_set_status)
        _set_status("Listo — encolado")
        return jsonify({"ok": True}), 200
    except AutomationError as e:
        log.error("POST /generar/%s falló: %s", modo, e)
        _set_status(f"Error: {e}")
        return jsonify({"error": str(e)}), 422
    except Exception as e:
        log.exception("POST /generar/%s falló con error inesperado", modo)
        _set_status(f"Error: {e}")
        return jsonify({"error": f"Error inesperado: {e}"}), 500


@app.post("/generar/image")
def generar_image():
    """Modo imagen: Image Generation > Text to Image. Si se manda 'carpeta', primero la
    configura vía Browse (de esa pantalla) antes de pegar los prompts."""
    return _generar_modo("image")


@app.post("/generar/character")
def generar_character():
    """Modo character/drama: Video Generation > Characters. Prompts de video con @Nombre.
    Si se manda 'carpeta', primero la configura vía Browse antes de pegar los prompts."""
    return _generar_modo("character")


def run_server():
    log.info(">>> Servidor arrancando en 127.0.0.1:4878")
    app.run(host="127.0.0.1", port=4878, threaded=True, use_reloader=False)
