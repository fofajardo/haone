#!/usr/bin/env python3
"""
Convert Google Sheets CSV exports to Supabase SQL (up to date with normalized schema).

Usage:
  python3 supabase/sheets_to_sql.py --csv-dir /path/to/csvs --output migration.sql
"""

import argparse
import csv
import glob
import json
import os
import re
import sys
import uuid
from datetime import datetime
from typing import overload

# Legacy fake system user identifiers that now map to resident_id = NULL
LEGACY_SYSTEM_USER_REFS = {
    "_funds",
    "_imported",
    "_dummy",
    "65eb6240-8200-48dd-a1b9-01c5994c77d7",
    "45ee82f7-103f-4607-80b8-6377a76441b7",
    "62383fc4-ce56-407e-adb0-962f0c77a132",
}

DEFAULT_FUND_ACCOUNTS = [
    ("CASH", "Cash", "Cash", 0),
    ("GCASH", "G-Xchange / GCash", "GCash", 1),
    ("MAYA", "Maya Philippines, Inc. / Maya Wallet", "Maya", 2),
]

DEFAULT_FEE_CODES = [
    ("Water Fee", "Water", "#06b6d4", True, True, 0),
    ("Association Fee", "Association", "#3b82f6", True, True, 1),
    ("Miscellaneous", "Misc", "#f59e0b", False, False, 2),
]

REFERENCE_TERMS_SQL = """-- ── terms (reference) ──────────────────────────────────────
INSERT INTO public.terms (term_id, term, ay, term_type, start_date, end_date, is_active) VALUES
  (1302, 'Second Semester', '2030-2031', 'Semestral', NULL, NULL, false),
  (1303, 'Mid-Year Term 2031', '2030-2031', 'Semestral', NULL, NULL, false),
  (1301, 'First Semester', '2030-2031', 'Semestral', NULL, NULL, false),
  (1292, 'Second Semester', '2029-2030', 'Semestral', NULL, NULL, false),
  (1291, 'First Semester', '2029-2030', 'Semestral', NULL, NULL, false),
  (1293, 'Mid-Year Term 2030', '2029-2030', 'Semestral', NULL, NULL, false),
  (1281, 'First Semester', '2028-2029', 'Semestral', NULL, NULL, false),
  (1282, 'Second Semester', '2028-2029', 'Semestral', NULL, NULL, false),
  (1283, 'Mid-Year Term 2029', '2028-2029', 'Semestral', NULL, NULL, false),
  (1272, 'Second Semester', '2027-2028', 'Semestral', NULL, NULL, false),
  (1271, 'First Semester', '2027-2028', 'Semestral', NULL, NULL, false),
  (1273, 'Mid-Year Term 2028', '2027-2028', 'Semestral', NULL, NULL, false),
  (1263, 'Mid-Year Term 2027', '2026-2027', 'Semestral', NULL, NULL, false),
  (1262, 'Second Semester', '2026-2027', 'Semestral', '2026-12-15', '2027-05-29', false),
  (1261, 'First Semester', '2026-2027', 'Semestral', '2026-07-21', '2026-12-14', true),
  (1253, 'Mid-Year Term 2026', '2025-2026', 'Semestral', '2026-06-01', '2026-07-20', false),
  (1252, 'Second Semester', '2025-2026', 'Semestral', '2025-12-20', '2026-05-29', false),
  (1251, 'First Semester', '2025-2026', 'Semestral', '2025-07-29', '2025-12-19', false),
  (1241, 'First Semester', '2024-2025', 'Semestral', NULL, NULL, false),
  (1242, 'Second Semester', '2024-2025', 'Semestral', '2025-02-01', '2025-06-08', false),
  (1243, 'Mid-Year Term 2025', '2024-2025', 'Semestral', '2025-06-09', '2025-07-28', false),
  (1231, 'First Semester', '2023-2024', 'Semestral', NULL, NULL, false),
  (1233, 'Midyear', '2023-2024', NULL, NULL, NULL, false),
  (1232, 'Second Semester', '2023-2024', 'Semestral', NULL, NULL, false),
  (1222, 'Second Semester', '2022-2023', 'Semestral', NULL, NULL, false),
  (1221, 'First Semester', '2022-2023', 'Semestral', NULL, NULL, false),
  (1223, 'Midyear', '2022-2023', NULL, NULL, NULL, false),
  (1211, 'First Semester', '2021-2022', 'Semestral', NULL, NULL, false),
  (1212, 'Second Semester', '2021-2022', 'Semestral', NULL, NULL, false),
  (1213, 'Mid-Year Term 2022', '2021-2022', 'Semestral', NULL, NULL, false),
  (1201, 'First Semester', '2020-2021', 'Semestral', NULL, NULL, false),
  (1203, 'Mid-Year Term 2021', '2020-2021', 'Semestral', NULL, NULL, false),
  (1202, 'Second Semester', '2020-2021', 'Semestral', NULL, NULL, false),
  (1192, 'Second Semester', '2019-2020', 'Semestral', NULL, NULL, false),
  (1193, 'Mid-Year Term 2020', '2019-2020', 'Semestral', NULL, NULL, false),
  (1191, 'First Semester', '2019-2020', 'Semestral', NULL, NULL, false),
  (1182, 'Second Semester', '2018-2019', 'Semestral', NULL, NULL, false),
  (1183, 'Mid-Year Term 2019', '2018-2019', 'Semestral', NULL, NULL, false),
  (1181, 'First Semester', '2018-2019', 'Semestral', NULL, NULL, false),
  (1172, 'Second Semester', '2017-2018', 'Semestral', NULL, NULL, false),
  (1171, 'First Semester', '2017-2018', 'Semestral', NULL, NULL, false),
  (1173, 'Mid-Year Term 2018', '2017-2018', 'Semestral', NULL, NULL, false),
  (1161, 'First Semester', '2016-2017', 'Semestral', NULL, NULL, false),
  (1163, 'Mid-Year Term 2017', '2016-2017', 'Semestral', NULL, NULL, false),
  (1162, 'Second Semester', '2016-2017', 'Semestral', NULL, NULL, false),
  (1151, 'First Semester', '2015-2016', 'Semestral', NULL, NULL, false),
  (1152, 'Second Semester', '2015-2016', 'Semestral', NULL, NULL, false),
  (1153, 'Mid-Year Term 2016', '2015-2016', 'Semestral', NULL, NULL, false),
  (1142, 'Second Semester', '2014-2015', 'Semestral', NULL, NULL, false),
  (1143, 'Mid-Year Term 2015', '2014-2015', 'Semestral', NULL, NULL, false),
  (1141, 'First Semester', '2014-2015', 'Semestral', NULL, NULL, false),
  (1131, 'First Semester', '2013-2014', 'Semestral', NULL, NULL, false),
  (1133, 'Summer 2014', '2013-2014', NULL, NULL, NULL, false),
  (1132, 'Second Semester', '2013-2014', 'Semestral', NULL, NULL, false),
  (1121, 'First Semester', '2012-2013', 'Semestral', NULL, NULL, false),
  (1122, 'Second Semester', '2012-2013', 'Semestral', NULL, NULL, false),
  (1123, 'Summer 2013', '2012-2013', NULL, NULL, NULL, false),
  (1112, 'Second Semester', '2011-2012', 'Semestral', NULL, NULL, false),
  (1111, 'First Semester', '2011-2012', 'Semestral', NULL, NULL, false),
  (1113, 'Summer 2012', '2011-2012', NULL, NULL, NULL, false),
  (1102, 'Second Semester', '2010-2011', 'Semestral', NULL, NULL, false),
  (1101, 'First Semester', '2010-2011', 'Semestral', NULL, NULL, false),
  (1103, 'Summer 2011', '2010-2011', NULL, NULL, NULL, false),
  (1091, 'First Semester', '2009-2010', 'Semestral', NULL, NULL, false),
  (1093, 'Summer 2010', '2009-2010', NULL, NULL, NULL, false),
  (1092, 'Second Semester', '2009-2010', 'Semestral', NULL, NULL, false),
  (1081, 'First Semester', '2008-2009', 'Semestral', NULL, NULL, false),
  (1083, 'Summer 2009', '2008-2009', NULL, NULL, NULL, false),
  (1082, 'Second Semester', '2008-2009', 'Semestral', NULL, NULL, false),
  (1071, 'First Semester', '2007-2008', 'Semestral', NULL, NULL, false),
  (1073, 'Summer 2008', '2007-2008', NULL, NULL, NULL, false),
  (1072, 'Second Semester', '2007-2008', 'Semestral', NULL, NULL, false),
  (1061, 'First Semester', '2006-2007', 'Semestral', NULL, NULL, false),
  (1063, 'Summer 2007', '2006-2007', NULL, NULL, NULL, false),
  (1062, 'Second Semester', '2006-2007', 'Semestral', NULL, NULL, false),
  (1053, 'Summer 2006', '2005-2006', NULL, NULL, NULL, false),
  (1051, 'First Semester', '2005-2006', 'Semestral', NULL, NULL, false),
  (1052, 'Second Semester', '2005-2006', 'Semestral', NULL, NULL, false),
  (1041, 'First Semester', '2004-2005', 'Semestral', NULL, NULL, false),
  (1042, 'Second Semester', '2004-2005', 'Semestral', NULL, NULL, false),
  (1043, 'Summer 2005', '2004-2005', NULL, NULL, NULL, false),
  (1033, 'Summer 2004', '2003-2004', NULL, NULL, NULL, false),
  (1032, 'Second Semester', '2003-2004', 'Semestral', NULL, NULL, false),
  (1031, 'First Semester', '2003-2004', 'Semestral', NULL, NULL, false),
  (1022, 'Second Semester', '2002-2003', 'Semestral', NULL, NULL, false),
  (1021, 'First Semester', '2002-2003', 'Semestral', NULL, NULL, false),
  (1023, 'Summer 2003', '2002-2003', NULL, NULL, NULL, false),
  (1013, 'Summer 2002', '2001-2002', NULL, NULL, NULL, false),
  (1012, 'Second Semester', '2001-2002', 'Semestral', NULL, NULL, false),
  (1011, 'First Semester', '2001-2002', 'Semestral', NULL, NULL, false),
  (1002, 'Second Semester', '2000-2001', 'Semestral', NULL, NULL, false),
  (1003, 'Summer 2001', '2000-2001', NULL, NULL, NULL, false),
  (1001, 'First Semester', '2000-2001', 'Semestral', NULL, NULL, false),
  (991, 'First Semester', '1999-2000', 'Semestral', NULL, NULL, false),
  (993, 'Summer 2000', '1999-2000', NULL, NULL, NULL, false),
  (992, 'Second Semester', '1999-2000', 'Semestral', NULL, NULL, false),
  (982, 'Second Semester', '1998-1999', 'Semestral', NULL, NULL, false),
  (981, 'First Semester', '1998-1999', 'Semestral', NULL, NULL, false),
  (983, 'Summer 1999', '1998-1999', NULL, NULL, NULL, false),
  (971, 'First Semester', '1997-1998', 'Semestral', NULL, NULL, false),
  (972, 'Second Semester', '1997-1998', 'Semestral', NULL, NULL, false),
  (973, 'Summer 1998', '1997-1998', NULL, NULL, NULL, false),
  (962, 'Second Semester', '1996-1997', 'Semestral', NULL, NULL, false),
  (961, 'First Semester', '1996-1997', 'Semestral', NULL, NULL, false),
  (963, 'Summer 1997', '1996-1997', NULL, NULL, NULL, false),
  (951, 'First Semester', '1995-1996', 'Semestral', NULL, NULL, false),
  (953, 'Summer 1996', '1995-1996', NULL, NULL, NULL, false),
  (952, 'Second Semester', '1995-1996', 'Semestral', NULL, NULL, false),
  (941, 'First Semester', '1994-1995', 'Semestral', NULL, NULL, false),
  (942, 'Second Semester', '1994-1995', 'Semestral', NULL, NULL, false),
  (943, 'Summer 1995', '1994-1995', NULL, NULL, NULL, false),
  (931, 'First Semester', '1993-1994', 'Semestral', NULL, NULL, false),
  (932, 'Second Semester', '1993-1994', 'Semestral', NULL, NULL, false),
  (921, 'First Semester', '1992-1993', 'Semestral', NULL, NULL, false),
  (922, 'Second Semester', '1992-1993', 'Semestral', NULL, NULL, false),
  (911, 'First Semester', '1991-1992', 'Semestral', NULL, NULL, false),
  (912, 'Second Semester', '1991-1992', 'Semestral', NULL, NULL, false),
  (902, 'Second Semester', '1990-1991', 'Semestral', NULL, NULL, false),
  (901, 'First Semester', '1990-1991', 'Semestral', NULL, NULL, false),
  (891, 'First Semester', '1989-1990', 'Semestral', NULL, NULL, false),
  (892, 'Second Semester', '1989-1990', 'Semestral', NULL, NULL, false),
  (882, 'Second Semester', '1988-1989', 'Semestral', NULL, NULL, false),
  (881, 'First Semester', '1988-1989', 'Semestral', NULL, NULL, false),
  (872, 'Second Semester', '1987-1988', 'Semestral', NULL, NULL, false),
  (871, 'First Semester', '1987-1988', 'Semestral', NULL, NULL, false),
  (862, 'Second Semester', '1986-1987', 'Semestral', NULL, NULL, false),
  (861, 'First Semester', '1986-1987', 'Semestral', NULL, NULL, false),
  (851, 'First Semester', '1985-1986', 'Semestral', NULL, NULL, false),
  (852, 'Second Semester', '1985-1986', 'Semestral', NULL, NULL, false),
  (841, 'First Semester', '1984-1985', 'Semestral', NULL, NULL, false),
  (842, 'Second Semester', '1984-1985', 'Semestral', NULL, NULL, false),
  (831, 'First Semester', '1983-1984', 'Semestral', NULL, NULL, false),
  (832, 'Second Semester', '1983-1984', 'Semestral', NULL, NULL, false),
  (822, 'Second Semester', '1982-1983', 'Semestral', NULL, NULL, false),
  (821, 'First Semester', '1982-1983', 'Semestral', NULL, NULL, false),
  (811, 'First Semester', '1981-1982', 'Semestral', NULL, NULL, false),
  (812, 'Second Semester', '1981-1982', 'Semestral', NULL, NULL, false),
  (801, 'First Semester', '1980-1981', 'Semestral', NULL, NULL, false),
  (802, 'Second Semester', '1980-1981', 'Semestral', NULL, NULL, false),
  (791, 'First Semester', '1979-1980', 'Semestral', NULL, NULL, false),
  (792, 'Second Semester', '1979-1980', 'Semestral', NULL, NULL, false),
  (781, 'First Semester', '1978-1979', 'Semestral', NULL, NULL, false),
  (782, 'Second Semester', '1978-1979', 'Semestral', NULL, NULL, false),
  (772, 'Second Semester', '1977-1978', 'Semestral', NULL, NULL, false),
  (771, 'First Semester', '1977-1978', 'Semestral', NULL, NULL, false),
  (762, 'Second Semester', '1976-1977', 'Semestral', NULL, NULL, false),
  (761, 'First Semester', '1976-1977', 'Semestral', NULL, NULL, false),
  (74, 'First Semester', '1974-1975', 'Semestral', NULL, NULL, false)
ON CONFLICT (term_id) DO NOTHING;
"""


