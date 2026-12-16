"""Vercel serverless entry point: serves the Django API.

vercel.json rewrites /api/* here; Django still sees the original request path, so its URL routes
(core/urls.py, mounted at "api/") work unchanged.
"""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "backend"))
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")

from config.wsgi import application  # noqa: E402

app = application  # Vercel looks for `app`
