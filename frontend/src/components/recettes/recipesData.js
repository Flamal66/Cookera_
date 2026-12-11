import pouletImage from '../../assets/planning/poulet-legumes.jpeg';
import quicheImage from '../../assets/planning/quiche-legumes.jpg';

export const recettes = [
    {
        id: 1,
        nom: 'Poulet et riz aux légumes',
        description: 'Un plat complet et coloré pour le quotidien.',
        temps: 30,
        difficulte: 'Facile',
        categorie: 'Rapide',
        image: pouletImage,
        ingredients: [
            { name: 'poulet', quantity: 200, unit: 'g' },
            { name: 'riz', quantity: 150, unit: 'g' },
            { name: 'courgette', quantity: 1, unit: 'u' },
        ],
        etapes: [
            'Faire cuire le riz dans une casserole.',
            'Couper le poulet et la courgette en morceaux.',
            'Faire revenir le poulet avec la courgette, puis servir avec le riz.',
        ],
    },
    {
        id: 2,
        nom: 'Quiche aux légumes',
        description: 'Une quiche généreuse à partager.',
        temps: 40,
        difficulte: 'Facile',
        categorie: 'Végétarien',
        image: quicheImage,
        ingredients: [
            { name: 'pâte brisée', quantity: 1, unit: 'u' },
            { name: 'courgettes', quantity: 2, unit: 'u' },
            { name: 'œufs', quantity: 3, unit: 'u' },
            { name: 'crème', quantity: 20, unit: 'cl' },
        ],
        etapes: [
            'Préchauffer le four à 180 °C.',
            'Garnir la pâte avec les légumes coupés.',
            'Verser les œufs battus avec la crème et enfourner 35 minutes.',
        ],
    },
];

export function dateToKey(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

export function keyToDate(dateKey) {
    return new Date(`${dateKey}T00:00:00`);
}
