
from fastapi import APIRouter, HTTPException
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError, IntegrityError

from app.database import engine
from app.schemas.ingredients import IngredientCreate, IngredientUpdate
from app.image_storage import delete_stored_image, store_image_data

router = APIRouter(tags=["Ingredients"])


def conditionnement_configurable(connexion) -> bool:
    return bool(connexion.execute(
        text("""
            SELECT COUNT(*) = 2
            FROM information_schema.columns
            WHERE table_schema = current_schema()
              AND table_name = 'ingredients'
              AND column_name IN ('unite_achat', 'quantite_conditionnement')
        """)
    ).scalar_one())


def lire_champ_conversion(conversion, champ: str):
    if isinstance(conversion, dict):
        return conversion.get(champ)
    return getattr(conversion, champ)


# --------------------------------------------------
# OUTIL : VERIFIER LES UTILISATIONS D'UN INGREDIENT
# --------------------------------------------------

def verifier_utilisation(connexion, ingredient_id: int):
    """
    Vérifie si un ingrédient est utilisé dans une recette,
    un stock, une liste de courses ou un historique.
    """

    resultat = connexion.execute(
        text("""
            SELECT
                EXISTS (
                    SELECT 1 FROM recipe_ingredients
                    WHERE ingredient_id = :ingredient_id
                ) AS dans_recettes,

                EXISTS (
                    SELECT 1 FROM stock
                    WHERE ingredient_id = :ingredient_id
                ) AS dans_stock,

                EXISTS (
                    SELECT 1 FROM shopping_list_items
                    WHERE ingredient_id = :ingredient_id
                ) AS dans_listes,

                EXISTS (
                    SELECT 1 FROM stock_movements
                    WHERE ingredient_id = :ingredient_id
                ) AS dans_historique
        """),
        {"ingredient_id": ingredient_id}
    ).mappings().one()

    return resultat


# --------------------------------------------------
# GET : CONSULTER LES INGREDIENTS
# --------------------------------------------------

@router.get("/list-ingredients")
def ingredients():
    """Consulter la liste des ingrédients."""

    try:
        with engine.connect() as connexion:
            resultat = connexion.execute(
                text("""
                    SELECT
                        i.id, i.nom, i.categorie, i.unite,
                        COALESCE(to_jsonb(i)->>'unite_achat', i.unite) AS unite_achat,
                        COALESCE(NULLIF(to_jsonb(i)->>'quantite_conditionnement', '')::numeric, 1) AS quantite_conditionnement,
                        i.image_url,
                        COALESCE(
                            (SELECT array_agg(iu.unite ORDER BY iu.unite)
                             FROM ingredient_units iu WHERE iu.ingredient_id = i.id),
                            ARRAY[i.unite]
                        ) AS unites,
                        COALESCE(
                            (SELECT json_agg(json_build_object(
                                'unite_source', ic.unite_source,
                                'unite_cible', ic.unite_cible,
                                'facteur', ic.facteur
                            ) ORDER BY ic.unite_source, ic.unite_cible)
                             FROM ingredient_unit_conversions ic WHERE ic.ingredient_id = i.id),
                            '[]'::json
                        ) AS conversions
                    FROM ingredients i
                    ORDER BY i.nom;
                """)
            ).mappings().all()

            achats_configurables = conditionnement_configurable(connexion)
            return [
                {**dict(ligne), "conditionnement_configurable": achats_configurables}
                for ligne in resultat
            ]

    except SQLAlchemyError:
        raise HTTPException(
            status_code=500,
            detail="Impossible de récupérer les ingrédients."
        )


# --------------------------------------------------
# POST : AJOUTER UN INGREDIENT
# --------------------------------------------------

