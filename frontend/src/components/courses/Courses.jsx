import { useEffect, useState } from 'react';
import { apiRequest, getWeekStart } from '../../api';
import './Courses.css';

function Courses({ session, selectedDay }) {
    const [list, setList] = useState(null);
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const [busy, setBusy] = useState(false);
    const [editingItemId, setEditingItemId] = useState(null);
    const [quantityDraft, setQuantityDraft] = useState('');
    const weekStart = getWeekStart(selectedDay);

    async function loadList() {
        if (!session?.token) { setList(null); return; }
        try {
            const result = await apiRequest(`/shopping-lists/${session.user.id}/${weekStart}`, { token: session.token });
            setList(result);
            setError('');
        } catch (requestError) {
            if (requestError.message.includes('Aucune liste de courses')) {
                setList(null);
                setError('');
            } else setError(requestError.message);
        }
    }

    useEffect(() => { loadList(); }, [session?.token, weekStart]);

    async function generateList() {
        setBusy(true);
        setError('');
        setNotice('');
        try {
            await apiRequest(`/shopping-lists/${session.user.id}/${weekStart}`, { method: 'POST', token: session.token });
            await loadList();
        } catch (requestError) { setError(requestError.message); }
        finally { setBusy(false); }
    }

    async function regenerateList() {
        setBusy(true);
        setError('');
        setNotice('');
        try {
            const result = await apiRequest(`/shopping-lists/${session.user.id}/${weekStart}/regenerate`, { method: 'POST', token: session.token });
            setEditingItemId(null);
            if (result.aucun_repas) {
                setList(null);
                setNotice(result.message);
            } else {
                setNotice('Liste régénérée depuis le planning.');
                await loadList();
            }
        } catch (requestError) { setError(requestError.message); }
        finally { setBusy(false); }
    }

    async function toggleItem(item) {
        setBusy(true);
        try {
            await apiRequest(`/shopping-lists/items/${item.id}`, {
                method: 'PATCH', token: session.token,
                body: JSON.stringify({ achete: !item.achete }),
            });
            await loadList();
        } catch (requestError) { setError(requestError.message); }
        finally { setBusy(false); }
    }

    function editQuantity(item) {
        setEditingItemId(item.id);
        setQuantityDraft(String(item.quantite));
    }

    async function saveQuantity(item) {
        const quantity = Number(quantityDraft);
        if (!Number.isFinite(quantity) || quantity < 0) {
            setError('Saisis une quantité égale ou supérieure à zéro.');
            return;
        }
        setBusy(true);
        try {
            if (quantity === 0) {
                await apiRequest(`/shopping-lists/items/${item.id}`, { method: 'DELETE', token: session.token });
            } else {
                await apiRequest(`/shopping-lists/items/${item.id}`, {
                    method: 'PATCH', token: session.token,
                    body: JSON.stringify({ quantite: quantity }),
                });
            }
            setEditingItemId(null);
            setError('');
            await loadList();
        } catch (requestError) { setError(requestError.message); }
        finally { setBusy(false); }
    }

    async function removeItem(item) {
        setBusy(true);
        try {
            await apiRequest(`/shopping-lists/items/${item.id}`, { method: 'DELETE', token: session.token });
            setError('');
            await loadList();
        } catch (requestError) { setError(requestError.message); }
        finally { setBusy(false); }
    }

    async function validateList() {
        setBusy(true);
        try {
            const result = await apiRequest(`/shopping-lists/${session.user.id}/${list.liste.id}/validate`, { method: 'POST', token: session.token });
            if (result.articles_non_ajoutes?.length) {
                const names = result.articles_non_ajoutes.map((item) => item.ingredient).join(', ');
                setNotice(`Liste validée. À ajouter manuellement au stock après vérification de l’unité : ${names}.`);
            } else {
                setNotice('Les achats cochés ont été ajoutés au stock.');
            }
            await loadList();
        } catch (requestError) { setError(requestError.message); }
        finally { setBusy(false); }
    }

    return (
        <section style={{ padding: '16px' }}>
            <h2>Ma liste de courses</h2>
            <p>Semaine du {new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long' }).format(new Date(`${weekStart}T00:00:00`))}</p>
            {!session && <p>Connectez-vous pour créer et consulter votre liste.</p>}
            {session && !list && <button className="generate-list shopping-list-primary-action" type="button" onClick={generateList} disabled={busy}>Générer depuis mon planning</button>}
            {error && <p role="alert" style={{ color: '#b42318' }}>{error}</p>}
            {notice && <p className="shopping-list-notice" role="status">{notice}</p>}
            {list && <>
                {list.liste.statut === 'validee' && <button type="button" className="generate-list shopping-list-primary-action" onClick={regenerateList} disabled={busy}>Générer une nouvelle liste</button>}
                <p className="shopping-list-status">État : {list.liste.statut}</p>
                {list.ingredients.length === 0
                    ? <>
                        <p>{list.liste.statut === 'en_cours' ? 'La liste est vide.' : 'Rien à acheter : tout est déjà en stock.'}</p>
                    </>
                    : <ul className="shopping-list-items">
                        {list.ingredients.map((item) => <li className="shopping-list-item" key={item.id}>
                            <div className="shopping-list-item-main">
                                <label className={item.achete ? 'shopping-list-item-label is-bought' : 'shopping-list-item-label'}>
                                    <input type="checkbox" checked={item.achete} disabled={busy || list.liste.statut !== 'en_cours'} onChange={() => toggleItem(item)} />
                                    <span><strong>{item.ingredient}</strong><small>{item.quantite} {item.unite} à acheter{item.quantite_conditionnement > 1 ? ` · format de ${item.quantite_conditionnement} ${item.unite}` : ''}</small></span>
                                </label>
                                {list.liste.statut === 'en_cours' && <div className="shopping-list-item-actions">
                                    <button type="button" disabled={busy} onClick={() => editQuantity(item)}>Ajuster</button>
                                    <button type="button" disabled={busy} onClick={() => removeItem(item)}>Retirer</button>
                                </div>}
                            </div>
                            {item.conversion_requise && <div className="shopping-list-warning" role="status">
                                Le stock contient {item.stock_quantite} {item.stock_unite}, mais la recette utilise {item.unite}. L’équivalence est inconnue; la quantité complète a été ajoutée. Ajuste ce que tu veux acheter.
                            </div>}
                            {item.conditionnement_indisponible && <div className="shopping-list-warning" role="status">
                                Impossible de calculer le conditionnement d’achat en {item.unite_achat}. La quantité reste exprimée en {item.unite}; ajoute l’équivalence dans la fiche de l’ingrédient.
                            </div>}
                            {editingItemId === item.id && <div className="shopping-list-edit">
                                <label htmlFor={`shopping-quantity-${item.id}`}>Quantité à acheter ({item.unite})</label>
                                <input id={`shopping-quantity-${item.id}`} type="number" min="0" step="any" value={quantityDraft} onChange={(event) => setQuantityDraft(event.target.value)} />
                                <small>Saisis la quantité manquante après avoir tenu compte de ton stock. Mets 0 pour retirer l’article.</small>
                                <div>
                                    <button type="button" className="generate-list" disabled={busy} onClick={() => saveQuantity(item)}>Enregistrer</button>
                                    <button type="button" className="shopping-list-cancel" disabled={busy} onClick={() => setEditingItemId(null)}>Annuler</button>
                                </div>
                            </div>}
                        </li>)}
                    </ul>}
                {list.liste.statut === 'en_cours' && <div className="shopping-list-footer-actions">
                    <button type="button" className="generate-list" onClick={validateList} disabled={busy}>Valider les achats cochés</button>
                    <button type="button" className="shopping-list-regenerate-button" onClick={regenerateList} disabled={busy}>Régénérer la liste</button>
                </div>}
                {list.liste.statut === 'obsolete' && <button type="button" className="generate-list shopping-list-primary-action" onClick={regenerateList} disabled={busy}>Régénérer la liste</button>}
            </>}
        </section>
    );
}

export default Courses;
