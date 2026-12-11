
from datetime import date

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from app.database import engine
from app.schemas.weekly_menus import (
    WeeklyMenuCreate,
    WeeklyMenuUpdate
)
from app.security import get_current_user, require_user_id

router = APIRouter(tags=["Weekly Menus"])


# --------------------------------------------------
# OUTILS
# --------------------------------------------------

def verifier_lundi(semaine_debut: date):
    if semaine_debut.weekday() != 0:
        raise HTTPException(
            status_code=400,
            detail="La date de début de semaine doit être un lundi."
        )


def rendre_liste_obsolete(connexion, user_id: int, semaine_debut: date):
    """
    Rend obsolètes les listes de courses encore en cours
    lorsque le menu hebdomadaire est modifié.
    """
    connexion.execute(
        text("""
            UPDATE shopping_lists
            SET statut = 'obsolete'
            WHERE user_id = :user_id
              AND semaine_debut = :semaine_debut
              AND statut = 'en_cours'
        """),
        {
            "user_id": user_id,
            "semaine_debut": semaine_debut
        }
    )


# --------------------------------------------------
# GET : RECUPERER LE MENU HEBDOMADAIRE
# --------------------------------------------------

@router.get("/weekly-menus/{user_id}/{semaine_debut}")
def recuperer_menu_hebdomadaire(user_id: int, semaine_debut: date, current_user: dict = Depends(require_user_id)):

    with engine.connect() as connexion:

        menus = connexion.execute(
            text("""
                SELECT
                    wm.id,
                    wm.user_id,
                    wm.recipe_id,
                    r.nom AS recette,
                    wm.jour_semaine,
                    wm.type_repas,
                    wm.semaine_debut,
                    wm.nombre_parts,
                    wm.date_creation
                FROM weekly_menus wm
                JOIN recipes r ON r.id = wm.recipe_id
                WHERE wm.user_id = :user_id
                  AND wm.semaine_debut = :semaine_debut
                ORDER BY wm.jour_semaine, wm.type_repas
            """),
            {
                "user_id": user_id,
                "semaine_debut": semaine_debut
            }
        ).mappings().all()

        return {
            "menu": [dict(menu) for menu in menus]
        }


# --------------------------------------------------
# POST : AJOUTER UN REPAS AU MENU
# --------------------------------------------------

@router.post("/weekly-menus/{user_id}")
def ajouter_repas(user_id: int, donnees: WeeklyMenuCreate, current_user: dict = Depends(require_user_id)):

    verifier_lundi(donnees.semaine_debut)

    try:
        with engine.begin() as connexion:

            # Vérifier l'existence de l'utilisateur
            utilisateur = connexion.execute(
                text("""
                    SELECT id
                    FROM users
                    WHERE id = :user_id
                """),
                {"user_id": user_id}
            ).first()

            if not utilisateur:
                raise HTTPException(
                    status_code=404,
                    detail="Utilisateur introuvable."
                )

            # Vérifier l'existence de la recette
            recette = connexion.execute(
                text("""
                    SELECT id
                    FROM recipes
                    WHERE id = :recipe_id
                """),
                {"recipe_id": donnees.recipe_id}
            ).first()

            if not recette:
                raise HTTPException(
                    status_code=404,
                    detail="Recette introuvable."
                )

            # Ajouter le repas
            nouveau_menu = connexion.execute(
                text("""
                    INSERT INTO weekly_menus (
                        user_id,
                        recipe_id,
                        jour_semaine,
                        type_repas,
                        semaine_debut,
                        nombre_parts
                    )
                    VALUES (
                        :user_id,
                        :recipe_id,
                        :jour_semaine,
                        :type_repas,
                        :semaine_debut,
                        :nombre_parts
                    )
                    RETURNING id
                """),
                {
                    "user_id": user_id,
                    "recipe_id": donnees.recipe_id,
                    "jour_semaine": donnees.jour_semaine,
                    "type_repas": donnees.type_repas,
                    "semaine_debut": donnees.semaine_debut,
                    "nombre_parts": donnees.nombre_parts
                }
            ).mappings().first()

            # Invalider la liste de courses de cette semaine
            rendre_liste_obsolete(
                connexion,
                user_id,
                donnees.semaine_debut
            )

        return {
            "message": "Repas ajouté au menu avec succès.",
            "menu_id": nouveau_menu["id"]
        }

    except IntegrityError:
        raise HTTPException(
            status_code=409,
            detail="Un repas existe déjà pour ce jour et ce créneau."
        )


