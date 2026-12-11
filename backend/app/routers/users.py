
from fastapi import APIRouter, Depends, Header, HTTPException
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError, IntegrityError

from app.database import engine
from app.schemas.users import LoginRequest, UserCreate, UserUpdate
from app.security import (
    create_session_token, get_current_user, hash_password,
    hash_session_token, require_user_id, verify_password,
)

router = APIRouter(tags=["Users"])


@router.post("/login")
def login(credentials: LoginRequest):
    """Ouvre une session avec l'adresse email et le mot de passe."""
    email = credentials.email
    password = credentials.mot_de_passe
    with engine.begin() as connexion:
        user = connexion.execute(
            text("SELECT id, nom_utilisateur, email, mot_de_passe_hash, role, actif FROM users WHERE email = :email"),
            {"email": email},
        ).mappings().first()
        if not user or not user["actif"] or not verify_password(password, user["mot_de_passe_hash"]):
            raise HTTPException(status_code=401, detail="Identifiants invalides.", headers={"WWW-Authenticate": "Bearer"})
        token = create_session_token()
        connexion.execute(
            text("""
                INSERT INTO sessions (user_id, token_hash, date_expiration)
                VALUES (:user_id, :token_hash, CURRENT_TIMESTAMP + INTERVAL '12 hours')
                ON CONFLICT (user_id)
                DO UPDATE SET
                    token_hash = EXCLUDED.token_hash,
                    date_expiration = EXCLUDED.date_expiration
            """),
            {"user_id": user["id"], "token_hash": hash_session_token(token)}
        )
    return {"access_token": token, "token_type": "bearer", "expires_in": 43200,
            "user": {"id": user["id"],
                     "nom_utilisateur": user["nom_utilisateur"],
                     "email": user["email"],
                     "role": user["role"]}}


@router.post("/logout")
def logout(authorization: str = Header(...), current_user: dict = Depends(get_current_user)):
    token = authorization.removeprefix("Bearer ").strip()
    with engine.begin() as connexion:
        connexion.execute(
            text("DELETE FROM sessions WHERE user_id = :user_id AND token_hash = :token_hash"),
            {"user_id": current_user["id"], "token_hash": hash_session_token(token)},
        )
    return {"message": "Session fermée."}


@router.get("/list-users")
def users(current_user: dict = Depends(get_current_user)):
    """Consulter la liste des utilisateurs"""
    try:
        with engine.connect() as connexion:
            resultat = connexion.execute(
                text("""
                    SELECT id, nom_utilisateur, email,
                    nombre_parts, regime_alimentaire, actif
                    FROM users
                    WHERE id = :user_id;
                """),
                {"user_id": current_user["id"]}
            )

            return [
                {
                    "id": line.id,
                    "nom": line.nom_utilisateur,
                    "email": line.email,
                    "nombre_parts": line.nombre_parts,
                    "regime_alimentaire": line.regime_alimentaire,
                    "actif": line.actif
                }
                for line in resultat
            ]

    except SQLAlchemyError:
        raise HTTPException(
            status_code=500,
            detail="Impossible de récupérer les utilisateurs"
        )


@router.post("/add-user")
def add_user(user: UserCreate):
    """Ajouter un utilisateur à la base de données"""

    mot_de_passe_hash = hash_password(user.mot_de_passe)

    try:
        with engine.begin() as connexion:
            resultat = connexion.execute(
                text("""
                    INSERT INTO users (
                        nom_utilisateur, email, mot_de_passe_hash,
                        nombre_parts, regime_alimentaire, actif
                    )
                    VALUES (
                        :nom_utilisateur, :email, :mot_de_passe_hash,
                        :nombre_parts, :regime_alimentaire, :actif
                    )
                    RETURNING id, nom_utilisateur, email,
                    nombre_parts, regime_alimentaire, actif;
                """),
                {
                    "nom_utilisateur": user.nom_utilisateur,
                    "email": user.email,
                    "mot_de_passe_hash": mot_de_passe_hash,
                    "nombre_parts": user.nombre_parts,
                    "regime_alimentaire": user.regime_alimentaire,
                    "actif": user.actif
                }
            )

            ligne = resultat.one()
            return dict(ligne._mapping)

    except IntegrityError:
        raise HTTPException(
            status_code=409,
            detail="Cette adresse email ou ce nom d'utilisateur existe déjà"
        )

    except SQLAlchemyError as erreur:
        raise HTTPException(
            status_code=500,
            detail="Impossible de créer l'utilisateur"
        )


@router.delete("/rm-user/{user_id}")
def rm_user(user_id: int, current_user: dict = Depends(require_user_id)):
    """Supprimer un utilisateur de la base de données"""

    with engine.begin() as connexion:
        resultat = connexion.execute(
            text("""
                DELETE FROM users
                WHERE id = :id;
            """),
            {"id": user_id}
        )

        if resultat.rowcount == 1:
            return {"message": "Utilisateur supprimé avec succès"}

        raise HTTPException(
            status_code=404,
            detail="Utilisateur non trouvé"
        )


@router.patch("/patch-user/{user_id}")
def update_user(user_id: int, user: UserUpdate, current_user: dict = Depends(require_user_id)):
    """Modifier un utilisateur dans la base de données"""

    modifications = user.model_dump(exclude_unset=True)

    champs_autorises = {
        "nom_utilisateur",
        "email",
        "mot_de_passe",
        "nombre_parts",
        "regime_alimentaire",
        "actif"
    }

    if not modifications:
        raise HTTPException(
            status_code=400,
            detail="Aucune modification fournie"
        )

    if not modifications.keys() <= champs_autorises:
        raise HTTPException(
            status_code=400,
            detail="Champs non autorisés pour la mise à jour"
        )

    for key, value in modifications.items():
        if value is None:
            raise HTTPException(
                status_code=400,
                detail="Valeur obligatoire manquante"
            )

    # Le frontend envoie un mot de passe, le backend calcule son hash.
    if "mot_de_passe" in modifications:
        modifications["mot_de_passe_hash"] = hash_password(
            modifications.pop("mot_de_passe")
        )

    with engine.begin() as connexion:
        check = connexion.execute(
            text("""
                SELECT id FROM users
                WHERE id = :id;
            """),
            {"id": user_id}
        ).first()

        if not check:
            raise HTTPException(
                status_code=404,
                detail="Utilisateur non trouvé"
            )

        for key, value in modifications.items():
            connexion.execute(
                text(f"""
                    UPDATE users
                    SET {key} = :valeur
                    WHERE id = :id;
                """),
                {"id": user_id, "valeur": value}
            )

        if "mot_de_passe_hash" in modifications:
            connexion.execute(
                text("DELETE FROM sessions WHERE user_id = :id"),
                {"id": user_id},
            )

        return {"status": "Utilisateur modifié avec succès"}
