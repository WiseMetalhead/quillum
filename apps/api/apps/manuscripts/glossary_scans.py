"""Owner-scoped glossary analysis, with a resumable operator backfill."""

import logging

from django.core.cache import cache
from django.db import connection, transaction
from django.db.models import Exists, OuterRef, Q
from django.utils import timezone

from .glossary_matching import find_mentions, text_segments
from .models import (
    Document,
    DocumentGlossaryMention,
    DocumentGlossaryScan,
    GlossaryArticle,
    GlossaryMentionBackfill,
)

logger = logging.getLogger(__name__)
Status = DocumentGlossaryScan.Status
BACKFILL_ID = 1
# Session-level lock. It is released if the worker connection dies.
WORKER_LOCK = 36524917

ELIGIBLE_DOCUMENTS = Q(
    item__isnull=True, manuscript__kind="oneshot",
) | Q(item__isnull=False, item__trashed_at__isnull=True)


def document_inputs(document_id, *, content=False):
    fields = [
        "save_generation", "manuscript__language", "manuscript__series_membership__series_id",
        "manuscript__glossary__id", "manuscript__glossary__spellcheck_revision",
        "manuscript__series_membership__series__glossary__id",
        "manuscript__series_membership__series__glossary__spellcheck_revision",
    ]
    if content:
        fields.append("content")
    document = Document.objects.filter(ELIGIBLE_DOCUMENTS, pk=document_id)
    values = document.values_list(*fields).first()
    if values is None:
        return None
    generation, language, series, book_id, book_revision, shared_id, shared_revision, *text = values
    glossary_id, revision = (shared_id, shared_revision) if series else (book_id, book_revision)
    return (glossary_id, generation, revision, language, *text)


def result_is_current(scan, generation, revision, language):
    return (scan.result_generation, scan.result_revision, scan.result_language) == (
        generation, revision, language,
    )


def request_scan(document, glossary, expected_generation):
    with transaction.atomic():
        locked = Document.objects.select_for_update().only("id").filter(pk=document.pk).first()
        if locked is None:
            return False
        inputs = document_inputs(document.pk)
        if inputs is None or inputs[0] != glossary.pk or inputs[1] != expected_generation:
            return False
        _, generation, revision, language = inputs
        scan, _ = DocumentGlossaryScan.objects.select_for_update().get_or_create(
            document_id=document.pk, glossary=glossary, defaults={"status": Status.QUEUED},
        )
        if scan.requested_at and (
            scan.requested_generation, scan.requested_revision, scan.requested_language,
        ) == (generation, revision, language):
            return True
        if (
            result_is_current(scan, generation, revision, language)
            and not scan.requested_at
            and not scan.mentions.filter(ranges__isnull=True).exists()
        ):
            return True
        scan.status = Status.QUEUED
        scan.requested_at = timezone.now()
        scan.requested_generation = generation
        scan.requested_revision = revision
        scan.requested_language = language
        scan.save(update_fields=[
            "status", "requested_at", "requested_generation", "requested_revision",
            "requested_language",
        ])
        transaction.on_commit(wake_worker)
    return True


def wake_worker():
    from .tasks import process_glossary_scans

    try:
        # Beat also checks durable work; a broker failure cannot lose the request.
        if cache.add("quillum:glossary-scan-dispatch", True, timeout=2):
            process_glossary_scans.delay()
    except Exception:
        logger.warning("Could not dispatch glossary scan worker; waiting for Celery beat")


def _finish_scan(scan, inputs, mentions):
    with transaction.atomic():
        documents = Document.objects.select_for_update().only("id")
        document = documents.filter(pk=scan.document_id).first()
        current = DocumentGlossaryScan.objects.select_for_update().filter(pk=scan.pk).first()
        if document is None or current is None or current.requested_at != scan.requested_at:
            return "skipped"
        refreshed = document_inputs(scan.document_id)
        if refreshed != inputs:
            current.status = Status.STALE
            outcome = "skipped"
        elif mentions is None:
            current.status = Status.FAILED
            outcome = "failed"
        else:
            # Articles can disappear while a scan is computing.
            valid = set(GlossaryArticle.objects.filter(
                glossary_id=scan.glossary_id, pk__in=[item["articleId"] for item in mentions],
            ).order_by("pk").select_for_update().values_list("pk", flat=True))
            current.mentions.all().delete()
            DocumentGlossaryMention.objects.bulk_create(
                DocumentGlossaryMention(
                    scan=current,
                    article_id=item["articleId"],
                    requires_review=item["requiresReview"],
                    count=item["count"],
                    examples=item["examples"],
                    ranges=item["ranges"],
                )
                for item in mentions if item["articleId"] in valid
            )
            current.status = Status.READY
            current.result_generation, current.result_revision, current.result_language = inputs[1:]
            current.finished_at = timezone.now()
            outcome = "processed"
        current.requested_at = None
        current.save(update_fields=[
            "status", "requested_at", "result_generation", "result_revision",
            "result_language", "finished_at",
        ])
    return outcome


