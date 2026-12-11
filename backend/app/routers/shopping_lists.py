
from datetime import date

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from app.database import engine
from app.services.shopping_list_service import generer_liste_courses
from app.schemas.shopping_lists import ShoppingListItemUpdate
from app.schemas.stock_movements import StockMovementCreate
from app.routers.stock_movements import enregistrer_mouvement
from app.services.unit_conversion import convertir_unite
from app.security import get_current_user, require_user_id

router = APIRouter(tags=["Shopping Lists"])


# --------------------------------------------------
# POST : GENERER UNE LISTE DE COURSES
# --------------------------------------------------

@router.post("/shopping-lists/{user_id}/{semaine_debut}")
def creer_liste_courses(user_id: int, semaine_debut: date, current_user: dict = Depends(require_user_id)):
    try:
        return generer_liste_courses(user_id, semaine_debut)

    except ValueError as erreur:
        raise HTTPException(
            status_code=400,
            detail=str(erreur)
        )

    except SQLAlchemyError:
        raise HTTPException(
            status_code=500,
            detail="Erreur lors de la génération de la liste de courses."
        )


@router.post("/shopping-lists/{user_id}/{semaine_debut}/regenerate")
def regenerer_liste_courses(user_id: int, semaine_debut: date, current_user: dict = Depends(require_user_id)):
    try:
        return generer_liste_courses(user_id, semaine_debut, forcer=True)
    except ValueError as erreur:
        if str(erreur) == "Aucun repas planifié pour cette semaine":
            with engine.begin() as connexion:
                liste = connexion.execute(
                    text("""
                        SELECT id
                        FROM shopping_lists
                        WHERE user_id = :user_id
                          AND semaine_debut = :semaine_debut
                          AND statut != 'annulee'
                        ORDER BY date_creation DESC, id DESC
                        LIMIT 1
                        FOR UPDATE
                    """),
                    {"user_id": user_id, "semaine_debut": semaine_debut},
                ).mappings().first()
                if liste:
                    connexion.execute(
                        text("UPDATE shopping_lists SET statut = 'annulee' WHERE id = :liste_id"),
                        {"liste_id": liste["id"]},
                    )
            return {
                "aucun_repas": True,
                "liste_supprimee": bool(liste),
                "message": (
                    "Aucun repas n’est planifié : la liste de courses a été supprimée."
                    if liste else "Aucun repas n’est planifié et aucune liste n’est à supprimer."
                ),
            }
        raise HTTPException(status_code=400, detail=str(erreur))
    except SQLAlchemyError:
        raise HTTPException(
            status_code=500,
            detail="Erreur lors de la régénération de la liste de courses."
        )


# --------------------------------------------------
# GET : CONSULTER UNE LISTE DE COURSES
# --------------------------------------------------

@router.get("/shopping-lists/{user_id}/{semaine_debut}")
def recuperer_liste_courses(user_id: int, semaine_debut: date, current_user: dict = Depends(require_user_id)):

    with engine.connect() as connexion:

        liste = connexion.execute(
            text("""
                SELECT
                    id,
                    user_id,
                    semaine_debut,
                    date_creation,
                    statut,
                    date_validation
                FROM shopping_lists
                WHERE user_id = :user_id
                  AND semaine_debut = :semaine_debut
                ORDER BY date_creation DESC, id DESC
                LIMIT 1
            """),
            {
                "user_id": user_id,
                "semaine_debut": semaine_debut
            }
        ).mappings().first()

        if not liste or liste["statut"] == "annulee":
            raise HTTPException(
                status_code=404,
                detail="Aucune liste de courses trouvée pour cette semaine."
            )

        items = connexion.execute(
            text("""
                SELECT
                    sli.id,
                    sli.ingredient_id,
                    i.nom AS ingredient,
                    COALESCE(to_jsonb(i)->>'unite_achat', i.unite) AS unite_achat,
                    COALESCE(NULLIF(to_jsonb(i)->>'quantite_conditionnement', '')::numeric, 1) AS quantite_conditionnement,
                    sli.quantite,
                    sli.unite,
                    sli.achete
                FROM shopping_list_items sli
                JOIN ingredients i
                    ON i.id = sli.ingredient_id
                WHERE sli.shopping_list_id = :liste_id
                ORDER BY i.nom
            """),
            {"liste_id": liste["id"]}
        ).mappings().all()

        ingredients = []
        for item in items:
            ligne = dict(item)
            stock = connexion.execute(
                text("""
                    SELECT quantite, unite FROM stock
                    WHERE user_id = :user_id AND ingredient_id = :ingredient_id
                """),
                {"user_id": user_id, "ingredient_id": item["ingredient_id"]},
            ).mappings().first()
            ligne["conversion_requise"] = False
            ligne["conditionnement_indisponible"] = item["unite"] != item["unite_achat"]
            ligne["stock_quantite"] = None
            ligne["stock_unite"] = None
            if stock and float(stock["quantite"]) > 0:
                ligne["stock_quantite"] = float(stock["quantite"])
                ligne["stock_unite"] = stock["unite"]
                try:
                    convertir_unite(
                        connexion,
                        stock["quantite"],
                        stock["unite"],
                        item["unite"],
                        item["ingredient_id"],
                    )
                except ValueError:
                    ligne["conversion_requise"] = True
            ingredients.append(ligne)

        return {
            "liste": dict(liste),
            "ingredients": ingredients
        }


