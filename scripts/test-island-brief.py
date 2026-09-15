"""Regression checks for the authoring contract, without writing files or running scene code."""
from copy import deepcopy
import importlib.util
from pathlib import Path
import unittest
import sys

sys.dont_write_bytecode = True

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("brief_validator", ROOT / "scripts/validate-island-brief.py")
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class BriefContractTest(unittest.TestCase):
    def setUp(self):
        self.brief = module.read_json(ROOT / "docs/design/schemas/island-modeling-brief.example.json")
        self.validator = module.Draft202012Validator(module.read_json(module.SCHEMA))

    def errors(self):
        return module.errors_for(self.brief, self.validator)

    def test_example(self):
        self.assertEqual(self.errors(), [])

    def test_rejects_legacy_scenic_host(self):
        self.brief["scope"]["host"] = "custom-scenic"
        self.assertTrue(self.errors())

    def test_no_extra_runtime_save_fields(self):
        self.brief["saveSlot"] = "park:other:autosave"
        self.assertTrue(self.errors())

    def test_duplicate_ids(self):
        self.brief["assets"].append(deepcopy(self.brief["assets"][0]))
        self.assertTrue(self.errors())

    def test_dynamic_pool_bounded(self):
        self.brief["assets"][0]["motion"].update(mode="event", timeSource="standard-game", capacity=0)
        self.assertTrue(self.errors())

    def test_dynamic_water_needs_video(self):
        self.brief["assets"][0]["kind"] = "water-effect"
        self.brief["assets"][0]["motion"].update(mode="periodic", timeSource="world-elapsed", capacity=24)
        self.assertTrue(self.errors())
        self.brief["verification"]["captures"][0]["medium"] = "video"
        self.assertEqual(self.errors(), [])

    def test_visual_claim_requires_evidence(self):
        self.brief["verification"]["status"]["visual"] = "approved"
        self.assertTrue(self.errors())

    def test_budget_cannot_omit_measurement_scope(self):
        del self.brief["budget"]["scope"]
        self.assertTrue(self.errors())

    def test_capture_has_three_dimensional_position(self):
        self.brief["verification"]["captures"][0]["camera"]["position"] = [0, 1]
        self.assertTrue(self.errors())


if __name__ == "__main__":
    unittest.main()
