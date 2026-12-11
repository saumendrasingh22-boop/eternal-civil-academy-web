import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent

# Branding Configuration (Locked to Eternal Civil Academy — zero secrets)
ACADEMY_NAME: str = os.getenv("ACADEMY_NAME", "ETERNAL CIVIL ACADEMY").strip()
MOBILE_NUMBERS: str = os.getenv("MOBILE_NUMBERS", "7310723498, 9027119708, 7388414658").strip()
WHATSAPP_NUMBER: str = os.getenv("WHATSAPP_NUMBER", "7310723498").strip()
EMAIL_ADDRESS: str = os.getenv("EMAIL_ADDRESS", "eternalcivilacademy@gmail.com").strip()
WEBSITE_URL: str = os.getenv("WEBSITE_URL_LABEL", "www.eternalcivilacademy.com").strip()
TELEGRAM_URL: str = os.getenv("TELEGRAM_URL", "https://t.me/EternalCivilAcademy").strip()
COPYRIGHT_TEXT: str = os.getenv("COPYRIGHT_TEXT", "Copyright \u2013 Eternal Civil Academy").strip()

WATERMARK_OPACITY_SETTING: int = int(os.getenv("WATERMARK_OPACITY", "75"))

ASSETS_DIR: Path = BASE_DIR / "assets"
LOGO_PATH: Path = ASSETS_DIR / "logo.jpeg"
QR_PATH: Path = ASSETS_DIR / "telegram_qr.png"
TMP_DIR: Path = Path(os.getenv("ECA_PDF_TMP_DIR", str(BASE_DIR / "_tmp")))
TMP_DIR.mkdir(parents=True, exist_ok=True)

CHUNK_SIZE_QUESTIONS: int = int(os.getenv("CHUNK_SIZE_QUESTIONS", "200"))
