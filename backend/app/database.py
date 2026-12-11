import os
from pathlib import Path

from dotenv import load_dotenv
from sqlalchemy import create_engine, text
from sqlalchemy.engine import URL

# Chemins du projet
APP_DIR = Path(__file__).resolve().parent
PROJECT_DIR = APP_DIR.parent.parent
SECRETS_FILE = PROJECT_DIR / "secrets" / "DATABASES.txt"

# Charge les paramètres non sensibles
load_dotenv(APP_DIR / ".env")

# Lit le fichier de secrets sans afficher son contenu
def lire_secret(cle: str) -> str:
    for ligne in SECRETS_FILE.read_text(encoding="utf-8").splitlines():
        nom, separateur, valeur = ligne.partition("=")
        if separateur and nom.strip() == cle:
            valeur = valeur.strip()
            if len(valeur) >= 2 and valeur[0] == valeur[-1] and valeur[0] in ("'", '"'):
                valeur = valeur[1:-1]
            if valeur:
                return valeur
            break
    raise RuntimeError(f"Secret manquant ou vide : {cle}")

# Paramètres de connexion
db_user = os.getenv("DB_USER")
db_password = lire_secret("COOKERA_MDP")

if not db_user:
    raise RuntimeError("La variable DB_USER est absente du fichier app/.env")

# SQLAlchemy construit l'URL correctement, même si le mot de passe
# contient des caractères spéciaux.
database_url = URL.create(
    drivername="postgresql+psycopg",
    username=db_user,
    password=db_password,
    host=os.getenv("DB_HOST", "localhost"),
    port=int(os.getenv("DB_PORT", "5432")),
    database=os.getenv("DB_NAME", "cookera"),
)

engine = create_engine(database_url, pool_pre_ping=True)


def tester_connexion() -> bool:
    with engine.connect() as connexion:
        resultat = connexion.execute(text("SELECT 1"))
        return resultat.scalar_one() == 1