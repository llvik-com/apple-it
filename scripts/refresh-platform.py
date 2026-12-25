"""Extract OS and field rules from the pinned apple/device-management checkout.
Usage: python3 scripts/refresh-platform.py /path/to/device-management (PyYAML 6).
No network access. The two SDKs use the same reviewed snapshot.
"""
import json
import re
import sys
from pathlib import Path

import yaml

root = Path(__file__).resolve().parents[1] / "spec"
source = Path(sys.argv[1])
types = json.loads((root / "types.json").read_text())
platforms = json.loads((root / "enrollment.json").read_text())
kinds = {
    "command": ("mdm/commands", "requesttype", types["mdm"]["commands"]),
    "checkIn": ("mdm/checkin", "requesttype", types["mdm"]["checkIns"]),
    "payload": ("mdm/profiles", "payloadtype", types["profiles"]["payloadTypes"]),
    "declaration": ("declarative/declarations", "declarationtype", types["ddm"]["declarationTypes"]),
    "status": ("declarative/status", "statusitemtype", types["ddm"]["statusItems"]),
}
rights = {
    None: 0, "None": 0, "n/a": 0, "Special Case": 0,
    "AllowInspection": 1, "AllowInstallationRemoval": 2,
    "AllowPasscodeRemovalAndLock": 4, "DeviceLockAndRemovePasscode": 4,
    "AllowDeviceErase": 8, "AllowQueryDeviceInformation": 16,
    "AllowQueryNetworkInformation": 32, "AllowProvisioningInspection": 64,
    "AllowProvisioningInstallationRemoval": 128, "QueryInstalledApps": 256,
    "AllowQueryApplications": 256, "AllowQueryRestrictions": 512,
    "AllowQuerySecurity": 1024, "AllowSettings": 2048, "AllowAppInstallation": 4096,
}
catalog = {kind: {} for kind in [*kinds, "query", "setting"]}
# Index zero means unsupported. Intern equal rules across payloads and overrides.
rules = [None]
index = {}


def merge(base, changes):
    result = base.copy()
    for key, val in changes.items():
        if isinstance(val, dict):
            result[key] = merge(base.get(key, {}), val)
        elif key != "introduced" or val != "all":
            result[key] = val
    return result


def version(value):
    if not re.fullmatch(r"\d+(\.\d+){0,2}", value):
        raise ValueError(value)
    return tuple(map(int, value.split(".")))


def rule(os, raw):
    if not raw or raw.get("introduced") == "n/a":
        return 0
    minimum = raw["introduced"]
    shared = raw.get("sharedipad", {})
    mode = shared.get("mode", "allowed")
    if mode == "required" and os != "iPadOS":
        return 0
    if os == "iPadOS" and version(minimum) < (13, 1):
        minimum = "13.1"
    for key in ("deprecated", "removed"):
        if key in raw:
            version(raw[key])
    if "removed" in raw and version(minimum) >= version(raw["removed"]):
        return 0
    result = {"minimum": minimum}
    for key in ("deprecated", "removed", "supervised", "multiple"):
        if key in raw:
            result[key] = raw[key]
    if raw.get("requiresdep"):
        result["automated"] = True
    if raw.get("userapprovedmdm"):
        result["userApproved"] = True
    if "allowmanualinstall" in raw:
        result["manualInstall"] = raw["allowmanualinstall"]
    mask = rights[raw.get("accessrights")]
    if mask:
        result["accessRights"] = mask
    if "userenrollment" in raw:
        result["userEnrollment"] = raw["userenrollment"]["mode"]
    if "allowed-enrollments" in raw:
        result["enrollments"] = raw["allowed-enrollments"]
    if "allowed-scopes" in raw:
        result["channels"] = ["device" if s == "system" else s for s in raw["allowed-scopes"]]
    else:
        result["channels"] = [c for c in ("device", "user")
                              if raw.get(c + "channel", c == "device")]
    if os == "iPadOS":
        if mode == "required":
            result["sharedOnly"] = True
        if mode in ("forbidden", "ignored"):
            result["sharedChannels"] = []
        elif "allowed-scopes" in shared:
            result["sharedChannels"] = ["device" if s == "system" else s for s in shared["allowed-scopes"]]
        else:
            result["sharedChannels"] = [c for c in ("device", "user")
                                        if shared.get(c + "channel", True)]
    signature = json.dumps(result, sort_keys=True)
    if signature not in index:
        index[signature] = len(rules)
        rules.append(result)
    return index[signature]


