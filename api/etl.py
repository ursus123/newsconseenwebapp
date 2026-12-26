"""Authenticated, bounded public JSON and spreadsheet reads for the ETL canvas."""
import base64
import http.client
import ipaddress
import json
import os
import re
import socket
import ssl
import time
from email.message import Message
from http.server import BaseHTTPRequestHandler
from urllib.parse import urlsplit, urljoin, urlencode, parse_qsl, quote_plus, quote

LIMIT = 4_500_000


class Failure(Exception):
    def __init__(self, code, message):
        super().__init__(message)
        self.code = code


def authenticate(token):
    if not re.fullmatch(r"Bearer [\w.-]{20,8192}", token):
        raise Failure(401, "Sign in again to use ETL.")
    host = urlsplit(os.environ["VITE_SUPABASE_URL"]).hostname
    headers = {"Authorization": token, "apikey": os.environ["VITE_SUPABASE_ANON_KEY"]}

    def get(path):
        conn = http.client.HTTPSConnection(host, timeout=5)
        try:
            conn.request("GET", path, headers=headers)
            response = conn.getresponse()
            if response.status != 200:
                raise Failure(401 if response.status in (401, 403) else 503,
                              "Could not verify ETL access. Sign in again.")
            return json.loads(response.read(131072))
        finally:
            conn.close()

    user = get("/auth/v1/user")
    query = urlencode({"id": "eq." + user["id"], "select": "company_id,role"})
    profiles = get("/rest/v1/user_profiles?" + query)
    if not profiles or not profiles[0].get("company_id") or profiles[0].get("role") not in ("admin", "super_admin"):
        raise Failure(403, "A company administrator account is required.")


def target(url):
    try:
        if not isinstance(url, str) or not url.isascii() or len(url) > 8192 or re.search(r"[\s\\\x00-\x1f\x7f]", url):
            raise ValueError()
        u = urlsplit(url)
        host = u.hostname or ""
        if (u.scheme != "https" or u.port not in (443, None) or u.username is not None
                or u.fragment or "." not in host or len(host) > 253
                or not all(re.fullmatch(r"[a-z0-9-]{1,63}", part) for part in host.split("."))):
            raise ValueError()
    except ValueError:
        raise Failure(400, "Use a public HTTPS URL on port 443 without credentials.")
    return host, (u.path or "/") + ("?" + u.query if u.query else "")


def resolve(host):
    addresses = socket.getaddrinfo(host, 443, socket.AF_INET, socket.SOCK_STREAM)
    for entry in addresses:
        ip = ipaddress.ip_address(entry[4][0])
        if not ip.is_global or ip.is_multicast or ip.is_reserved or ip.is_loopback or str(ip) == "168.63.129.16":
            raise Failure(400, "Only public internet destinations are supported.")
    if not addresses:
        raise Failure(502, "No public IPv4 address found.")
    return addresses[0][4][0]


class PinnedConnection(http.client.HTTPSConnection):
    def connect(self):
        # Connect only to the checked IP, keeping the hostname for SNI and certificate checks.
        address = resolve(self.host)
        raw = socket.create_connection((address, 443), timeout=self.timeout)
        try:
            self.sock = ssl.create_default_context().wrap_socket(raw, server_hostname=self.host)
        except Exception:
            raw.close()
            raise


def request_options(method, fields, body):
    if method not in ("GET", "POST"):
        raise Failure(400, "Choose GET or POST.")
    if not isinstance(fields, dict) or len(fields) > 12:
        raise Failure(400, "Use at most 12 public headers.")
    headers = {"Accept": "application/json", "User-Agent": "Newsconseen-ETL/2.0"}
    seen = set()
    for name, value in fields.items():
        key = name.lower()
        if (not re.fullmatch(r"accept|accept-language|x-[a-z0-9-]{1,60}", key)
                or re.search("auth|token|cookie|secret|key|proxy|forward|host|real-ip|rewrite|original|method|override|internal|vercel", key)
                or key in seen or not isinstance(value, str) or not re.fullmatch(r"[ -~]{1,512}", value)):
            raise Failure(400, "Use public Accept, Accept-Language or non-sensitive X- headers only.")
        seen.add(key)
        headers["Accept" if key == "accept" else name] = value
    if method == "POST":
        if not isinstance(body, (dict, list)):
            raise Failure(400, "Provide a JSON object or array for POST.")
        headers["Content-Type"] = "application/json"
        return headers, json.dumps(body, allow_nan=False).encode()
    if body is not None:
        raise Failure(400, "GET does not accept a request body.")
    return headers, None


