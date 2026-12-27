"""Find document mentions of article titles and alternate names."""

import re
import unicodedata
from collections import defaultdict, deque
from dataclasses import dataclass, field
from functools import lru_cache
from itertools import islice
from pathlib import Path

TOKEN = re.compile(r"[^\W_][\w\u0300-\u036f]*(?:[-‐‑'’ʼ][^\W_][\w\u0300-\u036f]*)*|[^\w\s]")
WORD = re.compile(r"[^\W_]")
CYRILLIC = re.compile(r"[\u0400-\u052f]")
PUNCTUATION = str.maketrans({"’": "'", "ʼ": "'", "‐": "-", "‑": "-"})
MAX_SUGGESTIONS = 250
MAX_EXAMPLES = 3
MAX_HIGHLIGHT_RANGES = 50_000
CONTEXT_LENGTH = 72


@dataclass(frozen=True)
class ArticleNames:
    article_id: int
    title: str
    aliases: tuple[str, ...] = ()
    is_character: bool = False


def normalized(text):
    return unicodedata.normalize("NFC", text).translate(PUNCTUATION).casefold()


@lru_cache(maxsize=1)
def russian_dictionary():
    from pymorphy3 import MorphAnalyzer

    return MorphAnalyzer(lang="ru")


@lru_cache(maxsize=1)
def belarusian_dictionary():
    from marisa_trie import Trie

    return Trie().mmap(str(Path(__file__).with_name("data") / "belarusian_forms.marisa"))


@lru_cache(maxsize=16384)
def word_forms(language, token):
    if not CYRILLIC.search(token):
        return frozenset((token,))
    if language == "ru":
        analyzer = russian_dictionary()
        if not analyzer.word_is_known(token, strict=True):
            return frozenset((token,))
        forms = (
            form.normal_form
            for form in analyzer.parse(token)
            if form.is_known and form.word == token and form.tag.POS in ("NOUN", "ADJF", "ADJS")
        )
    else:
        forms = (
            entry.split("\t", 1)[1]
            for entry in belarusian_dictionary().iterkeys(f"{token}\t")
        )
    return frozenset((token, *forms))


@dataclass(eq=False)
class NameNode:
    children: dict[frozenset[str], "NameNode"] = field(default_factory=dict)
    by_form: dict[str, set["NameNode"]] = field(default_factory=lambda: defaultdict(set))
    articles: set[int] = field(default_factory=set)

    def add(self, article_id, pattern):
        node = self
        for forms in pattern:
            child = node.children.get(forms)
            if child is None:
                child = NameNode()
                node.children[forms] = child
                for form in forms:
                    node.by_form[form].add(child)
            node = child
        node.articles.add(article_id)

    def match(self, window, forms_for):
        nodes = {self}
        for length, (token, _, _) in enumerate(window, start=1):
            forms = forms_for(token)
            nodes = {
                child for node in nodes for form in forms for child in node.by_form.get(form, ())
            }
            if not nodes:
                return
            articles = set().union(*(node.articles for node in nodes))
            if articles:
                yield length, articles


@dataclass
class Mention:
    rank: int = 0
    count: int = 0
    examples: list[dict] = field(default_factory=list)
    ranges: list[tuple[int, int, int]] = field(default_factory=list)

    def add(self, rank, excerpt):
        if rank > self.rank:
            self.rank = rank
            self.examples.clear()
        self.count += 1
        if rank == self.rank and excerpt not in self.examples and len(self.examples) < MAX_EXAMPLES:
            self.examples.append(excerpt)


def _utf16_length(text):
    return len(text.encode("utf-16-le")) // 2


def manual_mention_ranges(content, mention_id):
    ranges = []
    for block_index, block in enumerate(content.get("content", [])):
        if block.get("type") not in ("paragraph", "heading"):
            continue
        offset = 0
        for node in block.get("content", []):
            if node.get("type") == "hardBreak":
                offset += 1
                continue
            end = offset + _utf16_length(node.get("text", ""))
            if offset < end and any(
                mark.get("type") == "glossaryMention"
                and mark["attrs"]["mentionId"] == mention_id
                for mark in node.get("marks", [])
            ):
                ranges.append((block_index, offset, end))
            offset = end
    return ranges


def merge_mention_ranges(ranges):
    merged = []
    for block, start, end in sorted(ranges):
        if merged and merged[-1][0] == block and start <= merged[-1][2]:
            _, previous_start, previous_end = merged[-1]
            merged[-1] = (block, previous_start, max(previous_end, end))
        else:
            merged.append((block, start, end))
    return merged


