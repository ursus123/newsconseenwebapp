import unittest
from unittest.mock import patch, Mock
from api import etl


class ExtractionTests(unittest.TestCase):
    def test_access(self):
        with self.assertRaises(etl.Failure) as ctx:
            etl.authenticate("")
        self.assertEqual(ctx.exception.code, 401)

    @patch.dict("os.environ", VITE_SUPABASE_URL="https://example.org", VITE_SUPABASE_ANON_KEY="test")
    @patch("api.etl.http.client.HTTPSConnection")
    def test_staff_denied(self, connection):
        response = connection.return_value.getresponse.return_value
        response.status = 200
        response.read.side_effect = [b'{"id":"abc"}', b'[{"company_id":"abc","role":"staff"}]']
        with self.assertRaises(etl.Failure) as ctx:
            etl.authenticate("Bearer " + "a"*50)
        self.assertEqual(ctx.exception.code, 403)

    def test_invalid_urls(self):
        for url in ("http://example.org", "https://x@example.org", "https://example.org:8000", "https://localhost"):
            with self.assertRaises(etl.Failure):
                etl.target(url)

    @patch("api.etl.socket.getaddrinfo")
    def test_private_addresses(self, lookup):
        lookup.return_value = [(None, None, None, None, (ip,443)) for ip in ("8.8.8.8","127.0.0.1")]
        with self.assertRaises(etl.Failure):
            etl.resolve("example.org")

    @patch("api.etl.PinnedConnection")
    def test_redirect(self, connection):
        response = connection.return_value.getresponse.return_value
        response.status = 301
        response.getheader.return_value = "https://support.dataverse.harvard.edu/status"
        with self.assertRaisesRegex(etl.Failure, "301 redirect to support.dataverse.harvard.edu"):
            etl.extract("https://dataverse.harvard.edu/api")
        self.assertEqual(connection.call_count, 1)

    @patch("api.etl.PinnedConnection")
    def test_success(self, connection):
        redirect = Mock(status=302)
        redirect.getheader.return_value = "/latest"
        result = Mock(status=200,length=None)
        result.read1.side_effect = [b'{"items":[1]}',b'']
        connection.return_value.getresponse.side_effect = [redirect,result]
        self.assertEqual(etl.extract("https://example.org/test"),b'{"items":[1]}')
        call = connection.return_value.request.call_args
        self.assertEqual(call.args, ("GET","/latest"))
        self.assertEqual(set(call.kwargs["headers"]), {"Accept","User-Agent"})

    @patch("api.etl.PinnedConnection")
    def test_errors(self, connection):
        result = connection.return_value.getresponse.return_value
        result.status, result.length = 200, None
        result.read1.side_effect = [b"<html>",b""]
        with self.assertRaisesRegex(etl.Failure, "Expected JSON"):
            etl.extract("https://example.org")
        result.length = etl.LIMIT+1
        with self.assertRaisesRegex(etl.Failure, "4.5 MB"):
            etl.extract("https://example.org")

    @patch("api.etl.PinnedConnection")
    def test_post(self, connection):
        info = {}
        result = Mock(status=201, length=None)
        result.getheader.side_effect = lambda h: "application/json" if h == "Content-Type" else None
        result.read1.side_effect = [b'{"data":[]}', b'']
        connection.return_value.getresponse.return_value = result
        etl.extract("https://example.org", "POST", {"X-Api-Version": "1"}, {"q": "ok"}, info)
        call = connection.return_value.request.call_args
        self.assertEqual(call.args[0], "POST")
        self.assertEqual(call.kwargs["headers"]["X-Api-Version"], "1")
        self.assertEqual(info["Status"], 201)
        self.assertEqual(info["Content-Type"], "application/json")
        result.status = 307
        result.getheader.side_effect = lambda h: "/other" if h == "Location" else None
        with self.assertRaisesRegex(etl.Failure, "POST redirects"):
            etl.extract("https://example.org", "POST", {}, {})

    def test_header_limits(self):
        for key in ("X-API-Key", "X-Forwarded-Host", "Authorization", "Cookie", "Host"):
            with self.assertRaises(etl.Failure):
                etl.request_options("GET", {key: "value"}, None)
        with self.assertRaises(etl.Failure):
            etl.request_options("GET", {"Accept": "a\r\nb"}, None)
        with self.assertRaises(etl.Failure):
            etl.request_options("DELETE", {}, None)

    @patch("api.etl.PinnedConnection")
    def test_download(self, connection):
        info = {}
        result = Mock(status=200, length=None)
        result.getheader.side_effect = lambda k: {"Content-Type": "text/csv", "Content-Disposition": 'attachment; filename="official.csv"'}.get(k)
        result.read1.side_effect = [b"city,n\nA,1", b""]
        connection.return_value.getresponse.return_value = result
        self.assertEqual(etl.extract("https://example.org/x", info=info, response_format="auto"), b"city,n\nA,1")
        self.assertEqual(info["Filename"], "official.csv")
        self.assertEqual(info["Attachment"], "1")
        self.assertEqual(connection.return_value.request.call_args.kwargs["headers"]["Accept"], "*/*")

    def test_format_validation(self):
        self.assertIsNone(etl.file_response(b'{"data":[]}', {}, "https://example.org/x", None, "auto"))
        for content in (b"<html>", b"", b"x\x00z", b'{"error":1}'):
            with self.assertRaises(etl.Failure):
                etl.file_response(content, {}, "https://example.org/x", None, "csv")
        with self.assertRaises(etl.Failure):
            etl.extract("https://example.org",response_format="unknown")
