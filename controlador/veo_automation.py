"""Automatización de UI para Veo Studio: encontrar ventana, pegar prompts, encolar y generar."""
import json
import os
import sys
import threading
import time

import win32clipboard
import win32con
from pywinauto import Desktop
from pywinauto.findwindows import ElementNotFoundError
from pywinauto.timings import TimeoutError as PwaTimeoutError

from veo_logging import log


class AutomationError(Exception):
    """Error controlado de automatización, con mensaje apto para mostrar al usuario."""


def _config_path():
    # Onefile PyInstaller: preferir config.json junto al .exe (editable por el usuario sin
    # recompilar); si no existe ahí, usar el que viene empaquetado dentro del bundle.
    if getattr(sys, "frozen", False):
        exe_dir_config = os.path.join(os.path.dirname(sys.executable), "config.json")
        if os.path.exists(exe_dir_config):
            return exe_dir_config
        return os.path.join(sys._MEIPASS, "config.json")
    return os.path.join(os.path.dirname(os.path.abspath(__file__)), "config.json")


def _load_config():
    with open(_config_path(), "r", encoding="utf-8") as f:
        return json.load(f)


def _set_clipboard_text(text: str):
    win32clipboard.OpenClipboard()
    try:
        win32clipboard.EmptyClipboard()
        win32clipboard.SetClipboardData(win32con.CF_UNICODETEXT, text)
    finally:
        win32clipboard.CloseClipboard()


def _area(w):
    try:
        r = w.rectangle()
        return max(0, r.right - r.left) * max(0, r.bottom - r.top)
    except Exception:
        return 0


def _find_veo_window(config, timeout):
    pattern = config["window_title_pattern"]
    desktop = Desktop(backend="uia")
    deadline = time.time() + timeout
    last_err = None
    while time.time() < deadline:
        try:
            candidates = [
                w for w in desktop.windows(title_re=f"(?i).*{pattern}.*")
                # Excluye nuestra propia ventana de estado ("Veo Studio - Controlador"),
                # que también matchea el patrón por compartir el nombre.
                if "controlador" not in w.window_text().lower()
            ]
            if candidates:
                # Veo Studio abre ventanitas propias de sus browsers internos ("Browsers: 2")
                # con título literal "Veo Studio" (sin versión), mucho más chicas que la
                # ventana principal — nos quedamos con la más GRANDE, que siempre es la real.
                if len(candidates) > 1:
                    for w in candidates:
                        log.debug(
                            "Candidato ventana Veo Studio: %r rect=%s area=%d",
                            w.window_text(), w.rectangle(), _area(w),
                        )
                candidates.sort(key=_area, reverse=True)
                elegida = candidates[0]
                if len(candidates) > 1:
                    log.info(
                        "Múltiples ventanas 'Veo Studio' encontradas (%d), elegida por área "
                        "mayor: %r rect=%s",
                        len(candidates), elegida.window_text(), elegida.rectangle(),
                    )
                return elegida
        except (ElementNotFoundError, PwaTimeoutError) as e:
            last_err = e
        time.sleep(0.3)
    raise AutomationError(
        f"No se encontró la ventana de Veo Studio (buscando título que contenga '{pattern}'). "
        f"Verificá que la app esté abierta."
    ) from last_err


def _find_veo_window_bounded(config, timeout):
    """Corre la búsqueda de ventana con un tope duro de tiempo: las llamadas UIA subyacentes
    son COM bloqueante y no se pueden cancelar, así que se acotan desde un hilo aparte para
    que un escaneo lento nunca cuelgue la request HTTP indefinidamente."""
    result = {}

    def worker():
        try:
            result["win"] = _find_veo_window(config, timeout)
        except Exception as e:
            result["err"] = e

    t = threading.Thread(target=worker, daemon=True)
    t.start()
    t.join(timeout + 10)

    if t.is_alive():
        raise AutomationError(
            "Timeout buscando la ventana de Veo Studio (la búsqueda de UI Automation no "
            "respondió a tiempo). Verificá que Veo Studio esté abierto y no bloqueado."
        )
    if "err" in result:
        raise result["err"]
    return result["win"]


