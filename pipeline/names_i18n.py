"""Hand translations of the hand-picked OWID and FAOSTAT names and units: (name, unit) per language.
World Bank names come from the World Bank itself; UN SDG names stay in English (no official translation)."""

NAMES = {
    "faostat:coffee-supply": {
        "ar": ("إمدادات القهوة للفرد", "كغ للفرد سنويًا"),
        "fr": ("Disponibilité de café par personne", "kg par personne et par an"),
        "es": ("Suministro de café por persona", "kg por persona al año"),
    },
    "owid:children-aged-5-17-engaged-in-labor": {
        "ar": ("نسبة الأطفال العاملين", "%"),
        "fr": ("Part des enfants qui travaillent", "%"),
        "es": ("Porcentaje de niños que trabajan", "%"),
    },
    "owid:cocoa-bean-production": {
        "ar": ("إنتاج حبوب الكاكاو", "طن"),
        "fr": ("Production de fèves de cacao", "tonnes"),
        "es": ("Producción de granos de cacao", "toneladas"),
    },
    "owid:coffee-bean-production": {
        "ar": ("إنتاج حبوب البن الخضراء", "طن"),
        "fr": ("Production de café vert", "tonnes"),
        "es": ("Producción de café verde", "toneladas"),
    },
    "owid:death-rate-from-suicides-gho": {
        "ar": ("معدل الانتحار", "وفيات لكل 100,000 نسمة"),
        "fr": ("Taux de suicide", "décès pour 100 000 personnes"),
        "es": ("Tasa de suicidio", "muertes por cada 100.000 personas"),
    },
    "owid:death-rate-road-traffic-injuries": {
        "ar": ("معدل الوفيات الناجمة عن حوادث الطرق", "لكل 100,000 نسمة"),
        "fr": ("Taux de mortalité dû aux accidents de la route", "pour 100 000 habitants"),
        "es": ("Tasa de mortalidad por accidentes de tráfico", "por cada 100.000 habitantes"),
    },
    "owid:deaths-in-armed-conflicts-by-country": {
        "ar": ("الوفيات في النزاعات المسلحة حسب مكان وقوعها", "وفيات"),
        "fr": ("Décès dans les conflits armés, selon le lieu", "décès"),
        "es": ("Muertes en conflictos armados, según el lugar", "muertes"),
    },
    "owid:earthquake-deaths": {
        "ar": ("الوفيات الناجمة عن الزلازل", "وفيات"),
        "fr": ("Décès dus aux séismes", "décès"),
        "es": ("Muertes por terremotos", "muertes"),
    },
    "owid:electoral-democracy-index": {
        "ar": ("مؤشر الديمقراطية الانتخابية", ""),
        "fr": ("Indice de démocratie électorale", ""),
        "es": ("Índice de democracia electoral", ""),
    },
    "owid:happiness-cantril-ladder": {
        "ar": ("الرضا عن الحياة (تقييم ذاتي)", ""),
        "fr": ("Satisfaction de vie déclarée", ""),
        "es": ("Satisfacción con la vida declarada", ""),
    },
    "owid:homicide-rate-unodc": {
        "ar": ("معدل جرائم القتل", "جرائم قتل لكل 100,000 نسمة"),
        "fr": ("Taux d'homicides", "homicides pour 100 000 habitants"),
        "es": ("Tasa de homicidios", "homicidios por cada 100.000 habitantes"),
    },
    "owid:international-tourist-trips": {
        "ar": ("وصول السياح من الخارج", "حالات وصول"),
        "fr": ("Arrivées de touristes internationaux", "arrivées"),
        "es": ("Llegadas de turistas internacionales", "llegadas"),
    },
    "owid:labor-productivity-per-hour-pennworldtable": {
        "ar": ("الإنتاجية: الناتج لكل ساعة عمل", "دولار دولي بأسعار 2021 لكل ساعة"),
        "fr": ("Productivité : production par heure travaillée", "dollars internationaux de 2021 par heure"),
        "es": ("Productividad: producción por hora trabajada", "dólares internacionales de 2021 por hora"),
    },
    "owid:meat-supply-per-person": {
        "ar": ("إمدادات اللحوم للفرد", "كغ للفرد سنويًا"),
        "fr": ("Disponibilité de viande par personne", "kg par personne et par an"),
        "es": ("Suministro de carne por persona", "kg por persona al año"),
    },
    "owid:mismanaged-plastic-waste-per-capita": {
        "ar": ("نفايات البلاستيك سيئة الإدارة للفرد", "كغ للفرد"),
        "fr": ("Déchets plastiques mal gérés par habitant", "kg par personne"),
        "es": ("Residuos plásticos mal gestionados por persona", "kg por persona"),
    },
    "owid:nuclear-warhead-stockpiles-lines": {
        "ar": ("المخزونات المقدرة من الرؤوس النووية", "رؤوس حربية"),
        "fr": ("Stocks estimés d'ogives nucléaires", "ogives"),
        "es": ("Arsenales estimados de ojivas nucleares", "ojivas"),
    },
    "owid:share-of-adults-who-are-overweight": {
        "ar": ("نسبة البالغين المصابين بزيادة الوزن أو السمنة", "%"),
        "fr": ("Part des adultes en surpoids ou obèses", "%"),
        "es": ("Porcentaje de adultos con sobrepeso u obesidad", "%"),
    },
    "owid:share-of-adults-who-smoke": {
        "ar": ("نسبة البالغين الذين يدخنون أو يتعاطون التبغ", "% من البالغين"),
        "fr": ("Part des adultes qui fument ou consomment du tabac", "% des adultes"),
        "es": ("Porcentaje de adultos que fuman o consumen tabaco", "% de los adultos"),
    },
    "owid:share-of-final-energy-consumption-from-renewable-sources": {
        "ar": ("حصة الطاقة المتجددة من الاستهلاك النهائي للطاقة", "%"),
        "fr": ("Part des énergies renouvelables dans la consommation finale", "%"),
        "es": ("Proporción de energías renovables en el consumo final", "%"),
    },
    "owid:ti-corruption-perception-index": {
        "ar": ("مؤشر مدركات الفساد", ""),
        "fr": ("Indice de perception de la corruption", ""),
        "es": ("Índice de percepción de la corrupción", ""),
    },
    "owid:total-alcohol-consumption-per-capita-litres-of-pure-alcohol": {
        "ar": ("استهلاك الكحول للفرد", "لترات من الكحول الصافي، سن 15 فأكثر"),
        "fr": ("Consommation d'alcool par personne", "litres d'alcool pur, 15 ans et plus"),
        "es": ("Consumo de alcohol por persona", "litros de alcohol puro, 15 años o más"),
    },
    "owid:wine-production": {
        "ar": ("إنتاج النبيذ", "طن"),
        "fr": ("Production de vin", "tonnes"),
        "es": ("Producción de vino", "toneladas"),
    },
}
