
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError, IntegrityError

from app.database import engine
from app.schemas.stock_movements import StockMovementCreate
from app.security import require_user_id
from app.services.unit_conversion import convertir_unite

router = APIRouter(tags=["Stock Movements"])


# --------------------------------------------------
# FONCTION CENTRALE : ENREGISTRER UN MOUVEMENT
# --------------------------------------------------

def enregistrer_mouvement(connexion, user_id: int, movement: StockMovementCreate):
    """
    Enregistre un mouvement et actualise le stock.
    À appeler à l'intérieur d'une transaction existante.
    """

    # Vérifier la cohérence entre le motif et le type
    if movement.motif == "achat" and movement.type_mouvement != "entree":
        raise HTTPException(
            status_code=400,
            detail="Un achat doit être une entrée."
        )

    if movement.motif in {"recette", "perte"} and movement.type_mouvement != "sortie":
        raise HTTPException(
            status_code=400,
            detail="Une recette ou une perte doit être une sortie."
        )

    # Vérifier l'utilisateur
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
            detail="Utilisateur non trouvé."
        )

    # Vérifier l'ingrédient
    ingredient = connexion.execute(
        text("""
            SELECT id
            FROM ingredients
            WHERE id = :ingredient_id
        """),
        {"ingredient_id": movement.ingredient_id}
    ).first()

    if not ingredient:
        raise HTTPException(
            status_code=404,
            detail="Ingrédient non trouvé."
        )

    ingredient_units = connexion.execute(
        text("""
            SELECT id, unite,
                COALESCE(
                    (SELECT array_agg(iu.unite) FROM ingredient_units iu WHERE iu.ingredient_id = ingredients.id),
                    ARRAY[unite]
                ) AS unites
            FROM ingredients WHERE id = :ingredient_id
        """),
        {"ingredient_id": movement.ingredient_id},
    ).mappings().one()
    stock_existant = connexion.execute(
        text("""
            SELECT quantite, unite FROM stock
            WHERE user_id = :user_id AND ingredient_id = :ingredient_id
            FOR UPDATE
        """),
        {"user_id": user_id, "ingredient_id": movement.ingredient_id},
    ).mappings().first()
    unite_stock = stock_existant["unite"] if stock_existant else (movement.unite or ingredient_units["unite"])
    unite_mouvement = movement.unite or unite_stock
    if unite_mouvement not in ingredient_units["unites"]:
        raise HTTPException(status_code=422, detail="Cette unité n'est pas autorisée pour l'ingrédient.")
    try:
        quantite_stock = convertir_unite(
            connexion, movement.quantite, unite_mouvement, unite_stock, movement.ingredient_id
        )
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error)) from error

    # Entrée de stock
    if movement.type_mouvement == "entree":
        connexion.execute(
            text("""
                INSERT INTO stock (
                    user_id,
                    ingredient_id,
                    quantite,
                    unite,
                    date_mise_a_jour
                )
                VALUES (
                    :user_id,
                    :ingredient_id,
                    :quantite,
                    :unite,
                    CURRENT_TIMESTAMP
                )
                ON CONFLICT (user_id, ingredient_id)
                DO UPDATE SET
                    quantite = stock.quantite + EXCLUDED.quantite,
                    date_mise_a_jour = CURRENT_TIMESTAMP
            """),
            {
                "user_id": user_id,
                "ingredient_id": movement.ingredient_id,
                "quantite": quantite_stock,
                "unite": unite_stock,
            }
        )

    # Sortie de stock
    else:
        resultat = connexion.execute(
            text("""
                UPDATE stock
                SET quantite = quantite - :quantite,
                    date_mise_a_jour = CURRENT_TIMESTAMP
                WHERE user_id = :user_id
                  AND ingredient_id = :ingredient_id
                  AND quantite >= :quantite
            """),
            {
                "user_id": user_id,
                "ingredient_id": movement.ingredient_id,
                "quantite": quantite_stock
            }
        )

        if resultat.rowcount == 0:
            raise HTTPException(
                status_code=400,
                detail="Stock insuffisant pour effectuer cette sortie."
            )

    # Enregistrer le mouvement
    resultat = connexion.execute(
        text("""
            INSERT INTO stock_movements (
                user_id,
                ingredient_id,
                type_mouvement,
                quantite,
                unite,
                motif,
                commentaire
            )
            VALUES (
                :user_id,
                :ingredient_id,
                :type_mouvement,
                :quantite,
                :unite,
                :motif,
                :commentaire
            )
            RETURNING id, date_mouvement
        """),
        {
            "user_id": user_id,
            "ingredient_id": movement.ingredient_id,
            "type_mouvement": movement.type_mouvement,
            "quantite": movement.quantite,
            "unite": unite_mouvement,
            "motif": movement.motif,
            "commentaire": movement.commentaire
        }
    )

    return resultat.mappings().one()


# --------------------------------------------------
# GET : CONSULTER L'HISTORIQUE
# --------------------------------------------------

@router.get("/stock-movements/{user_id}")
def list_movements(user_id: int, current_user: dict = Depends(require_user_id)):
    """Consulter l'historique des mouvements d'un utilisateur."""

    try:
        with engine.connect() as connexion:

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
                    detail="Utilisateur non trouvé."
                )

            resultat = connexion.execute(
                text("""
                    SELECT
                        sm.id,
                        sm.ingredient_id,
                        i.nom,
                        sm.type_mouvement,
                        sm.quantite,
                        sm.unite,
                        sm.motif,
                        sm.commentaire,
                        sm.date_mouvement
                    FROM stock_movements sm
                    JOIN ingredients i
                        ON i.id = sm.ingredient_id
                    WHERE sm.user_id = :user_id
                    ORDER BY sm.date_mouvement DESC, sm.id DESC
                """),
                {"user_id": user_id}
            ).mappings().all()

            return [dict(ligne) for ligne in resultat]

    except HTTPException:
        raise

    except SQLAlchemyError:
        raise HTTPException(
            status_code=500,
            detail="Impossible de récupérer les mouvements."
        )


# --------------------------------------------------
# POST : AJOUTER UN MOUVEMENT
# --------------------------------------------------

@router.post("/stock-movements/{user_id}")
def add_movement(user_id: int, movement: StockMovementCreate, current_user: dict = Depends(require_user_id)):
    """Enregistrer un mouvement et actualiser le stock."""

    try:
        with engine.begin() as connexion:
            resultat = enregistrer_mouvement(
                connexion,
                user_id,
                movement
            )

            return {
                "message": "Mouvement enregistré avec succès.",
                "id": resultat["id"],
                "date_mouvement": resultat["date_mouvement"]
            }

    except HTTPException:
        raise

    except IntegrityError:
        raise HTTPException(
            status_code=400,
            detail="Impossible d'enregistrer ce mouvement."
        )

    except SQLAlchemyError:
        raise HTTPException(
            status_code=500,
            detail="Erreur lors de l'enregistrement du mouvement."
        )