def _bring_to_front(win):
    try:
        if win.is_minimized():
            win.restore()
        # Siempre maximizada: así las coordenadas fallback (fracciones del tamaño de
        # ventana) quedan consistentes sin importar en qué tamaño/posición/monitor haya
        # quedado la ventana la última vez (portrait, arrastrada a otro monitor, etc).
        win.maximize()
        win.set_focus()
        time.sleep(0.3)
        log.info("Ventana maximizada y enfocada. rect=%s", win.rectangle())
    except Exception as e:
        log.exception("No se pudo enfocar/maximizar la ventana de Veo Studio")
        raise AutomationError(f"No se pudo enfocar la ventana de Veo Studio: {e}") from e


def _find_child_by_names(win, names, control_types):
    names_lower = [n.lower() for n in names]
    try:
        children = win.descendants()
    except Exception as e:
        log.warning("win.descendants() falló buscando %s: %r", names, e)
        children = []
    for ctrl in children:
        try:
            ctype = ctrl.element_info.control_type
            if control_types and ctype not in control_types:
                continue
            label = (ctrl.element_info.name or "").lower()
            auto_id = (ctrl.element_info.automation_id or "").lower()
            # Los contadores del header ("Queue: 0", "Completed: 0") también matchean por
            # nombre pero no son el botón de acción real — se distinguen porque tienen ":".
            if ctype == "Button" and ":" in label:
                continue
            if any(n in label or n in auto_id for n in names_lower):
                return ctrl
        except Exception:
            continue
    return None


def _click_relative(win, frac_x, frac_y):
    rect = win.rectangle()
    width = rect.right - rect.left
    height = rect.bottom - rect.top
    x = rect.left + int(width * frac_x)
    y = rect.top + int(height * frac_y)
    win.click_input(coords=(x - rect.left, y - rect.top))


def _click_control_or_fallback(win, ctrl, fallback_frac):
    if ctrl is not None:
        try:
            ctrl.click_input()
            return
        except Exception as e:
            log.warning("click_input() sobre control encontrado por UIA falló: %r", e)
    _click_relative(win, fallback_frac["x"], fallback_frac["y"])


def _find_button(win, name_contains, autoid_contains=None):
    """Busca un Button por substring de nombre (y opcionalmente de automation_id, para
    desambiguar cuando hay dos controles con nombre parecido, ej. la pestaña 'Characters'
    del panel superior vs. el botón 'Characters' del banco de personajes)."""
    name_contains = name_contains.lower()
    try:
        candidates = win.descendants(control_type="Button")
    except Exception as e:
        log.warning("win.descendants(Button) falló buscando %r: %r", name_contains, e)
        candidates = []
    for ctrl in candidates:
        try:
            name = (ctrl.element_info.name or "").lower()
            if ":" in name:
                continue
            if name_contains not in name:
                continue
            if autoid_contains:
                autoid = (ctrl.element_info.automation_id or "").lower()
                if autoid_contains.lower() not in autoid:
                    continue
            return ctrl
        except Exception:
            continue
    return None


def _navegar_a_modo(win, modo, mode_config, on_status=None):
    def status(msg):
        if on_status:
            on_status(msg)

    status(f"Cambiando a modo {modo}...")
    for paso in mode_config["navegacion"]:
        _cerrar_dialogos_inesperados(win, timeout=0.5)
        btn = _find_button(win, paso["name_contains"], paso.get("autoid_contains"))
        if btn is not None:
            btn.click_input()
            time.sleep(0.5)
        elif paso.get("requerido", True):
            raise AutomationError(
                f"No se encontró el control de navegación '{paso['name_contains']}' en Veo "
                f"Studio para el modo '{modo}' (¿cambió la interfaz? revisá config.json)."
            )


_NOMBRES_CIERRE_SEGURO = {"ok", "cerrar", "close", "aceptar"}
# Deliberadamente NO incluye "yes"/"sí"/"no" — un diálogo de confirmación (ej. "Clear All",
# "¿Seguro?") necesita criterio humano, no autoclick ciego. Solo se cierran diálogos
# puramente informativos (Task Queue, Added to Queue, Generation Complete, y cualquier
# otro que Veo Studio agregue en el futuro con el mismo patrón OK/Cerrar).