def text_segments(content):
    for block_index, block in enumerate(content.get("content", [])):
        if block.get("type") not in ("paragraph", "heading"):
            continue
        offset = 0
        parts = []
        for node in block.get("content", []):
            if node.get("type") == "hardBreak":
                segment = "".join(parts)
                yield block_index, offset, segment
                offset += _utf16_length(segment) + 1
                parts.clear()
            elif node.get("type") == "text":
                parts.append(node.get("text", ""))
        yield block_index, offset, "".join(parts)


def _tokenize(text):
    return (normalized(match[0]) for match in TOKEN.finditer(text))


def _exact_form(token):
    return frozenset((token,))


def _build_index(names, forms_for):
    exact = NameNode()
    inflected = NameNode()
    short_names = defaultdict(set)
    width = 0
    for article in names:
        title = tuple(_tokenize(article.title))
        if article.is_character:
            words = [token for token in title if WORD.match(token)]
            if (
                len(words) > 1
                and words[0][0].isalpha()
                and sum(character.isalpha() for character in words[0]) >= 2
            ):
                short_names[words[0]].add(article.article_id)
        for tokens in (title, *(tuple(_tokenize(alias)) for alias in article.aliases)):
            if not any(WORD.match(token) for token in tokens):
                continue
            exact.add(article.article_id, map(_exact_form, tokens))
            if forms_for:
                inflected.add(article.article_id, map(forms_for, tokens))
            width = max(width, len(tokens))
    return exact, inflected, short_names, width


def _match_at(window, exact, inflected, forms_for):
    length = 0
    articles = {}
    matches = (
        (count, rank, found)
        for node, forms, rank in ((inflected, forms_for, 1), (exact, _exact_form, 2))
        if forms is not None
        for count, found in node.match(window, forms)
    )
    for count, rank, found in matches:
        if count > length:
            length = count
            articles.clear()
        if count == length:
            articles.update(dict.fromkeys(found, rank))
    return length, articles


def find_mentions(content, names, language, *, only_article_id=None):
    forms_for = (lambda token: word_forms(language, token)) if language in ("ru", "be") else None
    exact, inflected, short_names, width = _build_index(names, forms_for)
    if not width:
        return []
    found = defaultdict(Mention)
    range_budget = MAX_HIGHLIGHT_RANGES
    for block_index, offset, text in text_segments(content):
        previous_end = 0
        tokens = (
            (normalized(match[0]), match.start(), match.end()) for match in TOKEN.finditer(text)
        )
        window = deque(islice(tokens, width))
        while window:
            length, matches = _match_at(window, exact, inflected, forms_for)
            take = length or 1
            if not matches and short_names:
                token, start, _ = window[0]
                candidates = short_names.get(token)
                if candidates and text[start].isupper():
                    # Full-name examples have priority over derived short names.
                    matches = dict.fromkeys(candidates, 0)
            if matches and (only_article_id is None or only_article_id in matches):
                start, end = window[0][1], window[take - 1][2]
                surface = text[start:end]
                excerpt = {
                    "before": text[max(0, start - CONTEXT_LENGTH):start],
                    "mention": surface,
                    "after": text[end:end + CONTEXT_LENGTH],
                }
                word_count = sum(bool(WORD.match(token)) for token, _, _ in islice(window, take))
                single_word = word_count == 1
                cautious = len(matches) > 1 or (single_word and (
                    len(surface) <= 3 or not surface[0].isupper()
                ))
                if range_budget:
                    start_offset = offset + _utf16_length(text[previous_end:start])
                    offset = start_offset + _utf16_length(surface)
                    previous_end = end
                    location = (block_index, start_offset, offset)
                selected = (
                    matches.items() if only_article_id is None
                    else ((only_article_id, matches[only_article_id]),)
                )
                for article_id, rank in selected:
                    mention = found[article_id]
                    mention.add(min(rank, 1) if cautious else rank, excerpt)
                    if range_budget:
                        mention.ranges.append(location)
                        range_budget -= 1
            for _ in range(take):
                window.popleft()
            window.extend(islice(tokens, take))
    ordered = sorted(found.items(), key=lambda item: (-item[1].rank, -item[1].count, item[0]))
    return [
        {
            "articleId": article_id,
            "requiresReview": mention.rank < 2,
            "count": mention.count,
            "examples": mention.examples,
            "ranges": mention.ranges,
        }
        for article_id, mention in ordered[:MAX_SUGGESTIONS]
    ]