def file_response(body, info, url, disposition, requested):
    """Return an attachment, or let the JSON validator handle JSON."""
    sample = bytes(body[:1024]).removeprefix(b"\xef\xbb\xbf").lstrip()
    excel = sample.startswith((b"PK\x03\x04", b"\xd0\xcf\x11\xe0"))
    mime = info.get("Content-Type", "").lower().split(";")[0]
    if not body or sample.startswith(b"<") or mime == "text/html":
        raise Failure(502, "Expected a data file. Check the download link for an HTML page or an empty response.")
    if not excel and ("json" in mime or sample.startswith((b"{", b"["))):
        if requested == "auto":
            return None
        raise Failure(502, "Received JSON instead of a file. Check the endpoint or choose JSON.")
    if (requested == "excel" and not excel) or (requested in ("csv","tsv") and excel):
        raise Failure(502, "Response does not match the selected file format.")
    if not excel and b"\x00" in sample:
        raise Failure(502, "Unsupported binary response. Choose a CSV, TSV or Excel file.")
    message = Message()
    if isinstance(disposition, str):
        message["Content-Disposition"] = disposition
    name = message.get_filename() or urlsplit(url).path.rsplit("/", 1)[-1]
    info["Filename"] = re.sub(r"[^a-zA-Z0-9_.-]", "_", name)[-128:] or "download"
    info["Attachment"] = "1"
    return bytes(body)



def vault(token, operation, host, item):
    gateway = os.environ.get("ETL_VAULT_GATEWAY", "").strip()
    if len(gateway) < 40:
        raise Failure(503, "Credential storage is unavailable. Contact an administrator.")
    conn = http.client.HTTPSConnection(urlsplit(os.environ["VITE_SUPABASE_URL"]).hostname, timeout=8)
    try:
        conn.request("POST", "/rest/v1/rpc/etl_credentials", body=json.dumps({
            "gateway_key": gateway, "operation": operation, "provider_host": host, "item": item
        }).encode(), headers={"Authorization": token, "apikey": os.environ["VITE_SUPABASE_ANON_KEY"],
                              "Content-Type": "application/json"})
        response = conn.getresponse()
        if response.status == 409:
            raise Failure(409, "Choose a different credential name for this provider.")
        if response.status != 200:
            raise Failure(403, "Credential unavailable. Check the provider, account and credential settings.")
        return json.loads(response.read(524288))
    finally:
        conn.close()


def credential_item(data):
    action = data["action"]
    if action not in ("list", "create", "rotate", "revoke"):
        raise Failure(400, "Unknown credential action.")
    item = {}
    if action in ("rotate", "revoke"):
        item["id"] = credential_id(data.get("id"))
    if action in ("create", "rotate"):
        method, value = data.get("method"), data.get("value")
        if method not in ("bearer", "header", "query", "basic"):
            raise Failure(400, "Choose an authentication type.")
        if not isinstance(value, str) or not re.fullmatch(r"[ -~]{1,4096}", value) or not value.strip():
            raise Failure(400, "Enter a credential without control characters.")
        if method == "basic":
            username = data.get("username")
            if not isinstance(username, str) or not re.fullmatch(r"[ -~]{1,256}", username) or ":" in str(username):
                raise Failure(400, "Enter a username without a colon or control characters.")
            value = base64.b64encode((username + ":" + value).encode()).decode()
        elif value != value.strip() or (method == "bearer" and " " in value):
            raise Failure(400, "Enter just the key or token without a prefix or surrounding spaces.")
        item.update(method=method, value=value)
        if action == "create":
            name = data.get("label")
            if not isinstance(name, str) or not 1 <= len(name.strip()) <= 80 or value in name:
                raise Failure(400, "Give this credential a short, non-sensitive name.")
            item["label"] = name.strip()
            if method in ("header", "query"):
                field = data.get("field")
                if not isinstance(field, str) or not re.fullmatch(r"[a-zA-Z][a-zA-Z0-9_.-]{0,63}", field):
                    raise Failure(400, "Enter the provider's API key field name.")
                if method == "header" and (not re.fullmatch(
                        r"x-[a-z0-9-]+|api-?key|ocp-apim-subscription-key", field.lower())
                        or re.search("proxy|forward|host|real-ip|rewrite|original|method|override|internal|vercel", field.lower())):
                    raise Failure(400, "Use an API key header such as X-API-Key.")
                item["field"] = field
    return item


