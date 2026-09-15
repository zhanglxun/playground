"""Validate design-time island briefs; never execute listed commands or modify a scene."""
import argparse
import json
from pathlib import Path
import sys

try:
    from jsonschema import Draft202012Validator
except ImportError:
    sys.exit("需要 Python jsonschema；请在可用的工具环境安装后重试。不会自动安装依赖。")

SCHEMA = Path(__file__).resolve().parents[1] / "docs/design/schemas/island-modeling-brief.schema.json"


def reject_constant(value):
    raise ValueError(f"JSON 不允许非有限数值: {value}")


def read_json(path):
    return json.loads(Path(path).read_text(encoding="utf-8"), parse_constant=reject_constant)


def errors_for(brief, validator):
    errors = [f"{'/'.join(map(str, e.absolute_path)) or '/'}: {e.message}"
              for e in validator.iter_errors(brief)]
    if errors:
        return errors
    for collection in [brief["assets"], brief["verification"]["captures"]]:
        ids = [item["id"] for item in collection]
        if len(ids) != len(set(ids)):
            errors.append("assets/captures 各自的 id 必须唯一")
    verification = brief["verification"]
    if (verification["status"]["automated"] == "passed" or
            verification["status"]["visual"] == "approved") and not verification["evidence"]:
        errors.append("标记验证通过/视觉认可时必须提供证据；证据真实性仍需人工核对")
    if any(asset["kind"] == "water-effect" and asset["motion"]["mode"] != "static"
           for asset in brief["assets"]) and not any(c["medium"] == "video" for c in verification["captures"]):
        errors.append("动态水体效果需要至少一个视频验收计划")
    return errors


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("brief", nargs="+", help="任务单JSON路径；不会执行其中commands")
    args = parser.parse_args()
    schema = read_json(SCHEMA)
    Draft202012Validator.check_schema(schema)
    validator = Draft202012Validator(schema)
    failed = False
    for filename in args.brief:
        try:
            errors = errors_for(read_json(filename), validator)
        except (OSError, ValueError) as error:
            errors = [str(error)]
        if errors:
            failed = True
            print(f"FAIL {filename}\n  " + "\n  ".join(errors), file=sys.stderr)
        else:
            print(f"PASS {filename}（仅结构/约定检查，不代表视觉验收）")
    return int(failed)


if __name__ == "__main__":
    sys.exit(main())
