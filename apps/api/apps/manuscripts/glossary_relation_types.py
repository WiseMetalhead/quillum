# The labels are predicates from the perspective of the source article.
# Frontend labels use the same stable keys in the interface catalogs.
# The inverse, when present, is an unambiguous default for the shared relation.
SYSTEM_RELATION_TYPES = {
    # key: (group, inverse, English, Russian, Belarusian)
    "parent_of": ("family", "child_of", "Parent of", "Родитель для", "Бацька або маці для"),
    "child_of": ("family", "parent_of", "Child of", "Ребёнок у", "Дзіця ў"),
    "spouse_of": ("family", "spouse_of", "Spouse of", "В браке с", "У шлюбе з"),
    "sibling_of": (
        "family", "sibling_of", "Sibling of", "Брат или сестра для", "Брат або сястра для",
    ),
    "friend": ("personal", "", "Considers a friend", "Считает другом", "Лічыць сябрам"),
    "enemy": ("personal", "", "Considers an enemy", "Считает врагом", "Лічыць ворагам"),
    "rival": ("personal", "", "Considers a rival", "Считает соперником", "Лічыць супернікам"),
    "mentor_of": ("personal", "student_of", "Mentor to", "Наставник для", "Настаўнік для"),
    "student_of": ("personal", "mentor_of", "Student of", "Ученик у", "Вучань у"),
    "member_of": ("organization", "", "Member of", "Состоит в", "Уваходзіць у"),
    "leads": ("organization", "", "Leads", "Руководит", "Кіруе"),
    "founded": ("organization", "", "Founded", "Основал", "Заснаваў"),
    "home": ("place", "", "Calls home", "Считает родным домом", "Лічыць родным домам"),
    "located_in": ("place", "contains", "Located in", "Находится в", "Знаходзіцца ў"),
    "contains": ("place", "located_in", "Contains", "Включает", "Уключае"),
    "borders": ("place", "borders", "Borders", "Граничит с", "Мяжуе з"),
    "allied_with": ("politics", "allied_with", "Allied with", "В союзе с", "У саюзе з"),
    "opposes": ("politics", "", "Opposes", "Противостоит", "Супрацьстаіць"),
    "vassal_of": ("politics", "", "Vassal of", "Вассал у", "Васал у"),
    "owns": ("ownership", "belongs_to", "Owns", "Владеет", "Валодае"),
    "belongs_to": ("ownership", "owns", "Belongs to", "Принадлежит", "Належыць"),
    "created": ("ownership", "", "Created", "Создал", "Стварыў"),
    "species": ("biology", "", "Belongs to species", "Принадлежит к виду", "Належыць да віду"),
    "ancestor_species": ("biology", "", "Ancestor of species", "Предок вида", "Продак віду"),
    "related_to": ("general", "", "Related to", "Связан с", "Звязаны з"),
    "depends_on": ("general", "", "Depends on", "Зависит от", "Залежыць ад"),
    "influences": ("general", "", "Influences", "Влияет на", "Уплывае на"),
}


def system_relation_label(key, language):
    index = {"ru": 3, "be": 4}.get(language, 2)
    return SYSTEM_RELATION_TYPES[key][index]


# None allows any category in that position, including a custom category.
_CHARACTERS = {"characters"}
_ENTITIES = {"characters", "organizations"}
_FACTIONS = {"organizations", "places"}
_LIFE = {"characters", "races", "flora", "fauna"}
_SPECIES = {"races", "flora", "fauna"}
_OWNABLE = {"items", "places"}
_CATEGORY_PAIRS = {
    "family": (_CHARACTERS, _CHARACTERS),
    "personal": (_CHARACTERS, _CHARACTERS),
    "organization": (_ENTITIES, {"organizations"}),
    "politics": (_FACTIONS, _FACTIONS),
    "home": (_LIFE, {"places"}),
    "located_in": (None, {"places"}),
    "contains": ({"places"}, None),
    "borders": ({"places"}, {"places"}),
    "owns": (_ENTITIES, _OWNABLE),
    "belongs_to": (_OWNABLE, _ENTITIES),
    "created": (_ENTITIES, {"items"}),
    "species": (_LIFE, _SPECIES),
    "ancestor_species": (_SPECIES, _SPECIES),
    "general": (None, None),
}
# These types may describe a shared symmetric link, but can also be one-sided.
_OPTIONAL_SYMMETRIC = {"friend", "enemy", "rival", "opposes", "related_to"}


def system_relation_allowed(key, source_category, target_category):
    group = SYSTEM_RELATION_TYPES[key][0]
    sources, targets = _CATEGORY_PAIRS[key if key in _CATEGORY_PAIRS else group]
    return (sources is None or source_category in sources) and (
        targets is None or target_category in targets
    )


def system_relation_catalog(source_category, target_category):
    items = []
    for key, (group, default_inverse, *_labels) in SYSTEM_RELATION_TYPES.items():
        if not system_relation_allowed(key, source_category, target_category):
            continue
        inverse = default_inverse or (key if key in _OPTIONAL_SYMMETRIC else "")
        if inverse and not system_relation_allowed(inverse, target_category, source_category):
            inverse = ""
        items.append({
            "key": key,
            "group": group,
            "inverse": inverse or None,
            "autoReverse": bool(inverse and default_inverse),
        })
    return items
