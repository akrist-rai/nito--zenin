"""The examples that hold the route server to controllers/coordination.py are still that module's answers."""
import importlib.util
import json
from pathlib import Path

HERE = Path(__file__).resolve().parents[1] / "route-server"


def test_examples_are_current():
    spec = importlib.util.spec_from_file_location("examples", HERE / "scripts/examples.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    assert json.loads((HERE / "tests/examples.json").read_text()) == module.examples()
