import { useState } from 'react';
import doubleFleches from '../../assets/double-fleche.png'
import './IngredientItem.css'


function IngredientItem({name, quantity, unit}){
    const [isOpen, setOpen] = useState(false)
    const [newQuantity, setQuantity] = useState(quantity)
    const [currentQuantity, setCurrentQuantity] = useState(quantity);

    const [newName, setNewName] = useState(name);
    const [currentName, setCurrentName] = useState(name);
    const [newUnit, setNewUnit] = useState(unit);
    const [currentUnit, setCurrentUnit] = useState(unit);

    const ingredients = [
        { name: 'Poulet', unit: 'g' },
        { name: 'Dinde', unit: 'g' },
        { name: 'Boeuf', unit: 'g' },
        { name: 'Tofu', unit: 'g' },
        { name: 'Riz', unit: 'g' },
        { name: 'Courgette', unit: 'u' }
    ]

    function handleCancel() {
        setQuantity(currentQuantity);
        setNewName(currentName);
        setNewUnit(currentUnit);
        setOpen(false);
    }

    return (
        <>
        <div className='ingredient-info-container'>
            <p>{currentUnit === 'u' ? `${currentQuantity} ${currentName}` : `${currentQuantity} ${currentUnit} de ${currentName}`}</p>
            <button
                onClick={() => setOpen(true)}
            >
                <img src={doubleFleches} alt="bouton changer"/>
            </button>
        </div>
        {isOpen && (
            <div className='modal-overlay'>
                <div className='modal-content'>
                    <h4>Modifier un ingrédient</h4>
                    <h5>Quantité</h5>
                    <label>
                        <input type='number' value={newQuantity}
                            onChange={(e) => setQuantity(Number(e.target.value))}
                        />
                        <span>{newUnit}</span>
                    </label>
                    <h5>Remplacer l'ingrédient</h5>
                    <label>
                        <select id="ingredient" value={newName}
                            onChange={(e) => {
                                const selectedIngredient = ingredients.find(
                                    (ingredient) => ingredient.name === e.target.value
                                );
                                setNewName(selectedIngredient.name);
                                setNewUnit(selectedIngredient.unit);
                            }}
                        >
                        {ingredients.map((ingredient) => (
                            <option key={ingredient.name} value={ingredient.name}>
                                {ingredient.name}
                            </option>
                        ))}
                        </select>
                    </label>
                    <div className='modal-buttons'>
                        <button className='cancel-button'
                            onClick={handleCancel}>
                            <p>Annuler</p>
                        </button>
                        <button className='accept-button'
                            onClick={() => {
                                setCurrentQuantity(newQuantity);
                                setCurrentName(newName);
                                setCurrentUnit(newUnit);
                                setOpen(false);
                            }}
                        >
                            <p>Valider</p>
                        </button>
                    </div>
                </div>
            </div>
        )}
        </>
    )
}

export default IngredientItem;