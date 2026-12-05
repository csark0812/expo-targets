#!/usr/bin/env python3
"""Check a built .appex Info.plist for keys installd rejects.

Usage: check-appex-plist.py <path/to/Target.appex>

ExtensionKit extensions (EXAppExtensionAttributes) must not carry an
NSExtension dict; installd refuses, for example, a Background Assets
downloader that sets NSExtensionPrincipalClass or NSExtensionMainStoryboard.
Classic app extensions need NSExtensionPointIdentifier.
"""
import plistlib
import sys
from pathlib import Path

appex = Path(sys.argv[1])
info = plistlib.loads((appex / "Info.plist").read_bytes())
name = appex.name
errors = []

ex = info.get("EXAppExtensionAttributes")
ns = info.get("NSExtension")
if ex is not None:
    if not ex.get("EXExtensionPointIdentifier"):
        errors.append("EXAppExtensionAttributes has no EXExtensionPointIdentifier")
    if ns is not None:
        errors.append(
            "ExtensionKit appex also sets NSExtension (%s)" % ", ".join(sorted(ns))
        )
elif not (ns or {}).get("NSExtensionPointIdentifier"):
    errors.append("no NSExtensionPointIdentifier or EXAppExtensionAttributes")

for key in ("CFBundleIdentifier", "CFBundleExecutable", "CFBundleVersion"):
    value = info.get(key)
    if not value or "$(" in str(value):
        errors.append("%s is missing or unexpanded: %r" % (key, value))

if errors:
    for error in errors:
        print("::error::%s: %s" % (name, error))
    sys.exit(1)
point = (ex or {}).get("EXExtensionPointIdentifier") or ns["NSExtensionPointIdentifier"]
print("%s: Info.plist OK (%s)" % (name, point))
