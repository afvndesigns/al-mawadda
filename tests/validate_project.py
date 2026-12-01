#!/usr/bin/env python3
"""
Automated verification suite for the Al Mawadda project:
1. File structure & required assets check
2. PNG/ICO/JPG/SVG/manifest format & dimension validation
3. HTML metadata, favicon links, accessibility & security checks
4. Node.js unit & integration tests for gas/Code.gs business logic
   (valid submission, invalid mobile numbers, future DOB, duplicate detection,
    unique ID generation, formula-injection sanitization, doGet safety, testMode)
"""

import json
import os
import re
import struct
import subprocess
import sys
from bs4 import BeautifulSoup

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def png_dimensions(path):
    with open(path, "rb") as f:
        sig = f.read(8)
        assert sig == b"\x89PNG\r\n\x1a\n", f"Invalid PNG signature: {path}"
        length, tag = struct.unpack(">I4s", f.read(8))
        assert tag == b"IHDR", f"Missing IHDR in {path}"
        w, h = struct.unpack(">II", f.read(8))
        return w, h


def check_files_and_assets():
    required = [
        "index.html",
        "preview.jpg",
        "favicon.ico",
        "favicon.svg",
        "favicon-16x16.png",
        "favicon-32x32.png",
        "apple-touch-icon.png",
        "manifest.webmanifest",
        "assets/al-mawadda-logo.svg",
        "assets/icon-192.png",
        "assets/icon-512.png",
        "gas/Code.gs",
        "gas/Index.html",
        "gas/appsscript.json",
        ".clasp.json",
        ".gitignore",
        "README.md",
    ]
    for rel in required:
        full = os.path.join(ROOT, rel)
        assert os.path.isfile(full), f"Missing required file: {rel}"

    assert png_dimensions(os.path.join(ROOT, "favicon-16x16.png")) == (16, 16)
    assert png_dimensions(os.path.join(ROOT, "favicon-32x32.png")) == (32, 32)
    assert png_dimensions(os.path.join(ROOT, "apple-touch-icon.png")) == (180, 180)
    assert png_dimensions(os.path.join(ROOT, "assets/icon-192.png")) == (192, 192)
    assert png_dimensions(os.path.join(ROOT, "assets/icon-512.png")) == (512, 512)

    with open(os.path.join(ROOT, "favicon.ico"), "rb") as f:
        ico_hdr = struct.unpack("<HHH", f.read(6))
        assert ico_hdr == (0, 1, 2), f"Unexpected ICO header: {ico_hdr}"

    manifest = json.load(open(os.path.join(ROOT, "manifest.webmanifest"), encoding="utf-8"))
    assert manifest["theme_color"] == "#103B30"
    assert len(manifest["icons"]) >= 2

    clasp_cfg = json.load(open(os.path.join(ROOT, ".clasp.json"), encoding="utf-8"))
    assert clasp_cfg["scriptId"] == "1FEbnIsXjCfopd4COI6zi_hC6rRET2mpUH03BvIRr5BGifCHIUtQSjl-p"
    assert clasp_cfg["rootDir"] == "gas"
    print("[PASS] Required files, favicons, manifest, and .clasp.json verified.")


