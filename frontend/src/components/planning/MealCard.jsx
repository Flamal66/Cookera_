import { useState } from 'react';
import flecheDroite from '../../assets/fleche-droite.png'
import horloge from '../../assets/lhorloge.png'
import IngredientItem from './IngredientItem'
import './MealCard.css'


function MealDetail({ingredients, steps}){
    /* Check des ingrédients */
    const [checkedIngredients, setCheckedIngredients] = useState(Array(ingredients.length).fill(false));
    const checkedCount = checkedIngredients.filter(value => value === true).length;

    /* Check des étapes de recette */
    const [checkedSteps, setCheckedSteps] = useState(Array(steps.length).fill(false));
    const checkedCountStep = checkedSteps.filter(value => value === true).length;

    const allIngredientsChecked = checkedCount === ingredients.length;
    const allStepsChecked = checkedCountStep === steps.length;

    const canFinalize = allIngredientsChecked &&
                        allStepsChecked &&
                        ingredients.length > 0 &&
                        steps.length > 0;

    const progress = ingredients.length === 0
        ? 0
        : (checkedCount / ingredients.length) * 100;

    const progressStep = steps.length === 0
        ? 0
        : (checkedCountStep / steps.length) * 100;

    return (
        <>
            <div className='meal-detail-section'>
                <h4>Ingrédients</h4>
                <div className="progress-info">
                    <span>{checkedCount} / {ingredients.length}</span>
                    <span>{Math.round(progress)} %</span>
                </div>

                <div className="progress-bar">
                    <div
                        className="progress-bar-fill"
                        style={{ width: `${progress}%` }}
                    />
                </div>
                <ul className='ingredients-list'>
                {ingredients.map((ingredient, index) => (
                    <li key={ingredient.id ?? index}>
                        <input
                            type='checkbox'
                            aria-label={`Ingrédient : ${ingredient.name}`}
                            onChange={() => {
                                const newChecked = [...checkedIngredients];
                                newChecked[index] = !newChecked[index];
                                setCheckedIngredients(newChecked);
                            }}
                            checked={checkedIngredients[index]}
                        />
                        <IngredientItem
                            name={ingredient.name}
                            quantity={ingredient.quantity}
                            unit={ingredient.unit}
                        />
                    </li>
                ))}
                </ul>
            </div>
            <div className='meal-detail-section'>
                <h4>Préparation</h4>
                <div className="progress-info">
                    <span>{checkedCountStep} / {steps.length}</span>
                    <span>{Math.round(progressStep)} %</span>
                </div>

                <div className="progress-bar">
                    <div
                        className="progress-bar-fill"
                        style={{ width: `${progressStep}%` }}
                    />
                </div>
                <ol className='steps-list'>
                {steps.map((step, index) => (
                    <li key={index}>
                        <label>
                            <input type='checkbox' 
                            onChange={() => {
                                const newCheckedStep = [...checkedSteps];
                                newCheckedStep[index] = !newCheckedStep[index];
                                setCheckedSteps(newCheckedStep);
                            }}
                            checked={checkedSteps[index]}/>
                            {step}
                        </label>
                    </li>    
                ))}
                </ol>
            </div>
            <div className="validate-button-container">
                <button
                    className="validate-recipe-button"
                    disabled={!canFinalize}
                >
                    {canFinalize ? "Finaliser la recette" : "Recette en cours"}
                </button>
            </div>
        </>
    );
}

function MealCard({type, recipeName, duration, image, ingredients = [], steps = [], onRemove}) {
    const [isOpen, setOpen] = useState(false);

    return (
        <div className="meal-container">
            <div className="meal-header-container">
                <h3 >{type === "MIDI" ? "Déjeuner" : "Dîner"}</h3>
                <p className='meal-type'>{type}</p>
            </div>
            <div className="meal-card-container">
                {onRemove && <button
                    className="meal-remove-button"
                    type="button"
                    aria-label={`Retirer ${recipeName} du planning`}
                    title="Retirer du planning"
                    onClick={onRemove}
                >×</button>}
                <button className="meal-main-container"
                    onClick={() => setOpen(!isOpen)}
                    aria-expanded={isOpen}
                >
                    <div className='submeal-main-container'>
                    <img src={image} alt="photo de la recette"
                    width={100}
                    className='recipe-img'/>
                        <div className="meal-info-recipe">
                            <h4 className='recipe-txt'>{recipeName}</h4>
                            <div className='duration'>
                                <img src={horloge} alt="png d'une horloge" width={10} height={10}/>
                                <p className='duration-txt'>{duration} min</p>
                            </div>
                        </div>
                    </div>
                    <img src={flecheDroite} alt="fleche vers la recette"
                        width={10}
                        height={10}
                        className={`select-recipe ${isOpen ? "recipe-active" : ""}`}/>
                </button>
            </div>
            <div className={`meal-details-wrapper ${isOpen ? "details-open" : ""}`}>
                <MealDetail
                    ingredients={ingredients}
                    steps={steps}
                />
            </div>
        </div>
    );
}

export default MealCard;
