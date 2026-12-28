# Route and workspace inventory

Generated with `node scripts/audit-workspace.mjs`. This static scan identifies page entry points and opt-in hooks. It does not certify runtime access, mobile behavior or recovery. Public routes and redirects are excluded from personal history by design. Check nested components separately.

The first 4 columns describe source observations. The remaining columns define ownership and acceptance requirements. Context is an upper limit subject to permissions. See [audit procedures](PLATFORM_AUDIT.md). The root and fallback are included in addition to named routes.

| Route | Component | Workspace coverage | Direct storage calls | Owner area | Allowed Idjwi context | Recovery requirement |
|---|---|---|---|---|---|---|
| /* | PageNotFound | Outside workspace | Review alias | Routing | None | Exclude from history and drafts |
| / | [Landing](../src/pages/Landing.jsx) | Outside workspace | 0 | Routing | None | Exclude from history and drafts |
| /AcceptInvite | [AcceptInvite](../src/pages/AcceptInvite.jsx) | Outside workspace | 0 | Routing | None | Exclude from history and drafts |
| /AddClient | [AddClient](../src/pages/AddClient.jsx) | step, clientType, personData, selectedPerson, createPerson, enterpriseData, selectedEnterprise, createEnterprise, addressData, selectedAddress, skipAddress, relationships, done | 0 | Records | Enrollment step and client type | Session draft only. Never restore attachments |
| /Addresses | [Addresses](../src/pages/Addresses.jsx) | viewMode, search | 0 | Records | Record type and authorized ID | Restore search and selection. Recheck deleted records |
| /Animals | [Animals](../src/pages/Animals.jsx) | search, activeTab | 0 | Records | Record type and authorized ID | Restore search and selection. Recheck deleted records |
| /Applications | [Applications](../src/pages/Applications.jsx) | search | 3 | Workspace | Active application and view | Restore permitted view. Rebuild shortcuts after role changes |
| /Attendance | [Attendance](../src/pages/Attendance.jsx) | filterPerson | 0 | Operations | Date, unit and schedule view | Restore date and view. Never repeat punches or publish shifts |
| /AttendanceRegister | [AttendanceRegister](../src/pages/AttendanceRegister.jsx) | Redirect to Attendance | 0 | Operations | Date, unit and schedule view | Restore date and view. Never repeat punches or publish shifts |
| /BarcodeScanner | [BarcodeScanner](../src/pages/BarcodeScanner.jsx) | mobileTab, lowStockFilter | 2 | Operations | Scanner mode | Release camera. Exclude scan history |
| /Billing | [Billing](../src/pages/Billing.jsx) | Fresh billing status, no checkout recovery | 0 | Finance | Plan section | Refresh status. Exclude payment details and checkout state |
| /Channels | [Channels](../src/pages/Channels.jsx) | search, activeTab | 0 | Workspace | Active application and view | Restore permitted view. Rebuild shortcuts after role changes |
| /ClientOnboarding | [ClientOnboarding](../src/pages/ClientOnboarding.jsx) | Redirect to AddClient | 0 | Records | Enrollment step and client type | Session draft only. Never restore attachments |
| /ClockInOut | [ClockInOut](../src/pages/ClockInOut.jsx) | activeTab | 3 | Operations | Date, unit and schedule view | Restore date and view. Never repeat punches or publish shifts |
| /CompanyGraphHome | [CompanyGraphHome](../src/pages/CompanyGraphHome.jsx) | graphMode, activeFilter, visibleTypes, searchTerm + context | 3 | Graph | Entity ID, edge and view | Restore filters and zoom. Recheck visible neighbors |
| /Connectors | [Connectors](../src/pages/Connectors.jsx) | provider | 0 | Data | Provider and connection status | Restore provider. Discard authentication flow |
| /Dashboard | [Dashboard](../src/pages/Dashboard.jsx) | range | 2 | Workspace | Active application and view | Restore permitted view. Rebuild shortcuts after role changes |
| /DataModels | [DataModels](../src/pages/DataModels.jsx) | searchQuery | 0 | Ontology | Type, mapping and schema revision | Restore search and expansion. Discard merge approvals |
| /DataReadiness | [DataReadiness](../src/pages/DataReadiness.jsx) | Refresh checks, discard repair state | 0 | Data | Check category and result date | Refresh findings before suggesting repairs |
| /Desktop | [Desktop](../src/pages/Desktop.jsx) | navOpen | 0 | Workspace | Active application and view | Restore permitted view. Rebuild shortcuts after role changes |
| /DesktopSettings | [DesktopSettings](../src/pages/DesktopSettings.jsx) | active | 17 | Workspace | Preference section | Restore section. Exclude credentials |
| /DocumentExpiry | [DocumentExpiry](../src/pages/DocumentExpiry.jsx) | tab, form | 0 | Documents | Folder and document ID | Recheck read access. Drop file buffers and signed URLs |
| /Documents | [Documents](../src/pages/Documents.jsx) | search, activeTab | 0 | Documents | Folder and document ID | Recheck read access. Drop file buffers and signed URLs |
| /ETL | [ETL](../src/pages/ETL.jsx) | Draft, viewport, evidence and personal activity | 1 | Data | Pipeline version, snapshot UUID and lineage | Restore graph without executing. Verify root and batch IDs |
| /Enterprises | [Enterprises](../src/pages/Enterprises.jsx) | search, sortBy, viewMode | 0 | Records | Record type and authorized ID | Restore search and selection. Recheck deleted records |
| /EntityGraph | [EntityGraph](../src/pages/EntityGraph.jsx) | searchQuery | 0 | Graph | Entity ID, edge and view | Restore filters and zoom. Recheck visible neighbors |
| /ExpenseClaim | [ExpenseClaim](../src/pages/ExpenseClaim.jsx) | tab, form | 0 | Operations | Form type and step only | Session draft only. Exclude sensitive values from chat |
| /FieldVisitReport | [FieldVisitReport](../src/pages/FieldVisitReport.jsx) | tab, form | 0 | Operations | Form type and step only | Session draft only. Exclude sensitive values from chat |
| /GoodsReceived | [GoodsReceived](../src/pages/GoodsReceived.jsx) | tab, form | 0 | Operations | Transaction type and status | Restore filters. Reconfirm inventory or payment changes |
| /IncidentReport | [IncidentReport](../src/pages/IncidentReport.jsx) | tab, form | 0 | Operations | Form type and step only | Session draft only. Exclude sensitive values from chat |
| /IngestionAgent | [IngestionAgent](../src/pages/IngestionAgent.jsx) | showHistory | 0 | Data | Import stage and target type | Restore mapping options. Reattach files and reapprove loads |
| /InspectionChecklist | [InspectionChecklist](../src/pages/InspectionChecklist.jsx) | tab, type, location, date, items, newItem | 0 | Operations | Form type and step only | Session draft only. Exclude sensitive values from chat |
| /IntelligenceInbox | [IntelligenceInbox](../src/pages/IntelligenceInbox.jsx) | activeTab + context | 0 | Intelligence | Item ID, severity and evidence | Restore filters and reading position. Recheck visibility |
| /InviteUser | [InviteUser](../src/pages/InviteUser.jsx) | Fresh invitation, discard recipient and grants | 0 | Access | Policy section and role | Refresh grants. Drop tokens, pending changes and confirmations |
| /KineticLayer | [KineticLayer](../src/pages/KineticLayer.jsx) | activeTab | 4 | Operations | Task or workflow ID and stage | Restore view. Never replay automation |
| /LeaveRequest | [LeaveRequest](../src/pages/LeaveRequest.jsx) | tab, form | 0 | Operations | Form type and step only | Session draft only. Exclude sensitive values from chat |
| /MLModels | [MLModels](../src/pages/MLModels.jsx) | expandedModel | 9 | Intelligence | Model or agent ID and run status | Restore selection. Exclude kernels and never rerun jobs |
| /MaintenanceRequest | [MaintenanceRequest](../src/pages/MaintenanceRequest.jsx) | tab, form | 0 | Operations | Form type and step only | Session draft only. Exclude sensitive values from chat |
| /MapExplorer | [MapExplorer](../src/pages/MapExplorer.jsx) | mode, activeLayers, gridDegrees, analysisMode, radiusKm | 0 | Graph | Layer and permitted area | Restore viewport. Exclude precise device location |
| /MarketIntelligence | [MarketIntelligence](../src/pages/MarketIntelligence.jsx) | pageMode, showSidebar | 3 | Analytics | Report version, filters and source | Reauthorize report. Regenerate exports on demand |
| /MarketIntelligencePDF | [MarketIntelligencePDF](../src/pages/MarketIntelligencePDF.jsx) | report | 0 | Analytics | Report version, filters and source | Reauthorize report. Regenerate exports on demand |
| /MedAdmin | [MedAdmin](../src/pages/MedAdmin.jsx) | activeTab | 2 | Operations | Form type and step only | Session draft only. Exclude sensitive values from chat |
| /Mobile | [Mobile](../src/pages/Mobile.jsx) | activeTab + context | 2 | Workspace | Active application and view | Restore permitted view. Rebuild shortcuts after role changes |
| /ObjectExplorer | [ObjectExplorer](../src/pages/ObjectExplorer.jsx) | mode, query, selectedType, searchObject, searchTypeDef | 0 | Graph | Entity ID, edge and view | Restore filters and zoom. Recheck visible neighbors |
| /ObjectViews | [ObjectViews](../src/pages/ObjectViews.jsx) | search | 2 | Graph | Entity ID, edge and view | Restore filters and zoom. Recheck visible neighbors |
| /Observations | [Observations](../src/pages/Observations.jsx) | search, activeTab | 0 | Operations | Form type and step only | Session draft only. Exclude sensitive values from chat |
| /OperationalUnits | [OperationalUnits](../src/pages/OperationalUnits.jsx) | editing, unit | 0 | Access | Unit and membership role | Restore unit selection. Recheck membership before editing |
| /PdfToExcel | [PdfToExcel](../src/pages/PdfToExcel.jsx) | viewMode | 0 | Data | Import stage and target type | Restore mapping options. Reattach files and reapprove loads |
| /PdfToOntology | [PdfToOntology](../src/pages/PdfToOntology.jsx) | entityHint | 0 | Data | Import stage and target type | Restore mapping options. Reattach files and reapprove loads |
| /People | [People](../src/pages/People.jsx) | search, groupBy, sortBy, activeTypeTab | 0 | Records | Record type and authorized ID | Restore search and selection. Recheck deleted records |
| /Permissions | [Permissions](../src/pages/Permissions.jsx) | Fresh access rules, discard pending edits | 0 | Access | Policy section and role | Refresh grants. Drop tokens, pending changes and confirmations |
| /Pipelines | Navigate | Outside workspace | Review alias | Routing | None | Redirect to ETL |
| /Plots | [Plots](../src/pages/Plots.jsx) | search, activeTab | 0 | Records | Record type and authorized ID | Restore search and selection. Recheck deleted records |
| /Products | [Products](../src/pages/Products.jsx) | activeTab, search | 0 | Records | Record type and authorized ID | Restore search and selection. Recheck deleted records |
| /PurchaseOrder | [PurchaseOrder](../src/pages/PurchaseOrder.jsx) | tab, supplier, delivDate, notes, lines | 0 | Operations | Transaction type and status | Restore filters. Reconfirm inventory or payment changes |
| /QueryBuilder | [QueryBuilder](../src/pages/QueryBuilder.jsx) | leftTab, midTab, selectedChartType, cursorPos + context | 4 | Data | Tab and saved snapshot version | Restore scoped tabs. Exclude SQL, outputs and credentials from chat |
| /Relationships | [Relationships](../src/pages/Relationships.jsx) | activeTab, search, filters, viewMode + context | 0 | Graph | Entity ID, edge and view | Restore filters and zoom. Recheck visible neighbors |
| /Reports | [Reports](../src/pages/Reports.jsx) | selected, view, editingChart, editingReport, viewingReport + context | 0 | Analytics | Report version, filters and source | Reauthorize report. Regenerate exports on demand |
| /ResetPassword | [ResetPassword](../src/pages/ResetPassword.jsx) | Outside workspace | 0 | Routing | None | Exclude from history and drafts |
| /Schedules | [Schedules](../src/pages/Schedules.jsx) | search, activeTab | 0 | Operations | Date, unit and schedule view | Restore date and view. Never repeat punches or publish shifts |
| /Services | [Services](../src/pages/Services.jsx) | activeTab, search | 0 | Records | Record type and authorized ID | Restore search and selection. Recheck deleted records |
| /Settings | [Settings](../src/pages/Settings.jsx) | tab | 6 | Workspace | Preference section | Restore section. Exclude credentials |
| /Signals | [Signals](../src/pages/Signals.jsx) | search, activeTab | 0 | Intelligence | Item ID, severity and evidence | Restore filters and reading position. Recheck visibility |
| /StaffSchedule | [StaffSchedule](../src/pages/StaffSchedule.jsx) | baseDate, view, selectedEnterprise, highlightedStaff | 0 | Operations | Date, unit and schedule view | Restore date and view. Never repeat punches or publish shifts |
| /StockCounter | [StockCounter](../src/pages/StockCounter.jsx) | activeTab, searchQuery | 4 | Operations | Transaction type and status | Restore filters. Reconfirm inventory or payment changes |
| /Tasks | [Tasks](../src/pages/Tasks.jsx) | viewMode, filterPerson, filterEnterprise, filterTag, search | 0 | Operations | Task or workflow ID and stage | Restore view. Never replay automation |
| /TaxonomyAdmin | [TaxonomyAdmin](../src/pages/TaxonomyAdmin.jsx) | ,  | 0 | Ontology | Type, mapping and schema revision | Restore search and expansion. Discard merge approvals |
| /TenantAdmin | [TenantAdmin](../src/pages/TenantAdmin.jsx) | search | 0 | Access | Policy section and role | Refresh grants. Drop tokens, pending changes and confirmations |
| /Territories | [Territories](../src/pages/Territories.jsx) | search, activeTab | 0 | Records | Record type and authorized ID | Restore search and selection. Recheck deleted records |
| /Transactions | [Transactions](../src/pages/Transactions.jsx) | activeTab, period, filterEnterprise, filterTag, search | 0 | Operations | Transaction type and status | Restore filters. Reconfirm inventory or payment changes |
| /UserManagement | [UserManagement](../src/pages/UserManagement.jsx) | search, filterStatus | 0 | Access | Policy section and role | Refresh grants. Drop tokens, pending changes and confirmations |
| /VisitorLog | [VisitorLog](../src/pages/VisitorLog.jsx) | tab, form | 0 | Operations | Form type and step only | Session draft only. Exclude sensitive values from chat |
| /Workflows | [Workflows](../src/pages/Workflows.jsx) | activeTab | 0 | Operations | Task or workflow ID and stage | Restore view. Never replay automation |
| /agents | [Agents](../src/pages/Agents.jsx) | activeTab | 0 | Intelligence | Model or agent ID and run status | Restore selection. Exclude kernels and never rerun jobs |
| /alerts | [AlertsPageWrapper](../src/pages/AlertsPageWrapper.jsx) | channel | 0 | Intelligence | Item ID, severity and evidence | Restore filters and reading position. Recheck visibility |
| /app | [CompanyGraphHome](../src/pages/CompanyGraphHome.jsx) | graphMode, activeFilter, visibleTypes, searchTerm + context | 3 | Graph | Entity ID, edge and view | Restore filters and zoom. Recheck visible neighbors |
| /copilot | [Idjwi](../src/pages/Idjwi.jsx) | Shared session conversation | 4 | Intelligence | Conversation and pinned page | Session only. Clear context on account change |
| /explore | [ExplorePublic](../src/pages/ExplorePublic.jsx) | Outside workspace | 0 | Routing | None | Exclude from history and drafts |
| /files | [FileManager](../src/pages/FileManager.jsx) | viewMode, search | 0 | Documents | Folder and document ID | Recheck read access. Drop file buffers and signed URLs |
| /idjwi | [Idjwi](../src/pages/Idjwi.jsx) | Shared session conversation | 4 | Intelligence | Conversation and pinned page | Session only. Clear context on account change |
| /landing | [Landing](../src/pages/Landing.jsx) | Outside workspace | 0 | Routing | None | Exclude from history and drafts |
| /login | [Login](../src/pages/Login.jsx) | Outside workspace | 2 | Routing | None | Exclude from history and drafts |
| /network | [NetworkPage](../src/pages/NetworkPage.jsx) | activeTab | 0 | Graph | Entity ID, edge and view | Restore filters and zoom. Recheck visible neighbors |
| /onboarding | [Onboarding](../src/pages/Onboarding.jsx) | Outside workspace | 0 | Routing | None | Exclude from history and drafts |
| /pricing | [Pricing](../src/pages/Pricing.jsx) | Outside workspace | 0 | Routing | None | Exclude from history and drafts |
| /query | [QueryPublic](../src/pages/QueryPublic.jsx) | Outside workspace | 0 | Routing | None | Exclude from history and drafts |
