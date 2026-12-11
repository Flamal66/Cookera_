import { useEffect, useState } from "react";
import "./Planning.css"
import DaySelector from "./DaySelector";
import MealCard from "./MealCard";
import { dateToKey } from "../recettes/recipesData";

import flecheGauche from '../../assets/fleche-gauche.png'
import flecheDroite from '../../assets/fleche-droite.png'
function getMonday(date) {
    const dateInt = date.getDay();
    const monday = new Date(date.getFullYear(),
        date.getMonth(),
        date.getDate() - (dateInt === 0 ? 6 : dateInt - 1));

        return monday;
}

function formatWeekRange(start, end) {
    const day = new Intl.DateTimeFormat("fr-FR", {
        day: "numeric"
    });

    const month = new Intl.DateTimeFormat("fr-FR", {
        month: "short"
    });

    const sameMonth = start.getMonth() === end.getMonth()
        && start.getFullYear() === end.getFullYear();


    if (sameMonth) {
        return `${day.format(start)} - ${day.format(end)} ${month.format(end)}`;
    }


    return `${day.format(start)} ${month.format(start)} - ${day.format(end)} ${month.format(end)}`;
}

function Planning({ recipes, plannedMeals, selectedDay, onSelectDay, onScheduleRecipe, onRemoveRecipe, onGenerateWeekPlan }) {
    const [currentWeek, setWeek] = useState(getMonday(new Date()));
    const [pickerMealType, setPickerMealType] = useState(null);
    const [generatingPlan, setGeneratingPlan] = useState(false);
    const [generationMessage, setGenerationMessage] = useState('');

    useEffect(() => {
        setWeek(getMonday(selectedDay));
    }, [selectedDay]);

    const weekdays = Array.from({length: 7}, (element, index) => {
        return new Date(currentWeek.getFullYear(),
        currentWeek.getMonth(),
        currentWeek.getDate() + index)
    });

    async function generateWeekPlan() {
        if (generatingPlan) return;
        setGeneratingPlan(true);
        setGenerationMessage('');
        try {
            const result = await onGenerateWeekPlan(currentWeek);
            setGenerationMessage(result?.message || 'Planning généré.');
        } catch (error) {
            setGenerationMessage(error.message || 'Impossible de générer le planning.');
        } finally {
            setGeneratingPlan(false);
        }
    }



    return (
        <div className="planning-container">
            <div className="planning-header-container">
            <h2 className="planning-title">Ma semaine</h2>
            <div className="buttons-week">
                <button className="select-week"
                    onClick={() => {
                        const newWeek = new Date(currentWeek);
                        newWeek.setDate(newWeek.getDate() - 7);
                        setWeek(newWeek);
                        onSelectDay(newWeek);
                    }}>
                    <img src={flecheGauche} alt="fleche semaine precedente" 
                        width={10}
                        />
                </button>
                <p className="little-txt">{formatWeekRange(weekdays[0], weekdays[6])}</p>
                <button className="select-week"
                    onClick={() => {
                        const newWeek = new Date(currentWeek);
                        newWeek.setDate(newWeek.getDate() + 7);
                        setWeek(newWeek);
                        onSelectDay(newWeek);
                    }}>
                    <img src={flecheDroite} alt="fleche vers la semaine suivante"
                        width={10}
                        />
                </button>
            </div>
        </div>
        <DaySelector
            selectedDay={selectedDay}
            onSelect={onSelectDay}
            weekdays={weekdays}
        />
        {['MIDI', 'SOIR'].map((type) => {
            const recipeId = plannedMeals[dateToKey(selectedDay)]?.[type];
            const recipe = recipes.find((item) => String(item.id) === String(recipeId));

            return recipe ? (
                <MealCard
                    key={`${type}-${recipe.id}`}
                    type={type}
                    recipeName={recipe.nom}
                    duration={recipe.temps}
                    image={recipe.image}
                    ingredients={recipe.ingredients}
                    steps={recipe.etapes}
                    onRemove={() => onRemoveRecipe(dateToKey(selectedDay), type)}
                />
            ) : (
                <button
                    className="empty-meal-slot"
                    key={type}
                    type="button"
                    onClick={() => setPickerMealType(type)}
                >
                    <span className="empty-meal-slot-plus" aria-hidden="true">＋</span>
                    <span>
                        <strong>{type === 'MIDI' ? 'Déjeuner' : 'Dîner'}</strong>
                        <small>Choisir une recette</small>
                    </span>
                </button>
            );
        })}
        {pickerMealType && (
            <div
                className="planning-recipe-picker-overlay"
                onMouseDown={(event) => {
                    if (event.target === event.currentTarget) setPickerMealType(null);
                }}
            >
                <section
                    className="planning-recipe-picker"
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="planning-recipe-picker-title"
                >
                    <button
                        className="planning-recipe-picker-close"
                        type="button"
                        aria-label="Fermer la sélection"
                        onClick={() => setPickerMealType(null)}
                    >×</button>
                    <h2 id="planning-recipe-picker-title">
                        Choisir une recette pour le {pickerMealType === 'MIDI' ? 'déjeuner' : 'dîner'}
                    </h2>
                    <p className="planning-recipe-picker-date">
                        {new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }).format(selectedDay)}
                    </p>
                    <div className="planning-recipe-picker-list">
                        {recipes.map((recipe) => (
                            <button
                                className="planning-recipe-option"
                                key={recipe.id}
                                type="button"
                                onClick={() => {
                                    onScheduleRecipe(recipe.id, dateToKey(selectedDay), pickerMealType);
                                    setPickerMealType(null);
                                }}
                            >
                                <img src={recipe.image} alt="" />
                                <span>
                                    <strong>{recipe.nom}</strong>
                                    <small>{recipe.temps} min · {recipe.difficulte}</small>
                                </span>
                            </button>
                        ))}
                    </div>
                </section>
            </div>
        )}
        <div className="generate-container">
            <button className="generate-button" type="button" onClick={generateWeekPlan} disabled={generatingPlan}>
                {generatingPlan ? 'Génération…' : 'Générer mon planning'}
            </button>
        </div>
        {generationMessage && <p className="planning-generation-message" role="status">{generationMessage}</p>}
    </div>
);
}

export default Planning;
