import chickenImage from './assets/planning/poulet-legumes.jpeg';
import quicheImage from './assets/planning/quiche-legumes.jpg';

const API_BASE_URL = `${window.location.protocol}//${window.location.hostname}:8000`;

export function resolveApiImage(imagePath) {
    return imagePath ? new URL(imagePath, API_BASE_URL).toString() : null;
}

export async function apiRequest(path, { token, ...options } = {}) {
    const headers = new Headers(options.headers || {});
    if (options.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
    if (token) headers.set('Authorization', `Bearer ${token}`);

    let response;
    try {
        response = await fetch(`${API_BASE_URL}${path}`, { ...options, headers });
    } catch {
        throw new Error(`Connexion à l’API impossible (${API_BASE_URL}). Vérifiez que le backend tourne sur le port 8000 et que l’origine ${window.location.origin} est autorisée par CORS.`);
    }

    const contentType = response.headers.get('content-type') || '';
    const data = contentType.includes('application/json') ? await response.json() : null;
    if (!response.ok) {
        throw new Error(data?.detail || `Erreur du serveur (HTTP ${response.status}).`);
    }
    return data;
}

export function getWeekStart(date) {
    const monday = new Date(date);
    const day = monday.getDay();
    monday.setDate(monday.getDate() - (day === 0 ? 6 : day - 1));
    return `${monday.getFullYear()}-${String(monday.getMonth() + 1).padStart(2, '0')}-${String(monday.getDate()).padStart(2, '0')}`;
}

export function toRecipeView(recipe, ingredients = []) {
    const instructions = (recipe.instructions || '').split(/\r?\n/).map((step) => step.trim()).filter(Boolean);
    return {
        id: recipe.id,
        nom: recipe.nom,
        description: recipe.description || '',
        temps: Number(recipe.temps_preparation || 0) + Number(recipe.temps_cuisson || 0),
        difficulte: 'Facile',
        categorie: 'Tout',
        image: resolveApiImage(recipe.image_url) || (/quiche|tarte|légum/i.test(recipe.nom) ? quicheImage : chickenImage),
        ingredients: ingredients.map((item) => ({ id: item.ingredient_id, name: item.nom, quantity: item.quantite, unit: item.unite })),
        etapes: instructions,
    };
}
