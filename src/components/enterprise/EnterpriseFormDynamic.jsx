import React, { useState, useEffect } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { getSICDivisionForSubtype, getSICCodeHint, getSystemEnterpriseTypes, getSystemSICDivisions, getSystemEnterpriseTiers } from "@/hooks/useMasterDataOptions";
import TaxonomySelect from "@/components/shared/TaxonomySelect";

export default function EnterpriseTypeAndSubtypeSection({ formData, onChange, currentUser }) {
  const enterpriseTypeValue = formData.enterprise_type || "commercial";
  const [sicHint, setSicHint] = useState("");



  // Auto-suggest SIC division based on subtype
  useEffect(() => {
    if (formData.enterprise_subtype) {
      const suggestedDiv = getSICDivisionForSubtype(formData.enterprise_subtype);
      if (suggestedDiv && !formData.sic_division) {
        onChange("sic_division", suggestedDiv);
      }
      const hint = getSICCodeHint(formData.enterprise_subtype);
      setSicHint(hint || "");
    }
  }, [formData.enterprise_subtype, formData.sic_division, onChange]);

  return (
    <div className="space-y-4 border-t pt-4 mt-4">
      <div>
        <Label htmlFor="enterprise_type">Enterprise Type</Label>
        <Select value={enterpriseTypeValue} onValueChange={(value) => { onChange("enterprise_type", value); onChange("enterprise_subtype", ""); }}>
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {getSystemEnterpriseTypes().map((type) => (
              <SelectItem key={type} value={type}>
                {type.charAt(0).toUpperCase() + type.slice(1)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <TaxonomySelect entityType="enterprise" fieldName="enterprise_subtype"
        parentValue={enterpriseTypeValue} companyId={currentUser?.company_id}
        value={formData.enterprise_subtype || ""} onChange={value => onChange("enterprise_subtype", value)} />

      <div>
        <Label htmlFor="sic_division">SIC Division</Label>
        <Select
          value={formData.sic_division || ""}
          onValueChange={(value) => onChange("sic_division", value)}
        >
          <SelectTrigger>
            <SelectValue placeholder="Select SIC division" />
          </SelectTrigger>
          <SelectContent>
            {getSystemSICDivisions().map((div) => (
              <SelectItem key={div.value} value={div.value}>
                {div.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div>
        <Label htmlFor="sic_code">SIC Code</Label>
        <Input
          id="sic_code"
          value={formData.sic_code || ""}
          onChange={(e) => onChange("sic_code", e.target.value)}
          placeholder={sicHint ? `e.g., ${sicHint}` : "e.g., 8200 for education, 5812 for restaurants"}
          className="w-full"
        />
      </div>

      <div>
        <Label htmlFor="enterprise_tier">Organization relationship</Label>
        <Select
          value={formData.enterprise_tier || ""}
          onValueChange={(value) => onChange("enterprise_tier", value)}
        >
          <SelectTrigger>
            <SelectValue placeholder="Select organization relationship" />
          </SelectTrigger>
          <SelectContent>
            {formData.enterprise_tier && !getSystemEnterpriseTiers().includes(formData.enterprise_tier) && (
              <SelectItem value={formData.enterprise_tier} disabled>Legacy internal tier (review in Operational units)</SelectItem>
            )}
            {getSystemEnterpriseTiers().map((tier) => (
              <SelectItem key={tier} value={tier}>
                {tier.charAt(0).toUpperCase() + tier.slice(1).replace(/_/g, " ")}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </div>
  );
}