@router.post("/add-ingredient")
def add_ingredient(ingredient: IngredientCreate):
    """Ajouter un ingrédient à la base de données."""
    image_url = store_image_data(ingredient.image_data)
    try:
        with engine.begin() as connexion:
            achats_configurables = conditionnement_configurable(connexion)
            if achats_configurables:
                resultat = connexion.execute(
                text("""
                    INSERT INTO ingredients (
                        nom,
                        categorie,
                        unite,
                        unite_achat,
                        quantite_conditionnement,
                        image_url
                    )
                    VALUES (
                        :nom,
                        :categorie,
                        :unite,
                        :unite_achat,
                        :quantite_conditionnement,
                        :image_url
                    )
                    RETURNING id, nom, categorie, unite, unite_achat,
                              quantite_conditionnement, image_url;
                """),
                {
                    "nom": ingredient.nom,
                    "categorie": ingredient.categorie,
                    "unite": ingredient.unite,
                    "unite_achat": ingredient.unite_achat or ingredient.unite,
                    "quantite_conditionnement": ingredient.quantite_conditionnement,
                    "image_url": image_url,
                    }
                )
            else:
                resultat = connexion.execute(
                    text("""
                        INSERT INTO ingredients (nom, categorie, unite, image_url)
                        VALUES (:nom, :categorie, :unite, :image_url)
                        RETURNING id, nom, categorie, unite, image_url;
                    """),
                    {
                        "nom": ingredient.nom,
                        "categorie": ingredient.categorie,
                        "unite": ingredient.unite,
                        "image_url": image_url,
                    },
                )

            ingredient_cree = dict(resultat.mappings().one())
            ingredient_cree["unite_achat"] = ingredient_cree.get("unite_achat") or ingredient.unite
            ingredient_cree["quantite_conditionnement"] = ingredient_cree.get("quantite_conditionnement") or 1
            ingredient_cree["conditionnement_configurable"] = achats_configurables
            unites = ingredient.unites or [ingredient.unite]
            for unite in unites:
                connexion.execute(
                    text("""
                        INSERT INTO ingredient_units (ingredient_id, unite)
                        VALUES (:ingredient_id, :unite)
                        ON CONFLICT (ingredient_id, unite) DO NOTHING
                    """),
                    {"ingredient_id": ingredient_cree["id"], "unite": unite},
                )
            for conversion in ingredient.conversions:
                connexion.execute(
                    text("""
                        INSERT INTO ingredient_unit_conversions
                            (ingredient_id, unite_source, unite_cible, facteur)
                        VALUES (:ingredient_id, :unite_source, :unite_cible, :facteur)
                    """),
                    {"ingredient_id": ingredient_cree["id"], **(conversion.model_dump() if hasattr(conversion, "model_dump") else conversion)},
                )
            ingredient_cree["unites"] = unites
            ingredient_cree["conversions"] = [conversion.model_dump() for conversion in ingredient.conversions]
            return ingredient_cree

    except IntegrityError as error:
        delete_stored_image(image_url)
        constraint = getattr(getattr(error.orig, "diag", None), "constraint_name", None)
        if constraint == "categorie_valide":
            raise HTTPException(
                status_code=422,
                detail="Choisissez une catégorie valide : frais, sec ou surg.",
            )
        raise HTTPException(
            status_code=409,
            detail="Impossible d'ajouter cet ingrédient."
        )

    except SQLAlchemyError:
        delete_stored_image(image_url)
        raise HTTPException(
            status_code=500,
            detail="Erreur lors de l'ajout de l'ingrédient."
        )


# --------------------------------------------------
# DELETE : SUPPRIMER UN INGREDIENT
# --------------------------------------------------

@router.delete("/rm-ingredient/{ingredient_id}")
def rm_ingredient(ingredient_id: int):
    """Supprimer un ingrédient de la base de données."""

    try:
        with engine.begin() as connexion:

            # Vérifier et verrouiller l'ingrédient
            ingredient = connexion.execute(
                text("""
                    SELECT id, image_url
                    FROM ingredients
                    WHERE id = :ingredient_id
                    FOR UPDATE
                """),
                {"ingredient_id": ingredient_id}
            ).first()

            if not ingredient:
                raise HTTPException(
                    status_code=404,
                    detail="Ingrédient non trouvé."
                )

            # Vérifier les références existantes
            utilisations = verifier_utilisation(
                connexion,
                ingredient_id
            )

            if any(utilisations.values()):
                raise HTTPException(
                    status_code=409,
                    detail=(
                        "Impossible de supprimer cet ingrédient : "
                        "il est encore utilisé dans une recette, "
                        "un stock, une liste de courses ou un historique."
                    )
                )

            # Supprimer l'ingrédient
            connexion.execute(
                text("""
                    DELETE FROM ingredients
                    WHERE id = :ingredient_id
                """),
                {"ingredient_id": ingredient_id}
            )

        delete_stored_image(ingredient.image_url)
        return {
            "status": "Ingrédient supprimé de la base de données."
        }

    except HTTPException:
        raise

    except IntegrityError:
        raise HTTPException(
            status_code=409,
            detail="Cet ingrédient est encore référencé ailleurs."
        )

    except SQLAlchemyError:
        raise HTTPException(
            status_code=500,
            detail="Erreur lors de la suppression de l'ingrédient."
        )


