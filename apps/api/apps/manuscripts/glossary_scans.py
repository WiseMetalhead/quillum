"""Owner-scoped glossary analysis, with a resumable operator backfill."""

import logging
from datetime import timedelta

from django.core.cache import cache
from django.db import connection, transaction
from django.db.models import Case, Exists, F, OuterRef, Q, When
from django.utils import timezone

from apps.adminpanel.runtime_settings import (
    GLOSSARY_AUTO_SCAN_ENABLED,
    GLOSSARY_AUTO_SCAN_INTERVAL,
    runtime_setting,
)

from .glossary_matching import ArticleNames, find_mentions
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
MATCHER_VERSION = 1
# Session-level lock. It is released if the worker connection dies.
WORKER_LOCK = 36524917

ELIGIBLE_DOCUMENTS = Q(
    item__isnull=True, manuscript__kind="oneshot",
) | Q(item__isnull=False, item__trashed_at__isnull=True)


def _with_active_glossary(documents):
    in_series = Q(manuscript__series_membership__isnull=False)
    return documents.annotate(
        active_glossary_id=Case(
            When(in_series, then=F("manuscript__series_membership__series__glossary__id")),
            default=F("manuscript__glossary__id"),
        ),
        active_glossary_revision=Case(
            When(
                in_series,
                then=F("manuscript__series_membership__series__glossary__spellcheck_revision"),
            ),
            default=F("manuscript__glossary__spellcheck_revision"),
        ),
    )


def document_inputs(document_id, *, content=False):
    fields = [
        "active_glossary_id", "save_generation", "active_glossary_revision", "manuscript__language",
    ]
    if content:
        fields.append("content")
    document = Document.objects.filter(ELIGIBLE_DOCUMENTS, pk=document_id)
    return _with_active_glossary(document).values_list(*fields).first()


def result_is_current(scan, generation, revision, language):
    return scan.result_matcher_version == MATCHER_VERSION and (
        scan.result_generation, scan.result_revision, scan.result_language,
    ) == (
        generation, revision, language,
    )


def find_glossary_mentions(content, glossary_id, language, *, only_article_id=None):
    articles = (
        GlossaryArticle.objects.filter(glossary_id=glossary_id).select_related("category")
        .only("id", "title", "category__system_key").prefetch_related("aliases")
    )
    names = (
        ArticleNames(
            article.id, article.title, tuple(alias.name for alias in article.aliases.all()),
            is_character=article.category.system_key == "characters",
        )
        for article in articles.iterator(chunk_size=200)
    )
    return find_mentions(content, names, language, only_article_id=only_article_id)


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
            current.result_matcher_version = MATCHER_VERSION
            current.finished_at = timezone.now()
            outcome = "processed"
        current.requested_at = None
        current.save(update_fields=[
            "status", "requested_at", "result_generation", "result_revision",
            "result_language", "result_matcher_version", "finished_at",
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
    try:
        mentions = find_glossary_mentions(snapshot[4], scan.glossary_id, snapshot[3])
    except Exception as exc:
        # Do not log prose, aliases, or arbitrary exception messages that might contain them.
        logger.error("Glossary scan %s failed (%s)", scan.pk, type(exc).__name__)
        mentions = None
    return _finish_scan(scan, inputs, mentions)


def _launch_backfill(run, now, source, target_user_id=None):
    run.requested_at = now
    run.finished_at = None
    run.source = source
    run.all_users = target_user_id is None
    run.target_user_id = target_user_id
    run.last_document_id = 0
    run.through_document_id = Document.objects.order_by("-pk").values_list(
        "pk", flat=True,
    ).first() or 0
    run.processed = run.skipped = run.failed = 0
    if source == GlossaryMentionBackfill.Source.SCHEDULED:
        run.schedule_anchor_at = now
    run.save()
    transaction.on_commit(wake_worker)


def _backfill_is_running(run):
    return run.requested_at is not None and run.finished_at is None


def start_backfill(target_user_id=None):
    with transaction.atomic():
        run, _ = GlossaryMentionBackfill.objects.select_for_update().get_or_create(pk=BACKFILL_ID)
        if _backfill_is_running(run):
            return False
        _launch_backfill(run, timezone.now(), GlossaryMentionBackfill.Source.MANUAL, target_user_id)
    return True


def schedule_backfill():
    if not runtime_setting(GLOSSARY_AUTO_SCAN_ENABLED, fresh=True):
        return False
    interval = timedelta(minutes=runtime_setting(GLOSSARY_AUTO_SCAN_INTERVAL, fresh=True))
    with transaction.atomic():
        run, _ = GlossaryMentionBackfill.objects.select_for_update().get_or_create(pk=BACKFILL_ID)
        now = timezone.now()
        if _backfill_is_running(run) or now < run.schedule_anchor_at + interval:
            return False
        _launch_backfill(run, now, GlossaryMentionBackfill.Source.SCHEDULED)
    return True


def backfill_status():
    run = GlossaryMentionBackfill.objects.select_related("target_user").filter(
        pk=BACKFILL_ID, requested_at__isnull=False,
    ).first()
    if run is None:
        return None
    target_user = (
        {"id": run.target_user_id, "username": run.target_user.username}
        if run.target_user_id is not None else None
    )
    return {
        "running": _backfill_is_running(run),
        "requestedAt": run.requested_at,
        "finishedAt": run.finished_at,
        "source": run.source,
        "allUsers": run.all_users,
        "targetUser": target_user,
        "processed": run.processed,
        "skipped": run.skipped,
        "failed": run.failed,
    }


def _next_backfill_document(run):
    documents = Document.objects.filter(
        ELIGIBLE_DOCUMENTS,
        pk__gt=run.last_document_id,
        pk__lte=run.through_document_id,
    )
    if not run.all_users:
        if run.target_user_id is None:
            return None
        documents = documents.filter(manuscript__workspace__owner_id=run.target_user_id)
    documents = _with_active_glossary(documents)
    articles = GlossaryArticle.objects.filter(glossary_id=OuterRef("active_glossary_id"))
    current_scans = DocumentGlossaryScan.objects.filter(
        document_id=OuterRef("pk"),
        glossary_id=OuterRef("active_glossary_id"),
        result_generation=OuterRef("save_generation"),
        result_revision=OuterRef("active_glossary_revision"),
        result_language=OuterRef("manuscript__language"),
        result_matcher_version=MATCHER_VERSION,
    ).filter(~Exists(DocumentGlossaryMention.objects.filter(
        scan_id=OuterRef("pk"), ranges__isnull=True,
    )))
    return (
        documents.filter(Exists(articles), ~Exists(current_scans))
        .order_by("pk")
        .values_list("pk", flat=True)
        .first()
    )


def _backfill_document(document_id):
    snapshot = document_inputs(document_id, content=True)
    if not snapshot or snapshot[0] is None:
        return "skipped"
    glossary_id, generation, revision, language, _ = snapshot
    with transaction.atomic():
        if not Document.objects.select_for_update().only("id").filter(pk=document_id).first():
            return "skipped"
        scan, _ = DocumentGlossaryScan.objects.select_for_update().get_or_create(
            document_id=document_id, glossary_id=glossary_id, defaults={"status": Status.RUNNING},
        )
        if scan.requested_at or (
            result_is_current(scan, generation, revision, language)
            and not scan.mentions.filter(ranges__isnull=True).exists()
        ):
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
    run = GlossaryMentionBackfill.objects.filter(
        pk=BACKFILL_ID, requested_at__isnull=False, finished_at__isnull=True,
    ).first()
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
