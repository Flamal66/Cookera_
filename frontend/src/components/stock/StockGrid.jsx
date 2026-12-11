import { useEffect, useState } from 'react'
import './StockGrid.css'
import { apiRequest, resolveApiImage } from '../../api'

import milk from '../../assets/stock/bouteille-lait.png'
import carrot from '../../assets/stock/carrots.png'
import egg from '../../assets/stock/eggs.png'
import chicken from '../../assets/stock/filet-poulet.png'
import meet from '../../assets/stock/fresh-meet.png'
import tomato from '../../assets/stock/tomato.png'
import courgette from '../../assets/stock/courgette.png'
import pomme from '../../assets/stock/pomme.png'
import fromage from '../../assets/stock/fromage.png'
import champignons from '../../assets/stock/ingredients/champignons.png'
import cremeFraiche from '../../assets/stock/ingredients/creme-fraiche.png'
import riz from '../../assets/stock/ingredients/riz.png'
import huileOlive from '../../assets/stock/ingredients/huile-olive.png'
import sel from '../../assets/stock/ingredients/sel.jpg'
import poivre from '../../assets/stock/ingredients/poivre.jpg'

function visualFor(name) {
    const value = name.toLocaleLowerCase('fr');
    if (value.includes('lait')) return milk;
    if (value.includes('carotte')) return carrot;
    if (value.includes('oeuf') || value.includes('œuf')) return egg;
    if (value.includes('poulet')) return chicken;
    if (value.includes('viande')) return meet;
    if (value.includes('tomate')) return tomato;
    if (value.includes('courgette')) return courgette;
    if (value.includes('pomme')) return pomme;
    if (value.includes('fromage')) return fromage;
    if (value.includes('champignon')) return champignons;
    if (value.includes('crème') || value.includes('creme')) return cremeFraiche;
    if (value.includes('riz')) return riz;
    if (value.includes('huile') && value.includes('olive')) return huileOlive;
    if (value.includes('sel')) return sel;
    if (value.includes('poivre')) return poivre;
    return null;
}

function ingredientVisual(ingredient) {
    return resolveApiImage(ingredient?.image_url) || visualFor(ingredient?.nom || '');
}

function categoryBadgeClass(category) {
    const normalizedCategory = typeof category === 'string'
        ? category.trim().toLocaleLowerCase('fr')
        : '';
    return ['frais', 'sec', 'surg'].includes(normalizedCategory)
        ? `category-${normalizedCategory}`
        : '';
}

function StockCard({ name, category, quantity, unit, visual, onQuantityChange }) {
    const [isOpen, setOpen] = useState(false)
    const [action, setAction] = useState('add')
    const [amount, setAmount] = useState('')
    const [error, setError] = useState('')

    function openModal(nextAction) {
        setAction(nextAction)
        setAmount('')
        setError('')
        setOpen(true)
    }

    function handleSubmit(event) {
        event.preventDefault()
        const parsedAmount = Number(amount)
        if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
            setError('Saisissez une quantité supérieure à zéro.')
            return
        }
        if (action === 'remove' && parsedAmount > quantity) {
            setError(`Vous ne pouvez pas retirer plus de ${quantity} ${unit}.`)
            return
        }
        onQuantityChange(action === 'add' ? quantity + parsedAmount : quantity - parsedAmount)
        setOpen(false)
    }

    return (
        <div className="stock-card">
            <div className='cat-food'>
                <p className={`category-badge ${categoryBadgeClass(category)}`.trim()}>{category}</p>
            </div>

            {visual ? <img src={visual} alt={name} /> : <div className="stock-card-image-placeholder" aria-hidden="true" />}

            <h3>{name}</h3>

            <div className="sub-stock-card">
                <p>{quantity} {unit}</p>

                <div className="add-remove-buttons">
                    <button type="button" aria-label={`Retirer ${name}`} onClick={() => openModal('remove')}>-</button>
                    <button type="button" aria-label={`Ajouter ${name}`} onClick={() => openModal('add')}>+</button>
                </div>
            </div>
            {isOpen && (
                <div className="stock-modal-overlay" onMouseDown={(event) => {
                    if (event.target === event.currentTarget) setOpen(false)
                }}>
                    <form className="stock-modal-content" onSubmit={handleSubmit}>
                        <h4>{action === 'add' ? 'Ajouter au stock' : 'Retirer du stock'}</h4>
                        <p className="stock-modal-ingredient">{name} · Stock actuel : {quantity} {unit}</p>
                        <label htmlFor={`quantity-${name}-${category}`}>
                            Quantité à {action === 'add' ? 'ajouter' : 'retirer'} ({unit})
                        </label>
                        <input
                            id={`quantity-${name}-${category}`}
                            type="number"
                            min="0.01"
                            step="any"
                            max={action === 'remove' ? quantity : undefined}
                            value={amount}
                            onChange={(event) => { setAmount(event.target.value); setError('') }}
                            autoFocus
                            required
                        />
                        {error && <p className="stock-modal-error" role="alert">{error}</p>}
                        <div className="stock-modal-buttons">
                            <button type="button" className="cancel-button" onClick={() => setOpen(false)}>Annuler</button>
                            <button type="submit" className="accept-button">Valider</button>
                        </div>
                    </form>
                </div>
            )}
        </div>
    )
}


