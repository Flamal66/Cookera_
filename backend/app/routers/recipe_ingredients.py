
from fastapi import APIRouter, Depends, HTTPException, Path
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError, IntegrityError

from app.database import engine
from app.security import get_current_user
from app.schemas.recipe_ingredients import (
    RecipeIngredientCreate,
    RecipeIngredientUpdate
)

router = APIRouter(tags=["Recipe Ingredients"])


# --------------------------------------------------
# OUTIL : RENDRE LES LISTES OBSOLETES
# --------------------------------------------------

def rendre_listes_obsoletes(connexion, recipe_id: int):
    """
    Rend obsolètes les listes de courses en cours
    des semaines utilisant cette recette.
    """
    connexion.execute(
        text("""
            UPDATE shopping_lists sl
            SET statut = 'obsolete'
            WHERE sl.statut = 'en_cours'
              AND EXISTS (
                  SELECT 1
                  FROM weekly_menus wm
                  WHERE wm.recipe_id = :recipe_id
                    AND wm.user_id = sl.user_id
                    AND wm.semaine_debut = sl.semaine_debut
              )
        """),
        {"recipe_id": recipe_id}
    )


# --------------------------------------------------
# OUTIL : VERIFIER ET VERROUILLER UNE RECETTE
# --------------------------------------------------

def verrouiller_recette(connexion, recipe_id: int):
    recette = connexion.execute(
        text("""
            SELECT id
            FROM recipes
            WHERE id = :recipe_id
            FOR UPDATE
        """),
        {"recipe_id": recipe_id}
    ).first()

    if not recette:
        raise HTTPException(
            status_code=404,
            detail="Recette non trouvée."
        )


# --------------------------------------------------
# GET : CONSULTER LES INGREDIENTS D'UNE RECETTE
# --------------------------------------------------

@router.get("/recipe-ingredients/{recipe_id}")
def list_recipe_ingredients(
    recipe_id: int = Path(gt=0),
    current_user: dict = Depends(get_current_user),
):
    """Consulter les ingrédients associés à une recette."""

    try:
        with engine.connect() as connexion:

            recette = connexion.execute(
                text("""
                    SELECT id
                    FROM recipes
                    WHERE id = :recipe_id
                """),
                {"recipe_id": recipe_id}
            ).first()

            if not recette:
                raise HTTPException(
                    status_code=404,
                    detail="Recette non trouvée."
                )

            resultat = connexion.execute(
                text("""
                    SELECT
                        ri.ingredient_id,
                        i.nom,
                        ri.quantite,
                        ri.unite
                    FROM recipe_ingredients ri
                    JOIN ingredients i
                        ON i.id = ri.ingredient_id
                    WHERE ri.recipe_id = :recipe_id
                    ORDER BY i.nom;
                """),
                {"recipe_id": recipe_id}
            ).mappings().all()

            return [dict(ligne) for ligne in resultat]

    except HTTPException:
        raise

    except SQLAlchemyError:
        raise HTTPException(
            status_code=500,
            detail="Impossible de récupérer les ingrédients de la recette."
        )


# --------------------------------------------------
# POST : AJOUTER UN INGREDIENT A UNE RECETTE
# --------------------------------------------------

@router.post("/recipe-ingredients/{recipe_id}")
def add_recipe_ingredient(
    recipe_id: int = Path(gt=0),
    ingredient: RecipeIngredientCreate = ...,
    current_user: dict = Depends(get_current_user),
):
    """Associer un ingrédient à une recette."""

    try:
        with engine.begin() as connexion:

            # Vérifier et verrouiller la recette
            verrouiller_recette(connexion, recipe_id)

            ingredient_existant = connexion.execute(
                text("SELECT id FROM ingredients WHERE id = :ingredient_id"),
                {"ingredient_id": ingredient.ingredient_id},
            ).first()
            if not ingredient_existant:
                raise HTTPException(status_code=404, detail="Ingrédient non trouvé dans le catalogue.")
            unite_autorisee = connexion.execute(
                text("""
                    SELECT 1 FROM ingredient_units
                    WHERE ingredient_id = :ingredient_id AND unite = :unite
                """),
                {"ingredient_id": ingredient.ingredient_id, "unite": ingredient.unite},
            ).first()
            if not unite_autorisee:
                raise HTTPException(status_code=422, detail="Cette unité n’est pas autorisée pour cet ingrédient.")

            # Ajouter l'association sans modifier le catalogue ni le stock.
            resultat = connexion.execute(
                text("""
                    INSERT INTO recipe_ingredients (
                        recipe_id,
                        ingredient_id,
                        quantite,
                        unite
                    )
                    VALUES (
                        :recipe_id,
                        :ingredient_id,
                        :quantite,
                        :unite
                    )
                    RETURNING
                        recipe_id,
                        ingredient_id,
                        quantite,
                        unite;
                """),
                {
                    "recipe_id": recipe_id,
                    "ingredient_id": ingredient.ingredient_id,
                    "quantite": ingredient.quantite,
                    "unite": ingredient.unite
                }
            )

            nouvel_ingredient = dict(resultat.mappings().one())

            # Invalider les listes concernées
            rendre_listes_obsoletes(connexion, recipe_id)

            return nouvel_ingredient

    except HTTPException:
        raise

    except IntegrityError:
        raise HTTPException(
            status_code=409,
            detail=(
                "Cet ingrédient est déjà associé à cette recette "
                "ou n'existe pas."
            )
        )

    except SQLAlchemyError:
        raise HTTPException(
            status_code=500,
            detail="Impossible d'ajouter l'ingrédient à la recette."
        )


