"""Logger a archivo (controlador.log, al lado de config.json/exe) con timestamp, para poder
ver el paso a paso de la automatización y cualquier error con detalle."""
import logging
import os
import sys


def _log_path():
    if getattr(sys, "frozen", False):
        base = os.path.dirname(sys.executable)
    else:
        base = os.path.dirname(os.path.abspath(__file__))
    return os.path.join(base, "controlador.log")


def _crear_logger():
    logger = logging.getLogger("veo_controlador")
    if not logger.handlers:
        logger.setLevel(logging.DEBUG)
        fh = logging.FileHandler(_log_path(), encoding="utf-8")
        fh.setFormatter(
            logging.Formatter("%(asctime)s [%(levelname)s] %(message)s", "%Y-%m-%d %H:%M:%S")
        )
        logger.addHandler(fh)
    return logger


log = _crear_logger()