def check_html_metadata_and_forms():
    # Check GitHub Pages index.html
    with open(os.path.join(ROOT, "index.html"), encoding="utf-8") as f:
        portal_html = f.read()
    soup = BeautifulSoup(portal_html, "lxml")

    assert soup.html.get("lang") == "ml"
    assert soup.title and "അൽ മവദ്ദ" in soup.title.string
    metas = {
        (m.get("name") or m.get("property")): m.get("content")
        for m in soup.find_all("meta")
        if (m.get("name") or m.get("property"))
    }
    for key in [
        "description",
        "robots",
        "theme-color",
        "og:type",
        "og:url",
        "og:title",
        "og:description",
        "og:image",
        "og:image:width",
        "og:image:height",
        "twitter:card",
    ]:
        assert key in metas and metas[key], f"Missing meta tag in index.html: {key}"

    assert "afvndesigns.github.io/al-mawadda/preview.jpg" in metas["og:image"]
    assert metas["og:image:width"] == "1230"
    assert metas["og:image:height"] == "644"
    assert soup.find("link", rel="canonical")
    assert soup.find("link", rel="manifest")
    assert soup.find("link", rel="apple-touch-icon")
    assert soup.find("link", rel="icon", type="image/svg+xml")

    cta = soup.find("a", id="openForm")
    assert cta and "AKfycbzo-N5H5yOTxhlWlAeX6s80A0nrK4Tcbz8hWpPdfpaq372j89CQiyw-eaxUt6cnh15D/exec" in cta["href"]

    # Check Apps Script gas/Index.html
    with open(os.path.join(ROOT, "gas/Index.html"), encoding="utf-8") as f:
        gas_html = f.read()
    gsoup = BeautifulSoup(gas_html, "lxml")
    for field_id in ["name", "dob", "contactNumber", "whatsappNumber", "place"]:
        inp = gsoup.find("input", id=field_id)
        lbl = gsoup.find("label", attrs={"for": field_id})
        assert inp is not None, f"Missing input #{field_id}"
        assert lbl is not None, f"Missing accessible label for #{field_id}"
    assert gsoup.find("input", id="sameAsContact") is not None
    assert "google.script.run" in gas_html
    assert "registerParticipant" in gas_html
    print("[PASS] HTML semantics, Open Graph metadata, favicons, and 5 form fields verified.")


def check_no_secrets():
    secret_patterns = [
        r"gho_[A-Za-z0-9_]{20,}",
        r"ghp_[A-Za-z0-9_]{20,}",
        r"AIza[0-9A-Za-z\-_]{30,}",
        r"ya29\.[0-9A-Za-z\-_]+",
        r"-----BEGIN (RSA |EC |)PRIVATE KEY-----",
    ]
    for dirpath, dirnames, filenames in os.walk(ROOT):
        dirnames[:] = [d for d in dirnames if d != ".git"]
        for fname in filenames:
            if fname.endswith((".png", ".jpg", ".ico")):
                continue
            fpath = os.path.join(dirpath, fname)
            content = open(fpath, encoding="utf-8", errors="ignore").read()
            for pat in secret_patterns:
                assert not re.search(pat, content), f"Potential secret found in {fpath}"
    print("[PASS] No secrets or credentials found in repository.")


