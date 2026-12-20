export const locales = ["en", "pl"] as const;
export type Locale = (typeof locales)[number];
export const defaultLocale: Locale = "en";
export const LOCALE_COOKIE = "lang";

export const isLocale = (value: string): value is Locale =>
  (locales as readonly string[]).includes(value);

/** Each language's own name, shown in the switcher. */
export const localeNames: Record<Locale, string> = { en: "English", pl: "Polski" };

const en = {
  meta: {
    description:
      "Photograph a meal, check the estimate, and log it against your daily calorie goal.",
    scanTitle: "Scan a meal",
  },
  skip: "Skip to content",
  today: {
    heading: "Today",
    budget: "Calorie budget",
    left: "kcal left today",
    over: "kcal over your goal",
    progressLabel: "Calories eaten against daily goal",
    progressText: (eaten: string, goal: string) => `${eaten} of ${goal} kcal eaten`,
    eaten: (n: string) => `${n} eaten`,
    goal: (n: string) => `Goal ${n}`,
    protein: "Protein",
    carbs: "Carbs",
    fat: "Fat",
    meals: "Meals",
    removed: "Meal removed.",
    undo: "Undo",
    emptyTitle: "Nothing logged yet today",
    emptyBody:
      "Photograph your plate before you eat. You check the portions, then it counts toward today.",
    removeMeal: (time: string, names: string) => `Remove meal logged at ${time}: ${names}`,
    goalHeading: "Daily goal",
    goalLabel: "Calories per day",
    save: "Save",
    goalSaved: "Goal saved.",
    goalError: (min: string, max: string) => `Enter a whole number between ${min} and ${max}.`,
    scan: "Scan a meal",
    loading: "Loading today’s log",
    language: "Language",
  },
  scan: {
    back: "Today",
    titleCapture: "Scan a meal",
    titleAnalysing: "Estimating…",
    titleFailed: "Couldn’t estimate",
    titleReview: "Check the estimate",
    hint: "Shoot from above with the whole plate in frame. Something of known size next to it, like a fork, helps with portions.",
    photoError: "That photo couldn’t be opened. Try a JPEG or PNG, or take a new one.",
    take: "Take a photo",
    library: "Choose from library",
    manual: "Log without a photo",
    analysing: "Looking for foods and portion sizes",
    analysingHint: "Usually a few seconds, sometimes up to a minute.",
    cancel: "Cancel",
    failedOnline: "The estimate didn’t come back. Your photo is still here.",
    failedOffline: "You’re offline. Your photo is still here.",
    failedLimit: "Claude’s usage limit is reached for now. Try again later, or enter the foods yourself.",
    failedSignIn: "Your Claude session has ended. Sign in again, then try again.",
    failedPhoto: "Claude couldn’t read this photo. Try a different one, or enter the foods yourself.",
    retry: "Try again",
    enterMyself: "Enter foods myself",
    introManual: "Add what you ate. Weights are for the food as served.",
    introEstimate:
      "Portions are the least reliable part. Adjust anything that looks off before you log it.",
    photoAlt: "The meal photo you took",
    retake: "Retake photo",
    stubTitle: "Sample data, not your photo",
    stubBody:
      "Food recognition isn’t available here, so these items are a fixed example. Edit them to match your plate.",
    count: (n: number) => (n === 0 ? "No foods yet" : n === 1 ? "1 food" : `${n} foods`),
    emptyManual: "Add the first one below.",
    emptyEstimate: "Nothing was recognised in this photo. Add foods below or retake it.",
    announceRemoved: (name: string) => `${name} removed.`,
    announceAdded: (name: string, kcal: number) => `${name} added, ${kcal} kcal.`,
    saveError:
      "Couldn’t save: this browser’s storage is full or blocked. Free up space or leave private browsing, then try again.",
    macros: (p: number, c: number, f: number) => `P ${p} g · C ${c} g · F ${f} g`,
    log: "Log meal",
    foodName: "Food name",
    unsure: "Not sure about this one",
    remove: (name: string) => `Remove ${name}`,
    portion: (name: string) => `Portion of ${name}`,
    less: (name: string) => `10 grams less ${name}`,
    more: (name: string) => `10 grams more ${name}`,
    grams: (name: string) => `Grams of ${name}`,
    addFood: "Add a food",
    name: "Name",
    weight: "Weight (g)",
    kcalPer100: "kcal per 100 g",
    add: "Add",
    errName: "Enter a name, for example “Greek yoghurt”.",
    errGrams: (min: string, max: string) => `Enter a weight from ${min} to ${max} g.`,
    errKcal: "Enter calories per 100 g, from 0 to 900. It’s on the nutrition label.",
  },
};

export type Dictionary = typeof en;

