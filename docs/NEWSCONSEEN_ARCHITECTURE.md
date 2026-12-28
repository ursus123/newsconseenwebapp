# Newsconseen architecture and organizational AI

**The Ontology gives Newsconseen meaning.**

**The Workspace Core gives it continuity of experience.**

**Idjwi gives it intelligence.**

**The Data Core sustains them all with information.**

**Together, they empower every organization to build, govern and continuously improve its own artificial intelligence.**

## What an organization can build

The goal is for each organization to define its business vocabulary, connect trusted evidence, configure assistants for teams and individuals, and evaluate improvements against its own work. A personal assistant inherits the user's access and the organization's policies. A department can narrow that scope further. No configuration grants access on its own.

## Responsibilities

| Foundation | Owns | Example from the FEC exercise |
|---|---|---|
| Data Core | Acquisition, snapshots, transformations, validation and lineage | Which workbook, worksheet and rows produced this dataset? |
| [Ontology](ONTOLOGY_ARCHITECTURE.md) | Shared definitions, identity, relationships and allowed business operations | What distinguishes a popular vote from an electoral allocation? |
| [Workspace Core](WORKSPACE_CORE.md) | Continuity, resource references, draft revisions and activity | Which snapshot did I verify and which draft was I editing? |
| [Idjwi](IDJWI_INTELLIGENCE_ARCHITECTURE.md) | Authorized interpretation, reasoning, memory and action decisions | What did I finish, which evidence supports it and what should I do next? |

These are logical responsibilities. Reuse existing application and backend services wherever they meet the contracts. The workspace supplies a reference, the backend checks access, the ontology supplies meaning, and the Data Core supplies versioned evidence. Idjwi applies policy before presenting a conclusion or proposing an action.

## Architectural boundaries

- Preserve the [Company Graph decision](adr/ADR-001-company-graph-governed-operational-projection.md). Governed records remain authoritative. The graph is a rebuildable projection.
- Preserve the [Idjwi product contract](idjwi-product-contract.md). Shared definitions serve all applications. Idjwi enforces their use in its reasoning and tool calls. External models remain optional advisors.
- A restored selection, a verified checksum and an approved business change are three different facts. Record them separately.
- Treat improvement as a reviewed change to knowledge, instructions, tools or models. Compare versions against representative tasks, publish deliberately and retain rollback.

Start with the [platform audit](PLATFORM_AUDIT.md). Track progress in the [19-phase roadmap](PLATFORM_DEVELOPMENT_ROADMAP.md).
