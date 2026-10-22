// @vitest-environment jsdom
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, cleanup } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import OperationalUnits from "./OperationalUnits";

const mocks = vi.hoisted(() => ({ query: {}, save: vi.fn(), invalidate: vi.fn(), member: vi.fn() }));
vi.mock("@/lib/AuthContext", () => ({ useAuth: () => ({ user: { id: "admin", company_id: "tenant", role: "admin" } }) }));
vi.mock("@tanstack/react-query", () => ({ useQuery: () => mocks.query, useQueryClient: () => ({ invalidateQueries: mocks.invalidate }) }));
vi.mock("@/services/operationalStructureService", () => ({ readOperationalStructure: vi.fn(), saveOperationalUnit: mocks.save, addUnitMembership: mocks.member, endUnitMembership: vi.fn() }));

function view(data = {}) {
  mocks.query = { data: { status: "available", can_manage: true, units: [], memberships: [], users: [], legacy_enterprises: [], unit_types: ["department", "branch"], ...data } };
  return render(<MemoryRouter><OperationalUnits /></MemoryRouter>);
}

describe("operational structure foundation", () => {
  beforeEach(() => { cleanup(); vi.clearAllMocks(); mocks.save.mockResolvedValue({ record: { id: "unit" } }); });

  it("creates an operational unit without inventing an enterprise or tenant identity", async () => {
    view();
    fireEvent.change(screen.getByLabelText("Unit name"), { target: { value: "Finance" } });
    fireEvent.click(screen.getByRole("button", { name: "Save unit" }));
    await waitFor(() => expect(mocks.save).toHaveBeenCalledWith(
      expect.objectContaining({ company_id: "tenant" }),
      { unit_name: "Finance", unit_type: "department", parent_unit_id: null, status: "active" }, null));
    await screen.findByRole("status");
  });

  it("keeps backend failures visible and offers retry", () => {
    mocks.query = { isError: true, error: new Error("Not authorized"), refetch: vi.fn() };
    render(<MemoryRouter><OperationalUnits /></MemoryRouter>);
    expect(screen.getByRole("alert").textContent).toContain("Not authorized");
    expect(screen.queryByRole("button", { name: "Save unit" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(mocks.query.refetch).toHaveBeenCalled();
  });

  it("does not give a read-only caller administration controls", () => {
    view({ can_manage: false });
    expect(screen.queryByRole("button", { name: "Save unit" })).toBeNull();
    expect(screen.queryByText("Assign an account to a unit")).toBeNull();
  });

  it("shows legacy enterprises for review without converting them", () => {
    view({ legacy_enterprises: [{ id: "legacy", enterprise_name: "Old pharmacy", enterprise_tier: "department" }] });
    expect(screen.getByText("Old pharmacy (department)")).toBeTruthy();
    expect(mocks.save).not.toHaveBeenCalled();
  });
});