def _cerrar_dialogos_inesperados(win, timeout=2):
    """Busca CUALQUIER ventana modal hija (Task Queue, Added to Queue, Generation Complete,
    o cualquier otra que Veo Studio muestre en el futuro) y la cierra si tiene un botón de
    cierre puramente informativo (OK/Cerrar/✕). No fuerza una lista fija de diálogos
    conocidos — generaliza por estructura (control_type Window hijo de la ventana principal)
    en vez de por nombre/automation_id específico."""
    deadline = time.time() + timeout
    cerro_alguno = False
    while time.time() < deadline:
        cerro_este_ciclo = False
        try:
            dialogos = win.descendants(control_type="Window")
        except Exception:
            dialogos = []
        for dlg in dialogos:
            try:
                for btn in dlg.descendants(control_type="Button"):
                    name = (btn.element_info.name or "").strip().lower()
                    if name in _NOMBRES_CIERRE_SEGURO:
                        btn.click_input()
                        time.sleep(0.3)
                        cerro_alguno = True
                        cerro_este_ciclo = True
                        break
            except Exception:
                continue
            if cerro_este_ciclo:
                break
        if not cerro_este_ciclo:
            if not dialogos:
                break
            time.sleep(0.2)
    return cerro_alguno


def _buscar_dialogo_carpeta(timeout=10):
    """El diálogo 'Seleccionar carpeta' es un diálogo NATIVO de Windows (Explorador), no un
    hijo de la ventana de Veo Studio — hay que buscarlo entre TODAS las ventanas top-level.
    Se identifica por un control Edit con automation_id '1152' (ID numérico fijo del cuadro
    de texto de carpeta en el diálogo estándar de Windows — estable sin importar el idioma
    del sistema). Devuelve (ventana_dialogo, campo_carpeta) o (None, None) si no aparece."""
    def buscar():
        desktop = Desktop(backend="uia")
        deadline = time.time() + timeout
        intentos = 0
        while time.time() < deadline:
            intentos += 1
            try:
                ventanas = list(desktop.windows())
                for w in ventanas:
                    try:
                        for c in w.descendants(control_type="Edit"):
                            if c.element_info.automation_id == "1152":
                                log.info(
                                    "Diálogo de carpeta encontrado: título=%r rect=%s "
                                    "(intento %d)",
                                    w.window_text(), w.rectangle(), intentos,
                                )
                                return (w, c)
                    except Exception:
                        continue
            except Exception as e:
                log.debug("Error enumerando ventanas buscando diálogo de carpeta: %s", e)
            time.sleep(0.3)
        log.warning(
            "No se encontró el diálogo de carpeta (campo automation_id=1152) tras %d "
            "intentos en %.1fs", intentos, timeout,
        )
        return None

    result = {}

    def worker():
        try:
            result["val"] = buscar()
        except Exception as e:
            result["err"] = e

    t = threading.Thread(target=worker, daemon=True)
    t.start()
    t.join(timeout + 8)

    if t.is_alive():
        log.error("Timeout duro buscando el diálogo de carpeta (hilo seguía vivo).")
        return None, None
    if "err" in result:
        log.exception("Error inesperado buscando el diálogo de carpeta", exc_info=result["err"])
        return None, None
    return result.get("val") or (None, None)


