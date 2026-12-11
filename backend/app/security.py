"""Hachage des mots de passe et gestion des sessions bearer."""

import hashlib
import secrets
from fastapi import Depends, Header, HTTPException, status
from sqlalchemy import text

from app.database import engine
from pwdlib import PasswordHash
from pwdlib.exceptions import UnknownHashError

password_hash = PasswordHash.recommended()


def hash_password(password: str) -> str:
    return password_hash.hash(password)


def verify_password(password: str, hashed_password: str) -> bool:
    try:
        return password_hash.verify(password, hashed_password)
    except (UnknownHashError, ValueError, TypeError):
        return False


def create_session_token() -> str:
    return secrets.token_urlsafe(32)


def hash_session_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def get_current_user(authorization: str | None = Header(default=None)) -> dict:
    """Résout une session bearer active vers son utilisateur."""
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentification requise.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    token = authorization[7:].strip()
    if not token:
        raise HTTPException(status_code=401, detail="Session invalide.")

    with engine.connect() as connexion:
        row = connexion.execute(
            text("""
                SELECT u.id, u.nom_utilisateur, u.email
                FROM sessions s
                JOIN users u ON u.id = s.user_id
                WHERE s.token_hash = :token_hash
                  AND s.date_expiration > CURRENT_TIMESTAMP
                  AND u.actif = TRUE
            """),
            {"token_hash": hash_session_token(token)},
        ).mappings().first()
    if not row:
        raise HTTPException(
            status_code=401,
            detail="Session invalide ou expirée.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return dict(row)


def require_user_id(user_id: int, current_user: dict = Depends(get_current_user)) -> dict:
    """Empêche un utilisateur d'agir au nom d'un autre compte."""
    if user_id != current_user["id"]:
        raise HTTPException(status_code=403, detail="Accès interdit.")
    return current_user