def _scan_document(scan, snapshot=None):
    if snapshot is None:
        snapshot = document_inputs(scan.document_id, content=True)
    inputs = snapshot[:4] if snapshot else None
    if not snapshot or snapshot[0] != scan.glossary_id:
        # Scope changes must not publish the old glossary to this document.
        DocumentGlossaryScan.objects.filter(pk=scan.pk, requested_at=scan.requested_at).update(
            status=Status.STALE, requested_at=None,
        )
        return "skipped"
    articles = (
        GlossaryArticle.objects.filter(glossary_id=scan.glossary_id)
        .only("id", "title").prefetch_related("aliases")
    )
    try:
        terms = (
            (article.id, name)
            for article in articles.iterator(chunk_size=200)
            for name in (article.title, *(alias.name for alias in article.aliases.all()))
        )
        mentions = find_mentions(snapshot[4], terms, snapshot[3])
    except Exception as exc:
        # Do not log prose, aliases, or arbitrary exception messages that might contain them.
        logger.error("Glossary scan %s failed (%s)", scan.pk, type(exc).__name__)
        mentions = None
    return _finish_scan(scan, inputs, mentions)


def start_backfill():
    with transaction.atomic():
        last_id = Document.objects.order_by("-pk").values_list("pk", flat=True).first() or 0
        run, created = GlossaryMentionBackfill.objects.select_for_update().get_or_create(
            pk=BACKFILL_ID,
            defaults={"requested_at": timezone.now(), "through_document_id": last_id},
        )
        if not created:
            if not run.finished_at or not run.failed:
                return False
            run.requested_at = timezone.now()
            run.finished_at = None
            run.last_document_id = 0
            run.through_document_id = last_id
            run.processed = run.skipped = run.failed = 0
            run.save()
        transaction.on_commit(wake_worker)
    return True


def backfill_status():
    run = GlossaryMentionBackfill.objects.filter(pk=BACKFILL_ID).first()
    if run is None:
        return None
    return {
        "running": run.finished_at is None,
        "processed": run.processed,
        "skipped": run.skipped,
        "failed": run.failed,
    }


def _next_backfill_document(run):
    articles = GlossaryArticle.objects.filter(
        Q(glossary__series_id=OuterRef("manuscript__series_membership__series_id"))
        | Q(
            glossary__manuscript_id=OuterRef("manuscript_id"),
            glossary__manuscript__series_membership__isnull=True,
        )
    )
    return Document.objects.filter(
        ELIGIBLE_DOCUMENTS,
        pk__gt=run.last_document_id,
        pk__lte=run.through_document_id,
    ).filter(Exists(articles)).order_by("pk").values_list("pk", flat=True).first()


def _backfill_document(document_id):
    snapshot = document_inputs(document_id, content=True)
    if not snapshot or snapshot[0] is None or not any(
        segment.strip() for _, _, segment in text_segments(snapshot[4])
    ):
        return "skipped"
    glossary_id, generation, revision, language, _ = snapshot
    with transaction.atomic():
        if not Document.objects.select_for_update().only("id").filter(pk=document_id).first():
            return "skipped"
        scan, _ = DocumentGlossaryScan.objects.select_for_update().get_or_create(
            document_id=document_id, glossary_id=glossary_id, defaults={"status": Status.RUNNING},
        )
        if scan.requested_at or result_is_current(scan, generation, revision, language):
            return "skipped"
        scan.status = Status.RUNNING
        scan.save(update_fields=["status"])
    return _scan_document(scan, snapshot)


def _process_next():
    scan = DocumentGlossaryScan.objects.filter(
        requested_at__isnull=False,
    ).order_by("requested_at", "pk").first()
    if scan is not None:
        changed = DocumentGlossaryScan.objects.filter(
            pk=scan.pk, requested_at=scan.requested_at,
        ).update(status=Status.RUNNING)
        if changed:
            _scan_document(scan)
        return True
    run = GlossaryMentionBackfill.objects.filter(pk=BACKFILL_ID, finished_at__isnull=True).first()
    if run is None:
        return False
    document_id = _next_backfill_document(run)
    if document_id is None:
        run.finished_at = timezone.now()
        run.save(update_fields=["finished_at"])
        return False
    outcome = _backfill_document(document_id)
    run.last_document_id = document_id
    setattr(run, outcome, getattr(run, outcome) + 1)
    run.save(update_fields=["last_document_id", outcome])
    return True


def process_next():
    with connection.cursor() as cursor:
        cursor.execute("SELECT pg_try_advisory_lock(%s)", [WORKER_LOCK])
        acquired = cursor.fetchone()[0]
    if not acquired:
        return False
    try:
        return _process_next()
    finally:
        with connection.cursor() as cursor:
            cursor.execute("SELECT pg_advisory_unlock(%s)", [WORKER_LOCK])
