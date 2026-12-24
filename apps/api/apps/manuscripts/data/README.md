# Belarusian forms for glossary matching

`belarusian_forms.marisa` is a compact index of noun and adjective forms from
[Belarusian GrammarDB 1.11.0](https://github.com/Belarus/GrammarDB/releases/tag/v1.11).
The index retains released spelling variants for the 2008 orthography, removes stress marks
and maps each indexed form to its dictionary headword. The derived dictionary is distributed
under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), with attribution to the
Belarusian GrammarDB contributors. The license of the application code is separate.

To reproduce the index, obtain the
[published source archive](https://repo.maven.apache.org/maven2/io/github/belarus/linguistics.grammardb.data.assembly/1.11.0/linguistics.grammardb.data.assembly-1.11.0.zip).
The SHA-256 checksum is `298fd6a1e2546f1c431745e138f4331a4f4ad6f7bd92649e24e80c81bf3caa20`.
From `apps/api`, run `uv run python apps/manuscripts/data/build_belarusian_forms.py <archive>`.
