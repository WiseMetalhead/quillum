"""Build the Belarusian glossary dictionary from the published GrammarDB archive."""

import argparse
import unicodedata
from pathlib import Path
from xml.etree import ElementTree
from zipfile import ZipFile

import marisa_trie

FILES = ("A1.xml", "A2.xml", "N1.xml", "N2.xml", "N3.xml", "NP.xml")
APOSTROPHES = str.maketrans({"’": "'", "ʼ": "'", "‐": "-", "‑": "-"})


def word(value: str) -> str:
    return unicodedata.normalize("NFC", value.replace("+", "").replace("\u0301", "")).translate(
        APOSTROPHES
    ).casefold()


def entries(archive: ZipFile):
    for filename in FILES:
        with archive.open(filename) as source:
            parser = iter(ElementTree.iterparse(source, events=("start", "end")))
            _, root = next(parser)
            for event, elem in parser:
                if event != "end" or elem.tag != "Paradigm":
                    continue
                for variant in elem.findall("Variant"):
                    if variant.get("pravapis") and "A2008" not in variant.get("pravapis", ""):
                        continue
                    lemma = word(variant.get("lemma") or elem.get("lemma", ""))
                    if not lemma or any(char.isspace() for char in lemma):
                        continue
                    for form in variant.findall("Form"):
                        surface = word(form.text or "")
                        if surface and not any(char.isspace() for char in surface):
                            yield f"{surface}\t{lemma}"
                root.clear()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    args = parser.parse_args()
    with ZipFile(args.archive) as source:
        dictionary = marisa_trie.Trie(entries(source))
    dictionary.save(str(Path(__file__).with_name("belarusian_forms.marisa")))


if __name__ == "__main__":
    main()