def availability(os, overrides, parent=None):
    # Apple's iOS schemas cover iPadOS too. Merge key-specific exceptions.
    key = "iOS" if os == "iPadOS" else os
    raw = overrides.get(key, {})
    if parent is None:
        return raw
    if not parent or parent.get("introduced") == "n/a":
        return {}
    return merge(parent, raw)


def entry(kind, name, support, fields):
    if name == "com.apple.configuration.watch.enrollment":
        support = {**support, "iPadOS": {"introduced": "n/a"}}
    by_os = {os: support.get(os, availability(os, support)) for os in platforms}
    base = {os: rule(os, r) for os, r in by_os.items()}
    out = {"platforms": {k: v for k, v in base.items() if v}, "fields": {}}
    for f in fields:
        field = {"type": f["type"].strip("<>")}
        if f.get("presence") == "required":
            field["required"] = True
        if f.get("rangelist"):
            field["values"] = f["rangelist"]
        if "range" in f:
            field.update(f["range"])
        overrides = {}
        for os, parent in by_os.items():
            if base[os]:
                item = rule(os, availability(os, f.get("supportedOS", {}), parent))
                if item != base[os]:
                    overrides[os] = item
        if overrides:
            field["platforms"] = overrides
        out["fields"][f["key"]] = field
    if name == "DeviceInformation":
        for query in fields[0]["subkeys"][0]["subkeys"]:
            add_child("query", query, support)
    if name == "Settings":
        for setting in fields[0]["subkeys"]:
            add_child("setting", setting, support)
    if name in catalog[kind]:
        raise ValueError("Duplicate identifier " + name)
    catalog[kind][name] = out


def add_child(kind, child, parent):
    support = {os: availability(os, child.get("supportedOS", {}), raw)
               for os, raw in parent.items()}
    # A DeviceInformation query is a name, not a dictionary supplied by the caller.
    fields = child.get("subkeys", []) if kind == "setting" else []
    if kind == "setting" and not any(k["key"] == "Item" for k in fields):
        fields = [*fields, {"key": "Item", "type": "<string>", "presence": "required",
                            "rangelist": [child["key"]]}]
    entry(kind, child["key"], support, fields)


for kind, (directory, key, expected) in kinds.items():
    groups = {}
    for file in sorted((source / directory).rglob("*.yaml")):
        doc = yaml.load(file.read_text(), Loader=getattr(yaml, "CSafeLoader", yaml.SafeLoader))
        payload = doc.get("payload", {})
        name = payload.get(key)
        if name in expected["values"]:
            groups.setdefault(name, []).append((file.name, payload["supportedOS"], doc.get("payloadkeys", [])))
    if sorted(groups) != sorted(expected["values"]):
        raise ValueError("Refresh the identifier catalog first for " + kind)
    for name, variants in sorted(groups.items()):
        filename, support, keys = variants[0]
        if len(variants) > 1:
            if name not in {"com.apple.MCX", "com.apple.extensiblesso"}:
                raise ValueError("Review variants for " + name)
            # Merge MCX sub-profiles and the additional Kerberos SSO keys.
            # Do not impose Kerberos-specific required keys on generic SSO.
            variants.sort(key=lambda v: ("(" in v[0], v[0]))
            support = variants[0][1]
            if name == "com.apple.MCX":
                support = merge(support, {"macOS": {"introduced": "10.7", "userchannel": True}})
                support["macOS"].pop("multiple", None)
            combined = {}
            for filename, sub, fields in variants:
                for field in fields:
                    f = field.copy()
                    if name == "com.apple.MCX":
                        f["supportedOS"] = merge(sub, f.get("supportedOS", {}))
                    elif "(" in filename:
                        f["presence"] = "optional"
                    combined.setdefault(f["key"], f)
            keys = list(combined.values())
        entry(kind, name, support, keys)

# Keep one line per rule or identifier to make catalog changes reviewable.
def compact(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


lines = ["{", '  "rules": [', ",\n".join("    " + compact(r) for r in rules), "  ],", '  "catalog": {']
for kind, entries in catalog.items():
    lines.extend(['    "' + kind + '": {', ",\n".join(
        "      " + compact(name) + ": " + compact(item) for name, item in sorted(entries.items())), "    },"])
lines[-1] = "    }"
(root / "platform.json").write_text("\n".join(lines + ["  }", "}", ""]))
print({kind: len(items) for kind, items in catalog.items()}, len(rules) - 1, "rules")