# --------------------------------------------------
# PATCH : MODIFIER UN INGREDIENT
# --------------------------------------------------

@router.patch("/patch-ingredient/{ingredient_id}")
def update_ingredient(
    ingredient_id: int,
    ingredient: IngredientUpdate
):
    """Modifier le nom, la catégorie et les unités d'un ingrédient."""

    modifications = ingredient.model_dump(exclude_unset=True)
    image_data = modifications.pop("image_data", None)
    champs_autorises = {"nom", "categorie", "unite", "unite_achat", "quantite_conditionnement", "unites", "conversions", "image_data"}
    if not modifications and not image_data:
        raise HTTPException(status_code=400, detail="Aucune modification à apporter.")
    if not modifications.keys() <= champs_autorises:
        raise HTTPException(status_code=400, detail="Un ou plusieurs champs ne sont pas autorisés.")
    if any(value is None for value in modifications.values()):
        raise HTTPException(status_code=400, detail="Les valeurs ne peuvent pas être nulles.")

    nouvelle_liste_unites = modifications.pop("unites", None)
    nouvelles_conversions = modifications.pop("conversions", None)
    nouvelle_image_url = None
    ancienne_image_url = None

    try:
        with engine.begin() as connexion:
            achats_configurables = conditionnement_configurable(connexion)
            if not achats_configurables:
                modifications.pop("unite_achat", None)
                modifications.pop("quantite_conditionnement", None)

            ingredient_existant = connexion.execute(
                text("""
                    SELECT id, nom, categorie, unite,
                           COALESCE(to_jsonb(ingredients)->>'unite_achat', unite) AS unite_achat,
                           COALESCE(NULLIF(to_jsonb(ingredients)->>'quantite_conditionnement', '')::numeric, 1) AS quantite_conditionnement,
                           image_url
                    FROM ingredients
                    WHERE id = :ingredient_id
                    FOR UPDATE
                """),
                {"ingredient_id": ingredient_id},
            ).mappings().first()
            if not ingredient_existant:
                raise HTTPException(status_code=404, detail="Ingrédient non trouvé.")

            if not modifications and not image_data:
                raise HTTPException(
                    status_code=409,
                    detail="Appliquez la migration 007 pour modifier le conditionnement d’achat.",
                )

            ancienne_image_url = ingredient_existant["image_url"]

            unites_existantes = connexion.execute(
                text("""
                    SELECT unite FROM ingredient_units
                    WHERE ingredient_id = :ingredient_id
                    ORDER BY unite
                """),
                {"ingredient_id": ingredient_id},
            ).scalars().all()
            if not unites_existantes:
                unites_existantes = [ingredient_existant["unite"]]

            nouvelle_unite_reference = modifications.get("unite", ingredient_existant["unite"])
            nouvelle_unite_achat = modifications.get("unite_achat", ingredient_existant["unite_achat"] or ingredient_existant["unite"])
            unites_achat_autorisees = set(nouvelle_liste_unites or unites_existantes)
            if nouvelle_unite_achat not in unites_achat_autorisees:
                raise HTTPException(
                    status_code=422,
                    detail="L’unité d’achat doit faire partie des unités disponibles pour cet ingrédient.",
                )
            if nouvelle_unite_reference != ingredient_existant["unite"]:
                utilisations = verifier_utilisation(connexion, ingredient_id)
                if any(utilisations.values()):
                    raise HTTPException(
                        status_code=409,
                        detail=(
                            "L’unité de référence ne peut pas être changée tant que l’ingrédient est utilisé "
                            "dans une recette, un stock, une liste de courses ou un historique."
                        ),
                    )

            if nouvelle_liste_unites is not None:
                if nouvelle_unite_reference not in nouvelle_liste_unites:
                    raise HTTPException(
                        status_code=422,
                        detail="L’unité de référence doit rester dans la liste des unités disponibles.",
                    )
                unites_utilisees = connexion.execute(
                    text("""
                        SELECT unite FROM recipe_ingredients WHERE ingredient_id = :ingredient_id
                        UNION
                        SELECT unite FROM shopping_list_items WHERE ingredient_id = :ingredient_id
                    """),
                    {"ingredient_id": ingredient_id},
                ).scalars().all()
                unites_retires_utilisees = sorted(set(unites_utilisees) - set(nouvelle_liste_unites))
                if unites_retires_utilisees:
                    liste = ", ".join(unites_retires_utilisees)
                    raise HTTPException(
                        status_code=409,
                        detail=f"Impossible de retirer ces unités : elles sont encore utilisées ({liste}).",
                    )
            elif nouvelle_unite_reference not in unites_existantes:
                nouvelle_liste_unites = [*unites_existantes, nouvelle_unite_reference]

            if nouvelles_conversions is not None:
                unites_autorisees = set(nouvelle_liste_unites or unites_existantes)
                if any(
                    lire_champ_conversion(conversion, "unite_source") not in unites_autorisees
                    or lire_champ_conversion(conversion, "unite_cible") not in unites_autorisees
                    for conversion in nouvelles_conversions
                ):
                    raise HTTPException(
                        status_code=422,
                        detail="Les unités de conversion doivent être disponibles pour cet ingrédient.",
                    )

            if image_data:
                nouvelle_image_url = store_image_data(image_data)
                modifications["image_url"] = nouvelle_image_url

            if modifications:
                champs_sql = ", ".join(f"{champ} = :{champ}" for champ in modifications)
                connexion.execute(
                    text(f"""
                        UPDATE ingredients
                        SET {champs_sql}
                        WHERE id = :ingredient_id
                    """),
                    {**modifications, "ingredient_id": ingredient_id},
                )

            if nouvelle_liste_unites is not None:
                for unite_existante in unites_existantes:
                    if unite_existante not in nouvelle_liste_unites:
                        connexion.execute(
                            text("""
                                DELETE FROM ingredient_units
                                WHERE ingredient_id = :ingredient_id AND unite = :unite
                            """),
                            {"ingredient_id": ingredient_id, "unite": unite_existante},
                        )
                for unite in nouvelle_liste_unites:
                    connexion.execute(
                        text("""
                            INSERT INTO ingredient_units (ingredient_id, unite)
                            VALUES (:ingredient_id, :unite)
                            ON CONFLICT (ingredient_id, unite) DO NOTHING
                        """),
                        {"ingredient_id": ingredient_id, "unite": unite},
                    )

            if nouvelles_conversions is not None:
                connexion.execute(
                    text("DELETE FROM ingredient_unit_conversions WHERE ingredient_id = :ingredient_id"),
                    {"ingredient_id": ingredient_id},
                )
                for conversion in nouvelles_conversions:
                    connexion.execute(
                        text("""
                            INSERT INTO ingredient_unit_conversions
                                (ingredient_id, unite_source, unite_cible, facteur)
                            VALUES (:ingredient_id, :unite_source, :unite_cible, :facteur)
                        """),
                        {"ingredient_id": ingredient_id, **(conversion.model_dump() if hasattr(conversion, "model_dump") else conversion)},
                    )

            resultat = connexion.execute(
                text("""
                    SELECT id, nom, categorie, unite,
                        COALESCE(to_jsonb(ingredients)->>'unite_achat', unite) AS unite_achat,
                        COALESCE(NULLIF(to_jsonb(ingredients)->>'quantite_conditionnement', '')::numeric, 1) AS quantite_conditionnement,
                        image_url,
                        COALESCE(
                            (SELECT array_agg(iu.unite ORDER BY iu.unite)
                             FROM ingredient_units iu WHERE iu.ingredient_id = ingredients.id),
                            ARRAY[ingredients.unite]
                        ) AS unites,
                        COALESCE(
                            (SELECT json_agg(json_build_object(
                                'unite_source', ic.unite_source,
                                'unite_cible', ic.unite_cible,
                                'facteur', ic.facteur
                            ) ORDER BY ic.unite_source, ic.unite_cible)
                             FROM ingredient_unit_conversions ic WHERE ic.ingredient_id = ingredients.id),
                            '[]'::json
                        ) AS conversions
                    FROM ingredients
                    WHERE id = :ingredient_id
                """),
                {"ingredient_id": ingredient_id},
            ).mappings().one()

        if nouvelle_image_url:
            delete_stored_image(ancienne_image_url)
        return {**dict(resultat), "conditionnement_configurable": achats_configurables}

    except HTTPException:
        delete_stored_image(nouvelle_image_url)
        raise
    except SQLAlchemyError:
        delete_stored_image(nouvelle_image_url)
        raise HTTPException(status_code=500, detail="Impossible de modifier l'ingrédient.")
