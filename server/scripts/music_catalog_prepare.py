"""Manual plan/fetch CLI. Does not import, deploy, rotate or delete a catalog.

``verify-canonical`` only checks a local canonical dump and needs no network.
"""
import argparse
import json
from pathlib import Path

from remanence.music.catalog_prepare import (
    CatalogPreparationError, GIB, discover, discover_canonical, fetch, open_canonical_dump, preflight,
)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["plan", "fetch", "verify-canonical"])
    parser.add_argument("--work-dir", type=Path)
    parser.add_argument("--revision")
    parser.add_argument("--staging-gib", type=int)
    parser.add_argument("--index-gib", type=int)
    parser.add_argument("--rollback-gib", type=int)
    parser.add_argument("--reserve-gib", type=int, default=10)
    parser.add_argument("--max-download-gib", type=int, default=12)
    source = parser.add_mutually_exclusive_group()
    source.add_argument("--with-canonical", action="store_true", help="also plan/fetch the CC0 canonical data dump")
    source.add_argument("--canonical-dump", type=Path, help="use this local archive/directory instead of downloading")
    parser.add_argument("--canonical-revision", help="pin --with-canonical to one dump, e.g. 20261217-080002")
    parser.add_argument("--canonical-sha256", help="expected hash when --canonical-dump has no .sha256 beside it")
    parser.add_argument("--execute", action="store_true")
    args = parser.parse_args()
    if args.canonical_revision and not args.with_canonical: parser.error("--canonical-revision requires --with-canonical")
    if args.canonical_sha256 and not args.canonical_dump: parser.error("--canonical-sha256 requires --canonical-dump")
    if args.action == "verify-canonical":
        if not args.canonical_dump: parser.error("verify-canonical requires --canonical-dump")
    else:
        missing = [name for name in ("work_dir", "staging_gib", "index_gib", "rollback_gib") if getattr(args, name) is None]
        if missing:
            parser.error("the following arguments are required: " + ", ".join("--" + name.replace("_", "-") for name in missing))
    if args.action == "fetch" and not args.execute: parser.error("fetch requires explicit --execute")
    try:
        local = open_canonical_dump(args.canonical_dump, sha256=args.canonical_sha256) if args.canonical_dump else None
        if args.action == "verify-canonical":
            print(json.dumps(local.report, indent=2))
            return
        snapshot = discover(args.revision)
        canonical = discover_canonical(args.canonical_revision) if args.with_canonical else None
        report = preflight(snapshot, args.work_dir, staging_gib=args.staging_gib, index_gib=args.index_gib,
            rollback_gib=args.rollback_gib, reserve_gib=args.reserve_gib, max_download_gib=args.max_download_gib,
            canonical=canonical)
        if local: report["canonical_dump"] = local.report
        print(json.dumps(report, indent=2))
        if args.action == "fetch":
            if not report["disk_admitted"]: raise CatalogPreparationError("insufficient free space for declared build/rollback budgets")
            for wanted in filter(None, (snapshot, canonical)):
                print(fetch(wanted, args.work_dir.resolve(), args.max_download_gib * GIB))
    except (CatalogPreparationError, OSError, ValueError) as error:
        parser.exit(1, f"Catalog preparation refused: {error}\n")


if __name__ == "__main__": main()