function StockGrid({ active, search, session }) {
    const [isAddOpen, setAddOpen] = useState(false)
    const [selectedIngredientId, setSelectedIngredientId] = useState('')
    const [selectedUnit, setSelectedUnit] = useState('')
    const [newQuantity, setNewQuantity] = useState('')
    const [addError, setAddError] = useState('')
    const [ingredients, setIngredients] = useState([])
    const [ingredientCatalog, setIngredientCatalog] = useState([])
    const [loading, setLoading] = useState(false)

    async function loadStock() {
        if (!session?.token) { setIngredients([]); setIngredientCatalog([]); return; }
        setLoading(true);
        try {
            const [catalog, stock] = await Promise.all([
                apiRequest('/list-ingredients'),
                apiRequest(`/stock/${session.user.id}`, { token: session.token }),
            ]);
            setIngredientCatalog(catalog);
            setIngredients(stock.map((item) => ({
                id: item.ingredient_id, name: item.nom, category: item.categorie,
                quantity: Number(item.quantite), unit: item.unite, visual: ingredientVisual(item),
            })));
            setAddError('');
        } catch (error) { setAddError(error.message); }
        finally { setLoading(false); }
    }

    useEffect(() => { loadStock(); }, [session?.token, session?.user?.id]);

    function addIngredient(event) {
        event.preventDefault()
        const catalogIngredient = ingredientCatalog.find((item) => String(item.id) === selectedIngredientId)
        const quantity = Number(newQuantity)
        if (!catalogIngredient || !Number.isFinite(quantity) || quantity <= 0) {
            setAddError('Choisissez un ingrédient et une quantité supérieure à zéro.')
            return
        }

        apiRequest(`/stock/${session.user.id}`, {
            method: 'POST', token: session.token,
            body: JSON.stringify({ ingredient_id: catalogIngredient.id, quantite: quantity, unite: selectedUnit }),
        }).then(() => loadStock()).then(() => {
            setAddOpen(false); setSelectedIngredientId(''); setSelectedUnit(''); setNewQuantity('');
        }).catch((error) => setAddError(error.message));
    }

    async function updateIngredientQuantity(id, quantity) {
        try {
            if (quantity === 0) {
                await apiRequest(`/stock/${session.user.id}/${id}`, { method: 'DELETE', token: session.token });
            } else {
                await apiRequest(`/stock/${session.user.id}/${id}`, {
                    method: 'PATCH', token: session.token,
                    body: JSON.stringify({ quantite: quantity }),
                });
            }
            await loadStock();
        } catch (error) { setAddError(error.message); }
    }

    const selectedIngredient = ingredientCatalog.find((item) => String(item.id) === selectedIngredientId);
    const selectedIngredientVisual = ingredientVisual(selectedIngredient);

    const filteredIngredients = ingredients.filter((ingredient) => {
        if (ingredient.quantity <= 0) return false;
        const matchesCategory =
            active === "Tous" || active === ingredient.category;

        const matchesSearch =
            ingredient.name.toLowerCase().includes(search.toLowerCase());

        return matchesCategory && matchesSearch;
    });

    return (
        <>
        <div className="stock-grid">
            <button className="stock-add-ingredient" type="button" onClick={() => {
                setSelectedIngredientId('')
                setSelectedUnit('')
                setNewQuantity('')
                setAddError('')
                setAddOpen(true)
            }} disabled={!session || loading}>
                <span aria-hidden="true">+</span>
                <span>Ajouter un ingrédient</span>
            </button>
            {!session && <p className="stock-data-message">Connectez-vous pour consulter votre stock.</p>}
            {loading && <p className="stock-data-message">Chargement du stock…</p>}
            {addError && <p className="stock-data-error" role="alert">{addError}</p>}

            {filteredIngredients.map((ingredient) => (
                <StockCard
                    key={ingredient.id}
                    name={ingredient.name}
                    category={ingredient.category}
                    quantity={ingredient.quantity}
                    unit={ingredient.unit}
                    visual={ingredient.visual}
                    onQuantityChange={(quantity) => updateIngredientQuantity(ingredient.id, quantity)}
                />
            ))}

        </div>
        {isAddOpen && (
            <div className="stock-modal-overlay" onMouseDown={(event) => {
                if (event.target === event.currentTarget) setAddOpen(false)
            }}>
                <form className="stock-modal-content" onSubmit={addIngredient}>
                    <h4>Ajouter un ingrédient</h4>
                    <label htmlFor="stock-catalog-ingredient">Ingrédient</label>
                    <select
                        id="stock-catalog-ingredient"
                        className="stock-modal-select"
                        value={selectedIngredientId}
                        onChange={(event) => {
                            const nextId = event.target.value
                            const nextIngredient = ingredientCatalog.find((item) => String(item.id) === nextId)
                            setSelectedIngredientId(nextId)
                            setSelectedUnit(nextIngredient?.unite || '')
                            setAddError('')
                        }}
                        required
                    >
                        <option value="" disabled>Choisir dans la liste</option>
                        {ingredientCatalog.filter((item) => !ingredients.some((stockItem) => stockItem.id === item.id && stockItem.quantity > 0)).map((ingredient) => (
                            <option key={ingredient.id} value={ingredient.id}>
                                {ingredient.nom} · {ingredient.categorie}
                            </option>
                        ))}
                    </select>
                    {selectedIngredientId !== '' && (
                        <div className="stock-catalog-preview">
                            {selectedIngredientVisual
                                ? <img src={selectedIngredientVisual} alt="" />
                                : <div className="stock-catalog-image-placeholder" aria-hidden="true" />}
                            <span>{selectedUnit}</span>
                        </div>
                    )}
                    {selectedIngredientId !== '' && <label htmlFor="stock-new-unit">Unité de stockage
                        <select
                            id="stock-new-unit"
                            className="stock-modal-select"
                            value={selectedUnit}
                            onChange={(event) => setSelectedUnit(event.target.value)}
                            required
                        >
                            {[...new Set([selectedIngredient?.unite, ...(selectedIngredient?.unites || [])].filter(Boolean))].map((unit) => (
                                <option key={unit} value={unit}>{unit}</option>
                            ))}
                        </select>
                    </label>}
                    <label htmlFor="stock-new-quantity">Quantité initiale</label>
                    <input
                        id="stock-new-quantity"
                        type="number"
                        min="0.01"
                        step="any"
                        value={newQuantity}
                        onChange={(event) => { setNewQuantity(event.target.value); setAddError('') }}
                        required
                    />
                    {addError && <p className="stock-modal-error" role="alert">{addError}</p>}
                    <div className="stock-modal-buttons">
                        <button type="button" className="cancel-button" onClick={() => setAddOpen(false)}>Annuler</button>
                        <button type="submit" className="accept-button">Ajouter</button>
                    </div>
                </form>
            </div>
        )}
        </>
    )
}

export default StockGrid;