def parse_date(val: str | None) -> str | None:
    """Parse date string into YYYY-MM-DD or None."""
    if not val:
        return None
    val = val.strip()
    if not val or val.lower() in ("null", "none", "n/a", "-"):
        return None

    if re.match(r"^\d{4}-\d{1,2}-\d{1,2}", val):
        parts = val.split("T")[0].split(" ")[0].split("-")
        try:
            return f"{int(parts[0]):04d}-{int(parts[1]):02d}-{int(parts[2]):02d}"
        except (ValueError, IndexError):
            return None

    m = re.match(r"^(\d{1,2})/(\d{1,2})/(\d{4})", val)
    if m:
        month, day, year = int(m.group(1)), int(m.group(2)), int(m.group(3))
        return f"{year:04d}-{month:02d}-{day:02d}"

    m = re.match(r"^(\d{4})/(\d{1,2})/(\d{1,2})", val)
    if m:
        year, month, day = int(m.group(1)), int(m.group(2)), int(m.group(3))
        return f"{year:04d}-{month:02d}-{day:02d}"

    try:
        dt = datetime.fromisoformat(val)
        return dt.strftime("%Y-%m-%d")
    except ValueError:
        return None


def parse_timestamp(val: str | None) -> str | None:
    """Parse timestamp string into ISO timestamp with timezone or None."""
    if not val:
        return None
    val = val.strip()
    if not val or val.lower() in ("null", "none", "n/a", "-"):
        return None

    m = re.match(
        r"^(\d{1,2})/(\d{1,2})/(\d{4})(?:\s+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?", val
    )
    if m:
        month, day, year = int(m.group(1)), int(m.group(2)), int(m.group(3))
        hour = int(m.group(4) or 0)
        minute = int(m.group(5) or 0)
        second = int(m.group(6) or 0)
        return (
            f"{year:04d}-{month:02d}-{day:02d} {hour:02d}:{minute:02d}:{second:02d}+08"
        )

    if re.match(r"^\d{4}-\d{2}-\d{2}", val):
        return val

    return None


@overload
def parse_numeric(val: str | None, default: float) -> float: ...


@overload
def parse_numeric(val: str | None, default: None) -> float | None: ...


@overload
def parse_numeric(val: str | None) -> float: ...


def parse_numeric(val: str | None, default: float | None = 0.0) -> float | None:
    """Parse currency / numeric string."""
    if val is None:
        return default
    val = str(val).strip()
    if not val or val.lower() in ("null", "none", "-", "n/a"):
        return default
    cleaned = re.sub(r"[^\d.-]", "", val)
    if not cleaned or cleaned == "-":
        return default
    try:
        return float(cleaned)
    except ValueError:
        return default


@overload
def parse_int(val: str | None, default: int) -> int: ...


@overload
def parse_int(val: str | None, default: None) -> int | None: ...


@overload
def parse_int(val: str | None) -> int: ...


def parse_int(val: str | None, default: int | None = 0) -> int | None:
    """Parse integer string."""
    num = parse_numeric(val, default=None)
    if num is None:
        return default
    return int(num)


def parse_bool(val: str | None, default: bool = False) -> bool:
    """Parse boolean value."""
    if not val:
        return default
    v = str(val).strip().upper()
    if v in ("TRUE", "1", "YES", "T", "Y"):
        return True
    if v in ("FALSE", "0", "NO", "F", "N"):
        return False
    return default


def parse_tags(val: str | None) -> list[str] | None:
    """Parse colon or comma delimited tag string into list."""
    if not val:
        return None
    val = str(val).strip()
    if not val:
        return None
    delim = ":" if ":" in val else ","
    tags = [t.strip() for t in val.split(delim) if t.strip()]
    return tags if tags else None


