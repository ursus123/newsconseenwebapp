# Ontology and organizational meaning

This design extends the [existing governed graph](adr/ADR-001-company-graph-governed-operational-projection.md). The audit must identify existing definitions before proposing new storage.

## Model boundaries

| Model | Examples | Identity rule |
|---|---|---|
| Business objects | Person, enterprise, product, operational unit | Canonical identifiers and governed relationship rules |
| Domain extensions | Election, contest, jurisdiction, candidacy, result | Versioned definitions and reviewed domain keys within an organization |
| Technical resources | Dataset, snapshot, pipeline version, notebook, execution | Stable resource IDs with explicit versions and provenance |
| Working context | Active tab, canvas viewport, selected node | User-scoped state referring to resource IDs |

A domain extension defines property types, units, required fields, relationships, identity, visibility and permitted actions. Review dependent datasets, reports and tools before publishing a new definition. Keep old versions interpretable. Review ambiguous matches before canonical changes.

## First domain exercise

Use the FEC snapshot as a proposed mapping, pending review of the workbook notes.

- Identify a contest by election, office and jurisdiction scope. Retain state codes as identifiers. Include district and round when applicable.
- Represent a candidacy separately from a person. Resolve party affiliations with verified evidence. A surname alone cannot establish identity.
- Store popular votes by contest, reporting jurisdiction and ballot choice. Keep scattered write-ins and none-of-these categories distinct from named people.
- Store electoral allocations separately. Store each reported jurisdiction total once and use it for reconciliation. Preserve blanks until the reporting convention is known.
- Attach source snapshot, row, column, mapping version and run to each proposed fact. Preserve competing source observations and flag disagreements.

Before publication, show creates, matches, updates, duplicates, unresolved identities and validation failures. Recheck permissions and require approval. Replaying an approved mapping against identical evidence must not duplicate facts. Track corrections through the [relationship review process](ONTOLOGY_RELATIONSHIP_CLOSURE.md) where applicable.
