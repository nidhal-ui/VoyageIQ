import pytest
import os
import sys
import json
from unittest.mock import MagicMock, AsyncMock, patch

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "app")))
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "evaluation")))

from deepeval.test_case import LLMTestCase
from deepeval.metrics import GEval
from deepeval.models.base_model import DeepEvalBaseLLM
from evaluation.deepeval_runner_v2 import (
    construct_eval_test_case,
    create_voyageiq_custom_evaluator,
    classify_error,
    run_scenario,
    GeminiDeepEval
)

def test_test_case_construction():
    scenario = {
        "prompt": "Test prompt",
        "expected_output": "Expected"
    }
    test_case = construct_eval_test_case(scenario, "Actual", ["Context 1"])
    assert test_case.input == "Test prompt"
    assert test_case.actual_output == "Actual"
    assert test_case.expected_output == "Expected"
    assert test_case.retrieval_context == ["Context 1"]

def test_missing_optional_fields():
    scenario = {
        "prompt": "Test prompt"
    }
    test_case = construct_eval_test_case(scenario, "Actual", [])
    assert test_case.expected_output is None
    assert test_case.retrieval_context == []

def test_custom_voyageiq_criterion_configuration():
    metric = create_voyageiq_custom_evaluator(DummyModel())
    assert isinstance(metric, GEval)
    assert metric.name == "VoyageIQ Constraint Compliance"
    assert "Does the generated travel plan follow the explicitly stated user requirements" in metric.criteria
    assert metric.threshold == 0.5

def test_error_classification():
    assert classify_error(Exception("503 Service Unavailable")) == "API_ERROR"
    assert classify_error(Exception("api_error")) == "API_ERROR"
    assert classify_error(Exception("429 Too Many Requests")) == "RATE_LIMIT/QUOTA_ERROR"
    assert classify_error(Exception("quota exceeded")) == "RATE_LIMIT/QUOTA_ERROR"
    assert classify_error(Exception("invalid test case")) == "INVALID_TEST_CASE"
    assert classify_error(Exception("Unknown exception")) == "EVALUATOR_ERROR"

class DummyModel(DeepEvalBaseLLM):
    def load_model(self): return self
    def generate(self, prompt, **kwargs): return "ok"
    async def a_generate(self, prompt, **kwargs): return "ok"
    def get_model_name(self): return "dummy"

@pytest.mark.asyncio
async def test_quality_failure_classification():
    scenario = {"id": "test_1", "type": "rag", "prompt": "query", "destination": "Rome"}

    with patch("evaluation.deepeval_runner_v2.build_destination_document", new_callable=AsyncMock) as mock_build, \
         patch("evaluation.deepeval_runner_v2.chunk_destination_document") as mock_chunk, \
         patch("evaluation.deepeval_runner_v2.embed_document_chunks") as mock_embed, \
         patch("evaluation.deepeval_runner_v2.VectorStore") as mock_vs, \
         patch("evaluation.deepeval_runner_v2.retrieve_context") as mock_retrieve, \
         patch("evaluation.deepeval_runner_v2.generate_grounded_response", new_callable=AsyncMock) as mock_generate:

         mock_generate.return_value = "Actual"
         mock_retrieve.return_value = []

         mock_metric_fail = MagicMock()
         mock_metric_fail.__class__.__name__ = "AnswerRelevancyMetric"
         mock_metric_fail.score = 0.2
         mock_metric_fail.reason = "Poor"
         mock_metric_fail.is_successful.return_value = False
         mock_metric_fail.a_measure = AsyncMock()

         mock_metric_pass = MagicMock()
         mock_metric_pass.is_successful.return_value = True
         mock_metric_pass.a_measure = AsyncMock()

         with patch("evaluation.deepeval_runner_v2.AnswerRelevancyMetric", return_value=mock_metric_fail), \
              patch("evaluation.deepeval_runner_v2.FaithfulnessMetric", return_value=mock_metric_pass), \
              patch("evaluation.deepeval_runner_v2.create_voyageiq_custom_evaluator", return_value=mock_metric_pass):

              result = await run_scenario(scenario, DummyModel())
              assert result["status"] == "QUALITY_FAILURE"

@pytest.mark.asyncio
async def test_no_false_pass_on_evaluator_failure():
    scenario = {"id": "test_1", "type": "rag", "prompt": "query", "destination": "Rome"}

    with patch("evaluation.deepeval_runner_v2.build_destination_document", new_callable=AsyncMock), \
         patch("evaluation.deepeval_runner_v2.chunk_destination_document"), \
         patch("evaluation.deepeval_runner_v2.embed_document_chunks"), \
         patch("evaluation.deepeval_runner_v2.VectorStore"), \
         patch("evaluation.deepeval_runner_v2.retrieve_context") as mock_retrieve, \
         patch("evaluation.deepeval_runner_v2.generate_grounded_response", new_callable=AsyncMock) as mock_generate:

         mock_generate.return_value = "Actual"
         mock_retrieve.return_value = []

         mock_metric_error = MagicMock()
         mock_metric_error.__class__.__name__ = "AnswerRelevancyMetric"
         mock_metric_error.a_measure = AsyncMock(side_effect=Exception("429 Too Many Requests"))

         mock_metric_pass = MagicMock()
         mock_metric_pass.is_successful.return_value = True
         mock_metric_pass.a_measure = AsyncMock()

         with patch("evaluation.deepeval_runner_v2.AnswerRelevancyMetric", return_value=mock_metric_error), \
              patch("evaluation.deepeval_runner_v2.FaithfulnessMetric", return_value=mock_metric_pass), \
              patch("evaluation.deepeval_runner_v2.create_voyageiq_custom_evaluator", return_value=mock_metric_pass):

              result = await run_scenario(scenario, DummyModel())

              print("ERRORS ARRAY:", result["errors"])
              # Should NOT pass if an evaluator errors out
              assert result["status"] == "RATE_LIMIT/QUOTA_ERROR"
              assert len(result["errors"]) == 1
              assert result["errors"][0]["error_type"] == "RATE_LIMIT/QUOTA_ERROR"

def test_json_serialization():
    result = {
        "scenario_id": "test",
        "prompt": "Test",
        "status": "PASS",
        "metrics": {
            "AnswerRelevancyMetric": {"score": 1.0, "reason": "Good", "passed": True}
        },
        "errors": []
    }
    # Test it doesn't throw TypeError
    json_str = json.dumps(result)
    assert "AnswerRelevancyMetric" in json_str