# --------------------------------------------------
# PATCH : MODIFIER UN INGREDIENT D'UNE RECETTE
# --------------------------------------------------

@router.patch("/recipe-ingredients/{recipe_id}/{ingredient_id}")
def update_recipe_ingredient(
    recipe_id: int = Path(gt=0),
    ingredient_id: int = Path(gt=0),
    ingredient: RecipeIngredientUpdate = ...,
    current_user: dict = Depends(get_current_user),
):
    """Modifier la quantité ou l'unité d'un ingrédient."""

    modifications = ingredient.model_dump(exclude_unset=True)

    champs_autorises = {"quantite", "unite"}

    if not modifications:
        raise HTTPException(
            status_code=400,
            detail="Aucune modification fournie."
        )

    if not modifications.keys() <= champs_autorises:
        raise HTTPException(
            status_code=400,
            detail="Champs non autorisés."
        )

    for valeur in modifications.values():
        if valeur is None:
            raise HTTPException(
                status_code=400,
                detail="Les valeurs ne peuvent pas être nulles."
            )

    try:
        with engine.begin() as connexion:

            # Verrouiller la recette
            verrouiller_recette(connexion, recipe_id)

            # Vérifier l'association
            existe = connexion.execute(
                text("""
                    SELECT recipe_id
                    FROM recipe_ingredients
                    WHERE recipe_id = :recipe_id
                      AND ingredient_id = :ingredient_id
                """),
                {
                    "recipe_id": recipe_id,
                    "ingredient_id": ingredient_id
                }
            ).first()

            if not existe:
                raise HTTPException(
                    status_code=404,
                    detail="Association recette-ingrédient non trouvée."
                )

            if "unite" in modifications:
                unite_autorisee = connexion.execute(
                    text("""
                        SELECT 1 FROM ingredient_units
                        WHERE ingredient_id = :ingredient_id AND unite = :unite
                    """),
                    {"ingredient_id": ingredient_id, "unite": modifications["unite"]},
                ).first()
                if not unite_autorisee:
                    raise HTTPException(status_code=422, detail="Cette unité n’est pas autorisée pour cet ingrédient.")

            # Construire la requête avec les champs autorisés
            champs_sql = ", ".join(
                f"{champ} = :{champ}"
                for champ in modifications
            )

            connexion.execute(
                text(f"""
                    UPDATE recipe_ingredients
                    SET {champs_sql}
                    WHERE recipe_id = :recipe_id
                      AND ingredient_id = :ingredient_id
                """),
                {
                    **modifications,
                    "recipe_id": recipe_id,
                    "ingredient_id": ingredient_id
                }
            )

            # Invalider les listes concernées
            rendre_listes_obsoletes(connexion, recipe_id)

        return {
            "message": "Ingrédient modifié avec succès."
        }

    except HTTPException:
        raise

    except SQLAlchemyError:
        raise HTTPException(
            status_code=500,
            detail="Impossible de modifier l'ingrédient."
        )


# --------------------------------------------------
# DELETE : RETIRER UN INGREDIENT D'UNE RECETTE
# --------------------------------------------------

@router.delete("/recipe-ingredients/{recipe_id}/{ingredient_id}")
def remove_recipe_ingredient(
    recipe_id: int = Path(gt=0),
    ingredient_id: int = Path(gt=0),
    current_user: dict = Depends(get_current_user),
):
    """Retirer un ingrédient d'une recette."""

    try:
        with engine.begin() as connexion:

            # Verrouiller la recette
            verrouiller_recette(connexion, recipe_id)

            # Supprimer l'association
            resultat = connexion.execute(
                text("""
                    DELETE FROM recipe_ingredients
                    WHERE recipe_id = :recipe_id
                      AND ingredient_id = :ingredient_id
                """),
                {
                    "recipe_id": recipe_id,
                    "ingredient_id": ingredient_id
                }
            )

            if resultat.rowcount == 0:
                raise HTTPException(
                    status_code=404,
                    detail="Association recette-ingrédient non trouvée."
                )

            # Invalider les listes concernées
            rendre_listes_obsoletes(connexion, recipe_id)

        return {
            "message": "Ingrédient retiré de la recette avec succès."
        }

    except HTTPException:
        raise

    except SQLAlchemyError:
        raise HTTPException(
            status_code=500,
            detail="Impossible de retirer l'ingrédient de la recette."
        )
