from typing import Literal

from django.urls import path

from .glossary import (
    GlossaryLocation,
    glossary_article_alias_detail,
    glossary_article_aliases,
    glossary_article_assets,
    glossary_article_content,
    glossary_article_cover,
    glossary_article_detail,
    glossary_article_export,
    glossary_article_media_attachment,
    glossary_article_thumbnail,
    glossary_articles,
    glossary_asset_content,
    glossary_asset_detail,
    glossary_categories,
    glossary_category_detail,
    glossary_context,
)
from .glossary_attribute_views import (
    glossary_article_attributes,
    glossary_attribute_option,
    glossary_attribute_options,
    glossary_category_attribute,
    glossary_category_attributes,
)
from .glossary_relation_views import (
    glossary_article_relation,
    glossary_article_relations,
    glossary_relation_targets,
    glossary_relation_types,
)

GLOSSARY_ROUTES = (
    ("", glossary_context, "glossary-context"),
    ("categories/", glossary_categories, "glossary-categories"),
    ("categories/<uuid:category_id>/", glossary_category_detail, "glossary-category-detail"),
    (
        "categories/<uuid:category_id>/attributes/",
        glossary_category_attributes,
        "glossary-category-attributes",
    ),
    (
        "categories/<uuid:category_id>/attributes/<uuid:field_id>/",
        glossary_category_attribute,
        "glossary-category-attribute",
    ),
    (
        "categories/<uuid:category_id>/attributes/<uuid:field_id>/options/",
        glossary_attribute_options,
        "glossary-attribute-options",
    ),
    (
        "categories/<uuid:category_id>/attributes/<uuid:field_id>/options/<uuid:option_id>/",
        glossary_attribute_option,
        "glossary-attribute-option",
    ),
    (
        "articles/<uuid:article_id>/attributes/",
        glossary_article_attributes,
        "glossary-article-attributes",
    ),
    ("articles/", glossary_articles, "glossary-articles"),
    ("articles/<uuid:article_id>/", glossary_article_detail, "glossary-article-detail"),
    (
        "articles/<uuid:article_id>/relations/",
        glossary_article_relations,
        "glossary-article-relations",
    ),
    (
        "articles/<uuid:article_id>/relations/<uuid:relation_id>/",
        glossary_article_relation,
        "glossary-article-relation",
    ),
    (
        "articles/<uuid:article_id>/relation-targets/",
        glossary_relation_targets,
        "glossary-relation-targets",
    ),
    (
        "articles/<uuid:article_id>/relation-types/",
        glossary_relation_types,
        "glossary-relation-types",
    ),
    ("articles/<uuid:article_id>/content/", glossary_article_content, "glossary-article-content"),
    (
        "articles/<uuid:article_id>/thumbnail/",
        glossary_article_thumbnail,
        "glossary-article-thumbnail",
    ),
    ("articles/<uuid:article_id>/cover/", glossary_article_cover, "glossary-article-cover"),
    ("articles/<uuid:article_id>/assets/", glossary_article_assets, "glossary-article-assets"),
    (
        "articles/<uuid:article_id>/attachments/",
        glossary_article_media_attachment,
        "glossary-article-media-attachment",
    ),
    ("articles/<uuid:article_id>/aliases/", glossary_article_aliases, "glossary-article-aliases"),
    (
        "articles/<uuid:article_id>/aliases/<uuid:alias_id>/",
        glossary_article_alias_detail,
        "glossary-article-alias-detail",
    ),
    ("articles/<uuid:article_id>/export/", glossary_article_export, "glossary-article-export"),
    ("assets/<uuid:asset_id>/", glossary_asset_detail, "glossary-asset-detail"),
    ("assets/<uuid:asset_id>/<str:variant>/", glossary_asset_content, "glossary-asset-content"),
)


def _for_location(view, kind, id_parameter):
    def dispatch(request, **kwargs):
        location = GlossaryLocation(kwargs.pop(id_parameter), kind)
        return view(request, location, **kwargs)

    return dispatch


def glossary_urlpatterns(kind: Literal["manuscript", "series"]):
    id_parameter = f"{kind}_id"
    name_prefix = "series-" if kind == "series" else ""
    return [
        path(route, _for_location(view, kind, id_parameter), name=f"{name_prefix}{name}")
        for route, view, name in GLOSSARY_ROUTES
    ]