def check_gas_logic_with_node():
    node_test = r"""
const fs = require('fs');
const vm = require('vm');
const assert = require('assert');

const code = fs.readFileSync(process.argv[1], 'utf8');

// Mock Google Apps Script environment
const sheetsStore = {};
function makeSheet(name) {
  const rows = [];
  return {
    getName: () => name,
    getLastRow: () => rows.length,
    getLastColumn: () => (rows.length ? rows[0].length : 0),
    appendRow: (r) => { rows.push(r.slice()); },
    getRange: (r, c, nr = 1, nc = 1) => ({
      getValues: () => {
        const out = [];
        for (let i = 0; i < nr; i++) {
          const row = rows[r - 1 + i] || [];
          const slice = [];
          for (let j = 0; j < nc; j++) {
            slice.push(row[c - 1 + j] !== undefined ? row[c - 1 + j] : '');
          }
          out.push(slice);
        }
        return out;
      },
      setValue: (val) => {
        while (rows.length < r) rows.push([]);
        while (rows[r - 1].length < c) rows[r - 1].push('');
        rows[r - 1][c - 1] = val;
        return { setFontWeight: () => {} };
      },
      setFontWeight: () => {}
    }),
    _rows: rows
  };
}

sheetsStore['Registrations'] = makeSheet('Registrations');

const addedMetaTags = [];
const sandbox = {
  console,
  Date,
  Math,
  JSON,
  Utilities: {
    formatDate: (d, tz, fmt) => {
      if (fmt === 'yyyy-MM-dd') return '2026-12-01';
      return '2026-12-01 09:00:00';
    }
  },
  LockService: {
    getScriptLock: () => ({
      waitLock: () => {},
      releaseLock: () => {}
    })
  },
  SpreadsheetApp: {
    openById: (id) => {
      assert.strictEqual(id, '1u0F4xXS4TkYyeTXXJ0p8O0xR5DFayKPZhsRWJSQIQoA');
      return {
        getSheetByName: (n) => sheetsStore[n] || null,
        getSheets: () => Object.values(sheetsStore),
        insertSheet: (n) => {
          sheetsStore[n] = makeSheet(n);
          return sheetsStore[n];
        }
      };
    },
    flush: () => {}
  },
  HtmlService: {
    XFrameOptionsMode: { DEFAULT: 'DEFAULT' },
    createHtmlOutputFromFile: (file) => {
      const obj = {
        setTitle: () => obj,
        addMetaTag: (name, content) => {
          assert.strictEqual(name, 'viewport', 'Only viewport meta tag is safe in Apps Script');
          addedMetaTags.push([name, content]);
          return obj;
        },
        setXFrameOptionsMode: () => obj,
        setFaviconUrl: () => obj
      };
      return obj;
    }
  },
  ContentService: {
    MimeType: { JSON: 'JSON' },
    createTextOutput: (txt) => ({ setMimeType: () => txt })
  }
};

vm.runInNewContext(code, sandbox);

// 1. doGet must succeed and only use allowed meta tags
sandbox.doGet();
assert.strictEqual(addedMetaTags.length, 1);

// 2. Reject invalid Indian mobile numbers
let res = sandbox.registerParticipant({
  name: 'Test User',
  dob: '2000-05-10',
  contactNumber: '1234567890',
  whatsappNumber: '9876543210',
  place: 'Kolappa',
  testMode: true
});
assert.strictEqual(res.ok, false);
assert.ok(res.fieldErrors.contactNumber);

// 3. Reject future DOB
res = sandbox.registerParticipant({
  name: 'Test User',
  dob: '2027-01-01',
  contactNumber: '9876543210',
  whatsappNumber: '9876543210',
  place: 'Kolappa',
  testMode: true
});
assert.strictEqual(res.ok, false);
assert.ok(res.fieldErrors.dob);

// 4. Dry-run validation succeeds without writing to sheets
res = sandbox.registerParticipant({
  name: 'Ahammed Test',
  dob: '1999-04-15',
  contactNumber: '+91 98765 43210',
  whatsappNumber: '09876543210',
  place: 'Kolappa',
  dryRun: true
});
assert.strictEqual(res.ok, true);
assert.strictEqual(res.dryRun, true);
assert.strictEqual(sheetsStore['Registrations'].getLastRow(), 0);

// 5. testMode writes to Test_Registrations (leaving production Registrations untouched), generates unique ID, sanitizes formula injection
res = sandbox.registerParticipant({
  name: '=HYPERLINK("http://evil")',
  dob: '1998-08-20',
  contactNumber: '9876543210',
  whatsappNumber: '9876543210',
  place: 'Wayanad',
  testMode: true
});
assert.strictEqual(res.ok, true);
assert.strictEqual(res.registrationId, 'AMW-2026-0001');
assert.strictEqual(sheetsStore['Registrations'].getLastRow(), 0);
assert.strictEqual(sheetsStore['Test_Registrations'].getLastRow(), 2);
assert.ok(sheetsStore['Test_Registrations']._rows[1][2].startsWith("'="));

// 6. Duplicate contact number rejected
res = sandbox.registerParticipant({
  name: 'Another Person',
  dob: '1999-01-01',
  contactNumber: '9876543210',
  whatsappNumber: '9876543210',
  place: 'Kolappa',
  testMode: true
});
assert.strictEqual(res.ok, false);
assert.strictEqual(res.duplicate, true);
assert.strictEqual(res.existingId, 'AMW-2026-0001');

console.log('[PASS] All Apps Script backend logic tests passed.');
"""
    proc = subprocess.run(
        ["node", "-e", node_test, os.path.join(ROOT, "gas/Code.gs")],
        capture_output=True,
        text=True,
        check=True,
    )
    print(proc.stdout.strip())


if __name__ == "__main__":
    check_files_and_assets()
    check_html_metadata_and_forms()
    check_no_secrets()
    check_gas_logic_with_node()
    print("ALL LOCAL VERIFICATION CHECKS PASSED.")
