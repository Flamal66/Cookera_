
from fastapi import APIRouter, HTTPException
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError, IntegrityError

from app.database import engine
from app.schemas.recipes import RecipeCreate, RecipeUpdate
from app.image_storage import delete_stored_image, store_image_data

router = APIRouter(tags=["Recipes"])


# --------------------------------------------------
# OUTIL : RENDRE LES LISTES OBSOLETES
# --------------------------------------------------

def rendre_listes_obsoletes(connexion, recipe_id: int):
    """
    Rend obsolètes les listes en cours des semaines
    dans lesquelles cette recette est planifiée.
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
# GET : CONSULTER LES RECETTES
# --------------------------------------------------

@router.get("/list-recipes")
def recipes():
    """Consulter la liste des recettes."""

    try:
        with engine.connect() as connexion:
            resultat = connexion.execute(
                text("""
                    SELECT
                        id,
                        nom,
                        description,
                        instructions,
                        temps_preparation,
                        temps_cuisson,
                        nombre_parts,
                        image_url
                    FROM recipes
                    ORDER BY nom;
                """)
            ).mappings().all()

            return [dict(ligne) for ligne in resultat]

    except SQLAlchemyError:
        raise HTTPException(
            status_code=500,
            detail="Impossible de récupérer les recettes."
        )


# --------------------------------------------------
# POST : AJOUTER UNE RECETTE
# --------------------------------------------------

@router.post("/add-recipe")
def add_recipe(recipe: RecipeCreate):
    """Ajouter une recette à la base de données."""
    image_url = store_image_data(recipe.image_data)
    try:
        with engine.begin() as connexion:
            resultat = connexion.execute(
                text("""
                    INSERT INTO recipes (
                        nom,
                        description,
                        instructions,
                        temps_preparation,
                        temps_cuisson,
                        nombre_parts,
                        image_url
                    )
                    VALUES (
                        :nom,
                        :description,
                        :instructions,
                        :temps_preparation,
                        :temps_cuisson,
                        :nombre_parts,
                        :image_url
                    )
                    RETURNING
                        id,
                        nom,
                        description,
                        instructions,
                        temps_preparation,
                        temps_cuisson,
                        nombre_parts,
                        image_url;
                """),
                {
                    "nom": recipe.nom,
                    "description": recipe.description,
                    "instructions": recipe.instructions,
                    "temps_preparation": recipe.temps_preparation,
                    "temps_cuisson": recipe.temps_cuisson,
                    "nombre_parts": recipe.nombre_parts,
                    "image_url": image_url,
                }
            )
            return dict(resultat.mappings().one())
    except Exception:
        delete_stored_image(image_url)
        raise


# --------------------------------------------------
# DELETE : SUPPRIMER UNE RECETTE
# --------------------------------------------------

@router.delete("/rm-recipe/{recipe_id}")
def rm_recipe(recipe_id: int):
    """Supprimer une recette de la base de données."""

    try:
        with engine.begin() as connexion:

            # Vérifier que la recette existe
            recette = connexion.execute(
                text("""
                    SELECT id, image_url
                    FROM recipes
                    WHERE id = :recipe_id
                    FOR UPDATE
                """),
                {"recipe_id": recipe_id}
            ).first()

            if not recette:
                raise HTTPException(
                    status_code=404,
                    detail="Recette introuvable."
                )

            # Vérifier si la recette est utilisée dans un menu
            utilisation = connexion.execute(
                text("""
                    SELECT id
                    FROM weekly_menus
                    WHERE recipe_id = :recipe_id
                    LIMIT 1
                """),
                {"recipe_id": recipe_id}
            ).first()

            if utilisation:
                raise HTTPException(
                    status_code=409,
                    detail=(
                        "Impossible de supprimer cette recette : "
                        "elle est encore utilisée dans un menu hebdomadaire. "
                        "Retire-la d'abord des menus concernés."
                    )
                )

            # Supprimer la recette
            connexion.execute(
                text("""
                    DELETE FROM recipes
                    WHERE id = :recipe_id
                """),
                {"recipe_id": recipe_id}
            )

        delete_stored_image(recette.image_url)
        return {
            "status": "Recette supprimée de la base de données."
        }

    except IntegrityError:
        raise HTTPException(
            status_code=409,
            detail=(
                "Impossible de supprimer cette recette : "
                "elle est encore utilisée par d'autres éléments."
            )
        )


# --------------------------------------------------
# PATCH : MODIFIER UNE RECETTE
# --------------------------------------------------

@router.patch("/patch-recipe/{recipe_id}")
def update_recipe(recipe_id: int, recipe: RecipeUpdate):
    """Modifier un ou plusieurs éléments d'une recette."""

    modifications = recipe.model_dump(exclude_unset=True)
    image_data = modifications.pop("image_data", None)
    nouvelle_image_url = store_image_data(image_data) if image_data else None
    if nouvelle_image_url:
        modifications["image_url"] = nouvelle_image_url

    champs_autorises = {
        "nom",
        "description",
        "instructions",
        "temps_preparation",
        "temps_cuisson",
        "nombre_parts",
        "image_url"
    }

    champs_nullable = {"description"}

    # Vérifier les champs transmis
    if not modifications:
        raise HTTPException(
            status_code=400,
            detail="Aucune modification à apporter."
        )

    if not modifications.keys() <= champs_autorises:
        raise HTTPException(
            status_code=400,
            detail="Un ou plusieurs champs ne sont pas autorisés."
        )

    # Vérifier les valeurs nulles
    for key, value in modifications.items():
        if value is None and key not in champs_nullable:
            raise HTTPException(
                status_code=400,
                detail="Une valeur obligatoire ne peut pas être nulle."
            )

    ancienne_image_url = None
    try:
        with engine.begin() as connexion:
            recette_existante = connexion.execute(
                text("""
                    SELECT id, image_url
                    FROM recipes
                    WHERE id = :recipe_id
                    FOR UPDATE
                """),
                {"recipe_id": recipe_id}
            ).mappings().first()

            if not recette_existante:
                raise HTTPException(status_code=404, detail="Recette introuvable.")

            ancienne_image_url = recette_existante["image_url"]
            champs_sql = ", ".join(f"{champ} = :{champ}" for champ in modifications)
            connexion.execute(
                text(f"""
                    UPDATE recipes
                    SET {champs_sql}
                    WHERE id = :recipe_id
                """),
                {**modifications, "recipe_id": recipe_id}
            )

            if set(modifications) - {"image_url"}:
                rendre_listes_obsoletes(connexion, recipe_id)
    except Exception:
        delete_stored_image(nouvelle_image_url)
        raise

    if nouvelle_image_url:
        delete_stored_image(ancienne_image_url)

    return {
        "status": "Recette modifiée avec succès.",
        "id": recipe_id,
        "image_url": nouvelle_image_url or ancienne_image_url
    }
