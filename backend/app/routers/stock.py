
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError, IntegrityError

from app.database import engine
from app.schemas.stock import StockCreate, StockUpdate
from app.schemas.stock_movements import StockMovementCreate
from app.routers.stock_movements import enregistrer_mouvement
from app.security import require_user_id

router = APIRouter(tags=["Stock"])


# --------------------------------------------------
# GET : CONSULTER LE STOCK
# --------------------------------------------------

@router.get("/stock/{user_id}")
def list_stock(user_id: int, current_user: dict = Depends(require_user_id)):
    """Consulter le stock d'un utilisateur."""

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
                        s.ingredient_id,
                        i.nom,
                        i.categorie,
                        s.quantite,
                        s.unite,
                        i.image_url,
                        s.date_mise_a_jour
                    FROM stock s
                    JOIN ingredients i
                        ON i.id = s.ingredient_id
                    WHERE s.user_id = :user_id
                    ORDER BY i.nom
                """),
                {"user_id": user_id}
            ).mappings().all()

            return [dict(ligne) for ligne in resultat]

    except HTTPException:
        raise

    except SQLAlchemyError:
        raise HTTPException(
            status_code=500,
            detail="Impossible de récupérer le stock."
        )


# --------------------------------------------------
# POST : AJOUTER UNE QUANTITE AU STOCK
# --------------------------------------------------

@router.post("/stock/{user_id}")
def add_stock(user_id: int, stock: StockCreate, current_user: dict = Depends(require_user_id)):
    """
    Ajouter une quantité au stock.
    L'opération est enregistrée comme une correction.
    """

    try:
        with engine.begin() as connexion:

            reference = connexion.execute(
                text("""
                    SELECT i.unite,
                        COALESCE(
                            (SELECT array_agg(iu.unite) FROM ingredient_units iu WHERE iu.ingredient_id = i.id),
                            ARRAY[i.unite]
                        ) AS unites
                    FROM ingredients i WHERE i.id = :ingredient_id
                """),
                {"ingredient_id": stock.ingredient_id},
            ).mappings().first()
            if not reference:
                raise HTTPException(status_code=404, detail="Ingrédient non trouvé.")
            unite = stock.unite or reference["unite"]
            if unite not in reference["unites"]:
                raise HTTPException(status_code=422, detail="Cette unité n'est pas autorisée pour l'ingrédient.")

            movement = StockMovementCreate(
                ingredient_id=stock.ingredient_id,
                type_mouvement="entree",
                quantite=stock.quantite,
                unite=unite,
                motif="correction",
                commentaire="Ajout manuel depuis la gestion du stock."
            )

            enregistrer_mouvement(
                connexion,
                user_id,
                movement
            )

            resultat = connexion.execute(
                text("""
                    SELECT
                        user_id,
                        ingredient_id,
                        quantite,
                        unite,
                        date_mise_a_jour
                    FROM stock
                    WHERE user_id = :user_id
                      AND ingredient_id = :ingredient_id
                """),
                {
                    "user_id": user_id,
                    "ingredient_id": stock.ingredient_id
                }
            ).mappings().one()

            return dict(resultat)

    except HTTPException:
        raise

    except IntegrityError:
        raise HTTPException(
            status_code=400,
            detail="Impossible d'ajouter cette quantité au stock."
        )

    except SQLAlchemyError:
        raise HTTPException(
            status_code=500,
            detail="Impossible d'ajouter l'ingrédient au stock."
        )


# --------------------------------------------------
# PATCH : AJUSTER LA QUANTITE DU STOCK
# --------------------------------------------------

@router.patch("/stock/{user_id}/{ingredient_id}")
def update_stock(
    user_id: int,
    ingredient_id: int,
    stock: StockUpdate,
    current_user: dict = Depends(require_user_id),
):
    """
    Ajuster le stock à une quantité précise.
    Seule la différence est enregistrée dans l'historique.
    """

    try:
        with engine.begin() as connexion:

            # Récupérer et verrouiller la ligne de stock
            ligne = connexion.execute(
                text("""
                    SELECT quantite, unite
                    FROM stock
                    WHERE user_id = :user_id
                      AND ingredient_id = :ingredient_id
                    FOR UPDATE
                """),
                {
                    "user_id": user_id,
                    "ingredient_id": ingredient_id
                }
            ).mappings().first()

            if not ligne:
                raise HTTPException(
                    status_code=404,
                    detail="Ingrédient non trouvé dans le stock."
                )

            quantite_actuelle = Decimal(str(ligne["quantite"]))
            quantite_demandee = Decimal(str(stock.quantite))

            difference = quantite_demandee - quantite_actuelle

            # Créer un mouvement uniquement si le stock change
            if difference != 0:

                movement = StockMovementCreate(
                    ingredient_id=ingredient_id,
                    type_mouvement=(
                        "entree" if difference > 0 else "sortie"
                    ),
                    quantite=float(abs(difference)),
                    unite=ligne["unite"],
                    motif="correction",
                    commentaire="Ajustement manuel du stock."
                )

                enregistrer_mouvement(
                    connexion,
                    user_id,
                    movement
                )

            # Récupérer le stock actualisé
            resultat = connexion.execute(
                text("""
                    SELECT
                        user_id,
                        ingredient_id,
                        quantite,
                        unite,
                        date_mise_a_jour
                    FROM stock
                    WHERE user_id = :user_id
                      AND ingredient_id = :ingredient_id
                """),
                {
                    "user_id": user_id,
                    "ingredient_id": ingredient_id
                }
            ).mappings().one()

            return dict(resultat)

    except HTTPException:
        raise

    except SQLAlchemyError:
        raise HTTPException(
            status_code=500,
            detail="Impossible de modifier le stock."
        )


# --------------------------------------------------
# DELETE : REMETTRE UN STOCK A ZERO
# --------------------------------------------------

@router.delete("/stock/{user_id}/{ingredient_id}")
def remove_stock(user_id: int, ingredient_id: int, current_user: dict = Depends(require_user_id)):
    """
    Remettre la quantité en stock à zéro.
    L'opération est enregistrée comme une correction.
    """

    try:
        with engine.begin() as connexion:

            # Récupérer et verrouiller la ligne
            ligne = connexion.execute(
                text("""
                    SELECT quantite
                    FROM stock
                    WHERE user_id = :user_id
                      AND ingredient_id = :ingredient_id
                    FOR UPDATE
                """),
                {
                    "user_id": user_id,
                    "ingredient_id": ingredient_id
                }
            ).mappings().first()

            if not ligne:
                raise HTTPException(
                    status_code=404,
                    detail="Ingrédient non trouvé dans le stock."
                )

            quantite_actuelle = Decimal(str(ligne["quantite"]))

            # Enregistrer une sortie si le stock est positif
            if quantite_actuelle > 0:

                movement = StockMovementCreate(
                    ingredient_id=ingredient_id,
                    type_mouvement="sortie",
                    quantite=float(quantite_actuelle),
                    motif="correction",
                    commentaire="Remise à zéro manuelle du stock."
                )

                enregistrer_mouvement(
                    connexion,
                    user_id,
                    movement
                )

            return {
                "message": "Stock remis à zéro avec succès."
            }

    except HTTPException:
        raise

    except SQLAlchemyError:
        raise HTTPException(
            status_code=500,
            detail="Impossible de remettre le stock à zéro."
        )
