import { useCallback, useEffect, useState } from "react";
import Header from "./components/Header";
import Navigation from "./components/Navigation";

import Planning from "./components/planning/Planning";
import Stock from "./components/stock/Stock";
import Recettes from "./components/recettes/Recettes";
import Courses from "./components/courses/Courses";
import { dateToKey, keyToDate } from "./components/recettes/recipesData";
import { apiRequest, getWeekStart, toRecipeView } from "./api";

import "./App.css"


function App() {
  const [activePage, setActivePage] = useState("Planning");
  const [session, setSession] = useState(() => {
    try { return JSON.parse(sessionStorage.getItem('cookera-session') || 'null'); }
    catch { return null; }
  });
  const [recipes, setRecipes] = useState([]);
  const [dataError, setDataError] = useState('');
  const [loadingRecipes, setLoadingRecipes] = useState(true);
  const [selectedPlanningDay, setSelectedPlanningDay] = useState(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return today;
  });
  const [plannedMeals, setPlannedMeals] = useState({});
  const [menuIds, setMenuIds] = useState({});

  const loadRecipes = useCallback(async () => {
    setLoadingRecipes(true);
    try {
      const rows = await apiRequest('/list-recipes');
      const enriched = await Promise.all(rows.map(async (recipe) => {
        const ingredients = session?.token
          ? await apiRequest(`/recipe-ingredients/${recipe.id}`, { token: session.token })
          : [];
        return toRecipeView(recipe, ingredients);
      }));
      setRecipes(enriched);
      setDataError('');
    } catch (error) { setDataError(error.message); }
    finally { setLoadingRecipes(false); }
  }, [session?.token]);

  useEffect(() => { loadRecipes(); }, [loadRecipes]);

  useEffect(() => {
    if (!session?.token) { setPlannedMeals({}); setMenuIds({}); return; }
    let cancelled = false;
    async function loadWeek() {
      try {
        const weekStart = getWeekStart(selectedPlanningDay);
        const result = await apiRequest(`/weekly-menus/${session.user.id}/${weekStart}`, { token: session.token });
        const meals = {};
        const ids = {};
        for (const item of result.menu || []) {
          const day = new Date(`${weekStart}T00:00:00`);
          day.setDate(day.getDate() + item.jour_semaine - 1);
          const dateKey = dateToKey(day);
          const type = item.type_repas.toUpperCase();
          const slot = `${dateKey}-${type}`;
          meals[dateKey] = { ...meals[dateKey], [type]: item.recipe_id };
          ids[slot] = item.id;
        }
        if (!cancelled) { setPlannedMeals((current) => ({ ...current, ...meals })); setMenuIds((current) => ({ ...current, ...ids })); }
      } catch (error) {
        if (!cancelled) setDataError(error.message);
      }
    }
    loadWeek();
    return () => { cancelled = true; };
  }, [session, selectedPlanningDay]);

  function handleUserUpdated(updatedUser) {
    setSession((current) => {
      if (!current) return current;
      const nextSession = { ...current, user: updatedUser };
      sessionStorage.setItem('cookera-session', JSON.stringify(nextSession));
      return nextSession;
    });
  }

  function handleAuthenticated(nextSession) {
    setSession(nextSession);
    sessionStorage.setItem('cookera-session', JSON.stringify(nextSession));
    setDataError('');
  }

  async function handleLogout() {
    if (session?.token) {
      try { await apiRequest('/logout', { method: 'POST', token: session.token }); }
      catch { /* Clear the local session even if the API is temporarily unavailable. */ }
    }
    sessionStorage.removeItem('cookera-session');
    setSession(null);
  }

  async function scheduleRecipe(recipeId, dateKey, mealType) {
    if (session?.token) {
      const weekStart = getWeekStart(keyToDate(dateKey));
      const weekday = (keyToDate(dateKey).getDay() + 6) % 7 + 1;
      const slot = `${dateKey}-${mealType}`;
      const menuId = menuIds[slot];
      const method = menuId ? 'PATCH' : 'POST';
      const path = menuId ? `/weekly-menus/${menuId}` : `/weekly-menus/${session.user.id}`;
      try {
        const savedMenu = await apiRequest(path, {
          method,
          token: session.token,
          body: JSON.stringify(menuId
            ? { recipe_id: recipeId }
            : { recipe_id: recipeId, jour_semaine: weekday, type_repas: mealType.toLowerCase(), semaine_debut: weekStart, nombre_parts: 2 }),
        });
        if (!menuId && savedMenu?.menu_id) {
          setMenuIds((current) => ({ ...current, [slot]: savedMenu.menu_id }));
        }
        setDataError('');
      } catch (error) {
        setDataError(error.message);
        return;
      }
    }
    setPlannedMeals((currentMeals) => ({
      ...currentMeals,
      [dateKey]: {
        ...currentMeals[dateKey],
        [mealType]: recipeId,
      },
    }));
    setSelectedPlanningDay(keyToDate(dateKey));
    setActivePage("Planning");
  }

  async function removeScheduledRecipe(dateKey, mealType) {
    const slot = `${dateKey}-${mealType}`;
    if (session?.token) {
      const scheduledDate = keyToDate(dateKey);
      const weekStart = getWeekStart(scheduledDate);
      const weekday = (scheduledDate.getDay() + 6) % 7 + 1;
      let matchingMeal;
      try {
        const result = await apiRequest(`/weekly-menus/${session.user.id}/${weekStart}`, { token: session.token });
        matchingMeal = result.menu?.find((item) => (
          Number(item.jour_semaine) === weekday && item.type_repas.toUpperCase() === mealType
        ));
      } catch (error) {
        setDataError(error.message);
        return;
      }
      if (!matchingMeal) {
        setDataError('Ce repas n’a pas été retrouvé dans le planning enregistré.');
        return;
      }
      try {
        await apiRequest(`/weekly-menus/${matchingMeal.id}`, { method: 'DELETE', token: session.token });
      } catch (error) {
        setDataError(error.message);
        return;
      }
    }

    setMenuIds((current) => {
      const next = { ...current };
      delete next[slot];
      return next;
    });
    setPlannedMeals((current) => {
      const next = { ...current };
      const dayMeals = { ...(next[dateKey] || {}) };
      delete dayMeals[mealType];
      if (Object.keys(dayMeals).length > 0) next[dateKey] = dayMeals;
      else delete next[dateKey];
      return next;
    });
    setDataError('');
  }

  async function generateWeekPlan(weekDate) {
    const weekStart = getWeekStart(weekDate);
    const monday = keyToDate(weekStart);
    const weekDays = Array.from({ length: 7 }, (_, index) => {
      const day = new Date(monday);
      day.setDate(day.getDate() + index);
      return day;
    });
    const mealsForWeek = {};
    const idsForWeek = {};
    const stockIngredientIds = new Set();
    let stockWasLoaded = false;

    if (session?.token) {
      try {
        const result = await apiRequest(`/weekly-menus/${session.user.id}/${weekStart}`, { token: session.token });
        for (const item of result.menu || []) {
          const date = new Date(`${weekStart}T00:00:00`);
          date.setDate(date.getDate() + Number(item.jour_semaine) - 1);
          const dateKey = dateToKey(date);
          const type = item.type_repas.toUpperCase();
          const slot = `${dateKey}-${type}`;
          mealsForWeek[dateKey] = { ...mealsForWeek[dateKey], [type]: item.recipe_id };
          idsForWeek[slot] = item.id;
        }
      } catch (error) {
        setDataError(error.message);
        throw error;
      }

      try {
        const stock = await apiRequest(`/stock/${session.user.id}`, { token: session.token });
        for (const item of stock) {
          if (Number(item.quantite) > 0) stockIngredientIds.add(String(item.ingredient_id));
        }
        stockWasLoaded = true;
      } catch (error) {
        setDataError(error.message);
        throw error;
      }
    } else {
      for (const day of weekDays) {
        const dateKey = dateToKey(day);
        if (plannedMeals[dateKey]) mealsForWeek[dateKey] = { ...plannedMeals[dateKey] };
      }
    }

    const openSlots = weekDays.flatMap((day) => {
      const dateKey = dateToKey(day);
      return ['MIDI', 'SOIR']
        .filter((type) => !mealsForWeek[dateKey]?.[type])
        .map((type) => ({ day, dateKey, type }));
    });

    if (openSlots.length === 0) {
      setDataError('');
      return { message: 'Cette semaine est déjà complète.' };
    }

    const candidates = session?.token
      ? recipes.filter((recipe) => Array.isArray(recipe.ingredients) && recipe.ingredients.length > 0)
      : recipes;
    if (candidates.length === 0) {
      setDataError('');
      return { message: 'Aucune recette avec ingrédients n’est disponible pour générer le planning.' };
    }

    const scoreByStock = (recipe) => {
      const ingredients = recipe.ingredients || [];
      const coveredCount = ingredients.filter((ingredient) => stockIngredientIds.has(String(ingredient.id))).length;
      return { coverage: ingredients.length ? coveredCount / ingredients.length : 0, coveredCount };
    };
    const chooseBestStockMatch = (options) => {
      const ranked = options.map((recipe) => ({ recipe, ...scoreByStock(recipe) }));
      ranked.sort((first, second) => second.coverage - first.coverage || second.coveredCount - first.coveredCount);
      const best = ranked[0];
      const tied = ranked.filter((candidate) => candidate.coverage === best.coverage && candidate.coveredCount === best.coveredCount);
      return tied[Math.floor(Math.random() * tied.length)].recipe;
    };
    const usedRecipeIds = new Set(Object.values(mealsForWeek).flatMap((dayMeals) => Object.values(dayMeals).map(String)));
    const recipesByDay = {};
    const generatedMeals = openSlots.map((slot) => {
      const sameDayIds = recipesByDay[slot.dateKey] || new Set();
      let options = candidates.filter((recipe) => !usedRecipeIds.has(String(recipe.id)) && !sameDayIds.has(String(recipe.id)));
      if (options.length === 0) options = candidates.filter((recipe) => !sameDayIds.has(String(recipe.id)));
      if (options.length === 0) options = candidates;
      const recipe = chooseBestStockMatch(options);
      usedRecipeIds.add(String(recipe.id));
      sameDayIds.add(String(recipe.id));
      recipesByDay[slot.dateKey] = sameDayIds;
      return { ...slot, recipe };
    });

    const savedMeals = [];
    let saveError = null;
    for (const meal of generatedMeals) {
      let menuId = null;
      if (session?.token) {
        const weekday = (meal.day.getDay() + 6) % 7 + 1;
        try {
          const saved = await apiRequest(`/weekly-menus/${session.user.id}`, {
            method: 'POST',
            token: session.token,
            body: JSON.stringify({
              recipe_id: meal.recipe.id,
              jour_semaine: weekday,
              type_repas: meal.type.toLowerCase(),
              semaine_debut: weekStart,
              nombre_parts: 2,
            }),
          });
          menuId = saved.menu_id;
        } catch (error) {
          saveError = error;
          break;
        }
      }
      savedMeals.push({ ...meal, menuId });
    }

    setPlannedMeals((current) => {
      const next = { ...current };
      for (const day of weekDays) delete next[dateToKey(day)];
      Object.assign(next, mealsForWeek);
      for (const meal of savedMeals) {
        next[meal.dateKey] = { ...next[meal.dateKey], [meal.type]: meal.recipe.id };
      }
      return next;
    });
    setMenuIds((current) => {
      const next = { ...current };
      const weekDateKeys = new Set(weekDays.map(dateToKey));
      for (const slot of Object.keys(next)) {
        if (weekDateKeys.has(slot.slice(0, 10))) delete next[slot];
      }
      Object.assign(next, idsForWeek);
      for (const meal of savedMeals) {
        if (meal.menuId) next[`${meal.dateKey}-${meal.type}`] = meal.menuId;
      }
      return next;
    });

    if (saveError) {
      setDataError(saveError.message);
      return { message: `Planning partiellement généré : ${savedMeals.length} repas ajoutés sur ${generatedMeals.length}.` };
    }
    setDataError('');
    const stockMessage = session?.token
      ? stockWasLoaded && stockIngredientIds.size > 0
        ? ' en privilégiant les recettes utilisant les ingrédients présents dans le stock'
        : stockWasLoaded
          ? ' au hasard, car aucun ingrédient disponible n’a été trouvé en stock'
          : ''
      : ' sans accès au stock du compte';
    return { message: `${savedMeals.length} repas ajoutés aux créneaux libres de la semaine${stockMessage}.` };
  }

  return (
    <div className="app-container">
      <Header user={session?.user} token={session?.token} onUserUpdated={handleUserUpdated} onRecipesChanged={loadRecipes} onAuthenticated={handleAuthenticated} onLogout={handleLogout} />
      {dataError && <p className="app-data-error" role="alert">{dataError}</p>}
      {loadingRecipes && <p className="app-data-loading" role="status">Chargement des recettes…</p>}
      <main className="main-content">
        {activePage === "Planning" ? (
          <Planning
            recipes={recipes}
            plannedMeals={plannedMeals}
            selectedDay={selectedPlanningDay}
            onSelectDay={setSelectedPlanningDay}
            onScheduleRecipe={scheduleRecipe}
            onRemoveRecipe={removeScheduledRecipe}
            onGenerateWeekPlan={generateWeekPlan}
          />
        )
        : activePage === "Stock" ? <Stock session={session} />
        : activePage === "Recettes" ? (
          <Recettes recipes={recipes} plannedMeals={plannedMeals} token={session?.token} onRecipesChanged={loadRecipes} onScheduleRecipe={scheduleRecipe} />
        )
        : activePage === "Courses" ? <Courses session={session} selectedDay={selectedPlanningDay} />
        : <Planning />
        }
      </main>
      <Navigation 
      activePage={activePage}
      setActivePage={setActivePage}/>
    </div>
  );
}

export default App