# --------------------------------------------------
# PATCH : MODIFIER UN REPAS
# --------------------------------------------------

@router.patch("/weekly-menus/{menu_id}")
def modifier_repas(menu_id: int, donnees: WeeklyMenuUpdate, current_user: dict = Depends(get_current_user)):

    modifications = donnees.model_dump(exclude_unset=True)

    if not modifications:
        raise HTTPException(
            status_code=400,
            detail="Aucune modification fournie."
        )

    if any(valeur is None for valeur in modifications.values()):
        raise HTTPException(
            status_code=400,
            detail="Les champs modifiés ne peuvent pas être null."
        )

    with engine.begin() as connexion:

        # Récupérer et verrouiller le repas
        menu = connexion.execute(
            text("""
                SELECT id, user_id, semaine_debut
                FROM weekly_menus
                WHERE id = :menu_id
                  AND user_id = :user_id
                FOR UPDATE
            """),
            {"menu_id": menu_id, "user_id": current_user["id"]}
        ).mappings().first()

        if not menu:
            raise HTTPException(
                status_code=404,
                detail="Repas introuvable dans le menu."
            )

        # Vérifier la recette si elle est modifiée
        if "recipe_id" in modifications:

            recette = connexion.execute(
                text("""
                    SELECT id
                    FROM recipes
                    WHERE id = :recipe_id
                """),
                {"recipe_id": modifications["recipe_id"]}
            ).first()

            if not recette:
                raise HTTPException(
                    status_code=404,
                    detail="Recette introuvable."
                )

        # Modifier le repas
        connexion.execute(
            text("""
                UPDATE weekly_menus
                SET recipe_id = COALESCE(:recipe_id, recipe_id),
                    jour_semaine = COALESCE(:jour_semaine, jour_semaine),
                    type_repas = COALESCE(:type_repas, type_repas),
                    nombre_parts = COALESCE(:nombre_parts, nombre_parts)
                WHERE id = :menu_id
            """),
            {
                "menu_id": menu_id,
                "recipe_id": modifications.get("recipe_id"),
                "jour_semaine": modifications.get("jour_semaine"),
                "type_repas": modifications.get("type_repas"),
                "nombre_parts": modifications.get("nombre_parts")
            }
        )

        # Invalider la liste de courses de la semaine concernée
        rendre_liste_obsolete(
            connexion,
            menu["user_id"],
            menu["semaine_debut"]
        )

    return {
        "message": "Repas modifié avec succès."
    }


# --------------------------------------------------
# DELETE : SUPPRIMER UN REPAS
# --------------------------------------------------

@router.delete("/weekly-menus/{menu_id}")
def supprimer_repas(menu_id: int, current_user: dict = Depends(get_current_user)):

    with engine.begin() as connexion:

        # Récupérer et verrouiller le repas
        menu = connexion.execute(
            text("""
                SELECT id, user_id, semaine_debut
                FROM weekly_menus
                WHERE id = :menu_id
                  AND user_id = :user_id
                FOR UPDATE
            """),
            {"menu_id": menu_id, "user_id": current_user["id"]}
        ).mappings().first()

        if not menu:
            raise HTTPException(
                status_code=404,
                detail="Repas introuvable dans le menu."
            )

        # Invalider la liste de courses
        rendre_liste_obsolete(
            connexion,
            menu["user_id"],
            menu["semaine_debut"]
        )

        # Supprimer le repas
        connexion.execute(
            text("""
                DELETE FROM weekly_menus
                WHERE id = :menu_id
            """),
            {"menu_id": menu_id}
        )

    return {
        "message": "Repas supprimé du menu avec succès."
    }