def credential_id(value):
    if not isinstance(value, str) or not re.fullmatch(r"[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}", value):
        raise Failure(400, "Choose a saved credential.")
    return value


def apply_auth(path, headers, credential):
    method, value = credential["method"], credential["value"]
    field = credential.get("field")
    if method == "query":
        if any(k.lower() == field.lower() for k, _ in parse_qsl(urlsplit(path).query, keep_blank_values=True)):
            raise Failure(400, "Remove the API key parameter from the public request.")
        return path + ("&" if "?" in path else "?") + urlencode({field: value})
    if method == "header":
        if field.lower() in {key.lower() for key in headers}:
            raise Failure(400, "Remove the API key header from the public request.")
        headers[field] = value
    elif method in ("basic", "bearer"):
        headers["Authorization"] = method.title() + " " + value
    else:
        raise Failure(400, "Unsupported credential.")
    return path


def scheduled_auth(token, node, host, data):
    if data.get("method","GET") != "GET" or "action" in data:
        raise Failure(400, "Scheduled requests require GET.")
    if not re.fullmatch(r"Bearer [0-9a-f-]{36}", token) or not re.fullmatch(r"[0-9a-f-]{36}",node):
        raise Failure(403, "Invalid job.")
    gateway = os.environ.get("ETL_VAULT_GATEWAY", "").strip()
    if len(gateway) < 40:
        raise Failure(503, "Scheduler unavailable.")
    key = os.environ["VITE_SUPABASE_ANON_KEY"]
    conn = http.client.HTTPSConnection(urlsplit(os.environ["VITE_SUPABASE_URL"]).hostname, timeout=8)
    try:
        conn.request("POST","/rest/v1/rpc/etl_work",body=json.dumps({
            "gateway_key":gateway,"operation":"auth","token":token[7:],
            "item":{"node":node,"host":host,"id":data.get("credentialId")}
        }).encode(),headers={"apikey":key,"Content-Type":"application/json"})
        result=conn.getresponse()
        if result.status != 200:
            raise Failure(403, "Scheduled access or credential unavailable.")
        credential = json.loads(result.read(32768))["credential"]
        if data.get("credentialId") and not credential:
            raise Failure(403, "Scheduled credential unavailable.")
        return credential
    finally:
        conn.close()


