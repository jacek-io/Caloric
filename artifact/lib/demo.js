// Generated from src/lib/demo.ts by artifact/build-lib.mjs
/** Sample meals with photos, so the app can be seen full before anything is logged. Their ids start with "demo-". */
const FOODS = {
    oatmeal: { en: "Oatmeal with banana", pl: "Owsianka z bananem", grams: 350, kcal: 110, protein: 4, carbs: 20, fat: 2 },
    "chicken-rice": { en: "Chicken, rice and salad", pl: "Kurczak, ryż i sałatka", grams: 500, kcal: 150, protein: 14, carbs: 12, fat: 6 },
    apple: { en: "Apple", pl: "Jabłko", grams: 180, kcal: 52, protein: 0.3, carbs: 14, fat: 0.2 },
    pizza: { en: "Pizza margherita", pl: "Pizza margherita", grams: 700, kcal: 270, protein: 11, carbs: 33, fat: 10 },
    bowl: { en: "Chicken bowl", pl: "Bowl z kurczakiem", grams: 800, kcal: 190, protein: 13, carbs: 25, fat: 4.5 },
    burger: { en: "Burger and fries", pl: "Burger z frytkami", grams: 900, kcal: 260, protein: 9, carbs: 22, fat: 15 },
};
/** Days ago, hour, food, and a portion factor: a week with full days, a light day and a gap. */
const PLAN = [
    [0, 8, "oatmeal", 1],
    [0, 13, "chicken-rice", 1],
    [0, 16, "apple", 1],
    [1, 8, "oatmeal", 1],
    [1, 19, "pizza", 0.8],
    [2, 13, "bowl", 1],
    [2, 16, "apple", 1],
    [2, 19, "chicken-rice", 0.6],
    [3, 14, "burger", 1],
    [5, 8, "oatmeal", 1],
    [5, 13, "chicken-rice", 1],
    [5, 19, "bowl", 0.5],
];
/** Stored thumbnails are only trusted as data URLs; the sample photos are the one other source allowed. */
export const isDemoPhoto = (src) => /^\/?demo\/[a-z-]+\.jpg$/.test(src);
export const isDemoMeal = (meal) => meal.id.startsWith("demo-");
/** `base` is where the photos live: "/demo/" in the app, "demo/" in the artifact. */
export function demoMeals(now, locale, base) {
    return PLAN.map(([ago, hour, food, factor], index) => {
        const at = new Date(now);
        at.setDate(at.getDate() - ago);
        at.setHours(hour, 0, 0, 0);
        const f = FOODS[food];
        return {
            id: `demo-${index}`,
            loggedAt: at.toISOString(),
            thumbnail: `${base}${food}.jpg`,
            ...(food === "apple" ? { slot: "snack" } : {}),
            items: [
                { id: `demo-item-${index}`, name: f[locale], grams: Math.round(f.grams * factor), kcalPer100g: f.kcal, proteinPer100g: f.protein, carbsPer100g: f.carbs, fatPer100g: f.fat },
            ],
        };
    });
}