def parse_mop_ref_no(val: str | None) -> dict[str, str] | None:
    """
    Parse legacy mop_ref_no string into a keyed dict for JSONB storage.
    Handles ';', ';;', and ':' delimiters, strips empty/'N/A' placeholders,
    detects swapped 6-digit InstaPay codes, and handles multi-ref entries.
    """
    if not val:
        return None
    cleaned = str(val).strip()
    if not cleaned or cleaned.upper() == "N/A":
        return None

    def is_bank_ref(s: str) -> bool:
        return s.upper().startswith("MBA") or (
            len(s) >= 10 and any(ch.isalpha() for ch in s)
        )

    def is_six_digit_instapay(s: str) -> bool:
        return len(s) == 6 and s.isdigit()

    def classify_ref_key(tok: str) -> str:
        upper = tok.upper()
        if upper.startswith("MBA"):
            return "lbp"
        if upper.startswith("BPI DEPOSIT"):
            return "bpi_otc"
        if upper.startswith("BN-"):
            return "bdo"
        if re.match(r"^[0-9A-Fa-f]{4} [0-9A-Fa-f]{4} [0-9A-Fa-f]{4}$", tok):
            return "maya"
        return "ref"

    def add_refs(target: dict[str, str], raw_ref: str) -> None:
        subparts = (
            [raw_ref]
            if raw_ref.lower().startswith(("http://", "https://"))
            else re.split(r"[,_]", raw_ref)
        )
        for sp in subparts:
            tok = sp.strip()
            if not tok or tok.upper() == "N/A":
                continue
            base_key = classify_ref_key(tok)
            if base_key not in target:
                target[base_key] = tok
            else:
                idx = 2
                while f"{base_key}_{idx}" in target:
                    idx += 1
                target[f"{base_key}_{idx}"] = tok

    if ";" in cleaned:
        parts = cleaned.split(";")
    elif cleaned.lower().startswith(("http://", "https://")):
        return {"url": cleaned}
    elif ":" in cleaned:
        parts = cleaned.split(":")
    else:
        out: dict[str, str] = {}
        add_refs(out, cleaned)
        return out or None

    if len(parts) >= 3:
        valid_tokens = [
            t.strip()
            for t in parts
            if t.strip() and t.strip().upper() != "N/A"
        ]
        if not valid_tokens:
            return None
        result: dict[str, str] = {}
        for tok in valid_tokens:
            if is_six_digit_instapay(tok) and "instapay" not in result:
                result["instapay"] = tok
            else:
                add_refs(result, tok)
        return result or None

    p0 = parts[0].strip() if len(parts) > 0 else ""
    p1 = parts[1].strip() if len(parts) > 1 else ""
    if p0.upper() == "N/A":
        p0 = ""
    if p1.upper() == "N/A":
        p1 = ""

    if not p0 and not p1:
        return None
    out = {}
    if p0 and not p1:
        add_refs(out, p0)
        return out or None
    if not p0 and p1:
        if is_bank_ref(p1):
            add_refs(out, p1)
        else:
            out["instapay"] = p1
        return out or None

    # Both p0 and p1 present
    if is_six_digit_instapay(p0) and not is_six_digit_instapay(p1):
        add_refs(out, p1)
        out["instapay"] = p0
        return out
    if is_bank_ref(p1):
        add_refs(out, p0)
        add_refs(out, p1)
        return out
    add_refs(out, p0)
    out["instapay"] = p1
    return out


def legacy_period_to_term(period: str | None) -> tuple[int, str, str] | None:
    """
    Convert a legacy period code like '2526_1S', '2526_2S', '2526_MY'
    into (term_id, term_label, ay) matching the UP term_id convention:
      2526_1S -> (1251, 'First Semester', '2025-2026')
      2526_2S -> (1252, 'Second Semester', '2025-2026')
      2526_MY -> (1253, 'Mid-Year Term 2026', '2025-2026')
    """
    if not period:
        return None
    p = period.strip().upper()
    m = re.match(r"^(\d{2})(\d{2})_(1S|2S|MY)$", p)
    if not m:
        return None
    yy1, yy2, sem = int(m.group(1)), int(m.group(2)), m.group(3)
    ay = f"20{yy1:02d}-20{yy2:02d}"
    if sem == "1S":
        return (1000 + yy1 * 10 + 1, "First Semester", ay)
    if sem == "2S":
        return (1000 + yy1 * 10 + 2, "Second Semester", ay)
    return (1000 + yy1 * 10 + 3, f"Mid-Year Term 20{yy2:02d}", ay)


def sql_str(val: str | None) -> str:
    """Escape and quote SQL text."""
    if val is None:
        return "NULL"
    s = str(val).replace("'", "''")
    return f"'{s}'"


def sql_uuid(val: str | None) -> str:
    """Validate/format UUID or NULL."""
    if not val:
        return "NULL"
    val = str(val).strip()
    try:
        u = uuid.UUID(val)
        return f"'{u!s}'"
    except ValueError:
        return "NULL"


def sql_num(val: float | None) -> str:
    """Format numeric for SQL."""
    if val is None:
        return "NULL"
    return f"{val:.2f}"


def sql_int(val: int | None) -> str:
    """Format int for SQL."""
    if val is None:
        return "NULL"
    return str(val)


def sql_bool(val: bool) -> str:
    """Format boolean for SQL."""
    return "TRUE" if val else "FALSE"


def sql_array(val: list[str] | None) -> str:
    """Format string array for PostgreSQL."""
    if not val:
        return "NULL"
    escaped_items = [sql_str(item) for item in val]
    return f"ARRAY[{', '.join(escaped_items)}]::TEXT[]"


def sql_fee_code_subquery(label: str) -> str:
    """Return SQL scalar subquery resolving a fee_codes.id by label."""
    return f"(SELECT id FROM public.fee_codes WHERE label = {sql_str(label)} LIMIT 1)"


def sql_fund_account_subquery(code: str | None) -> str:
    """Return SQL scalar subquery resolving a fund_accounts.id by code, or NULL."""
    if not code:
        return "NULL"
    cleaned = code.strip().upper()
    if not cleaned or cleaned in ("N/A", "NONE", "NULL", "-"):
        return "NULL"
    return f"(SELECT id FROM public.fund_accounts WHERE code = {sql_str(cleaned)} LIMIT 1)"


def normalize_email(val: str | None) -> str | None:
    """Lowercase and strip email."""
    if not val:
        return None
    e = val.strip().lower()
    return e if e else None


def clean_row(row: list[str]) -> list[str]:
    """Strip whitespace from raw CSV row cells."""
    return [cell.strip() for cell in row]


def read_csv_rows(filepath: str) -> list[list[str]]:
    """Read CSV file handling encoding and returning non-empty rows."""
    if not os.path.exists(filepath):
        return []
    with open(filepath, "r", encoding="utf-8-sig", errors="replace") as f:
        reader = csv.reader(f)
        rows = []
        for r in reader:
            if not r or all(c.strip() == "" for c in r):
                continue
            rows.append(clean_row(r))
        return rows


def find_csv(csv_dir: str, base_names: list[str]) -> str | None:
    """Find CSV file matching any of the candidate base names."""
    files = glob.glob(os.path.join(csv_dir, "*.csv"))
    name_map = {os.path.splitext(os.path.basename(f))[0].lower(): f for f in files}
    for b in base_names:
        key = b.lower()
        if key in name_map:
            return name_map[key]
    return None