def _configurar_carpeta_salida(win, carpeta, carpeta_config, on_status=None, autoid_hint=None):
    """Clickea 'Browse', escribe la carpeta de destino en el diálogo nativo de Windows que
    se abre, y confirma. Se salta por completo si no se pasó carpeta (comportamiento
    original, sin tocar nada del panel de carpeta). Usa coords fallback calibrables
    (config.json > carpeta_salida) para el botón Browse y para los controles del diálogo
    nativo, por si el nombre/ID no se encuentra (ej. cambia el idioma de Windows).

    'autoid_hint' desambigua CUÁL botón 'Browse' usar: Veo Studio mantiene vivos en el
    árbol de controles los widgets de Video Generation (t2v) e Image Generation (t2i) al
    mismo tiempo (son páginas de un QStackedWidget), aunque solo una esté visible — sin
    esta pista, una búsqueda por nombre puede agarrar el botón de la página OCULTA (con
    coordenadas de otra pantalla que no sirven acá)."""
    def status(msg):
        if on_status:
            on_status(msg)

    if not carpeta:
        log.debug("Carpeta de salida no solicitada, se omite este paso.")
        return

    log.info("=== Configurando carpeta de salida: %r ===", carpeta)
    status("Configurando carpeta de salida...")

    browse_btn = _find_button(win, "browse", autoid_hint)
    log.info(
        "Botón 'Browse' %s por UIA (autoid_hint=%r)%s",
        "encontrado" if browse_btn is not None else "NO encontrado",
        autoid_hint,
        "" if browse_btn is not None else f", usando fallback {carpeta_config['browse_button']}",
    )
    _click_control_or_fallback(win, browse_btn, carpeta_config["browse_button"])

    log.info("Click en 'Browse' hecho, esperando diálogo de carpeta...")
    dlg_win, campo_carpeta = _buscar_dialogo_carpeta(timeout=10)
    if dlg_win is None:
        log.error("Diálogo de carpeta nunca apareció — abortando este paso.")
        raise AutomationError(
            "Se clickeó 'Browse' pero no apareció a tiempo el diálogo de selección de carpeta. "
            "Ver controlador.log para más detalle."
        )

    if campo_carpeta is not None:
        try:
            campo_carpeta.set_focus()
            campo_carpeta.set_edit_text(carpeta)
            log.info("Carpeta escrita en el campo vía UIA (automation_id=1152): %r", carpeta)
        except Exception as e:
            log.warning(
                "Falló set_edit_text en el campo de carpeta (%s), se usa fallback por "
                "coordenadas.", e,
            )
            campo_carpeta = None

    if campo_carpeta is None:
        # Fallback por coordenadas relativas al diálogo (no encontrado por automation_id).
        frac = carpeta_config["dialogo_campo_carpeta"]
        log.info("Usando fallback por coordenadas para el campo carpeta: %s", frac)
        _click_relative(dlg_win, frac["x"], frac["y"])
        try:
            _set_clipboard_text(carpeta)
            dlg_win.type_keys("^a", pause=0.05)
            dlg_win.type_keys("^v", pause=0.05)
            log.info("Carpeta pegada vía portapapeles (fallback): %r", carpeta)
        except Exception as e:
            log.exception("No se pudo escribir la carpeta en el diálogo (fallback)")
            raise AutomationError(f"No se pudo escribir la carpeta en el diálogo: {e}") from e

    time.sleep(0.3)

    boton_ok = None
    for btn in dlg_win.descendants(control_type="Button"):
        if btn.element_info.automation_id == "1":
            boton_ok = btn
            break
    if boton_ok is not None:
        log.info("Botón 'Seleccionar carpeta' encontrado por automation_id=1, clickeando.")
        boton_ok.click_input()
    else:
        frac = carpeta_config["dialogo_boton_confirmar"]
        log.warning(
            "Botón 'Seleccionar carpeta' NO encontrado por automation_id, usando fallback %s",
            frac,
        )
        _click_relative(dlg_win, frac["x"], frac["y"])
    time.sleep(0.5)
    log.info("=== Carpeta de salida configurada ===")


def _pegar_encolar_iniciar(win, texto, config, fallback_coords, on_status=None):
    def status(msg):
        if on_status:
            on_status(msg)

    # Chequeo rápido por si quedó un modal abierto de una corrida anterior (ej. "Generation
    # Complete" de un Start previo) — bloquearía la navegación y los clicks siguientes.
    _cerrar_dialogos_inesperados(win, timeout=0.5)

    status("Pegando prompts en Veo Studio...")
    log.info("Pegando prompts (%d caracteres)", len(texto))

    textbox = _find_child_by_names(
        win, config["textbox_names"], control_types={"Edit", "Document"}
    )
    log.info(
        "Textbox %s por UIA%s",
        "encontrado" if textbox is not None else "NO encontrado",
        "" if textbox is not None else f", fallback {fallback_coords['textbox']}",
    )
    _click_control_or_fallback(win, textbox, fallback_coords["textbox"])

    try:
        _set_clipboard_text(texto)
    except Exception as e:
        log.exception("No se pudo copiar el texto al portapapeles")
        raise AutomationError(f"No se pudo copiar el texto al portapapeles: {e}") from e

    try:
        win.type_keys("^a", pause=0.05)
        win.type_keys("^v", pause=0.05)
    except Exception as e:
        log.exception("No se pudo pegar el texto en Veo Studio")
        raise AutomationError(f"No se pudo pegar el texto en Veo Studio: {e}") from e

    time.sleep(0.3)
    _cerrar_dialogos_inesperados(win, timeout=1)

    status("Poniendo en cola...")
    queue_btn = _find_child_by_names(win, config["queue_button_names"], control_types={"Button"})
    log.info(
        "Botón Queue %s por UIA%s",
        "encontrado" if queue_btn is not None else "NO encontrado",
        "" if queue_btn is not None else f", fallback {fallback_coords['queue_button']}",
    )
    _click_control_or_fallback(win, queue_btn, fallback_coords["queue_button"])

    time.sleep(0.3)
    if _cerrar_dialogos_inesperados(win):
        log.info("Se cerró un diálogo inesperado después de Queue.")

    # Pasos extra que el usuario haya calibrado a mano (ej. un botón de un diálogo que el
    # cierre automático no reconoce por tener un texto distinto a OK/Cerrar/Aceptar).
    for paso in fallback_coords.get("pasos_extra_post_queue", []):
        log.info("Ejecutando paso extra: %s", paso.get("nombre", ""))
        status(f"Paso extra: {paso.get('nombre', '')}...")
        _click_relative(win, paso["x"], paso["y"])
        time.sleep(0.4)
        _cerrar_dialogos_inesperados(win, timeout=1)

    play_btn = _find_child_by_names(win, config["play_button_names"], control_types={"Button"})
    log.info(
        "Botón Start %s por UIA%s",
        "encontrado" if play_btn is not None else "NO encontrado",
        "" if play_btn is not None else f", fallback {fallback_coords['play_button']}",
    )
    _click_control_or_fallback(win, play_btn, fallback_coords["play_button"])
    log.info("Click en Start hecho.")

    time.sleep(0.3)
    _cerrar_dialogos_inesperados(win, timeout=1.5)