# --------------------------------------------------
# PATCH : MODIFIER UN ARTICLE
# --------------------------------------------------

@router.patch("/shopping-lists/items/{item_id}")
def modifier_article(item_id: int, donnees: ShoppingListItemUpdate, current_user: dict = Depends(get_current_user)):

    modifications = donnees.model_dump(exclude_unset=True)

    if not modifications or all(
        valeur is None for valeur in modifications.values()
    ):
        raise HTTPException(
            status_code=400,
            detail="Aucune modification valide fournie."
        )

    with engine.begin() as connexion:

        liste = connexion.execute(
            text("""
                SELECT sl.id, sl.statut, sl.user_id
                FROM shopping_list_items sli
                JOIN shopping_lists sl
                    ON sl.id = sli.shopping_list_id
                WHERE sli.id = :item_id
                  AND sl.user_id = :user_id
                FOR UPDATE OF sl
            """),
            {"item_id": item_id, "user_id": current_user["id"]}
        ).mappings().first()

        if not liste:
            raise HTTPException(
                status_code=404,
                detail="Article introuvable."
            )

        if liste["statut"] != "en_cours":
            raise HTTPException(
                status_code=409,
                detail="Impossible de modifier un article d'une liste non modifiable."
            )

        connexion.execute(
            text("""
                UPDATE shopping_list_items
                SET quantite = COALESCE(:quantite, quantite),
                    achete = COALESCE(:achete, achete)
                WHERE id = :item_id
            """),
            {
                "item_id": item_id,
                "quantite": modifications.get("quantite"),
                "achete": modifications.get("achete")
            }
        )

    return {"message": "Article modifié avec succès."}


# --------------------------------------------------
# DELETE : SUPPRIMER UN ARTICLE
# --------------------------------------------------

@router.delete("/shopping-lists/items/{item_id}")
def supprimer_article(item_id: int, current_user: dict = Depends(get_current_user)):

    with engine.begin() as connexion:

        liste = connexion.execute(
            text("""
                SELECT sl.id, sl.statut, sl.user_id
                FROM shopping_list_items sli
                JOIN shopping_lists sl
                    ON sl.id = sli.shopping_list_id
                WHERE sli.id = :item_id
                  AND sl.user_id = :user_id
                FOR UPDATE OF sl
            """),
            {"item_id": item_id, "user_id": current_user["id"]}
        ).mappings().first()

        if not liste:
            raise HTTPException(
                status_code=404,
                detail="Article introuvable."
            )

        if liste["statut"] != "en_cours":
            raise HTTPException(
                status_code=409,
                detail="Impossible de supprimer un article d'une liste non modifiable."
            )

        connexion.execute(
            text("""
                DELETE FROM shopping_list_items
                WHERE id = :item_id
            """),
            {"item_id": item_id}
        )

    return {"message": "Article supprimé avec succès."}


# --------------------------------------------------
# POST : VALIDER UNE LISTE DE COURSES
# --------------------------------------------------

