# ETL provider credentials

## Using a credential

Open ETL, add a custom API or choose Configure & explore on a connected API, enter the HTTPS endpoint, and open Authentication. Choose New credential or select an existing credential for this host. Give it a non-sensitive name. Save it, test the connection, select the required records and choose Use in pipeline.

- For API keys, use the header name specified by the provider, for example X-API-Key or X-Dataverse-key. Query parameters are also available when required. Keys in URLs can appear in provider logs.
- For bearer tokens, paste only the token. Use Replace secret when it expires. Automatic OAuth sign-in and refresh are outside this release.
- For Basic authentication, enter the username and password separately.

Enter secrets only in the credential fields. URLs, public parameters, headers, request bodies and drafts can be stored locally. Existing plain-text connections are not migrated automatically. Recreate them with Authentication and retire the old keys at the provider.

Credentials belong to one administrator, company and exact provider hostname. Use only trusted endpoints. Every authenticated request uses the server, including paginated requests. Use the direct HTTPS URL on port 443. Redirects are blocked. Run these connections in Pipeline Builder. The local Query Builder notebook holds a credential ID, and a saved pipeline still requires its local connection.

Replacing a secret updates every connection using that ID. Revoking removes the stored credential and prevents future reads. It does not invalidate the provider's own key or remove prior downloads. Revoke compromised keys at the provider too.

## Deploying another environment

1. Verify the database belongs to the intended deployment, has Supabase Vault enabled, and contains the existing company profiles and ETL migration 020. As database owner, apply src/migrations/021_etl_credentials.sql once.
2. Generate 48 random bytes with a system random number generator and Base64-encode them. Store the resulting single line as ETL_VAULT_GATEWAY in the server's sensitive environment settings. Keep the raw value out of SQL, source control, command arguments, frontend variables and logs.
3. Compute the SHA-256 digest of the UTF-8 bytes of that Base64 string without a newline. Register only its 64-character hex fingerprint in the database as the owner.

```sql
insert into etl_private.gateway(fingerprint)
values (decode('<hex fingerprint>', 'hex'));
```

4. Deploy the server and UI together. Test with a disposable credential and confirm that the saved connection fails after revocation. The server calls the database function with the signed-in administrator's session and the gateway value. Public requests can run without the gateway.
5. To rotate the gateway, register a new fingerprint, update the sensitive variable and redeploy. Verify the new deployment and remove the retired fingerprint after older instances have drained. Never grant clients direct access to the private tables or decrypted Vault view.