const pl: Dictionary = {
  meta: {
    description:
      "Zrób zdjęcie posiłku, sprawdź szacunek i zapisz go w dziennym bilansie kalorii.",
    scanTitle: "Zeskanuj posiłek",
  },
  skip: "Przejdź do treści",
  today: {
    heading: "Dziś",
    budget: "Bilans kalorii",
    left: "kcal zostało na dziś",
    over: "kcal ponad cel",
    progressLabel: "Zjedzone kalorie względem dziennego celu",
    progressText: (eaten, goal) => `Zjedzono ${eaten} z ${goal} kcal`,
    eaten: (n) => `Zjedzono ${n}`,
    goal: (n) => `Cel ${n}`,
    protein: "Białko",
    carbs: "Węglowodany",
    fat: "Tłuszcz",
    meals: "Posiłki",
    removed: "Posiłek usunięty.",
    undo: "Cofnij",
    emptyTitle: "Dziś nie ma jeszcze posiłków",
    emptyBody:
      "Zrób zdjęcie talerza przed jedzeniem. Sprawdzasz porcje, a potem posiłek liczy się do dzisiejszego bilansu.",
    removeMeal: (time, names) => `Usuń posiłek z ${time}: ${names}`,
    goalHeading: "Dzienny cel",
    goalLabel: "Kalorie na dzień",
    save: "Zapisz",
    goalSaved: "Cel zapisany.",
    goalError: (min, max) => `Wpisz liczbę całkowitą od ${min} do ${max}.`,
    scan: "Zeskanuj posiłek",
    loading: "Wczytywanie dzisiejszego dziennika",
    language: "Język",
  },
  scan: {
    back: "Dziś",
    titleCapture: "Zeskanuj posiłek",
    titleAnalysing: "Szacowanie…",
    titleFailed: "Nie udało się oszacować",
    titleReview: "Sprawdź szacunek",
    hint: "Zrób zdjęcie z góry, tak aby cały talerz był w kadrze. Przedmiot o znanym rozmiarze obok, na przykład widelec, pomaga ocenić porcje.",
    photoError:
      "Nie udało się otworzyć tego zdjęcia. Wybierz plik JPEG lub PNG albo zrób nowe zdjęcie.",
    take: "Zrób zdjęcie",
    library: "Wybierz z galerii",
    manual: "Dodaj bez zdjęcia",
    analysing: "Szukam produktów i wielkości porcji",
    analysingHint: "Zwykle trwa to kilka sekund, czasem do minuty.",
    cancel: "Anuluj",
    failedOnline: "Szacunek nie dotarł. Twoje zdjęcie nadal tu jest.",
    failedOffline: "Jesteś offline. Twoje zdjęcie nadal tu jest.",
    failedLimit: "Limit użycia Claude jest na razie wyczerpany. Spróbuj ponownie później albo wpisz produkty ręcznie.",
    failedSignIn: "Sesja Claude wygasła. Zaloguj się ponownie i spróbuj jeszcze raz.",
    failedPhoto: "Claude nie mógł odczytać tego zdjęcia. Wybierz inne albo wpisz produkty ręcznie.",
    retry: "Spróbuj ponownie",
    enterMyself: "Wpisz produkty ręcznie",
    introManual: "Dodaj to, co jesz. Waga dotyczy produktu w takiej postaci, w jakiej jest na talerzu.",
    introEstimate:
      "Porcje to najmniej pewna część. Popraw wszystko, co się nie zgadza, zanim zapiszesz posiłek.",
    photoAlt: "Zrobione zdjęcie posiłku",
    retake: "Zrób zdjęcie ponownie",
    stubTitle: "Dane przykładowe, nie z Twojego zdjęcia",
    stubBody:
      "Rozpoznawanie jedzenia nie jest tutaj dostępne, więc te pozycje to stały przykład. Popraw je tak, aby pasowały do Twojego talerza.",
    count: (n) => {
      if (n === 0) return "Brak produktów";
      const form = new Intl.PluralRules("pl").select(n);
      return `${n} ${form === "one" ? "produkt" : form === "few" ? "produkty" : "produktów"}`;
    },
    emptyManual: "Dodaj pierwszy poniżej.",
    emptyEstimate:
      "Na tym zdjęciu nic nie rozpoznano. Dodaj produkty poniżej albo zrób zdjęcie ponownie.",
    announceRemoved: (name) => `Usunięto: ${name}.`,
    announceAdded: (name, kcal) => `Dodano: ${name}, ${kcal} kcal.`,
    saveError:
      "Nie udało się zapisać. Pamięć tej przeglądarki jest pełna albo zablokowana. Zwolnij miejsce lub wyjdź z trybu prywatnego i spróbuj ponownie.",
    macros: (p, c, f) => `B ${p} g · W ${c} g · T ${f} g`,
    log: "Zapisz posiłek",
    foodName: "Nazwa produktu",
    unsure: "Niepewna pozycja",
    remove: (name) => `Usuń: ${name}`,
    portion: (name) => `Porcja: ${name}`,
    less: (name) => `10 gramów mniej: ${name}`,
    more: (name) => `10 gramów więcej: ${name}`,
    grams: (name) => `Gramy: ${name}`,
    addFood: "Dodaj produkt",
    name: "Nazwa",
    weight: "Waga (g)",
    kcalPer100: "kcal na 100 g",
    add: "Dodaj",
    errName: "Wpisz nazwę, na przykład „Jogurt grecki”.",
    errGrams: (min, max) => `Wpisz wagę od ${min} do ${max} g.`,
    errKcal: "Wpisz kalorie na 100 g, od 0 do 900. Znajdziesz je na etykiecie.",
  },
};

export const dictionaries: Record<Locale, Dictionary> = { en, pl };
