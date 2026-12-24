from django.http import JsonResponse
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_http_methods

from .glossary import _document_for_context, _read_json, _uuid, resolve_glossary
from .glossary_scans import request_scan, result_is_current
from .models import (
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
    except ValueError as exc:
        return JsonResponse({"error": str(exc)}, status=400)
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
