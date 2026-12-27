from django.http import JsonResponse
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_http_methods

from .glossary import _document_for_context, _read_json, _uuid, resolve_glossary
from .glossary_matching import MAX_HIGHLIGHT_RANGES, manual_mention_ranges, merge_mention_ranges
from .glossary_scans import (
    MATCHER_VERSION,
    document_inputs,
    find_glossary_mentions,
    request_scan,
    result_is_current,
)
from .models import (
    DocumentGlossaryAssociation,
    DocumentGlossaryDismissal,
    DocumentGlossaryScan,
    GlossaryArticle,
)


def scan_payload(document, glossary):
    scan = DocumentGlossaryScan.objects.filter(document=document, glossary=glossary).first()
    dismissals = list(
        DocumentGlossaryDismissal.objects.filter(document=document, article__glossary=glossary)
        .values_list("article_id", "article__public_id")
    )
    hidden = {article_id for article_id, _ in dismissals}
    matches = []
    if scan is not None:
        mentions = (
            scan.mentions.filter(article__glossary=glossary)
            .exclude(article_id__in=hidden).order_by("requires_review", "-count", "article_id")
            .values_list("article__public_id", "count", "requires_review", "examples")
        )
        matches = [
            {
                "articleId": str(article_id),
                "count": count,
                "requiresReview": requires_review,
                "examples": examples,
            }
            for article_id, count, requires_review, examples in mentions
        ]
    return {
        "status": scan.status if scan else "idle",
        "stale": bool(scan and scan.finished_at and not result_is_current(
            scan, document.save_generation, glossary.spellcheck_revision,
            document.manuscript.language,
        )),
        "finishedAt": scan.finished_at if scan else None,
        "matches": matches,
        "hiddenArticleIds": [str(public_id) for _, public_id in dismissals],
    }


def _highlight_ranges(ranges, count):
    if len(ranges) != count:
        return JsonResponse({"error": "glossary_highlight_too_many"}, status=422)
    return JsonResponse({"ranges": ranges})


def _linked_highlight_payload(document, glossary, article_id, generation):
    snapshot = document_inputs(document.pk, content=True)
    changed = {"error": "glossary_highlight_document_changed"}
    if not snapshot or snapshot[:2] != (glossary.pk, generation):
        return JsonResponse(changed, status=409)
    association = DocumentGlossaryAssociation.objects.filter(
        document=document, article__glossary=glossary, article__public_id=article_id,
    )
    link = association.values_list("pk", "article_id", "mention_id").first()
    if link is None:
        return JsonResponse({"error": "glossary_highlight_not_linked"}, status=404)
    link_id, linked_article_id, mention_id = link
    mentions = find_glossary_mentions(
        snapshot[4], glossary.pk, snapshot[3], only_article_id=linked_article_id,
    )
    if document_inputs(document.pk) != snapshot[:4]:
        return JsonResponse(changed, status=409)
    if not association.filter(pk=link_id).exists():
        return JsonResponse({"error": "glossary_highlight_not_linked"}, status=404)
    automatic = mentions[0]["ranges"] if mentions else []
    if mentions and len(automatic) != mentions[0]["count"]:
        return _highlight_ranges(automatic, mentions[0]["count"])
    if mention_id is None:
        return JsonResponse({"ranges": automatic})
    manual = manual_mention_ranges(snapshot[4], str(mention_id))
    ranges = merge_mention_ranges((*automatic, *manual))
    if len(ranges) > MAX_HIGHLIGHT_RANGES:
        return JsonResponse({"error": "glossary_highlight_too_many"}, status=422)
    return JsonResponse({"ranges": ranges})


def highlight_payload(document, glossary, params):
    try:
        article_id = _uuid(params.get("articleId"), "glossary_article_id_invalid")
    except ValueError:
        return JsonResponse({"error": "glossary_article_id_invalid"}, status=400)
    try:
        generation = int(params.get("expectedGeneration", ""))
    except ValueError:
        return JsonResponse({"error": "glossary_scan_generation_required"}, status=400)
    if params.get("source") == "linked":
        return _linked_highlight_payload(document, glossary, article_id, generation)
    inputs = document_inputs(document.pk)
    if not inputs or inputs[0] != glossary.pk or inputs[1] != generation:
        return JsonResponse({"error": "glossary_highlight_refresh_required"}, status=409)
    scan = DocumentGlossaryScan.objects.filter(document=document, glossary=glossary).first()
    if scan is None or not result_is_current(scan, *inputs[1:]):
        return JsonResponse({"error": "glossary_highlight_refresh_required"}, status=409)
    hidden = DocumentGlossaryDismissal.objects.filter(document=document).values_list(
        "article_id", flat=True,
    )
    mention = (
        scan.mentions.filter(
            article__glossary=glossary, article__public_id=article_id,
            scan__result_generation=generation, scan__result_revision=inputs[2],
            scan__result_language=inputs[3], scan__result_matcher_version=MATCHER_VERSION,
        ).exclude(article_id__in=hidden)
        .values_list("ranges", "count").first()
    )
    if mention is None:
        return JsonResponse({"error": "glossary_highlight_not_found"}, status=404)
    ranges, count = mention
    if ranges is None:
        return JsonResponse({"error": "glossary_highlight_refresh_required"}, status=409)
    return _highlight_ranges(ranges, count)


@never_cache
@require_http_methods(["GET", "POST", "PATCH"])
def glossary_document_scan(request, manuscript_id):
    if not request.user.is_authenticated:
        return JsonResponse({"error": "authentication_required"}, status=401)
    _, glossary = resolve_glossary(manuscript_id, request.user, create=False)
    if glossary is None:
        return JsonResponse({"error": "manuscript_not_found"}, status=404)
    payload = request.GET if request.method == "GET" else _read_json(request)
    if payload is None:
        return JsonResponse({"error": "invalid_json"}, status=400)
    document = _document_for_context(glossary, manuscript_id, payload.get("documentItemId"))
    if document is None:
        return JsonResponse({"error": "glossary_document_not_found"}, status=404)
    if request.method == "GET":
        if "articleId" in payload:
            return highlight_payload(document, glossary, payload)
        return JsonResponse(scan_payload(document, glossary))
    if request.method == "POST":
        generation = payload.get("expectedGeneration")
        if type(generation) is not int or generation < 0:
            return JsonResponse({"error": "glossary_scan_generation_required"}, status=400)
        if not request_scan(document, glossary, generation):
            return JsonResponse({"error": "glossary_scan_document_changed"}, status=409)
        return JsonResponse(scan_payload(document, glossary), status=202)
    try:
        article_id = _uuid(payload.get("articleId"), "glossary_article_id_invalid")
    except ValueError:
        return JsonResponse({"error": "glossary_article_id_invalid"}, status=400)
    article = GlossaryArticle.objects.filter(glossary=glossary, public_id=article_id).first()
    if article is None:
        return JsonResponse({"error": "glossary_article_not_found"}, status=404)
    hidden = payload.get("hidden")
    if type(hidden) is not bool:
        return JsonResponse({"error": "glossary_scan_hidden_required"}, status=400)
    if hidden:
        DocumentGlossaryDismissal.objects.get_or_create(document=document, article=article)
    else:
        DocumentGlossaryDismissal.objects.filter(document=document, article=article).delete()
    return JsonResponse(scan_payload(document, glossary))
