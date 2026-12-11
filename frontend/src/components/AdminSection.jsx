import { useEffect, useRef, useState } from 'react';
import './AdminSection.css';
import croix from '../assets/croix.png';
import { apiRequest, resolveApiImage } from '../api';

const ingredientUnits = [
    ['g', 'Gramme (g)'], ['kg', 'Kilogramme (kg)'], ['mg', 'Milligramme (mg)'],
    ['ml', 'Millilitre (ml)'], ['cl', 'Centilitre (cl)'], ['l', 'Litre (l)'],
    ['pièce', 'Pièce'], ['cuillère à café', 'Cuillère à café'],
    ['cuillère à soupe', 'Cuillère à soupe'], ['tasse', 'Tasse'], ['verre', 'Verre'],
    ['pincée', 'Pincée'], ['gousse', 'Gousse'], ['tranche', 'Tranche'],
    ['feuille', 'Feuille'], ['brin', 'Brin'], ['botte', 'Botte'],
    ['poignée', 'Poignée'], ['pot', 'Pot'], ['boîte', 'Boîte'],
    ['flacon', 'Flacon'], ['bouteille', 'Bouteille'], ['bidon', 'Bidon'], ['sachet', 'Sachet'],
];

const adminOptions = [
    { title: 'Recettes', description: 'Ajouter / Modifier / Supprimer une recette' },
    { title: 'Ingrédients', description: 'Ajouter / Modifier / Supprimer un ingrédient' },
];

function Feedback({ status, error }) {
    return <>
        {status && <p className="profile-form-status" role="status">{status}</p>}
        {error && <p className="profile-form-error" role="alert">{error}</p>}
    </>;
}

