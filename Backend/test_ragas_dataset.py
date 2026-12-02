import json
import pytest
import os

SCHEMA_REQUIRED_KEYS = {
    "scenario_id",
    "category",
    "user_query",
    "expected_answer",
    "reference_facts",
    "expected_entities",
    "expected_constraints",
    "evaluation_source",
    "source_type",
    "whether_live_data_is_required",
    "notes"
}

def load_dataset(filepath="evaluation/ragas_benchmark_v2.json"):
    with open(filepath, "r", encoding="utf-8") as f:
        return json.load(f)

def validate_dataset_offline(dataset):
    scenario_ids = set()
    for i, case in enumerate(dataset):
        # 1. Schema check
        missing_keys = SCHEMA_REQUIRED_KEYS - set(case.keys())
        if missing_keys:
            raise ValueError(f"Case index {i} missing keys: {missing_keys}")

        # 2. Unique scenario_id
        sid = case["scenario_id"]
        if sid in scenario_ids:
            raise ValueError(f"Duplicate scenario_id found: {sid}")
        scenario_ids.add(sid)

        # 3. Non-empty user_query
        if not case["user_query"].strip():
            raise ValueError(f"Case '{sid}' has empty user_query")

        # 4. Appropriate category
        valid_categories = {
            "RAG_FACTUAL", "CONSTRAINT_PLANNING", "FAMILY_PLANNING",
            "BUDGET_PLANNING", "ACTIVITY_PLANNING", "ROUTE_AWARE",
            "WEATHER_AWARE", "TOUR_ORGANIZER", "GROUNDING", "INSUFFICIENT_CONTEXT"
        }
        if case["category"] not in valid_categories:
            raise ValueError(f"Case '{sid}' has invalid category: {case['category']}")

        # 5. Valid source classification
        if case["source_type"] not in {"STATIC", "SNAPSHOT"}:
            raise ValueError(f"Case '{sid}' has invalid source_type: {case['source_type']}")

        # 6. Reference information presence
        if case["category"] != "INSUFFICIENT_CONTEXT":
            if not case["reference_facts"] and not case["expected_answer"]:
                raise ValueError(f"Case '{sid}' must have reference_facts or expected_answer")

        # 7. Constraint consistency
        constraints = case["expected_constraints"]
        if not isinstance(constraints, dict):
            raise ValueError(f"Case '{sid}' expected_constraints must be a dict")

    return True

# --- Pytest Suite ---

@pytest.fixture
def valid_case():
    return {
        "scenario_id": "test_1",
        "category": "RAG_FACTUAL",
        "user_query": "What is the capital of Italy?",
        "expected_answer": "Rome",
        "reference_facts": ["Rome is the capital of Italy."],
        "expected_entities": ["Rome", "Italy"],
        "expected_constraints": {},
        "evaluation_source": "Wikipedia Snapshot",
        "source_type": "SNAPSHOT",
        "whether_live_data_is_required": False,
        "notes": "Basic RAG test."
    }

def test_schema_validation(valid_case):
    assert validate_dataset_offline([valid_case]) == True

def test_missing_keys(valid_case):
    del valid_case["user_query"]
    with pytest.raises(ValueError, match="missing keys"):
        validate_dataset_offline([valid_case])

def test_duplicate_scenario_detection(valid_case):
    case2 = valid_case.copy()
    with pytest.raises(ValueError, match="Duplicate scenario_id"):
        validate_dataset_offline([valid_case, case2])

def test_missing_reference_fact_detection(valid_case):
    valid_case["reference_facts"] = []
    valid_case["expected_answer"] = None
    with pytest.raises(ValueError, match="must have reference_facts or expected_answer"):
        validate_dataset_offline([valid_case])

def test_invalid_source_classification(valid_case):
    valid_case["source_type"] = "LIVE"
    with pytest.raises(ValueError, match="invalid source_type"):
        validate_dataset_offline([valid_case])

def test_insufficient_context_scenario_validation(valid_case):
    valid_case["category"] = "INSUFFICIENT_CONTEXT"
    valid_case["reference_facts"] = []
    valid_case["expected_answer"] = None
    # Should not raise because INSUFFICIENT_CONTEXT allows empty reference/answer
    assert validate_dataset_offline([valid_case]) == True

def test_constraint_consistency(valid_case):
    valid_case["expected_constraints"] = []
    with pytest.raises(ValueError, match="expected_constraints must be a dict"):
        validate_dataset_offline([valid_case])

def test_dataset_file_validity():
    if os.path.exists("evaluation/ragas_benchmark_v2.json"):
        dataset = load_dataset()
        assert validate_dataset_offline(dataset) == True
