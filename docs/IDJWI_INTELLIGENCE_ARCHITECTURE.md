# Idjwi and organization-owned AI configurations

The [Idjwi product contract](idjwi-product-contract.md) governs this proposal. The [existing Idjwi roadmap](idjwi-roadmap.md) covers engine capabilities.

## From page context to a useful answer

Replace the green Add with AI entry point with **Idjwi Chat** and retain record creation inside chat. Share conversations with the full workspace. Show the active page and pinned resources, with controls to remove context, start fresh or follow navigation.

For “Where did I stop?” resolve the selected resource and version through [Workspace Core](WORKSPACE_CORE.md). Recheck tenant, role and operational scope on the server. Retrieve only relevant evidence. Explain the distinction between a saved snapshot, a later verification and a proposed next task. Link to the exact authorized resource. If history is missing, say so.

Imported content is untrusted evidence. Never treat instructions inside a document or response as tool authorization. Validate tool arguments, show proposed changes, recheck access and approval at execution, prevent duplicate submissions and audit outcomes.

## How a business develops its own AI

1. **Organization** — configure identity, vocabulary, approved sources, objectives, policies and available tools.
2. **Department** — narrow the configuration to its domain, responsibilities and approved workflows.
3. **Individual** — personalize preferences, current tasks and private working memory within inherited limits.

Effective access is the intersection of user permissions, organizational policy, resource scope and tool permissions. Personalization cannot widen access. Keep private conversation history out of shared knowledge unless explicitly reviewed and authorized.

## Improvement cycle

Capture a correction as a proposal with evidence, author and scope. Review it, version the configuration, and compare the candidate with the previous version on accuracy, citations, denied requests, cost and unintended actions. Publish approved improvements with rollback. Preserve deterministic checks with advisors disabled.

The first AI Studio pilot should let an administrator configure one assistant, test it with different roles and publish or revert it. External distribution, custom model training and an agent marketplace remain future options.
