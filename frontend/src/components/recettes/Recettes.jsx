import { useEffect, useMemo, useState } from 'react';
import { apiRequest } from '../../api';
import './Recettes.css';
import { dateToKey } from './recipesData';

const categories = ['Tout', 'Rapide', 'Végétarien', 'Favoris'];

function RecipeIngredientsEditor({ recipe, token, onChanged }) {
    const [ingredients, setIngredients] = useState(recipe.ingredients || []);
    const [catalog, setCatalog] = useState([]);
    const [selectedId, setSelectedId] = useState('');
    const [quantity, setQuantity] = useState('');
    const [unit, setUnit] = useState('');
    const [editingId, setEditingId] = useState(null);
    const [editValues, setEditValues] = useState({});
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        let cancelled = false;
        apiRequest('/list-ingredients').then((rows) => {
            if (!cancelled) {
                setCatalog(rows);
            }
        }).catch((failure) => { if (!cancelled) setError(failure.message); });
        if (token) {
            apiRequest(`/recipe-ingredients/${recipe.id}`, { token })
                .then((rows) => { if (!cancelled) setIngredients(rows.map((item) => ({ id: item.ingredient_id, name: item.nom, quantity: item.quantite, unit: item.unite }))); })
                .catch((failure) => { if (!cancelled) setError(failure.message); });
        } else {
            setIngredients(recipe.ingredients || []);
        }
        return () => { cancelled = true; };
    }, [recipe.id, token]);

    async function reload() {
        const rows = await apiRequest(`/recipe-ingredients/${recipe.id}`, { token });
        setIngredients(rows.map((item) => ({ id: item.ingredient_id, name: item.nom, quantity: item.quantite, unit: item.unite })));
        await onChanged?.();
    }

    async function submit(event) {
        event.preventDefault();
        if (!token) return;
        setBusy(true); setError('');
        try {
            await apiRequest(`/recipe-ingredients/${recipe.id}`, { method: 'POST', token, body: JSON.stringify({ ingredient_id: Number(selectedId), quantite: Number(quantity), unite: unit }) });
            setQuantity('');
            await reload();
        } catch (failure) { setError(failure.message); }
        finally { setBusy(false); }
    }

    async function save(item) {
        setBusy(true); setError('');
        const values = editValues[item.id] || { quantity: item.quantity, unit: item.unit };
        try {
            await apiRequest(`/recipe-ingredients/${recipe.id}/${item.id}`, { method: 'PATCH', token, body: JSON.stringify({ quantite: Number(values.quantity), unite: values.unit }) });
            setEditingId(null);
            await reload();
        } catch (failure) { setError(failure.message); }
        finally { setBusy(false); }
    }

    async function remove(item) {
        setBusy(true); setError('');
        try {
            await apiRequest(`/recipe-ingredients/${recipe.id}/${item.id}`, { method: 'DELETE', token });
            await reload();
        } catch (failure) { setError(failure.message); }
        finally { setBusy(false); }
    }

    const availableCatalog = catalog.filter((item) => !ingredients.some((associated) => String(associated.id) === String(item.id)));
    useEffect(() => {
        if (!availableCatalog.some((item) => String(item.id) === selectedId)) {
            const first = availableCatalog[0];
            setSelectedId(String(first?.id || ''));
            setUnit(first?.unite || '');
        }
    }, [catalog, ingredients, selectedId]);
    const unitsForIngredient = (ingredientId, currentUnit) => {
        const ingredient = catalog.find((item) => String(item.id) === String(ingredientId));
        return [...new Set([...(ingredient?.unites || [ingredient?.unite]), currentUnit].filter(Boolean))];
    };
    const selectedIngredient = catalog.find((item) => String(item.id) === selectedId);
    const selectedUnits = unitsForIngredient(selectedId, unit);

    return (
        <div className="recipe-ingredients-editor">
            {error && <p className="recipe-editor-error" role="alert">{error}</p>}
            {ingredients.length ? <ul className="recipe-ingredient-list">{ingredients.map((item) => {
                const editing = editingId === item.id;
                const values = editValues[item.id] || { quantity: item.quantity, unit: item.unit };
                return <li key={item.id ?? item.name}>
                    {editing ? <>
                        <strong>{item.name}</strong>
                        <label>Quantité<input type="number" min="0.001" step="any" value={values.quantity} onChange={(event) => setEditValues((all) => ({ ...all, [item.id]: { ...values, quantity: event.target.value } }))} /></label>
                        <label>Unité<select value={values.unit} onChange={(event) => setEditValues((all) => ({ ...all, [item.id]: { ...values, unit: event.target.value } }))}>
                            {unitsForIngredient(item.id, values.unit).map((value) => <option key={value} value={value}>{value}</option>)}
                        </select></label>
                        <button type="button" disabled={busy || !Number(values.quantity) || !values.unit.trim()} onClick={() => save(item)}>Enregistrer</button>
                        <button type="button" disabled={busy} onClick={() => setEditingId(null)}>Annuler</button>
                    </> : <>
                        <span><strong>{item.quantity} {item.unit}</strong> {item.name}</span>
                        {token && <span className="recipe-ingredient-actions"><button type="button" disabled={busy} onClick={() => { setEditingId(item.id); setEditValues((all) => ({ ...all, [item.id]: { quantity: item.quantity, unit: item.unit } })); }}>Modifier</button><button type="button" disabled={busy} onClick={() => remove(item)}>Supprimer</button></span>}
                    </>}
                </li>;
            })}</ul> : <p className="recipe-ingredients-empty">Aucun ingrédient associé pour le moment.</p>}
            {token ? <form className="recipe-ingredient-form" onSubmit={submit}>
                <h4>Ajouter un ingrédient existant</h4>
                <label>Ingrédient<select required value={selectedId} onChange={(event) => { setSelectedId(event.target.value); setUnit(catalog.find((item) => String(item.id) === event.target.value)?.unite || ''); }}>
                    <option value="" disabled>Choisir dans le catalogue</option>
                    {availableCatalog.map((item) => <option key={item.id} value={item.id}>{item.nom}</option>)}
                </select></label>
                <div className="recipe-ingredient-form-row">
                    <label>Quantité<input type="number" min="0.001" step="any" required value={quantity} onChange={(event) => setQuantity(event.target.value)} placeholder="Ex. 250" /></label>
                    <label>Unité<select required value={unit} onChange={(event) => setUnit(event.target.value)} disabled={!selectedIngredient}>
                        {selectedUnits.map((value) => <option key={value} value={value}>{value}</option>)}
                    </select></label>
                </div>
                <button className="recipe-schedule-button" type="submit" disabled={busy || !selectedId}>Ajouter l’ingrédient</button>
            </form> : <p className="recipe-editor-login">Connectez-vous pour ajouter, modifier ou supprimer les ingrédients de cette recette.</p>}
        </div>
    );
}