def ejecutar_generacion(texto: str, carpeta: str = None, on_status=None):
    """Flujo original (Video Generation > Text-to-Video): enfocar ventana, opcionalmente
    configurar la carpeta de salida, pegar texto, encolar, generar. No espera render."""
    log.info("### /generar iniciado (carpeta=%r) ###", carpeta)
    try:
        config = _load_config()
        window_timeout = config.get("timeouts", {}).get("window_find_seconds", 15)

        win = _find_veo_window_bounded(config, window_timeout)
        log.info("Ventana Veo Studio encontrada.")
        _bring_to_front(win)

        if carpeta:
            _cerrar_dialogos_inesperados(win, timeout=0.5)
            carpeta_config = config["carpeta_salida"]
            # El botón Browse solo existe en Video Generation — nos aseguramos de estar ahí.
            vg_btn = _find_button(win, "video generation")
            log.info(
                "Sidebar 'Video Generation' %s por UIA",
                "encontrado" if vg_btn is not None else "NO encontrado (fallback)",
            )
            _click_control_or_fallback(win, vg_btn, carpeta_config["sidebar_video_generation"])
            time.sleep(0.5)
            _configurar_carpeta_salida(
                win, carpeta, carpeta_config, on_status, autoid_hint="t2v-left-panel"
            )

        _pegar_encolar_iniciar(win, texto, config, config["fallback_coords"], on_status)
        log.info("### /generar terminado OK ###")
    except Exception:
        log.exception("### /generar terminó con ERROR ###")
        raise


def ejecutar_generacion_modo(texto: str, modo: str, carpeta: str = None, on_status=None):
    """Igual que ejecutar_generacion, pero primero navega a la página/pestaña del modo pedido
    ('image' -> Image Generation > Text to Image, 'character' -> Video Generation > Characters)
    antes de pegar/encolar/iniciar. 'carpeta' aplica a los dos modos (cada pantalla tiene su
    propio botón 'Browse' — ya estamos parados ahí después de _navegar_a_modo)."""
    log.info("### /generar/%s iniciado (carpeta=%r) ###", modo, carpeta)
    try:
        _ejecutar_generacion_modo_interno(texto, modo, carpeta, on_status)
        log.info("### /generar/%s terminado OK ###", modo)
    except Exception:
        log.exception("### /generar/%s terminó con ERROR ###", modo)
        raise


def _ejecutar_generacion_modo_interno(texto, modo, carpeta, on_status):
    config = _load_config()
    modes = config.get("modes", {})
    if modo not in modes:
        raise AutomationError(f"Modo desconocido: '{modo}'. Modos válidos: {list(modes.keys())}")
    mode_config = modes[modo]

    window_timeout = config.get("timeouts", {}).get("window_find_seconds", 15)
    win = _find_veo_window_bounded(config, window_timeout)
    log.info("Ventana Veo Studio encontrada.")
    _bring_to_front(win)
    _cerrar_dialogos_inesperados(win, timeout=0.5)

    _navegar_a_modo(win, modo, mode_config, on_status)
    log.info("Navegación a modo '%s' completa.", modo)

    if carpeta:
        autoid_hint = "t2i-left-panel" if modo == "image" else "t2v-left-panel"
        _configurar_carpeta_salida(
            win, carpeta, config["carpeta_salida"], on_status, autoid_hint=autoid_hint
        )

    _pegar_encolar_iniciar(win, texto, config, mode_config["fallback_coords"], on_status)