@router.post("/shopping-lists/{user_id}/{liste_id}/validate")
def valider_liste_courses(user_id: int, liste_id: int, current_user: dict = Depends(require_user_id)):

    with engine.begin() as connexion:

        # Vérifier et verrouiller la liste
        liste = connexion.execute(
            text("""
                SELECT id, statut
                FROM shopping_lists
                WHERE id = :liste_id
                  AND user_id = :user_id
                FOR UPDATE
            """),
            {
                "liste_id": liste_id,
                "user_id": user_id
            }
        ).mappings().first()

        if not liste:
            raise HTTPException(
                status_code=404,
                detail="Liste de courses introuvable."
            )

        if liste["statut"] != "en_cours":
            raise HTTPException(
                status_code=409,
                detail="Cette liste n'est plus en cours."
            )

        # Récupérer les articles achetés
        items = connexion.execute(
            text("""
                SELECT ingredient_id, quantite, unite, achete
                FROM shopping_list_items
                WHERE shopping_list_id = :liste_id
                  AND achete = TRUE
            """),
            {"liste_id": liste_id}
        ).mappings().all()

        if not items:
            raise HTTPException(
                status_code=400,
                detail="Aucun article n'a été coché comme acheté."
            )

        # Enregistrer chaque achat via la fonction centrale.
        # Si l'unité ne peut pas être fusionnée au stock existant, la liste
        # reste validée et l'article est signalé comme non ajouté au stock.
        articles_non_ajoutes = []
        for item in items:

            mouvement = StockMovementCreate(
                ingredient_id=item["ingredient_id"],
                type_mouvement="entree",
                quantite=item["quantite"],
                unite=item["unite"],
                motif="achat",
                commentaire=f"Achat - liste de courses #{liste_id}"
            )

            try:
                enregistrer_mouvement(connexion, user_id, mouvement)
            except HTTPException as error:
                if error.status_code == 400 and str(error.detail).startswith("Conversion impossible"):
                    article = connexion.execute(
                        text("SELECT nom FROM ingredients WHERE id = :ingredient_id"),
                        {"ingredient_id": item["ingredient_id"]},
                    ).scalar_one()
                    articles_non_ajoutes.append({
                        "ingredient": article,
                        "quantite": float(item["quantite"]),
                        "unite": item["unite"],
                    })
                    continue
                raise

        # Valider la liste
        connexion.execute(
            text("""
                UPDATE shopping_lists
                SET statut = 'validee',
                    date_validation = CURRENT_TIMESTAMP
                WHERE id = :liste_id
            """),
            {"liste_id": liste_id}
        )

    return {
        "message": "Liste de courses validée avec succès.",
        "articles_ajoutes": len(items) - len(articles_non_ajoutes),
        "articles_non_ajoutes": articles_non_ajoutes,
    }


# --------------------------------------------------
# PATCH : ANNULER UNE LISTE
# --------------------------------------------------

@router.patch("/shopping-lists/{user_id}/{liste_id}/cancel")
def annuler_liste_courses(user_id: int, liste_id: int, current_user: dict = Depends(require_user_id)):

    with engine.begin() as connexion:

        liste = connexion.execute(
            text("""
                SELECT id, statut
                FROM shopping_lists
                WHERE id = :liste_id
                  AND user_id = :user_id
                FOR UPDATE
            """),
            {
                "liste_id": liste_id,
                "user_id": user_id
            }
        ).mappings().first()

        if not liste:
            raise HTTPException(
                status_code=404,
                detail="Liste de courses introuvable."
            )

        if liste["statut"] != "en_cours":
            raise HTTPException(
                status_code=409,
                detail="Seule une liste en cours peut être annulée."
            )

        connexion.execute(
            text("""
                UPDATE shopping_lists
                SET statut = 'annulee'
                WHERE id = :liste_id
            """),
            {"liste_id": liste_id}
        )

    return {"message": "Liste de courses annulée avec succès."}


# --------------------------------------------------
# GET : HISTORIQUE DES LISTES
# --------------------------------------------------

@router.get("/shopping-lists/{user_id}/history")
def historique_listes_courses(user_id: int, current_user: dict = Depends(require_user_id)):

    with engine.connect() as connexion:

        listes = connexion.execute(
            text("""
                SELECT
                    sl.id,
                    sl.semaine_debut,
                    sl.date_creation,
                    sl.date_validation,
                    sl.statut,
                    COUNT(sli.id) AS nombre_articles,
                    COUNT(sli.id) FILTER (
                        WHERE sli.achete = TRUE
                    ) AS articles_achetes
                FROM shopping_lists sl
                LEFT JOIN shopping_list_items sli
                    ON sli.shopping_list_id = sl.id
                WHERE sl.user_id = :user_id
                GROUP BY sl.id
                ORDER BY sl.date_creation DESC
            """),
            {"user_id": user_id}
        ).mappings().all()

        return {
            "historique": [dict(liste) for liste in listes]
        }