def dispatch(data, token, info, job_node=None):
    if not isinstance(data, dict) or "url" not in data:
        raise Failure(400, "Provide a URL and supported request options.")
    host, _ = target(data["url"])
    if job_node is not None and "action" in data:
        raise Failure(403, "Scheduled runs cannot manage credentials.")
    if "action" in data:
        item = credential_item(data)
        result = vault(token, data["action"], host, item)
        # Never forward a raw RPC response, including on error.
        entries = [{k: row.get(k) for k in ("id", "label", "method", "field", "updatedAt")}
                   for row in result["items"]]
        return json.dumps({"id": result.get("id"), "items": entries}).encode()
    if set(data) - {"url", "method", "headers", "body", "responseFormat", "credentialId"}:
        raise Failure(400, "Provide a URL and supported request options.")
    auth = None
    if job_node is not None:
        auth = scheduled_auth(token,job_node,host,data)
    elif "credentialId" in data:
        auth = vault(token, "use", host, {"id": credential_id(data["credentialId"])})
    try:
        payload = extract(data["url"], data.get("method", "GET"), data.get("headers"),
                          data.get("body"), info, data.get("responseFormat", "json"), auth)
    finally:
        if auth:
            # Provider-supplied diagnostics can echo request credentials.
            mime = info.get("Content-Type", "").split(";")[0].lower()
            for key in list(info):
                if key not in ("Status", "Redirects", "Attachment"):
                    del info[key]
            if mime in ("application/json", "text/csv", "text/tab-separated-values", "application/vnd.ms-excel",
                        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"):
                info["Content-Type"] = mime
    if auth:
        secret = auth["value"]
        markers = [secret, quote_plus(secret), quote(secret, safe=""), json.dumps(secret)[1:-1]]
        if auth["method"] == "basic":
            markers.append(base64.b64decode(secret).decode().split(":", 1)[1])
        if any(marker.encode() in payload for marker in markers):
            raise Failure(502, "Provider response contains credential data and was withheld.")
    return payload


def extract(url, method="GET", fields=None, body=None, info=None, response_format="json", auth=None):
    headers, content = request_options(method, {} if fields is None else fields, body)
    if response_format not in ("json","auto","csv","tsv","excel"):
        raise Failure(400, "Choose a supported response format.")
    if response_format != "json" and not any(k.lower() == "accept" for k in (fields or {})):
        headers["Accept"] = "*/*"
    if info is None:
        info = {}
    deadline = time.monotonic() + 18
    origin, _ = target(url)
    for hop in range(4):
        host, path = target(url)
        if host != origin:
            raise Failure(502, f"HTTP {status} redirect to {host} blocked. Check provider availability or supply its direct API URL.")
        if auth:
            path = apply_auth(path, headers, auth)
        conn = PinnedConnection(host, timeout=6)
        try:
            conn.request(method, path, body=content, headers=headers)
            result = conn.getresponse()
            status = result.status
            info.clear()
            info.update(Status=status, Redirects=hop)
            for key in ("Content-Type", "Last-Modified", "Retry-After", "ETag"):
                field = result.getheader(key)
                if isinstance(field, str) and re.fullmatch(r"[ -~]{1,256}", field):
                    info[key] = field
            if status in (301, 302, 303, 307, 308) and result.getheader("Location"):
                if auth:
                    raise Failure(502, "Authenticated requests require a direct endpoint. Redirect blocked.")
                if method != "GET":
                    raise Failure(502, f"HTTP {status}. POST redirects require a direct endpoint.")
                url = urljoin(url, result.getheader("Location"))
                continue
            if auth and status in (401, 403):
                raise Failure(502, f"Provider returned HTTP {status}. Check the credential and its permissions.")
            if not 200 <= status < 300:
                raise Failure(502, f"Provider returned HTTP {status}. Check the endpoint or retry later.")
            if result.length is not None and result.length > LIMIT:
                raise Failure(413, "Response exceeds 4.5 MB.")
            body = bytearray()
            while True:
                if time.monotonic() >= deadline:
                    raise TimeoutError()
                chunk = result.read1(65536)
                if not chunk:
                    break
                body.extend(chunk)
                if len(body) > LIMIT:
                    raise Failure(413, "Response exceeds 4.5 MB.")
            if response_format != "json":
                file = file_response(body, info, url, result.getheader("Content-Disposition"), response_format)
                if file is not None:
                    return file
            try:
                value = json.loads(body.decode("utf-8-sig"), parse_constant=lambda x: float("nan"))
                if not isinstance(value, (dict, list)):
                    raise ValueError()
                encoded = json.dumps(value, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode()
            except (ValueError, RecursionError):
                raise Failure(502, f"HTTP {status}. Expected JSON records. Check the provider URL.")
            if len(encoded) > LIMIT:
                raise Failure(413, "Response exceeds 4.5 MB.")
            return encoded
        finally:
            conn.close()
    raise Failure(502, "Too many redirects. Supply the final API URL.")


class handler(BaseHTTPRequestHandler):
    def do_POST(self):
        started = time.monotonic()
        info = {}
        try:
            if self.headers.get_content_type() != "application/json":
                raise Failure(415, "Expected JSON.")
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= 16384:
                raise Failure(413, "Check request size.")
            token = self.headers.get("Authorization", "")
            job_node = self.headers.get("X-ETL-Step")
            if job_node is None:
                authenticate(token)
            data = json.loads(self.rfile.read(length))
            payload, code = dispatch(data, token, info, job_node), 200
        except Exception as exc:
            code, message = 502, "Could not reach the API service."
            if isinstance(exc, Failure):
                code, message = exc.code, str(exc)
            elif isinstance(exc, TimeoutError):
                code, message = 504, "Connection timed out."
            elif isinstance(exc, socket.gaierror):
                message = "Could not resolve the host name."
            elif isinstance(exc, ssl.SSLError):
                message = "Could not verify the secure connection."
            elif isinstance(exc, ValueError):
                code, message = 400, "Invalid request."
            payload = json.dumps({"error": message}).encode()
        self.send_response(code)
        if code == 200 and info.get("Attachment"):
            self.send_header("Content-Type", "application/octet-stream")
            self.send_header("Content-Disposition", 'attachment; filename="download.bin"')
            self.send_header("X-Content-Type-Options", "nosniff")
        else:
            self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "private, no-store")
        self.send_header("Content-Length", str(len(payload)))
        info["Duration"] = int((time.monotonic() - started) * 1000)
        for key, value in info.items():
            self.send_header("X-ETL-" + key, str(value))
        self.end_headers()
        self.wfile.write(payload)