class MigrationBuilder:
    def __init__(self, csv_dir: str):
        self.csv_dir = csv_dir
        self.sql_lines: list[str] = []

        # Lookup caches
        self.email_to_user_id: dict[str, str] = {}
        self.stno_to_user_id: dict[str, str] = {}
        self.known_user_ids: set[str] = set()
        self.known_achievement_ids: set[str] = set()

        # Legacy period string (e.g. '2526_1S') -> term_id string (e.g. '1251')
        self.period_to_term_id: dict[str, str] = {}
        # Collected terms: term_id -> (term_label, ay, is_active)
        self.terms: dict[int, tuple[str, str, bool]] = {}
        # Collected fund accounts: code -> (label, short_label, sort_order)
        self.fund_accounts: dict[str, tuple[str, str, int]] = {
            code: (label, short_label, order)
            for code, label, short_label, order in DEFAULT_FUND_ACCOUNTS
        }

    def resolve_period(self, raw_period: str | None) -> str | None:
        """Normalize legacy period code (e.g. '2526_1S') to numeric term_id string ('1251')."""
        if not raw_period:
            return None
        p = raw_period.strip()
        if not p:
            return None
        key = p.upper()
        if key in self.period_to_term_id:
            return self.period_to_term_id[key]
        parsed = legacy_period_to_term(key)
        if parsed:
            term_id, label, ay = parsed
            tid_str = str(term_id)
            self.period_to_term_id[key] = tid_str
            if term_id not in self.terms:
                self.terms[term_id] = (label, ay, False)
            return tid_str
        return p

    def resolve_user_id(self, ref: str | None) -> str | None:
        """Resolve a user reference (UUID, email, or student_no) to a UUID; returns None for legacy fake system accounts."""
        if not ref:
            return None
        ref = ref.strip()
        if not ref:
            return None
        if ref.lower() in LEGACY_SYSTEM_USER_REFS:
            return None

        try:
            u = str(uuid.UUID(ref))
            if u.lower() in LEGACY_SYSTEM_USER_REFS:
                return None
            if u in self.known_user_ids:
                return u
        except ValueError:
            pass

        low = ref.lower()
        if low in self.email_to_user_id:
            return self.email_to_user_id[low]

        if ref in self.stno_to_user_id:
            return self.stno_to_user_id[ref]

        return None

    def register_fund_account(self, raw_mop: str | None, label: str | None = None) -> str | None:
        """Ensure a fund account code is registered so FK subqueries always succeed."""
        if not raw_mop:
            return None
        code = raw_mop.strip().upper()
        if not code or code in ("N/A", "NONE", "NULL", "-"):
            return None
        if code not in self.fund_accounts:
            self.fund_accounts[code] = (label or code, code, 10)
        return code

    def emit_fee_codes(self) -> None:
        values = [
            f"({sql_str(label)}, {sql_str(short)}, {sql_str(color)}, {sql_bool(can_waive)}, {sql_bool(is_mandatory)}, {sql_int(order)})"
            for label, short, color, can_waive, is_mandatory, order in DEFAULT_FEE_CODES
        ]
        self.sql_lines.append(
            "-- ── fee_codes ──────────────────────────────────────────────"
        )
        self.sql_lines.append(
            "INSERT INTO public.fee_codes (label, short_label, color, can_waive, is_mandatory, sort_order)\n"
            "VALUES\n  " + ",\n  ".join(values) + "\n"
            "ON CONFLICT (label) DO NOTHING;\n"
        )

    def emit_fund_accounts(self) -> None:
        values = [
            f"({sql_str(code)}, {sql_str(label)}, {sql_str(short)}, 'ACTIVE', {sql_int(order)})"
            for code, (label, short, order) in self.fund_accounts.items()
        ]
        if values:
            self.sql_lines.append(
                "-- ── fund_accounts ──────────────────────────────────────────"
            )
            self.sql_lines.append(
                "INSERT INTO public.fund_accounts (code, label, short_label, status, sort_order)\n"
                "VALUES\n  " + ",\n  ".join(values) + "\n"
                "ON CONFLICT (code) DO NOTHING;\n"
            )

    def emit_terms(self) -> None:
        self.sql_lines.append(REFERENCE_TERMS_SQL)
        if not self.terms:
            return
        values = [
            f"({sql_int(tid)}, {sql_str(label)}, {sql_str(ay)}, 'Semestral', NULL, NULL, false)"
            for tid, (label, ay, _) in sorted(self.terms.items())
        ]
        self.sql_lines.append(
            "-- ── terms (additional from CSVs) ───────────────────────────"
        )
        self.sql_lines.append(
            "INSERT INTO public.terms (term_id, term, ay, term_type, start_date, end_date, is_active)\n"
            "VALUES\n  " + ",\n  ".join(values) + "\n"
            "ON CONFLICT (term_id) DO NOTHING;\n"
        )
        active_tids = [tid for tid, (_, _, is_active) in self.terms.items() if is_active]
        if active_tids:
            self.sql_lines.append(
                f"UPDATE public.terms SET is_active = (term_id = {sql_int(active_tids[0])});\n"
            )

    def process_users(self) -> None:
        path = find_csv(self.csv_dir, ["users", "user"])
        if not path:
            print("Notice: No users.csv found.")
            return
        rows = read_csv_rows(path)

        if rows and ("email" in rows[0][0].lower() or "id" in rows[0][-1].lower()):
            rows = rows[1:]

        user_inserts: list[str] = []

        for r in rows:
            if not r:
                continue
            email = normalize_email(r[0]) if len(r) > 0 else None
            if not email or email in LEGACY_SYSTEM_USER_REFS:
                continue

            last_name = r[1] if len(r) > 1 and r[1] else None
            first_name = r[2] if len(r) > 2 and r[2] else None
            middle_name = r[3] if len(r) > 3 and r[3] else None
            suffix = r[4] if len(r) > 4 and r[4] else None
            override_name = r[5] if len(r) > 5 and r[5] else None
            # cols 6, 7 are display_name, display_name_fl (computed by users_view)
            student_no = r[8] if len(r) > 8 and r[8] else None
            secondary_contact = r[9] if len(r) > 9 and r[9] else None
            address = r[10] if len(r) > 10 and r[10] else None
            college = r[11] if len(r) > 11 and r[11] else None
            degree_program = r[12] if len(r) > 12 and r[12] else None
            tags = parse_tags(r[13]) if len(r) > 13 else None
            notes = r[14] if len(r) > 14 and r[14] else None

            raw_id = r[15] if len(r) > 15 and r[15] else None
            uid = None
            if raw_id:
                try:
                    uid = str(uuid.UUID(raw_id.strip()))
                except ValueError:
                    uid = None
            if uid and uid.lower() in LEGACY_SYSTEM_USER_REFS:
                continue
            if not uid:
                uid = str(uuid.uuid4())

            self.email_to_user_id[email] = uid
            if student_no:
                self.stno_to_user_id[student_no.strip()] = uid
            self.known_user_ids.add(uid)

            meta: dict[str, str] = {}
            if secondary_contact:
                for raw_tok in re.split(r"[,;]", secondary_contact):
                    sc = raw_tok.strip()
                    if not sc or sc.upper() == "N/A":
                        continue
                    if "@" in sc:
                        base_key = "alt_email"
                    elif re.match(r"^[+\d\s\-().]{7,}$", sc):
                        base_key = "phone"
                    else:
                        base_key = "secondary_contact"
                    if base_key not in meta:
                        meta[base_key] = sc
                    else:
                        idx = 2
                        while f"{base_key}_{idx}" in meta:
                            idx += 1
                        meta[f"{base_key}_{idx}"] = sc
            if address:
                addr = address.strip()
                if addr and addr.upper() != "N/A":
                    meta["address"] = addr
            if notes:
                nt = notes.strip()
                if nt and nt.upper() != "N/A":
                    meta["notes"] = nt
            if override_name:
                ov = override_name.strip()
                if ov and ov.upper() != "N/A" and "nickname" not in meta:
                    meta["nickname"] = ov
            meta_sql = f"{sql_str(json.dumps(meta))}::jsonb" if meta else "NULL"

            val = (
                f"({sql_uuid(uid)}, {sql_str(email)}, {sql_str(last_name)}, {sql_str(first_name)}, "
                f"{sql_str(middle_name)}, {sql_str(suffix)}, {sql_str(student_no)}, "
                f"{sql_str(college)}, {sql_str(degree_program)}, "
                f"{sql_array(tags)}, {meta_sql})"
            )
            user_inserts.append(val)

        if user_inserts:
            self.sql_lines.append(
                "-- ── users ──────────────────────────────────────────────────"
            )
            self.sql_lines.append(
                "INSERT INTO users (id, email, last_name, first_name, middle_name, suffix, "
                "student_no, college, degree_program, tags, metadata)\n"
                "VALUES\n  " + ",\n  ".join(user_inserts) + "\n"
                "ON CONFLICT (id) DO UPDATE SET\n"
                "  email = EXCLUDED.email,\n"
                "  last_name = EXCLUDED.last_name,\n"
                "  first_name = EXCLUDED.first_name,\n"
                "  middle_name = EXCLUDED.middle_name,\n"
                "  suffix = EXCLUDED.suffix,\n"
                "  student_no = EXCLUDED.student_no,\n"
                "  college = EXCLUDED.college,\n"
                "  degree_program = EXCLUDED.degree_program,\n"
                "  tags = EXCLUDED.tags,\n"
                "  metadata = COALESCE(users.metadata, '{}'::jsonb) || COALESCE(EXCLUDED.metadata, '{}'::jsonb);\n"
            )

    def process_constants_and_metadata(self) -> None:
        """
        Parse constants.csv:
        - TERM_CURR / TERM_* -> terms table
        - FEES_<PERIOD>_* -> fee_schedule table
        - MOP_* -> fund_accounts table
        - All remaining keys -> constants table
        """
        path = find_csv(self.csv_dir, ["constants", "constant"])
        rows = read_csv_rows(path) if path else []
        if rows and "key" in rows[0][0].lower():
            rows = rows[1:]

        active_term_raw: str | None = None
        # (term_id, fee_label) -> {"amount": float, "cp": int}
        schedule_map: dict[tuple[int, str], dict[str, float | int]] = {}
        remaining_constants: list[str] = []

        for r in rows:
            if not r or not r[0]:
                continue
            key = r[0].strip()
            value = r[1].strip() if len(r) > 1 else ""
            desc = r[2].strip() if len(r) > 2 else None

            if key == "TERM_CURR":
                active_term_raw = value
                continue

            if key.startswith("TERM_"):
                parsed = legacy_period_to_term(value or key.replace("TERM_", "", 1))
                if parsed:
                    tid, label, ay = parsed
                    self.period_to_term_id[(value or key.replace("TERM_", "", 1)).upper()] = str(tid)
                    self.terms[tid] = (label, ay, False)
                continue

            if key.startswith("MOP_"):
                code = (value or key.replace("MOP_", "", 1)).strip().upper()
                self.register_fund_account(code, desc or code)
                continue

            fee_match = re.match(r"^FEES_(.+)_(WATER|ASSOC)(_CP)?$", key)
            if fee_match:
                raw_p, kind, is_cp = fee_match.group(1), fee_match.group(2), fee_match.group(3)
                tid_str = self.resolve_period(raw_p)
                if tid_str and tid_str.isdigit():
                    tid = int(tid_str)
                    fee_label = "Water Fee" if kind == "WATER" else "Association Fee"
                    entry = schedule_map.setdefault((tid, fee_label), {"amount": 0.0, "cp": 1})
                    if is_cp:
                        entry["cp"] = max(1, parse_int(value, 1))
                    else:
                        entry["amount"] = parse_numeric(value, 0.0)
                continue

            if key.startswith("FEES_"):
                # Skip FEES_<PERIOD>_TOTAL or other legacy fee constants
                continue

            remaining_constants.append(f"({sql_str(key)}, {sql_str(value)}, {sql_str(desc)})")

        if active_term_raw:
            tid_str = self.resolve_period(active_term_raw)
            if tid_str and tid_str.isdigit():
                active_tid = int(tid_str)
                if active_tid in self.terms:
                    label, ay, _ = self.terms[active_tid]
                    self.terms[active_tid] = (label, ay, True)

        # Emit fee_schedule and remaining non-migrated constants
        if schedule_map:
            sched_inserts = [
                f"({sql_int(tid)}, {sql_fee_code_subquery(fee_label)}, {sql_num(float(vals['amount']))}, {sql_int(int(vals['cp']))})"
                for (tid, fee_label), vals in sorted(schedule_map.items())
            ]
            self.sql_lines.append(
                "-- ── fee_schedule ───────────────────────────────────────────"
            )
            self.sql_lines.append(
                "INSERT INTO public.fee_schedule (term_id, fee_code_id, amount, collection_periods)\n"
                "VALUES\n  " + ",\n  ".join(sched_inserts) + "\n"
                "ON CONFLICT (term_id, fee_code_id) DO UPDATE SET\n"
                "  amount = EXCLUDED.amount,\n"
                "  collection_periods = EXCLUDED.collection_periods;\n"
            )

        if remaining_constants:
            self.sql_lines.append(
                "-- ── constants ──────────────────────────────────────────────"
            )
            self.sql_lines.append(
                "INSERT INTO constants (key, value, description)\n"
                "VALUES\n  " + ",\n  ".join(remaining_constants) + "\n"
                "ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, description = EXCLUDED.description;\n"
            )

    def process_officers(self) -> None:
        path = find_csv(self.csv_dir, ["directory", "officers"])
        if not path:
            return
        rows = read_csv_rows(path)
        if rows and "position" in rows[0][0].lower():
            rows = rows[1:]

        inserts = []
        officer_meta_by_user: dict[str, tuple[int, dict[str, str]]] = {}
        for r in rows:
            if not r:
                continue
            position = r[0] if len(r) > 0 and r[0] else None
            name = r[1] if len(r) > 1 and r[1] else None
            nickname = r[2] if len(r) > 2 and r[2] else None
            email = normalize_email(r[3]) if len(r) > 3 else None
            resident_id = self.resolve_user_id(email)
            if not resident_id:
                continue
            fb_link = r[4] if len(r) > 4 and r[4] else None
            term = self.resolve_period(r[5]) if len(r) > 5 and r[5] else None
            committee = r[6] if len(r) > 6 and r[6] else None
            birthday = parse_date(r[7]) if len(r) > 7 else None
            raw_id = r[8] if len(r) > 8 and r[8] else None
            raw_status = r[9].strip().upper() if len(r) > 9 and r[9] else "ACTIVE"
            status = (
                raw_status
                if raw_status in ("ACTIVE", "INACTIVE", "RESIGNED", "CHANGED_POSITION")
                else "ACTIVE"
            )

            uid = None
            if raw_id:
                try:
                    uid = str(uuid.UUID(raw_id.strip()))
                except ValueError:
                    uid = None
            if not uid:
                uid = str(uuid.uuid4())

            inserts.append(
                f"({sql_uuid(uid)}, {sql_uuid(resident_id)}, {sql_str(position)}, "
                f"{sql_str(term)}, {sql_str(committee)}, {sql_str(status)})"
            )

            off_meta: dict[str, str] = {}
            if nickname and nickname.strip().upper() != "N/A":
                off_meta["nickname"] = nickname.strip()
            if fb_link and fb_link.strip().upper() != "N/A":
                off_meta["fb_link"] = fb_link.strip()
            if birthday:
                off_meta["birthday"] = birthday
            if resident_id and off_meta:
                term_num = parse_int(term, 0) or 0
                prev_term, prev_meta = officer_meta_by_user.get(resident_id, (-1, {}))
                if term_num >= prev_term:
                    merged = {**prev_meta, **off_meta}
                    officer_meta_by_user[resident_id] = (term_num, merged)
                else:
                    merged = {**off_meta, **prev_meta}
                    officer_meta_by_user[resident_id] = (prev_term, merged)

        if inserts:
            self.sql_lines.append(
                "-- ── officers ───────────────────────────────────────────────"
            )
            self.sql_lines.append(
                "INSERT INTO officers (id, resident_id, position, term_id, committee, status)\n"
                "VALUES\n  " + ",\n  ".join(inserts) + "\n"
                "ON CONFLICT (id) DO NOTHING;\n"
            )
            self.sql_lines.append(
                'UPDATE users SET permissions = \'["*"]\'::jsonb '
                "WHERE EXISTS (SELECT 1 FROM officers o WHERE o.resident_id = users.id);\n"
            )
            for rid, (_, ometa) in officer_meta_by_user.items():
                if ometa:
                    self.sql_lines.append(
                        f"UPDATE users SET metadata = COALESCE(metadata, '{{}}'::jsonb) || "
                        f"{sql_str(json.dumps(ometa))}::jsonb WHERE id = {sql_uuid(rid)};"
                    )

    def process_accounts(self) -> None:
        path = find_csv(self.csv_dir, ["reservations", "accounts", "account"])
        if not path:
            return
        rows = read_csv_rows(path)
        if rows and "id" in rows[0][0].lower() and "period" in rows[0][2].lower():
            rows = rows[1:]

        inserts = []
        seen_keys = set()
        for r in rows:
            if not r:
                continue
            raw_id = r[0] if len(r) > 0 and r[0] else None
            res_ref = r[1] if len(r) > 1 and r[1] else None
            period = self.resolve_period(r[2]) if len(r) > 2 and r[2] else None
            if not period or not res_ref:
                continue

            resident_id = self.resolve_user_id(res_ref)
            if not resident_id:
                continue

            pair = (resident_id, period)
            if pair in seen_keys:
                continue
            seen_keys.add(pair)

            room = r[3] if len(r) > 3 and r[3] else None
            bed = r[4] if len(r) > 4 and r[4] else None
            ce_refno = r[5] if len(r) > 5 and r[5] else None
            ce_issued = parse_date(r[6]) if len(r) > 6 else None
            ce_link = r[7] if len(r) > 7 and r[7] else None
            notes = r[8] if len(r) > 8 and r[8] else None
            issuer_ref = r[9] if len(r) > 9 and r[9] else None
            issuer_id = self.resolve_user_id(issuer_ref)
            check_in_date = parse_date(r[10]) if len(r) > 10 else None

            raw_type = r[11].strip().upper() if len(r) > 11 and r[11] else "STUDENT"
            if raw_type == "ALUMNI":
                raw_type = "ALUMNUS"
            if raw_type not in (
                "STUDENT",
                "BOOTCAMP",
                "TRANSIENT",
                "ALUMNUS",
                "FACULTY",
                "STAFF",
                "REPS",
            ):
                raw_type = "STUDENT"

            uid = None
            if raw_id:
                try:
                    uid = str(uuid.UUID(raw_id.strip()))
                except ValueError:
                    uid = None
            if not uid:
                uid = str(uuid.uuid4())

            inserts.append(
                f"({sql_uuid(uid)}, {sql_uuid(resident_id)}, {sql_str(period)}, {sql_str(room)}, {sql_str(bed)}, "
                f"{sql_str(ce_refno)}, {sql_str(ce_issued)}, {sql_str(ce_link)}, {sql_str(notes)}, "
                f"{sql_uuid(issuer_id)}, {sql_str(check_in_date)}, {sql_str(raw_type)})"
            )

        if inserts:
            self.sql_lines.append(
                "-- ── reservations ───────────────────────────────────────────"
            )
            self.sql_lines.append(
                "INSERT INTO reservations (id, resident_id, term_id, room, bed, ce_ref_no, ce_issued, ce_link, notes, issuer_id, check_in_date, type)\n"
                "VALUES\n  " + ",\n  ".join(inserts) + "\n"
                "ON CONFLICT (resident_id, term_id) DO UPDATE SET\n"
                "  room = EXCLUDED.room,\n"
                "  bed = EXCLUDED.bed,\n"
                "  ce_ref_no = EXCLUDED.ce_ref_no,\n"
                "  ce_issued = EXCLUDED.ce_issued,\n"
                "  ce_link = EXCLUDED.ce_link,\n"
                "  notes = EXCLUDED.notes,\n"
                "  issuer_id = EXCLUDED.issuer_id,\n"
                "  check_in_date = EXCLUDED.check_in_date,\n"
                "  type = EXCLUDED.type;\n"
            )

    def process_settings(self) -> None:
        path = find_csv(self.csv_dir, ["settings", "user_settings"])
        if not path:
            return
        rows = read_csv_rows(path)
        if rows and "resident" in rows[0][0].lower():
            rows = rows[1:]

        inserts = []
        for r in rows:
            if not r or not r[0]:
                continue
            res_id = self.resolve_user_id(r[0])
            if not res_id:
                continue

            is_pub = parse_bool(r[1], default=True) if len(r) > 1 else True
            res_nav = r[2] if len(r) > 2 and r[2] else None
            admin_nav = r[3] if len(r) > 3 and r[3] else None
            density = r[4].strip() if len(r) > 4 and r[4] else "default"
            typography = r[5].strip() if len(r) > 5 and r[5] else "inter"
            theme = r[6].strip().lower() if len(r) > 6 and r[6] else "system"
            if theme not in ("system", "light", "dark"):
                theme = "system"
            is_reduced = parse_bool(r[7], default=False) if len(r) > 7 else False
            clock_format = r[8].strip().lower() if len(r) > 8 and r[8] else "12h"
            if clock_format not in ("12h", "24h"):
                clock_format = "12h"
            calendar_view = r[9].strip().lower() if len(r) > 9 and r[9] else "week"

            inserts.append(
                f"({sql_uuid(res_id)}, {sql_bool(is_pub)}, {sql_str(res_nav)}, {sql_str(admin_nav)}, "
                f"{sql_str(density)}, {sql_str(typography)}, {sql_str(theme)}, {sql_bool(is_reduced)}, "
                f"{sql_str(clock_format)}, {sql_str(calendar_view)})"
            )

        if inserts:
            self.sql_lines.append(
                "-- ── user_settings ──────────────────────────────────────────"
            )
            self.sql_lines.append(
                "INSERT INTO user_settings (resident_id, is_public_achievement_list, resident_nav, admin_nav, density, typography, theme, is_reduced_motion, clock_format, calendar_view)\n"
                "VALUES\n  " + ",\n  ".join(inserts) + "\n"
                "ON CONFLICT (resident_id) DO NOTHING;\n"
            )

    def process_announcements(self) -> None:
        path = find_csv(self.csv_dir, ["announcements", "announcement"])
        if not path:
            return
        rows = read_csv_rows(path)
        if rows and "id" in rows[0][0].lower():
            rows = rows[1:]

        inserts = []
        for r in rows:
            if not r:
                continue
            raw_id = r[0] if len(r) > 0 and r[0] else None
            creator_id = self.resolve_user_id(r[1]) if len(r) > 1 else None
            created_at = parse_timestamp(r[2]) if len(r) > 2 else None
            start_date = parse_date(r[3]) if len(r) > 3 else None
            expiry_date = parse_date(r[4]) if len(r) > 4 else None
            is_indefinite = parse_bool(r[5], default=False) if len(r) > 5 else False
            is_admin_only = parse_bool(r[6], default=False) if len(r) > 6 else False
            tags = parse_tags(r[7]) if len(r) > 7 else None
            title = r[8] if len(r) > 8 and r[8] else None
            content = r[9] if len(r) > 9 and r[9] else None
            is_unlisted = parse_bool(r[10], default=False) if len(r) > 10 else False
            slug = r[11].strip() if len(r) > 11 and r[11] else None
            broadcast_count = parse_int(r[12], default=0) if len(r) > 12 else 0

            if start_date and expiry_date and expiry_date < start_date:
                expiry_date = start_date

            uid = None
            if raw_id:
                try:
                    uid = str(uuid.UUID(raw_id.strip()))
                except ValueError:
                    uid = None
            if not uid:
                uid = str(uuid.uuid4())

            inserts.append(
                f"({sql_uuid(uid)}, {sql_uuid(creator_id)}, {sql_str(created_at) if created_at else 'NOW()'}, "
                f"{sql_str(start_date)}, {sql_str(expiry_date)}, {sql_bool(is_indefinite)}, {sql_bool(is_admin_only)}, "
                f"{sql_bool(is_unlisted)}, {sql_array(tags)}, {sql_str(title)}, {sql_str(content)}, {sql_str(slug)}, {sql_int(broadcast_count)})"
            )

        if inserts:
            self.sql_lines.append(
                "-- ── announcements ──────────────────────────────────────────"
            )
            self.sql_lines.append(
                "INSERT INTO announcements (id, creator_id, created_at, start_date, expiry_date, is_indefinite, is_admin_only, is_unlisted, tags, title, content, slug, broadcast_count)\n"
                "VALUES\n  " + ",\n  ".join(inserts) + "\n"
                "ON CONFLICT (id) DO NOTHING;\n"
            )

    def process_achievements(self) -> None:
        path = find_csv(self.csv_dir, ["achievements", "achievement"])
        if not path:
            return
        rows = read_csv_rows(path)
        if rows and "id" in rows[0][0].lower():
            rows = rows[1:]

        inserts = []
        for r in rows:
            if not r:
                continue
            raw_id = r[0] if len(r) > 0 and r[0] else None
            creator_id = self.resolve_user_id(r[1]) if len(r) > 1 else None
            name = r[2] if len(r) > 2 and r[2] else None
            desc = r[3] if len(r) > 3 and r[3] else None
            icon = r[4] if len(r) > 4 and r[4] else None
            extra_url = r[5] if len(r) > 5 and r[5] else None
            term = self.resolve_period(r[6]) if len(r) > 6 and r[6] else None
            points = max(parse_int(r[7], default=0) if len(r) > 7 else 0, 0)

            uid = None
            if raw_id:
                try:
                    uid = str(uuid.UUID(raw_id.strip()))
                except ValueError:
                    uid = None
            if not uid:
                uid = str(uuid.uuid4())

            self.known_achievement_ids.add(uid)

            inserts.append(
                f"({sql_uuid(uid)}, {sql_uuid(creator_id)}, {sql_str(name)}, {sql_str(desc)}, {sql_str(icon)}, "
                f"{sql_str(extra_url)}, {sql_str(term)}, {sql_int(points)})"
            )

        if inserts:
            self.sql_lines.append(
                "-- ── achievements ───────────────────────────────────────────"
            )
            self.sql_lines.append(
                "INSERT INTO achievements (id, creator_id, name, description, icon, extra_url, term_id, points)\n"
                "VALUES\n  " + ",\n  ".join(inserts) + "\n"
                "ON CONFLICT (id) DO NOTHING;\n"
            )

    def process_achievement_records(self) -> None:
        path = find_csv(self.csv_dir, ["achievement_records", "achievement_record"])
        if not path:
            return
        rows = read_csv_rows(path)
        if rows and "id" in rows[0][0].lower():
            rows = rows[1:]

        inserts = []
        for r in rows:
            if not r:
                continue
            raw_id = r[0] if len(r) > 0 and r[0] else None
            creator_id = self.resolve_user_id(r[1]) if len(r) > 1 else None
            resident_id = self.resolve_user_id(r[2]) if len(r) > 2 else None
            date_val = parse_date(r[3]) if len(r) > 3 else None
            ach_id_raw = r[4].strip() if len(r) > 4 and r[4] else None
            term = self.resolve_period(r[5]) if len(r) > 5 and r[5] else None

            if not ach_id_raw or ach_id_raw not in self.known_achievement_ids:
                continue

            uid = None
            if raw_id:
                try:
                    uid = str(uuid.UUID(raw_id.strip()))
                except ValueError:
                    uid = None
            if not uid:
                uid = str(uuid.uuid4())

            inserts.append(
                f"({sql_uuid(uid)}, {sql_uuid(creator_id)}, {sql_uuid(resident_id)}, "
                f"{sql_str(date_val) if date_val else 'CURRENT_DATE'}, {sql_uuid(ach_id_raw)}, {sql_str(term)})"
            )

        if inserts:
            self.sql_lines.append(
                "-- ── achievement_records ────────────────────────────────────"
            )
            self.sql_lines.append(
                "INSERT INTO achievement_records (id, creator_id, resident_id, date, achievement_id, term_id)\n"
                "VALUES\n  " + ",\n  ".join(inserts) + "\n"
                "ON CONFLICT (id) DO NOTHING;\n"
            )

    def process_journal(self) -> None:
        """
        Split journal_general.csv into normalized:
        - journal_groups (transaction header with nullable resident_id & fund_account_id)
        - journal (line items referencing fee_codes.id)
        - acknowledgment_receipts (receipt metadata when present)
        """
        path = find_csv(self.csv_dir, ["journal_general", "journal"])
        if not path:
            return
        rows = read_csv_rows(path)
        if rows and ("date" in rows[0][0].lower() or "creator" in rows[0][1].lower()):
            rows = rows[1:]

        group_inserts: list[str] = []
        item_inserts: list[str] = []
        receipt_inserts: list[str] = []

        for r in rows:
            if not r:
                continue
            date_val = parse_date(r[0]) if len(r) > 0 else None
            creator_raw = r[1] if len(r) > 1 and r[1] else None
            account_raw = r[2] if len(r) > 2 and r[2] else None
            water = parse_numeric(r[3], 0.0) if len(r) > 3 else 0.0
            assoc = parse_numeric(r[4], 0.0) if len(r) > 4 else 0.0
            misc = parse_numeric(r[5], 0.0) if len(r) > 5 else 0.0
            mop_code = self.register_fund_account(r[6] if len(r) > 6 else None)
            period = self.resolve_period(r[7]) if len(r) > 7 and r[7] else None
            entry_type = r[8] if len(r) > 8 and r[8] else None
            notes = r[9] if len(r) > 9 and r[9] else None
            notes_priv = r[10] if len(r) > 10 and r[10] else None
            mop_ref_no_obj = parse_mop_ref_no(r[11] if len(r) > 11 and r[11] else None)
            mop_ref_no_sql = (
                f"{sql_str(json.dumps(mop_ref_no_obj))}::jsonb"
                if mop_ref_no_obj
                else "NULL"
            )
            pr_date_issued = parse_date(r[12]) if len(r) > 12 else None
            pr_ref_no = r[13] if len(r) > 13 and r[13] else None
            # col 14: creator_name, col 15: name, col 16: stno
            auditor_id = (
                "00000000-0000-0000-0000-000000000000"
                if (parse_bool(r[17], default=False) if len(r) > 17 else False)
                else None
            )
            receipt_url = r[18] if len(r) > 18 and r[18] else None

            raw_id = r[19] if len(r) > 19 and r[19] else None
            explicit_creator_id = r[20] if len(r) > 20 and r[20] else None
            explicit_account_id = r[21] if len(r) > 21 and r[21] else None

            creator_id = self.resolve_user_id(
                explicit_creator_id
            ) or self.resolve_user_id(creator_raw)
            resident_id = self.resolve_user_id(
                explicit_account_id
            ) or self.resolve_user_id(account_raw)

            group_id = None
            if raw_id:
                try:
                    group_id = str(uuid.UUID(raw_id.strip()))
                except ValueError:
                    group_id = None
            if not group_id:
                group_id = str(uuid.uuid4())

            row_idx = len(group_inserts)
            created_at_sql = (
                f"({sql_str(date_val + ' 00:00:00+08')}::timestamptz + INTERVAL '{row_idx} seconds')"
                if date_val
                else f"(NOW() + INTERVAL '{row_idx} milliseconds')"
            )

            group_inserts.append(
                f"({sql_uuid(group_id)}, {sql_str(date_val) if date_val else 'CURRENT_DATE'}, "
                f"{sql_uuid(creator_id)}, {sql_uuid(resident_id)}, {sql_fund_account_subquery(mop_code)}, "
                f"{sql_str(period)}, {sql_str(entry_type)}, {sql_str(notes)}, {sql_str(notes_priv)}, "
                f"{mop_ref_no_sql}, {sql_uuid(auditor_id)}, {created_at_sql})"
            )

            fee_components: list[tuple[str, float]] = []
            if water != 0.0:
                fee_components.append(("Water Fee", water))
            if assoc != 0.0:
                fee_components.append(("Association Fee", assoc))
            if misc != 0.0:
                fee_components.append(("Miscellaneous", misc))
            if not fee_components:
                fee_components.append(("Water Fee", 0.0))

            for fee_label, val in fee_components:
                item_id = str(uuid.uuid4())
                item_inserts.append(
                    f"({sql_uuid(item_id)}, {sql_uuid(group_id)}, {sql_fee_code_subquery(fee_label)}, {sql_num(val)})"
                )

            needs_receipt = (entry_type or "").strip().upper() in (
                "COLLECTION",
                "COLLECTION_OTHERS",
                "WAIVED",
            )
            if resident_id and (pr_ref_no or pr_date_issued or receipt_url or needs_receipt):
                rec_id = None
                if pr_ref_no:
                    try:
                        rec_id = str(uuid.UUID(pr_ref_no.strip()))
                    except ValueError:
                        rec_id = None
                if not rec_id:
                    rec_id = str(uuid.uuid4())
                receipt_inserts.append(
                    f"({sql_uuid(rec_id)}, {sql_uuid(group_id)}, {sql_str(pr_date_issued)}, {sql_str(receipt_url)})"
                )

        if group_inserts:
            self.sql_lines.append(
                "-- ── journal_groups ─────────────────────────────────────────"
            )
            self.sql_lines.append(
                "INSERT INTO journal_groups (id, date, creator_id, resident_id, fund_account_id, term_id, type, notes, notes_private, payment_references, auditor_id, created_at)\n"
                "VALUES\n  " + ",\n  ".join(group_inserts) + "\n"
                "ON CONFLICT (id) DO NOTHING;\n"
            )

        if item_inserts:
            self.sql_lines.append(
                "-- ── journal (line items) ───────────────────────────────────"
            )
            self.sql_lines.append(
                "INSERT INTO journal (id, group_id, fee_code, value)\n"
                "VALUES\n  " + ",\n  ".join(item_inserts) + "\n"
                "ON CONFLICT (id) DO NOTHING;\n"
            )

        if receipt_inserts:
            self.sql_lines.append(
                "-- ── acknowledgment_receipts ────────────────────────────────"
            )
            self.sql_lines.append(
                "INSERT INTO acknowledgment_receipts (id, group_id, date_issued, receipt_url)\n"
                "VALUES\n  " + ",\n  ".join(receipt_inserts) + "\n"
                "ON CONFLICT (group_id) DO NOTHING;\n"
            )

    def process_laundry(self) -> None:
        path = find_csv(self.csv_dir, ["laundry"])
        if not path:
            return
        rows = read_csv_rows(path)
        if rows and "id" in rows[0][0].lower():
            rows = rows[1:]

        inserts = []
        seen_active_slots: set[tuple[str, str]] = set()
        for r in rows:
            if not r:
                continue
            raw_id = r[0] if len(r) > 0 and r[0] else None
            res_id = self.resolve_user_id(r[1]) if len(r) > 1 else None
            date_val = parse_date(r[2]) if len(r) > 2 else None
            if not date_val:
                continue
            time_start = r[3].strip() if len(r) > 3 and r[3] else ""
            time_end = r[4].strip() if len(r) > 4 and r[4] else ""
            raw_status = r[5].strip().upper() if len(r) > 5 and r[5] else "ACTIVE"
            if raw_status == "CANCELLED":
                raw_status = "CANCELLED_BY_USER"
            status = (
                raw_status
                if raw_status in ("ACTIVE", "COMPLETED", "CANCELLED_BY_ADMIN", "CANCELLED_BY_USER")
                else "ACTIVE"
            )
            cancel_reason = r[6] if len(r) > 6 and r[6] else None
            creation_ts = parse_timestamp(r[7]) if len(r) > 7 else None
            cancel_ts = parse_timestamp(r[8]) if len(r) > 8 else None

            if status == "ACTIVE":
                slot_key = (date_val, time_start)
                if slot_key in seen_active_slots:
                    continue
                seen_active_slots.add(slot_key)

            if status in ("CANCELLED_BY_ADMIN", "CANCELLED_BY_USER"):
                if not cancel_ts:
                    cancel_ts = creation_ts or "NOW()"
            else:
                cancel_ts = None
                cancel_reason = None

            uid = None
            if raw_id:
                try:
                    uid = str(uuid.UUID(raw_id.strip()))
                except ValueError:
                    uid = None
            if not uid:
                uid = str(uuid.uuid4())

            created_expr = sql_str(creation_ts) if creation_ts else "NOW()"
            cancelled_expr = (
                sql_str(cancel_ts)
                if cancel_ts and cancel_ts != "NOW()"
                else ("NOW()" if cancel_ts else "NULL")
            )

            inserts.append(
                f"({sql_uuid(uid)}, {sql_uuid(res_id)}, {sql_str(date_val)}, {sql_str(time_start)}, {sql_str(time_end)}, "
                f"{sql_str(status)}, {sql_str(cancel_reason)}, {created_expr}, {cancelled_expr})"
            )

        if inserts:
            self.sql_lines.append(
                "-- ── laundry ────────────────────────────────────────────────"
            )
            self.sql_lines.append(
                "INSERT INTO laundry (id, resident_id, date, time_start, time_end, status, cancel_reason, created_at, cancelled_at)\n"
                "VALUES\n  " + ",\n  ".join(inserts) + "\n"
                "ON CONFLICT DO NOTHING;\n"
            )

    def process_payment_requests(self) -> None:
        path = find_csv(self.csv_dir, ["payment_requests", "payment_request"])
        if not path:
            return
        rows = read_csv_rows(path)
        if rows and "id" in rows[0][0].lower():
            rows = rows[1:]

        inserts = []
        for r in rows:
            if not r:
                continue
            raw_id = r[0] if len(r) > 0 and r[0] else None
            res_id = self.resolve_user_id(r[1]) if len(r) > 1 else None
            if not res_id:
                continue
            date_val = parse_date(r[2]) if len(r) > 2 else None
            water = max(0.0, parse_numeric(r[3], 0.0) if len(r) > 3 else 0.0)
            assoc = max(0.0, parse_numeric(r[4], 0.0) if len(r) > 4 else 0.0)
            misc = max(0.0, parse_numeric(r[5], 0.0) if len(r) > 5 else 0.0)
            mop_code = self.register_fund_account(r[6] if len(r) > 6 else None)
            req_type = r[7] if len(r) > 7 and r[7] else None
            proof_link = r[8] if len(r) > 8 and r[8] else None
            raw_status = r[9].strip().upper() if len(r) > 9 and r[9] else "PENDING"
            if raw_status not in ("PENDING", "APPROVED", "DECLINED", "CANCELLED"):
                raw_status = "PENDING"
            notes = r[10] if len(r) > 10 and r[10] else None
            status_reason = r[11] if len(r) > 11 and r[11] else None

            uid = None
            if raw_id:
                try:
                    uid = str(uuid.UUID(raw_id.strip()))
                except ValueError:
                    uid = None
            if not uid:
                uid = str(uuid.uuid4())

            json_objects: list[str] = []
            if water > 0.0:
                json_objects.append(
                    f"jsonb_build_object('fee_code', {sql_fee_code_subquery('Water Fee')}, 'value', {sql_num(water)})"
                )
            if assoc > 0.0:
                json_objects.append(
                    f"jsonb_build_object('fee_code', {sql_fee_code_subquery('Association Fee')}, 'value', {sql_num(assoc)})"
                )
            if misc > 0.0:
                json_objects.append(
                    f"jsonb_build_object('fee_code', {sql_fee_code_subquery('Miscellaneous')}, 'value', {sql_num(misc)})"
                )
            items_expr = (
                f"jsonb_build_array({', '.join(json_objects)})"
                if json_objects
                else "'[]'::jsonb"
            )

            inserts.append(
                f"({sql_uuid(uid)}, {sql_uuid(res_id)}, {sql_str(date_val) if date_val else 'CURRENT_DATE'}, "
                f"{items_expr}, {sql_fund_account_subquery(mop_code)}, {sql_str(req_type)}, "
                f"{sql_str(proof_link)}, {sql_str(raw_status)}, {sql_str(notes)}, {sql_str(status_reason)})"
            )

        if inserts:
            self.sql_lines.append(
                "-- ── payment_requests ───────────────────────────────────────"
            )
            self.sql_lines.append(
                "INSERT INTO payment_requests (id, resident_id, date, items, fund_account_id, type, proof_link, status, notes, status_reason)\n"
                "VALUES\n  " + ",\n  ".join(inserts) + "\n"
                "ON CONFLICT (id) DO NOTHING;\n"
            )

    def process_static_ip(self) -> None:
        path = find_csv(self.csv_dir, ["static_ip", "static_ips", "network_static"])
        if not path:
            return
        rows = read_csv_rows(path)
        if rows and "id" in rows[0][0].lower():
            rows = rows[1:]

        inserts = []
        seen_keys = set()
        for r in rows:
            if not r:
                continue
            raw_id = r[0] if len(r) > 0 and r[0] else None
            creator_id = self.resolve_user_id(r[1]) if len(r) > 1 else None
            res_id = self.resolve_user_id(r[2]) if len(r) > 2 else None
            if not res_id:
                continue
            period = self.resolve_period(r[3]) if len(r) > 3 and r[3] else None
            raw_type = r[4].strip().upper() if len(r) > 4 and r[4] else "LAN"
            if raw_type not in ("LAN", "OUTDOOR", "PERMANENT"):
                raw_type = "LAN"
            ip = r[5].strip() if len(r) > 5 and r[5] else None
            notes = r[6] if len(r) > 6 and r[6] else None

            if not ip or not period:
                continue

            pair = (ip, period)
            if pair in seen_keys:
                continue
            seen_keys.add(pair)

            uid = None
            if raw_id:
                try:
                    uid = str(uuid.UUID(raw_id.strip()))
                except ValueError:
                    uid = None
            if not uid:
                uid = str(uuid.uuid4())

            inserts.append(
                f"({sql_uuid(uid)}, {sql_uuid(creator_id)}, {sql_uuid(res_id)}, {sql_str(period)}, "
                f"{sql_str(raw_type)}, {sql_str(ip)}, {sql_str(notes)})"
            )

        if inserts:
            self.sql_lines.append(
                "-- ── static_ip ──────────────────────────────────────────────"
            )
            self.sql_lines.append(
                "INSERT INTO static_ip (id, creator_id, resident_id, term_id, type, ip, notes)\n"
                "VALUES\n  " + ",\n  ".join(inserts) + "\n"
                "ON CONFLICT (ip, term_id) DO NOTHING;\n"
            )

    def process_registrations(self) -> None:
        path = find_csv(self.csv_dir, ["curr", "registrations", "registration"])
        if not path:
            return
        rows = read_csv_rows(path)
        if rows and (
            "timestamp" in rows[0][0].lower()
            or (len(rows[0]) > 1 and "email" in rows[0][1].lower())
        ):
            rows = rows[1:]

        inserts = []
        for r in rows:
            if not r:
                continue
            ts = parse_timestamp(r[0]) if len(r) > 0 else None
            email = normalize_email(r[1]) if len(r) > 1 else None
            if not email:
                continue
            room = r[2] if len(r) > 2 and r[2] else None
            bed = r[3] if len(r) > 3 and r[3] else None
            program = r[4] if len(r) > 4 and r[4] else None
            student_no = r[5] if len(r) > 5 and r[5] else None
            check_in_date = parse_date(r[6]) if len(r) > 6 else None
            last_name = r[7] if len(r) > 7 and r[7] else None
            first_name = r[8] if len(r) > 8 and r[8] else None
            college = r[9] if len(r) > 9 and r[9] else None
            evaluated = parse_bool(r[10], default=False) if len(r) > 10 else False
            term = self.resolve_period(r[11]) if len(r) > 11 and r[11] else None

            raw_type = r[12].strip().upper() if len(r) > 12 and r[12] else "STUDENT"
            if raw_type == "ALUMNI":
                raw_type = "ALUMNUS"
            if raw_type not in (
                "STUDENT",
                "BOOTCAMP",
                "TRANSIENT",
                "ALUMNUS",
                "FACULTY",
                "STAFF",
                "REPS",
            ):
                raw_type = "STUDENT"

            suffix = r[13] if len(r) > 13 and r[13] else None
            override_name = r[14] if len(r) > 14 and r[14] else None
            decline_reason = r[15] if len(r) > 15 and r[15] else None

            uid = str(uuid.uuid4())
            ts_expr = sql_str(ts) if ts else "NOW()"
            inserts.append(
                f"({sql_uuid(uid)}, {ts_expr}, {sql_str(email)}, {sql_str(room)}, {sql_str(bed)}, "
                f"{sql_str(program)}, {sql_str(student_no)}, {sql_str(check_in_date)}, {sql_str(last_name)}, "
                f"{sql_str(first_name)}, {sql_str(college)}, {sql_bool(evaluated)}, {sql_str(term)}, "
                f"{sql_str(raw_type)}, {sql_str(suffix)}, {sql_str(decline_reason)})"
            )

        if inserts:
            self.sql_lines.append(
                "-- ── registrations (CURR) ───────────────────────────────────"
            )
            self.sql_lines.append(
                "INSERT INTO registrations (id, timestamp, email, room, bed, program, student_no, check_in_date, "
                "last_name, first_name, college, evaluated, term_id, reservation_type, suffix, decline_reason)\n"
                "VALUES\n  " + ",\n  ".join(inserts) + "\n"
                "ON CONFLICT (id) DO NOTHING;\n"
            )

    def process_fridge_items(self) -> None:
        path = find_csv(self.csv_dir, ["fridge_items", "fridge_item", "fridge"])
        if not path:
            return
        rows = read_csv_rows(path)
        if rows and "id" in rows[0][0].lower():
            rows = rows[1:]

        inserts = []
        for r in rows:
            if not r:
                continue
            raw_id = r[0] if len(r) > 0 and r[0] else None
            res_id = self.resolve_user_id(r[1]) if len(r) > 1 else None
            name = r[2] if len(r) > 2 and r[2] else None
            if not name:
                continue
            raw_comp = r[3].strip().upper() if len(r) > 3 and r[3] else "REFRIGERATOR"
            compartment = raw_comp if raw_comp in ("REFRIGERATOR", "FREEZER") else "REFRIGERATOR"
            location_details = r[4] if len(r) > 4 and r[4] else None
            date_stored = parse_date(r[5]) if len(r) > 5 else None
            expiry_date = parse_date(r[6]) if len(r) > 6 else None
            if date_stored and expiry_date and expiry_date < date_stored:
                expiry_date = date_stored
            photo_url = r[7] if len(r) > 7 and r[7] else None
            raw_status = r[8].strip().upper() if len(r) > 8 and r[8] else "STORED"
            if raw_status == "CHECKED_OUT_HISTORY":
                raw_status = "CHECKED_OUT"
            status = raw_status if raw_status in ("STORED", "CHECKED_OUT", "DISCARDED") else "STORED"
            notes = r[9] if len(r) > 9 and r[9] else None
            check_out_date = parse_timestamp(r[10]) if len(r) > 10 else None
            tags = parse_tags(r[11]) if len(r) > 11 else None
            action_by = r[12] if len(r) > 12 and r[12] else None

            uid = None
            if raw_id:
                try:
                    uid = str(uuid.UUID(raw_id.strip()))
                except ValueError:
                    uid = None
            if not uid:
                uid = str(uuid.uuid4())

            date_stored_expr = sql_str(date_stored) if date_stored else "CURRENT_DATE"
            inserts.append(
                f"({sql_uuid(uid)}, {sql_uuid(res_id)}, {sql_str(name)}, {sql_str(compartment)}, "
                f"{sql_str(location_details)}, {date_stored_expr}, {sql_str(expiry_date)}, {sql_str(photo_url)}, "
                f"{sql_str(status)}, {sql_str(notes)}, {sql_str(check_out_date)}, {sql_array(tags)}, {sql_str(action_by)})"
            )

        if inserts:
            self.sql_lines.append(
                "-- ── fridge_items ───────────────────────────────────────────"
            )
            self.sql_lines.append(
                "INSERT INTO fridge_items (id, resident_id, name, compartment, location_details, date_stored, "
                "expiry_date, photo_url, status, notes, check_out_date, tags, action_by)\n"
                "VALUES\n  " + ",\n  ".join(inserts) + "\n"
                "ON CONFLICT (id) DO NOTHING;\n"
            )

    def generate(self) -> str:
        header_lines: list[str] = [
            "-- ============================================================",
            "-- Google Sheets CSV Migration Dump",
            f"-- Generated At: {datetime.now().isoformat()}",
            "-- ============================================================\n",
            "BEGIN;\n",
        ]

        # 1. Users first (populates email/student_no -> UUID caches)
        self.sql_lines = []
        self.process_users()
        users_sql = self.sql_lines

        # 2. Process all remaining CSVs (also discovers any extra terms & fund accounts)
        self.sql_lines = []
        self.process_constants_and_metadata()
        self.process_officers()
        self.process_accounts()
        self.process_settings()
        self.process_announcements()
        self.process_achievements()
        self.process_achievement_records()
        self.process_journal()
        self.process_laundry()
        self.process_payment_requests()
        self.process_static_ip()
        self.process_registrations()
        self.process_fridge_items()
        body_sql = self.sql_lines

        # 3. Emit reference tables (fee_codes, fund_accounts, terms) before dependent inserts
        self.sql_lines = []
        self.emit_fee_codes()
        self.emit_fund_accounts()
        self.emit_terms()
        ref_sql = self.sql_lines

        all_lines = header_lines + users_sql + ref_sql + body_sql + ["COMMIT;\n"]
        return "\n".join(all_lines)


def main():
    parser = argparse.ArgumentParser(
        description="Convert Google Sheets CSV exports into Supabase SQL."
    )
    parser.add_argument(
        "--csv-dir", required=True, help="Directory containing CSV exports"
    )
    parser.add_argument(
        "--output", default="migration.sql", help="Output SQL file path"
    )
    args = parser.parse_args()

    csv_dir = os.path.abspath(args.csv_dir)
    if not os.path.isdir(csv_dir):
        print(f"Error: {csv_dir} is not a directory", file=sys.stderr)
        sys.exit(1)

    builder = MigrationBuilder(csv_dir)
    sql_content = builder.generate()

    with open(args.output, "w", encoding="utf-8") as f:
        f.write(sql_content)

    print(f"Generated SQL migration written to {args.output}")


if __name__ == "__main__":
    main()