function AdminSection({ token, setActiveWindow, onRecipesChanged }) {
    const [section, setSection] = useState('');
    const [items, setItems] = useState([]);
    const [loadedSection, setLoadedSection] = useState('');
    const [saving, setSaving] = useState(false);
    const [status, setStatus] = useState('');
    const [error, setError] = useState('');
    const [recipe, setRecipe] = useState({ nom: '', description: '', instructions: '', temps_preparation: 0, temps_cuisson: 0, nombre_parts: 2, image_data: '' });
    const [editingRecipeId, setEditingRecipeId] = useState(null);
    const [ingredient, setIngredient] = useState({ nom: '', categorie: '', unite: '', unite_achat: '', quantite_conditionnement: 1, unites: [], conversions: [], image_data: '' });
    const [conversionDraft, setConversionDraft] = useState({ source: '', target: '', factor: '' });
    const [editingIngredientId, setEditingIngredientId] = useState(null);
    const recipeFormRef = useRef(null);
    const ingredientFormRef = useRef(null);
    const isRecipes = section === 'Recettes';

    useEffect(() => {
        if (!section) return undefined;
        let cancelled = false;
        apiRequest(isRecipes ? '/list-recipes' : '/list-ingredients', { token })
            .then((rows) => { if (!cancelled) { setItems(rows); setLoadedSection(section); } })
            .catch((loadError) => { if (!cancelled) { setError(loadError.message); setLoadedSection(section); } });
        return () => { cancelled = true; };
    }, [section, isRecipes, token]);

    async function addItem(event) {
        event.preventDefault();
        if (!isRecipes && ingredient.unites.length === 0) { setError('Choisissez au moins une unité de mesure.'); return; }
        setSaving(true); setError(''); setStatus('');
        const editingIngredient = !isRecipes && editingIngredientId !== null;
        const editingRecipe = isRecipes && editingRecipeId !== null;
        try {
            const path = isRecipes ? editingRecipe ? `/patch-recipe/${editingRecipeId}` : '/add-recipe' : editingIngredient ? `/patch-ingredient/${editingIngredientId}` : '/add-ingredient';
            const method = isRecipes ? editingRecipe ? 'PATCH' : 'POST' : editingIngredient ? 'PATCH' : 'POST';
            const payload = isRecipes
                ? { ...recipe, nom: recipe.nom.trim(), description: recipe.description.trim() || null }
                : { nom: ingredient.nom.trim(), categorie: ingredient.categorie.trim(), unite: editingIngredient ? ingredient.unite : ingredient.unites[0], unite_achat: ingredient.unite_achat || (editingIngredient ? ingredient.unite : ingredient.unites[0]), quantite_conditionnement: Number(ingredient.quantite_conditionnement), unites: ingredient.unites, conversions: ingredient.conversions, ...(ingredient.image_data ? { image_data: ingredient.image_data } : {}) };
            if (editingRecipe && !recipe.image_data) delete payload.image_data;
            const saved = await apiRequest(path, { method, token, body: JSON.stringify(payload) });
            setItems((current) => (editingIngredient
                ? current.map((item) => item.id === saved.id ? saved : item)
                : isRecipes && editingRecipe
                    ? current.map((item) => item.id === editingRecipeId ? { ...item, ...payload, ...saved } : item)
                    : [...current, saved]).sort((a, b) => a.nom.localeCompare(b.nom, 'fr')));
            setStatus(isRecipes ? editingRecipe ? 'Recette modifiée.' : 'Recette ajoutée.' : editingIngredient ? 'Ingrédient modifié.' : 'Ingrédient ajouté.');
            if (!isRecipes && saved.conditionnement_configurable === false) {
                setStatus(`${editingIngredient ? 'Ingrédient modifié.' : 'Ingrédient ajouté.'} Le conditionnement sera enregistrable après la migration 007.`);
            }
            if (isRecipes) {
                setRecipe({ nom: '', description: '', instructions: '', temps_preparation: 0, temps_cuisson: 0, nombre_parts: 2, image_data: '' });
                setEditingRecipeId(null);
                onRecipesChanged?.();
            } else {
                setIngredient({ nom: '', categorie: '', unite: '', unite_achat: '', quantite_conditionnement: 1, unites: [], conversions: [], image_data: '' });
                setConversionDraft({ source: '', target: '', factor: '' });
                setEditingIngredientId(null);
            }
        } catch (saveError) { setError(saveError.message); }
        finally { setSaving(false); }
    }

    function editRecipe(item) {
        setRecipe({ nom: item.nom, description: item.description || '', instructions: item.instructions || '', temps_preparation: item.temps_preparation || 0, temps_cuisson: item.temps_cuisson || 0, nombre_parts: item.nombre_parts || 2, image_url: item.image_url, image_data: '' });
        setEditingRecipeId(item.id);
        setError('');
        setStatus('');
        recipeFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    function cancelRecipeEdit() {
        setRecipe({ nom: '', description: '', instructions: '', temps_preparation: 0, temps_cuisson: 0, nombre_parts: 2, image_data: '' });
        setEditingRecipeId(null);
        setError('');
        setStatus('');
    }

    function editIngredient(item) {
        const unites = [...new Set([item.unite, ...(item.unites || [])].filter(Boolean))];
        setIngredient({ nom: item.nom, categorie: item.categorie, unite: item.unite, unite_achat: item.unite_achat || item.unite, quantite_conditionnement: item.quantite_conditionnement || 1, unites, conversions: item.conversions || [], image_url: item.image_url, image_data: '' });
        setConversionDraft({ source: '', target: '', factor: '' });
        setEditingIngredientId(item.id);
        setError('');
        setStatus('');
        ingredientFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    function cancelIngredientEdit() {
        setIngredient({ nom: '', categorie: '', unite: '', unite_achat: '', quantite_conditionnement: 1, unites: [], conversions: [], image_data: '' });
        setConversionDraft({ source: '', target: '', factor: '' });
        setEditingIngredientId(null);
        setError('');
        setStatus('');
    }

    async function removeItem(item) {
        const label = isRecipes ? 'cette recette' : 'cet ingrédient';
        if (!window.confirm(`Supprimer ${label} « ${item.nom} » ?`)) return;
        setSaving(true); setError(''); setStatus('');
        try {
            await apiRequest(isRecipes ? `/rm-recipe/${item.id}` : `/rm-ingredient/${item.id}`, { method: 'DELETE', token });
            setItems((current) => current.filter((entry) => entry.id !== item.id));
            if (editingIngredientId === item.id) cancelIngredientEdit();
            setStatus(isRecipes ? 'Recette supprimée.' : 'Ingrédient supprimé.');
            if (isRecipes) onRecipesChanged?.();
        } catch (removeError) { setError(removeError.message); }
        finally { setSaving(false); }
    }

    function close() { setSection(''); setActiveWindow(''); }
    function addIngredientConversion() {
        const factor = Number(conversionDraft.factor);
        if (!ingredient.unites.includes(conversionDraft.source) || !ingredient.unites.includes(conversionDraft.target)
            || conversionDraft.source === conversionDraft.target || !Number.isFinite(factor) || factor <= 0) {
            setError('Choisissez deux unités différentes et une équivalence supérieure à zéro.');
            return;
        }
        if (ingredient.conversions.some((item) =>
            (item.unite_source === conversionDraft.source && item.unite_cible === conversionDraft.target)
            || (item.unite_source === conversionDraft.target && item.unite_cible === conversionDraft.source))) {
            setError('Une équivalence existe déjà entre ces deux unités.');
            return;
        }
        setIngredient((current) => ({
            ...current,
            conversions: [...current.conversions, { unite_source: conversionDraft.source, unite_cible: conversionDraft.target, facteur: factor }],
        }));
        setConversionDraft({ source: '', target: '', factor: '' });
        setError('');
    }
    function returnToAdmin() {
        setSection('');
        cancelRecipeEdit();
        cancelIngredientEdit();
        setItems([]);
        setLoadedSection('');
        setError('');
        setStatus('');
    }
    function handleImageChange(event, setForm) {
        const file = event.target.files?.[0];
        if (!file) return;
        const supportedTypes = ['image/jpeg', 'image/png', 'image/webp'];
        if (!supportedTypes.includes(file.type)) {
            setError('Choisissez une image PNG, JPEG ou WebP.');
            event.target.value = '';
            return;
        }
        if (file.size > 5 * 1024 * 1024) {
            setError('L’image ne doit pas dépasser 5 Mo.');
            event.target.value = '';
            return;
        }
        const reader = new FileReader();
        reader.onload = () => {
            setForm((current) => ({ ...current, image_data: String(reader.result) }));
            setError('');
        };
        reader.onerror = () => setError('Impossible de lire ce fichier image.');
        reader.readAsDataURL(file);
    }
    const title = section || 'Administration';

    return <div className="admin-background" role="presentation" onClick={close}>
        <section className="admin-container" role="dialog" aria-modal="true" aria-labelledby="admin-title" onClick={(event) => event.stopPropagation()}>
            <div className="admin-header">
                {section && <button className="admin-back" type="button" onClick={returnToAdmin}>‹ Retour</button>}
                <h3 id="admin-title">{title}</h3>
                <button className="profile-close" type="button" aria-label="Fermer" onClick={close}><img src={croix} alt="" /></button>
            </div>
            {!section ? <div className="admin-section-list">
                {adminOptions.map(({ title: optionTitle, description }) => <button className="admin-section" key={optionTitle} type="button" onClick={() => { setLoadedSection(''); setError(''); setStatus(''); setSection(optionTitle); }}>
                    <span className="admin-section-copy"><strong>{optionTitle}</strong><small>{description}</small></span>
                    <span className="admin-chevron" aria-hidden="true">›</span>
                </button>)}
            </div> : <div className="admin-content">
                {isRecipes ? <form ref={recipeFormRef} className="profile-settings-form" onSubmit={addItem}>
                    <label>Nom<input value={recipe.nom} onChange={(event) => setRecipe({ ...recipe, nom: event.target.value })} maxLength="150" required /></label>
                    <label>Description<textarea value={recipe.description} onChange={(event) => setRecipe({ ...recipe, description: event.target.value })} /></label>
                    <label>Instructions<textarea value={recipe.instructions} onChange={(event) => setRecipe({ ...recipe, instructions: event.target.value })} required /></label>
                    <label>Image de la recette<input type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => handleImageChange(event, setRecipe)} required={editingRecipeId === null} /></label>
                    {(recipe.image_data || recipe.image_url) && <img className="admin-image-preview" src={recipe.image_data || resolveApiImage(recipe.image_url)} alt="Aperçu de la recette" />}
                    {editingRecipeId !== null && <small className="admin-unit-help">Choisissez une nouvelle image pour remplacer la photo actuelle.</small>}
                    <label>Temps de préparation (min)<input type="number" min="0" value={recipe.temps_preparation} onChange={(event) => setRecipe({ ...recipe, temps_preparation: Number(event.target.value) })} required /></label>
                    <label>Temps de cuisson (min)<input type="number" min="0" value={recipe.temps_cuisson} onChange={(event) => setRecipe({ ...recipe, temps_cuisson: Number(event.target.value) })} required /></label>
                    <label>Nombre de parts<input type="number" min="1" value={recipe.nombre_parts} onChange={(event) => setRecipe({ ...recipe, nombre_parts: Number(event.target.value) })} required /></label>
                    <Feedback status={status} error={error} />
                    <button className="profile-save-button" type="submit" disabled={saving}>{saving ? 'Enregistrement…' : editingRecipeId !== null ? 'Enregistrer les modifications' : 'Ajouter la recette'}</button>
                    {editingRecipeId !== null && <button className="admin-cancel-edit" type="button" disabled={saving} onClick={cancelRecipeEdit}>Annuler la modification</button>}
                </form> : <form ref={ingredientFormRef} className="profile-settings-form" onSubmit={addItem}>
                    <label>Nom<input value={ingredient.nom} onChange={(event) => setIngredient({ ...ingredient, nom: event.target.value })} maxLength="100" required /></label>
                    <label>Catégorie<select value={ingredient.categorie} onChange={(event) => setIngredient({ ...ingredient, categorie: event.target.value })} required>
                        <option value="" disabled>Choisir une catégorie</option>
                        <option value="frais">Frais</option><option value="sec">Sec</option><option value="surg">Surgelé</option>
                    </select></label>
                    <fieldset className="admin-units-fieldset" aria-label="Unités disponibles">
                        <legend>Unités disponibles</legend>
                        <div className="admin-units-options">
                            {[...ingredientUnits, ...ingredient.unites.filter((unit) => !ingredientUnits.some(([value]) => value === unit)).map((unit) => [unit, unit])].map(([value, label]) => <label key={value}>
                                <input type="checkbox" checked={ingredient.unites.includes(value)} disabled={editingIngredientId !== null && value === ingredient.unite} onChange={(event) => setIngredient((current) => {
                                    const unites = event.target.checked ? [...current.unites, value] : current.unites.filter((unit) => unit !== value);
                                    const unite_achat = unites.includes(current.unite_achat) ? current.unite_achat : unites[0] || '';
                                    return { ...current, unites, unite_achat, conversions: current.conversions.filter((conversion) => unites.includes(conversion.unite_source) && unites.includes(conversion.unite_cible)) };
                                })} />
                                <span>{label}</span>
                            </label>)}
                        </div>
                        <small className="admin-unit-help">{editingIngredientId !== null ? `L’unité de référence du stock reste ${ingredient.unite}. Les unités encore utilisées dans une recette ou une liste de courses ne peuvent pas être retirées.` : 'Choisissez une ou plusieurs unités. La première sélectionnée sera l’unité de référence du stock.'}</small>
                    </fieldset>
                    <fieldset className="admin-purchase-fieldset" aria-label="Conditionnement d’achat">
                        <legend>Conditionnement d’achat</legend>
                        <label>Unité utilisée dans la liste de courses<select value={ingredient.unite_achat} onChange={(event) => setIngredient((current) => ({ ...current, unite_achat: event.target.value }))} required>
                            <option value="" disabled>Choisir une unité</option>
                            {ingredient.unites.map((unit) => <option key={unit} value={unit}>{unit}</option>)}
                        </select></label>
                        <label>Quantité par conditionnement<input type="number" min="0.000001" step="any" value={ingredient.quantite_conditionnement} onChange={(event) => setIngredient((current) => ({ ...current, quantite_conditionnement: event.target.value }))} required /></label>
                        <small className="admin-unit-help">Exemples : poivre vendu au flacon → unité « flacon », format 1 ; huile en bidon de 3 l → unité « l », format 3. Ajoutez aussi l’équivalence entre cette unité et celle des recettes.</small>
                    </fieldset>
                    <fieldset className="admin-conversions-fieldset" aria-label="Équivalences propres à l’ingrédient">
                        <legend>Équivalences propres à cet ingrédient</legend>
                        <small className="admin-unit-help">Exemple : 1 pièce = 150 g. Ajoutez seulement les équivalences que vous connaissez.</small>
                        <div className="admin-conversion-draft">
                            <label>1
                                <select value={conversionDraft.source} onChange={(event) => setConversionDraft((current) => ({ ...current, source: event.target.value }))}>
                                    <option value="">Unité</option>
                                    {ingredient.unites.map((unit) => <option key={unit} value={unit}>{unit}</option>)}
                                </select>
                            </label>
                            <span>=</span>
                            <label>
                                <input type="number" min="0.000001" step="any" value={conversionDraft.factor} onChange={(event) => setConversionDraft((current) => ({ ...current, factor: event.target.value }))} aria-label="Quantité équivalente" />
                            </label>
                            <label>
                                <select value={conversionDraft.target} onChange={(event) => setConversionDraft((current) => ({ ...current, target: event.target.value }))}>
                                    <option value="">Unité</option>
                                    {ingredient.unites.map((unit) => <option key={unit} value={unit}>{unit}</option>)}
                                </select>
                            </label>
                            <button type="button" onClick={addIngredientConversion}>Ajouter</button>
                        </div>
                        {ingredient.conversions.length > 0 && <ul className="admin-conversion-list">{ingredient.conversions.map((conversion, index) => <li key={`${conversion.unite_source}-${conversion.unite_cible}`}>
                            1 {conversion.unite_source} = {conversion.facteur} {conversion.unite_cible}
                            <button type="button" aria-label={`Retirer la conversion ${conversion.unite_source} vers ${conversion.unite_cible}`} onClick={() => setIngredient((current) => ({ ...current, conversions: current.conversions.filter((_, itemIndex) => itemIndex !== index) }))}>Retirer</button>
                        </li>)}</ul>}
                    </fieldset>
                    <label>Image de l’ingrédient<input type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => handleImageChange(event, setIngredient)} required={editingIngredientId === null} /></label>
                    {(ingredient.image_data || ingredient.image_url) && <img className="admin-image-preview" src={ingredient.image_data || resolveApiImage(ingredient.image_url)} alt="Aperçu de l’ingrédient" />}
                    {editingIngredientId !== null && <small className="admin-unit-help">Choisissez une nouvelle image pour remplacer l’image actuelle.</small>}
                    <Feedback status={status} error={error} />
                    <button className="profile-save-button" type="submit" disabled={saving}>{saving ? 'Enregistrement…' : editingIngredientId !== null ? 'Enregistrer les modifications' : 'Ajouter l’ingrédient'}</button>
                    {editingIngredientId !== null && <button className="admin-cancel-edit" type="button" disabled={saving} onClick={cancelIngredientEdit}>Annuler la modification</button>}
                </form>}
                <h4 className="admin-list-title">Éléments existants</h4>
                {loadedSection !== section ? <p role="status">Chargement…</p> : <ul className="admin-item-list">{items.map((item) => <li key={item.id}>
                    <span><strong>{item.nom}</strong>{isRecipes
                        ? <small>{Number(item.temps_preparation || 0) + Number(item.temps_cuisson || 0)} min</small>
                        : <small>{item.categorie} · {(item.unites || [item.unite]).join(', ')}</small>}</span>
                    <div className="admin-item-actions">
                        <button type="button" disabled={saving} aria-label={`Modifier ${item.nom}`} onClick={() => isRecipes ? editRecipe(item) : editIngredient(item)}>Modifier</button>
                        <button type="button" disabled={saving} aria-label={`Supprimer ${item.nom}`} onClick={() => removeItem(item)}>Supprimer</button>
                    </div>
                </li>)}</ul>}
                {loadedSection === section && items.length === 0 && !error && <p>Aucun élément pour le moment.</p>}
                {error && !status && <Feedback error={error} />}
            </div>}
        </section>
    </div>;
}

export default AdminSection;