function Recettes({ recipes, plannedMeals, token, onRecipesChanged, onScheduleRecipe }) {
    const [recherche, setRecherche] = useState('');
    const [categorieActive, setCategorieActive] = useState('Tout');
    const [favoris, setFavoris] = useState([]);
    const [recetteSelectionnee, setRecetteSelectionnee] = useState(null);
    const [isScheduleOpen, setScheduleOpen] = useState(false);
    const [datePlanning, setDatePlanning] = useState(() => dateToKey(new Date()));
    const [creneauPlanning, setCreneauPlanning] = useState('MIDI');
    const recettesFiltrees = useMemo(() => recipes.filter((recette) => {
        const correspondRecherche = recette.nom.toLocaleLowerCase('fr').includes(recherche.toLocaleLowerCase('fr'));
        const correspondCategorie = categorieActive === 'Tout'
            || (categorieActive === 'Favoris' ? favoris.includes(recette.id)
                : categorieActive === 'Rapide' ? recette.temps <= 30
                    : !recette.ingredients.some((ingredient) => /viande|poulet|porc|boeuf|bœuf|poisson/i.test(ingredient.name)));
        return correspondRecherche && correspondCategorie;
    }), [recipes, recherche, categorieActive, favoris]);
    const recetteDejaPlanifieeId = plannedMeals[datePlanning]?.[creneauPlanning];
    const recetteDejaPlanifiee = recipes.find((recette) => String(recette.id) === String(recetteDejaPlanifieeId));

    function basculerFavori(event, recetteId) {
        event.stopPropagation();
        setFavoris((actuels) => actuels.includes(recetteId)
            ? actuels.filter((id) => id !== recetteId)
            : [...actuels, recetteId]);
    }

    return (
        <section className="recipes-page">
            <header className="recipes-header">
                <h2>Mes recettes</h2>
                <p>Retrouvez vos idées pour le prochain repas.</p>
            </header>

            <label className="recipes-search">
                <span aria-hidden="true">⌕</span>
                <input
                    type="search"
                    placeholder="Rechercher une recette"
                    value={recherche}
                    onChange={(event) => setRecherche(event.target.value)}
                />
            </label>

            <div className="recipes-filters" role="group" aria-label="Filtrer les recettes">
                {categories.map((categorie) => (
                    <button
                        key={categorie}
                        type="button"
                        className={categorieActive === categorie ? 'recipe-filter is-active' : 'recipe-filter'}
                        onClick={() => setCategorieActive(categorie)}
                    >
                        {categorie}
                    </button>
                ))}
            </div>

            <div className="recipes-list">
                {recettesFiltrees.map((recette) => (
                    <article
                        className="recipe-row"
                        key={recette.id}
                    >
                        <button
                            type="button"
                            className="recipe-row-open"
                            onClick={() => setRecetteSelectionnee(recette)}
                        >
                            <img className="recipe-row-image" src={recette.image} alt="" />
                            <div className="recipe-row-info">
                                <h3>{recette.nom}</h3>
                                <div className="recipe-row-meta">
                                    <span aria-label={`${recette.temps} minutes`}>◷ {recette.temps} min</span>
                                    <span className="recipe-level">{recette.difficulte}</span>
                                </div>
                            </div>
                        </button>
                        <button
                            type="button"
                            className={favoris.includes(recette.id) ? 'recipe-favorite is-favorite' : 'recipe-favorite'}
                            aria-label={favoris.includes(recette.id) ? 'Retirer des favoris' : 'Ajouter aux favoris'}
                            aria-pressed={favoris.includes(recette.id)}
                            onClick={(event) => basculerFavori(event, recette.id)}
                        >
                            {favoris.includes(recette.id) ? '♥' : '♡'}
                        </button>
                    </article>
                ))}
                {recettesFiltrees.length === 0 && (
                    <p className="recipes-empty">Aucune recette ne correspond à votre recherche.</p>
                )}
            </div>

            {recetteSelectionnee && (
                <div className="recipe-detail-overlay" onMouseDown={(event) => {
                    if (event.target === event.currentTarget) setRecetteSelectionnee(null);
                }}>
                    <section className="recipe-detail-panel" role="dialog" aria-modal="true" aria-labelledby="recipe-detail-title">
                        <button className="recipe-detail-close" type="button" aria-label="Fermer" onClick={() => setRecetteSelectionnee(null)}>×</button>
                        <img className="recipe-detail-image" src={recetteSelectionnee.image} alt="" />
                        <h2 id="recipe-detail-title">{recetteSelectionnee.nom}</h2>
                        <p className="recipe-detail-description">{recetteSelectionnee.description}</p>
                        <p className="recipe-detail-time">◷ {recetteSelectionnee.temps} min · {recetteSelectionnee.difficulte}</p>
                        <h3>Ingrédients</h3>
                        <RecipeIngredientsEditor key={`${recetteSelectionnee.id}-${token ? 'signed-in' : 'guest'}`} recipe={recetteSelectionnee} token={token} onChanged={onRecipesChanged} />
                        <h3>Préparation</h3>
                        <ol>{recetteSelectionnee.etapes.map((etape) => <li key={etape}>{etape}</li>)}</ol>
                        <button
                            className="recipe-schedule-button"
                            type="button"
                            onClick={() => setScheduleOpen(true)}
                        >
                            Ajouter au planning
                        </button>
                    </section>
                </div>
            )}

            {recetteSelectionnee && isScheduleOpen && (
                <div
                    className="schedule-modal-overlay"
                    onMouseDown={(event) => {
                        if (event.target === event.currentTarget) setScheduleOpen(false);
                    }}
                >
                    <form
                        className="schedule-modal"
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="schedule-modal-title"
                        onSubmit={(event) => {
                            event.preventDefault();
                            onScheduleRecipe(recetteSelectionnee.id, datePlanning, creneauPlanning);
                        }}
                    >
                        <button
                            className="schedule-modal-close"
                            type="button"
                            aria-label="Fermer la fenêtre d’ajout au planning"
                            onClick={() => setScheduleOpen(false)}
                        >
                            ×
                        </button>
                        <h2 id="schedule-modal-title">Ajouter au planning</h2>
                        <p className="schedule-modal-recipe">{recetteSelectionnee.nom}</p>
                        <label>
                            Date
                            <input
                                type="date"
                                required
                                value={datePlanning}
                                onChange={(event) => setDatePlanning(event.target.value)}
                            />
                        </label>
                        <label>
                            Repas
                            <select
                                value={creneauPlanning}
                                onChange={(event) => setCreneauPlanning(event.target.value)}
                            >
                                <option value="MIDI">Déjeuner</option>
                                <option value="SOIR">Dîner</option>
                            </select>
                        </label>
                        {recetteDejaPlanifiee && (
                            <p className="recipe-schedule-note">
                                Ce créneau contient déjà « {recetteDejaPlanifiee.nom} ». L’ajout le remplacera.
                            </p>
                        )}
                        <button className="recipe-schedule-button" type="submit" disabled={!datePlanning}>
                            {recetteDejaPlanifiee ? 'Remplacer et ajouter' : 'Ajouter'}
                        </button>
                    </form>
                </div>
            )}
        </section>
    );
}

export default Recettes;
